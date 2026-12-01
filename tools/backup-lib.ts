import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { cp, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'

// Cold backup and restore of the local PostgreSQL cluster directory (data + its
// password file). Node built-ins only. Operates on explicit paths so tests can use
// disposable directories; the CLI supplies the real .repo-local locations.

export interface Paths {
  /** Cluster directory, e.g. .repo-local/postgres (contains data/ and local-password). */
  cluster: string
  /** Backup root, e.g. .repo-local/backups. */
  backups: string
}
export interface ManifestFile { path: string, size: number, sha256: string }
export interface Manifest {
  format: 1
  id: string
  createdAt: string
  source: string
  appVersion: string | null
  pgVersion: string | null
  migrations: string[]
  totalSize: number
  files: ManifestFile[]
}
export interface BackupInfo { id: string, manifest: Manifest | null, verified: boolean, problems: string[] }
export interface Options {
  now?: Date
  migrationsDir?: string
  packageFile?: string
  alive?: (pid: number) => boolean
  keep?: number
  /** Test seams for fault injection. */
  rename?: typeof rename
  verify?: typeof verifyTree
}

export const KEEP = 10
export const AUTO_MAX_AGE_MS = 24 * 60 * 60 * 1000
const REGULAR = /^\d{8}T\d{6}Z(?:-\d+)?$/
const PAYLOAD = 'postgres'

export const isRegularId = (id: string) => REGULAR.test(id)
const stamp = (date: Date) => date.toISOString().replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '')
const exists = (path: string) => lstat(path).then(() => true, () => false)

/** True when a process with this pid exists. EPERM means it exists but is not ours. */
export function pidAlive(pid: number, kill: (pid: number, signal: 0) => unknown = process.kill): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { kill(pid, 0); return true }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM' }
}

/** postmaster.pid's first line is the postmaster pid. A dead or garbled pid is a stale file. */
export async function clusterRunning(cluster: string, alive: (pid: number) => boolean = pidAlive): Promise<{ running: boolean, pid?: number }> {
  let text: string
  try { text = await readFile(join(cluster, 'data', 'postmaster.pid'), 'utf8') }
  catch { return { running: false } }
  const pid = Number(text.split(/\r?\n/, 1)[0])
  return Number.isInteger(pid) && alive(pid) ? { running: true, pid } : { running: false }
}

export async function assertStopped(cluster: string, action: string, alive?: (pid: number) => boolean) {
  const state = await clusterRunning(cluster, alive)
  if (state.running) {
    throw new Error(`Refusing to ${action}: the local database is running (postmaster pid ${state.pid}). Stop the server with Ctrl+C, wait for "Shutdown complete.", then retry.`)
  }
}

function sha256(file: string): Promise<string> {
  return new Promise((accept, reject) => {
    const hash = createHash('sha256')
    createReadStream(file).once('error', reject).on('data', (chunk) => hash.update(chunk)).once('end', () => accept(hash.digest('hex')))
  })
}

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) await walk(full, out)
    else if (entry.isFile()) out.push(full)
    else throw new Error(`Unsupported entry (not a regular file or directory): ${full}`)
  }
  return out
}

export async function hashTree(root: string): Promise<ManifestFile[]> {
  const files = (await walk(root)).sort()
  const out: ManifestFile[] = []
  for (let i = 0; i < files.length; i += 8) {
    out.push(...await Promise.all(files.slice(i, i + 8).map(async (file) => ({
      path: relative(root, file).split(sep).join('/'), size: (await lstat(file)).size, sha256: await sha256(file),
    }))))
  }
  return out
}

/** Differences between a tree on disk and a manifest. Empty means identical. */
export async function verifyTree(root: string, files: ManifestFile[]): Promise<string[]> {
  if (!await exists(root)) return ['missing payload directory']
  const actual = new Map((await hashTree(root)).map((file) => [file.path, file]))
  const problems: string[] = []
  for (const expected of files) {
    const found = actual.get(expected.path)
    if (!found) problems.push(`missing: ${expected.path}`)
    else if (found.size !== expected.size) problems.push(`size mismatch: ${expected.path}`)
    else if (found.sha256 !== expected.sha256) problems.push(`checksum mismatch: ${expected.path}`)
    actual.delete(expected.path)
  }
  for (const extra of actual.keys()) problems.push(`unexpected file: ${extra}`)
  return problems
}

export async function readManifest(backups: string, id: string): Promise<Manifest> {
  const manifest = JSON.parse(await readFile(join(backups, id, 'manifest.json'), 'utf8')) as Manifest
  if (manifest?.format !== 1 || !Array.isArray(manifest.files)) throw new Error('unsupported manifest')
  return manifest
}

export async function verifyBackup(backups: string, id: string): Promise<BackupInfo> {
  let manifest: Manifest
  try { manifest = await readManifest(backups, id) }
  catch (error) { return { id, manifest: null, verified: false, problems: [`manifest unreadable: ${(error as Error).message}`] } }
  const problems = await verifyTree(join(backups, id, PAYLOAD), manifest.files).catch((error: Error) => [error.message])
  return { id, manifest, verified: problems.length === 0, problems }
}

/** Regular backup ids, newest first. Partial and pre-restore directories are not regular. */
export async function regularIds(backups: string): Promise<string[]> {
  const entries = await readdir(backups, { withFileTypes: true }).catch(() => [])
  return entries.filter((entry) => entry.isDirectory() && isRegularId(entry.name)).map((entry) => entry.name).sort().reverse()
}

export async function migrationNames(migrationsDir: string): Promise<string[]> {
  const entries = await readdir(migrationsDir).catch(() => [] as string[])
  return entries.filter((name) => /\.(?:cjs|js|mjs|sql|ts)$/.test(name)).sort()
}

async function assertNotLink(cluster: string) {
  if ((await lstat(cluster).catch(() => null))?.isSymbolicLink()) {
    throw new Error(`${cluster} is a symbolic link or junction; refusing to copy or replace it. Point the tool at the real directory.`)
  }
}

export async function createBackup(paths: Paths, options: Options = {}): Promise<Manifest> {
  const { cluster, backups } = paths
  if (!await exists(join(cluster, 'data', 'PG_VERSION'))) throw new Error(`No local database found at ${cluster}. Nothing to back up.`)
  await assertNotLink(cluster)
  await assertStopped(cluster, 'back up', options.alive)
  const now = options.now ?? new Date()
  await mkdir(backups, { recursive: true })
  let id = stamp(now)
  for (let n = 1; await exists(join(backups, id)); n++) id = `${stamp(now)}-${n}`
  // Unfinished copies from a killed backup are our own temporary data: remove them all.
  for (const name of await readdir(backups)) if (name.endsWith('.partial')) await rm(join(backups, name), { recursive: true, force: true })
  const partial = join(backups, `${id}.partial`)
  try {
    await mkdir(partial)
    await cp(cluster, join(partial, PAYLOAD), { recursive: true })
    const files = await hashTree(join(partial, PAYLOAD))
    const pgVersion = await readFile(join(partial, PAYLOAD, 'data', 'PG_VERSION'), 'utf8').then((value) => value.trim(), () => null)
    const appVersion = await readFile(options.packageFile ?? 'package.json', 'utf8').then((value) => (JSON.parse(value) as { version?: string }).version ?? null, () => null)
    const manifest: Manifest = {
      format: 1, id, createdAt: now.toISOString(), source: resolve(cluster), appVersion, pgVersion,
      migrations: await migrationNames(options.migrationsDir ?? 'migrations'),
      totalSize: files.reduce((sum, file) => sum + file.size, 0), files,
    }
    await writeFile(join(partial, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    // A cluster started during the copy would make the copy inconsistent; do not record it.
    await assertStopped(cluster, 'finish the backup', options.alive)
    await rename(partial, join(backups, id))
    await applyRetention(backups, options.keep ?? KEEP, id)
    return manifest
  } catch (error) {
    await rm(partial, { recursive: true, force: true })   // our own unfinished copy only
    throw error
  }
}

/** Removes only regular backups beyond the newest `keep`. Pre-restore sets are never touched. */
export async function applyRetention(backups: string, keep = KEEP, protect?: string): Promise<string[]> {
  const old = (await regularIds(backups)).slice(keep).filter((id) => id !== protect)
  for (const id of old) await rm(join(backups, id), { recursive: true, force: true })
  return old
}

export async function listBackups(backups: string): Promise<BackupInfo[]> {
  return Promise.all((await regularIds(backups)).map((id) => verifyBackup(backups, id)))
}

/**
 * Restore a verified backup. The current cluster is moved (never deleted) to
 * <backups>/pre-restore-<timestamp>/postgres. Nothing moves unless the backup verifies.
 */
export async function restoreBackup(paths: Paths, id: string, options: Options = {}) {
  const { cluster, backups } = paths
  if (!isRegularId(id)) throw new Error(`Invalid backup id "${id}". Run "npm run backup:list".`)
  await assertNotLink(cluster)
  await assertStopped(cluster, 'restore', options.alive)
  const info = await verifyBackup(backups, id)
  if (!info.manifest || !info.verified) {
    throw new Error(`Backup ${id} failed verification; nothing was changed.\n  ${info.problems.slice(0, 10).join('\n  ')}`)
  }
  const aside = join(backups, `pre-restore-${stamp(options.now ?? new Date())}`)
  const move = options.rename ?? rename
  const check = options.verify ?? verifyTree
  let moved = false
  if (await exists(cluster)) {
    if (await exists(aside)) throw new Error(`${aside} already exists; retry in a moment. Nothing was changed.`)
    await mkdir(aside, { recursive: true })
    await move(cluster, join(aside, PAYLOAD))
    moved = true
  }
  try {
    await cp(join(backups, id, PAYLOAD), cluster, { recursive: true })
    const problems = await check(cluster, info.manifest.files)
    if (problems.length) throw new Error(`Restored files do not match the manifest: ${problems.slice(0, 5).join('; ')}`)
  } catch (error) {
    // Put the original back; only the incomplete copy we just made is removed.
    await rm(cluster, { recursive: true, force: true })
    if (moved) {
      try { await move(join(aside, PAYLOAD), cluster) }
      catch (rollback) {
        throw new Error(`Restore failed AND the original data could not be moved back (${(rollback as Error).message}). Your previous world is safe in ${join(aside, PAYLOAD)}. Do NOT run "npm run play" until that folder is moved back to ${cluster}.`, { cause: error })
      }
    }
    throw new Error(`Restore failed and the original data was put back: ${(error as Error).message}`, { cause: error })
  }
  return { id, preRestore: moved ? aside : null }
}

/**
 * Before play: back up when migrations are pending (the newest backup was made with a
 * different migration set) or the newest backup is older than 24 hours. Never throws.
 */
export async function autoBackup(paths: Paths, options: Options & { log?: (message: string) => void } = {}) {
  const log = options.log ?? console.log
  try {
    if (!await exists(join(paths.cluster, 'data', 'PG_VERSION'))) return 'no-data'
    const now = options.now ?? new Date()
    const newest = (await regularIds(paths.backups))[0]
    const manifest = newest ? await readManifest(paths.backups, newest).catch(() => null) : null
    const migrations = await migrationNames(options.migrationsDir ?? 'migrations')
    const pending = !!manifest && migrations.some((name) => !manifest.migrations.includes(name))
    const age = manifest ? now.getTime() - Date.parse(manifest.createdAt) : Infinity
    // A future (or unparsable) timestamp cannot be trusted, so it counts as stale.
    const stale = !(age >= 0 && age <= AUTO_MAX_AGE_MS)
    if (!pending && !stale) return 'fresh'
    if ((await clusterRunning(paths.cluster, options.alive)).running) { log('Automatic backup skipped: the local database is already running.'); return 'running'
    }
    const made = await createBackup(paths, options)
    log(`Automatic backup ${made.id} (${pending ? 'migrations pending' : 'last backup over 24 hours old'}).`)
    return 'created'
  } catch (error) {
    log(`WARNING: automatic backup failed; continuing without it. ${(error as Error).message}`)
    return 'failed'
  }
}

/** Automatic backup applies to the owned local world only: not fixtures, not an external database. */
export const wantsAutoBackup = ({ fixtures, databaseUrl }: { fixtures: boolean, databaseUrl?: string }) => !fixtures && !databaseUrl

/**
 * A failed restore rollback leaves no cluster but a pre-restore folder. Starting play then would
 * silently create an empty world, so refuse until the owner moves the folder back.
 */
export async function assertNoInterruptedRestore(paths: Paths) {
  if (await exists(join(paths.cluster, 'data', 'PG_VERSION'))) return
  const asides = (await readdir(paths.backups).catch(() => [] as string[])).filter((name) => name.startsWith('pre-restore-')).sort()
  const newest = asides.at(-1)
  if (!newest || !await exists(join(paths.backups, newest, PAYLOAD))) return
  const latest = (await regularIds(paths.backups))[0]
  if (latest && newest.slice('pre-restore-'.length) < latest) return
  throw new Error(`${paths.cluster} is missing but ${join(paths.backups, newest, PAYLOAD)} holds a world moved aside by a restore. Move it back to ${paths.cluster} (or restore a backup) before running play; otherwise an empty world would be created.`)
}
