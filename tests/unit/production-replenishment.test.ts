import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/catalog.ts'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, publicState, RuleError, SAVE_VERSION } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { claimPendingRewards } from '../../src/game/progression.ts'
import { calculateReplenishment, productionWorkSnapshot, replenishmentPreview } from '../../src/game/production-replenishment.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type Replenish = Extract<GameCommand, { type: 'replenishProduction' }>
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function request(state: PlayerView, desiredStock: number, expectedCycles: number, workerId = 'tender', recipeId = 'capture-kit'): Replenish {
  return { type: 'replenishProduction', recipeId, workerId, desiredStock, expectedCycles, expectedWork: productionWorkSnapshot(state, workerId) }
}
function base() {
  const state = progressedFixture('Replenishment', 0)
  state.formation = []
  state.inventory = { scrap: 100, 'capture-kit': 2 }
  state.upgrades.tool = 0
  return state
}
function rejectAtomically(state: GameState, command: Replenish, message: RegExp) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}
function freeze(value: unknown) {
  if (!value || typeof value !== 'object') return
  Object.values(value).forEach(freeze)
  Object.freeze(value)
}

describe('fixed replenishment arithmetic', () => {
  it.each([
    { desired: 0, cycles: 0, output: 0 },
    { desired: 6, cycles: 0, output: 0 },
    { desired: 7, cycles: 1, output: 3 },
    { desired: 9, cycles: 1, output: 3 },
    { desired: 10, cycles: 2, output: 6 },
    { desired: 13, cycles: 3, output: 9 },
  ])('rounds a synthetic three-output recipe independently for desired $desired', ({ desired, cycles, output }) => {
    const state = base()
    state.inventory['capture-kit'] = 4
    state.pendingRewards = { tender: { items: { 'capture-kit': 1, fiber: 99 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    const catalog = { ...CATALOG, recipes: { ...CATALOG.recipes, 'capture-kit': { ...CATALOG.recipes['capture-kit'], output: { itemId: 'capture-kit', quantity: 3 } } } }
    expect(calculateReplenishment(state, 'capture-kit', desired, catalog)).toEqual({
      recipeId: 'capture-kit', itemId: 'capture-kit', desiredStock: desired, inventoryStock: 4, pendingStock: 2, countedStock: 6, cycles, expectedOutput: output,
    })
  })

  it('counts awarded output across all lanes while excluding gear, escrow reservations and future orders', () => {
    let state = run(base(), { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 500 } })
    state.pendingRewards = {
      tender: { items: { 'capture-kit': 1 }, gear: [{ id: 'pending-gear', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 }] },
      Crafting: { items: { 'capture-kit': 3 }, gear: [] },
      battle: { items: { 'capture-kit': 2, scrap: 50 }, gear: [] },
      Synthesis: { items: { fiber: 8 }, gear: [] },
    }
    state.storageReservations = { escrow: { kind: 'item', itemId: 'capture-kit' } }
    const before = structuredClone(state)
    freeze(state)
    expect(calculateReplenishment(state, 'capture-kit', 11)).toMatchObject({ inventoryStock: 2, pendingStock: 6, countedStock: 8, cycles: 3, expectedOutput: 3 })
    expect(state).toEqual(before)
  })

  it('counts pending transfers once, including multiple lanes for the same new stack', () => {
    const state = base()
    state.inventory = {}
    state.equipment = Array.from({ length: inventoryCapacity(state) }, (_, index) => ({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    state.pendingRewards = { tender: { items: { 'capture-kit': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 3 }, gear: [] } }
    expect(calculateReplenishment(state, 'capture-kit', 8)).toMatchObject({ inventoryStock: 0, pendingStock: 5, countedStock: 5, cycles: 3 })
    claimPendingRewards(state)
    expect(state.inventory).toEqual({})
    state.loadout.weapon = 'full-0'
    claimPendingRewards(state)
    expect(state.inventory).toEqual({ 'capture-kit': 5 })
    expect(state.pendingRewards).toEqual({})
    expect(calculateReplenishment(state, 'capture-kit', 8)).toMatchObject({ inventoryStock: 5, pendingStock: 0, countedStock: 5, cycles: 3 })
  })

  it('rejects unknown, non-fungible, unsafe and out-of-range requests', () => {
    const state = base()
    for (const recipeId of ['missing', 'toString', 'scrap-blade']) expect(() => calculateReplenishment(state, recipeId, 10)).toThrow(/fungible/)
    for (const count of [-1, 0.5, 10_001, Infinity, NaN]) expect(() => calculateReplenishment(state, 'capture-kit', count)).toThrow(/desired stock/)
    expect(calculateReplenishment(createPlayer('Empty', 0, 'replenishment-empty'), 'capture-kit', 10_000).cycles).toBe(10_000)
    for (const quantity of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const catalog = { ...CATALOG, recipes: { ...CATALOG.recipes, 'capture-kit': { ...CATALOG.recipes['capture-kit'], output: { itemId: 'capture-kit', quantity } } } }
      expect(() => calculateReplenishment(state, 'capture-kit', 3, catalog)).toThrow(/output quantity/)
    }
    const overflow = { ...CATALOG, recipes: { ...CATALOG.recipes, 'capture-kit': { ...CATALOG.recipes['capture-kit'], output: { itemId: 'capture-kit', quantity: Number.MAX_SAFE_INTEGER } } } }
    expect(() => calculateReplenishment(state, 'capture-kit', 3, overflow)).toThrow(/safe quantity/)
    state.inventory['capture-kit'] = Number.MAX_SAFE_INTEGER
    state.pendingRewards = { Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    expect(() => calculateReplenishment(state, 'capture-kit', 3)).toThrow(/safe quantity/)
    state.pendingRewards.Crafting.items['capture-kit'] = -1
    expect(() => calculateReplenishment(state, 'capture-kit', 3)).toThrow(/pending quantity/)
  })
})

describe('fixed replenishment commands', () => {
  it('previews on frozen state, uses ordinary finite manual configuration and saves only those cycles', () => {
    const original = base()
    const frozen = publicState(original)
    freeze(frozen)
    const preview = replenishmentPreview(frozen, 'capture-kit', 'tender', 7)
    expect(preview.batch).toMatchObject({ countedStock: 2, cycles: 5, expectedOutput: 5 })
    expect(preview.activity).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 5 }, queue: [], remainingCount: 5 })
    let actual = run(original, request(original, 7, 5))
    const manual = run(original, { type: 'startActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit', count: 5 } })
    expect(actual).toEqual(manual)
    expect(actual.inventory).toEqual(original.inventory)
    expect(actual.stats.crafted).toBe(original.stats.crafted)
    actual = run(actual, { type: 'saveProductionPlan', slot: 0, name: 'Fixed work' })
    actual = run(actual, { type: 'saveProductionSetup', slot: 0, name: 'Fixed team', workerIds: ['tender'] })
    expect(actual.productionPlans).toEqual([{ name: 'Fixed work', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 5 }] }])
    expect(actual.productionSetups).toEqual([{ name: 'Fixed team', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 5 }] }] }])
    expect(actual.version).toBe(SAVE_VERSION)
  })

  it('keeps paused partial work and queues on an already-satisfied request, including a stale positive preview', () => {
    let state = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
    state = run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    const before = structuredClone(state)
    for (const desired of [0, 1, 2]) {
      const result = applyCommand(state, { ...request(state, desired, 8), expectedWork: 'null' }, state.lastAt)
      expect(result.message).toContain('Current work was kept')
      expect(result.state).toEqual(before)
      expect(result.state.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, remainingCount: 6, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] })
    }
  })

  it('validates owned worker even for a no-op without requiring an unused recipe to be currently eligible', () => {
    const state = base()
    state.xp.Crafting = 0
    state.inventory['prism-kit'] = 3
    const committed = state.buds[0].id
    state.formation = [committed]
    expect(run(state, request(state, 3, 0, committed, 'prism-kit'))).toEqual(state)
    rejectAtomically(state, request(state, 3, 0, 'foreign-worker', 'prism-kit'), /unavailable/)
    rejectAtomically(state, request(state, 4, 1, committed, 'prism-kit'), /formation|level/i)
    rejectAtomically(state, request(state, 4, 1, 'tender', 'prism-kit'), /level/i)
  })

  it('reconciles earned target output before stale comparison, then requires fresh confirmation for a changed positive batch', () => {
    let state = base()
    state.inventory['capture-kit'] = 0
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 4 } })
    const preview = request(state, 3, 3)
    expect(() => applyCommand(state, preview, 5_000)).toThrow(/changed/)
    const reconciled = advance(state, 5_000).state
    expect(reconciled.inventory['capture-kit']).toBe(1)
    expect(reconciled.activities.tender.remainingCount).toBe(3)
    const updated = run(reconciled, request(reconciled, 3, 2))
    expect(updated.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 2 }, nextAt: 10_000 })
    const satisfied = applyCommand(state, request(state, 1, 1), 5_000)
    expect(satisfied.message).toContain('Current work was kept')
    expect(satisfied.state).toEqual(reconciled)
  })

  it('rejects changed selected work atomically while ordinary partial progress and JSON key order do not invalidate confirmation', () => {
    let state = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
    const confirmation = request(state, 4, 2)
    state = run(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    rejectAtomically(state, confirmation, /changed/)
    const stable = request(state, 4, 2)
    stable.expectedWork = JSON.stringify({ queue: [{ recipeId: 'capture-kit', count: 1, kind: 'craft' }], order: { count: 6, nodeId: 'earth-scrap', kind: 'gather' } })
    const advanced = advance(state, 2_000).state
    expect(productionWorkSnapshot(advanced, 'tender')).toBe(productionWorkSnapshot(state, 'tender'))
    const applied = run(advanced, stable)
    expect(applied.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 2 }, queue: [], remainingMs: 5_000, nextAt: 7_000 })
    expect(applied.inventory).toEqual(advanced.inventory)
  })

  it('preflights the selected worker without displacing another assigned Bud or altering unrelated work and pending output', () => {
    let state = base()
    const crafter = state.buds[0].id, alternate = state.buds[4].id
    state = run(state, { type: 'startActivity', workerId: crafter, order: { kind: 'craft', recipeId: 'capture-kit', count: null } })
    rejectAtomically(state, request(state, 5, 3, alternate), /Another Bud/)
    expect(replenishmentPreview(state, 'capture-kit', alternate, 5).error).toMatch(/Another Bud/)
    const before = structuredClone(state)
    state = run(state, request(state, 5, 3))
    expect(state.activities[crafter]).toEqual(before.activities[crafter])
    expect(state.buds).toEqual(before.buds)
    expect(state.pendingRewards).toEqual(before.pendingRewards)
    expect(state.inventory).toEqual(before.inventory)
    expect(state.activities.tender.order).toEqual({ kind: 'craft', recipeId: 'capture-kit', count: 3 })
    rejectAtomically(state, request(state, 5, 3, state.buds[1].id), /aptitude|cannot/i)
  })

  it('keeps finite cycles fixed after stock changes, consumes inputs only at completion and never restarts', () => {
    let state = base()
    state.inventory.scrap = 30
    state = run(state, request(state, 5, 3))
    expect(state.inventory).toEqual({ scrap: 30, 'capture-kit': 2 })
    state.inventory['capture-kit'] = 100 // An acquisition never shortens a fixed batch.
    state = advance(state, 4_999).state
    expect(state.activities.tender.remainingCount).toBe(3)
    expect(state.inventory.scrap).toBe(30)
    state.inventory['capture-kit'] = 0 // Spending never extends it.
    state = advance(state, 5_000).state
    expect(state.inventory).toEqual({ scrap: 27, 'capture-kit': 1 })
    expect(state.activities.tender.remainingCount).toBe(2)
    state = advance(state, 15_000).state
    expect(state.inventory).toEqual({ scrap: 21, 'capture-kit': 3 })
    expect(state.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null, queue: [] })
    delete state.inventory['capture-kit']
    state = advance(state, 100_000).state
    expect(state.inventory).toEqual({ scrap: 21 })
    expect(state.activities.tender.status).toBe('complete')
  })

  it('preserves ordinary missing-material and pending-output blocking and matches online/offline execution', () => {
    const original = base()
    original.inventory = { scrap: 1 }
    const blocked = run(original, request(original, 2, 2))
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2, nextAt: null })
    expect(blocked.inventory).toEqual({ scrap: 1 })
    const supplied = structuredClone(blocked)
    supplied.inventory.scrap = 6
    const running = run(supplied, { type: 'protectBud', budId: supplied.buds[0].id, protected: true })
    const online = [2_000, 5_000, 7_000, 10_000].reduce((current, at) => advance(current, at).state, running)
    expect(online).toEqual(advance(running, 10_000).state)
    expect(online.inventory).toEqual({ 'capture-kit': 2 })
    const full = base()
    full.inventory = { scrap: 9 }
    full.equipment = Array.from({ length: inventoryCapacity(full) - 1 }, (_, index) => ({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    full.pendingRewards = { tender: { items: { 'capture-kit': 2 }, gear: [] } }
    const applied = run(full, request(full, 4, 2))
    expect(applied.activities.tender.status).toBe('blocked')
    expect(applied.pendingRewards).toEqual(full.pendingRewards)
    expect(applied.inventory).toEqual(full.inventory)
  })

  it('keeps HTTP/shared validation and MCP strict schemas aligned for required bounded confirmation fields', () => {
    const valid = request(base(), 5, 3)
    expect(commandSchema.parse(valid)).toEqual(valid)
    expect(() => assertGameCommand(valid)).not.toThrow()
    const { workerId: _worker, ...noWorker } = valid
    const { expectedWork: _snapshot, ...noSnapshot } = valid
    for (const invalid of [noWorker, noSnapshot, { ...valid, accountId: 'other' }, { ...valid, recipeId: 'unknown' },
      ...[-1, 0.5, 10_001, Number.MAX_SAFE_INTEGER + 1].flatMap(value => [{ ...valid, desiredStock: value }, { ...valid, expectedCycles: value }]),
      { ...valid, expectedWork: 'x'.repeat(8193) }, { ...valid, expectedWork: '' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow(RuleError)
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
    rejectAtomically(base(), { ...valid, expectedWork: 'invalid json' }, /snapshot/)
    rejectAtomically(base(), { ...valid, recipeId: 'scrap-blade' }, /fungible/)
    expect(() => assertGameCommand({ ...valid, desiredStock: 0, expectedCycles: 0 })).not.toThrow()
  })
})
