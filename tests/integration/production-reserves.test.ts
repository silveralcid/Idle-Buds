import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, publicState } from '../../src/game/index.ts'
import { productionChainPreview } from '../../src/game/production-chains.ts'
import { productionInputStock } from '../../src/game/production-reserves.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, progressedFixture } from '../../tools/fixtures.ts'

const url = process.env.DATABASE_URL
if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with the disposable integration runner.')
assertTestDatabase(url)
const pool = new Pool({ connectionString: url })
const origin = 'http://127.0.0.1:4173'
let now: number
let app: Awaited<ReturnType<typeof buildApp>>
interface Response { state: PlayerView; message: string }
const craft = (recipeId: string, count = 1) => ({ kind: 'craft' as const, recipeId, count })
const reserve = (itemId: string, floor: number): GameCommand => ({ type: 'setProductionReserve', itemId, floor })

async function register(username: string, fixture: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand | WorldCommand, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
async function ok(cookie: string, command: GameCommand | WorldCommand, id?: string) {
  const response = await send(cookie, command, id)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<Response>()
}
async function player(cookie: string): Promise<PlayerView> {
  const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<Response>().state
}

beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-03T06:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('production floors through real PostgreSQL authority and persistence', () => {
  it('persists a mid-cycle edit and earned hold across reload, retains an explicit pause, and retries release exactly once', async () => {
    let fixture = progressedFixture('reserve_hold', now)
    fixture.inventory = { scrap: 9 }
    fixture = applyCommand(fixture, { type: 'startActivity', order: craft('capture-kit', 2) }, now).state
    const cookie = await register('reserve_hold', fixture)
    now += 2_000
    const editId = randomUUID()
    const edits = await Promise.all([send(cookie, reserve('scrap', 7), editId), send(cookie, reserve('scrap', 7), editId)])
    edits.forEach(response => expect(response.statusCode, response.body).toBe(200))
    expect(edits[0].json()).toEqual(edits[1].json())
    const edited = edits[0].json<Response>().state
    expect(edited.productionReserves).toEqual({ scrap: 7 })
    expect(edited.activities.tender).toMatchObject({ nextAt: fixture.lastAt + 5_000, remainingMs: 3_000, status: 'running', remainingCount: 2 })
    expect(edited.inventory).toEqual({ scrap: 9 })
    now += 3_000
    const held = await player(cookie)
    expect(held.activities.tender).toMatchObject({ reserveHeld: true, remainingMs: 0, nextAt: null, remainingCount: 2, status: 'blocked' })
    expect(held.stats.crafted).toBe(fixture.stats.crafted)
    expect(held.xp).toEqual(fixture.xp)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(cookie)).toEqual(held)
    await ok(cookie, { type: 'pauseActivity' })
    const releaseId = randomUUID()
    const release = await ok(cookie, reserve('scrap', 0), releaseId)
    expect(release.state.activities.tender).toMatchObject({ reserveHeld: true, remainingMs: 0, status: 'paused', nextAt: null })
    expect(release.state.productionReserves).toBeUndefined()
    now += 10_000
    const paused = await player(cookie)
    expect(paused.inventory).toEqual({ scrap: 9 })
    expect(paused.stats.crafted).toBe(fixture.stats.crafted)
    await ok(cookie, { type: 'resumeActivity' })
    const completed = await player(cookie)
    expect(completed.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(completed.activities.tender).toMatchObject({ nextAt: now + 5_000, remainingMs: 5_000, remainingCount: 1 })
    now += 5_000
    const final = await player(cookie)
    expect(final.inventory).toEqual({ scrap: 3, 'capture-kit': 2 })
    expect(final.stats.crafted).toBe(fixture.stats.crafted + 2)
    expect(final.xp.Crafting - fixture.xp.Crafting).toBe(24)
    expect(final.activities.tender.status).toBe('complete')
    expect((await send(cookie, reserve('scrap', 0), releaseId)).json()).toEqual(release)
    expect(await player(cookie)).toEqual(final)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [releaseId])
    expect(receipt.n).toBe(1)
  })

  it('serializes the eighth-floor limit, isolates accounts and rejects invalid changes without altering saved or live work', async () => {
    const fixture = progressedFixture('reserve_owner', now)
    fixture.inventory = { scrap: 3 }
    fixture.productionReserves = Object.fromEntries(['scrap', 'fiber', 'quartz', 'basalt', 'greens', 'minnow', 'skater'].map(id => [id, 2]))
    fixture.productionPlans = [{ name: 'Tomorrow', orders: [craft('capture-kit', 2)] }]
    const otherFixture = progressedFixture('reserve_other', now)
    otherFixture.inventory = { scrap: 3 }
    const owner = await register('reserve_owner', fixture)
    const other = await register('reserve_other', otherFixture)
    expect((await send('', reserve('scrap', 1))).statusCode).toBe(401)
    expect((await send(owner, { ...reserve('scrap', 1), accountId: 'reserve_other' } as unknown as GameCommand)).statusCode).toBe(400)
    const ids = [randomUUID(), randomUUID()]
    const commands = [reserve('eel', 3), reserve('portal-dust', 4)]
    const attempts = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(attempts.map(response => response.statusCode).sort()).toEqual([200, 409])
    const after = await player(owner)
    expect(Object.keys(after.productionReserves!)).toHaveLength(8)
    expect(after.productionPlans).toEqual(fixture.productionPlans)
    expect(after.activities).toEqual(fixture.activities)
    expect(after.inventory).toEqual(fixture.inventory)
    expect(await player(other)).toEqual(publicState(otherFixture))
    for (let index = 0; index < attempts.length; index++) expect((await send(owner, commands[index], ids[index])).json()).toEqual(attempts[index].json())
    for (const command of [reserve('coins', 1), reserve('scrap-blade', 1), reserve('unknown', 1)]) expect((await send(owner, command)).statusCode).toBe(409)
    for (const command of [reserve('scrap', -1), reserve('scrap', 1.5), reserve('scrap', 10_001)]) expect((await send(owner, command)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(after)
    const retired = { ...fixture, productionReserves: { 'retired-input': 3 } }
    await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [retired, 'reserve_owner'])
    expect((await ok(owner, reserve('retired-input', 0))).state.productionReserves).toBeUndefined()
    expect(await player(other)).toEqual(publicState(otherFixture))
  })

  it('reconciles completion before a floor edit and does not retroactively consume or re-award the earned cycle', async () => {
    let fixture = progressedFixture('reserve_time', now)
    fixture.inventory = { scrap: 9 }
    fixture = applyCommand(fixture, { type: 'startActivity', order: craft('capture-kit', 3) }, now).state
    const cookie = await register('reserve_time', fixture)
    now += 5_000
    const edited = await ok(cookie, reserve('scrap', 6))
    expect(edited.state.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(edited.state.stats.crafted).toBe(fixture.stats.crafted + 1)
    expect(edited.state.activities.tender).toMatchObject({ nextAt: now + 5_000, remainingCount: 2, status: 'running' })
    now += 5_000
    const held = await player(cookie)
    expect(held.activities.tender).toMatchObject({ reserveHeld: true, remainingMs: 0, remainingCount: 2 })
    expect(held.inventory).toEqual(edited.state.inventory)
    await ok(cookie, reserve('scrap', 0))
    const released = await player(cookie)
    expect(released.inventory).toEqual({ scrap: 3, 'capture-kit': 2 })
    expect(released.xp.Crafting - fixture.xp.Crafting).toBe(24)
    now += 5_000
    const final = await player(cookie)
    expect(final.inventory).toEqual({ 'capture-kit': 3 })
    expect(final.stats.crafted).toBe(fixture.stats.crafted + 3)
    expect(final.activities.tender.status).toBe('complete')
    expect(await player(cookie)).toEqual(final)
  })

  it('keeps market escrow, selling and clan contributions outside production protection', async () => {
    const fixture = progressedFixture('reserve_trade', now)
    fixture.inventory = { scrap: 10, fiber: 4, 'capture-kit': 2 }
    fixture.productionReserves = { scrap: 10, fiber: 4, 'capture-kit': 2 }
    const cookie = await register('reserve_trade', fixture)
    const listed = await ok(cookie, { type: 'market.list', asset: { kind: 'item', itemId: 'scrap' }, quantity: 5, unitPrice: 1 })
    expect(listed.state.inventory.scrap).toBe(5)
    expect(productionInputStock(listed.state, 'scrap')).toEqual({ owned: 5, floor: 10, protected: 5, spendable: 0, floorDeficit: 5 })
    const sold = await ok(cookie, { type: 'store.sell', itemId: 'capture-kit', quantity: 1 })
    expect(sold.state.inventory['capture-kit']).toBe(1)
    await ok(cookie, { type: 'clan.create', name: 'Reserve workers' })
    const contributed = await ok(cookie, { type: 'clan.contribute', quantity: 4 })
    expect(contributed.state.inventory.fiber).toBeUndefined()
    expect(contributed.state.productionReserves).toEqual(fixture.productionReserves)
    const { rows: [listing] } = await pool.query("SELECT remaining FROM market_listings WHERE owner_id=(SELECT id FROM accounts WHERE username='reserve_trade')")
    expect(listing.remaining).toBe(5)
  })

  it('persists and executes a reserve-aware fixed chain leaving its intermediate floor after an idempotent application', async () => {
    const fixture = progressedFixture('reserve_chain', now)
    fixture.inventory = { 'portal-dust': 3, greens: 3, scrap: 2, fiber: 2 }
    fixture.productionReserves = { 'portal-compound': 2 }
    const cookie = await register('reserve_chain', fixture)
    const root = craft('portal-tuner')
    const preview = productionChainPreview(publicState(fixture), root, 'tender')
    expect(preview.error).toBeUndefined()
    expect(preview.orders).toEqual([craft('portal-compound', 3), root])
    const command: GameCommand = { type: 'applyProductionChain', root, workerId: 'tender', choices: {}, expected: preview.expected! }
    const id = randomUUID()
    const applied = await ok(cookie, command, id)
    expect(applied.state.inventory).toEqual(fixture.inventory)
    expect(applied.state.activities.tender).toMatchObject({ order: craft('portal-compound', 3), queue: [root], remainingCount: 3 })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(cookie)).toEqual(applied.state)
    now += 22_000
    const completed = await player(cookie)
    expect(completed.inventory).toEqual({ 'portal-compound': 2 })
    expect(completed.productionReserves).toEqual({ 'portal-compound': 2 })
    expect(completed.equipment).toHaveLength(1)
    expect(completed.equipment[0].definitionId).toBe('portal-tuner')
    expect(completed.stats.crafted).toBe(fixture.stats.crafted + 4)
    expect(completed.activities.tender.status).toBe('complete')
    expect((await send(cookie, command, id)).json()).toEqual(applied)
    expect(await player(cookie)).toEqual(completed)
    const { rows: [saved] } = await pool.query("SELECT state->>'version' AS version, state->'productionReserves' AS floors FROM players WHERE account_id=(SELECT id FROM accounts WHERE username='reserve_chain')")
    expect(saved).toEqual({ version: '4', floors: { 'portal-compound': 2 } })
  })
})
