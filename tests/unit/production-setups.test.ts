import { describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, publicState, RuleError, SAVE_VERSION } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { productionSetupApplySnapshot, productionSetupDeletionSnapshot, applyProductionSetup, inspectProductionSetup, productionSetupPreview, productionSetupSaveReason } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, ProductionOrder, ProductionSetup } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 6 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 2 }
const blade: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
// Existing immediate-application cases now review current intent; stale/missing payloads have their own independent suite.
const reviewed = (state: GameState, command: GameCommand): GameCommand => command.type === 'applyProductionSetup'
  ? { ...command, expected: productionSetupApplySnapshot(state, command.slot, command.workerIds) }
  : command.type === 'clearProductionSetup' && Number.isInteger(command.slot) && command.slot >= 0 && command.slot < 3
    ? { ...command, expected: productionSetupDeletionSnapshot(state, command.slot) } : command
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, reviewed(state, command), at).state
function base() { const state = progressedFixture('Setups', 0); state.formation = []; state.inventory = {}; return state }
function withSetup(state = base(), orders: ProductionOrder[][] = [[scrap], [kit, blade]]): GameState {
  state.productionSetups = [{ name: 'Supplies', workers: orders.map((orders, index) => ({ workerId: index ? state.buds[0].id : 'tender', orders: structuredClone(orders) })) }]
  return state
}
const ids = (state: GameState) => state.productionSetups![0]!.workers.map(entry => entry.workerId)

/** Exercise the mutating dispatcher as well as its cloned wrapper to detect partial application. */
function rejects(state: GameState, command: GameCommand, message: string) {
  command = reviewed(state, command)
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(new RuleError(message))
  expect(state).toEqual(before)
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(new RuleError(message))
  expect(state).toEqual(before)
}

describe('production setup intent and lifecycle', () => {
  it('captures original quantities and selected workers without changing active work or individual plans', () => {
    let state = base()
    state.inventory = { scrap: 20, fiber: 5 }
    state = run(state, { type: 'startActivity', order: kit })
    state = run(state, { type: 'queueActivity', order: blade })
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: scrap })
    state = run(state, { type: 'saveProductionPlan', slot: 1, name: 'Individual' })
    state = advance(state, 6_000).state
    expect(state.activities.tender.remainingCount).toBe(1)
    const before = structuredClone(state)
    state = run(state, { type: 'saveProductionSetup', slot: 2, name: '  Combined  ', workerIds: ['tender', state.buds[1].id] })
    expect(state.productionSetups).toEqual([null, null, { name: 'Combined', workers: [
      { workerId: 'tender', orders: [kit, blade] }, { workerId: state.buds[1].id, orders: [scrap] },
    ] }])
    const { productionSetups: _setups, ...rest } = state
    expect(rest).toEqual(before)
    expect(publicState(state).productionSetups).toEqual(state.productionSetups)
    const clonedOrder = state.productionSetups![2]!.workers[0].orders[0]
    clonedOrder.count = 4
    expect(state.activities.tender.order.count).toBe(2)
  })

  it('renames, overwrites and deletes bounded slots without affecting live assignments', () => {
    let state = run(base(), { type: 'startActivity', order: scrap })
    state = run(state, { type: 'saveProductionSetup', slot: 0, name: 'First', workerIds: ['tender'] })
    state = run(state, { type: 'renameProductionSetup', slot: 0, name: 'Renamed' })
    expect(state.productionSetups![0]!.name).toBe('Renamed')
    state = run(state, { type: 'saveProductionSetup', slot: 0, name: 'Replacement', workerIds: ['tender'] })
    const activities = structuredClone(state.activities)
    state = run(state, { type: 'clearProductionSetup', slot: 0 })
    expect(state.productionSetups).toBeUndefined()
    expect(state.activities).toEqual(activities)
    rejects(state, { type: 'applyProductionSetup', slot: 2, workerIds: ['tender'] }, 'This production setup slot is empty.')
    rejects(state, { type: 'saveProductionSetup', slot: 0, name: '  ', workerIds: ['tender'] }, 'Production setup names are 1 to 24 printable characters.')
    rejects(state, { type: 'saveProductionSetup', slot: 0, name: 'Bell\u0007', workerIds: ['tender'] }, 'Production setup names are 1 to 24 printable characters.')
  })

  it('requires owned configured production and never copies battles, time or rewards', () => {
    const state = base()
    expect(productionSetupSaveReason(state, [])).toBe('Choose 1 to 4 workers for this setup.')
    expect(productionSetupSaveReason(state, ['tender'])).toContain('Assign gathering or crafting')
    rejects(state, { type: 'saveProductionSetup', slot: 0, name: 'Foreign', workerIds: ['foreign'] }, 'This Bud is unavailable.')
    const patrol = run(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
    rejects(patrol, { type: 'saveProductionSetup', slot: 0, name: 'Patrol', workerIds: ['tender'] }, 'Worker 1: Production plans contain gathering or crafting only.')
  })

  it('keeps authoritative and MCP command shape validation aligned', () => {
    for (const command of [
      { type: 'saveProductionSetup', slot: 0, name: 'Set', workerIds: ['tender'] },
      { type: 'renameProductionSetup', slot: 2, name: 'Set' },
      { type: 'clearProductionSetup', slot: 2 },
      { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', 'owned-id'] },
    ]) {
      expect(() => assertGameCommand(command)).not.toThrow()
      expect(commandSchema.safeParse(command).success).toBe(true)
    }
    for (const command of [
      { type: 'applyProductionSetup', slot: 3, workerIds: ['tender'] },
      { type: 'applyProductionSetup', slot: 0 },
      { type: 'applyProductionSetup', slot: 0, workerIds: [] },
      { type: 'applyProductionSetup', slot: 0, workerIds: Array(5).fill('tender') },
      { type: 'applyProductionSetup', slot: 0, workerIds: [null] },
      { type: 'applyProductionSetup', slot: 0, workerIds: ['tender'], accountId: 'other' },
      { type: 'saveProductionSetup', slot: 0, name: '', workerIds: ['tender'] },
      { type: 'saveProductionSetup', slot: 0, name: 'Set', workerIds: ['tender'], orders: [scrap] },
    ]) {
      expect(() => assertGameCommand(command)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(command).success).toBe(false)
    }
  })
})

describe('atomic multi-worker application', () => {
  it('supports the current full Tender-plus-three-worker configuration and respects occupied capacity', () => {
    const state = base()
    const [miner, woodcutter, farmer] = [state.buds[0].id, state.buds[1].id, state.buds[5].id]
    state.productionSetups = [{ name: 'Full team', workers: [
      { workerId: 'tender', orders: [kit] }, { workerId: miner, orders: [scrap] },
      { workerId: woodcutter, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 2 }] },
      { workerId: farmer, orders: [{ kind: 'gather', nodeId: 'earth-greens', count: 2 }] },
    ] }]
    const full = run(state, { type: 'applyProductionSetup', slot: 0, workerIds: ids(state) })
    expect(Object.keys(full.activities).sort()).toEqual(['tender', miner, woodcutter, farmer].sort())
    full.productionSetups![1] = { name: 'Extra', workers: [{ workerId: state.buds[4].id, orders: [kit] }] }
    rejects(full, { type: 'applyProductionSetup', slot: 1, workerIds: [state.buds[4].id] }, 'Worker 1: All Bud work slots are assigned.')
    // Replacing a selected occupied slot is legal without displacing any other worker.
    expect(run(full, { type: 'applyProductionSetup', slot: 1, workerIds: [miner] }).activities[miner].order).toEqual(kit)
  })

  it('equals manual selected-worker configuration while leaving another worker and pending output alone', () => {
    let state = withSetup()
    const other = state.buds[2].id
    state = run(state, { type: 'startActivity', workerId: other, order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } })
    state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-greens', count: 10 } })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    const original = structuredClone(state)
    let manual = run(state, { type: 'stopActivity' })
    manual = run(manual, { type: 'startActivity', order: scrap })
    manual = run(manual, { type: 'startActivity', workerId: state.buds[0].id, order: kit })
    manual = run(manual, { type: 'queueActivity', workerId: state.buds[0].id, order: blade })
    const applied = run(state, { type: 'applyProductionSetup', slot: 0, workerIds: ids(state) })
    expect(applied).toEqual(manual)
    expect(applied.activities[other]).toEqual(original.activities[other])
    expect(applied.activities.tender).toMatchObject({ order: scrap, remainingCount: 6, remainingMs: 4_000, nextAt: 5_000 })
    expect(applied.activities[state.buds[0].id]).toMatchObject({ status: 'blocked', queue: [blade] })
    expect(applied.inventory).toEqual(original.inventory)
    expect(applied.pendingRewards).toEqual(original.pendingRewards)
    expect(productionSetupPreview(publicState(original), 0, ids(original)).activities).toEqual({
      tender: applied.activities.tender, [state.buds[0].id]: applied.activities[state.buds[0].id],
    })
    expect(state).toEqual(original)
  })

  it('allows explicit skill swaps between selected workers without depending on entry order', () => {
    let state = base()
    const mining = state.buds[0].id, crafting = state.buds[4].id
    state = run(state, { type: 'startActivity', workerId: mining, order: scrap })
    state = run(state, { type: 'startActivity', workerId: crafting, order: kit })
    state = run(state, { type: 'saveProductionSetup', slot: 0, name: 'Swap', workerIds: [mining, crafting] })
    let manual = run(run(state, { type: 'stopActivity', workerId: mining }), { type: 'stopActivity', workerId: crafting })
    manual = run(run(manual, { type: 'startActivity', workerId: crafting, order: scrap }), { type: 'startActivity', workerId: mining, order: kit })
    expect(run(state, { type: 'applyProductionSetup', slot: 0, workerIds: [crafting, mining] })).toEqual(manual)
    const reversed = structuredClone(state)
    reversed.productionSetups![0]!.workers.reverse()
    const otherOrder = run(reversed, { type: 'applyProductionSetup', slot: 0, workerIds: [mining, crafting] })
    expect(otherOrder.activities).toEqual(manual.activities)
  })

  it('rejects a later locked order before replacing any valid earlier worker or queue', () => {
    let state = withSetup(base(), [[scrap], [kit, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }]])
    state.discoveries = []
    state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 10 } })
    state = run(state, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-greens', count: 3 } })
    const message = 'Worker 2: Discover this recipe before crafting it.'
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ids(state) }, message)
    expect(productionSetupPreview(publicState(state), 0, ids(state))).toEqual({ error: message })
    state.xp.Crafting = 0
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ids(state) }, 'Worker 2: Requires Crafting level 25.')
  })

  it('rejects duplicate workers, incomplete mappings and unavailable workers', () => {
    const state = withSetup()
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', 'tender'] }, 'Each setup entry needs a different worker.')
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender'] }, 'Choose one worker for every saved setup entry.')
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', 'foreign'] }, 'This Bud is unavailable.')
    const missing = ids(state)[1]
    state.buds = state.buds.filter(bud => bud.id !== missing)
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', missing] }, 'This Bud is unavailable.')
    expect(run(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', state.buds[3].id] }).activities[state.buds[3].id].order).toEqual(kit)
  })

  it('rejects duplicate Bud skills and any displacement outside the explicit mapping', () => {
    const duplicate = withSetup(base(), [[scrap], [scrap]])
    rejects(duplicate, { type: 'applyProductionSetup', slot: 0, workerIds: [duplicate.buds[0].id, duplicate.buds[1].id] }, 'Choose only one Bud per production skill in a setup.')
    const state = run(withSetup(), { type: 'startActivity', workerId: duplicate.buds[4].id, order: kit })
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ids(state) }, 'Worker 2: Another Bud outside this setup is assigned to this skill. Stop that assignment or include its worker explicitly.')
  })

  it('retains existing formation, breeding, capacity, aptitude and queue restrictions', () => {
    const state = withSetup()
    const mapped = ids(state)
    const formation = structuredClone(state); formation.formation = [mapped[1]]
    rejects(formation, { type: 'applyProductionSetup', slot: 0, workerIds: mapped }, 'Worker 2: Remove this Bud from the battle formation first.')
    const breeding = structuredClone(state)
    breeding.breeding = { primaryId: mapped[1], secondaryId: state.buds[1].id, speciesId: 'pebbleback', readyAt: 80_000, enhanced: false }
    rejects(breeding, { type: 'applyProductionSetup', slot: 0, workerIds: mapped }, 'Worker 2: This Bud is breeding.')
    const full = structuredClone(state); full.stats.catches = 0; full.upgrades.worker = 0
    rejects(full, { type: 'applyProductionSetup', slot: 0, workerIds: mapped }, 'Worker 2: All Bud work slots are assigned.')
    rejects(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', state.buds[1].id] }, 'Worker 2: This Bud lacks the required work aptitude.')
    const mixed = withSetup(base(), [[scrap], [kit, scrap]])
    rejects(mixed, { type: 'applyProductionSetup', slot: 0, workerIds: ids(mixed) }, 'Worker 2: A Bud’s queue stays within its assigned skill.')
    const continuous = withSetup(base(), [[scrap], [{ ...kit, count: null }, blade]])
    rejects(continuous, { type: 'applyProductionSetup', slot: 0, workerIds: ids(continuous) }, 'Worker 2: Choose a finite order before adding to its queue.')
  })

  it('keeps full storage and pending lane rewards intact and allows ordinary recovery', () => {
    const state = withSetup(base(), [[scrap], [kit]])
    state.upgrades.storage = 0
    state.upgrades.tool = 0
    for (let index = 0; index < inventoryCapacity(state); index++) state.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    state.pendingRewards = { tender: { items: { fiber: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    const original = structuredClone(state)
    applyProductionSetup(state, 0, ids(state), 0, productionSetupApplySnapshot(state, 0, ids(state)))
    expect(state.pendingRewards).toEqual(original.pendingRewards)
    expect(state.equipment).toEqual(original.equipment)
    expect(Object.values(state.activities).map(activity => activity.stopReason)).toEqual([
      'Inventory full. Completed output is waiting.', 'Inventory full. Completed output is waiting.',
    ])
    state.equipment.splice(0, 4)
    const resumed = advance(state, 100_000).state
    expect(resumed.pendingRewards).toEqual({})
    expect(resumed.inventory.fiber).toBe(2)
    expect(resumed.inventory['capture-kit']).toBe(3)
    expect(resumed.stats.crafted).toBe(original.stats.crafted + 2)
  })

  it('gathers inputs and recovers blocked crafting identically online and offline', () => {
    const state = withSetup(base(), [[scrap], [kit]])
    state.upgrades.tool = 0
    const started = run(state, { type: 'applyProductionSetup', slot: 0, workerIds: ids(state) })
    expect(started.activities[state.buds[0].id].status).toBe('blocked')
    const offline = advance(started, 100_000).state
    const online = [2_000, 5_000, 12_000, 21_000, 50_000, 100_000].reduce((next, at) => advance(next, at).state, started)
    expect(offline).toEqual(online)
    expect(offline.inventory['capture-kit']).toBe(2)
    expect(offline.inventory.scrap ?? 0).toBe(0)
    expect(offline.stats.gathered).toBe(state.stats.gathered + 6)
    expect(offline.stats.crafted).toBe(state.stats.crafted + 2)
    expect(Object.values(offline.activities).every(activity => activity.status === 'complete')).toBe(true)
  })

  it('rejects malformed and retired intent without losing work and still allows deletion', () => {
    const original = run(withSetup(), { type: 'startActivity', order: scrap })
    const invalid: unknown[] = [
      { name: 'Bad', workers: [] },
      { name: 'Bad', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'retired' }] }] },
      { name: 'Bad', workers: [{ workerId: 'tender', orders: [{ kind: 'battle', zoneId: 'earth' }] }] },
      { name: 'Bad', workers: [{ workerId: 'tender', orders: [scrap], extra: true }] },
      { name: 'Bad', workers: [{ workerId: 'tender', orders: [scrap] }, { workerId: 'tender', orders: [kit] }] },
      { name: 'Bad', workers: [{ workerId: 'tender', orders: Array(7).fill(kit) }] },
    ]
    for (const setup of invalid) {
      const state = structuredClone(original)
      state.productionSetups![0] = setup as ProductionSetup
      const before = structuredClone(state)
      expect(() => applyProductionSetup(state, 0, ['tender'], 0, productionSetupApplySnapshot(state, 0, ['tender']))).toThrow(RuleError)
      expect(state).toEqual(before)
      expect(inspectProductionSetup(publicState(state), 0).error).toBeTruthy()
      const deleted = run(state, { type: 'clearProductionSetup', slot: 0 })
      expect(deleted.productionSetups).toBeUndefined()
      expect(deleted.activities).toEqual(before.activities)
    }
  })

  it('preserves old absent-field saves and persists new setup intent without a version change', () => {
    for (const version of [1, 2, 3, 4]) {
      const legacy = createPlayer('Legacy', 0, `setup-legacy-${version}`); legacy.version = version
      let state = advance(JSON.parse(JSON.stringify(legacy)), 0).state
      expect(state.version).toBe(SAVE_VERSION)
      expect(state.productionSetups).toBeUndefined()
      state = run(state, { type: 'startActivity', order: scrap })
      state = run(state, { type: 'saveProductionSetup', slot: 0, name: 'Mine', workerIds: ['tender'] })
      const reloaded = advance(JSON.parse(JSON.stringify(state)), 4_000).state
      expect(reloaded.productionSetups).toEqual([{ name: 'Mine', workers: [{ workerId: 'tender', orders: [scrap] }] }])
      expect(reloaded.inventory.scrap).toBe(1)
    }
  })
})
