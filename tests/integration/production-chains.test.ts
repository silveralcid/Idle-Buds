import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand, publicState } from '../../src/game/index.ts'
import { productionChainPreview } from '../../src/game/production-chains.ts'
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
const craft = (recipeId: string, count: number) => ({ kind: 'craft' as const, recipeId, count })
const tunerStock = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 }
const orders = [craft('portal-compound', 1), craft('portal-tuner', 2)]

function command(state: PlayerView, root = craft('portal-tuner', 2), workerId = 'tender'): GameCommand {
  const preview = productionChainPreview(state, root, workerId)
  expect(preview.error).toBeUndefined()
  expect(preview.expected).toBeTypeOf('string')
  return { type: 'applyProductionChain', root, workerId, choices: {}, expected: preview.expected! }
}
async function register(username: string, fixture: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, value: GameCommand, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command: value } })
async function ok(cookie: string, value: GameCommand, id?: string) {
  const response = await send(cookie, value, id)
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
  now = Date.parse('2026-12-03T03:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('fixed crafting chains through real PostgreSQL transactions', () => {
  it('applies once across concurrent retries, persists ordinary work and separate saved intent through restart, and finishes exactly once', async () => {
    const fixture = progressedFixture('chain_persist', now)
    fixture.inventory = tunerStock
    const cookie = await register('chain_persist', fixture)
    const apply = command(publicState(fixture))
    const id = randomUUID()
    const responses = await Promise.all([send(cookie, apply, id), send(cookie, apply, id)])
    responses.forEach(response => expect(response.statusCode, response.body).toBe(200))
    expect(responses[0].json()).toEqual(responses[1].json())
    const applied = responses[0].json<Response>()
    expect(applied.state.activities.tender).toMatchObject({ order: orders[0], queue: [orders[1]], remainingCount: 1 })
    expect(applied.state.inventory).toEqual(tunerStock)
    expect(applied.state.productionPlans).toBeUndefined()
    expect(applied.state.productionSetups).toBeUndefined()
    const saved = await ok(cookie, { type: 'authorProductionPlan', slot: 1, plan: { name: 'Fixed tuner chain', orders }, expected: 'null' })
    expect(saved.state.activities).toEqual(applied.state.activities)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(cookie)).toEqual(saved.state)
    now += 19_000
    const completed = await player(cookie)
    expect(completed.inventory).toEqual({})
    expect(completed.equipment).toHaveLength(2)
    expect(completed.equipment.every(gear => gear.definitionId === 'portal-tuner')).toBe(true)
    expect(completed.stats.crafted).toBe(fixture.stats.crafted + 3)
    expect(completed.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(completed.productionPlans).toEqual([null, { name: 'Fixed tuner chain', orders }])
    expect((await send(cookie, apply, id)).json()).toEqual(applied)
    expect(await player(cookie)).toEqual(completed)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
    expect((await send(cookie, { ...apply, workerId: fixture.buds[0].id } as GameCommand, id)).statusCode).toBe(409)
  })

  it('enforces authenticated worker ownership, rejects forged fields and leaves the other account unchanged', async () => {
    const ownerFixture = progressedFixture('chain_owner', now)
    ownerFixture.inventory = { scrap: 3 }
    const otherFixture = progressedFixture('chain_other', now)
    otherFixture.inventory = { scrap: 3 }
    const owner = await register('chain_owner', ownerFixture)
    const other = await register('chain_other', otherFixture)
    const apply = command(publicState(ownerFixture), craft('capture-kit', 1), ownerFixture.buds[0].id)
    expect((await send('', apply)).statusCode).toBe(401)
    const foreign = await send(other, apply)
    expect(foreign.statusCode).toBe(409)
    expect(foreign.json<Response>().message).toMatch(/unavailable|owned/i)
    expect((await send(owner, { ...apply, accountId: 'chain_other' } as unknown as GameCommand)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(publicState(ownerFixture))
    expect(await player(other)).toEqual(publicState(otherFixture))
    const applied = await ok(owner, apply)
    expect(applied.state.activities[ownerFixture.buds[0].id].order).toEqual(craft('capture-kit', 1))
    expect(await player(other)).toEqual(publicState(otherFixture))
  })

  it('reconciles elapsed production before rejecting a stale compiled sequence and replays the failure receipt safely', async () => {
    let fixture = progressedFixture('chain_stale', now)
    fixture.inventory = tunerStock
    fixture = applyCommand(fixture, { type: 'startActivity', order: craft('portal-compound', 1) }, now).state
    const cookie = await register('chain_stale', fixture)
    const stale = command(publicState(fixture))
    const id = randomUUID()
    now += 5_000 // Existing synthesis has now earned the second compound, shortening the chain.
    const denied = await send(cookie, stale, id)
    expect(denied.statusCode).toBe(409)
    expect(denied.json<Response>().message).toMatch(/changed/i)
    const after = denied.json<Response>().state
    expect(after.inventory).toEqual({ 'portal-compound': 2, scrap: 4, fiber: 4 })
    expect(after.stats.crafted).toBe(fixture.stats.crafted + 1)
    expect(after.activities.tender).toMatchObject({ order: craft('portal-compound', 1), status: 'complete', queue: [] })
    const refreshed = command(after)
    const applied = await ok(cookie, refreshed)
    expect(applied.state.activities.tender).toMatchObject({ order: craft('portal-tuner', 2), queue: [] })
    expect((await send(cookie, stale, id)).json()).toEqual(denied.json())
    expect(await player(cookie)).toEqual(applied.state)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
  })

  it('rejects a newly locked final order atomically and preserves selected partial work, unselected work and saved plans', async () => {
    let fixture = progressedFixture('chain_final', now)
    fixture.inventory = { scrap: 3, basalt: 2, driftwood: 3, eel: 1, 'portal-compound': 1, resin: 1, 'mirror-bloom': 1 }
    fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } }, now).state
    fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 10 } }, now).state
    now += 1_000
    fixture = applyCommand(fixture, { type: 'pauseActivity' }, now).state
    fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[1].id }, now).state
    fixture.productionPlans = [{ name: 'Unrelated saved plan', orders: [craft('capture-kit', 2)] }]
    const apply = command(publicState(fixture), craft('tide-resonator', 1))
    fixture.discoveries = []
    const cookie = await register('chain_final', fixture)
    const before = await player(cookie)
    const id = randomUUID()
    const results = await Promise.all([send(cookie, apply, id), send(cookie, apply, id)])
    results.forEach(result => expect(result.statusCode, result.body).toBe(409))
    expect(results[0].json()).toEqual(results[1].json())
    expect(results[0].json<Response>().message).toMatch(/Discover|patrol|prerequisite/i)
    expect(await player(cookie)).toEqual(before)
    await pool.query(`UPDATE players SET state=jsonb_set(state,'{discoveries}','["tide-resonator"]') WHERE account_id=(SELECT id FROM accounts WHERE username='chain_final')`)
    expect((await send(cookie, apply, id)).json()).toEqual(results[0].json())
    const applied = await ok(cookie, apply)
    expect(applied.state.activities.tender).toMatchObject({ order: craft('prism-compound', 1), queue: [craft('tide-compound', 1), craft('tide-resonator', 1)] })
    expect(applied.state.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
    expect(applied.state.productionPlans).toEqual(before.productionPlans)
    expect(applied.state.inventory).toEqual(before.inventory)
  })
})
