import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { convertEscrowedBuds } from '../../server/progression-migration.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { SPECIES } from '../../src/data/catalog.ts'
import { budLevelForXp, createPlayer, levelForXp, SAVE_VERSION } from '../../src/game/index.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { PlayerView } from '../../src/game/types.ts'
import { FIXTURE_PASSWORD } from '../../tools/fixtures.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname) || destination.pathname !== '/idle_buds_test') {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 4 })
const origin = 'http://127.0.0.1:4173'
const now = Date.parse('2026-11-30T10:00:00.000Z')
let app: Awaited<ReturnType<typeof buildApp>>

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
  return (Array.isArray(entry) ? entry[0] : entry)!.split(';')[0]
}

describe('progression save version 3', () => {
  it('loads a version-2 save through the real API, preserves levels, and writes it back as the current version', async () => {
    const cookie = await register('veteran')
    const old = createPlayer('veteran', now, 'old-save')
    old.version = 2
    old.unlockedZones = ['earth', 'glassreach']
    old.xp.Melee = 8 * 29 * 30 // old level 30
    old.xp.Fishing = 8 * 6 * 7 // old level 7; Fishing 3 and 5 content now needs 10 and 22
    addBud(old, 'pebbleback', rollGenetics(SPECIES.pebbleback, eventRandom(old, 'bud')))
    old.buds[0].xp = 10 * 39 * 40 // old Bud level 40
    await pool.query('UPDATE players p SET state = $2 FROM accounts a WHERE p.account_id = a.id AND a.username = $1', ['veteran', old])

    const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
    expect(response.statusCode, response.body).toBe(200)
    const { state, summary } = response.json<{ state: PlayerView; summary: { xp: object; budXp: object } }>()
    expect(state.version).toBe(SAVE_VERSION)
    expect(levelForXp(state.xp.Melee)).toBe(30)
    expect(levelForXp(state.xp.Fishing)).toBe(22)
    expect(budLevelForXp(state.buds[0].xp)).toBe(40)
    expect(summary.xp).toEqual({})
    expect(summary.budXp).toEqual({})

    const { rows: [row] } = await pool.query('SELECT state FROM players p JOIN accounts a ON a.id = p.account_id WHERE a.username = $1', ['veteran'])
    expect(row.state.version).toBe(SAVE_VERSION)
    expect(row.state.xp.Melee).toBe(state.xp.Melee)
    const reload = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
    expect(reload.json<{ state: PlayerView }>().state.xp).toEqual(state.xp)
  })

  it('accepts the current version and rejects other versions in the database constraint', async () => {
    const cookie = await register('constraint')
    expect(cookie).toBeTruthy()
    const state = createPlayer('constraint', now, 'v3')
    await expect(pool.query('UPDATE players SET state = $1 WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [state, 'constraint'])).resolves.toBeTruthy()
    await expect(pool.query('UPDATE players SET state = jsonb_set($1::jsonb, \'{version}\', \'5\') WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [state, 'constraint'])).rejects.toThrow()
  })

  it('converts an escrowed old-curve Bud once, preserving its level', async () => {
    await register('seller')
    const { rows: [owner] } = await pool.query<{ id: string }>('SELECT id FROM accounts WHERE username = $1', ['seller'])
    const old = createPlayer('seller', now, 'escrow')
    addBud(old, 'pebbleback', rollGenetics(SPECIES.pebbleback, eventRandom(old, 'bud')))
    const bud = { ...old.buds[0], xp: 10 * 59 * 60 + 100 } // old level 60
    const id = randomUUID()
    await pool.query(
      `INSERT INTO market_listings (id, owner_id, side, asset_kind, instance_id, instance, remaining, unit_price, created_at)
       VALUES ($1,$2,'sell','bud',$3,$4,1,10,$5)`, [id, owner.id, bud.id, bud, new Date(now)])
    expect(await convertEscrowedBuds((text, values) => pool.query(text, values))).toBe(1)
    const { rows: [listing] } = await pool.query<{ instance: typeof bud }>('SELECT instance FROM market_listings WHERE id = $1', [id])
    expect(budLevelForXp(listing.instance.xp)).toBe(60)
    expect(listing.instance.xp).toBeGreaterThan(bud.xp)
    expect({ ...listing.instance, xp: 0 }).toEqual({ ...bud, xp: 0 })
  })
})
