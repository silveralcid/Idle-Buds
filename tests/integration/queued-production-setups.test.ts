import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionSetupQueueSnapshot } from '../../src/game/production-setups.ts'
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
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 3 } as const
const vest = { kind: 'craft', recipeId: 'fiber-vest', count: 1 } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const mapped = (state: PlayerView) => state.productionSetups![0]!.workers.map(entry => entry.workerId)
const request = (state: PlayerView, workerIds = mapped(state)): GameCommand => ({
  type: 'queueProductionSetup', slot: 0, workerIds, expected: productionSetupQueueSnapshot(state, 0, workerIds),
})
const tenderQueue = [fiber, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }]
const budQueue = [vest, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }]

function fixture(name: string, pauseTender = true) {
  let state = progressedFixture(name, now - 1_000)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.productionPlans = [{ name: 'Keep plan', orders: [fiber] }]
  state.productionSetups = [{ name: 'Next shift', workers: [
    { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }] },
    { workerId: state.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }] },
  ] }, { name: 'Other setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  state = run(state, { type: 'queueActivity', order: fiber })
  state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: { kind: 'craft', recipeId: 'capture-kit', count: 6 } })
  state = run(state, { type: 'queueActivity', workerId: state.buds[0].id, order: vest })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { ...fiber, count: 20 } })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[0].id }, now)
  state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  return pauseTender ? run(state, { type: 'pauseActivity' }) : state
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
  now = Date.parse('2026-12-03T15:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('atomic queued setups through authenticated PostgreSQL', () => {
  it('persists every queue once through duplicate concurrent retries and restart while preserving partial work and pending output', async () => {
    const initial = fixture('setup_queue_persist'), worker = initial.buds[0].id
    initial.equipment = Array.from({ length: inventoryCapacity(initial) - 2 }, (_, index) => ({
      id: 'setup-pending-' + index, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    initial.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    const cookie = await register('setup_queue_persist', initial), before = await player(cookie)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null })
    expect(before.activities[worker].status).toBe('paused')
    expect(before.activities[worker].remainingMs).toBeGreaterThan(0)
    expect(before.activities[worker].remainingMs).toBeLessThan(before.activities[worker].durationMs)
    expect(before.pendingRewards).toEqual(initial.pendingRewards)
    const command = request(before), id = randomUUID()
    const results = await Promise.all([send(cookie, command, id), send(cookie, command, id)])
    results.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(results[0].json()).toEqual(results[1].json())
    const queued = results[0].json<Response>()
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, queue: tenderQueue })
    expect(queued.state.activities[worker]).toEqual({ ...before.activities[worker], queue: budQueue })
    expect(queued.state.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
    expect({ ...queued.state, activities: before.activities }).toEqual(before)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(cookie)).toEqual(queued.state)
    expect((await send(cookie, command, id)).json()).toEqual(queued)
    expect((await send(cookie, { ...command, workerIds: [worker, 'tender'] } as GameCommand, id)).statusCode).toBe(409)
    expect(await player(cookie)).toEqual(queued.state)
    expect(queued.state.version).toBe(4)
  })

  it('reconciles ordinary elapsed time without invalidating the review or resetting any selected cycle', async () => {
    const cookie = await register('setup_queue_progress', fixture('setup_queue_progress', false))
    const before = await player(cookie), command = request(before)
    now += 1_000
    const queued = (await ok(cookie, command)).state, worker = mapped(before)[1]
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, remainingMs: 2_000, queue: tenderQueue })
    expect(queued.activities[worker]).toEqual({ ...before.activities[worker], queue: budQueue })
    expect(queued.inventory).toEqual(before.inventory)
    expect(queued.stats).toEqual(before.stats)
    expect(queued.productionPlans).toEqual(before.productionPlans)
    expect(queued.productionSetups).toEqual(before.productionSetups)
  })

  it('stores a last-worker late-order rejection with no partial append and replays it after prerequisites change', async () => {
    const initial = fixture('setup_queue_locked')
    initial.discoveries = []
    initial.productionSetups![0]!.workers[1].orders = [
      { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 },
    ]
    const cookie = await register('setup_queue_locked', initial), before = await player(cookie)
    const command = request(before), id = randomUUID()
    const denied = await send(cookie, command, id)
    expect(denied.statusCode).toBe(409)
    expect(denied.json<Response>().message).toBe('Worker 2: Discover this recipe before crafting it.')
    expect(denied.json<Response>().state).toEqual(before)
    expect(await player(cookie)).toEqual(before)
    await pool.query('UPDATE players SET state=jsonb_set(state,$1,$2::jsonb) WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', ['{discoveries}', '["tide-resonator"]', 'setup_queue_locked'])
    expect((await send(cookie, command, id)).json()).toEqual(denied.json())
    const queued = (await ok(cookie, command)).state
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: tenderQueue })
    expect(queued.activities[initial.buds[0].id]).toEqual({ ...before.activities[initial.buds[0].id], queue: [
      vest, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 },
    ] })
    expect(queued.inventory).toEqual(before.inventory)
    expect(queued.productionSetups).toEqual(before.productionSetups)
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
  })

  it('serializes competing setup confirmations so exactly one complete append wins', async () => {
    const cookie = await register('setup_queue_race', fixture('setup_queue_race')), before = await player(cookie)
    const command = request(before), ids = [randomUUID(), randomUUID()]
    const results = await Promise.all(ids.map(id => send(cookie, command, id)))
    expect(results.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    expect(results.find(reply => reply.statusCode === 409)!.json<Response>().message).toBe('This saved setup or configured work changed. Refresh the queue preview and confirm again.')
    const queued = await player(cookie)
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: tenderQueue })
    expect(queued.activities[mapped(before)[1]]).toEqual({ ...before.activities[mapped(before)[1]], queue: budQueue })
    for (const [index, id] of ids.entries()) {
      const retry = await send(cookie, command, id)
      expect(retry.statusCode).toBe(results[index].statusCode)
      expect(retry.json()).toEqual(results[index].json())
    }
    const { rows } = await pool.query('SELECT command_id, count(*)::int AS n FROM command_receipts WHERE command_id=ANY($1::uuid[]) GROUP BY command_id', [ids])
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.n === 1)).toBe(true)
    expect(await player(cookie)).toEqual(queued)
  })

  it('isolates accounts, rejects foreign or duplicate mappings, and safely remaps a retired saved worker', async () => {
    const initial = fixture('setup_queue_owner'), actual = initial.buds[0].id
    initial.productionSetups![0]!.workers[1].workerId = 'retired-worker'
    const owner = await register('setup_queue_owner', initial)
    const other = await register('setup_queue_other', fixture('setup_queue_other'))
    const before = await player(owner), otherBefore = await player(other)
    const command = request(before, ['tender', actual])
    expect((await send('', command)).statusCode).toBe(401)
    const unavailable = await send(owner, request(before))
    expect(unavailable.statusCode).toBe(409)
    expect(unavailable.json<Response>().message).toBe('This Bud is unavailable.')
    const foreign = await send(other, command)
    expect(foreign.statusCode).toBe(409)
    expect(foreign.json<Response>().message).toBe('This Bud is unavailable.')
    expect((await send(owner, request(before, ['tender', 'tender']))).statusCode).toBe(409)
    for (const invalid of [
      { ...command, workerIds: [] }, { ...command, expected: undefined }, { ...command, accountId: 'other' }, { ...command, slot: 3 },
    ]) expect((await send(owner, invalid as GameCommand)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(before)
    expect(await player(other)).toEqual(otherBefore)
    const queued = (await ok(owner, command)).state
    expect(queued.activities[actual]).toEqual({ ...before.activities[actual], queue: budQueue })
    expect(queued.productionSetups).toEqual(before.productionSetups)
    expect(queued.productionSetups![0]!.workers[1].workerId).toBe('retired-worker')
    expect(await player(other)).toEqual(otherBefore)
  })

  it.each([false, true])('refuses after the final worker completes with an advancing tail=%s while keeping earned output', async (withTail) => {
    let initial = fixture('setup_queue_completion')
    const worker = initial.buds[0].id
    initial = run(initial, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    if (withTail) initial = run(initial, { type: 'queueActivity', workerId: worker, order: vest })
    const cookie = await register('setup_queue_completion', initial), before = await player(cookie)
    const command = request(before), id = randomUUID()
    now = initial.activities[worker].nextAt!
    const denied = await send(cookie, command, id)
    expect(denied.statusCode).toBe(409)
    expect(denied.json<Response>().message).toBe(withTail
      ? 'This saved setup or configured work changed. Refresh the queue preview and confirm again.'
      : 'Worker 2: Start an activity before queuing another.')
    const reconciled = denied.json<Response>().state
    expect(reconciled.inventory).toEqual({ scrap: 27, fiber: 10, 'capture-kit': 1 })
    expect(reconciled.stats.crafted).toBe(before.stats.crafted + 1)
    expect(reconciled.activities.tender).toEqual(before.activities.tender)
    expect(reconciled.activities[worker].queue).toEqual([])
    expect(reconciled.activities[worker]).toMatchObject(withTail ? { order: vest, remainingCount: 1, status: 'running' } : { remainingCount: 0, status: 'complete' })
    expect(reconciled.productionSetups).toEqual(before.productionSetups)
    expect(await player(cookie)).toEqual(reconciled)
    expect((await send(cookie, command, id)).json()).toEqual(denied.json())
  })
})
