import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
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
const defaultKit = { kind: 'craft', recipeId: 'capture-kit' } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true } as const
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 2 } as const
const quartz = { kind: 'gather', nodeId: 'glass-quartz', count: 1 } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
// Independently constructed public contract, deliberately not the snapshot helper under test.
const request = (state: PlayerView, index: number, count: number, workerId = 'tender'): GameCommand => ({
  type: 'editQueuedProductionCount', workerId, index, count,
  expected: JSON.stringify({ workerId, index, work: { order: state.activities[workerId].order, queue: state.activities[workerId].queue } }),
})
function fixture(name: string, paused = true, at = paused ? now - 1_000 : now) {
  let state = progressedFixture(name, at)
  state.formation = []
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.inventory = { scrap: 60, fiber: 8 }
  state.productionPlans = [{ name: 'Keep plan', orders: [blade] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [quartz] }] }]
  state.presets = [{ name: 'Keep preset', budIds: [state.buds[2].id], weapon: null, armor: null }]
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  state = run(state, { type: 'startActivity', workerId: 'tender', order: { ...scrap, count: 3 } })
  for (const order of [defaultKit, blade, scrap]) state = run(state, { type: 'queueActivity', workerId: 'tender', order })
  return paused ? run(state, { type: 'pauseActivity', workerId: 'tender' }, at + 1_000) : state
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
  now = Date.parse('2026-12-04T00:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('queued quantity edits through authenticated PostgreSQL commands', () => {
  it('edits one full-queue position once across concurrent retries and restart, preserving maker, pauses, pending output, saved intent and account isolation', async () => {
    let original = fixture('quantity_owner')
    original = run(original, { type: 'queueActivity', workerId: 'tender', order: { ...defaultKit, count: 3 } })
    original = run(original, { type: 'queueActivity', workerId: 'tender', order: quartz })
    original.inventory = { scrap: 1, fiber: 1 } // The revised four blades need sixteen Scrap and four Fiber; shortage stays advisory.
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `quantity-pending-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
    const owner = await register('quantity_owner', original), other = await register('quantity_other', fixture('quantity_other'))
    const before = await player(owner), otherBefore = await player(other)
    const command = request(before, 1, 4), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const edited = replies[0].json<Response>()
    expect(edited.state.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [defaultKit, { ...blade, count: 4 }, scrap, { ...defaultKit, count: 3 }, quartz] } })
    expect(edited.state.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, remainingCount: 3, nextAt: null })
    expect({ ...edited.state, activities: before.activities }).toEqual(before)
    expect(await player(other)).toEqual(otherBefore)
    const isolated = await ok(other, request(otherBefore, 1, 4), id)
    expect(isolated.state.activities.tender).toEqual({ ...otherBefore.activities.tender, queue: [defaultKit, { ...blade, count: 4 }, scrap] })
    const foreign = { ...command, workerId: original.buds[1].id } as GameCommand
    expect((await send(other, foreign)).statusCode).toBe(409)
    expect(await player(other)).toEqual(isolated.state)
    expect(await player(owner)).toEqual(edited.state)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(edited.state)
    expect((await send(owner, command, id)).json()).toEqual(edited)
    expect((await send(owner, { ...command, count: 5 } as GameCommand, id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    const receipts = await pool.query('SELECT account_id, count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(edited.state.version).toBe(4)
  })

  it('ignores ordinary elapsed progress in the confirmation and executes the revised fixed count after preserving the current deadline', async () => {
    let original = fixture('quantity_elapsed', false)
    original = run(original, { type: 'removeQueued', workerId: 'tender', index: 2, expected: queueActionSnapshot(original, 'tender', { type: 'removeQueued', index: 2 }) })
    original = run(original, { type: 'removeQueued', workerId: 'tender', index: 1, expected: queueActionSnapshot(original, 'tender', { type: 'removeQueued', index: 1 }) })
    const owner = await register('quantity_elapsed', original), startAt = now
    const command = request(original, 0, 2)
    now += 4_500
    const edited = await ok(owner, command)
    const reconciled = publicState(advance(original, now).state)
    expect(edited.state.activities).toEqual({ ...reconciled.activities, tender: { ...reconciled.activities.tender, queue: [{ ...defaultKit, count: 2 }] } })
    expect({ ...edited.state, activities: reconciled.activities }).toEqual(reconciled)
    expect(edited.state.activities.tender).toMatchObject({ remainingCount: 2, remainingMs: 3_500, nextAt: startAt + 8_000 })
    expect(edited.state.inventory.scrap).toBe(62)
    expect(edited.state.inventory['capture-kit']).toBeUndefined()
    now = startAt + 12_000
    const promoted = await player(owner)
    expect(promoted.activities.tender).toMatchObject({ order: { ...defaultKit, count: 2 }, remainingCount: 2, nextAt: startAt + 17_000, queue: [] })
    now = startAt + 22_000
    const complete = await player(owner)
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(complete.inventory.scrap).toBe(60) // Three +2 gathering cycles, then two ×3-Scrap crafts.
    expect(complete.inventory['capture-kit']).toBe(2)
    expect(complete.stats.gathered).toBe(original.stats.gathered + 6)
    expect(complete.stats.crafted).toBe(original.stats.crafted + 2)
    expect(complete.xp.Mining).toBe(original.xp.Mining + 24)
    expect(complete.xp.Crafting).toBe(original.xp.Crafting + 24)
    expect(complete.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
    expect(complete.productionPlans).toEqual(original.productionPlans)
    expect(complete.productionSetups).toEqual(original.productionSetups)
    expect(complete.presets).toEqual(original.presets)
  })

  it('serializes competing edits and replays the rejected receipt even after the original configured queue is restored', async () => {
    const original = fixture('quantity_race'), owner = await register('quantity_race', original)
    const before = await player(owner), commands = [request(before, 0, 2), request(before, 0, 4)], ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const won = replies.findIndex(reply => reply.statusCode === 200), lost = 1 - won
    expect(replies[lost].json<Response>().message).toBe('This queued work changed. Close and reopen the quantity editor before saving.')
    const current = await player(owner)
    expect(current.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [{ ...defaultKit, count: won === 0 ? 2 : 4 }, blade, scrap] } })
    expect({ ...current, activities: before.activities }).toEqual(before)
    await ok(owner, { type: 'removeQueued', workerId: 'tender', index: 0, expected: queueActionSnapshot(current, 'tender', { type: 'removeQueued', index: 0 }) })
    const appended = await ok(owner, { type: 'queueActivity', workerId: 'tender', order: defaultKit })
    const restored = await ok(owner, { type: 'moveQueued', workerId: 'tender', index: 2, to: 0, expected: queueActionSnapshot(appended.state, 'tender', { type: 'moveQueued', index: 2, to: 0 }) })
    expect(restored.state.activities).toEqual(before.activities)
    expect((await send(owner, commands[lost], ids[lost])).json()).toEqual(replies[lost].json())
    expect(await player(owner)).toEqual(restored.state)
    for (const malformed of [
      { ...commands[lost], count: 0 }, { ...commands[lost], count: 10_001 }, { ...commands[lost], count: 1.5 },
      { ...commands[lost], workerId: undefined }, { ...commands[lost], index: 5 }, { ...commands[lost], extra: true },
    ]) expect((await send(owner, malformed as GameCommand)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(restored.state)
    const fresh = await ok(owner, commands[lost])
    expect(fresh.state.activities.tender.queue).toEqual([{ ...defaultKit, count: lost === 0 ? 2 : 4 }, blade, scrap])
    const badSnapshot = request(fresh.state, 1, 3)
    const invalid = await send(owner, { ...badSnapshot, expected: '{' } as GameCommand)
    expect(invalid.statusCode).toBe(409)
    expect(invalid.json<Response>().message).toBe('Invalid queued production edit confirmation.')
    expect(await player(owner)).toEqual(fresh.state)
  })

  it('edits the sole waiting tail behind a paused completed patrol with pending output, then recovers and makes exactly the new quantity', async () => {
    let original = fixture('quantity_earned_tail', true, now - 14_000)
    original.xp.Melee = xpForLevel(25, 'tender')
    original.xp.Vitality = xpForLevel(25, 'tender')
    original.inventory = { scrap: 9, 'trail-stew': 1, 'capture-kit': 1 }
    original.equipment = Array.from({ length: inventoryCapacity(original) - 3 }, (_, index) => ({ id: `quantity-earned-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original = run(original, { type: 'startActivity', workerId: 'tender', order: { kind: 'battle', zoneId: 'earth', count: 1 } })
    original = run(original, { type: 'queueActivity', workerId: 'tender', order: defaultKit })
    original = advance(original, now - 1_000).state
    original = run(original, { type: 'pauseActivity', workerId: 'tender' }, now - 500)
    const owner = await register('quantity_earned_tail', original), before = await player(owner)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingCount: 0, nextAt: null, queue: [defaultKit] })
    expect(before.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 1 }, gear: [] } })
    const edited = await ok(owner, request(before, 0, 2))
    expect(edited.state.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [{ ...defaultKit, count: 2 }] } })
    expect({ ...edited.state, activities: before.activities }).toEqual(before)
    const freed = await ok(owner, { type: 'eat', itemId: 'trail-stew' })
    expect(freed.state.pendingRewards).toEqual({})
    expect(freed.state.activities.tender).toMatchObject({ status: 'paused', remainingCount: 0, queue: [{ ...defaultKit, count: 2 }] })
    const resumed = await ok(owner, { type: 'resumeActivity', workerId: 'tender' })
    expect(resumed.state.activities.tender).toMatchObject({ order: { ...defaultKit, count: 2 }, remainingCount: 2, nextAt: now + 5_000, queue: [] })
    now += 10_000
    const complete = await player(owner)
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
    expect(complete.inventory).toEqual({ scrap: 3, 'capture-kit': 3, 'portal-dust': 1 })
    expect(complete.stats.battles).toBe(before.stats.battles)
    expect(complete.stats.crafted).toBe(before.stats.crafted + 2)
    expect(complete.lastEncounter).toEqual(before.lastEncounter)
    expect(complete.productionPlans).toEqual(before.productionPlans)
    expect(complete.productionSetups).toEqual(before.productionSetups)
    expect(complete.presets).toEqual(before.presets)
  })
})
