import { describe, expect, it } from 'vitest'
import { advance, applyCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, publicState, RuleError, SAVE_VERSION } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { productionPlanApplySnapshot, productionPlanDeletionSnapshot, applyProductionPlan, productionPlanPreview, productionPlanSaveReason } from '../../src/game/production-plans.ts'
import type { GameCommand, GameState, ProductionOrder } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 2 }
const blade: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 2 }
// Existing immediate-application cases now review current intent; stale/missing payloads have their own independent suite.
const reviewed = (state: GameState, command: GameCommand): GameCommand => command.type === 'applyProductionPlan'
  ? { ...command, expected: productionPlanApplySnapshot(state, command.slot, command.workerId ?? 'tender') }
  : command.type === 'clearProductionPlan' && Number.isInteger(command.slot) && command.slot >= 0 && command.slot < 3
    ? { ...command, expected: productionPlanDeletionSnapshot(state, command.slot) } : command
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, reviewed(state, command), at).state
const base = () => progressedFixture('Planner', 0)
const withPlan = (state = base(), orders: ProductionOrder[] = [kit, blade]) => {
  state.productionPlans = [{ name: 'Supply batch', orders: structuredClone(orders) }]
  return state
}

/** Exercise the mutating dispatcher itself as well as the functional wrapper: a failed plan must not partially replace work. */
function rejects(state: GameState, command: GameCommand, message: string) {
  command = reviewed(state, command)
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(new RuleError(message))
  expect(state).toEqual(before)
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(new RuleError(message))
  expect(state).toEqual(before)
}

describe('production plan intent and lifecycle', () => {
  it('saves original configured quantities after partial progress, with no scheduler or worker state', () => {
    let state = run(base(), { type: 'startActivity', order: kit })
    state = run(state, { type: 'queueActivity', order: blade })
    state = advance(state, 6_000).state
    expect(state.activities.tender).toMatchObject({ remainingCount: 1, remainingMs: 4_000 })
    const before = structuredClone(state)
    state = run(state, { type: 'saveProductionPlan', slot: 1, name: '  Supply batch ' })
    expect(state.productionPlans).toEqual([null, { name: 'Supply batch', orders: [kit, blade] }])
    expect(publicState(state).productionPlans).toEqual(state.productionPlans)
    const { productionPlans: _plans, ...rest } = state
    expect(rest).toEqual(before)
  })

  it('renames, overwrites and deletes plans without changing live production', () => {
    let state = run(base(), { type: 'startActivity', order: scrap })
    state = run(state, { type: 'saveProductionPlan', slot: 2, name: 'Mining' })
    state = run(state, { type: 'renameProductionPlan', slot: 2, name: 'Ore run' })
    expect(state.productionPlans).toEqual([null, null, { name: 'Ore run', orders: [scrap] }])
    state = run(state, { type: 'saveProductionPlan', slot: 2, name: 'Resaved' })
    const activity = structuredClone(state.activities)
    state = run(state, { type: 'clearProductionPlan', slot: 2 })
    expect(state.productionPlans).toBeUndefined()
    expect(state.activities).toEqual(activity)
  })

  it('requires owned production work to save and preserves battle orders', () => {
    const fresh = createPlayer('Fresh', 0, 'plans')
    expect(productionPlanSaveReason(fresh, 'tender')).toBe('Assign gathering or crafting to this worker before saving a plan.')
    rejects(fresh, { type: 'saveProductionPlan', slot: 0, name: 'No work' }, 'Assign gathering or crafting to this worker before saving a plan.')
    rejects(base(), { type: 'saveProductionPlan', slot: 0, name: 'Other', workerId: 'another-account-bud' }, 'This Bud is unavailable.')
    const battle = run(base(), { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 2 } })
    rejects(battle, { type: 'saveProductionPlan', slot: 0, name: 'Patrol' }, 'Production plans contain gathering or crafting only.')
  })

  it('validates command names, slots and fields consistently with the descriptive MCP schema', () => {
    const valid: GameCommand[] = [
      { type: 'saveProductionPlan', slot: 2, name: 'Work', workerId: 'tender' },
      { type: 'renameProductionPlan', slot: 0, name: 'Mine' },
      { type: 'applyProductionPlan', slot: 1 }, { type: 'clearProductionPlan', slot: 0 },
    ]
    for (const command of valid) expect(commandSchema.safeParse(command).success).toBe(true)
    for (const command of [
      { type: 'saveProductionPlan', slot: 3, name: 'Work' }, { type: 'renameProductionPlan', slot: 0, name: '' },
      { type: 'applyProductionPlan', slot: -1 }, { type: 'clearProductionPlan', slot: 0, orders: [] },
      { type: 'saveProductionPlan', slot: 0, name: 'x'.repeat(25) },
    ]) {
      expect(commandSchema.safeParse(command).success).toBe(false)
      expect(() => applyCommand(base(), command as GameCommand, 0)).toThrow('Invalid game command.')
    }
    const state = withPlan()
    rejects(state, { type: 'renameProductionPlan', slot: 0, name: '  ' }, 'Production plan names are 1 to 24 printable characters.')
    rejects(state, { type: 'renameProductionPlan', slot: 0, name: 'Bell\u0007' }, 'Production plan names are 1 to 24 printable characters.')
    rejects(state, { type: 'applyProductionPlan', slot: 2 }, 'This production plan slot is empty.')
  })
})

describe('production plan application reuses manual scheduling', () => {
  it('matches manual configuration exactly and resets only the selected worker’s incomplete cycle', () => {
    let original = run(withPlan(), { type: 'startActivity', order: scrap })
    original = advance(original, 1_000).state
    const manual = run(run(original, { type: 'startActivity', order: kit }), { type: 'queueActivity', order: blade })
    const applied = run(original, { type: 'applyProductionPlan', slot: 0 })
    expect(applied).toEqual(manual)
    expect(applied.activities.tender).toMatchObject({ order: kit, queue: [blade], remainingCount: 2, remainingMs: 5_000, nextAt: 6_000 })
    expect(applied.inventory).toEqual(original.inventory)
    expect(applied.pendingRewards).toEqual(original.pendingRewards)
    expect(applied.buds).toEqual(original.buds)
  })

  it('revalidates all later orders before changing anything, including mastery and blueprint access', () => {
    let state = withPlan(base(), [kit, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }])
    state = run(state, { type: 'startActivity', order: scrap })
    state.discoveries = []
    rejects(state, { type: 'applyProductionPlan', slot: 0 }, 'Discover this recipe before crafting it.')
    expect(productionPlanPreview(publicState(state), 0, 'tender').error).toBe('Discover this recipe before crafting it.')
    state.xp.Crafting = 0
    rejects(state, { type: 'applyProductionPlan', slot: 0 }, 'Requires Crafting level 25.')
  })

  it('reuses continuous orders and the existing five-order queue bound without adding a scheduler', () => {
    for (const order of [{ kind: 'gather', nodeId: 'earth-scrap' }, { kind: 'craft', recipeId: 'capture-kit', count: null }] as ProductionOrder[]) {
      const start = run(base(), { type: 'startActivity', order })
      const saved = run(start, { type: 'saveProductionPlan', slot: 0, name: 'Continuous' })
      const applied = run(saved, { type: 'applyProductionPlan', slot: 0 })
      expect(applied.activities.tender).toEqual(saved.activities.tender)
      expect(applied.activities.tender.remainingCount).toBeNull()
      expect(applied.productionPlans?.[0]?.orders).toEqual([order])
      const invalid = withPlan(applied, [order, kit])
      rejects(invalid, { type: 'applyProductionPlan', slot: 0 }, 'Choose a finite order before adding to its queue.')
    }
    const full = withPlan(base(), [kit, blade, kit, blade, kit, blade])
    const applied = run(full, { type: 'applyProductionPlan', slot: 0 })
    expect(applied.activities.tender.queue).toEqual([blade, kit, blade, kit, blade])
    expect(run(applied, { type: 'saveProductionPlan', slot: 1, name: 'Full queue' }).productionPlans?.[1]?.orders).toEqual([kit, blade, kit, blade, kit, blade])
  })

  it('rejects malformed, missing and battle references in saved plans without discarding work', () => {
    const state = run(withPlan(), { type: 'startActivity', order: scrap })
    for (const orders of [[{ kind: 'craft', recipeId: 'missing', count: 1 }], [{ kind: 'craft', recipeId: 'capture-kit', count: -2 }], [{ kind: 'battle', zoneId: 'earth' }], [], Array(7).fill(kit)]) {
      const bad = structuredClone(state)
      bad.productionPlans![0]!.orders = orders as ProductionOrder[]
      const before = structuredClone(bad)
      expect(() => applyProductionPlan(bad, 0, 'tender', 0, productionPlanApplySnapshot(bad, 0, 'tender'))).toThrow(RuleError)
      expect(bad).toEqual(before)
      expect(productionPlanPreview(publicState(bad), 0, 'tender').error).toBeTruthy()
    }
  })

  it('enforces current ownership, aptitude, formation, breeding, worker capacity and Bud queue skill', () => {
    const state = withPlan(base(), [scrap])
    rejects(state, { type: 'applyProductionPlan', slot: 0, workerId: 'missing' }, 'This Bud is unavailable.')
    rejects(state, { type: 'applyProductionPlan', slot: 0, workerId: state.buds[2].id }, 'Remove this Bud from the battle formation first.')
    const noAptitude = structuredClone(state)
    noAptitude.formation = []
    rejects(noAptitude, { type: 'applyProductionPlan', slot: 0, workerId: noAptitude.buds[2].id }, 'This Bud lacks the required work aptitude.')
    const breeder = structuredClone(state)
    breeder.breeding = { primaryId: state.buds[0].id, secondaryId: state.buds[1].id, speciesId: 'pebbleback', readyAt: 50_000, enhanced: false }
    rejects(breeder, { type: 'applyProductionPlan', slot: 0, workerId: state.buds[0].id }, 'This Bud is breeding.')
    const full = structuredClone(state)
    full.stats.catches = 0
    full.upgrades.worker = 0
    rejects(full, { type: 'applyProductionPlan', slot: 0, workerId: state.buds[0].id }, 'All Bud work slots are assigned.')
    const mixed = withPlan(base(), [scrap, kit])
    rejects(mixed, { type: 'applyProductionPlan', slot: 0, workerId: mixed.buds[0].id }, 'A Bud’s queue stays within its assigned skill.')
  })

  it('never unassigns another worker to apply a plan, while selected worker replacement is allowed', () => {
    const state = withPlan(base(), [scrap])
    const first = state.buds[0].id, second = state.buds[4].id
    const busy = run(state, { type: 'startActivity', workerId: first, order: scrap })
    rejects(busy, { type: 'applyProductionPlan', slot: 0, workerId: second }, 'Another Bud is assigned to this skill. Stop that assignment before applying this plan.')
    expect(run(busy, { type: 'applyProductionPlan', slot: 0, workerId: first }).activities[first].order).toEqual(scrap)
  })

  it('keeps input shortages recoverable and completes the same offline result as foreground check-ins', () => {
    const state = withPlan(createPlayer('Fresh', 0, 'shortage'), [kit])
    const blocked = run(state, { type: 'applyProductionPlan', slot: 0 })
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', stopReason: 'Missing required inputs.', queue: [] })
    blocked.inventory.scrap = 6
    const offline = advance(blocked, 10_000).state
    const online = [1_000, 5_000, 9_000, 10_000].reduce((next, at) => advance(next, at).state, blocked)
    expect(offline).toEqual(online)
    expect(offline.inventory).toEqual({ 'capture-kit': 2 })
    expect(offline.stats.crafted).toBe(2)
    expect(offline.activities.tender.status).toBe('complete')
    expect(offline.productionPlans).toEqual(blocked.productionPlans)
  })

  it('keeps full storage and pending completed rewards intact until space becomes available', () => {
    const state = withPlan(createPlayer('Full', 0, 'storage'), [scrap])
    for (let i = 0; i < inventoryCapacity(state); i++) state.equipment.push({ id: `gear-${i}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    expect(inventorySlotsUsed(state)).toBe(24)
    state.pendingRewards.tender = { items: { fiber: 2 }, gear: [] }
    const before = structuredClone(state)
    applyProductionPlan(state, 0, 'tender', 0, productionPlanApplySnapshot(state, 0, 'tender'))
    expect(state.activities.tender).toMatchObject({ status: 'blocked', stopReason: 'Inventory full. Completed output is waiting.' })
    expect(state.pendingRewards).toEqual(before.pendingRewards)
    expect(state.equipment).toEqual(before.equipment)
    state.equipment.splice(0, 2)
    const resumed = advance(state, 8_000).state
    expect(resumed.pendingRewards).toEqual({})
    expect(resumed.inventory.fiber).toBe(2)
    expect(resumed.inventory.scrap).toBe(2)
  })

  it('preserves absent-plan v1–v4 saves and persists plans through JSON reload and migration', () => {
    for (const version of [1, 2, 3, 4]) {
      const legacy = createPlayer('Legacy', 0, `legacy-${version}`)
      legacy.version = version
      const loaded = advance(JSON.parse(JSON.stringify(legacy)) as GameState, 0).state
      expect(loaded.version).toBe(SAVE_VERSION)
      expect(loaded.productionPlans).toBeUndefined()
      expect(loaded.inventory).toEqual({})
      const working = run(loaded, { type: 'startActivity', order: scrap })
      const saved = run(working, { type: 'saveProductionPlan', slot: 0, name: 'New plan' })
      const reloaded = advance(JSON.parse(JSON.stringify(saved)) as GameState, 8_000).state
      expect(reloaded.productionPlans).toEqual([{ name: 'New plan', orders: [scrap] }])
      expect(reloaded.inventory.scrap).toBe(2)
    }
  })
})
