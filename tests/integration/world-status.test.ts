import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { preview, renderWorldStatus, worldStatus } from '../../tools/world-status-core.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (destination.pathname !== '/idle_buds_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname)) {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 4 })
const now = new Date('2026-12-01T12:00:00Z')
const nowMs = now.getTime()
const HASH = 'secret-password-hash-do-not-print'
const TOKEN = 'secret-session-token-hash'
const ids = ['1', '2', '3', '4'].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
let dir: string

async function account(index: number, username: string, deleted = false) {
  await pool.query('INSERT INTO accounts (id, username, password_hash, deleted_at) VALUES ($1, $2, $3, $4)',
    [ids[index], username, HASH, deleted ? now : null])
}
async function player(index: number, version: number, lastAt: number) {
  await pool.query('INSERT INTO players (account_id, state) VALUES ($1, $2)',
    [ids[index], JSON.stringify({ version, coins: 5, lastAt })])
}
async function session(index: number, token: string, expires: Date, revoked: Date | null = null) {
  await pool.query('INSERT INTO sessions (token_hash, account_id, expires_at, generation, revoked_at) VALUES ($1, $2, $3, 0, $4)',
    [token, ids[index], expires, revoked])
}
const options = () => ({ now, dataDir: join(dir, 'postgres'), backupsDir: join(dir, 'backups') })

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts CASCADE')
  await pool.query('TRUNCATE feedback')
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = await mkdtemp(join(tmpdir(), 'world-status-'))
})
afterAll(async () => {
  await pool.end()
  await rm(dir, { recursive: true, force: true })
})

describe('worldStatus', () => {
  it('counts accounts, activity, sessions, saves, migrations, feedback, backups and disk', async () => {
    await account(0, 'alpha'); await account(1, 'bravo'); await account(2, 'charlie'); await account(3, 'deleted_x', true)
    await player(0, 4, nowMs - 10 * 60_000)            // active in the last hour
    await player(1, 4, nowMs - 5 * 3_600_000)          // active in 24 h only
    await player(2, 3, nowMs - 3 * 86_400_000)         // idle
    await session(0, TOKEN, new Date(nowMs + 3_600_000))
    await session(1, 'revoked', new Date(nowMs + 3_600_000), now)
    await session(2, 'expired', new Date(nowMs - 1000))
    const long = `${'x'.repeat(30)}\nline two ${String.fromCharCode(27)}[2J ${'y'.repeat(80)}`
    await pool.query(`INSERT INTO feedback (username, kind, category, message, context, created_at) VALUES
      ('alpha', 'bug', 'gameplay', $1, '{}', $2),
      ('bravo', 'feedback', 'idea', 'older', '{}', $3),
      ('bravo', 'bug', 'ui', 'oldest', '{}', $4), ('c', 'error', 'crash', 'e1', '{}', $4),
      ('c', 'error', 'crash', 'e2', '{}', $4), ('c', 'error', 'crash', 'e3', '{}', $4)`,
    [long, new Date(nowMs - 1000), new Date(nowMs - 2000), new Date(nowMs - 9000)])
    await mkdir(join(dir, 'backups', '20261201T100000Z'), { recursive: true })
    await mkdir(join(dir, 'backups', 'pre-restore-x'), { recursive: true })
    await writeFile(join(dir, 'backups', '20261201T100000Z', 'manifest.json'),
      JSON.stringify({ format: 1, id: '20261201T100000Z', createdAt: '2026-12-01T10:00:00.000Z', files: [] }))
    await mkdir(join(dir, 'postgres'), { recursive: true })
    await writeFile(join(dir, 'postgres', 'file'), Buffer.alloc(1234))

    const status = await worldStatus(pool, options())
    expect(status.accounts).toEqual({ total: 4, active: 3, deleted: 1 })
    expect(status.players).toEqual({ total: 3, activeLastHour: 1, activeLast24Hours: 2 })
    expect(status.openSessions).toBe(1)
    expect(status.saveVersions).toEqual({ 3: 1, 4: 2 })
    expect(status.migrations.pending).toEqual([])
    expect(status.migrations.applied).toBe(status.migrations.files)
    expect(status.feedback.byKind).toEqual({ bug: 2, error: 3, feedback: 1 })
    expect(status.feedback.newest).toHaveLength(5)
    expect(status.feedback.newest[0]).toEqual({
      kind: 'bug', category: 'gameplay', created_at: '2026-12-01T11:59:59.000Z', preview: preview(long),
    })
    expect(status.feedback.newest[0].preview).toHaveLength(60)
    expect([...status.feedback.newest[0].preview].some((char) => char.charCodeAt(0) < 32)).toBe(false)
    expect(status.backups).toEqual({ count: 1, newest: { id: '20261201T100000Z', createdAt: '2026-12-01T10:00:00.000Z', ageMs: 2 * 3_600_000 } })
    expect(status.dataDirectory.bytes).toBe(1234)
  })

  it('never exposes hashes, tokens, full bodies or context', async () => {
    await account(0, 'alpha'); await player(0, 4, nowMs)
    await session(0, TOKEN, new Date(nowMs + 1000))
    await pool.query("INSERT INTO feedback (username, kind, category, message, context, created_at) VALUES ('alpha', 'bug', 'ui', $1, $2, $3)",
      [`${'m'.repeat(60)}TAIL-SECRET`, JSON.stringify({ ip: '203.0.113.9' }), now])
    const status = await worldStatus(pool, options())
    for (const text of [JSON.stringify(status), renderWorldStatus(status)]) {
      for (const secret of [HASH, TOKEN, 'TAIL-SECRET', '203.0.113.9']) expect(text).not.toContain(secret)
    }
  })

  it('reports pending migrations and handles an empty world', async () => {
    const status = await worldStatus(pool, { ...options(), migrationsDir: join(dir, 'none') })
    expect(status.migrations.files).toBe(0)
    expect(status.migrations.unknownApplied.length).toBe(status.migrations.applied)
    await mkdir(join(dir, 'm'), { recursive: true })
    await writeFile(join(dir, 'm', '999_future.cjs'), '')
    const pending = await worldStatus(pool, { ...options(), migrationsDir: join(dir, 'm') })
    expect(pending.migrations.pending).toEqual(['999_future'])
    expect(pending.accounts.total).toBe(0)
    expect(pending.backups).toEqual({ count: 0, newest: null })
    expect(pending.dataDirectory.bytes).toBeNull()
  })

  it('reads inside a READ ONLY transaction and changes nothing', async () => {
    await account(0, 'alpha'); await player(0, 4, nowMs)
    const statements: string[] = []
    const spy = {
      connect: async () => {
        const client = await pool.connect()
        const query = client.query.bind(client) as (...args: unknown[]) => unknown
        client.query = ((text: unknown, ...rest: unknown[]) => { statements.push(String(text)); return query(text, ...rest) }) as typeof client.query
        return client
      },
    } as unknown as Pool
    const count = async () => (await pool.query(
      'SELECT (SELECT count(*) FROM accounts) a, (SELECT count(*) FROM players) p, (SELECT count(*) FROM sessions) s, (SELECT count(*) FROM feedback) f, (SELECT count(*) FROM pgmigrations) m')).rows[0]
    const before = await count()
    await worldStatus(spy, options())
    expect(statements[0]).toBe('BEGIN READ ONLY')
    expect(statements.at(-1)).toBe('COMMIT')
    expect(statements.filter((text) => /^\s*(insert|update|delete|truncate|alter|create|drop)/i.test(text))).toEqual([])
    expect(await count()).toEqual(before)
    // PostgreSQL itself enforces it: a write in the same kind of transaction is refused.
    const client = await pool.connect()
    try {
      await client.query('BEGIN READ ONLY')
      await expect(client.query("UPDATE accounts SET username = 'zzz'")).rejects.toThrow(/read-only/)
    } finally { await client.query('ROLLBACK'); client.release() }
  })
})

describe('preview', () => {
  it('flattens whitespace and control characters and truncates', () => {
    expect(preview('a\r\nb\t\u0007c   d')).toBe('a b c d')
    expect(preview('z'.repeat(100))).toHaveLength(60)
  })
})
