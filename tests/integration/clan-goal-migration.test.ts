import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldView } from '../../server/world-types.ts'
import { FIXTURE_PASSWORD } from '../../tools/fixtures.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname) || destination.pathname !== '/idle_buds_test') {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

type Pgm = { sql: (text: string) => void }
const migration = createRequire(import.meta.url)('../../migrations/004_clan_goal_sequence.cjs') as { up: (pgm: Pgm) => void; down: (pgm: Pgm) => void }
const pool = new Pool({ connectionString: testUrl, max: 4 })
const origin = 'http://127.0.0.1:4173'
const now = Date.parse('2026-11-30T10:00:00.000Z')
let app: Awaited<ReturnType<typeof buildApp>>

async function run(direction: 'up' | 'down') {
  let text = ''
  migration[direction]({ sql: (sql) => { text += sql } })
  await pool.query(text)
}

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

async function register(username: string) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin, 'content-type': 'application/json' },
    payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  const entry = response.headers['set-cookie']
  const cookie = (Array.isArray(entry) ? entry[0] : entry)!.split(';')[0]
  const { rows: [account] } = await pool.query<{ id: string }>('SELECT id FROM accounts WHERE username = $1', [username])
  return { cookie, id: account.id }
}

async function clanView(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/world', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<WorldView>().clan
}

describe('migration 004 clan goal sequence', () => {
  it('preserves a completed clan benefit and history and a partial clan progress', async () => {
    const done = await register('finisher')
    const half = await register('halfway')
    const former = await register('former')
    await run('down') // the pre-004 shape, with the old 0..40 caps
    try {
      const finished = randomUUID()
      const partial = randomUUID()
      const almost = randomUUID()
      await pool.query('INSERT INTO clans (id, name, contributions) VALUES ($1,$2,40), ($3,$4,15), ($5,$6,39)',
        [finished, 'finished clan', partial, 'partial clan', almost, 'almost clan'])
      await pool.query('INSERT INTO clan_members (account_id, clan_id, contributed) VALUES ($1,$2,40), ($3,$4,15)', [done.id, finished, half.id, partial])
      await pool.query(
        `INSERT INTO clan_contributions (id, account_id, clan_id, quantity, contributed_at)
          VALUES ($1,$2,$3,40,$10), ($4,$5,$6,15,$10), ($7,$8,$9,7,$10)`,
        [randomUUID(), done.id, finished, randomUUID(), half.id, partial, randomUUID(), former.id, partial, new Date(now)],
      )
      await run('up')

      const { rows: clans } = await pool.query('SELECT name, stage, progress, contributions FROM clans ORDER BY name')
      expect(clans).toEqual([
        { name: 'almost clan', stage: 0, progress: 39, contributions: 39 },
        { name: 'finished clan', stage: 1, progress: 0, contributions: 40 },
        { name: 'partial clan', stage: 0, progress: 15, contributions: 15 },
      ])
      // History survives, including a former member's row with no clan_members row.
      const { rows: history } = await pool.query('SELECT quantity, item_id, stage, account_id = $1 AS former FROM clan_contributions ORDER BY quantity', [former.id])
      expect(history).toEqual([
        { quantity: 7, item_id: 'fiber', stage: 0, former: true },
        { quantity: 15, item_id: 'fiber', stage: 0, former: false },
        { quantity: 40, item_id: 'fiber', stage: 0, former: false },
      ])

      expect(await clanView(done.cookie)).toMatchObject({ completed: 1, bonus: true, progress: 0, contributed: 40, goal: { id: 'field-rations' } })
      expect(await clanView(half.cookie)).toMatchObject({ completed: 0, bonus: false, progress: 15, stageContributed: 15, goal: { id: 'bramble-bundle' } })
      // Lifetime totals are no longer capped at the first goal.
      await expect(pool.query('UPDATE clans SET contributions = 90 WHERE id = $1', [finished])).resolves.toBeTruthy()
    } finally {
      // Always leave the shared test database fully migrated.
      const { rows } = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'clans' AND column_name = 'stage'")
      if (!rows.length) await run('up')
    }
  })
})
