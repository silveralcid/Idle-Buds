import { describe, expect, it } from 'vitest'
import { executeCommand } from '../../src/game/commands.ts'
import { extendFiniteProduction, finiteProductionExtensionPreview, finiteProductionSnapshot } from '../../src/game/finite-production.ts'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, publicState, RuleError } from '../../src/game/index.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type ExtensionCommand = Extract<GameCommand, { type: 'extendFiniteProduction' }>
const scrap = { kind: 'gather', nodeId: 'earth-scrap' } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 1 } as const
const greens = { kind: 'gather', nodeId: 'earth-greens', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 1 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', markMaker: true } as const
const patrol = { kind: 'battle', zoneId: 'earth', count: 1 } as const
const tail: ActivityOrder[] = [kit, { ...blade, count: 1 }, patrol, fiber, greens]
const stale = 'This configured work changed. Close and reopen the add cycles editor before saving.'
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const fresh = (inventory: Record<string, number> = {}) => ({ ...createPlayer('Finite extension', 0, 'finite-extension-seed'), inventory })

// Build the public confirmation independently; the helper under test does not calculate expectations.
function snapshot(state: PlayerView, workerId = 'tender') {
  const activity = state.activities[workerId]
  return JSON.stringify({ workerId, work: activity ? { order: activity.order, queue: activity.queue } : null })
}
const request = (state: PlayerView, additionalCount = 2, workerId = 'tender'): ExtensionCommand => ({
  type: 'extendFiniteProduction', workerId, additionalCount, expected: snapshot(state, workerId),
})
function onlyCounts<T extends PlayerView>(before: T, configured: number, remaining: number, workerId = 'tender'): T {
  const expected = structuredClone(before)
  expected.activities[workerId].order.count = configured
  expected.activities[workerId].remainingCount = remaining
  return expected
}
function rejectWithoutMutation(state: GameState, command = request(state)) {
  const before = structuredClone(state)
  expect(() => extendFiniteProduction(state, command.workerId, command.additionalCount, command.expected)).toThrow(RuleError)
  expect(state).toEqual(before)
  // Check the mutating dispatcher too: applyCommand's clone must not conceal partial writes.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(RuleError)
  expect(state).toEqual(before)
}

describe('add cycles to unfinished finite production', () => {
  it('previews without writes, preserves the original four-second deadline, and equals four manually configured Scrap cycles', () => {
    const initial = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 2 } })
    const confirmed = snapshot(initial)
    const partial = advance(initial, 1_500).state
    const before = structuredClone(partial)
    expect(partial.activities.tender).toMatchObject({ durationMs: 4_000, remainingMs: 2_500, nextAt: 4_000, remainingCount: 2 })
    const preview = finiteProductionExtensionPreview(publicState(partial), 'tender', 2)
    expect(preview.error).toBeUndefined()
    expect(preview.order).toEqual({ ...scrap, count: 4 })
    expect(JSON.parse(preview.expected!)).toEqual(JSON.parse(confirmed))
    expect(finiteProductionSnapshot(partial, 'tender')).toBe(finiteProductionSnapshot(initial, 'tender'))
    preview.order!.count = 99
    expect(partial).toEqual(before)

    const extended = run(partial, { ...request(initial), expected: confirmed })
    expect(extended).toEqual(onlyCounts(before, 4, 4))
    expect(advance(extended, 3_999).state.stats.gathered).toBe(0)
    const first = advance(extended, 4_000).state
    expect(first.inventory.scrap).toBe(1)
    expect(first.xp.Mining).toBe(8)
    expect(first.activities.tender).toMatchObject({ nextAt: 8_000, remainingCount: 3 })
    const fourth = advance(extended, 16_000).state
    expect(fourth.inventory.scrap).toBe(4)
    expect(fourth.stats.gathered).toBe(4)
    expect(fourth.xp.Mining).toBe(32)
    expect(fourth.coins).toBe(4)
    expect(fourth.activities.tender).toMatchObject({ order: { ...scrap, count: 4 }, status: 'complete', nextAt: null, remainingMs: 0, remainingCount: 0 })
    const partitioned = [3_999, 4_000, 7_999, 8_000, 12_000, 16_000, 20_000]
      .reduce((state, at) => advance(state, at).state, extended)
    const offline = advance(extended, 20_000).state
    const manual = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 4 } })
    expect(partitioned).toEqual(offline)
    expect(offline).toEqual(advance(manual, 20_000).state)
  })

  it('adds to both configured total and elapsed remainder before a full five-order tail, preserving unrelated owned work', () => {
    let state = progressedFixture('Full extension queue', 0)
    state.formation = []
    state.upgrades.tool = 0
    state.inventory = { scrap: 30, fiber: 10 }
    state.stats.gathered = 0
    const workerId = state.buds[0].id
    state = run(state, { type: 'startActivity', workerId, order: { ...scrap, count: 20 } })
    state = run(state, { type: 'pauseActivity', workerId })
    state = run(state, { type: 'startActivity', order: { ...scrap, count: 3 } })
    for (const order of tail) state = run(state, { type: 'queueActivity', order })
    const confirmed = request(state)
    const before = advance(state, 5_000).state
    expect(before.activities.tender).toMatchObject({ order: { ...scrap, count: 3 }, remainingCount: 2, nextAt: 8_000, remainingMs: 3_000 })
    const extended = run(state, confirmed, 5_000)
    expect(extended).toEqual(onlyCounts(before, 5, 4))
    expect(extended.activities.tender.queue).toEqual([kit, { ...blade, count: 1 }, patrol, fiber, greens])
    const promoted = advance(extended, 20_000).state
    expect(promoted.inventory.scrap).toBe(35)
    expect(promoted.stats.gathered).toBe(5)
    expect(promoted.activities.tender).toMatchObject({ order: kit, nextAt: 25_000, remainingCount: 1, queue: [{ ...blade, count: 1 }, patrol, fiber, greens] })
    expect(promoted.activities[workerId]).toEqual(before.activities[workerId])

    const owned = structuredClone(before)
    extendFiniteProduction(owned, workerId, 3, snapshot(before, workerId))
    expect(owned).toEqual(onlyCounts(before, 23, 23, workerId))
    expect(owned.activities[workerId].status).toBe('paused')
  })

  it('treats omitted craft count as one and retains paused partial time and maker choice for two eventual gear rolls', () => {
    const initial = run(fresh({ scrap: 8, fiber: 2 }), { type: 'startActivity', order: blade })
    const paused = run(initial, { type: 'pauseActivity' }, 1_500)
    const extended = run(paused, request(paused, 1))
    expect(extended).toEqual(onlyCounts(paused, 2, 2))
    expect(extended.activities.tender).toMatchObject({ status: 'paused', nextAt: null, durationMs: 7_000, remainingMs: 5_500 })
    const waited = advance(extended, 20_000).state
    expect(waited.inventory).toEqual({ scrap: 8, fiber: 2 })
    expect(waited.equipment).toEqual([])
    const resumed = run(waited, { type: 'resumeActivity' })
    expect(resumed.activities.tender.nextAt).toBe(25_500)
    expect(advance(resumed, 25_499).state.stats.crafted).toBe(0)
    const first = advance(resumed, 25_500).state
    expect(first.inventory).toEqual({ scrap: 4, fiber: 1 })
    expect(first.activities.tender).toMatchObject({ nextAt: 32_500, remainingCount: 1 })
    const finished = advance(first, 32_500).state
    expect(finished.inventory).toEqual({})
    expect(finished.equipment).toHaveLength(2)
    expect(finished.equipment.every(gear => gear.definitionId === 'scrap-blade' && gear.maker === 'Finite extension')).toBe(true)
    expect(new Set(finished.equipment.map(gear => gear.id)).size).toBe(2)
    expect(finished.stats.crafted).toBe(2)
    expect(finished.xp.Crafting).toBe(28)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it.each([false, true])('extends an earned reserve-held cycle without repeating its time or automatically unpausing (%s)', paused => {
    const initial = run(fresh({ scrap: 9 }), { type: 'startActivity', order: kit })
    const protectedState = run(initial, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    let held = advance(protectedState, 5_000).state
    expect(held.activities.tender).toMatchObject({ status: 'blocked', nextAt: null, remainingMs: 0, remainingCount: 1, reserveHeld: true })
    if (paused) held = run(held, { type: 'pauseActivity' })
    const extended = run(held, request(held, 2))
    expect(extended).toEqual(onlyCounts(held, 3, 3))
    let released = run(extended, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    if (paused) {
      released = advance(released, 20_000).state
      expect(released.activities.tender).toMatchObject({ status: 'paused', remainingCount: 3, reserveHeld: true, nextAt: null, remainingMs: 0 })
      expect(released.stats.crafted).toBe(0)
      released = run(released, { type: 'resumeActivity' })
    }
    const resumeAt = paused ? 20_000 : 7_000
    expect(released.activities.tender).toMatchObject({ nextAt: resumeAt, remainingMs: 0, reserveHeld: true })
    const earned = advance(released, resumeAt).state
    expect(earned.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(earned.xp.Crafting).toBe(12)
    expect(earned.activities.tender).toMatchObject({ remainingCount: 2, nextAt: paused ? 25_000 : 12_000 })
    expect(earned.activities.tender.reserveHeld).toBeUndefined()
    expect(advance(earned, resumeAt).state).toEqual(earned)
    const finished = advance(earned, paused ? 30_000 : 17_000).state
    expect(finished.inventory).toEqual({ 'capture-kit': 3 })
    expect(finished.stats.crafted).toBe(3)
    expect(finished.xp.Crafting).toBe(36)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('keeps prior awards outside the added count and recovers ordinary material blocking without extra input consumption', () => {
    const initial = run(fresh({ scrap: 3 }), { type: 'startActivity', order: { ...kit, count: 2 } })
    const blocked = advance(initial, 5_000).state
    expect(blocked.inventory).toEqual({ 'capture-kit': 1 })
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', nextAt: null, remainingMs: 5_000, remainingCount: 1 })
    const extended = run(blocked, request(blocked, 1))
    expect(extended).toEqual(onlyCounts(blocked, 3, 2))
    extended.inventory.scrap = 6 // External replenishment; the ordinary scheduler owns recovery.
    const recovering = advance(extended, 5_000).state
    expect(recovering.activities.tender.nextAt).toBe(10_000)
    expect(advance(recovering, 14_999).state.inventory['capture-kit']).toBe(2)
    const finished = advance(recovering, 15_000).state
    expect(finished.inventory).toEqual({ 'capture-kit': 3 })
    expect(finished.xp.Crafting).toBe(36)
    expect(finished.stats.crafted).toBe(3)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('retains awarded pending gear and recovers only the two unfinished cycles through normal storage actions', () => {
    let state = progressedFixture('Pending extension', 0)
    state.inventory = { scrap: 12, fiber: 3 }
    state.stats.crafted = 0
    state = run(state, { type: 'startActivity', order: { ...blade, count: 2 } })
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({
      id: `extension-storage-${index}`, definitionId: index === 1 ? 'fiber-vest' : 'scrap-blade', slot: index === 1 ? 'armor' as const : 'weapon' as const, bonus: 1,
    }))
    const blocked = advance(state, 7_000).state
    const awarded = structuredClone(blocked.pendingRewards.tender.gear[0])
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 1 })
    expect(blocked.inventory).toEqual({ scrap: 8, fiber: 2 })
    const extended = run(blocked, request(blocked, 1))
    expect(extended).toEqual(onlyCounts(blocked, 3, 2))
    expect(extended.pendingRewards.tender.gear).toEqual([awarded])
    const claimed = run(extended, { type: 'equip', slot: 'weapon', gearId: 'extension-storage-0' })
    expect(claimed.equipment.find(gear => gear.id === awarded.id)).toEqual(awarded)
    expect(claimed.pendingRewards).toEqual({})
    expect(claimed.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2 })
    const recovering = run(claimed, { type: 'equip', slot: 'armor', gearId: 'extension-storage-1' })
    expect(recovering.activities.tender.nextAt).toBe(14_000)
    const finished = advance(recovering, 21_000).state
    expect(finished.inventory).toEqual({})
    expect(finished.stats.crafted).toBe(3)
    expect(finished.xp.Crafting - blocked.xp.Crafting).toBe(28)
    expect(finished.equipment.filter(gear => gear.maker === 'Pending extension')).toHaveLength(3)
    expect(finished.equipment.filter(gear => gear.id === awarded.id)).toEqual([awarded])
    expect(finished.rngCounter - blocked.rngCounter).toBe(2)
    expect(finished.nextId - blocked.nextId).toBe(2)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('refuses zero-remaining earned prefixes even while pending output and a waiting tail keep them blocked or paused', () => {
    let initial = progressedFixture('Finished prefix', 0)
    initial.inventory = { scrap: 12, fiber: 3 }
    initial = run(initial, { type: 'startActivity', order: blade })
    initial = run(initial, { type: 'queueActivity', order: kit })
    initial.equipment = Array.from({ length: inventoryCapacity(initial) - 2 }, (_, index) => ({
      id: `finished-prefix-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    const completed = advance(initial, 7_000).state
    expect(completed.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 0, queue: [kit] })
    expect(completed.pendingRewards.tender.gear).toHaveLength(1)
    for (const state of [completed, run(completed, { type: 'pauseActivity' })]) {
      expect(finiteProductionExtensionPreview(state, 'tender', 2).error).toBe('Only unfinished finite gathering or crafting can be extended.')
      rejectWithoutMutation(state)
    }
  })

  it('captures the new configured count separately from elapsed remainder without editing earlier saved intent', () => {
    let state = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 3 } })
    state = run(state, { type: 'queueActivity', order: kit })
    state.productionPlans = [{ name: 'Earlier plan', orders: [{ ...blade, count: 2 }] }]
    state.productionSetups = [{ name: 'Earlier setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
    const originalPlans = structuredClone(state.productionPlans), originalSetups = structuredClone(state.productionSetups)
    state = run(state, request(state, 2), 5_000)
    expect(state.activities.tender).toMatchObject({ order: { ...scrap, count: 5 }, remainingCount: 4 })
    expect(state.productionPlans).toEqual(originalPlans)
    expect(state.productionSetups).toEqual(originalSetups)
    state = run(state, { type: 'saveProductionPlan', slot: 1, name: 'Extended plan' })
    state = run(state, { type: 'saveProductionSetup', slot: 1, name: 'Extended setup', workerIds: ['tender'] })
    const orders = [{ ...scrap, count: 5 }, kit]
    expect(state.productionPlans).toEqual([...originalPlans, { name: 'Extended plan', orders }])
    expect(state.productionSetups).toEqual([...originalSetups, { name: 'Extended setup', workers: [{ workerId: 'tender', orders }] }])
  })

  it('binds exact current intent and the entire tail while allowing progress, pause, inventory and hold changes', () => {
    let initial = run(fresh({ scrap: 20, fiber: 5 }), { type: 'startActivity', order: { ...blade, count: 2 } })
    initial = run(initial, { type: 'queueActivity', order: kit })
    const confirmed = snapshot(initial)
    const paused = run(initial, { type: 'pauseActivity' }, 1_000)
    paused.inventory = {}
    paused.pendingRewards.Cooking = { items: { minnow: 1 }, gear: [] }
    expect(JSON.parse(finiteProductionSnapshot(paused, 'tender'))).toEqual(JSON.parse(confirmed))
    const extended = structuredClone(paused)
    extendFiniteProduction(extended, 'tender', 1, confirmed)
    expect(extended).toEqual(onlyCounts(paused, 3, 3))
    const changes: ((state: GameState) => void)[] = [
      state => { state.activities.tender.order = { ...blade, count: 2, markMaker: false } },
      state => { state.activities.tender.order.count = 3 },
      state => { state.activities.tender.queue.push(fiber) },
      state => { state.activities.tender.queue[0] = { ...kit, count: 2 } },
      state => { state.activities.tender.order = { ...scrap, count: 2 } },
    ]
    for (const change of changes) {
      const candidate = structuredClone(paused)
      change(candidate)
      expect(() => extendFiniteProduction(candidate, 'tender', 1, confirmed)).toThrow(stale)
      rejectWithoutMutation(candidate, { ...request(candidate, 1), expected: confirmed })
    }
    rejectWithoutMutation(paused, { ...request(paused), expected: JSON.stringify({ workerId: 'another-worker', work: { order: paused.activities.tender.order, queue: [kit] } }) })
  })

  it('rejects malformed current intent, inconsistent remainders, unavailable workers and invalid queues before any direct write', () => {
    const changes: ((state: GameState) => void)[] = [
      state => { delete state.activities.tender },
      state => { state.activities.tender.workerId = 'another-worker' },
      state => { state.activities.tender.status = 'complete' },
      state => { state.activities.tender.order = scrap },
      state => { state.activities.tender.order = { ...kit, count: null } },
      state => { state.activities.tender.order = patrol },
      ...[0, -1, 1.5, 3, NaN, Infinity, null].map(remainingCount => (state: GameState) => { state.activities.tender.remainingCount = remainingCount }),
      ...[0, -1, 1.5, 10_001, NaN].map(count => (state: GameState) => { state.activities.tender.order.count = count }),
      ...['retired', '__proto__', 'constructor'].map(nodeId => (state: GameState) => { state.activities.tender.order = { ...scrap, nodeId, count: 2 } }),
      state => { state.activities.tender.order = { ...kit, recipeId: 'retired' } },
      state => { state.activities.tender.queue = Array.from({ length: 6 }, () => kit) },
      state => { state.activities.tender.queue = null as unknown as ActivityOrder[] },
    ]
    for (const change of changes) {
      const state = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 2 } })
      change(state)
      const before = structuredClone(state)
      expect(finiteProductionExtensionPreview(state, 'tender', 1).error).toEqual(expect.any(String))
      expect(state).toEqual(before)
      rejectWithoutMutation(state, request(state, 1))
    }
    const foreign = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 2 } })
    foreign.activities['foreign-worker'] = { ...foreign.activities.tender, workerId: 'foreign-worker' }
    rejectWithoutMutation(foreign, request(foreign, 1, 'foreign-worker'))
  })

  it('rechecks existing level, discovery, zone, formation, breeding and aptitude eligibility when adding new work', () => {
    const base = progressedFixture('Extension eligibility', 0)
    base.formation = []
    const tide = run(base, { type: 'startActivity', order: { kind: 'craft', recipeId: 'tide-resonator', count: 2 } })
    const lowLevel = structuredClone(tide)
    lowLevel.xp.Crafting = 0
    const undiscovered = structuredClone(tide)
    undiscovered.discoveries = []
    const lockedZone = run(base, { type: 'startActivity', order: { kind: 'gather', nodeId: 'glass-quartz', count: 2 } })
    lockedZone.unlockedZones = ['earth']
    for (const state of [lowLevel, undiscovered, lockedZone]) {
      expect(finiteProductionExtensionPreview(state, 'tender', 1).error).toEqual(expect.any(String))
      rejectWithoutMutation(state, request(state, 1))
    }
    const workerId = base.buds[0].id
    const working = run(base, { type: 'startActivity', workerId, order: { ...scrap, count: 2 } })
    const formation = structuredClone(working)
    formation.formation = [workerId]
    const breeding = structuredClone(working)
    breeding.breeding = { primaryId: workerId, secondaryId: base.buds[1].id, speciesId: 'pebbleback', enhanced: false, readyAt: 90_000 }
    const unsuitable = structuredClone(working)
    unsuitable.buds[0].speciesId = 'spriglet'
    for (const state of [formation, breeding, unsuitable]) {
      expect(finiteProductionExtensionPreview(state, workerId, 1).error).toEqual(expect.any(String))
      rejectWithoutMutation(state, request(state, 1, workerId))
    }
  })

  it('enforces the configured-total ceiling and strict HTTP/MCP boundaries without an omitted-confirmation compatibility path', () => {
    const initial = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 9_999 } })
    const partial = advance(initial, 4_000).state
    const accepted = structuredClone(partial)
    extendFiniteProduction(accepted, 'tender', 1, snapshot(partial))
    expect(accepted).toEqual(onlyCounts(partial, 10_000, 9_999))
    rejectWithoutMutation(partial, request(partial, 2))
    const state = run(fresh(), { type: 'startActivity', order: { ...scrap, count: 2 } })
    for (const additionalCount of [0, -1, 1.5, 10_001, Number.MAX_SAFE_INTEGER, NaN, Infinity]) {
      expect(finiteProductionExtensionPreview(state, 'tender', additionalCount).error).toEqual(expect.any(String))
      rejectWithoutMutation(state, request(state, additionalCount))
    }
    for (const expected of ['', 'not-json', 'null', '{}', 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1), undefined]) {
      rejectWithoutMutation(state, { ...request(state), expected } as ExtensionCommand)
    }
    const valid = request(state, 1)
    for (const additionalCount of [1, 10_000]) {
      expect(() => assertGameCommand({ ...valid, additionalCount })).not.toThrow()
      expect(commandSchema.safeParse({ ...valid, additionalCount }).success).toBe(true)
    }
    for (const invalid of [
      ...[0, -1, 1.5, 10_001, NaN, Infinity, null, '2'].map(additionalCount => ({ ...valid, additionalCount })),
      ...[undefined, '', 'bad worker', '__proto__', 'constructor'].map(workerId => ({ ...valid, workerId })),
      ...[undefined, '', null, 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1)].map(expected => ({ ...valid, expected })),
      { ...valid, accountId: 'foreign' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
  })
})
