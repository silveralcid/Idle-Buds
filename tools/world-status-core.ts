import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Pool } from 'pg'
import { migrationNames, readManifest, regularIds } from './backup-lib.ts'

// Owner-only world status. Everything is a read inside one READ ONLY transaction. Output holds counts and
// short redacted feedback previews only: never password hashes, session tokens, full report bodies, contexts or IPs.

const HOUR = 60 * 60 * 1000
export const PREVIEW_LENGTH = 60

export interface WorldStatus {
  generatedAt: string
  accounts: { total: number, active: number, deleted: number }
  /** Players whose save `lastAt` falls in the window. `lastAt` is advanced to server time on every save. */
  players: { total: number, activeLastHour: number, activeLast24Hours: number }
  openSessions: number
  saveVersions: Record<string, number>
  migrations: { applied: number, files: number, pending: string[], unknownApplied: string[] }
  feedback: { byKind: Record<string, number>, newest: Array<{ kind: string, category: string, created_at: string, preview: string }> }
  backups: { count: number, newest: { id: string, createdAt: string | null, ageMs: number | null } | null }
  dataDirectory: { path: string, bytes: number | null }
}
export interface WorldStatusOptions { now?: Date, dataDir: string, backupsDir: string, migrationsDir?: string }

/** One line, control characters removed, at most PREVIEW_LENGTH characters. */
export function preview(message: string, length = PREVIEW_LENGTH): string {
  return message.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, length)
}

async function directoryBytes(path: string): Promise<number | null> {
  if (!await lstat(path).then((stats) => stats.isDirectory(), () => false)) return null
  let total = 0
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile()) total += (await lstat(full).catch(() => null))?.size ?? 0
    }
  }
  await walk(path)
  return total
}

async function newestBackup(backupsDir: string, now: Date) {
  const ids = await regularIds(backupsDir)
  if (!ids.length) return { count: 0, newest: null }
  const createdAt = await readManifest(backupsDir, ids[0]).then((manifest) => manifest.createdAt, () => null)
  const time = createdAt === null ? NaN : Date.parse(createdAt)
  return { count: ids.length, newest: { id: ids[0], createdAt, ageMs: Number.isNaN(time) ? null : Math.max(0, now.getTime() - time) } }
}

export async function worldStatus(pool: Pool, options: WorldStatusOptions): Promise<WorldStatus> {
  const now = options.now ?? new Date()
  const nowMs = now.getTime()
  const client = await pool.connect()
  let db
  try {
    await client.query('BEGIN READ ONLY')
    const rows = async <T>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[]
    const [accounts] = await rows<{ total: number, deleted: number }>(
      'SELECT count(*)::int AS total, (count(*) FILTER (WHERE deleted_at IS NOT NULL))::int AS deleted FROM accounts')
    const [players] = await rows<{ total: number, hour: number, day: number }>(
      `SELECT count(*)::int AS total,
        (count(*) FILTER (WHERE (state->>'lastAt')::bigint >= $1))::int AS hour,
        (count(*) FILTER (WHERE (state->>'lastAt')::bigint >= $2))::int AS day FROM players`, [nowMs - HOUR, nowMs - 24 * HOUR])
    const [sessions] = await rows<{ open: number }>(
      'SELECT count(*)::int AS open FROM sessions WHERE revoked_at IS NULL AND expires_at > $1', [now])
    const versions = await rows<{ version: string, count: number }>(
      "SELECT state->>'version' AS version, count(*)::int AS count FROM players GROUP BY 1 ORDER BY 1")
    const applied = (await rows<{ name: string }>('SELECT name FROM pgmigrations ORDER BY id')).map((row) => row.name)
    const kinds = await rows<{ kind: string, count: number }>('SELECT kind, count(*)::int AS count FROM feedback GROUP BY 1 ORDER BY 1')
    const newest = await rows<{ kind: string, category: string, created_at: Date, message: string }>(
      'SELECT kind, category, created_at, left(message, 400) AS message FROM feedback ORDER BY created_at DESC, id LIMIT 5')
    await client.query('COMMIT')
    db = { accounts, players, sessions, versions, applied, kinds, newest }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally { client.release() }

  const files = (await migrationNames(options.migrationsDir ?? 'migrations')).map((name) => name.replace(/\.[^.]+$/, ''))
  return {
    generatedAt: now.toISOString(),
    accounts: { total: db.accounts.total, active: db.accounts.total - db.accounts.deleted, deleted: db.accounts.deleted },
    players: { total: db.players.total, activeLastHour: db.players.hour, activeLast24Hours: db.players.day },
    openSessions: db.sessions.open,
    saveVersions: Object.fromEntries(db.versions.map((row) => [row.version, row.count])),
    migrations: {
      applied: db.applied.length, files: files.length,
      pending: files.filter((name) => !db.applied.includes(name)),
      unknownApplied: db.applied.filter((name) => !files.includes(name)),
    },
    feedback: {
      byKind: Object.fromEntries(db.kinds.map((row) => [row.kind, row.count])),
      newest: db.newest.map((row) => ({ kind: row.kind, category: row.category, created_at: row.created_at.toISOString(), preview: preview(row.message) })),
    },
    backups: await newestBackup(options.backupsDir, now),
    dataDirectory: { path: options.dataDir, bytes: await directoryBytes(options.dataDir) },
  }
}

const size = (bytes: number | null) => bytes === null ? 'not found' : bytes >= 2 ** 20 ? `${(bytes / 2 ** 20).toFixed(1)} MiB` : `${Math.ceil(bytes / 1024)} KiB`
const age = (ms: number | null) => ms === null ? 'unknown age' : ms >= 36e5 * 48 ? `${Math.floor(ms / 864e5)} d old` : ms >= 36e5 ? `${Math.floor(ms / 36e5)} h old` : `${Math.floor(ms / 6e4)} min old`
const counts = (record: Record<string, number>, prefix = '') => Object.entries(record).map(([key, value]) => `${prefix}${key}: ${value}`).join(', ') || 'none'

export function renderWorldStatus(s: WorldStatus): string {
  const lines = [
    `World status at ${s.generatedAt}`,
    `Accounts: ${s.accounts.total} (${s.accounts.active} active, ${s.accounts.deleted} deleted)`,
    `Players active: ${s.players.activeLastHour} in the last hour, ${s.players.activeLast24Hours} in 24 h (of ${s.players.total})`,
    `Open sessions: ${s.openSessions}`,
    `Save versions: ${counts(s.saveVersions, 'v')}`,
    `Migrations: ${s.migrations.applied} applied of ${s.migrations.files} files` +
      (s.migrations.pending.length ? `; PENDING: ${s.migrations.pending.join(', ')}` : '; none pending') +
      (s.migrations.unknownApplied.length ? `; applied but no file: ${s.migrations.unknownApplied.join(', ')}` : ''),
    `Feedback: ${counts(s.feedback.byKind)}`,
    ...s.feedback.newest.map((row) => `  ${row.created_at} ${row.kind}/${row.category} ${row.preview}`),
    `Backups: ${s.backups.count}` + (s.backups.newest ? `; newest ${s.backups.newest.id} (${age(s.backups.newest.ageMs)})` : ''),
    `Data directory: ${size(s.dataDirectory.bytes)} (${s.dataDirectory.path})`,
  ]
  return lines.join('\n')
}
