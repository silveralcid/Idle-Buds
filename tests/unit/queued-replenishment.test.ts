import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, inventorySlotsUsed, publicState, RuleError } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { productionWorkSnapshot, queuedReplenishmentPreview } from '../../src/game/production-replenishment.ts'
import type { GameCommand, GameState, ProductionOrder } from '../../src/game/types.ts'
import { compareProductionWorker } from '../../src/ui/worker-model.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type QueueBatch = Extract<GameCommand, { type: 'queueReplenishment' }>
const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 6 }
const blade: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const batch: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 3 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function request(state: GameState, desiredStock = 5, expectedCycles = 3, workerId = 'tender'): QueueBatch {
  return { type: 'queueReplenishment', recipeId: 'capture-kit', workerId, desiredStock, expectedCycles, expectedWork: productionWorkSnapshot(state, workerId) }
}
function base() {
  const state = progressedFixture('Queue batches', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 60, fiber: 4, 'capture-kit': 2 }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [structuredClone(blade)] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [structuredClone(scrap)] }] }))
  return state
}
function working() {
  return run(run(base(), { type: 'startActivity', order: scrap }), { type: 'queueActivity', order: blade })
}
function rejects(state: GameState, command: QueueBatch, message: string | RegExp, validatedMessage = message) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(validatedMessage)
  expect(state).toEqual(before)
  // Check the actual mutating dispatcher, not only the outer clone-and-apply wrapper.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}
function fillBag(state: GameState) {
  while (inventorySlotsUsed(state) < inventoryCapacity(state)) {
    state.equipment.push({ id: `queued-batch-full-${state.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  }
}

describe('fixed replenishment appended to ordinary finite work', () => {
  it('previews a literal three-cycle batch, then changes only the selected tail and matches a manual queue command', () => {
    let state = working()
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
    state = advance(state, 1_000).state
    const before = structuredClone(state)
    const preview = queuedReplenishmentPreview(publicState(state), 'capture-kit', 'tender', 5)
    expect(preview.error).toBeUndefined()
    expect(preview.batch).toMatchObject({ inventoryStock: 2, pendingStock: 0, countedStock: 2, cycles: 3, expectedOutput: 3 })
    expect(preview.activity).toEqual({ ...state.activities.tender, queue: [blade, batch] })
    expect(state).toEqual(before)
    const result = applyCommand(state, request(state), state.lastAt)
    expect(result.message).toBe('Fixed replenishment batch queued: 3 cycles, 3 output. Current work and existing queued orders are kept.')
    expect(result.state).toEqual(run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } }))
    expect(result.state.activities.tender).toMatchObject({ order: scrap, remainingCount: 6, remainingMs: 3_000, durationMs: 4_000, nextAt: 4_000, queue: [blade, batch] })
    expect({ ...result.state, activities: state.activities }).toEqual(state)
    preview.activity!.queue[0].count = 99
    expect(result.state.activities.tender.queue).toEqual([blade, batch])
    expect(state).toEqual(before)
  })

  it('keeps genuine paused partial work, every saved slot, unselected work and full-storage pending output', () => {
    let state = working()
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
    fillBag(state)
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [blade, batch] })
    expect(queued.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null, remainingCount: 6 })
    expect(queued.activities[state.buds[1].id]).toEqual(state.activities[state.buds[1].id])
    expect({ ...queued, activities: state.activities }).toEqual(state)
    const later = advance(queued, 60_000).state
    expect(later.activities).toEqual(queued.activities)
    expect(later.inventory).toEqual(state.inventory)
    expect(later.pendingRewards).toEqual(state.pendingRewards)
  })

  it.each([false, true])('preserves an earned reserve hold with explicit pause=%s and releases it only once', (pause) => {
    let state = base()
    state.inventory = { scrap: 9, 'capture-kit': 2 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = advance(state, 5_000).state
    if (pause) state = run(state, { type: 'pauseActivity' })
    expect(state.activities.tender).toMatchObject({ status: pause ? 'paused' : 'blocked', reserveHeld: true, remainingMs: 0, nextAt: null })
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [batch] })
    expect({ ...queued, activities: state.activities }).toEqual(state)
    let released = run(queued, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    if (pause) {
      expect(released.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, nextAt: null })
      expect(released.inventory).toEqual({ scrap: 9, 'capture-kit': 2 })
      released = run(released, { type: 'resumeActivity' })
    }
    const resumed = advance(released, 7_000).state
    expect(resumed.inventory).toEqual({ scrap: 6, 'capture-kit': 3 })
    expect(resumed.stats.crafted).toBe(state.stats.crafted + 1)
    expect(resumed.xp.Crafting).toBe(state.xp.Crafting + 12)
    expect(resumed.activities.tender).toMatchObject({ remainingCount: 2, nextAt: 12_000, remainingMs: 5_000, queue: [batch] })
    expect(resumed.activities.tender.reserveHeld).toBeUndefined()
  })

  it('requires finite assigned work and exactly one available waiting slot without starting or displacing anything', () => {
    const idle = base()
    rejects(idle, request(idle), 'Start an activity before queuing another.')
    const complete = advance(run(base(), { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }), 5_000).state
    rejects(complete, request(complete, 5, 2), 'Start an activity before queuing another.')
    const continuous = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
    rejects(continuous, request(continuous), 'Choose a finite order before adding to its queue.')
    let state = working()
    for (let index = 0; index < 3; index++) state = run(state, { type: 'queueActivity', order: blade })
    const full = run(state, request(state))
    expect(full.activities.tender.queue).toEqual([blade, blade, blade, blade, batch])
    rejects(full, request(full), 'This work queue is full.')
    expect(queuedReplenishmentPreview(full, 'capture-kit', 'tender', 5)).toMatchObject({ batch: { cycles: 3 }, error: 'This work queue is full.' })
  })

  it('uses ordinary Bud skill, aptitude, commitment and prerequisite checks while Tender can follow finite battle work', () => {
    let state = working()
    const worker = state.buds[0].id
    state = run(state, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    const queued = run(state, request(state, 5, 3, worker))
    expect(queued.activities[worker]).toEqual({ ...state.activities[worker], queue: [batch] })
    expect(queued.activities.tender).toEqual(state.activities.tender)
    rejects(state, request(state, 5, 3, 'foreign-worker'), 'This Bud is unavailable.')
    const mining = run(base(), { type: 'startActivity', workerId: worker, order: scrap })
    rejects(mining, request(mining, 5, 3, worker), 'A Bud’s queue stays within its assigned skill.')
    const formation = structuredClone(state)
    formation.formation.push(worker)
    rejects(formation, request(formation, 5, 3, worker), 'Remove this Bud from the battle formation first.')
    const breeding = structuredClone(state)
    breeding.breeding = { primaryId: worker, secondaryId: state.buds[1].id, speciesId: 'pebbleback', readyAt: 90_000, enhanced: false }
    rejects(breeding, request(breeding, 5, 3, worker), 'This Bud is breeding.')
    const wrongAptitude = structuredClone(state)
    wrongAptitude.buds[0].speciesId = 'spriglet'
    rejects(wrongAptitude, request(wrongAptitude, 5, 3, worker), 'This Bud lacks the required work aptitude.')
    const locked = working()
    locked.xp.Crafting = 0
    rejects(locked, { ...request(locked, 1, 1), recipeId: 'prism-kit' }, 'Requires Crafting level 10.')
    const battleBase = base()
    battleBase.formation = [battleBase.buds[2].id, battleBase.buds[3].id]
    const battle = run(battleBase, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 2 } })
    expect(run(battle, request(battle)).activities.tender).toEqual({ ...battle.activities.tender, queue: [batch] })
  })

  it('accepts ordinary elapsed progress and canonical JSON but refuses positive stock, work, tail and advancement changes', () => {
    const state = working(), confirmation = request(state)
    const progressed = advance(state, 5_000).state
    const canonical = { ...confirmation, expectedWork: JSON.stringify({ queue: [{ recipeId: 'scrap-blade', markMaker: true, count: 1, kind: 'craft' }], order: { count: 6, nodeId: 'earth-scrap', kind: 'gather' } }) }
    expect(run(progressed, canonical).activities.tender).toEqual({ ...progressed.activities.tender, queue: [blade, batch] })
    for (const change of [
      { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } },
      { type: 'queueActivity', order: batch }, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 0 }) },
    ] as GameCommand[]) rejects(run(state, change), confirmation, /Stock or configured work changed/)
    const reordered = run(state, { type: 'queueActivity', order: batch })
    rejects(run(reordered, { type: 'moveQueued', index: 1, to: 0, expected: queueActionSnapshot(reordered, 'tender', { type: 'moveQueued', index: 1, to: 0 }) }), request(reordered), /Stock or configured work changed/)
    rejects(advance(state, 24_000).state, confirmation, /Stock or configured work changed/)
    const acquired = structuredClone(state)
    acquired.inventory['capture-kit'] = 3
    rejects(acquired, confirmation, /Stock or configured work changed/)
  })

  it('reconciles earned output before refusing changed positive cycles or returning an informative satisfied no-op', () => {
    let state = base()
    delete state.inventory['capture-kit']
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 4 } })
    const positive = request(state, 3, 3), satisfied = request(state, 1, 1)
    expect(() => applyCommand(state, positive, 5_000)).toThrow(/Stock or configured work changed/)
    const reconciled = advance(state, 5_000).state
    expect(reconciled.inventory['capture-kit']).toBe(1)
    expect(run(reconciled, request(reconciled, 3, 2)).activities.tender).toEqual({ ...reconciled.activities.tender, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] })
    const noop = applyCommand(state, satisfied, 5_000)
    expect(noop.message).toBe('Stock already satisfies the requested quantity. Current work was kept.')
    expect(noop.state).toEqual(reconciled)
    const ownedButCommitted = base()
    ownedButCommitted.formation.push(ownedButCommitted.buds[0].id)
    const zero = { ...request(ownedButCommitted, 2, 3, ownedButCommitted.buds[0].id), expectedWork: 'null' }
    expect(run(ownedButCommitted, zero)).toEqual(ownedButCommitted)
    rejects(ownedButCommitted, { ...zero, workerId: 'foreign-worker' }, 'This Bud is unavailable.')
    rejects(ownedButCommitted, { ...zero, expectedWork: 'not-json' }, 'Invalid confirmed work snapshot.')
    rejects(ownedButCommitted, { ...zero, expectedCycles: -1 }, 'Invalid confirmed replenishment quantity.', 'Invalid game command.')
  })

  it('excludes all future prefix and tail output and executes fixed cycles equally online, offline and manually', () => {
    let state = base()
    state.inventory = { scrap: 60, 'capture-kit': 2 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    state = run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    expect(queuedReplenishmentPreview(state, 'capture-kit', 'tender', 5).batch).toMatchObject({ countedStock: 2, cycles: 3 })
    const queued = run(state, request(state))
    expect(queued.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, batch])
    expect(advance(queued, 4_999).state.inventory).toEqual(state.inventory)
    const offline = advance(JSON.parse(JSON.stringify(queued)) as GameState, 30_000).state
    const online = [1_000, 5_000, 7_999, 12_000, 23_000, 30_000].reduce((next, at) => advance(next, at).state, queued)
    expect(online).toEqual(offline)
    expect(offline).toEqual(advance(run(state, { type: 'queueActivity', order: batch }), 30_000).state)
    // One current cycle, two existing queued cycles and three new cycles consume 18 Scrap, adding six kits.
    expect(offline.inventory).toEqual({ scrap: 42, 'capture-kit': 8 })
    expect(offline.stats.crafted).toBe(state.stats.crafted + 6)
    expect(offline.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    delete offline.inventory['capture-kit']
    expect(advance(offline, 90_000).state.activities.tender.status).toBe('complete')
  })

  it('admits without reserving inputs and later blocks normally after prefix consumption, then recovers fixed remaining cycles', () => {
    let state = base()
    state.inventory = { scrap: 9, 'capture-kit': 2 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    const queued = run(state, request(state))
    expect(queued.activities.tender.queue).toEqual([batch])
    const blocked = advance(queued, 15_000).state
    expect(blocked.inventory).toEqual({ 'capture-kit': 5 })
    expect(blocked.activities.tender).toMatchObject({ order: batch, status: 'blocked', remainingCount: 2, stopReason: 'Missing required inputs.', nextAt: null })
    blocked.inventory.scrap = 6
    const recovered = run(blocked, { type: 'protectBud', budId: blocked.buds[0].id, protected: true })
    const finished = advance(recovered, 25_000).state
    expect(finished.inventory).toEqual({ 'capture-kit': 7 })
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
  })

  it('compares actual queue admission without replacement, displacement or a promised material-start status', () => {
    const state = working(), before = structuredClone(state)
    const row = compareProductionWorker(publicState(state), 'tender', [batch], 'queue')
    expect(row).toMatchObject({ keeping: state.activities.tender, displaced: [] })
    expect(row.error).toBeUndefined()
    expect(row.replacing).toBeUndefined()
    expect(row.waiting).toBeUndefined()
    expect(row.orders[0]).toMatchObject({ skill: 'Crafting', aptitude: true, durationMs: 5_000 })
    expect(compareProductionWorker(state, state.buds[0].id, [batch], 'queue').error).toBe('Start an activity before queuing another.')
    expect(compareProductionWorker(state, state.buds[0].id, [batch], 'plan').error).toBeUndefined()
    const mining = run(base(), { type: 'startActivity', workerId: state.buds[0].id, order: scrap })
    expect(compareProductionWorker(mining, state.buds[0].id, [batch], 'queue').error).toBe('A Bud’s queue stays within its assigned skill.')
    const continuous = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
    expect(compareProductionWorker(continuous, 'tender', [batch], 'queue').error).toBe('Choose a finite order before adding to its queue.')
    let full = state
    for (let index = 0; index < 4; index++) full = run(full, { type: 'queueActivity', order: blade })
    expect(compareProductionWorker(full, 'tender', [batch], 'queue').error).toBe('This work queue is full.')
    const empty = base()
    empty.inventory = {}
    const blocked = run(empty, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    const waiting = compareProductionWorker(blocked, 'tender', [batch], 'queue')
    expect(waiting.error).toBeUndefined()
    expect(waiting.keeping?.stopReason).toBe('Missing required inputs.')
    expect(waiting.waiting).toBeUndefined()
    expect(state).toEqual(before)
  })

  it('aligns strict HTTP/shared and MCP shapes and rejects malformed direct commands atomically', () => {
    const state = working(), valid = request(state)
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.parse(valid)).toEqual(valid)
    for (const invalid of [
      { ...valid, workerId: undefined }, { ...valid, expectedWork: undefined }, { ...valid, accountId: 'other' },
      { ...valid, recipeId: 'unknown' }, { ...valid, expectedWork: '' }, { ...valid, expectedWork: 'x'.repeat(8193) },
      ...[-1, 0.5, 10_001, Number.MAX_SAFE_INTEGER + 1].flatMap(value => [{ ...valid, desiredStock: value }, { ...valid, expectedCycles: value }]),
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow(RuleError)
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
    rejects(state, { ...valid, expectedWork: 'not-json' }, 'Invalid confirmed work snapshot.')
    rejects(state, { ...valid, recipeId: 'scrap-blade' }, /fungible item/)
    rejects(state, { ...valid, recipeId: 'retired-recipe' }, /fungible item/, 'Invalid game command.')
    rejects(state, { ...valid, desiredStock: 10_001 }, 'Choose desired stock from 0 to 10000.', 'Invalid game command.')
    rejects(state, { ...valid, expectedCycles: 0.5 }, 'Invalid confirmed replenishment quantity.', 'Invalid game command.')
  })
})
