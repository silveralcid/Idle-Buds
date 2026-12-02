import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { SPECIES, ZONES } from '../../src/data/catalog.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { hasDiscoveredSpecies, ownsSpecies, recordSpecies } from '../../src/game/collection.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture, progressedFixture } from '../../tools/fixtures.ts'

const url = process.env.DATABASE_URL
if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with npm run test:integration.')
assertTestDatabase(url)
const pool = new Pool({ connectionString: url, max: 4 })
const origin = 'http://127.0.0.1:4173'
let app: Awaited<ReturnType<typeof buildApp>>
let now: number

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-02T10:00:00.000Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  const header = response.headers['set-cookie']
  const cookie = (Array.isArray(header) ? header[0] : header)!.split(';')[0]
  await pool.query('UPDATE players SET state = $1, foreground_at = $2 WHERE account_id = (SELECT id FROM accounts WHERE username = $3)', [state, now, username])
  return cookie
}

async function read(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<{ state: PlayerView }>().state
}

function send(cookie: string, command: GameCommand | WorldCommand | object, id: string = randomUUID()) {
  return app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
}

async function command(cookie: string, input: GameCommand | WorldCommand, id?: string) {
  const response = await send(cookie, input, id)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<{ state: PlayerView; message: string }>()
}

describe('discovery and capture through the authoritative API', () => {
  it('retains the migrated seller discovery after the last specimen sells, records the buyer once, and persists distinct filters', async () => {
    const legacy = progressedFixture('seller', now)
    legacy.buds = []
    legacy.formation = []
    addBud(legacy, 'breakwater', rollGenetics(SPECIES.breakwater, eventRandom(legacy, 'last-breakwater')))
    legacy.version = 3
    legacy.captureFilters = [{ condition: 'new', itemId: 'capture-kit' }]
    Reflect.deleteProperty(legacy, 'speciesLog')
    const seller = await register('seller', legacy)
    const buyer = await register('buyer', progressedFixture('buyer', now))
    const migrated = await read(seller)
    expect(migrated.captureFilters).toEqual([{ condition: 'new', itemId: 'capture-kit' }])
    expect(migrated.speciesLog).toEqual({ breakwater: { caught: 0, hatched: 0, received: 0, firstAt: now, migrated: true } })

    await command(seller, { type: 'market.list', asset: { kind: 'bud', instanceId: legacy.buds[0].id }, quantity: 1, unitPrice: 10 })
    const response = await app.inject({ method: 'GET', url: '/api/world', headers: { cookie: buyer } })
    expect(response.statusCode, response.body).toBe(200)
    const listingId = response.json<WorldView>().listings[0].id
    const fill = { type: 'market.fill', listingId, quantity: 1 } as const
    const receipt = randomUUID()
    const received = await command(buyer, fill, receipt)
    expect(received.state.speciesLog.breakwater).toEqual({ caught: 0, hatched: 0, received: 1, firstAt: now })
    expect(await command(buyer, fill, receipt)).toEqual(received)
    expect((await read(buyer)).buds.filter((bud) => bud.speciesId === 'breakwater')).toHaveLength(1)
    const sold = await read(seller)
    expect(ownsSpecies(sold, 'breakwater')).toBe(false)
    expect(hasDiscoveredSpecies(sold, 'breakwater')).toBe(true)
    expect(sold.speciesLog).toEqual(migrated.speciesLog)

    const filter = { type: 'setCaptureFilters', filters: [{ condition: 'undiscovered', itemId: 'prism-kit' }] } as const
    await command(seller, { ...filter, filters: [...filter.filters] })
    const bad = await send(seller, { type: 'setCaptureFilters', filters: [{ condition: 'undiscovered', value: 'breakwater', itemId: 'prism-kit' }] })
    expect(bad.statusCode).toBe(400)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    const reloaded = await read(seller)
    expect(reloaded.captureFilters).toEqual(filter.filters)
    expect(reloaded.speciesLog).toEqual(migrated.speciesLog)
    expect((await read(buyer)).captureFilters).toEqual([{ condition: 'any', itemId: 'capture-kit' }])
    expect((await send('', { ...filter, filters: [...filter.filters] })).statusCode).toBe(401)
  })

  it('applies never-discovered to offline encounter completion and keeps old unowned rules consuming exactly one device', async () => {
    const seed = preparedFixture('hunter', now, [], 40)
    for (const id of Object.keys(ZONES.earth.encounters)) recordSpecies(seed, id, 'received', now)
    seed.captureFilters = [{ condition: 'undiscovered', itemId: 'capture-kit' }]
    const cookie = await register('hunter', seed)
    const start = { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } } as const
    const started = await command(cookie, start)
    now = started.state.activities.tender.nextAt!
    const skipped = await read(cookie)
    expect(skipped.lastEncounter?.battle.winner).toBe('left')
    expect(skipped.lastEncounter?.capture).toEqual({ outcome: 'skipped', reason: 'No capture filter matched.' })
    expect(skipped.inventory['capture-kit']).toBe(30)
    expect(skipped.buds).toHaveLength(0)

    await command(cookie, { type: 'setCaptureFilters', filters: [{ condition: 'new', itemId: 'capture-kit' }] })
    const receipt = randomUUID()
    const restarted = await command(cookie, start, receipt)
    now = restarted.state.activities.tender.nextAt!
    const attempted = await read(cookie)
    expect(attempted.lastEncounter?.battle.winner).toBe('left')
    expect(['caught', 'failed']).toContain(attempted.lastEncounter?.capture.outcome)
    expect(attempted.inventory['capture-kit']).toBe(29)
    expect(attempted.stats.battles).toBe(seed.stats.battles + 2)
    expect(await command(cookie, start, receipt)).toEqual(restarted)
    const reloaded = await read(cookie)
    expect(reloaded.inventory['capture-kit']).toBe(29)
    expect(reloaded.stats.battles).toBe(attempted.stats.battles)
    expect(Object.keys(reloaded.speciesLog).sort()).toEqual(Object.keys(seed.speciesLog).sort())
  })
})
