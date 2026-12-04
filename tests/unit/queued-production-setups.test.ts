import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, inventorySlotsUsed, publicState, RuleError } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { productionSetupDeletionSnapshot, productionSetupQueuePreview, productionSetupQueueSnapshot, queueProductionSetup } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, ProductionOrder, ProductionSetup } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 6 }
const fiber: ProductionOrder = { kind: 'gather', nodeId: 'earth-fiber', count: 3 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 2 }
const blade: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const vest: ProductionOrder = { kind: 'craft', recipeId: 'fiber-vest', count: 1 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const ids = (state: GameState) => state.productionSetups![0]!.workers.map(entry => entry.workerId)
const request = (state: GameState, workerIds = ids(state), slot = 0): GameCommand => ({
  type: 'queueProductionSetup', slot, workerIds, expected: productionSetupQueueSnapshot(publicState(state), slot, workerIds),
})

function base() {
  const state = progressedFixture('Queued setups', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.productionPlans = [{ name: 'Keep individual', orders: [scrap] }]
  state.productionSetups = [{ name: 'Next shift', workers: [
    { workerId: 'tender', orders: [kit, blade] },
    { workerId: state.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }, { ...blade, count: 2 }] },
  ] }, { name: 'Keep setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  return state
}

function working() {
  let state = run(base(), { type: 'startActivity', order: scrap })
  state = run(state, { type: 'queueActivity', order: fiber })
  state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: { kind: 'craft', recipeId: 'capture-kit', count: 6 } })
  state = run(state, { type: 'queueActivity', workerId: state.buds[0].id, order: vest })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { ...fiber, count: 20 } })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[0].id }, 1_000)
  return run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
}

function rejects(state: GameState, command: GameCommand, message: string | RegExp) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  // Detect partial live writes directly, without relying on applyCommand discarding its clone.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}

describe('atomic queued production setups', () => {
  it('appends independently specified per-worker queues and equals manual queue commands while preserving partial work', () => {
    const state = working(), before = structuredClone(state), worker = state.buds[0].id
    const expected = {
      tender: [fiber, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }],
      [worker]: [vest, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }],
    }
    const preview = productionSetupQueuePreview(publicState(state), 0, ids(state))
    expect(preview.error).toBeUndefined()
    expect(preview.activities!.tender.queue).toEqual(expected.tender)
    expect(preview.activities![worker].queue).toEqual(expected[worker])
    expect(state).toEqual(before)
    const queued = run(state, request(state))
    let manual = run(run(state, { type: 'queueActivity', order: kit }), { type: 'queueActivity', order: blade })
    manual = run(manual, { type: 'queueActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    manual = run(manual, { type: 'queueActivity', workerId: worker, order: { ...blade, count: 2 } })
    expect(queued).toEqual(manual)
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: expected.tender })
    expect(queued.activities[worker]).toEqual({ ...before.activities[worker], queue: expected[worker] })
    expect(queued.activities.tender).toMatchObject({ status: 'running', remainingMs: 3_000, nextAt: 4_000 })
    expect(queued.activities[worker].status).toBe('paused')
    expect(queued.activities[worker].remainingMs).toBeGreaterThan(0)
    expect(queued.activities[worker].remainingMs).toBeLessThan(queued.activities[worker].durationMs)
    expect(queued.activities[state.buds[1].id]).toEqual(before.activities[state.buds[1].id])
    expect({ ...queued, activities: before.activities }).toEqual(before)
    preview.setup!.workers[0].orders[0].count = 99
    preview.activities![worker].queue[0].count = 98
    expect(state).toEqual(before)
    expect(queued.activities[worker].queue).toEqual(expected[worker])
  })

  it('keeps paused partial cycles, full storage and pending output for every lane', () => {
    let state = run(working(), { type: 'pauseActivity' })
    while (inventorySlotsUsed(state) < inventoryCapacity(state)) state.equipment.push({ id: 'setup-full-' + state.equipment.length, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    const before = structuredClone(state), queued = run(state, request(state))
    for (const worker of ids(state)) expect(queued.activities[worker]).toEqual({ ...before.activities[worker], queue: [
      ...before.activities[worker].queue, ...state.productionSetups![0]!.workers.find(entry => entry.workerId === worker)!.orders,
    ] })
    expect({ ...queued, activities: before.activities }).toEqual(before)
    const later = advance(queued, 60_000).state
    expect(later.activities).toEqual(queued.activities)
    expect(later.inventory).toEqual(before.inventory)
    expect(later.pendingRewards).toEqual(before.pendingRewards)
  })

  it('preserves a genuine earned reserve hold alongside another worker’s paused partial cycle', () => {
    let state = base()
    state.inventory = { scrap: 9, fiber: 1 }
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
    state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: kit })
    state = run(state, { type: 'pauseActivity', workerId: state.buds[0].id }, 1_000)
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = advance(state, 5_000).state
    expect(state.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0, nextAt: null, remainingCount: 3 })
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [kit, blade] })
    expect(queued.activities[state.buds[0].id]).toMatchObject({ status: 'paused', remainingMs: state.activities[state.buds[0].id].remainingMs })
    const released = advance(run(queued, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000), 7_000).state
    expect(released.inventory).toEqual({ scrap: 6, fiber: 1, 'capture-kit': 1 })
    expect(released.stats.crafted).toBe(state.stats.crafted + 1)
    expect(released.xp.Crafting).toBe(state.xp.Crafting + 12)
    expect(released.activities.tender).toMatchObject({ remainingCount: 2, nextAt: 12_000, queue: [kit, blade] })
    expect(released.activities.tender.reserveHeld).toBeUndefined()
    expect(released.activities[state.buds[0].id]).toEqual(queued.activities[state.buds[0].id])
  })

  it('rejects the final locked order on the last worker without appending valid earlier entries or orders', () => {
    const state = working()
    state.discoveries = []
    state.productionSetups![0]!.workers[1].orders = [kit, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }]
    expect(productionSetupQueuePreview(publicState(state), 0, ids(state)).error).toBe('Worker 2: Discover this recipe before crafting it.')
    rejects(state, request(state), 'Worker 2: Discover this recipe before crafting it.')
    state.xp.Crafting = 0
    rejects(state, request(state), 'Worker 2: Requires Crafting level 25.')
  })

  it('requires complete distinct owned mappings and permits explicit remapping of a retired saved worker', () => {
    const state = working(), worker = state.buds[0].id
    rejects(state, request(state, ['tender']), 'Choose one worker for every saved setup entry.')
    rejects(state, request(state, ['tender', 'tender']), 'Each setup entry needs a different worker.')
    rejects(state, request(state, ['tender', 'foreign']), 'This Bud is unavailable.')
    state.productionSetups![0]!.workers[1].workerId = 'retired-worker'
    rejects(state, request(state), 'This Bud is unavailable.')
    const queued = run(state, request(state, ['tender', worker]))
    expect(queued.activities[worker].queue).toEqual([vest, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }])
    expect(queued.productionSetups).toEqual(state.productionSetups)
    expect(queued.productionSetups![0]!.workers[1].workerId).toBe('retired-worker')
  })

  it('supports four mapped workers and enforces the five waiting slots separately and atomically', () => {
    const single = working()
    single.productionSetups![0]!.workers = [single.productionSetups![0]!.workers[0]]
    const oneQueued = run(single, request(single))
    expect(oneQueued.activities.tender).toEqual({ ...single.activities.tender, queue: [fiber, kit, blade] })
    expect(oneQueued.activities[single.buds[0].id]).toEqual(single.activities[single.buds[0].id])
    let state = working()
    const farmer = state.buds[5].id
    state = run(state, { type: 'startActivity', workerId: farmer, order: { kind: 'gather', nodeId: 'earth-greens', count: 6 } })
    state.productionSetups![0]!.workers.push(
      { workerId: state.buds[1].id, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 2 }] },
      { workerId: farmer, orders: [{ kind: 'gather', nodeId: 'earth-greens', count: 3 }] },
    )
    const queued = run(state, request(state))
    expect(queued.activities[state.buds[1].id]).toEqual({ ...state.activities[state.buds[1].id], queue: [{ kind: 'gather', nodeId: 'earth-fiber', count: 2 }] })
    expect(queued.activities[farmer]).toEqual({ ...state.activities[farmer], queue: [{ kind: 'gather', nodeId: 'earth-greens', count: 3 }] })
    const worker = state.buds[0].id
    state = run(run(state, { type: 'queueActivity', workerId: worker, order: kit }), { type: 'queueActivity', workerId: worker, order: vest })
    expect(run(state, request(state)).activities[worker].queue).toHaveLength(5)
    const full = run(state, { type: 'queueActivity', workerId: worker, order: kit })
    rejects(full, request(full), 'Worker 2: This work queue is full.')
    const six = working()
    six.productionSetups![0]!.workers[1].orders = [kit, blade, kit, blade, kit, blade]
    six.activities[six.buds[0].id].queue = []
    rejects(six, request(six), 'Worker 2: This work queue is full.')
  })

  it('retains existing admission restrictions for each worker while accepting ordinary material waits', () => {
    const state = working(), worker = state.buds[0].id
    const formed = structuredClone(state); formed.formation.push(worker)
    rejects(formed, request(formed), 'Worker 2: Remove this Bud from the battle formation first.')
    const breeding = structuredClone(state)
    breeding.breeding = { primaryId: worker, secondaryId: state.buds[1].id, speciesId: 'pebbleback', readyAt: 90_000, enhanced: false }
    rejects(breeding, request(breeding), 'Worker 2: This Bud is breeding.')
    const aptitude = structuredClone(state); aptitude.productionSetups![0]!.workers[1].orders = [{ kind: 'gather', nodeId: 'earth-greens', count: 1 }]
    rejects(aptitude, request(aptitude), 'Worker 2: This Bud lacks the required work aptitude.')
    const skill = structuredClone(state); skill.productionSetups![0]!.workers[1].orders = [scrap]
    rejects(skill, request(skill), 'Worker 2: A Bud’s queue stays within its assigned skill.')
    const missing = run(state, { type: 'startActivity', workerId: worker, order: kit })
    missing.inventory = {}
    const waiting = advance(missing, missing.activities[worker].nextAt!).state
    expect(waiting.activities[worker].status).toBe('blocked')
    expect(run(waiting, request(waiting)).activities[worker].queue).toEqual([{ kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }])
  })

  it('refuses continuous, idle and complete mapped work plus invalid or retired saved intent', () => {
    const state = working(), worker = state.buds[0].id
    const continuous = run(state, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: null } })
    rejects(continuous, request(continuous), 'Worker 2: Choose a finite order before adding to its queue.')
    const idle = run(state, { type: 'stopActivity', workerId: worker })
    rejects(idle, request(idle), 'Worker 2: Start an activity before queuing another.')
    const finishing = run(state, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    const completed = advance(finishing, finishing.activities[worker].nextAt!).state
    rejects(completed, request(completed), 'Worker 2: Start an activity before queuing another.')
    const infinite = structuredClone(state); infinite.productionSetups![0]!.workers[1].orders = [{ kind: 'craft', recipeId: 'capture-kit', count: null }]
    rejects(infinite, request(infinite), 'Worker 2: Queued orders need a finite cycle count.')
    for (const source of [
      { name: 'Empty', workers: [] },
      { name: 'Retired', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'retired', count: 1 }] }] },
      { name: 'Bad count', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: -1 }] }] },
      { name: 'Battle source', workers: [{ workerId: 'tender', orders: [{ kind: 'battle', zoneId: 'earth', count: 1 }] }] },
    ]) {
      const bad = structuredClone(state); bad.productionSetups![0] = source as ProductionSetup
      const before = structuredClone(bad)
      expect(() => queueProductionSetup(bad, 0, ['tender'], productionSetupQueueSnapshot(publicState(bad), 0, ['tender']))).toThrow(RuleError)
      expect(bad).toEqual(before)
      expect(productionSetupQueuePreview(publicState(bad), 0, ['tender']).error).toBeTruthy()
    }
  })

  it('allows a finite Tender battle prefix and cross-skill appended orders without replacing it', () => {
    let state = working()
    state.formation = [state.buds[2].id, state.buds[3].id]
    state.productionSetups![0]!.workers[0].orders = [{ kind: 'craft', recipeId: 'trail-stew', count: 2 }, fiber]
    state = run(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 2 } })
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [{ kind: 'craft', recipeId: 'trail-stew', count: 2 }, fiber] })
    expect(queued.zoneId).toBe(state.zoneId)
  })

  it('binds source, mapping and every configured prefix while allowing ordinary elapsed progress', () => {
    const state = working(), confirmation = request(state)
    const progressed = advance(state, 5_000).state
    expect(progressed.activities.tender.remainingCount).toBe(5)
    const queued = run(progressed, confirmation)
    expect(queued.activities.tender).toEqual({ ...progressed.activities.tender, queue: [fiber, kit, blade] })
    expect(queued.inventory).toEqual(progressed.inventory)
    const swapped = [state.buds[0].id, 'tender']
    rejects(state, { ...confirmation, workerIds: swapped } as GameCommand, /saved setup or configured work changed/)
    for (const change of [
      { type: 'renameProductionSetup', slot: 0, name: 'Changed source' },
      { type: 'queueActivity', workerId: state.buds[0].id, order: kit },
      { type: 'removeQueued', workerId: state.buds[0].id, index: 0, expected: queueActionSnapshot(state, state.buds[0].id, { type: 'removeQueued', index: 0 }) },
      { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } },
    ] as GameCommand[]) rejects(run(state, change), confirmation, /saved setup or configured work changed/)
    rejects(run(state, { type: 'clearProductionSetup', slot: 0, expected: productionSetupDeletionSnapshot(state, 0) }), confirmation, 'This production setup slot is empty.')
    rejects(advance(state, 24_000).state, confirmation, /saved setup or configured work changed/)
  })

  it('executes shared-input contention and recovery equally through manual, offline and partitioned progression', () => {
    let state = base(), worker = state.buds[0].id
    state.inventory = { scrap: 6 }
    state.productionSetups![0] = { name: 'Shared stock', workers: [
      { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }] },
      { workerId: worker, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }] },
    ] }
    for (const workerId of ['tender', worker]) state = run(state, { type: 'startActivity', workerId, order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    const queued = run(state, request(state))
    for (const workerId of ['tender', worker]) expect(queued.activities[workerId].queue).toEqual([{ kind: 'craft', recipeId: 'capture-kit', count: 1 }])
    const manual = run(run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }), { type: 'queueActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    expect(queued).toEqual(manual)
    const offline = advance(JSON.parse(JSON.stringify(queued)), 20_000).state
    const online = [1_000, 3_000, 5_000, 11_000, 20_000].reduce((next, at) => advance(next, at).state, queued)
    expect(offline).toEqual(online)
    expect(offline.inventory).toEqual({ 'capture-kit': 2 })
    expect(offline.stats.crafted).toBe(state.stats.crafted + 2)
    for (const workerId of ['tender', worker]) expect(offline.activities[workerId]).toMatchObject({ status: 'blocked', remainingCount: 1, queue: [], stopReason: 'Missing required inputs.' })
    offline.inventory.scrap = 6
    const recovered = advance(offline, 40_000).state
    expect(recovered).toEqual([21_000, 23_000, 25_000, 40_000].reduce((next, at) => advance(next, at).state, offline))
    expect(recovered.inventory).toEqual({ 'capture-kit': 4 })
    expect(recovered.stats.crafted).toBe(state.stats.crafted + 4)
    for (const workerId of ['tender', worker]) expect(recovered.activities[workerId]).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(recovered.productionSetups).toEqual(state.productionSetups)
  })

  it('keeps shared and MCP contracts strict and bounds the authoritative confirmation', () => {
    const state = working(), valid = request(state)
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.safeParse(valid).success).toBe(true)
    for (const invalid of [
      { ...valid, slot: 3 }, { ...valid, workerIds: [] }, { ...valid, workerIds: Array(5).fill('tender') },
      { ...valid, workerIds: undefined }, { ...valid, workerIds: ['tender', null] }, { ...valid, expected: undefined },
      { ...valid, expected: '' }, { ...valid, expected: 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1) }, { ...valid, accountId: 'foreign' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
    rejects(state, { ...valid, expected: 'not-json' } as GameCommand, 'Invalid saved setup queue confirmation.')
    rejects(state, { ...valid, expected: 'null' } as GameCommand, /saved setup or configured work changed/)
  })
})
