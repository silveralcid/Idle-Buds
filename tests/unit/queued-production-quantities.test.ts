import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { describe, expect, it } from 'vitest'
import { executeCommand } from '../../src/game/commands.ts'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, publicState } from '../../src/game/index.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { editQueuedProductionCount, queuedProductionEditPreview, queuedProductionEditSnapshot } from '../../src/game/queued-production.ts'
import type { ActivityOrder, GameCommand, GameState, ProductionOrder } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 6 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 3 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 2 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } as const
const stale = 'This queued work changed. Close and reopen the quantity editor before saving.'
type EditCommand = Extract<GameCommand, { type: 'editQueuedProductionCount' }>
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const request = (state: GameState, index = 0, count = 4, workerId = 'tender'): EditCommand => ({
  type: 'editQueuedProductionCount', workerId, index, count, expected: queuedProductionEditSnapshot(state, workerId, index),
})

function base() {
  const state = progressedFixture('Queued quantities', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10, greens: 2, minnow: 2 }
  state.productionPlans = [{ name: 'Keep plan', orders: [kit, blade] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  state.presets = [{ name: 'Keep formation', budIds: [state.buds[2].id], weapon: null, armor: null }]
  return state
}

function working(tail: ProductionOrder[] = [kit, fiber, blade]) {
  let state = run(base(), { type: 'startActivity', order: scrap })
  for (const order of tail) state = run(state, { type: 'queueActivity', order })
  return state
}

function rejects(state: GameState, command: EditCommand, message: string) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  // A discarded applyCommand clone must not hide partial writes by either mutating entrypoint.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  expect(() => editQueuedProductionCount(state, command.workerId, command.index, command.count, command.expected)).toThrow(message)
  expect(state).toEqual(before)
}

function fillBag(state: GameState) {
  while (inventorySlotsUsed(state) < inventoryCapacity(state)) {
    state.equipment.push({ id: `quantity-full-${state.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  }
}

describe('editing one waiting production quantity', () => {
  it('previews and edits a middle entry at five-slot capacity, matching manual removal, admission and reordering', () => {
    let state = working([kit, fiber, blade, { kind: 'craft', recipeId: 'fiber-vest', count: 4 }, { kind: 'gather', nodeId: 'earth-scrap', count: 5 }])
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: fiber })
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id }, 1_000)
    const before = structuredClone(state)
    const expectedQueue: ProductionOrder[] = [
      { kind: 'craft', recipeId: 'capture-kit', count: 2 },
      { kind: 'gather', nodeId: 'earth-fiber', count: 3 },
      { kind: 'craft', recipeId: 'scrap-blade', count: 7, markMaker: true },
      { kind: 'craft', recipeId: 'fiber-vest', count: 4 },
      { kind: 'gather', nodeId: 'earth-scrap', count: 5 },
    ]
    const preview = queuedProductionEditPreview(publicState(state), 'tender', 2, 7)
    expect(preview.error).toBeUndefined()
    expect(preview.previous).toEqual({ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true })
    expect(preview.order).toEqual({ kind: 'craft', recipeId: 'scrap-blade', count: 7, markMaker: true })
    expect(preview.activity).toEqual({ ...before.activities.tender, queue: expectedQueue })
    expect(state).toEqual(before)
    const edited = run(state, request(state, 2, 7))
    let manual = run(state, { type: 'removeQueued', index: 2, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 2 }) })
    manual = run(manual, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 7, markMaker: true } })
    manual = run(manual, { type: 'moveQueued', index: 4, to: 2, expected: queueActionSnapshot(manual, 'tender', { type: 'moveQueued', index: 4, to: 2 }) })
    expect(edited).toEqual(manual)
    expect(edited.activities.tender).toEqual({ ...before.activities.tender, queue: expectedQueue })
    expect(edited.activities.tender).toMatchObject({ remainingCount: 6, remainingMs: 3_000, durationMs: 4_000, nextAt: 4_000 })
    expect(edited.activities[state.buds[1].id]).toEqual(before.activities[state.buds[1].id])
    expect({ ...edited, activities: before.activities }).toEqual(before)
    preview.previous!.count = 99
    preview.order!.count = 98
    preview.activity!.queue[0].count = 97
    expect(state).toEqual(before)
    expect(edited.activities.tender.queue).toEqual(expectedQueue)
  })

  it('commits only a detached tail through the direct helper without aliasing current work or the previous queue', () => {
    const state = working(), before = structuredClone(state)
    const active = state.activities.tender, order = active.order, previousQueue = active.queue
    const expected = queuedProductionEditSnapshot(state, 'tender', 1)
    expect(editQueuedProductionCount(state, 'tender', 1, 1, expected)).toBe('Queued production quantity updated. Current work and queue order are kept.')
    const expectedQueue = [
      { kind: 'craft', recipeId: 'capture-kit', count: 2 },
      { kind: 'gather', nodeId: 'earth-fiber', count: 1 },
      { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
    ]
    expect(state.activities.tender).toBe(active)
    expect(active.order).toBe(order)
    expect(active.queue).not.toBe(previousQueue)
    expect(active.queue).toEqual(expectedQueue)
    expect(active).toEqual({ ...before.activities.tender, queue: expectedQueue })
    expect(previousQueue).toEqual(before.activities.tender.queue)
    expect({ ...state, activities: before.activities }).toEqual(before)
    previousQueue[0].count = 95
    previousQueue[1].count = 94
    expect(active.queue).toEqual(expectedQueue)
    state.productionPlans![0]!.orders[0].count = 93
    expect(active.queue).toEqual(expectedQueue)
  })

  it('keeps default one-cycle crafting editable and accepts both finite count boundaries', () => {
    const source = working([{ kind: 'craft', recipeId: 'capture-kit', markMaker: false }])
    expect(queuedProductionEditPreview(source, 'tender', 0, 10_000).previous).toEqual({ kind: 'craft', recipeId: 'capture-kit', markMaker: false })
    expect(commandSchema.safeParse(request(source, 0, 10_000)).success).toBe(true)
    const maximum = run(source, request(source, 0, 10_000))
    expect(maximum.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'capture-kit', count: 10_000, markMaker: false }])
    const minimum = run(maximum, request(maximum, 0, 1))
    expect(minimum.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'capture-kit', count: 1, markMaker: false }])
    expect({ ...minimum.activities.tender, queue: source.activities.tender.queue }).toEqual(source.activities.tender)
  })

  it('preserves a partial pause, missing inputs, full storage, all pending lanes and saved intent', () => {
    let state = working([kit, blade])
    const confirmation = request(state, 0, 6)
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 8 })
    state.inventory = {}
    fillBag(state)
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { 'trail-stew': 1 }, gear: [] } }
    const before = structuredClone(state)
    expect(queuedProductionEditSnapshot(state, 'tender', 0)).toBe(confirmation.expected)
    expect(queuedProductionEditPreview(publicState(state), 'tender', 0, 6).error).toBeUndefined()
    expect(state).toEqual(before)
    const edited = run(state, confirmation)
    expect(edited.activities.tender).toEqual({ ...before.activities.tender, queue: [
      { kind: 'craft', recipeId: 'capture-kit', count: 6 },
      { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
    ] })
    expect(edited.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, remainingCount: 6, nextAt: null })
    expect({ ...edited, activities: before.activities }).toEqual(before)
    const later = advance(edited, 60_000).state
    expect(later.activities).toEqual(edited.activities)
    expect(later.inventory).toEqual(before.inventory)
    expect(later.pendingRewards).toEqual(before.pendingRewards)
  })

  it('keeps a paused earned reserve hold and consumes the current cycle only after explicit release and resume', () => {
    let state = createPlayer('Held quantity', 0, 'quantity-reserve-hold')
    state.inventory = { scrap: 9 }
    state = run(state, { type: 'startActivity', order: kit })
    state = run(state, { type: 'queueActivity', order: blade })
    const confirmation = request(state, 0, 5)
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = run(advance(state, 5_000).state, { type: 'pauseActivity' }, 6_000)
    expect(state.activities.tender).toMatchObject({ reserveHeld: true, status: 'paused', remainingCount: 2, remainingMs: 0, nextAt: null })
    expect(queuedProductionEditSnapshot(state, 'tender', 0)).toBe(confirmation.expected)
    const before = structuredClone(state)
    state = run(state, confirmation)
    expect(state.activities.tender).toEqual({ ...before.activities.tender, queue: [{ kind: 'craft', recipeId: 'scrap-blade', count: 5, markMaker: true }] })
    expect({ ...state, activities: before.activities }).toEqual(before)
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    expect(state.inventory).toEqual({ scrap: 9 })
    expect(state.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingCount: 2, remainingMs: 0, nextAt: null })
    const resumed = advance(run(state, { type: 'resumeActivity' }, 8_000), 8_000).state
    expect(resumed.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(resumed.stats.crafted).toBe(1)
    expect(resumed.xp.Crafting).toBe(12)
    expect(resumed.activities.tender).toMatchObject({ order: kit, remainingCount: 1, nextAt: 13_000, queue: [{ kind: 'craft', recipeId: 'scrap-blade', count: 5, markMaker: true }] })
    expect(resumed.activities.tender.reserveHeld).toBeUndefined()
  })

  it('edits the sole waiting order when a completed prefix already has earned pending output', () => {
    let state = createPlayer('Pending quantity', 0, 'quantity-pending-prefix')
    state.inventory = { scrap: 8, fiber: 2 }
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({
      id: `quantity-owned-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    state = run(state, { type: 'equip', slot: 'weapon', gearId: state.equipment[0].id })
    state = run(state, { type: 'startActivity', order: blade })
    state = run(state, { type: 'queueActivity', order: kit })
    state = run(state, { type: 'equip', slot: 'weapon', gearId: null }, 1_000)
    state = advance(state, 7_000).state
    expect(state.activities.tender).toMatchObject({ order: blade, status: 'blocked', remainingCount: 0, nextAt: null, queue: [kit] })
    expect(state.inventory).toEqual({ scrap: 4, fiber: 1 })
    expect(state.stats.crafted).toBe(1)
    expect(state.pendingRewards.tender.gear).toHaveLength(1)
    const before = structuredClone(state)
    const preview = queuedProductionEditPreview(publicState(state), 'tender', 0, 4)
    expect(preview.error).toBeUndefined()
    expect(preview.activity).toEqual({ ...before.activities.tender, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 4 }] })
    const edited = run(state, request(state))
    expect(edited.activities.tender).toEqual({ ...before.activities.tender, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 4 }] })
    expect({ ...edited, activities: before.activities }).toEqual(before)
    expect(state).toEqual(before)
  })

  it('allows ordinary progress and JSONB object-key ordering without changing the confirmed identity', () => {
    const state = working([kit, fiber])
    const snapshot = queuedProductionEditSnapshot(state, 'tender', 0)
    expect(JSON.parse(snapshot)).toEqual({ workerId: 'tender', index: 0, work: {
      order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 },
      queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'gather', nodeId: 'earth-fiber', count: 3 }],
    } })
    const reorderedKeys = JSON.stringify({ work: {
      queue: [{ count: 2, recipeId: 'capture-kit', kind: 'craft' }, { count: 3, nodeId: 'earth-fiber', kind: 'gather' }],
      order: { count: 6, nodeId: 'earth-scrap', kind: 'gather' },
    }, index: 0, workerId: 'tender' })
    const progressed = advance(state, 5_000).state
    expect(progressed.activities.tender).toMatchObject({ remainingCount: 5, remainingMs: 3_000, nextAt: 8_000 })
    expect(queuedProductionEditSnapshot(progressed, 'tender', 0)).toBe(snapshot)
    const edited = run(progressed, { ...request(state), expected: reorderedKeys })
    expect(edited.activities.tender).toEqual({ ...progressed.activities.tender, queue: [
      { kind: 'craft', recipeId: 'capture-kit', count: 4 }, { kind: 'gather', nodeId: 'earth-fiber', count: 3 },
    ] })
    expect({ ...edited, activities: progressed.activities }).toEqual(progressed)
  })

  it('rejects stale source quantities, maker intent, tail changes, current configuration and promotion atomically', () => {
    const state = working(), confirmation = request(state, 1, 4)
    const changedCount = run(state, request(state, 1, 6))
    const changedMaker = structuredClone(state)
    changedMaker.activities.tender.queue[2] = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: false }
    let changedCurrent = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 5 } })
    for (const order of [kit, fiber, blade]) changedCurrent = run(changedCurrent, { type: 'queueActivity', order })
    const promoted = advance(state, 24_000).state
    expect(promoted.activities.tender.order).toEqual(kit)
    for (const changed of [
      changedCount, changedMaker, changedCurrent, promoted,
      run(state, { type: 'moveQueued', index: 1, to: 0, expected: queueActionSnapshot(state, 'tender', { type: 'moveQueued', index: 1, to: 0 }) }),
      run(state, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 0 }) }),
      run(state, { type: 'queueActivity', order: kit }),
    ]) rejects(changed, confirmation, stale)
    const oneWaiting = working([kit])
    const removed = run(oneWaiting, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(oneWaiting, 'tender', { type: 'removeQueued', index: 0 }) })
    rejects(removed, request(state), 'That queued production order is no longer waiting.')
  })

  it('binds the reviewed worker and waiting position even when another owned worker has editable work', () => {
    let state = base()
    const workerId = state.buds[0].id
    // Identical configured work and duplicate waiting entries isolate the worker/index binding.
    for (const id of ['tender', workerId]) {
      state = run(state, { type: 'startActivity', workerId: id, order: kit })
      state = run(state, { type: 'queueActivity', workerId: id, order: blade })
      state = run(state, { type: 'queueActivity', workerId: id, order: blade })
    }
    const confirmation = request(state)
    rejects(state, { ...confirmation, index: 1 }, stale)
    rejects(state, { ...confirmation, workerId }, stale)
    const edited = run(state, request(state, 0, 3, workerId))
    expect(edited.activities[workerId]).toEqual({ ...state.activities[workerId], queue: [
      { kind: 'craft', recipeId: 'scrap-blade', count: 3, markMaker: true },
      { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
    ] })
    expect(edited.activities.tender).toEqual(state.activities.tender)
    expect({ ...edited, activities: state.activities }).toEqual(state)
  })

  it('rechecks Bud ownership, commitments, aptitude and same-skill admission before touching the queue', () => {
    let state = base()
    const workerId = state.buds[0].id
    state = run(state, { type: 'startActivity', workerId, order: kit })
    state = run(state, { type: 'queueActivity', workerId, order: blade })
    const confirmation = request(state, 0, 3, workerId)
    const lost = structuredClone(state)
    lost.buds = lost.buds.filter(bud => bud.id !== workerId)
    rejects(lost, confirmation, 'This Bud is unavailable.')
    const formation = structuredClone(state)
    formation.formation.push(workerId)
    rejects(formation, confirmation, 'Remove this Bud from the battle formation first.')
    const breeding = structuredClone(state)
    breeding.breeding = { primaryId: workerId, secondaryId: state.buds[1].id, speciesId: 'pebbleback', readyAt: 90_000, enhanced: false }
    rejects(breeding, confirmation, 'This Bud is breeding.')
    const aptitude = structuredClone(state)
    aptitude.buds[0].speciesId = 'spriglet'
    rejects(aptitude, confirmation, 'This Bud lacks the required work aptitude.')
    const wrongSkill = run(base(), { type: 'startActivity', workerId, order: scrap })
    // A stored incompatible tail must not become valid merely because its quantity is edited.
    wrongSkill.activities[workerId].queue = [blade]
    rejects(wrongSkill, request(wrongSkill, 0, 3, workerId), 'A Bud’s queue stays within its assigned skill.')
  })

  it('retains current recipe, level and zone restrictions while material shortages remain ordinary waits', () => {
    const locked = working([{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }])
    locked.discoveries = []
    expect(queuedProductionEditPreview(locked, 'tender', 0, 3).error).toBe('Discover this recipe before crafting it.')
    rejects(locked, request(locked), 'Discover this recipe before crafting it.')
    locked.xp.Crafting = 0
    rejects(locked, request(locked), 'Requires Crafting level 25.')
    const zone = run(createPlayer('Locked zone', 0, 'quantity-locked-zone'), { type: 'startActivity', order: scrap })
    zone.activities.tender.queue = [{ kind: 'gather', nodeId: 'glass-scrap', count: 1 }]
    rejects(zone, request(zone), 'Meet this area’s combat or production requirement first.')
    const noInputs = working([blade])
    noInputs.inventory = {}
    expect(queuedProductionEditPreview(noInputs, 'tender', 0, 4).error).toBeUndefined()
    expect(run(noInputs, request(noInputs)).activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'scrap-blade', count: 4, markMaker: true }])
  })

  it('allows an editable production tail behind a finite patrol without changing the patrol', () => {
    let state = run(base(), { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 2 } })
    state = run(state, { type: 'queueActivity', order: fiber })
    const edited = run(state, request(state, 0, 1))
    expect(edited.activities.tender).toEqual({ ...state.activities.tender, queue: [{ kind: 'gather', nodeId: 'earth-fiber', count: 1 }] })
    expect({ ...edited, activities: state.activities }).toEqual(state)
  })

  it('rejects waiting battles, continuous work, malformed saved orders and unavailable definitions', () => {
    const cases: [unknown, string][] = [
      [{ kind: 'battle', zoneId: 'earth', count: 1 }, 'Only finite gathering or crafting orders can be edited.'],
      [{ kind: 'gather', nodeId: 'earth-scrap' }, 'Only finite gathering or crafting orders can be edited.'],
      [{ kind: 'craft', recipeId: 'capture-kit', count: null }, 'Only finite gathering or crafting orders can be edited.'],
      [{ kind: 'craft', recipeId: 'retired-recipe', count: 1 }, 'This queued production order is invalid or refers to unavailable content.'],
      [{ kind: 'gather', nodeId: 'retired-node', count: 1 }, 'This queued production order is invalid or refers to unavailable content.'],
      [{ kind: 'craft', recipeId: 'capture-kit', count: 0 }, 'This queued production order is invalid or refers to unavailable content.'],
      [{ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: 'yes' }, 'This queued production order is invalid or refers to unavailable content.'],
    ]
    for (const [order, message] of cases) {
      const state = working([kit])
      state.activities.tender.queue[0] = order as ActivityOrder
      const before = structuredClone(state)
      expect(queuedProductionEditPreview(publicState(state), 'tender', 0, 4).error).toBe(message)
      expect(state).toEqual(before)
      rejects(state, request(state), message)
    }
    const continuous = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
    continuous.activities.tender.queue = [kit]
    rejects(continuous, request(continuous), 'Choose a finite order before adding to its queue.')
    const idle = base()
    rejects(idle, request(idle), 'That queued production order is no longer waiting.')
  })

  it('keeps edited quantities fixed and executes the literal finite batch equally online, offline and after reload', () => {
    let state = createPlayer('Fixed edited batch', 0, 'quantity-fixed-execution')
    state.inventory = { scrap: 13 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    state = run(state, { type: 'queueActivity', order: kit })
    const edited = run(state, request(state, 0, 3), 1_000)
    expect(edited.inventory).toEqual({ scrap: 13 })
    expect(edited.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 1 }, remainingCount: 1, nextAt: 5_000, remainingMs: 4_000 })
    let manual = run(state, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 0 }) }, 1_000)
    manual = run(manual, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
    expect(edited).toEqual(manual)
    const first = advance(edited, 5_000).state
    expect(first.inventory).toEqual({ scrap: 10, 'capture-kit': 1 })
    expect(first.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 3 }, remainingCount: 3, nextAt: 10_000, queue: [] })
    const offline = advance(JSON.parse(JSON.stringify(edited)) as GameState, 30_000).state
    const online = [4_999, 5_000, 9_999, 10_000, 15_000, 20_000, 30_000].reduce((current, at) => advance(current, at).state, edited)
    expect(offline).toEqual(online)
    expect(offline).toEqual(advance(manual, 30_000).state)
    expect(offline.inventory).toEqual({ scrap: 1, 'capture-kit': 4 })
    expect(offline.stats.crafted).toBe(4)
    expect(offline.xp.Crafting).toBe(48)
    expect(offline.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 3 }, status: 'complete', remainingCount: 0, nextAt: null, queue: [] })
  })

  it('bounds the direct helper independently and preserves state on invalid workers, positions and quantities', () => {
    const state = working(), before = structuredClone(state), valid = request(state)
    const cases: [Partial<Record<keyof EditCommand, unknown>>, string][] = [
      ...['', undefined, null, 'invalid worker', 'w'.repeat(129)].map(workerId => [{ workerId }, 'Choose a worker explicitly.'] as [Partial<Record<keyof EditCommand, unknown>>, string]),
      ...[-1, 5, 0.5, NaN, Infinity, '0', null, undefined].map(index => [{ index }, 'Choose a waiting queue position from 1 to 5.'] as [Partial<Record<keyof EditCommand, unknown>>, string]),
      ...[0, -1, 1.5, 10_001, NaN, Infinity, '2', null, undefined].map(count => [{ count }, 'Choose a whole number of cycles from 1 to 10000.'] as [Partial<Record<keyof EditCommand, unknown>>, string]),
    ]
    for (const [fields, message] of cases) {
      const command = { ...valid, ...fields } as EditCommand
      expect(() => editQueuedProductionCount(state, command.workerId, command.index, command.count, command.expected)).toThrow(message)
      expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
      expect(queuedProductionEditPreview(state, command.workerId, command.index, command.count).error).toBe(message)
      expect(state).toEqual(before)
      expect(() => assertGameCommand(command)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(command).success).toBe(false)
      expect(() => applyCommand(state, command, state.lastAt)).toThrow('Invalid game command.')
      expect(state).toEqual(before)
    }
    rejects(state, { ...valid, workerId: 'foreign-worker' }, 'This Bud is unavailable.')
  })

  it('requires a bounded configuration confirmation and rejects extra mutation fields at public boundaries', () => {
    const state = working(), before = structuredClone(state), valid = request(state)
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.safeParse(valid).success).toBe(true)
    for (const expected of [undefined, null, '', 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1)]) {
      const command = { ...valid, expected } as EditCommand
      expect(() => assertGameCommand(command)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(command).success).toBe(false)
      expect(() => applyCommand(state, command, state.lastAt)).toThrow('Invalid game command.')
      expect(() => editQueuedProductionCount(state, 'tender', 0, 4, command.expected)).toThrow('Invalid queued production edit confirmation.')
      expect(state).toEqual(before)
    }
    rejects(state, { ...valid, expected: 'not-json' }, 'Invalid queued production edit confirmation.')
    for (const expected of ['null', '{}', '[]']) rejects(state, { ...valid, expected }, stale)
    for (const fields of [{ order: blade }, { recipeId: 'scrap-blade' }, { markMaker: false }, { to: 2 }, { slot: 0 }, { accountId: 'foreign' }]) {
      const command = { ...valid, ...fields }
      expect(() => assertGameCommand(command)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(command).success).toBe(false)
      expect(() => applyCommand(state, command, state.lastAt)).toThrow('Invalid game command.')
      expect(state).toEqual(before)
    }
  })
})
