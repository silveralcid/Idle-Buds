import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionChainConfirmation, queuedProductionChainPreview } from '../../src/game/production-chains.ts'
import type { FiniteCraftOrder, GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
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
type QueueChain = Extract<GameCommand, { type: 'queueProductionChain' }>
const craft = (recipeId: string, count: number, markMaker?: boolean): FiniteCraftOrder => ({ kind: 'craft', recipeId, count, ...(markMaker === undefined ? {} : { markMaker }) })
const root = craft('portal-tuner', 2, true)
const orders = [craft('portal-compound', 1), craft('portal-tuner', 2, true)]
const tail: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const stock = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function request(state: PlayerView, selected = root, workerId = 'tender', literalOrders = orders): QueueChain {
  return { type: 'queueProductionChain', root: selected, workerId, choices: {}, expected: productionChainConfirmation(state, workerId, literalOrders) }
}
function fixture(name: string) {
  let state = progressedFixture(name, now - 1_000)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { ...stock }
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
  now = Date.parse('2026-12-03T19:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('queued compiled chains through authenticated PostgreSQL commands', () => {
  it('persists the whole append across restart and duplicate retries while keeping accounts, current work, saved slots and pending output isolated', async () => {
    const original = fixture('queued_chain_owner')
    original.equipment = Array.from({ length: inventoryCapacity(original) - 5 }, (_, index) => ({ id: `qc-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { minnow: 1 }, gear: [] }, Mining: { items: { basalt: 1 }, gear: [] } }
    const owner = await register('queued_chain_owner', original)
    const otherState = fixture('queued_chain_other')
    otherState.inventory['portal-compound'] = 2
    const other = await register('queued_chain_other', otherState)
    const before = await player(owner), otherBefore = await player(other), command = request(before), id = randomUUID()
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null })
    expect(before.pendingRewards).toEqual(original.pendingRewards)
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const queued = replies[0].json<Response>()
    expect(queued.message).toContain('chain queued with 2 fixed orders')
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, ...orders] })
    expect(queued.state.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
    expect({ ...queued.state, activities: before.activities }).toEqual(before)
    const isolated = await send(other, command, id)
    expect(isolated.statusCode).toBe(409)
    expect(isolated.json<Response>().message).toContain('crafting chain or the selected work changed')
    expect(await player(other)).toEqual(otherBefore)
    const foreign = await send(other, request(otherBefore, root, original.buds[0].id, [root]))
    expect(foreign.statusCode).toBe(409)
    expect(foreign.json<Response>().message).toBe('This Bud is unavailable.')
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(queued.state)
    expect((await send(owner, command, id)).json()).toEqual(queued)
    expect((await send(owner, { ...command, root: craft('portal-tuner', 1) }, id)).statusCode).toBe(409)
    expect(await player(owner)).toEqual(queued.state)
    const receipts = await pool.query('SELECT account_id, count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect((await send('', command)).statusCode).toBe(401)
    expect(queued.state.version).toBe(4)
  })

  it('serializes different confirmations into one whole append and a durable stale refusal', async () => {
    const owner = await register('queued_chain_race', fixture('queued_chain_race'))
    const before = await player(owner), command = request(before), ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(ids.map(id => send(owner, command, id)))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    expect(replies.find(reply => reply.statusCode === 409)!.json<Response>().message).toBe('This crafting chain or the selected work changed. Refresh the preview and confirm again.')
    const current = await player(owner)
    expect(current.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, ...orders] })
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

  it('refuses the later generated order after the first is independently admitted, without a partial live append', async () => {
    let original = fixture('queued_chain_late')
    const worker = original.buds[0].id
    original.buds[0].speciesId = 'beaconorb'
    original = run(original, { type: 'startActivity', workerId: worker, order: craft('portal-compound', 3) })
    original = run(original, { type: 'pauseActivity', workerId: worker }, now + 1_000)
    now += 1_000
    const owner = await register('queued_chain_late', original)
    const first = await ok(owner, { type: 'queueActivity', workerId: worker, order: craft('portal-compound', 1) })
    expect(first.state.activities[worker].queue).toEqual([craft('portal-compound', 1)])
    const restored = await ok(owner, { type: 'removeQueued', workerId: worker, index: 0, expected: queueActionSnapshot(first.state, worker, { type: 'removeQueued', index: 0 }) })
    const before = restored.state, command = request(before, root, worker), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(409))
    expect(replies[0].json()).toEqual(replies[1].json())
    expect(replies[0].json<Response>().message).toBe('A Bud’s queue stays within its assigned skill.')
    expect(replies[0].json<Response>().state).toEqual(before)
    expect(await player(owner)).toEqual(before)
    const tender = await ok(owner, request(before))
    expect(tender.state.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, ...orders] })
    expect(tender.state.activities[worker]).toEqual(before.activities[worker])
    expect((await send(owner, command, id)).json()).toEqual(replies[0].json())
    expect(await player(owner)).toEqual(tender.state)
    const receipts = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipts.rows).toEqual([{ n: 1 }])
  })

  it('reconciles earned output before recompiling and rejecting an old sequence, then appends only a refreshed sequence', async () => {
    let original = fixture('queued_chain_elapsed')
    original.inventory['portal-dust'] = 2
    original.inventory.greens = 2
    original = run(original, { type: 'startActivity', order: craft('portal-compound', 3) })
    const owner = await register('queued_chain_elapsed', original), command = request(original), id = randomUUID(), startedAt = now
    now += 5_000
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().message).toContain('crafting chain or the selected work changed')
    const reconciled = rejected.json<Response>().state
    expect(reconciled.inventory).toEqual({ 'portal-compound': 2, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 })
    expect(reconciled.stats.crafted).toBe(original.stats.crafted + 1)
    expect(reconciled.activities.tender).toMatchObject({ order: craft('portal-compound', 3), remainingCount: 2, remainingMs: 5_000, nextAt: startedAt + 10_000, queue: [] })
    expect(queuedProductionChainPreview(reconciled, root, 'tender').orders).toEqual([root])
    now += 1_000 // Ordinary partial time after the refreshed compilation remains confirmable.
    const queued = await ok(owner, request(reconciled, root, 'tender', [root]))
    expect(queued.state.activities.tender).toEqual({ ...reconciled.activities.tender, remainingMs: 4_000, queue: [root] })
    expect(queued.state.inventory).toEqual(reconciled.inventory)
    expect(queued.state.productionPlans).toEqual(original.productionPlans)
    expect(queued.state.productionSetups).toEqual(original.productionSetups)
    expect((await send(owner, command, id)).json()).toEqual(rejected.json())
    expect(await player(owner)).toEqual(queued.state)
  })

  it('keeps a tuner-only chain fixed after its Prism Kit prefix consumes the held compound and resumes only after a real market supply', async () => {
    let original = fixture('queued_chain_prefix')
    original.inventory = { 'portal-compound': 1, 'capture-kit': 1, quartz: 1, scrap: 2, fiber: 2 }
    original = run(original, { type: 'startActivity', order: craft('prism-kit', 1) })
    const sellerState = progressedFixture('queued_chain_supplier', now)
    sellerState.inventory = { 'portal-compound': 1 }
    const owner = await register('queued_chain_prefix', original), seller = await register('queued_chain_supplier', sellerState)
    await ok(seller, { type: 'market.list', asset: { kind: 'item', itemId: 'portal-compound' }, quantity: 1, unitPrice: 10 })
    const final = craft('portal-tuner', 1, true)
    expect(queuedProductionChainPreview(original, final, 'tender').orders).toEqual([final])
    const queued = await ok(owner, request(original, final, 'tender', [final]))
    expect(queued.state.activities.tender).toEqual({ ...original.activities.tender, queue: [final] })
    now += 6_000
    const blocked = await player(owner)
    expect(blocked.inventory).toEqual({ scrap: 2, fiber: 2, 'prism-kit': 1 })
    expect(blocked.activities.tender).toMatchObject({ order: final, status: 'blocked', remainingCount: 1, queue: [], stopReason: 'Missing required inputs.' })
    expect(blocked.equipment).toEqual([])
    const listings = await pool.query('SELECT id FROM market_listings WHERE owner_id=(SELECT id FROM accounts WHERE username=$1)', ['queued_chain_supplier'])
    expect(listings.rows).toHaveLength(1)
    const supplied = await ok(owner, { type: 'market.fill', listingId: listings.rows[0].id, quantity: 1 })
    expect(supplied.state.activities.tender.order).toEqual(final)
    expect(supplied.state.activities.tender.queue).toEqual([])
    now += 7_000
    const finished = await player(owner)
    expect(finished.inventory).toEqual({ 'prism-kit': 1 })
    expect(finished.equipment.map(gear => [gear.definitionId, gear.maker])).toEqual([['portal-tuner', 'queued_chain_prefix']])
    expect(finished.stats.crafted).toBe(original.stats.crafted + 2)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(finished.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
    expect(finished.productionPlans).toEqual(original.productionPlans)
    expect(finished.productionSetups).toEqual(original.productionSetups)
  })

  it('atomically refuses an overflow after one candidate append and validates HTTP shapes without damaging saved intent', async () => {
    let original = fixture('queued_chain_reject')
    for (let index = 0; index < 3; index++) original = run(original, { type: 'queueActivity', order: tail })
    const owner = await register('queued_chain_reject', original), before = await player(owner), command = request(before), id = randomUUID()
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().message).toBe('This work queue is full.')
    expect(rejected.json<Response>().state).toEqual(before)
    for (const invalid of [
      { ...command, accountId: 'other' }, { ...command, workerId: undefined }, { ...command, root: craft('portal-tuner', 0) }, { ...command, expected: '' },
    ]) {
      expect((await send(owner, invalid as unknown as GameCommand)).statusCode).toBe(400)
      expect(await player(owner)).toEqual(before)
    }
    const freed = await ok(owner, { type: 'removeQueued', index: 3, expected: queueActionSnapshot(before, 'tender', { type: 'removeQueued', index: 3 }) })
    expect((await send(owner, command, id)).json()).toEqual(rejected.json())
    expect(await player(owner)).toEqual(freed.state)
    const queued = await ok(owner, request(freed.state))
    expect(queued.state.activities.tender).toEqual({ ...freed.state.activities.tender, queue: [tail, tail, tail, ...orders] })
    expect(queued.state.productionPlans).toEqual(before.productionPlans)
    expect(queued.state.productionSetups).toEqual(before.productionSetups)
  })
})
