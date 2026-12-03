import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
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
type LimitCommand = Extract<GameCommand, { type: 'limitContinuousProduction' }>
const scrap = { kind: 'gather', nodeId: 'earth-scrap' } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: null, markMaker: true } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

// Independently construct the configured-work confirmation; no preview/helper computes expected results.
function request(state: PlayerView, count = 2, workerId = 'tender'): LimitCommand {
  const activity = state.activities[workerId]
  return { type: 'limitContinuousProduction', workerId, count, expected: JSON.stringify({
    workerId, work: activity ? { order: activity.order, queue: activity.queue } : null,
  }) }
}
function onlyCount(before: PlayerView, count: number, workerId = 'tender') {
  return { ...before, activities: { ...before.activities, [workerId]: {
    ...before.activities[workerId], order: { ...before.activities[workerId].order, count }, remainingCount: count,
  } } }
}
function fixture(name: string, paused = true, order: ProductionOrder = scrap, at = paused ? now - 1_500 : now) {
  let state = progressedFixture(name, at)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 8 }
  state.stats.gathered = 0
  state.stats.crafted = 0
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: state.buds[0].id, orders: [{ ...scrap, count: 4 }] }] }]
  state.presets = [{ name: 'Keep formation', budIds: [state.buds[2].id], weapon: null, armor: null }]
  state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: scrap })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[0].id })
  state = run(state, { type: 'startActivity', order })
  return paused ? run(state, { type: 'pauseActivity' }, at + 1_500) : state
}

async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand | object, id: string = randomUUID()) => app.inject({
  method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command },
})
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
async function saved(username: string) {
  const result = await pool.query<{ state: GameState }>('SELECT state FROM players WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])
  return result.rows[0].state
}
beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-03T20:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('continuous production limits through authenticated PostgreSQL commands', () => {
  it('persists only the selected count fields across concurrent same-ID retries and restart, preserving pauses, maker, pending output and account isolation', async () => {
    const original = fixture('limit_owner', true, blade)
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `limit-kept-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    original.pendingRewards.Cooking = { items: { minnow: 2 }, gear: [] }
    const otherOriginal = fixture('limit_other')
    const owner = await register('limit_owner', original), other = await register('limit_other', otherOriginal)
    const before = await player(owner), otherBefore = await player(other)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 5_500, nextAt: null, remainingCount: null, order: blade })
    expect(before.pendingRewards).toEqual(original.pendingRewards)
    const command = request(before), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const accepted = replies[0].json<Response>()
    expect(accepted.state).toEqual(onlyCount(before, 2))
    expect(await player(other)).toEqual(otherBefore)

    const otherWorker = otherOriginal.buds[0].id
    const isolated = await ok(other, request(otherBefore, 10_000, otherWorker), id)
    expect(isolated.state).toEqual(onlyCount(otherBefore, 10_000, otherWorker))
    expect((await send(other, request(before, 1, original.buds[0].id))).statusCode).toBe(409)
    expect(await player(other)).toEqual(isolated.state)
    expect(await player(owner)).toEqual(accepted.state)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(accepted.state)
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect((await send(owner, { ...command, count: 3 }, id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    expect(await player(owner)).toEqual(accepted.state)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(accepted.state.version).toBe(4)
  })

  it('reconciles two prior Scrap awards before counting two further cycles and preserves the twelve/sixteen-second cadence', async () => {
    const original = fixture('limit_running', false), startedAt = now
    const owner = await register('limit_running', original)
    const command = request(original, 2), id = randomUUID()
    now = startedAt + 9_000
    const accepted = await ok(owner, command, id)
    const reconciled = publicState(advance(original, now).state)
    expect(accepted.state).toEqual(onlyCount(reconciled, 2))
    expect(accepted.state.inventory.scrap).toBe(32)
    expect(accepted.state.stats.gathered).toBe(2)
    expect(accepted.state.xp.Mining - original.xp.Mining).toBe(16)
    expect(accepted.state.activities.tender).toMatchObject({ nextAt: startedAt + 12_000, remainingMs: 3_000, durationMs: 4_000, remainingCount: 2 })
    now = startedAt + 11_999
    expect((await player(owner)).stats.gathered).toBe(2)
    now = startedAt + 12_000
    const third = await player(owner)
    expect(third.inventory.scrap).toBe(33)
    expect(third.activities.tender).toMatchObject({ remainingCount: 1, nextAt: startedAt + 16_000 })
    now = startedAt + 16_000
    const finished = await player(owner)
    expect(finished.inventory.scrap).toBe(34)
    expect(finished.stats.gathered).toBe(4)
    expect(finished.xp.Mining - original.xp.Mining).toBe(32)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', nextAt: null, remainingMs: 0, remainingCount: 0 })
    expect(finished.activities[original.buds[0].id]).toEqual(original.activities[original.buds[0].id])
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect(await player(owner)).toEqual(finished)
  })

  it('durably replays a stale rejection after ordinary reconciliation, even when the original configured work is later restored', async () => {
    const original = fixture('limit_stale', false), owner = await register('limit_stale', original)
    const command = request(original, 2), id = randomUUID()
    await ok(owner, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: null } })
    const replaced = await saved('limit_stale')
    now += 5_000
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode, rejected.body).toBe(409)
    const refusal = rejected.json<Response>()
    expect(refusal.message).toBe('This configured work changed. Close and reopen the limit editor before saving.')
    expect(refusal.state).toEqual(publicState(advance(replaced, now).state))
    expect(refusal.state.inventory).toEqual({ scrap: 27, fiber: 8, 'capture-kit': 1 })
    expect(refusal.state.stats.crafted).toBe(1)
    expect(refusal.state.activities.tender).toMatchObject({ remainingCount: null, nextAt: now + 5_000 })
    const restored = await ok(owner, { type: 'startActivity', order: scrap })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    const replay = await send(owner, command, id)
    expect(replay.statusCode).toBe(409)
    expect(replay.json()).toEqual(refusal)
    expect(await player(owner)).toEqual(restored.state)
    // Confirmation binds configured intent, not an invented assignment-generation identity.
    const fresh = await ok(owner, command)
    expect(fresh.state).toEqual(onlyCount(restored.state, 2))
    const receipt = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.rows).toEqual([{ n: 1 }])
  })

  it('serializes competing new confirmations into one limit and one durable refusal without resetting the paused cycle', async () => {
    const owner = await register('limit_race', fixture('limit_race')), before = await player(owner)
    const commands = [request(before, 2), request(before, 4)], ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const winner = replies.findIndex(reply => reply.statusCode === 200)
    const expected = onlyCount(before, commands[winner].count)
    expect(replies[0].json<Response>().state).toEqual(expected)
    expect(replies[1].json<Response>().state).toEqual(expected)
    expect(await player(owner)).toEqual(expected)
    for (const index of [0, 1]) {
      const replay = await send(owner, commands[index], ids[index])
      expect(replay.statusCode).toBe(replies[index].statusCode)
      expect(replay.json()).toEqual(replies[index].json())
    }
    expect(await player(owner)).toEqual(expected)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=ANY($1::uuid[])', [ids])
    expect(receipts.rows).toEqual([{ n: 2 }])
  })

  it('persists an earned pending gear roll outside the new count and recovers two further cycles through ordinary equipment actions', async () => {
    let original = fixture('limit_pending', false, blade, now - 7_000)
    original.inventory = { scrap: 12, fiber: 3 }
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({
      id: `limit-storage-${index}`, definitionId: index === 1 ? 'fiber-vest' : 'scrap-blade', slot: index === 1 ? 'armor' as const : 'weapon' as const, bonus: 1,
    }))
    original = advance(original, now).state
    const owner = await register('limit_pending', original), before = await player(owner)
    const awarded = structuredClone(before.pendingRewards.tender.gear[0])
    expect(awarded).toMatchObject({ definitionId: 'scrap-blade', maker: 'limit_pending' })
    expect(before.inventory).toEqual({ scrap: 8, fiber: 2 })
    expect(before.stats.crafted).toBe(1)
    const limited = await ok(owner, request(before, 2))
    expect(limited.state).toEqual(onlyCount(before, 2))
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(limited.state)
    const claimed = await ok(owner, { type: 'equip', slot: 'weapon', gearId: 'limit-storage-0' })
    expect(claimed.state.pendingRewards).toEqual({})
    expect(claimed.state.equipment.find(gear => gear.id === awarded.id)).toEqual(awarded)
    expect(claimed.state.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2 })
    const recovering = await ok(owner, { type: 'equip', slot: 'armor', gearId: 'limit-storage-1' })
    expect(recovering.state.activities.tender.nextAt).toBe(now + 7_000)
    now += 7_000
    expect((await player(owner)).stats.crafted).toBe(2)
    now += 7_000
    const finished = await player(owner)
    expect(finished.stats.crafted).toBe(3)
    expect(finished.xp.Crafting - before.xp.Crafting).toBe(28)
    expect(finished.inventory).toEqual({})
    expect(finished.pendingRewards).toEqual({})
    expect(finished.equipment.filter(gear => gear.maker === 'limit_pending')).toHaveLength(3)
    expect(finished.equipment.filter(gear => gear.id === awarded.id)).toEqual([awarded])
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null })
    expect(finished.activities[original.buds[0].id]).toEqual(before.activities[original.buds[0].id])
    expect(finished.productionPlans).toEqual(before.productionPlans)
    expect(finished.productionSetups).toEqual(before.productionSetups)
    expect(await player(owner)).toEqual(finished)
  })

  it('rejects malformed HTTP commands and unavailable, idle, finite or patrol assignments without partial configuration writes', async () => {
    const owner = await register('limit_invalid', fixture('limit_invalid')), before = await player(owner)
    const valid = request(before)
    for (const invalid of [
      ...[0, -1, 1.5, 10_001, '2', null].map(count => ({ ...valid, count })),
      { ...valid, workerId: undefined }, { ...valid, expected: '' }, { ...valid, accountId: 'another-account' },
    ]) {
      const rejected = await send(owner, invalid)
      expect(rejected.statusCode, rejected.body).toBe(400)
      expect(await player(owner)).toEqual(before)
    }
    for (const invalid of [{ ...valid, workerId: 'not-owned' }, { ...valid, expected: 'not-json' }, { ...valid, expected: '{}' }]) {
      expect((await send(owner, invalid)).statusCode).toBe(409)
      expect(await player(owner)).toEqual(before)
    }
    const stopped = await ok(owner, { type: 'stopActivity' })
    expect((await send(owner, request(stopped.state))).statusCode).toBe(409)
    expect(await player(owner)).toEqual(stopped.state)
    for (const order of [{ ...scrap, count: 2 }, { kind: 'battle', zoneId: 'earth', count: 1 }] satisfies ActivityOrder[]) {
      const assigned = await ok(owner, { type: 'startActivity', order })
      expect((await send(owner, request(assigned.state))).statusCode).toBe(409)
      expect(await player(owner)).toEqual(assigned.state)
    }
  })
})
