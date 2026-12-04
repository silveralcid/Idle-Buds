import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, inventorySlotsUsed, publicState, RuleError } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { productionPlanDeletionSnapshot, productionPlanQueuePreview, productionPlanQueueSnapshot, queueProductionPlan } from '../../src/game/production-plans.ts'
import type { GameCommand, GameState, ProductionOrder } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 6 }
const fiber: ProductionOrder = { kind: 'gather', nodeId: 'earth-fiber', count: 3 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 2 }
const blade: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const request = (state: GameState, workerId = 'tender', slot = 0): GameCommand => ({
  type: 'queueProductionPlan', slot, workerId, expected: productionPlanQueueSnapshot(publicState(state), slot, workerId),
})

function base(orders: ProductionOrder[] = [kit, blade]) {
  const state = progressedFixture('Queued plans', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10, greens: 2, minnow: 2 }
  state.productionPlans = [{ name: 'Supply batch', orders: structuredClone(orders) }, { name: 'Keep mining', orders: [scrap] }]
  state.productionSetups = [{ name: 'Keep team', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  return state
}

function working(orders?: ProductionOrder[]) {
  let state = run(base(orders), { type: 'startActivity', order: scrap })
  state = run(state, { type: 'queueActivity', order: fiber })
  return state
}

function rejects(state: GameState, command: GameCommand, message: string | RegExp) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  // This is the mutating dispatcher, so a partially appended valid first order cannot hide in a discarded clone.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}

function fillBag(state: GameState) {
  while (inventorySlotsUsed(state) < inventoryCapacity(state)) {
    state.equipment.push({ id: 'queue-full-' + state.equipment.length, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  }
}

describe('queue saved finite plans without replacing current work', () => {
  it('previews and appends the literal saved sequence after the existing tail, matching manual queue commands', () => {
    let before = working()
    before = run(before, { type: 'startActivity', workerId: before.buds[1].id, order: fiber })
    before = advance(before, 1_000).state
    const untouched = structuredClone(before)
    const preview = productionPlanQueuePreview(publicState(before), 0, 'tender')
    const expectedQueue: ProductionOrder[] = [
      { kind: 'gather', nodeId: 'earth-fiber', count: 3 },
      { kind: 'craft', recipeId: 'capture-kit', count: 2 },
      { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
    ]
    expect(preview.error).toBeUndefined()
    expect(preview.activity?.queue).toEqual(expectedQueue)
    expect(preview.activity).toMatchObject({ order: scrap, remainingCount: 6, remainingMs: 3_000, durationMs: 4_000, nextAt: 4_000 })
    expect(before).toEqual(untouched)
    const queued = run(before, request(before))
    const manual = run(run(before, { type: 'queueActivity', order: kit }), { type: 'queueActivity', order: blade })
    expect(queued).toEqual(manual)
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: expectedQueue })
    expect({ ...queued, activities: before.activities }).toEqual(before)
    // Neither preview nor queued orders alias the persisted source or one another.
    preview.plan!.orders[0].count = 99
    preview.activity!.queue[0].count = 98
    queued.productionPlans![0]!.orders[0].count = 97
    expect(queued.activities.tender.queue).toEqual(expectedQueue)
    expect(before).toEqual(untouched)
  })

  it('keeps an explicit pause, partial time, full storage and pending output while adding only waiting orders', () => {
    let state = run(working(), { type: 'pauseActivity' }, 1_000)
    fillBag(state)
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { 'trail-stew': 1 }, gear: [] } }
    const before = structuredClone(state)
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [fiber, kit, blade] })
    expect(queued.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, durationMs: 4_000, nextAt: null, remainingCount: 6 })
    expect(queued.pendingRewards).toEqual(before.pendingRewards)
    expect({ ...queued, activities: before.activities }).toEqual(before)
    const later = advance(queued, 60_000).state
    expect(later.activities).toEqual(queued.activities)
    expect(later.inventory).toEqual(before.inventory)
    expect(later.pendingRewards).toEqual(before.pendingRewards)
  })

  it.each([false, true])('preserves an earned reserve hold, including explicit pause=%s, and never repeats earned time', (pause) => {
    let state = base()
    state.inventory = { scrap: 9 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = advance(state, 5_000).state
    if (pause) state = run(state, { type: 'pauseActivity' })
    expect(state.activities.tender).toMatchObject({ status: pause ? 'paused' : 'blocked', reserveHeld: true, remainingMs: 0, nextAt: null, remainingCount: 3 })
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [kit, blade] })
    expect({ ...queued, activities: state.activities }).toEqual(state)
    let released = run(queued, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    if (pause) {
      expect(released.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, nextAt: null })
      expect(released.inventory).toEqual({ scrap: 9 })
      released = run(released, { type: 'resumeActivity' })
    }
    const completed = advance(released, 7_000).state
    expect(completed.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(completed.stats.crafted).toBe(state.stats.crafted + 1)
    expect(completed.xp.Crafting).toBe(state.xp.Crafting + 12)
    expect(completed.activities.tender).toMatchObject({ remainingCount: 2, nextAt: 12_000, remainingMs: 5_000, queue: [kit, blade] })
    expect(completed.activities.tender.reserveHeld).toBeUndefined()
  })

  it.each(['inputs', 'reserve', 'storage'] as const)('allows ordinary %s blocking without resetting the current hold', (kind) => {
    let state = base()
    if (kind === 'inputs') state.inventory = {}
    if (kind === 'reserve') state.productionReserves = { scrap: 30 }
    if (kind === 'storage') fillBag(state)
    state = run(state, { type: 'startActivity', order: kit })
    expect(state.activities.tender.status).toBe('blocked')
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [kit, blade] })
    expect({ ...queued, activities: state.activities }).toEqual(state)
  })

  it('uses exactly five waiting slots and atomically refuses an overflowing or six-order saved batch', () => {
    let state = working()
    state = run(run(state, { type: 'queueActivity', order: fiber }), { type: 'queueActivity', order: kit })
    const full = run(state, request(state))
    expect(full.activities.tender.queue).toEqual([fiber, fiber, kit, kit, blade])
    state = run(state, { type: 'queueActivity', order: blade })
    rejects(state, request(state), 'This work queue is full.')
    const six = run(base([kit, blade, kit, blade, kit, blade]), { type: 'startActivity', order: scrap })
    rejects(six, request(six), 'This work queue is full.')
    expect(six.activities.tender.queue).toEqual([])
  })

  it('rejects a valid first order followed by a locked later recipe without any partial append', () => {
    const state = working([kit, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }])
    state.discoveries = []
    expect(productionPlanQueuePreview(publicState(state), 0, 'tender')).toMatchObject({ error: 'Discover this recipe before crafting it.' })
    rejects(state, request(state), 'Discover this recipe before crafting it.')
    state.xp.Crafting = 0
    rejects(state, request(state), 'Requires Crafting level 25.')
  })

  it('rejects malformed, retired, empty and battle saved intent without changing live work', () => {
    const source = working()
    for (const orders of [
      [], [{ kind: 'craft', recipeId: 'retired', count: 1 }],
      [kit, { kind: 'craft', recipeId: 'capture-kit', count: -1 }],
      [{ kind: 'battle', zoneId: 'earth', count: 1 }], Array(7).fill(kit),
    ]) {
      const state = structuredClone(source)
      state.productionPlans![0]!.orders = orders as ProductionOrder[]
      const before = structuredClone(state)
      expect(productionPlanQueuePreview(publicState(state), 0, 'tender').error).toBeTruthy()
      expect(() => queueProductionPlan(state, 0, 'tender', productionPlanQueueSnapshot(publicState(state), 0, 'tender'))).toThrow(RuleError)
      expect(state).toEqual(before)
    }
    rejects(source, request(source, 'tender', 2), 'This production plan slot is empty.')
  })

  it('refuses idle, complete, continuous current work and continuous saved orders but accepts a default single craft count', () => {
    const idle = base()
    rejects(idle, request(idle), 'Start an activity before queuing another.')
    const completed = advance(run(base(), { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }), 5_000).state
    rejects(completed, request(completed), 'Start an activity before queuing another.')
    const continuous = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
    rejects(continuous, request(continuous), 'Choose a finite order before adding to its queue.')
    for (const order of [{ kind: 'craft', recipeId: 'capture-kit', count: null }, { kind: 'gather', nodeId: 'earth-fiber' }] as ProductionOrder[]) {
      const state = working([order])
      rejects(state, request(state), 'Queued orders need a finite cycle count.')
    }
    const implicitOne = working([{ kind: 'craft', recipeId: 'capture-kit' }])
    expect(run(implicitOne, request(implicitOne)).activities.tender.queue).toEqual([fiber, { kind: 'craft', recipeId: 'capture-kit' }])
  })

  it('reuses owned Bud aptitude, commitment and assigned-skill checks without moving another worker', () => {
    let state = run(base(), { type: 'startActivity', order: fiber })
    const worker = state.buds[0].id
    state = run(state, { type: 'startActivity', workerId: worker, order: kit })
    const queued = run(state, request(state, worker))
    expect(queued.activities[worker]).toEqual({ ...state.activities[worker], queue: [kit, blade] })
    expect(queued.activities.tender).toEqual(state.activities.tender)
    rejects(state, request(state, 'foreign-worker'), 'This Bud is unavailable.')
    const formation = structuredClone(state)
    formation.formation.push(worker)
    rejects(formation, request(formation, worker), 'Remove this Bud from the battle formation first.')
    const breeding = structuredClone(state)
    breeding.breeding = { primaryId: worker, secondaryId: state.buds[1].id, speciesId: 'pebbleback', readyAt: 90_000, enhanced: false }
    rejects(breeding, request(breeding, worker), 'This Bud is breeding.')
    const aptitude = structuredClone(state)
    aptitude.buds[0].speciesId = 'spriglet'
    rejects(aptitude, request(aptitude, worker), 'This Bud lacks the required work aptitude.')
    const mining = run(base(), { type: 'startActivity', workerId: worker, order: scrap })
    rejects(mining, request(mining, worker), 'A Bud’s queue stays within its assigned skill.')
  })

  it('keeps Tender cross-skill orders and a legal finite battle prefix under ordinary queue rules', () => {
    const crossSkill = working([{ kind: 'craft', recipeId: 'trail-stew', count: 2 }, kit])
    expect(run(crossSkill, request(crossSkill)).activities.tender.queue).toEqual([fiber, { kind: 'craft', recipeId: 'trail-stew', count: 2 }, kit])
    const initial = base([fiber, kit])
    initial.formation = [initial.buds[2].id, initial.buds[3].id]
    const battle = run(initial, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 2 } })
    const queued = run(battle, request(battle))
    expect(queued.activities.tender).toEqual({ ...battle.activities.tender, queue: [fiber, kit] })
    expect({ ...queued, activities: battle.activities }).toEqual(battle)
  })

  it('binds confirmations to source, explicit worker and configured prefix while ordinary progress stays valid', () => {
    const state = working()
    const confirmation = request(state)
    const progressed = advance(state, 5_000).state
    expect(progressed.activities.tender).toMatchObject({ remainingCount: 5, remainingMs: 3_000, nextAt: 8_000 })
    expect(productionPlanQueueSnapshot(publicState(progressed), 0, 'tender')).toBe(productionPlanQueueSnapshot(publicState(state), 0, 'tender'))
    const queued = run(progressed, confirmation)
    expect(queued.activities.tender).toEqual({ ...progressed.activities.tender, queue: [fiber, kit, blade] })
    expect(queued.inventory).toEqual(progressed.inventory)
    const reordered = JSON.stringify({ workerId: 'tender', work: { queue: [fiber], order: scrap }, plan: { orders: [kit, blade], name: 'Supply batch' }, slot: 0 })
    expect(run(state, { type: 'queueProductionPlan', slot: 0, workerId: 'tender', expected: reordered })).toEqual(run(state, confirmation))
    rejects(state, { ...confirmation, workerId: state.buds[0].id } as GameCommand, /saved plan or configured work changed/)
  })

  it('rejects changed saved source, current work, tail edits and queue advancement without appending', () => {
    const state = working()
    const confirmation = request(state)
    const changes: GameCommand[] = [
      { type: 'renameProductionPlan', slot: 0, name: 'Renamed source' },
      { type: 'authorProductionPlan', slot: 0, plan: { name: 'Supply batch', orders: [blade, kit] }, expected: JSON.stringify(state.productionPlans![0]) },
      { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } },
      { type: 'removeQueued', index: 0, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 0 }) },
      { type: 'queueActivity', order: kit },
    ]
    for (const change of changes) rejects(run(state, change), confirmation, /saved plan or configured work changed/)
    rejects(run(state, { type: 'clearProductionPlan', slot: 0, expected: productionPlanDeletionSnapshot(state, 0) }), confirmation, 'This production plan slot is empty.')
    const reordered = run(state, { type: 'queueActivity', order: kit })
    rejects(run(reordered, { type: 'moveQueued', index: 1, to: 0, expected: queueActionSnapshot(reordered, 'tender', { type: 'moveQueued', index: 1, to: 0 }) }), request(reordered), /saved plan or configured work changed/)
    const advanced = advance(state, 24_000).state
    expect(advanced.activities.tender.order).toEqual(fiber)
    rejects(advanced, confirmation, /saved plan or configured work changed/)
    const noTail = run(base(), { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    rejects(advance(noTail, 5_000).state, request(noTail), 'Start an activity before queuing another.')
  })

  it('executes the independently expected recipe sequence equally through one offline advance or foreground partitions', () => {
    let state = base()
    state.inventory = { scrap: 15, fiber: 5 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    state = run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'fiber-vest', count: 1 } })
    state = advance(state, 1_000).state
    const queued = run(state, request(state))
    expect(queued.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'fiber-vest', count: 1 }, kit, blade])
    const offline = advance(JSON.parse(JSON.stringify(queued)) as GameState, 60_000).state
    const online = [4_999, 5_000, 12_000, 17_000, 22_000, 29_000, 60_000].reduce((next, at) => advance(next, at).state, queued)
    const manual = run(run(state, { type: 'queueActivity', order: kit }), { type: 'queueActivity', order: blade })
    expect(offline).toEqual(online)
    expect(offline).toEqual(advance(manual, 60_000).state)
    // Three kits use nine Scrap, the vest uses one Scrap/three Fiber, and the blade uses four Scrap/one Fiber.
    expect(offline.inventory).toEqual({ scrap: 1, fiber: 1, 'capture-kit': 3 })
    expect(offline.equipment.map(gear => [gear.definitionId, gear.maker])).toEqual([['fiber-vest', undefined], ['scrap-blade', 'Queued plans']])
    expect(offline.stats.crafted).toBe(state.stats.crafted + 5)
    expect(offline.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(offline.productionPlans).toEqual(state.productionPlans)
    expect(offline.productionSetups).toEqual(state.productionSetups)
  })

  it('keeps shared and MCP validation strict and bounds the authoritative confirmation', () => {
    const state = working()
    const valid = request(state)
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.safeParse(valid).success).toBe(true)
    for (const invalid of [
      { ...valid, slot: -1 }, { ...valid, slot: 3 }, { ...valid, slot: 0.5 }, { ...valid, workerId: '' },
      { ...valid, workerId: undefined }, { ...valid, expected: undefined }, { ...valid, expected: '' },
      { ...valid, expected: 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1) }, { ...valid, accountId: 'foreign' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
    rejects(state, { ...valid, expected: 'not-json' } as GameCommand, 'Invalid saved plan queue confirmation.')
    rejects(state, { ...valid, expected: 'null' } as GameCommand, /saved plan or configured work changed/)
    const before = structuredClone(state)
    expect(() => queueProductionPlan(state, 0, 'tender', 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1))).toThrow('Invalid saved plan queue confirmation.')
    expect(state).toEqual(before)
  })
})
