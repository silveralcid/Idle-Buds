import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand } from '../../src/game/index.ts'
import { productionPlanApplySnapshot, productionPlanDeletionSnapshot } from '../../src/game/production-plans.ts'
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

async function register(username: string, fixture?: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  if (fixture) await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}

const send = (cookie: string, command: GameCommand, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
async function ok(cookie: string, command: GameCommand, id?: string) {
  const response = await send(cookie, command, id)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<Response>()
}
async function player(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<Response>().state
}

beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-02T12:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('saved production plans through authenticated transactional commands', () => {
  it('persists named plans across restart and applies a batch exactly once across concurrent retries', async () => {
    const state = progressedFixture('planner', now)
    state.inventory = { scrap: 10, fiber: 1 }
    const cookie = await register('planner', state)
    await ok(cookie, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    await ok(cookie, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } })
    const saveId = randomUUID()
    const save = { type: 'saveProductionPlan', slot: 0, name: 'Supplies' } as const
    const saved = await ok(cookie, save, saveId)
    await ok(cookie, { type: 'stopActivity' })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect((await player(cookie)).productionPlans).toEqual(saved.state.productionPlans)
    expect(await ok(cookie, save, saveId)).toEqual(saved)
    expect((await player(cookie)).activities).toEqual({})

    const id = randomUUID()
    const apply = { type: 'applyProductionPlan', slot: 0, expected: productionPlanApplySnapshot(await player(cookie), 0, 'tender') } as const
    const responses = await Promise.all([send(cookie, apply, id), send(cookie, apply, id)])
    responses.forEach((response) => expect(response.statusCode, response.body).toBe(200))
    expect(responses[0].json()).toEqual(responses[1].json())
    expect(responses[0].json<Response>().state.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }])
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
    now += 17_000
    const completed = await player(cookie)
    expect(completed.inventory).toEqual({ 'capture-kit': 2 })
    expect(completed.stats.crafted).toBe(state.stats.crafted + 3)
    expect(completed.equipment).toHaveLength(1)
    expect(completed.equipment[0]).toMatchObject({ definitionId: 'scrap-blade', maker: 'planner' })
    expect(completed.activities.tender).toMatchObject({ status: 'complete', queue: [], remainingCount: 0 })
    expect((await send(cookie, apply, id)).json()).toEqual(responses[0].json())
    expect(await player(cookie)).toEqual(completed)

    await ok(cookie, { type: 'renameProductionPlan', slot: 0, name: 'Ready again' })
    const renamed = await player(cookie)
    expect(renamed.productionPlans?.[0]?.name).toBe('Ready again')
    await ok(cookie, { type: 'clearProductionPlan', slot: 0, expected: productionPlanDeletionSnapshot(renamed, 0) })
    const deleted = await player(cookie)
    expect(deleted.productionPlans).toBeUndefined()
    expect(deleted.activities).toEqual(renamed.activities)
  })

  it('isolates plans and workers by authenticated account, rejects forged fields and unauthenticated requests', async () => {
    const fixture = progressedFixture('owner', now)
    const owner = await register('owner', fixture)
    const other = await register('other')
    await ok(owner, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } })
    await ok(owner, { type: 'saveProductionPlan', slot: 0, name: 'Mine' })
    const before = await player(owner)
    const requestId = randomUUID()
    expect((await send('', { type: 'applyProductionPlan', slot: 0 }, requestId)).statusCode).toBe(401)
    const foreignPlan = await send(other, { type: 'applyProductionPlan', slot: 0, expected: productionPlanApplySnapshot(await player(other), 0, 'tender') }, requestId)
    expect(foreignPlan.statusCode).toBe(409)
    expect(foreignPlan.json<Response>().message).toBe('This production plan slot is empty.')
    const foreignWorker = await send(other, { type: 'saveProductionPlan', slot: 0, name: 'Stolen', workerId: fixture.buds[0].id })
    expect(foreignWorker.statusCode).toBe(409)
    expect(foreignWorker.json<Response>().message).toBe('This Bud is unavailable.')
    const forged = await send(other, { type: 'applyProductionPlan', slot: 0, accountId: 'owner' } as unknown as GameCommand)
    expect(forged.statusCode).toBe(400)
    expect(await player(owner)).toEqual(before)
    expect((await player(other)).productionPlans).toBeUndefined()
  })

  it('stores a failed application receipt without replacing valid existing work and requires a new id after fixing prerequisites', async () => {
    const fixture = progressedFixture('locked', now)
    fixture.discoveries = []
    fixture.productionPlans = [{ name: 'Future', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }] }]
    const cookie = await register('locked', fixture)
    await ok(cookie, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 4 } })
    await ok(cookie, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 3 } })
    const before = await player(cookie)
    const command = { type: 'applyProductionPlan', slot: 0, expected: productionPlanApplySnapshot(before, 0, 'tender') } as const
    const id = randomUUID()
    const failed = await send(cookie, command, id)
    expect(failed.statusCode).toBe(409)
    expect(failed.json<Response>().message).toBe('Discover this recipe before crafting it.')
    expect(failed.json<Response>().state).toEqual(before)
    expect(await player(cookie)).toEqual(before)
    await pool.query(`UPDATE players SET state=jsonb_set(state,'{discoveries}','["tide-resonator"]') WHERE account_id=(SELECT id FROM accounts WHERE username='locked')`)
    expect((await send(cookie, command, id)).json()).toEqual(failed.json())
    const fresh = await ok(cookie, command)
    expect(fresh.state.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 1 }, queue: [{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }] })
  })

  it('applies a plan to an eligible owned Bud without moving other work or touching pending rewards', async () => {
    let fixture = progressedFixture('helper', now)
    const worker = fixture.buds[0].id
    fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } }, now).state
    fixture = applyCommand(fixture, { type: 'saveProductionPlan', slot: 1, name: 'Kits' }, now).state
    fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } }, now).state
    fixture.inventory = {}
    const cookie = await register('helper', fixture)
    const applied = await ok(cookie, { type: 'applyProductionPlan', slot: 1, workerId: worker, expected: productionPlanApplySnapshot(fixture, 1, worker) })
    expect(applied.state.activities.tender).toEqual(fixture.activities.tender)
    expect(applied.state.activities[worker]).toMatchObject({ workerId: worker, status: 'blocked', stopReason: 'Missing required inputs.', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    expect(applied.state.buds).toEqual(fixture.buds)
    expect(applied.state.pendingRewards).toEqual(fixture.pendingRewards)
    expect(applied.state.coins).toBe(fixture.coins)
  })
})
