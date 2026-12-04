import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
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
type ExtensionCommand = Extract<GameCommand, { type: 'extendFiniteProduction' }>
const scrap = { kind: 'gather', nodeId: 'earth-scrap' } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 1 } as const
const greens = { kind: 'gather', nodeId: 'earth-greens', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 1 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', markMaker: true } as const
const patrol = { kind: 'battle', zoneId: 'earth', count: 1 } as const
const fullTail: ActivityOrder[] = [kit, { ...blade, count: 1 }, patrol, fiber, greens]
const stale = 'This configured work changed. Close and reopen the add cycles editor before saving.'
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

// Independent public confirmation and literal expected counts, not results calculated by the extension helper.
function request(state: PlayerView, additionalCount = 2, workerId = 'tender'): ExtensionCommand {
  const activity = state.activities[workerId]
  return { type: 'extendFiniteProduction', workerId, additionalCount, expected: JSON.stringify({
    workerId, work: activity ? { order: activity.order, queue: activity.queue } : null,
  }) }
}
function onlyCounts<T extends PlayerView>(before: T, configured: number, remaining: number, workerId = 'tender'): T {
  const expected = structuredClone(before)
  expected.activities[workerId].order.count = configured
  expected.activities[workerId].remainingCount = remaining
  return expected
}
function fixture(name: string, order: ProductionOrder = { ...scrap, count: 3 }, tail: ActivityOrder[] = fullTail, paused = true, at = paused ? now - 1_500 : now) {
  let state = progressedFixture(name, at)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.stats.gathered = 0
  state.stats.crafted = 0
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.productionPlans = [{ name: 'Keep plan', orders: [{ ...blade, count: 2 }] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  state.presets = [{ name: 'Keep formation', budIds: [state.buds[2].id], weapon: null, armor: null }]
  const workerId = state.buds[0].id
  state = run(state, { type: 'startActivity', workerId, order: { ...scrap, count: 20 } })
  state = run(state, { type: 'pauseActivity', workerId })
  state = run(state, { type: 'startActivity', order })
  for (const queued of tail) state = run(state, { type: 'queueActivity', order: queued })
  return paused ? run(state, { type: 'pauseActivity' }, now) : state
}
function fillGear(state: GameState, prefix: string) {
  state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({
    id: `${prefix}-${index}`, definitionId: index === 1 ? 'fiber-vest' : 'scrap-blade', slot: index === 1 ? 'armor' as const : 'weapon' as const, bonus: 1,
  }))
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
  now = Date.parse('2026-12-04T01:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('finite production extensions through authenticated PostgreSQL commands', () => {
  it('persists one exact addition across concurrent same-ID retries and restart, isolating accounts and preserving full tails and pending rewards', async () => {
    const original = fixture('extension_owner', { ...blade, count: 3 })
    fillGear(original, 'extension-kept')
    original.pendingRewards.Cooking = { items: { minnow: 2 }, gear: [] }
    const otherOriginal = fixture('extension_other')
    const owner = await register('extension_owner', original), other = await register('extension_other', otherOriginal)
    const before = await player(owner), otherBefore = await player(other)
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 5_500, nextAt: null, remainingCount: 3, queue: fullTail })
    expect(before.pendingRewards).toEqual(original.pendingRewards)
    const command = request(before), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const accepted = replies[0].json<Response>()
    expect(accepted.state).toEqual(onlyCounts(before, 5, 5))
    expect(accepted.state.activities.tender.queue).toEqual([kit, { ...blade, count: 1 }, patrol, fiber, greens])
    expect(await player(other)).toEqual(otherBefore)

    const otherWorker = otherOriginal.buds[0].id
    const isolated = await ok(other, request(otherBefore, 3, otherWorker), id)
    expect(isolated.state).toEqual(onlyCounts(otherBefore, 23, 23, otherWorker))
    expect((await send(other, request(before, 1, original.buds[0].id))).statusCode).toBe(409)
    expect(await player(other)).toEqual(isolated.state)
    expect(await player(owner)).toEqual(accepted.state)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(accepted.state)
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect((await send(owner, { ...command, additionalCount: 3 }, id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    expect(await player(owner)).toEqual(accepted.state)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(publicState(await saved('extension_owner'))).toEqual(accepted.state)
    expect(accepted.state.version).toBe(4)
  })

  it('reconciles two already-earned awards before adding two remaining cycles without moving the twelve/sixteen/twenty-second cadence', async () => {
    const original = fixture('extension_running', { ...scrap, count: 3 }, [], false), startedAt = now
    const owner = await register('extension_running', original)
    const command = request(original, 2), id = randomUUID()
    now = startedAt + 9_000
    const accepted = await ok(owner, command, id)
    const reconciled = publicState(advance(original, now).state)
    expect(accepted.state).toEqual(onlyCounts(reconciled, 5, 3))
    expect(accepted.state.inventory.scrap).toBe(32)
    expect(accepted.state.stats.gathered).toBe(2)
    expect(accepted.state.xp.Mining - original.xp.Mining).toBe(16)
    expect(accepted.state.activities.tender).toMatchObject({ order: { ...scrap, count: 5 }, remainingCount: 3, nextAt: startedAt + 12_000, remainingMs: 3_000 })
    now = startedAt + 11_999
    expect((await player(owner)).stats.gathered).toBe(2)
    now = startedAt + 12_000
    expect((await player(owner)).activities.tender).toMatchObject({ remainingCount: 2, nextAt: startedAt + 16_000 })
    now = startedAt + 16_000
    expect((await player(owner)).activities.tender).toMatchObject({ remainingCount: 1, nextAt: startedAt + 20_000 })
    now = startedAt + 20_000
    const finished = await player(owner)
    expect(finished.inventory.scrap).toBe(35)
    expect(finished.stats.gathered).toBe(5)
    expect(finished.xp.Mining - original.xp.Mining).toBe(40)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null, remainingMs: 0 })
    expect(finished.activities[original.buds[0].id]).toEqual(original.activities[original.buds[0].id])
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect(await player(owner)).toEqual(finished)
  })

  it('durably refuses a confirmed prefix that promotes before application, without extending its new current order', async () => {
    const original = fixture('extension_stale', { ...scrap, count: 1 }, [{ ...kit, count: 2 }, { ...blade, count: 1 }], false)
    const owner = await register('extension_stale', original), command = request(original, 2), id = randomUUID()
    now += 4_000
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode, rejected.body).toBe(409)
    const refusal = rejected.json<Response>()
    expect(refusal.message).toBe(stale)
    expect(refusal.state).toEqual(publicState(advance(original, now).state))
    expect(refusal.state.inventory.scrap).toBe(31)
    expect(refusal.state.stats.gathered).toBe(1)
    expect(refusal.state.stats.crafted).toBe(0)
    expect(refusal.state.activities.tender).toMatchObject({ order: { ...kit, count: 2 }, remainingCount: 2, nextAt: now + 5_000, queue: [{ ...blade, count: 1 }] })

    await ok(owner, { type: 'startActivity', order: { ...scrap, count: 1 } })
    await ok(owner, { type: 'queueActivity', order: { ...kit, count: 2 } })
    const restored = await ok(owner, { type: 'queueActivity', order: { ...blade, count: 1 } })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    const replay = await send(owner, command, id)
    expect(replay.statusCode).toBe(409)
    expect(replay.json()).toEqual(refusal)
    expect(await player(owner)).toEqual(restored.state)
    // The bounded check binds configured intent, not an invented assignment-generation identity.
    const fresh = await ok(owner, command)
    expect(fresh.state).toEqual(onlyCounts(restored.state, 3, 3))
    const receipt = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.rows).toEqual([{ n: 1 }])
  })

  it('serializes competing new confirmations into exactly one addition and one immutable refusal', async () => {
    const owner = await register('extension_race', fixture('extension_race')), before = await player(owner)
    const commands = [request(before, 1), request(before, 3)], ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const winner = replies.findIndex(reply => reply.statusCode === 200)
    const expected = winner === 0 ? onlyCounts(before, 4, 4) : onlyCounts(before, 6, 6)
    expect(replies[0].json<Response>().state).toEqual(expected)
    expect(replies[1].json<Response>().state).toEqual(expected)
    expect(replies[1 - winner].json<Response>().message).toBe(stale)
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

  it('retains an awarded pending gear roll, refuses a zero-remaining pending prefix, and recovers only the allowed unfinished work', async () => {
    const original = fixture('extension_pending', { ...blade, count: 2 }, [], false, now - 7_000)
    original.inventory = { scrap: 12, fiber: 3 }
    fillGear(original, 'extension-full')
    const owner = await register('extension_pending', original)
    const reconciled = publicState(advance(original, now).state), command = request(original, 1), id = randomUUID()
    const awarded = structuredClone(reconciled.pendingRewards.tender.gear[0])
    expect(awarded).toMatchObject({ definitionId: 'scrap-blade', maker: 'extension_pending' })
    expect(reconciled.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 1 })
    expect(reconciled.inventory).toEqual({ scrap: 8, fiber: 2 })
    const extended = await ok(owner, command, id)
    expect(extended.state).toEqual(onlyCounts(reconciled, 3, 2))

    const zeroOriginal = fixture('extension_finished', blade, [kit], false, now - 7_000)
    zeroOriginal.inventory = { scrap: 12, fiber: 3 }
    fillGear(zeroOriginal, 'extension-finished-full')
    const completed = await register('extension_finished', zeroOriginal), rejectedCommand = request(zeroOriginal, 1), rejectedId = randomUUID()
    const refused = await send(completed, rejectedCommand, rejectedId)
    expect(refused.statusCode, refused.body).toBe(409)
    const refusal = refused.json<Response>()
    expect(refusal.state).toEqual(publicState(advance(zeroOriginal, now).state))
    expect(refusal.state.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 0, queue: [kit] })
    expect(refusal.state.stats.crafted).toBe(1)
    expect(refusal.state.inventory).toEqual({ scrap: 8, fiber: 2 })
    expect(refusal.state.pendingRewards.tender.gear).toHaveLength(1)
    expect((await send(completed, rejectedCommand, rejectedId)).json()).toEqual(refusal)
    expect(await player(completed)).toEqual(refusal.state)

    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(extended.state)
    expect((await send(owner, command, id)).json()).toEqual(extended)
    const claimed = await ok(owner, { type: 'equip', slot: 'weapon', gearId: 'extension-full-0' })
    expect(claimed.state.pendingRewards).toEqual({})
    expect(claimed.state.equipment.find(gear => gear.id === awarded.id)).toEqual(awarded)
    expect(claimed.state.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2 })
    const recovering = await ok(owner, { type: 'equip', slot: 'armor', gearId: 'extension-full-1' })
    expect(recovering.state.activities.tender.nextAt).toBe(now + 7_000)
    now += 7_000
    expect((await player(owner)).stats.crafted).toBe(2)
    now += 7_000
    const finished = await player(owner)
    expect(finished.stats.crafted).toBe(3)
    expect(finished.xp.Crafting - reconciled.xp.Crafting).toBe(28)
    expect(finished.inventory).toEqual({})
    expect(finished.pendingRewards).toEqual({})
    expect(finished.equipment.filter(gear => gear.maker === 'extension_pending')).toHaveLength(3)
    expect(finished.equipment.filter(gear => gear.id === awarded.id)).toEqual([awarded])
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null })
    expect(finished.activities[original.buds[0].id]).toEqual(reconciled.activities[original.buds[0].id])
    expect(finished.productionPlans).toEqual(reconciled.productionPlans)
    expect(finished.productionSetups).toEqual(reconciled.productionSetups)
  })

  it('rejects malformed commands, unknown workers, stale confirmations, ineligible work and nonfinite assignments atomically', async () => {
    const owner = await register('extension_invalid', fixture('extension_invalid')), before = await player(owner)
    const valid = request(before)
    for (const invalid of [
      ...[0, -1, 1.5, 10_001, '2', null].map(additionalCount => ({ ...valid, additionalCount })),
      { ...valid, workerId: undefined }, { ...valid, workerId: '__proto__' },
      { ...valid, expected: undefined }, { ...valid, expected: '' },
      { ...valid, expected: 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1) }, { ...valid, accountId: 'another-account' },
    ]) {
      const rejected = await send(owner, invalid)
      expect(rejected.statusCode, rejected.body).toBe(400)
      expect(await player(owner)).toEqual(before)
    }
    for (const invalid of [{ ...valid, workerId: 'not-owned' }, { ...valid, expected: 'not-json' }, { ...valid, expected: '{}' }, { ...valid, additionalCount: 10_000 }]) {
      expect((await send(owner, invalid)).statusCode).toBe(409)
      expect(await player(owner)).toEqual(before)
    }
    const stopped = await ok(owner, { type: 'stopActivity' })
    expect((await send(owner, request(stopped.state))).statusCode).toBe(409)
    expect(await player(owner)).toEqual(stopped.state)
    for (const order of [scrap, { ...kit, count: null }, patrol] satisfies ActivityOrder[]) {
      const assigned = await ok(owner, { type: 'startActivity', order })
      expect((await send(owner, request(assigned.state))).statusCode).toBe(409)
      expect(await player(owner)).toEqual(assigned.state)
    }

    const locked = fixture('extension_locked', { kind: 'craft', recipeId: 'tide-resonator', count: 2 }, [])
    locked.xp.Crafting = 0
    const lockedOwner = await register('extension_locked', locked), lockedBefore = await player(lockedOwner)
    const rejected = await send(lockedOwner, request(lockedBefore, 1))
    expect(rejected.statusCode, rejected.body).toBe(409)
    expect(rejected.json<Response>().message).toBe('Requires Crafting level 25.')
    expect(rejected.json<Response>().state).toEqual(lockedBefore)
    expect(await player(lockedOwner)).toEqual(lockedBefore)
  })

  it('refuses an order whose last cycle completes during command reconciliation without losing or repeating its legitimate award', async () => {
    const original = fixture('extension_last_cycle', { ...scrap, count: 1 }, [], false)
    const owner = await register('extension_last_cycle', original), command = request(original, 2), id = randomUUID()
    now += 4_000
    const response = await send(owner, command, id)
    expect(response.statusCode, response.body).toBe(409)
    const refusal = response.json<Response>()
    expect(refusal.message).toBe('Only unfinished finite gathering or crafting can be extended.')
    expect(refusal.state).toEqual(publicState(advance(original, now).state))
    expect(refusal.state.inventory.scrap).toBe(31)
    expect(refusal.state.stats.gathered).toBe(1)
    expect(refusal.state.xp.Mining - original.xp.Mining).toBe(8)
    expect(refusal.state.activities.tender).toMatchObject({ order: { ...scrap, count: 1 }, status: 'complete', remainingCount: 0, nextAt: null })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect((await send(owner, command, id)).json()).toEqual(refusal)
    expect(await player(owner)).toEqual(refusal.state)
    expect((await send(owner, command)).statusCode).toBe(409)
    expect(await player(owner)).toEqual(refusal.state)
    const receipt = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.rows).toEqual([{ n: 1 }])
  })
})
