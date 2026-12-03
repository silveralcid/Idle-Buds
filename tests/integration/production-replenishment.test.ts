import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { calculateReplenishment, productionWorkSnapshot } from '../../src/game/production-replenishment.ts'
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

function fixture(name: string) {
  const state = progressedFixture(name, now)
  state.formation = []
  state.inventory = { scrap: 60, 'capture-kit': 2 }
  state.upgrades.tool = 0
  return state
}
function request(state: PlayerView, desiredStock: number, expectedCycles: number, workerId = 'tender'): Extract<GameCommand, { type: 'replenishProduction' }> {
  return { type: 'replenishProduction', recipeId: 'capture-kit', workerId, desiredStock, expectedCycles, expectedWork: productionWorkSnapshot(state, workerId) }
}
async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [state, username])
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
  now = Date.parse('2026-12-03T02:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('fixed replenishment through authenticated PostgreSQL commands', () => {
  it('persists one finite assignment across restart and concurrent duplicate retries with account-isolated receipts', async () => {
    const original = fixture('replenish_owner')
    const owner = await register('replenish_owner', original)
    const otherState = fixture('replenish_other')
    otherState.inventory['capture-kit'] = 50
    const other = await register('replenish_other', otherState)
    const command = request(original, 5, 3), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const applied = replies[0].json<Response>()
    expect(applied.message).toContain('3 cycles, 3 output')
    expect(applied.state.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 3 }, queue: [], remainingCount: 3, nextAt: now + 5_000 })
    expect(applied.state.inventory).toEqual(original.inventory)
    expect(applied.state.productionPlans).toBeUndefined()
    expect(applied.state.productionSetups).toBeUndefined()
    const isolated = await ok(other, command, id)
    expect(isolated.message).toContain('Current work was kept')
    expect(isolated.state.activities).toEqual({})
    expect(isolated.state.inventory['capture-kit']).toBe(50)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(applied.state)
    now += 1_000
    expect((await send(owner, command, id)).json()).toEqual(applied)
    const progressed = await player(owner)
    expect(progressed.activities.tender).toMatchObject({ remainingCount: 3, remainingMs: 4_000, nextAt: original.lastAt + 5_000 })
    expect((await send(owner, { ...command, desiredStock: 6 }, id)).statusCode).toBe(409)
    const { rows } = await pool.query('SELECT account_id, count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.n === 1)).toBe(true)
    expect((await send('', command)).statusCode).toBe(401)
  })

  it('excludes actual marketplace escrow and other accounts, then leaves cycles fixed after selling and buying target stock', async () => {
    const original = fixture('replenish_escrow')
    original.inventory['capture-kit'] = 8
    const owner = await register('replenish_escrow', original)
    const otherState = fixture('replenish_stock')
    otherState.inventory['capture-kit'] = 100
    const other = await register('replenish_stock', otherState)
    const listed = await ok(owner, { type: 'market.list', asset: { kind: 'item', itemId: 'capture-kit' }, quantity: 5, unitPrice: 10 })
    expect(listed.state.inventory['capture-kit']).toBe(3)
    expect(calculateReplenishment(listed.state, 'capture-kit', 8)).toMatchObject({ countedStock: 3, cycles: 5 })
    const applied = await ok(owner, request(listed.state, 8, 5))
    expect(applied.state.activities.tender.remainingCount).toBe(5)
    expect(applied.state.inventory.scrap).toBe(60)
    await ok(owner, { type: 'store.sell', itemId: 'capture-kit', quantity: 2 })
    const acquired = await ok(owner, { type: 'store.buy', itemId: 'capture-kit', quantity: 4 })
    expect(acquired.state.inventory['capture-kit']).toBe(5)
    expect(acquired.state.activities.tender).toEqual(applied.state.activities.tender)
    now += 4_999
    expect((await player(owner)).inventory.scrap).toBe(60)
    now += 1
    const first = await player(owner)
    expect(first.inventory).toEqual({ scrap: 57, 'capture-kit': 6 })
    expect(first.activities.tender.remainingCount).toBe(4)
    now += 20_000
    const complete = await player(owner)
    expect(complete.inventory).toEqual({ scrap: 45, 'capture-kit': 10 })
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null })
    expect(complete.stats.crafted).toBe(original.stats.crafted + 5)
    expect((await player(other)).inventory['capture-kit']).toBe(100)
    const escrow = await pool.query('SELECT remaining FROM market_listings WHERE owner_id=(SELECT id FROM accounts WHERE username=$1)', ['replenish_escrow'])
    expect(escrow.rows).toEqual([{ remaining: 5 }])
    await ok(owner, { type: 'market.list', asset: { kind: 'item', itemId: 'capture-kit' }, quantity: 10, unitPrice: 10 })
    now += 20_000
    const spent = await player(owner)
    expect(spent.inventory['capture-kit']).toBeUndefined()
    expect(spent.activities.tender.status).toBe('complete')
    expect(spent.inventory.scrap).toBe(45)
  })

  it('reconciles before authoritative stale rejection, persists rejection receipts and accepts only a refreshed positive count', async () => {
    let original = fixture('replenish_stale')
    delete original.inventory['capture-kit']
    original = applyCommand(original, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 4 } }, now).state
    const cookie = await register('replenish_stale', original)
    const stale = request(original, 3, 3), id = randomUUID()
    now += 5_000
    const rejected = await send(cookie, stale, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().message).toMatch(/changed.*Refresh/)
    const reconciled = rejected.json<Response>().state
    expect(reconciled.inventory).toEqual({ scrap: 57, 'capture-kit': 1 })
    expect(reconciled.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 4 }, remainingCount: 3, nextAt: now + 5_000 })
    expect(await player(cookie)).toEqual(reconciled)
    const refreshed = await ok(cookie, request(reconciled, 3, 2))
    expect(refreshed.state.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 2 }, remainingCount: 2 })
    expect(refreshed.state.inventory).toEqual(reconciled.inventory)
    expect((await send(cookie, stale, id)).json()).toEqual(rejected.json())
    expect(await player(cookie)).toEqual(refreshed.state)
    const receipts = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipts.rows).toEqual([{ n: 1 }])
  })

  it('returns an informative no-op when reconciliation satisfies the request and preserves running or paused progress', async () => {
    let original = fixture('replenish_noop')
    delete original.inventory['capture-kit']
    original = applyCommand(original, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 4 } }, now).state
    const cookie = await register('replenish_noop', original)
    now += 5_000
    const result = await ok(cookie, request(original, 1, 1))
    expect(result.message).toContain('Stock already satisfies')
    expect(result.state.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 4 }, remainingCount: 3, nextAt: now + 5_000 })
    now += 1_000
    const paused = await ok(cookie, { type: 'pauseActivity' })
    const kept = await ok(cookie, { ...request(paused.state, 1, 0), expectedWork: 'null' })
    expect(kept.state).toEqual(paused.state)
    expect(kept.state.activities.tender).toMatchObject({ status: 'paused', remainingMs: 4_000 })
    expect((await send(cookie, request(kept.state, 0, 0, 'foreign-worker'))).statusCode).toBe(409)
    expect(await player(cookie)).toEqual(kept.state)
  })

  it('counts pending output across persisted lanes once when ordinary inventory recovery transfers it', async () => {
    const original = fixture('replenish_pending')
    original.inventory = { scrap: 9 }
    original.equipment = Array.from({ length: inventoryCapacity(original) - 1 }, (_, index) => ({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { 'capture-kit': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 3 }, gear: [] } }
    const cookie = await register('replenish_pending', original)
    const pending = await player(cookie)
    expect(pending.inventory).toEqual({ scrap: 9 })
    expect(pending.pendingRewards).toEqual(original.pendingRewards)
    expect(calculateReplenishment(pending, 'capture-kit', 8)).toMatchObject({ inventoryStock: 0, pendingStock: 5, cycles: 3 })
    const confirmed = request(pending, 8, 3)
    const freed = await ok(cookie, { type: 'equip', slot: 'weapon', gearId: 'full-0' })
    expect(freed.state.inventory).toEqual({ scrap: 9, 'capture-kit': 5 })
    expect(freed.state.pendingRewards).toEqual({})
    const applied = await ok(cookie, confirmed)
    expect(applied.state.activities.tender).toMatchObject({ remainingCount: 3, status: 'running' })
    expect(applied.state.inventory).toEqual(freed.state.inventory)
    now += 15_000
    const finished = await player(cookie)
    expect(finished.inventory).toEqual({ 'capture-kit': 8 })
    expect(finished.pendingRewards).toEqual({})
  })

  it('rejects changed work, malformed counts, foreign and committed workers without damaging assignments or saved intent', async () => {
    let original = fixture('replenish_reject')
    original.productionPlans = [{ name: 'Keep me', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 8 }] }]
    original = applyCommand(original, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 4 } }, now).state
    original = applyCommand(original, { type: 'pauseActivity' }, now + 1_000).state
    now += 1_000
    const cookie = await register('replenish_reject', original)
    const stale = request(original, 5, 3)
    const queued = await ok(cookie, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    expect((await send(cookie, stale)).statusCode).toBe(409)
    const current = request(queued.state, 5, 3)
    for (const invalid of [{ ...current, workerId: 'foreign' }, { ...current, recipeId: 'scrap-blade' }, { ...current, expectedWork: 'not-json' }]) {
      expect((await send(cookie, invalid)).statusCode).toBe(409)
      expect(await player(cookie)).toEqual(queued.state)
    }
    for (const invalid of [{ ...current, desiredStock: -1 }, { ...current, expectedCycles: 0.5 }, { ...current, desiredStock: 10_001 },
      { ...current, workerId: undefined }, { ...current, extra: true }]) {
      expect((await send(cookie, invalid as unknown as GameCommand)).statusCode).toBe(400)
      expect(await player(cookie)).toEqual(queued.state)
    }
    const mapped = queued.state.buds[0].id
    const committed = await ok(cookie, { type: 'setFormation', budIds: [mapped] })
    expect((await send(cookie, request(committed.state, 5, 3, mapped))).statusCode).toBe(409)
    const noop = await ok(cookie, request(committed.state, 2, 0, mapped))
    expect(noop.state).toEqual(committed.state)
    expect(noop.state.productionPlans).toEqual(original.productionPlans)
  })

  it('retains other workers and full-storage pending output while a new finite batch waits normally', async () => {
    let original = fixture('replenish_wait')
    original.inventory = { scrap: 9 }
    original = applyCommand(original, { type: 'startActivity', workerId: original.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 4 } }, now).state
    original = applyCommand(original, { type: 'pauseActivity', workerId: original.buds[1].id }, now).state
    original.equipment = Array.from({ length: inventoryCapacity(original) - 1 }, (_, index) => ({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { 'capture-kit': 2 }, gear: [] }, Woodcutting: { items: { fiber: 1 }, gear: [] } }
    const cookie = await register('replenish_wait', original)
    const before = await player(cookie)
    const applied = await ok(cookie, request(before, 4, 2))
    expect(applied.state.activities.tender).toMatchObject({ remainingCount: 2, status: 'blocked' })
    expect(applied.state.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
    expect(applied.state.pendingRewards).toEqual(before.pendingRewards)
    expect(applied.state.inventory).toEqual(before.inventory)
  })
})
