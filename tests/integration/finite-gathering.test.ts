import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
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
const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 3 }
const quartz: ProductionOrder = { kind: 'gather', nodeId: 'glass-quartz', count: 2 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 4 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function fixture(name: string) {
  let state = progressedFixture(name, now - 1_000)
  state.formation = []
  state.inventory = { scrap: 60, fiber: 8 }
  state.productionPlans = [{ name: 'Keep plan', orders: [kit] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [kit] }] }]
  state = run(state, { type: 'startActivity', order: kit })
  state = run(state, { type: 'queueActivity', order: scrap })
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
  now = Date.parse('2026-12-03T21:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('finite gathering through authenticated PostgreSQL commands', () => {
  it('persists one finite append across restart and duplicate retries while keeping accounts, partial pauses, pending output and saved intent isolated', async () => {
    const original = fixture('finite_gather_owner')
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `fg-pending-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] } }
    const owner = await register('finite_gather_owner', original)
    const other = await register('finite_gather_other', fixture('finite_gather_other'))
    const before = await player(owner), otherBefore = await player(other)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 4_000, nextAt: null, queue: [scrap] })
    expect(before.pendingRewards).toEqual(original.pendingRewards)
    const command: GameCommand = { type: 'queueActivity', workerId: 'tender', order: quartz }, id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const queued = replies[0].json<Response>()
    expect(queued.state.activities.tender).toEqual({ ...before.activities.tender, queue: [scrap, quartz] })
    expect({ ...queued.state, activities: before.activities }).toEqual(before)
    expect(await player(other)).toEqual(otherBefore)
    const isolated = await ok(other, command, id)
    expect(isolated.state.activities.tender).toEqual({ ...otherBefore.activities.tender, queue: [scrap, quartz] })
    expect((await send(other, { type: 'startActivity', workerId: original.buds[0].id, order: scrap })).statusCode).toBe(409)
    expect(await player(owner)).toEqual(queued.state)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(queued.state)
    expect((await send(owner, command, id)).json()).toEqual(queued)
    expect((await send(owner, { ...command, order: scrap }, id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    const receipts = await pool.query('SELECT account_id, count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(queued.state.version).toBe(4)
  })

  it('starts exactly three finite cycles, preserves unselected work and finishes once after tool and food changes', async () => {
    const original = fixture('finite_gather_start')
    original.foodUntil = now + 8_000
    const owner = await register('finite_gather_start', original), before = await player(owner)
    const command: GameCommand = { type: 'startActivity', workerId: 'tender', order: scrap }, id = randomUUID()
    const started = await ok(owner, command, id)
    expect(started.state.activities.tender).toMatchObject({ order: scrap, remainingCount: 3, remainingMs: 4_000, nextAt: now + 4_000, queue: [], status: 'running' })
    expect({ ...started.state, activities: before.activities }).toEqual(before)
    now += 12_000
    const completed = await player(owner)
    expect(completed.inventory.scrap).toBe(67) // 3 + 2 + 2, not a three-item target.
    expect(completed.stats.gathered).toBe(before.stats.gathered + 7)
    expect(completed.xp.Mining).toBe(before.xp.Mining + 24)
    expect(completed.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(completed.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
    expect(completed.productionPlans).toEqual(before.productionPlans)
    expect(completed.productionSetups).toEqual(before.productionSetups)
    expect((await send(owner, command, id)).json()).toEqual(started)
    now += 60_000
    const later = await player(owner)
    expect(later.inventory).toEqual(completed.inventory)
    expect(later.stats).toEqual(completed.stats)
    expect(later.activities).toEqual(completed.activities)
  })

  it('serializes the last waiting slot and retains atomic, replayable rejection after capacity changes', async () => {
    let original = fixture('finite_gather_capacity')
    for (let index = 0; index < 3; index++) original = run(original, { type: 'queueActivity', order: scrap })
    const owner = await register('finite_gather_capacity', original), before = await player(owner)
    const command: GameCommand = { type: 'queueActivity', workerId: 'tender', order: quartz }, ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(ids.map(id => send(owner, command, id)))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const rejectedIndex = replies.findIndex(reply => reply.statusCode === 409)
    expect(replies[rejectedIndex].json<Response>().message).toBe('This work queue is full.')
    const full = await player(owner)
    expect(full.activities.tender).toEqual({ ...before.activities.tender, queue: [scrap, scrap, scrap, scrap, quartz] })
    const malformed = { type: 'queueActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count: 1.5 } } as GameCommand
    expect((await send(owner, malformed)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(full)
    const freed = await ok(owner, { type: 'removeQueued', workerId: 'tender', index: 4, expected: queueActionSnapshot(full, 'tender', { type: 'removeQueued', index: 4 }) })
    expect((await send(owner, command, ids[rejectedIndex])).json()).toEqual(replies[rejectedIndex].json())
    expect(await player(owner)).toEqual(freed.state)
    expect((await ok(owner, command)).state.activities.tender.queue).toEqual([scrap, scrap, scrap, scrap, quartz])
  })
})
