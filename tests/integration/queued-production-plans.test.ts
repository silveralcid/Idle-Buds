import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionPlanQueueSnapshot } from '../../src/game/production-plans.ts'
import type { GameCommand, GameState, PlayerView, ProductionPlan } from '../../src/game/types.ts'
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
const plan: ProductionPlan = { name: 'Supply batch', orders: [
  { kind: 'craft', recipeId: 'capture-kit', count: 2 },
  { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
] }
const tail = { kind: 'gather', nodeId: 'earth-fiber', count: 3 } as const
const expectedQueue = [tail, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }]
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const request = (state: PlayerView, workerId = 'tender'): GameCommand => ({
  type: 'queueProductionPlan', slot: 0, workerId, expected: productionPlanQueueSnapshot(state, 0, workerId),
})

function fixture(name: string, paused = true) {
  let state = progressedFixture(name, paused ? now - 1_000 : now)
  state.formation = []
  state.inventory = { scrap: 30, fiber: 10 }
  state.upgrades.tool = 0
  state.productionPlans = [structuredClone(plan), { name: 'Other saved slot', orders: [tail] }]
  state.productionSetups = [{ name: 'Saved team', workers: [{ workerId: 'tender', orders: [tail] }] }]
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  state = run(state, { type: 'queueActivity', order: tail })
  if (paused) {
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: tail })
    state = run(state, { type: 'pauseActivity' }, now)
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  }
  return state
}

async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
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
  now = Date.parse('2026-12-03T14:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('queued saved plans through authenticated PostgreSQL commands', () => {
  it('persists one append through restart and concurrent duplicate retries while preserving partial work and pending rewards', async () => {
    const state = fixture('queue_persist')
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({
      id: 'queue-pending-' + index, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
    const cookie = await register('queue_persist', state)
    const before = await player(cookie)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null, queue: [tail] })
    expect(before.pendingRewards).toEqual(state.pendingRewards)
    const command = request(before), id = randomUUID()
    const results = await Promise.all([send(cookie, command, id), send(cookie, command, id)])
    results.forEach(response => expect(response.statusCode, response.body).toBe(200))
    expect(results[0].json()).toEqual(results[1].json())
    const queued = results[0].json<Response>()
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, queue: expectedQueue })
    expect(queued.state.activities[state.buds[1].id]).toEqual(before.activities[state.buds[1].id])
    expect({ ...queued.state, activities: before.activities }).toEqual(before)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(cookie)).toEqual(queued.state)
    expect((await send(cookie, command, id)).json()).toEqual(queued)
    expect((await send(cookie, { ...command, workerId: state.buds[1].id } as GameCommand, id)).statusCode).toBe(409)
    expect(await player(cookie)).toEqual(queued.state)
    expect(queued.state.version).toBe(4)
  })

  it('reconciles ordinary elapsed progress before appending without resetting deadlines or consuming future inputs', async () => {
    const cookie = await register('queue_progress', fixture('queue_progress', false))
    const before = await player(cookie), startedAt = now
    const command = request(before)
    now += 1_000
    const queued = await ok(cookie, command)
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, remainingMs: 3_000, queue: expectedQueue })
    expect(queued.state.activities.tender.nextAt).toBe(startedAt + 4_000)
    expect(queued.state.inventory).toEqual({ scrap: 30, fiber: 10 })
    expect(queued.state.stats).toEqual(before.stats)
    now = startedAt + 4_000
    const progressed = await player(cookie)
    expect(progressed.inventory).toMatchObject({ scrap: 31, fiber: 10 })
    expect(progressed.inventory['capture-kit']).toBeUndefined()
    expect(progressed.equipment).toEqual(before.equipment)
    expect(progressed.activities.tender).toMatchObject({ remainingCount: 5, nextAt: startedAt + 8_000, queue: expectedQueue })
    expect(progressed.stats.gathered).toBe(before.stats.gathered + 1)
    expect(progressed.stats.crafted).toBe(before.stats.crafted)
  })

  it('serializes different confirmations so one append wins and the stale loser remains a replayable rejection', async () => {
    const cookie = await register('queue_race', fixture('queue_race'))
    const before = await player(cookie), command = request(before)
    const ids = [randomUUID(), randomUUID()]
    const results = await Promise.all(ids.map(id => send(cookie, command, id)))
    expect(results.map(response => response.statusCode).sort()).toEqual([200, 409])
    const loser = results.find(response => response.statusCode === 409)!
    expect(loser.json<Response>().message).toBe('This saved plan or configured work changed. Refresh the queue preview and confirm again.')
    const current = await player(cookie)
    expect(current.activities.tender).toEqual({ ...before.activities.tender, queue: expectedQueue })
    expect({ ...current, activities: before.activities }).toEqual(before)
    for (const [index, id] of ids.entries()) {
      const retry = await send(cookie, command, id)
      expect(retry.statusCode).toBe(results[index].statusCode)
      expect(retry.json()).toEqual(results[index].json())
    }
    const { rows } = await pool.query('SELECT command_id, count(*)::int AS n FROM command_receipts WHERE command_id=ANY($1::uuid[]) GROUP BY command_id', [ids])
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.n === 1)).toBe(true)
    expect(await player(cookie)).toEqual(current)
  })

  it('stores a late-order rejection without appending the first order and requires a fresh request id after eligibility changes', async () => {
    const state = fixture('queue_locked')
    state.discoveries = []
    state.productionPlans![0] = { name: 'Future batch', orders: [
      { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 },
    ] }
    const cookie = await register('queue_locked', state)
    const before = await player(cookie), command = request(before), id = randomUUID()
    const denied = await send(cookie, command, id)
    expect(denied.statusCode).toBe(409)
    expect(denied.json<Response>().message).toBe('Discover this recipe before crafting it.')
    expect(denied.json<Response>().state).toEqual(before)
    expect(await player(cookie)).toEqual(before)
    await pool.query('UPDATE players SET state=jsonb_set(state,$1,$2::jsonb) WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', ['{discoveries}', '["tide-resonator"]', 'queue_locked'])
    const replay = await send(cookie, command, id)
    expect(replay.statusCode).toBe(409)
    expect(replay.json()).toEqual(denied.json())
    const queued = await ok(cookie, command)
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, queue: [
      tail, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 },
    ] })
    expect(queued.state.inventory).toEqual(before.inventory)
    expect(queued.state.productionPlans).toEqual(before.productionPlans)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
  })

  it('isolates saved sources and worker ownership and refuses forged or unauthenticated commands', async () => {
    const ownerState = fixture('queue_owner')
    const otherState = fixture('queue_other')
    otherState.productionPlans![0] = { name: 'Other account only', orders: [tail] }
    const owner = await register('queue_owner', ownerState), other = await register('queue_other', otherState)
    const before = await player(owner), otherBefore = await player(other)
    const command = request(before)
    expect((await send('', command)).statusCode).toBe(401)
    const foreignSource = await send(other, command)
    expect(foreignSource.statusCode).toBe(409)
    expect(foreignSource.json<Response>().message).toContain('saved plan or configured work changed')
    const foreignWorker = await send(other, request(otherBefore, ownerState.buds[1].id))
    expect(foreignWorker.statusCode).toBe(409)
    expect(foreignWorker.json<Response>().message).toBe('This Bud is unavailable.')
    for (const invalid of [
      { ...command, accountId: 'queue_other' }, { ...command, expected: undefined }, { ...command, workerId: undefined }, { ...command, slot: 3 },
    ]) expect((await send(owner, invalid as GameCommand)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(before)
    expect(await player(other)).toEqual(otherBefore)
  })

  it.each([false, true])('refuses a confirmation after command-time completion with an advancing tail=%s while retaining earned output', async (withTail) => {
    let state = progressedFixture('queue_completion', now)
    state.inventory = { scrap: 9, fiber: 1 }
    state.productionPlans = [structuredClone(plan)]
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    if (withTail) state = run(state, { type: 'queueActivity', order: tail })
    const cookie = await register('queue_completion', state)
    const before = await player(cookie), command = request(before), id = randomUUID()
    now += 5_000
    const denied = await send(cookie, command, id)
    expect(denied.statusCode).toBe(409)
    expect(denied.json<Response>().message).toBe(withTail
      ? 'This saved plan or configured work changed. Refresh the queue preview and confirm again.'
      : 'Start an activity before queuing another.')
    const reconciled = denied.json<Response>().state
    expect(reconciled.inventory).toEqual({ scrap: 6, fiber: 1, 'capture-kit': 1 })
    expect(reconciled.stats.crafted).toBe(before.stats.crafted + 1)
    expect(reconciled.activities.tender.queue).toEqual([])
    expect(reconciled.activities.tender).toMatchObject(withTail ? { order: tail, remainingCount: 3, status: 'running' } : { remainingCount: 0, status: 'complete' })
    expect(reconciled.productionPlans).toEqual(before.productionPlans)
    expect(await player(cookie)).toEqual(reconciled)
    expect((await send(cookie, command, id)).json()).toEqual(denied.json())
  })
})
