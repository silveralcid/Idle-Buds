import { describe, expect, it } from 'vitest'
import { executeCommand } from '../../src/game/commands.ts'
import { continuousProductionLimitPreview, continuousProductionSnapshot, limitContinuousProduction } from '../../src/game/continuous-production.ts'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, publicState, RuleError } from '../../src/game/index.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type LimitCommand = Extract<GameCommand, { type: 'limitContinuousProduction' }>
const scrap = { kind: 'gather', nodeId: 'earth-scrap' } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: null } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: null, markMaker: true } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const fresh = (inventory: Record<string, number> = {}) => ({ ...createPlayer('Continuous limit', 0, 'continuous-limit-seed'), inventory })
// Construct the public confirmation independently; JSON object key order is not meaningful.
function snapshot(state: PlayerView, workerId = 'tender') {
  const work = state.activities[workerId]
  return JSON.stringify({ workerId, work: work ? { order: work.order, queue: work.queue } : null })
}
const request = (state: PlayerView, count = 2, workerId = 'tender'): LimitCommand => ({
  type: 'limitContinuousProduction', workerId, count, expected: snapshot(state, workerId),
})
function onlyCount(before: GameState, count: number, workerId = 'tender') {
  return { ...before, activities: { ...before.activities, [workerId]: {
    ...before.activities[workerId], order: { ...before.activities[workerId].order, count }, remainingCount: count,
  } } }
}
function rejectWithoutMutation(state: GameState, command = request(state)) {
  const before = structuredClone(state)
  expect(() => limitContinuousProduction(state, command.workerId, command.count, command.expected)).toThrow(RuleError)
  expect(state).toEqual(before)
  // Exercise the mutating dispatcher too; an applyCommand clone must not hide partial writes.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(RuleError)
  expect(state).toEqual(before)
}

describe('limit continuous production without replacing current work', () => {
  it('previews without mutation and keeps Scrap completions at four and eight seconds after limiting at 1.5 seconds', () => {
    const initial = run(fresh(), { type: 'startActivity', order: scrap })
    const confirmed = snapshot(initial)
    const partial = advance(initial, 1_500).state
    const before = structuredClone(partial)
    expect(partial.activities.tender).toMatchObject({ durationMs: 4_000, remainingMs: 2_500, nextAt: 4_000, remainingCount: null })
    const preview = continuousProductionLimitPreview(publicState(partial), 'tender', 2)
    expect(preview.error).toBeUndefined()
    expect(preview.order).toEqual({ kind: 'gather', nodeId: 'earth-scrap', count: 2 })
    expect(JSON.parse(preview.expected!)).toEqual(JSON.parse(confirmed))
    expect(continuousProductionSnapshot(partial, 'tender')).toBe(continuousProductionSnapshot(initial, 'tender'))
    preview.order!.count = 9
    expect(partial).toEqual(before)

    limitContinuousProduction(partial, 'tender', 2, confirmed)
    expect(partial).toEqual(onlyCount(before, 2))
    const early = advance(partial, 3_999).state
    expect(early.stats.gathered).toBe(0)
    const first = advance(early, 4_000).state
    expect(first.inventory.scrap).toBe(1)
    expect(first.xp.Mining).toBe(8)
    expect(first.activities.tender).toMatchObject({ nextAt: 8_000, remainingMs: 4_000, remainingCount: 1 })
    const last = advance(first, 8_000).state
    expect(last.inventory.scrap).toBe(2)
    expect(last.xp.Mining).toBe(16)
    expect(last.coins).toBe(2)
    expect(last.activities.tender).toMatchObject({ status: 'complete', nextAt: null, remainingMs: 0, remainingCount: 0, queue: [] })
    const offline = advance(partial, 20_000).state
    expect(offline).toEqual(advance(last, 20_000).state)
    const manual = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 2 } })
    expect(offline).toEqual(advance(manual, 20_000).state)
  })

  it('changes only both count fields for an owned paused worker, retaining unrelated maker work, rewards and saved intent', () => {
    let state = progressedFixture('Owned limit', 0)
    state.formation = []
    state.inventory = { scrap: 30, fiber: 8 }
    const workerId = state.buds[0].id
    state = run(state, { type: 'startActivity', order: blade })
    state = run(state, { type: 'startActivity', workerId, order: scrap })
    state = run(state, { type: 'pauseActivity', workerId }, 1_000)
    state.productionPlans = [{ name: 'Keep plan', orders: [{ ...blade, count: 3 }] }]
    state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId, orders: [{ ...scrap, count: 4 }] }] }]
    state.presets = [{ name: 'Keep formation', budIds: [state.buds[2].id], weapon: null, armor: null }]
    state.pendingRewards.Cooking = { items: { minnow: 2 }, gear: [] }
    const before = structuredClone(state)
    const preview = continuousProductionLimitPreview(publicState(state), workerId, 10_000)
    expect(preview.order).toEqual({ ...scrap, count: 10_000 })
    expect(preview.error).toBeUndefined()
    expect(state).toEqual(before)
    limitContinuousProduction(state, workerId, 10_000, snapshot(before, workerId))
    expect(state).toEqual(onlyCount(before, 10_000, workerId))
    expect(state.activities[workerId].status).toBe('paused')
    expect(state.activities.tender.order).toEqual(blade)
  })

  it('preserves a paused partial craft and maker setting until explicit resume, then spends inputs once at its original remaining duration', () => {
    const started = run(fresh({ scrap: 4, fiber: 1 }), { type: 'startActivity', order: blade })
    const paused = run(started, { type: 'pauseActivity' }, 1_500)
    const before = structuredClone(paused)
    const limited = run(paused, request(paused, 1))
    expect(limited).toEqual(onlyCount(before, 1))
    expect(limited.activities.tender).toMatchObject({ status: 'paused', nextAt: null, durationMs: 7_000, remainingMs: 5_500 })
    const waited = advance(limited, 20_000).state
    expect(waited.inventory).toEqual({ scrap: 4, fiber: 1 })
    expect(waited.stats.crafted).toBe(0)
    const resumed = run(waited, { type: 'resumeActivity' })
    expect(resumed.activities.tender.nextAt).toBe(25_500)
    expect(advance(resumed, 25_499).state.equipment).toEqual([])
    const finished = advance(resumed, 25_500).state
    expect(finished.inventory).toEqual({})
    expect(finished.equipment).toHaveLength(1)
    expect(finished.equipment[0]).toMatchObject({ definitionId: 'scrap-blade', maker: 'Continuous limit' })
    expect(finished.stats.crafted).toBe(1)
    expect(finished.xp.Crafting).toBe(14)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('allows structurally known blocked intent without readmitting current recipe eligibility', () => {
    let state = progressedFixture('Blocked limit', 0)
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'tide-resonator', count: null, markMaker: true } })
    state.xp.Crafting = 0
    state.discoveries = []
    state.activities.tender = { ...state.activities.tender, status: 'blocked', nextAt: null, stopReason: 'Reach Crafting level 25 first.' }
    const before = structuredClone(state)
    expect(continuousProductionLimitPreview(state, 'tender', 3)).toMatchObject({ order: { kind: 'craft', recipeId: 'tide-resonator', count: 3, markMaker: true } })
    limitContinuousProduction(state, 'tender', 3, snapshot(before))
    expect(state).toEqual(onlyCount(before, 3))
    const stillBlocked = advance(state, 30_000).state
    expect(stillBlocked.activities.tender).toMatchObject({ status: 'blocked', nextAt: null, remainingCount: 3 })
    expect(stillBlocked.stats.crafted).toBe(before.stats.crafted)
    expect(stillBlocked.inventory).toEqual(before.inventory)
  })

  it.each([false, true])('counts the earned reserve-held cycle once and preserves an explicit pause (%s)', paused => {
    const started = run(fresh({ scrap: 9 }), { type: 'startActivity', order: kit })
    const protectedState = run(started, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    let held = advance(protectedState, 5_000).state
    expect(held.activities.tender).toMatchObject({ status: 'blocked', remainingMs: 0, nextAt: null, reserveHeld: true, remainingCount: null })
    if (paused) held = run(held, { type: 'pauseActivity' })
    const limited = run(held, request(held, 2))
    expect(limited).toEqual(onlyCount(held, 2))
    let released = run(limited, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    if (paused) {
      released = advance(released, 20_000).state
      expect(released.activities.tender).toMatchObject({ status: 'paused', nextAt: null, reserveHeld: true, remainingMs: 0, remainingCount: 2 })
      expect(released.stats.crafted).toBe(0)
      released = run(released, { type: 'resumeActivity' })
    }
    const resumeAt = paused ? 20_000 : 7_000
    expect(released.activities.tender).toMatchObject({ nextAt: resumeAt, remainingMs: 0, reserveHeld: true })
    const earned = advance(released, resumeAt).state
    expect(earned.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(earned.xp.Crafting).toBe(12)
    expect(earned.activities.tender).toMatchObject({ remainingCount: 1, nextAt: paused ? 25_000 : 12_000 })
    expect(earned.activities.tender.reserveHeld).toBeUndefined()
    expect(advance(earned, resumeAt).state).toEqual(earned)
    const finished = advance(earned, paused ? 25_000 : 12_000).state
    expect(finished.inventory).toEqual({ scrap: 3, 'capture-kit': 2 })
    expect(finished.xp.Crafting).toBe(24)
    expect(finished.stats.crafted).toBe(2)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('excludes prior awarded cycles and keeps ordinary missing-input recovery for the new finite remainder', () => {
    const started = run(fresh({ scrap: 3 }), { type: 'startActivity', order: kit })
    const blocked = advance(started, 5_000).state
    expect(blocked.inventory).toEqual({ 'capture-kit': 1 })
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', remainingMs: 5_000, nextAt: null, remainingCount: null })
    const limited = run(blocked, request(blocked, 2))
    expect(limited).toEqual(onlyCount(blocked, 2))
    limited.inventory.scrap = 6 // Physical replenishment is external to the fixed completion limit.
    const recovering = advance(limited, 5_000).state
    expect(recovering.activities.tender.nextAt).toBe(10_000)
    expect(advance(recovering, 14_999).state.inventory['capture-kit']).toBe(2)
    const finished = advance(recovering, 15_000).state
    expect(finished.inventory).toEqual({ 'capture-kit': 3 })
    expect(finished.stats.crafted).toBe(3)
    expect(finished.xp.Crafting).toBe(36)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('keeps an already-awarded pending gear roll outside the count and recovers storage without rolling it again', () => {
    let state = progressedFixture('Pending limit', 0)
    state.inventory = { scrap: 12, fiber: 3 }
    state.stats.crafted = 0
    state = run(state, { type: 'startActivity', order: blade })
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({
      id: `limit-full-${index}`, definitionId: index === 1 ? 'fiber-vest' : 'scrap-blade', slot: index === 1 ? 'armor' as const : 'weapon' as const, bonus: 1,
    }))
    const blocked = advance(state, 7_000).state
    const awarded = structuredClone(blocked.pendingRewards.tender.gear[0])
    expect(awarded).toMatchObject({ definitionId: 'scrap-blade', maker: 'Pending limit' })
    expect(blocked.stats.crafted).toBe(1)
    expect(blocked.inventory).toEqual({ scrap: 8, fiber: 2 })
    const limited = run(blocked, request(blocked, 2))
    expect(limited).toEqual(onlyCount(blocked, 2))
    expect(limited.pendingRewards.tender.gear).toEqual([awarded])
    const claimed = run(limited, { type: 'equip', slot: 'weapon', gearId: 'limit-full-0' })
    expect(claimed.equipment.find(gear => gear.id === awarded.id)).toEqual(awarded)
    expect(claimed.pendingRewards).toEqual({})
    expect(claimed.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2 })
    const recovering = run(claimed, { type: 'equip', slot: 'armor', gearId: 'limit-full-1' })
    expect(recovering.activities.tender.nextAt).toBe(14_000)
    const finished = advance(recovering, 21_000).state
    expect(finished.stats.crafted).toBe(3)
    expect(finished.xp.Crafting - blocked.xp.Crafting).toBe(28)
    expect(finished.inventory).toEqual({})
    expect(finished.equipment.filter(gear => gear.maker === 'Pending limit')).toHaveLength(3)
    expect(finished.equipment.filter(gear => gear.id === awarded.id)).toEqual([awarded])
    expect(finished.rngCounter - blocked.rngCounter).toBe(2)
    expect(finished.nextId - blocked.nextId).toBe(2)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('admits the ordinary finite queue and captures configured counts rather than elapsed remainder', () => {
    const initial = run(fresh({ scrap: 1 }), { type: 'startActivity', order: scrap })
    let state = run(initial, request(initial, 2), 1_500)
    state = run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    state = run(state, { type: 'saveProductionPlan', slot: 0, name: 'Fixed work' }, 5_000)
    state = run(state, { type: 'saveProductionSetup', slot: 0, name: 'Fixed setup', workerIds: ['tender'] })
    const orders = [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }, { kind: 'craft', recipeId: 'capture-kit', count: 1 }]
    expect(state.activities.tender.remainingCount).toBe(1)
    expect(state.productionPlans).toEqual([{ name: 'Fixed work', orders }])
    expect(state.productionSetups).toEqual([{ name: 'Fixed setup', workers: [{ workerId: 'tender', orders }] }])
    const finished = advance(state, 13_000).state
    expect(finished.inventory.scrap).toBeUndefined()
    expect(finished.inventory['capture-kit']).toBe(1)
    expect(finished.stats.gathered).toBe(2)
    expect(finished.stats.crafted).toBe(1)
    expect(finished.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 1 }, status: 'complete', remainingCount: 0, queue: [] })
    expect(finished.productionPlans).toEqual(state.productionPlans)
    expect(finished.productionSetups).toEqual(state.productionSetups)
  })

  it('binds configured order, maker and worker while ignoring elapsed time, pauses and stock', () => {
    const initial = run(fresh({ scrap: 20, fiber: 5 }), { type: 'startActivity', order: blade })
    const confirmed = snapshot(initial)
    const paused = run(initial, { type: 'pauseActivity' }, 1_000)
    paused.inventory = {}
    paused.pendingRewards.Cooking = { items: { minnow: 1 }, gear: [] }
    expect(JSON.parse(continuousProductionSnapshot(paused, 'tender'))).toEqual(JSON.parse(confirmed))
    const limited = structuredClone(paused)
    limitContinuousProduction(limited, 'tender', 1, confirmed)
    expect(limited).toEqual(onlyCount(paused, 1))

    const changedMaker = structuredClone(paused)
    changedMaker.activities.tender.order = { ...blade, markMaker: false }
    rejectWithoutMutation(changedMaker, { ...request(changedMaker), expected: confirmed })
    const changedOrder = run(initial, { type: 'startActivity', order: kit }, 1_000)
    rejectWithoutMutation(changedOrder, { ...request(changedOrder), expected: confirmed })
    rejectWithoutMutation(initial, { ...request(initial), expected: JSON.stringify({ workerId: 'other-worker', work: { order: blade, queue: [] } }) })
  })

  it('rejects absent, finite, completed, queued, patrol and malformed current work before any write', () => {
    const changes: ((state: GameState) => void)[] = [
      state => { delete state.activities.tender },
      state => { state.activities.tender.order = { ...scrap, count: 2 }; state.activities.tender.remainingCount = 2 },
      state => { state.activities.tender.order = { kind: 'craft', recipeId: 'capture-kit' } },
      state => { state.activities.tender.order = { kind: 'battle', zoneId: 'earth' } },
      state => { state.activities.tender.status = 'complete' },
      state => { state.activities.tender.remainingCount = 0 },
      state => { state.activities.tender.queue = [{ ...scrap, count: 1 }] },
      state => { state.activities.tender.order = { kind: 'gather', nodeId: 'earth-scrap', count: null } as unknown as ActivityOrder },
      ...['retired', '__proto__', 'constructor'].map(nodeId => (state: GameState) => { state.activities.tender.order = { kind: 'gather', nodeId } }),
      state => { state.activities.tender.order = { kind: 'craft', recipeId: 'retired', count: null } },
    ]
    for (const change of changes) {
      const state = run(fresh(), { type: 'startActivity', order: scrap })
      change(state)
      const before = structuredClone(state)
      expect(continuousProductionLimitPreview(state, 'tender', 2).error).toEqual(expect.any(String))
      expect(state).toEqual(before)
      rejectWithoutMutation(state)
    }
    const foreign = run(fresh(), { type: 'startActivity', order: scrap })
    foreign.activities['foreign-worker'] = { ...foreign.activities.tender, workerId: 'foreign-worker' }
    expect(continuousProductionLimitPreview(foreign, 'foreign-worker', 2).error).toEqual(expect.any(String))
    rejectWithoutMutation(foreign, request(foreign, 2, 'foreign-worker'))
  })

  it('rejects invalid counts and confirmations atomically, while accepting both finite bounds', () => {
    const state = run(fresh(), { type: 'startActivity', order: scrap })
    for (const count of [0, -1, 1.5, 10_001, NaN, Infinity]) {
      expect(continuousProductionLimitPreview(state, 'tender', count).error).toEqual(expect.any(String))
      rejectWithoutMutation(state, request(state, count))
    }
    for (const expected of ['', 'not-json', 'null', '{}', 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1)]) {
      rejectWithoutMutation(state, { ...request(state), expected })
    }
    for (const count of [1, 10_000]) {
      const candidate = structuredClone(state)
      limitContinuousProduction(candidate, 'tender', count, snapshot(state))
      expect(candidate).toEqual(onlyCount(state, count))
    }
  })

  it('keeps authoritative and MCP command validation strict for required worker, finite count and bounded snapshot', () => {
    const state = run(fresh(), { type: 'startActivity', order: scrap })
    const valid = request(state, 1)
    for (const count of [1, 10_000]) {
      expect(() => assertGameCommand({ ...valid, count })).not.toThrow()
      expect(commandSchema.safeParse({ ...valid, count }).success).toBe(true)
    }
    for (const invalid of [
      ...[0, -1, 1.5, 10_001, NaN, Infinity, null, '2'].map(count => ({ ...valid, count })),
      { ...valid, workerId: undefined }, { ...valid, workerId: '' }, { ...valid, workerId: 'bad worker' },
      { ...valid, expected: undefined }, { ...valid, expected: '' }, { ...valid, expected: null },
      { ...valid, expected: 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1) }, { ...valid, accountId: 'foreign' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
  })
})
