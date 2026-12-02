import { Pool } from 'pg'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPlayer } from '../../src/game/index.ts'
import { MESSAGE_LENGTH, playPreflight, renderWorldCheck, worldCheck } from '../../tools/world-check-core.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (destination.pathname !== '/idle_buds_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname)) {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 4 })
const now = new Date('2026-12-01T12:00:00Z')
const HASH = 'secret-password-hash-do-not-print'
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`

async function save(n: number, state: unknown) {
  await pool.query('INSERT INTO accounts (id, username, password_hash) VALUES ($1, $2, $3)', [id(n), `user${n}`, HASH])
  await pool.query('INSERT INTO players (account_id, state) VALUES ($1, $2)', [id(n), JSON.stringify(state)])
}
const old = (version: number) => ({ ...createPlayer('Tester', now.getTime() - 3_600_000, `seed-${version}`), version })
const snapshot = async () => (await pool.query('SELECT account_id, state, foreground_at, pending_summary FROM players ORDER BY account_id')).rows

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts CASCADE')
})
afterAll(() => pool.end())

describe('worldCheck', () => {
  it('loads a current save and migrates v1, v2 and v3 saves', async () => {
    await save(1, createPlayer('Tester', now.getTime() - 3_600_000, 'seed-current'))
    await save(2, old(1)); await save(3, old(2)); await save(4, old(3))
    const before = await snapshot()
    const check = await worldCheck(pool, { now })
    expect(check).toMatchObject({ total: 4, loaded: 4, failures: [], saveVersions: { 1: 1, 2: 1, 3: 1, 4: 1 } })
    expect(renderWorldCheck(check)).toContain('All saves load.')
    expect(await snapshot()).toEqual(before)
  })

  it('reports corrupted saves without throwing, hiding state, or changing the database', async () => {
    await save(1, createPlayer('Tester', now.getTime() - 3_600_000, 'seed-ok'))
    // The table constraint only guarantees an object with a known version and coins, so these pass it and fail the load.
    await save(2, { version: 4, coins: 5, lastAt: 1, secret: HASH })
    await save(3, { version: 1, coins: 5, lastAt: 1 })
    await save(4, { version: 2, coins: 5, lastAt: 1, inventory: 'x' })
    const before = await snapshot()
    const check = await worldCheck(pool, { now })
    expect(check).toMatchObject({ total: 4, loaded: 1 })
    expect(check.failures.map((failure) => failure.accountId)).toEqual([id(2), id(3), id(4)])
    expect(check.failures.map((failure) => failure.version)).toEqual(['4', '1', '2'])
    for (const failure of check.failures) expect(failure.error).not.toBe('')
    for (const failure of check.failures) expect(failure.error.length).toBeLessThanOrEqual(MESSAGE_LENGTH)
    const text = renderWorldCheck(check) + JSON.stringify(check)
    expect(text).toContain('FAILED: 3')
    expect(text).not.toContain(HASH)
    expect(await snapshot()).toEqual(before)
  })

  it('reports an empty world', async () => {
    expect(renderWorldCheck(await worldCheck(pool, { now }))).toContain('Saves: 0 (none)')
  })

  it('feeds the play preflight: a corrupt save refuses, a clean world starts', async () => {
    expect(playPreflight(await worldCheck(pool, { now })).lines).toEqual(['World check: 0 of 0 saves load.'])
    await save(1, { version: 4, coins: 5, lastAt: 1 })
    const verdict = playPreflight(await worldCheck(pool, { now }))
    expect(verdict.start).toBe(false)
    expect(verdict.lines.join(' ')).toContain('FAILED: 1')
  })
})
