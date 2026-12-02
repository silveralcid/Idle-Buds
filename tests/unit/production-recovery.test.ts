import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../src/game/index.ts'
import type { Activity, ProductionOrder } from '../../src/game/types.ts'
import { productionRecovery } from '../../src/ui/production-recovery-model.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

function fixture() {
  let state = progressedFixture('Recovery', 100_000)
  state.inventory = { scrap: 1 }
  state = applyCommand(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } }, state.lastAt).state
  state = applyCommand(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 2 } }, state.lastAt).state
  state.activities.tender.remainingCount = 2
  return state
}

describe('current production recovery', () => {
  it('uses next-cycle shortages and correctly labels remaining versus configured cycles without reserving stock', () => {
    const state = fixture(), before = structuredClone(state)
    const rows = productionRecovery(state, state.activities.tender)
    expect(rows).toEqual([
      { position: 0, label: 'Capture Kit', missing: [], inputs: [{ id: 'scrap', required: 3, owned: 1, missing: 2 }], order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } },
      { position: 1, label: 'Scrap Blade', missing: [], inputs: [{ id: 'scrap', required: 4, owned: 1, missing: 3 }, { id: 'fiber', required: 1, owned: 0, missing: 1 }], order: { kind: 'craft', recipeId: 'scrap-blade', count: 2 } },
    ])
    expect(state).toEqual(before)
    state.inventory = { scrap: 4, fiber: 1 }
    expect(productionRecovery(state, state.activities.tender).every(row => row.inputs.length === 0)).toBe(true)
  })

  it('checks later canonical prerequisites and preserves continuous, paused and pending state', () => {
    const state = fixture()
    state.activities.tender.queue = [{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }]
    state.discoveries = []
    state.xp.Crafting = 0
    state.activities.tender.status = 'paused'
    state.pendingRewards.Crafting = { items: { 'capture-kit': 2 }, gear: [] }
    const before = structuredClone(state)
    expect(productionRecovery(state, state.activities.tender)[1].missing).toEqual(['Crafting Lv 25', 'Win a Hollowtide patrol'])
    expect(state).toEqual(before)
    state.activities.tender.remainingCount = null
    expect(productionRecovery(state, state.activities.tender)[0].order?.count).toBeNull()
    state.activities.tender.order = { kind: 'gather', nodeId: 'earth-scrap' }
    expect(productionRecovery(state, state.activities.tender)[0].order).toEqual({ kind: 'gather', nodeId: 'earth-scrap' })
  })

  it('does not invent a current requirement for completed work, patrols or unknown production definitions', () => {
    const state = fixture(), activity = state.activities.tender
    activity.remainingCount = 0
    expect(productionRecovery(state, activity).map(row => row.position)).toEqual([1])
    expect(productionRecovery(state, { ...activity, queue: [], order: { kind: 'battle', zoneId: 'earth' }, remainingCount: null })).toEqual([])
    for (const recipeId of ['retired', '__proto__', 'constructor']) {
      const unknown = { ...activity, queue: [], remainingCount: 1, order: { kind: 'craft', recipeId } as ProductionOrder } as Activity
      expect(productionRecovery(state, unknown)[0]).toEqual({ position: 0, label: 'Unavailable production order', missing: ['This order is no longer available. Review the worker’s assignment.'], inputs: [] })
    }
  })
})
