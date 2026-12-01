import { randomBytes } from 'node:crypto'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile, access, mkdtemp, rm, stat } from 'node:fs/promises'
import { resolve, join, dirname } from 'node:path'
import { createServer } from 'node:net'
import { Pool } from 'pg'
export { assertTestDatabase } from './database-guard.ts'

// Development/test convenience only. Production connects to DATABASE_URL.
// The package runs an actual local PostgreSQL process, not a database emulator.
export async function localDatabase({ temporary = false, playtest = false } = {}) {
  // This dependency installs process-wide exit hooks. Load it only in a database owner.
  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  const base = resolve('.repo-local')
  await mkdir(base, { recursive: true })
  const directory = temporary ? await mkdtemp(join(base, 'pg-test-')) : join(base, playtest ? 'postgres-playtest' : 'postgres')
  await mkdir(directory, { recursive: true })
  const account = await serverAccount()
  await grant(directory, account)
  let password
  const credentials = join(directory, 'local-password')
  try { password = await readFile(credentials, 'utf8') }
  catch {
    password = randomBytes(32).toString('hex')
    await writeFile(credentials, password, { mode: 0o600 })
  }
  const port = temporary ? await freePort() : Number(process.env.LOCAL_PG_PORT ?? (playtest ? 55434 : 55432))
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid LOCAL_PG_PORT')
  const data = join(directory, 'data')
  const logs = []
  const pg = new EmbeddedPostgres({
    databaseDir: data, user: 'idle_buds', password, port,
    authMethod: 'scram-sha-256', persistent: true,
    createPostgresUser: false, autoRehydrateSymlinks: true,
    postgresFlags: ['-h', '127.0.0.1', '-k', ''],
    onLog: (message) => { logs.push(String(message)); if (logs.length > 20) logs.shift() },
    onError: (error) => logs.push(String(error)),
  })
  try { await access(join(data, 'PG_VERSION')) }
  catch {
    try { await pg.initialise() }
    catch (error) {
      if (!account) throw error
      throw new Error(`${error.message}\nAs root, PostgreSQL runs as the "postgres" account, which must be able to traverse every parent directory of ${directory}.`, { cause: error })
    }
  }
  try { await pg.start() }
  catch { throw new Error(`Local PostgreSQL failed to start: ${logs.join('\n')}`) }
  const database = temporary || playtest ? 'idle_buds_test' : 'idle_buds_dev'
  const client = pg.getPgClient('postgres', '127.0.0.1')
  try {
    await client.connect()
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [database])
    if (!found.rowCount) await pg.createDatabase(database)
  } catch (error) { await stopCluster(pg, data).catch(() => killTree(pg.process?.pid)); throw error }
  finally { await client.end() }
  return {
    url: `postgresql://idle_buds:${password}@127.0.0.1:${port}/${database}`,
    directory, dataPath: data,
    shutdown: () => stopCluster(pg, data), restart: async () => {
      await grant(directory, account)
      try { await pg.start() } catch { throw new Error(`Local PostgreSQL failed to restart: ${logs.join('\n')}`) }
    },
    // Synchronous last resort (watchdog / failed stop): kill the postmaster tree without waiting on anything.
    kill: () => killTree(pg.process?.pid),
    stop: async () => {
      try { await stopCluster(pg, data) }
      // A removal failure (EBUSY while a killed tree is still exiting) must not replace the stop error.
      finally { if (temporary) await rm(directory, { recursive: true, force: true }).catch(() => {}) }
    },
  }
}

// embedded-postgres stops a Windows cluster with `taskkill /f /t`: no shutdown, and the postmaster's `io_worker`
// children are left orphaned still holding the shared memory block, so the next start fails with "pre-existing shared
// memory block is still in use" (seen under load). Its stop() also waits for an 'exit' event that never fires again
// if the postmaster already died, which hangs forever. Stop it gracefully (pg_ctl fast shutdown; SIGINT elsewhere),
// wait for the real exit with a bound, and fall back to killing the tree.
async function stopCluster(pg, data, timeoutMs = 60_000) {
  const child = pg.process
  if (!child) return
  if (child.exitCode !== null || child.signalCode !== null) { pg.process = undefined; return }
  const exited = new Promise((accept) => child.once('exit', accept))
  if (process.platform === 'win32') {
    const pgCtl = join(dirname(child.spawnfile), 'pg_ctl.exe')
    await promisify(execFile)(pgCtl, ['stop', '-D', data, '-m', 'fast', '-w', '-t', String(timeoutMs / 2000)]).catch(() => {})
  } else child.kill('SIGINT')
  let timer
  const timeout = new Promise((accept) => { timer = setTimeout(accept, timeoutMs, 'timeout') })
  const result = await Promise.race([exited, timeout])
  clearTimeout(timer)
  if (result === 'timeout') {
    killTree(child.pid)
    throw new Error(`PostgreSQL did not stop within ${timeoutMs / 1000}s and was killed`)
  }
  pg.process = undefined
}

function killTree(pid) {
  if (!pid) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/f', '/t'])
  else try { process.kill(pid, 'SIGKILL') } catch {}
}

export async function migrate(databaseUrl) {
  const { runner } = await import('node-pg-migrate')
  await runner({ databaseUrl, direction: 'up', dir: resolve('migrations'),
    migrationsTable: 'pgmigrations', log: () => {} })
}

// Destructive fixtures/tests must never target a nonlocal or normal player DB.
export async function databaseVersion(url) {
  const pool = new Pool({ connectionString: url })
  try { return (await pool.query('SHOW server_version')).rows[0].server_version }
  finally { await pool.end() }
}

// PostgreSQL refuses to run as root. For a root caller (e.g. a Cloud container),
// embedded-postgres runs the server as an existing unprivileged `postgres` account;
// give that account only this owned cluster directory. No OS user is created.
async function serverAccount() {
  if (process.getuid?.() !== 0) return null
  const run = promisify(execFile)
  try {
    const id = async (flag) => Number((await run('id', [flag, 'postgres'])).stdout.trim())
    return { uid: await id('-u'), gid: await id('-g') }
  } catch {
    throw new Error('Local PostgreSQL cannot run as root without an existing unprivileged "postgres" account. Run as a nonroot user or supply a loopback DATABASE_URL.')
  }
}

async function grant(directory, account) {
  if (!account) return
  // Take over only paths root created or this account already runs; never reassign another user's saves.
  for (const path of [directory, join(directory, 'data')]) {
    const owner = await stat(path).then((entry) => entry.uid, () => null)
    if (owner !== null && owner !== 0 && owner !== account.uid) {
      throw new Error(`${path} belongs to uid ${owner}. Run as that user instead of root; its saves are left unchanged.`)
    }
  }
  await promisify(execFile)('chown', ['-R', `${account.uid}:${account.gid}`, directory])
}

async function freePort() {
  const server = createServer()
  await new Promise((accept, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', accept) })
  const port = server.address().port
  await new Promise((accept, reject) => server.close(error => error ? reject(error) : accept()))
  return port
}
