import { describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, publicState, RuleError, SAVE_VERSION } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { productionPlanApplySnapshot, draftProductionPlanPreview } from '../../src/game/production-plans.ts'
import { productionSetupApplySnapshot, draftProductionSetupPreview } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, ProductionOrder, ProductionPlan, ProductionSetup } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 6 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 2 }
const blade: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const plan: ProductionPlan = { name: 'Tomorrow', orders: [kit, blade] }
// These existing authoring cases deliberately apply newly reviewed saved intent.
function reviewed(state: GameState, command: GameCommand): GameCommand {
  if (command.type === 'applyProductionPlan') return { ...command, expected: productionPlanApplySnapshot(state, command.slot, command.workerId ?? 'tender') }
  if (command.type === 'applyProductionSetup') return { ...command, expected: productionSetupApplySnapshot(state, command.slot, command.workerIds) }
  return command
}
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, reviewed(state, command), at).state
const planCommand = (state: GameState, value = plan, slot = 0): GameCommand => ({
  type: 'authorProductionPlan', slot, plan: structuredClone(value), expected: JSON.stringify(state.productionPlans?.[slot] ?? null),
})
const setupCommand = (state: GameState, setup: ProductionSetup, slot = 0): GameCommand => ({
  type: 'authorProductionSetup', slot, setup: structuredClone(setup), expected: JSON.stringify(state.productionSetups?.[slot] ?? null),
})

function base() {
  const state = progressedFixture('Author', 0)
  state.formation = []
  state.inventory = { scrap: 10, fiber: 1 }
  state.upgrades.tool = 0
  return state
}

function rejectAtomically(state: GameState, command: GameCommand, message?: RegExp) {
  command = reviewed(state, command)
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message ?? RuleError)
  expect(state).toEqual(before)
  // The mutable dispatcher must validate before replacing a saved slot as well.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message ?? RuleError)
  expect(state).toEqual(before)
}

function freeze(value: unknown) {
  if (!value || typeof value !== 'object') return
  Object.values(value).forEach(freeze)
  Object.freeze(value)
}

describe('independent production intent authoring', () => {
  it('creates and edits any of three plan slots without configuring live work', () => {
    const original = createPlayer('New author', 0, 'author-new')
    let state = run(original, planCommand(original, plan, 2))
    expect(state.productionPlans).toEqual([null, null, plan])
    expect(state.activities).toEqual({})
    expect(state.inventory).toEqual({})
    expect(state.pendingRewards).toEqual({})
    const edited: ProductionPlan = { name: 'Reordered', orders: [blade, { ...kit, count: 5 }] }
    state = run(state, planCommand(state, edited, 2))
    expect(state.productionPlans).toEqual([null, null, edited])
    const { productionPlans: _plans, ...rest } = state
    expect(rest).toEqual(original)
    expect(original.productionPlans).toBeUndefined()
  })

  it('saves only selected intent while ordinary reconciliation preserves a running partial cycle', () => {
    const working = run(base(), { type: 'startActivity', order: scrap })
    const next = run(working, planCommand(working), 1_000)
    const reconciled = advance(working, 1_000).state
    expect(next.activities.tender).toMatchObject({ status: 'running', nextAt: 4_000, remainingCount: 6, queue: [] })
    const { productionPlans: _plans, ...rest } = next
    expect(rest).toEqual(reconciled)
    expect(next.inventory).toEqual({ scrap: 10, fiber: 1 })
    const completed = advance(next, 4_000).state
    expect(completed.inventory.scrap).toBe(11)
    expect(completed.activities.tender.remainingCount).toBe(5)
  })

  it('keeps paused partial work and pending output unchanged when saving and editing setups', () => {
    let state = run(base(), { type: 'startActivity', order: scrap })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state.inventory = {}
    for (let index = 0; index < inventoryCapacity(state); index++) {
      state.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    }
    state.pendingRewards = { tender: { items: { fiber: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    state.productionPlans = [structuredClone(plan)]
    const before = structuredClone(state)
    const setup: ProductionSetup = { name: 'Supply team', workers: [
      { workerId: 'tender', orders: [kit, blade] }, { workerId: state.buds[1].id, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 3 }] },
    ] }
    state = run(state, setupCommand(state, setup, 1))
    const changed: ProductionSetup = { name: 'Changed team', workers: [
      { workerId: state.buds[0].id, orders: [blade] }, { workerId: 'tender', orders: [{ ...kit, count: 4 }] },
    ] }
    state = run(state, setupCommand(state, changed, 1))
    expect(state.productionSetups).toEqual([null, changed])
    const { productionSetups: _setups, ...rest } = state
    expect(rest).toEqual(before)
    expect(state.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null, remainingCount: 6 })
    expect(state.pendingRewards).toEqual(before.pendingRewards)
  })

  it('stores known locked content and committed owned workers without bypassing application eligibility', () => {
    let state = base()
    state.discoveries = []
    const worker = state.buds[0].id
    state.formation = [worker]
    const locked: ProductionPlan = { name: 'Later discovery', orders: [kit, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }] }
    const setup: ProductionSetup = { name: 'After battle', workers: [{ workerId: worker, orders: [kit] }] }
    state = run(state, planCommand(state, locked))
    state = run(state, setupCommand(state, setup))
    expect(state.productionPlans).toEqual([locked])
    expect(state.productionSetups).toEqual([setup])
    expect(draftProductionPlanPreview(publicState(state), locked, 'tender').error).toMatch(/Discover this recipe/)
    expect(draftProductionSetupPreview(publicState(state), setup, [worker]).error).toMatch(/battle formation/)
    rejectAtomically(state, { type: 'applyProductionPlan', slot: 0 }, /Discover this recipe/)
    rejectAtomically(state, { type: 'applyProductionSetup', slot: 0, workerIds: [worker] }, /battle formation/)
  })

  it('previews unsaved drafts on frozen state without replacing any of the full saved slots', () => {
    const state = base()
    state.productionPlans = [structuredClone(plan), { name: 'Other', orders: [scrap] }, { name: 'Third', orders: [kit] }]
    state.productionSetups = Array.from({ length: 3 }, (_, index) => ({ name: `Saved ${index}`, workers: [{ workerId: 'tender', orders: [scrap] }] }))
    const view = publicState(state)
    const before = structuredClone(view)
    freeze(view)
    const preview = draftProductionPlanPreview(view, plan, 'tender')
    expect(preview.error).toBeUndefined()
    expect(preview.activity).toMatchObject({ order: kit, queue: [blade], remainingCount: 2, status: 'running' })
    const setup: ProductionSetup = { name: 'Unsaved', workers: [{ workerId: 'tender', orders: [kit, blade] }] }
    const groupPreview = draftProductionSetupPreview(view, setup, ['tender'])
    expect(groupPreview.error).toBeUndefined()
    expect(groupPreview.activities?.tender).toMatchObject({ order: kit, queue: [blade], remainingCount: 2 })
    expect(view).toEqual(before)
  })

  it('allows six finite orders and a standalone continuous order with existing count semantics', () => {
    const state = base()
    const six: ProductionPlan = { name: 'Six orders', orders: [scrap, kit, blade, scrap, { ...kit, count: 10_000 }, { kind: 'craft', recipeId: 'capture-kit' }] }
    expect(run(state, planCommand(state, six)).productionPlans?.[0]).toEqual(six)
    for (const continuous of [
      { kind: 'craft', recipeId: 'capture-kit', count: null },
      { kind: 'gather', nodeId: 'earth-scrap' },
    ] satisfies ProductionOrder[]) {
      const intent: ProductionPlan = { name: 'Continuous', orders: [continuous] }
      const saved = run(state, planCommand(state, intent))
      expect(saved.productionPlans?.[0]).toEqual(intent)
      expect(draftProductionPlanPreview(publicState(saved), intent, 'tender').activity?.remainingCount).toBeNull()
    }
  })

  it.each([
    { name: 'continuous first', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: null }, kit] },
    { name: 'continuous queued', orders: [kit, { kind: 'craft', recipeId: 'capture-kit', count: null }] },
    { name: 'implicit gather queued', orders: [kit, { kind: 'gather', nodeId: 'earth-scrap' }] },
    { name: 'implicit gather first', orders: [{ kind: 'gather', nodeId: 'earth-scrap' }, kit] },
  ] satisfies ProductionPlan[])('rejects $name without replacing prior intent', invalid => {
    const state = base()
    state.productionPlans = [structuredClone(plan)]
    rejectAtomically(state, planCommand(state, invalid))
    const setup: ProductionSetup = { name: 'Invalid queue', workers: [{ workerId: 'tender', orders: invalid.orders }] }
    rejectAtomically(state, setupCommand(state, setup))
  })

  it('rejects malformed orders, unknown references, bad counts and exceeded limits atomically', () => {
    const state = base()
    state.productionPlans = [structuredClone(plan)]
    const badOrders: unknown[][] = [
      [], Array(7).fill(kit), [{ kind: 'battle', zoneId: 'earth' }],
      [{ kind: 'craft', recipeId: 'missing-recipe', count: 1 }], [{ kind: 'gather', nodeId: 'missing-node', count: 1 }],
      [{ ...kit, count: 0 }], [{ ...kit, count: -1 }], [{ ...kit, count: 1.5 }], [{ ...kit, count: 10_001 }],
      [{ ...kit, count: Number.MAX_SAFE_INTEGER + 1 }], [{ ...kit, markMaker: 'yes' }], [{ ...kit, nextAt: 100 }],
    ]
    for (const orders of badOrders) {
      const invalid = { name: 'Invalid', orders } as ProductionPlan
      rejectAtomically(state, planCommand(state, invalid))
      rejectAtomically(state, setupCommand(state, { name: 'Invalid', workers: [{ workerId: 'tender', orders: invalid.orders }] }))
    }
  })

  it('requires one to four distinct currently owned setup workers, including on edits', () => {
    const state = base()
    const worker = state.buds[0].id
    state.productionSetups = [{ name: 'Previous', workers: [{ workerId: 'tender', orders: [kit] }] }]
    for (const workers of [
      [], [{ workerId: 'foreign-worker', orders: [kit] }],
      [{ workerId: 'tender', orders: [kit] }, { workerId: 'tender', orders: [scrap] }],
      ['tender', ...state.buds.slice(0, 4).map(bud => bud.id)].map(workerId => ({ workerId, orders: [kit] })),
    ]) rejectAtomically(state, setupCommand(state, { name: 'Invalid team', workers }))
    const saved = run(state, setupCommand(state, { name: 'Owned', workers: [{ workerId: worker, orders: [kit] }] }))
    saved.buds = saved.buds.filter(bud => bud.id !== worker)
    const remap: ProductionSetup = { name: 'Remapped', workers: [{ workerId: saved.buds[0].id, orders: [kit] }] }
    rejectAtomically(saved, setupCommand(saved, saved.productionSetups![0]!), /unavailable/)
    expect(run(saved, setupCommand(saved, remap)).productionSetups?.[0]).toEqual(remap)
  })

  it('rejects stale changes to the selected slot but accepts unrelated changes and equivalent JSON key order', () => {
    let state = run(base(), planCommand(base()))
    const old = planCommand(state, { name: 'Stale edit', orders: [scrap] })
    state = run(state, { type: 'renameProductionPlan', slot: 0, name: 'Other editor' })
    rejectAtomically(state, old, /changed/)
    const fresh = planCommand(state, { name: 'Fresh edit', orders: [blade] })
    state = run(state, planCommand(state, { name: 'Other slot', orders: [scrap] }, 1))
    state = run(state, fresh, 1_000)
    expect(state.productionPlans?.map(entry => entry?.name)).toEqual(['Fresh edit', 'Other slot'])
    const reorderedExpected = JSON.stringify({ orders: [{ markMaker: true, count: 1, recipeId: 'scrap-blade', kind: 'craft' }], name: 'Fresh edit' })
    expect(run(state, { type: 'authorProductionPlan', slot: 0, plan, expected: reorderedExpected }).productionPlans?.[0]).toEqual(plan)

    const setup: ProductionSetup = { name: 'First setup', workers: [{ workerId: 'tender', orders: [kit] }] }
    state = run(state, setupCommand(state, setup))
    const stale = setupCommand(state, { ...setup, name: 'Outdated setup' })
    state = run(state, { type: 'renameProductionSetup', slot: 0, name: 'Another editor' })
    rejectAtomically(state, stale, /changed/)
  })

  it('keeps authoring command and MCP structural boundaries aligned', () => {
    const state = base()
    const setup: ProductionSetup = { name: 'Team', workers: [{ workerId: 'tender', orders: [kit, blade] }] }
    for (const command of [planCommand(state), setupCommand(state, setup)]) {
      expect(() => assertGameCommand(command)).not.toThrow()
      expect(commandSchema.safeParse(command).success).toBe(true)
    }
    const valid = planCommand(state)
    const invalid: unknown[] = [
      { ...valid, slot: -1 }, { ...valid, slot: 3 }, { ...valid, expected: undefined }, { ...valid, expected: 'x'.repeat(8_193) },
      { ...valid, accountId: 'other' }, { ...valid, plan: { ...plan, inventory: { scrap: 10 } } },
      { ...valid, plan: { ...plan, orders: [{ ...kit, recipeId: 'unknown' }] } },
      { ...valid, plan: { ...plan, orders: [{ ...kit, count: 0 }] } },
      { ...valid, plan: { ...plan, orders: [{ kind: 'battle', zoneId: 'earth' }] } },
      { ...valid, plan: { ...plan, orders: Array(7).fill(kit) } },
      { ...setupCommand(state, setup), setup: { ...setup, workers: [{ workerId: 'tender', orders: [kit], elapsedMs: 4 }] } },
    ]
    for (const command of invalid) {
      expect(() => assertGameCommand(command), JSON.stringify(command)).toThrow(RuleError)
      expect(commandSchema.safeParse(command).success, JSON.stringify(command)).toBe(false)
    }
  })

  it('applies authored plans and setups with unchanged manual configuration semantics', () => {
    let state = base()
    state = run(state, { type: 'startActivity', order: scrap })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state = run(state, planCommand(state))
    let manual = run(state, { type: 'startActivity', order: kit })
    manual = run(manual, { type: 'queueActivity', order: blade })
    expect(run(state, { type: 'applyProductionPlan', slot: 0 })).toEqual(manual)
    const worker = state.buds[1].id
    const fiber: ProductionOrder = { kind: 'gather', nodeId: 'earth-fiber', count: 3 }
    const setup: ProductionSetup = { name: 'Combined', workers: [{ workerId: 'tender', orders: [kit, blade] }, { workerId: worker, orders: [fiber] }] }
    state = run(state, setupCommand(state, setup))
    manual = run(state, { type: 'startActivity', order: kit })
    manual = run(manual, { type: 'queueActivity', order: blade })
    manual = run(manual, { type: 'startActivity', workerId: worker, order: fiber })
    expect(run(state, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', worker] })).toEqual(manual)
  })

  it('reloads authored intent without a save version change and preserves absent legacy fields', () => {
    for (const version of [1, 2, 3, 4]) {
      const legacy = createPlayer('Legacy', 0, `author-legacy-${version}`)
      legacy.version = version
      let state = advance(JSON.parse(JSON.stringify(legacy)) as GameState, 0).state
      expect(state.version).toBe(SAVE_VERSION)
      expect(state.productionPlans).toBeUndefined()
      expect(state.productionSetups).toBeUndefined()
      state = run(state, planCommand(state))
      const setup: ProductionSetup = { name: 'Future', workers: [{ workerId: 'tender', orders: [kit, blade] }] }
      state = run(state, setupCommand(state, setup))
      const loaded = advance(JSON.parse(JSON.stringify(state)) as GameState, 5_000).state
      expect(loaded.productionPlans).toEqual([plan])
      expect(loaded.productionSetups).toEqual([setup])
      expect(loaded.activities).toEqual({})
      expect(loaded.inventory).toEqual({})
      expect(loaded.version).toBe(4)
    }
  })
})
