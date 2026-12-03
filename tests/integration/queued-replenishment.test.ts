import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionWorkSnapshot, queuedReplenishmentPreview } from '../../src/game/production-replenishment.ts'
import type { GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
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
type QueueBatch = Extract<GameCommand, { type: 'queueReplenishment' }>
const tail: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const batch: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 3 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function request(state: PlayerView, desiredStock = 5, expectedCycles = 3, workerId = 'tender'): QueueBatch {
  return { type: 'queueReplenishment', recipeId: 'capture-kit', workerId, desiredStock, expectedCycles, expectedWork: productionWorkSnapshot(state, workerId) }
}
function fixture(name: string) {
  let state = progressedFixture(name, now - 1_000)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 60, 'capture-kit': 2 }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [structuredClone(tail)] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [structuredClone(tail)] }] }))
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  state = run(state, { type: 'queueActivity', order: tail })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
  state = run(state, { type: 'pauseActivity' }, now)
  return run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
}
async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand | WorldCommand, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
async function ok(cookie: string, command: GameCommand | WorldCommand, id?: string) {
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
  now = Date.parse('2026-12-03T18:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('queued replenishment through authenticated PostgreSQL commands', () => {
  it('persists one append across restart and concurrent duplicate retries with isolated receipts, all saved slots and pending output', async () => {
    const original = fixture('queued_batch_owner')
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `qb-pending-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
    const owner = await register('queued_batch_owner', original)
    const otherState = fixture('queued_batch_other')
    otherState.inventory['capture-kit'] = 50
    const other = await register('queued_batch_other', otherState)
    const before = await player(owner), otherBefore = await player(other)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null, queue: [tail] })
    expect(before.pendingRewards).toEqual(original.pendingRewards)
    const command = request(before), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const queued = replies[0].json<Response>()
    expect(queued.message).toContain('batch queued: 3 cycles, 3 output')
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, batch] })
    expect(queued.state.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
    expect({ ...queued.state, activities: before.activities }).toEqual(before)
    const isolated = await ok(other, command, id)
    expect(isolated.message).toContain('Stock already satisfies')
    expect(isolated.state).toEqual(otherBefore)
    expect((await send(other, request(otherBefore, 100, 50, original.buds[0].id))).statusCode).toBe(409)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(queued.state)
    expect((await send(owner, command, id)).json()).toEqual(queued)
    expect((await send(owner, { ...command, desiredStock: 6 }, id)).statusCode).toBe(409)
    expect(await player(owner)).toEqual(queued.state)
    const receipts = await pool.query('SELECT account_id, count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect((await send('', command)).statusCode).toBe(401)
    expect(queued.state.version).toBe(4)
  })

  it('serializes competing positive confirmations into one append and a replayable stale refusal', async () => {
    const owner = await register('queued_batch_race', fixture('queued_batch_race'))
    const before = await player(owner), command = request(before), ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(ids.map(id => send(owner, command, id)))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    expect(replies.find(reply => reply.statusCode === 409)!.json<Response>().message).toBe('Stock or configured work changed. Refresh the replenishment preview and confirm again.')
    const current = await player(owner)
    expect(current.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, batch] })
    expect({ ...current, activities: before.activities }).toEqual(before)
    for (const [index, id] of ids.entries()) {
      const retry = await send(owner, command, id)
      expect(retry.statusCode).toBe(replies[index].statusCode)
      expect(retry.json()).toEqual(replies[index].json())
    }
    const receipts = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=ANY($1::uuid[])', [ids])
    expect(receipts.rows).toEqual([{ n: 2 }])
    expect(await player(owner)).toEqual(current)
  })

  it('reconciles before stale positive rejection and before a satisfied no-op, preserving current cycle cadence in both', async () => {
    let original = fixture('queued_batch_stale')
    delete original.inventory['capture-kit']
    original = run(original, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 4 } })
    let satisfiedState = fixture('queued_batch_zero')
    delete satisfiedState.inventory['capture-kit']
    satisfiedState = run(satisfiedState, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 4 } })
    const owner = await register('queued_batch_stale', original), satisfied = await register('queued_batch_zero', satisfiedState)
    const stale = request(original, 3, 3), zero = request(satisfiedState, 1, 1), id = randomUUID(), startedAt = now
    now += 5_000
    const denied = await send(owner, stale, id)
    expect(denied.statusCode).toBe(409)
    expect(denied.json<Response>().message).toMatch(/changed.*Refresh/)
    const reconciled = denied.json<Response>().state
    expect(reconciled.inventory).toEqual({ scrap: 57, 'capture-kit': 1 })
    expect(reconciled.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 4 }, remainingCount: 3, nextAt: startedAt + 10_000, queue: [] })
    const refreshed = await ok(owner, request(reconciled, 3, 2))
    expect(refreshed.state.activities.tender).toEqual({ ...reconciled.activities.tender, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] })
    expect(refreshed.state.inventory).toEqual(reconciled.inventory)
    expect((await send(owner, stale, id)).json()).toEqual(denied.json())
    expect(await player(owner)).toEqual(refreshed.state)
    const kept = await ok(satisfied, zero)
    expect(kept.message).toBe('Stock already satisfies the requested quantity. Current work was kept.')
    expect(kept.state.activities.tender).toMatchObject({ remainingCount: 3, nextAt: startedAt + 10_000, queue: [] })
    expect(kept.state.inventory).toEqual({ scrap: 57, 'capture-kit': 1 })
    expect(kept.state.productionPlans).toEqual(satisfiedState.productionPlans)
    expect(kept.state.productionSetups).toEqual(satisfiedState.productionSetups)
  })

  it('excludes actual escrow and all prefix output, then keeps the appended batch fixed after selling and buying stock', async () => {
    let original = fixture('queued_batch_escrow')
    original.inventory['capture-kit'] = 8
    original = run(original, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    original = run(original, { type: 'pauseActivity' }, now + 1_000)
    now += 1_000
    const owner = await register('queued_batch_escrow', original)
    const listed = await ok(owner, { type: 'market.list', asset: { kind: 'item', itemId: 'capture-kit' }, quantity: 5, unitPrice: 10 })
    expect(listed.state.inventory['capture-kit']).toBe(3)
    expect(queuedReplenishmentPreview(listed.state, 'capture-kit', 'tender', 8).batch).toMatchObject({ countedStock: 3, cycles: 5 })
    const queued = await ok(owner, request(listed.state, 8, 5))
    expect(queued.state.activities.tender).toEqual({ ...listed.state.activities.tender, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 5 }] })
    await ok(owner, { type: 'store.sell', itemId: 'capture-kit', quantity: 2 })
    const acquired = await ok(owner, { type: 'store.buy', itemId: 'capture-kit', quantity: 4 })
    expect(acquired.state.inventory['capture-kit']).toBe(5)
    expect(acquired.state.activities).toEqual(queued.state.activities)
    await ok(owner, { type: 'resumeActivity' })
    now += 3_999
    expect((await player(owner)).inventory).toEqual({ scrap: 60, 'capture-kit': 5 })
    now += 1
    const first = await player(owner)
    expect(first.inventory).toEqual({ scrap: 57, 'capture-kit': 6 })
    expect(first.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 5 }, remainingCount: 5 })
    now += 25_000
    const finished = await player(owner)
    expect(finished.inventory).toEqual({ scrap: 42, 'capture-kit': 11 })
    expect(finished.stats.crafted).toBe(original.stats.crafted + 6)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    const escrow = await pool.query('SELECT remaining FROM market_listings WHERE owner_id=(SELECT id FROM accounts WHERE username=$1)', ['queued_batch_escrow'])
    expect(escrow.rows).toEqual([{ remaining: 5 }])
    expect(finished.productionPlans).toEqual(original.productionPlans)
    expect(finished.productionSetups).toEqual(original.productionSetups)
  })

  it('counts persisted pending output once when inventory recovery transfers it without invalidating the confirmed batch', async () => {
    const original = fixture('queued_batch_pending')
    original.inventory = { scrap: 9 }
    original.equipment = Array.from({ length: inventoryCapacity(original) - 1 }, (_, index) => ({ id: `qb-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { 'capture-kit': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 3 }, gear: [] } }
    const owner = await register('queued_batch_pending', original), pending = await player(owner)
    expect(pending.pendingRewards).toEqual(original.pendingRewards)
    expect(queuedReplenishmentPreview(pending, 'capture-kit', 'tender', 8).batch).toMatchObject({ inventoryStock: 0, pendingStock: 5, countedStock: 5, cycles: 3 })
    const command = request(pending, 8, 3)
    const freed = await ok(owner, { type: 'equip', slot: 'weapon', gearId: 'qb-full-0' })
    expect(freed.state.inventory).toEqual({ scrap: 9, 'capture-kit': 5 })
    expect(freed.state.pendingRewards).toEqual({})
    const queued = await ok(owner, command)
    expect(queued.state.activities.tender).toEqual({ ...freed.state.activities.tender, queue: [tail, batch] })
    expect(queued.state.inventory).toEqual(freed.state.inventory)
    expect(queued.state.pendingRewards).toEqual({})
  })

  it('atomically refuses full queues, invalid shapes, unavailable workers and nonfungible recipes, with durable rejection receipts', async () => {
    let original = fixture('queued_batch_reject')
    for (let index = 0; index < 4; index++) original = run(original, { type: 'queueActivity', order: tail })
    const owner = await register('queued_batch_reject', original), before = await player(owner)
    const command = request(before), id = randomUUID()
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().message).toBe('This work queue is full.')
    expect(rejected.json<Response>().state).toEqual(before)
    for (const invalid of [{ ...command, workerId: 'foreign-worker' }, { ...command, recipeId: 'scrap-blade' }, { ...command, expectedWork: 'not-json' }]) {
      expect((await send(owner, invalid)).statusCode).toBe(409)
      expect(await player(owner)).toEqual(before)
    }
    for (const invalid of [{ ...command, desiredStock: -1 }, { ...command, expectedCycles: 0.5 }, { ...command, workerId: undefined }, { ...command, accountId: 'other' }]) {
      expect((await send(owner, invalid as unknown as GameCommand)).statusCode).toBe(400)
      expect(await player(owner)).toEqual(before)
    }
    const freed = await ok(owner, { type: 'removeQueued', index: 4, expected: queueActionSnapshot(before, 'tender', { type: 'removeQueued', index: 4 }) })
    expect((await send(owner, command, id)).json()).toEqual(rejected.json())
    expect(await player(owner)).toEqual(freed.state)
    const queued = await ok(owner, request(freed.state))
    expect(queued.state.activities.tender).toEqual({ ...freed.state.activities.tender, queue: [tail, tail, tail, tail, batch] })
    const receipt = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.rows).toEqual([{ n: 1 }])
  })
})
