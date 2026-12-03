import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Pool } from 'pg'
import { localDatabase, migrate } from './db-local.mjs'
import { seedPlaytest } from './fixtures.ts'
import { worldCheck } from './world-check-core.ts'
import { createBackup, restoreBackup, verifyBackup } from './backup-lib.ts'

// The shipped cold backup/restore (npm run backup / restore), exercised on a newly
// created disposable cluster. Never touches .repo-local/postgres.
const LIMIT_MS = Number(process.env.RESTORE_CHECK_LIMIT_MS ?? 180_000)
const started = Date.now()
let stage = 'start cluster'
const mark = (next) => {
  stage = next
  if (process.env.RESTORE_CHECK_TRACE) console.error(`[restore-check +${((Date.now() - started) / 1000).toFixed(1)}s] ${next}`)
}
let local
// Bounded wall clock: a stuck stage fails loudly with its name instead of hanging silently.
const watchdog = setTimeout(() => {
  console.error(`FAIL: test:restore exceeded ${LIMIT_MS / 1000}s while in stage "${stage}"`)
  console.error(`Active handles: ${process._getActiveHandles().map((handle) => handle.constructor.name).join(', ')}`)
  local?.kill()
  process.exit(1)
}, LIMIT_MS)

local = await localDatabase({ temporary: true })
const backups = await mkdtemp(resolve('.repo-local', 'backups-test-'))
const paths = { cluster: local.directory, backups }
let pool = new Pool({ connectionString: local.url })
try {
  mark('migrate and seed')
  await migrate(local.url)
  await seedPlaytest(pool, local.url)
  const query = `SELECT a.username, p.state FROM accounts a JOIN players p ON p.account_id=a.id ORDER BY a.username`
  const before = (await pool.query(query)).rows
  assert.equal(before.length, 3)
  await pool.end()

  mark('backup refused while running')
  await assert.rejects(createBackup(paths), /database is running/)
  assert.deepEqual(await readdir(backups), [])

  mark('shutdown before backup')
  await local.shutdown()
  mark('create backup')
  const made = await createBackup(paths)
  assert.ok(made.migrations.length > 0 && made.files.length > 0)

  // Change the world, then stop again.
  mark('restart and change data')
  await local.restart()
  pool = new Pool({ connectionString: local.url })
  await pool.query(`DELETE FROM accounts WHERE username = (SELECT min(username) FROM accounts)`)
  assert.notDeepEqual((await pool.query(query)).rows, before)
  await pool.end()
  await assert.rejects(restoreBackup(paths, made.id), /database is running/)
  mark('shutdown before corruption check')
  await local.shutdown()

  // A corrupted backup is detected and nothing moves.
  const victim = join(backups, made.id, 'postgres', 'local-password')
  const original = await readFile(victim)
  await writeFile(victim, 'tampered')
  assert.equal((await verifyBackup(backups, made.id)).verified, false)
  await assert.rejects(restoreBackup(paths, made.id), /failed verification/)
  assert.deepEqual((await readdir(backups)).filter((name) => name.startsWith('pre-restore')), [])
  await writeFile(victim, original)

  // Restore: current data is moved aside, never deleted.
  mark('restore')
  const done = await restoreBackup(paths, made.id)
  assert.ok(done.preRestore && (await readdir(done.preRestore)).includes('postgres'))
  mark('restart restored cluster')
  await local.restart()
  pool = new Pool({ connectionString: local.url })
  mark('compare restored rows')
  assert.deepEqual((await pool.query(query)).rows, before)
  await migrate(local.url)
  const { rows } = await pool.query('SELECT count(*)::integer AS count FROM pgmigrations')
  assert.ok(rows[0].count > 0)

  // Every restored save must load under the current code (F14 world check): 3 saves, 0 failures.
  mark('world check')
  const check = await worldCheck(pool)
  assert.equal(check.total, 3)
  assert.equal(check.loaded, 3)
  assert.deepEqual(check.failures, [])
  console.log('PASS: backup and restore refused while running; corruption detected; restore retained a pre-restore copy and returned identical usernames and complete player states for three accounts; the post-restore migration command succeeded and migration records were present; world check loaded 3 of 3 restored saves with 0 failures.')
} finally {
  // Cleanup must always stop the cluster, even after a failure; each step is attempted regardless of the others.
  mark('cleanup')
  await pool.end().catch(() => {})
  // A cluster that will not stop is the F16 regression itself: never let it end as a pass.
  await local.stop().catch((error) => { console.error(`cleanup: cluster stop failed: ${error?.message ?? error}`); local.kill(); process.exitCode = 1 })
  await rm(backups, { recursive: true, force: true }).catch((error) => console.error(`cleanup: ${error.message}`))
  clearTimeout(watchdog)
}
