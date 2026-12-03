import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../src/game/index.ts'
import { compareProductionSetupWorker, compareProductionWorker } from '../../src/ui/worker-model.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import type { ProductionOrder } from '../../src/game/types.ts'

const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 2 }
const fixture = () => progressedFixture('Workers', 100_000)

describe('actual production worker comparison', () => {
  it('uses the actual selected recipe, independent duration arithmetic and current inventory blocks', () => {
    const state = fixture()
    const bud = state.buds[0]
    bud.ivs.craft = 0; bud.xp = 0; bud.trait = 'Keen'; bud.bond = 0
    const before = structuredClone(state)
    // Base kit cycle 5000 ms; level-one efficiency 9/1000, with no IV/trait/bond bonus.
    expect(compareProductionWorker(state, bud.id, [kit], 'order')).toMatchObject({ orders: [{ skill: 'Crafting', aptitude: true, durationMs: 4955 }] })
    expect(compareProductionWorker(state, bud.id, [kit], 'order').error).toBeUndefined()
    expect(compareProductionWorker(state, 'tender', [kit], 'order').orders[0].durationMs).toBe(5000)
    expect(compareProductionWorker(state, bud.id, [{ kind: 'craft', recipeId: 'scrap-blade' }], 'order').orders[0].durationMs).toBe(6937)
    expect(state).toEqual(before)
    state.inventory = {}
    expect(compareProductionWorker(state, bud.id, [kit], 'order').error).toBeUndefined()
    expect(compareProductionWorker(state, bud.id, [kit], 'order').waiting).toBe('Missing required inputs.')
  })

  it('explains wrong aptitude, unknown ownership, formation and breeding separately', () => {
    const state = fixture()
    expect(compareProductionWorker(state, 'foreign-bud', [kit], 'order').error).toBe('This Bud is unavailable.')
    expect(compareProductionWorker(state, state.buds[1].id, [kit], 'order')).toMatchObject({ error: 'This Bud lacks the required work aptitude.', orders: [{ aptitude: false }] })
    const id = state.buds[0].id
    state.formation.push(id)
    expect(compareProductionWorker(state, id, [kit], 'plan')).toMatchObject({ error: 'Remove this Bud from the battle formation first.', commitments: ['Battle formation'] })
    state.formation = []
    state.breeding = { primaryId: id, secondaryId: state.buds[1].id, speciesId: 'pebbleback', enhanced: false, readyAt: state.lastAt + 90_000 }
    expect(compareProductionWorker(state, id, [kit], 'order')).toMatchObject({ error: 'This Bud is breeding.', commitments: ['Breeding'] })
  })

  it('reports every locked prerequisite and validates later plan orders rather than only the first', () => {
    const state = fixture()
    state.xp.Crafting = 0
    state.discoveries = []
    const advanced: ProductionOrder = { kind: 'craft', recipeId: 'tide-resonator', count: 1 }
    const plan = compareProductionWorker(state, 'tender', [kit, advanced], 'plan')
    expect(plan.error).toBe('Requires Crafting level 25.')
    expect(plan.orders[1].missing).toEqual(['Crafting Lv 25', 'Win a Hollowtide patrol'])
    expect(compareProductionWorker(state, state.buds[0].id, [kit, { kind: 'gather', nodeId: 'earth-scrap', count: 2 }], 'plan').error).toBe('A Bud’s queue stays within its assigned skill.')
  })

  it('shows allowed single-order displacement while saved plans keep their stricter conflict guard', () => {
    let state = fixture()
    const first = state.buds[0].id, other = state.buds[4].id
    state = applyCommand(state, { type: 'startActivity', workerId: other, order: kit }, state.lastAt).state
    state = applyCommand(state, { type: 'pauseActivity', workerId: other }, state.lastAt).state
    const before = structuredClone(state)
    const single = compareProductionWorker(state, first, [kit], 'order')
    expect(single.error).toBeUndefined()
    expect(single.displaced).toEqual([other])
    const plan = compareProductionWorker(state, first, [kit], 'plan')
    expect(plan.error).toBe('Another Bud is assigned to this skill. Stop that assignment before applying this plan.')
    expect(compareProductionWorker(state, other, [kit], 'plan')).toMatchObject({ commitments: ['Current work: paused'], replacing: state.activities[other], error: undefined })
    expect(state).toEqual(before)
  })

  it('shows existing order and queue replacements while preserving pending output and plans', () => {
    let state = fixture()
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 10 } }, state.lastAt).state
    state = applyCommand(state, { type: 'queueActivity', order: kit }, state.lastAt).state
    state.pendingRewards.tender = { items: { fiber: 2 }, gear: [] }
    state.productionPlans = [{ name: 'Existing plan', orders: [kit] }]
    const before = structuredClone(state)
    expect(compareProductionWorker(state, 'tender', [kit], 'plan')).toMatchObject({ replacing: state.activities.tender, waiting: 'Inventory full. Completed output is waiting.', error: undefined })
    expect(state).toEqual(before)
  })

  it('compares whole-setup skill swaps without suppressing original replacement facts', () => {
    let state = fixture()
    const mining = state.buds[0].id, crafting = state.buds[4].id
    const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 4 }
    state = applyCommand(state, { type: 'startActivity', workerId: mining, order: scrap }, state.lastAt).state
    state = applyCommand(state, { type: 'startActivity', workerId: crafting, order: kit }, state.lastAt).state
    const before = structuredClone(state)
    const setup = { name: 'Swap', workers: [{ workerId: mining, orders: [kit] }, { workerId: crafting, orders: [scrap] }] }
    expect(compareProductionWorker(state, mining, [kit], 'plan').error).toContain('Another Bud')
    expect(compareProductionSetupWorker(state, setup, 0, mining)).toMatchObject({ error: undefined, replacing: before.activities[mining] })
    expect(compareProductionSetupWorker(state, setup, 1, crafting)).toMatchObject({ error: undefined, replacing: before.activities[crafting] })
    expect(compareProductionSetupWorker(state, setup, 0, crafting).error).toBeTruthy()
    expect(state).toEqual(before)
  })

  it('rejects malformed or retired order references and never advertises a different default order', () => {
    for (const recipeId of ['missing', '__proto__', 'constructor']) expect(compareProductionWorker(fixture(), 'tender', [{ kind: 'craft', recipeId }], 'order').error).toBe('Invalid game command.')
    expect(compareProductionWorker(fixture(), 'tender', [], 'plan').error).toContain('Choose a production order')
    expect(compareProductionWorker(fixture(), 'tender', [kit, kit], 'order').error).toContain('Choose a production order')
    expect(compareProductionWorker(fixture(), 'tender', [{ kind: 'battle', zoneId: 'earth' }] as unknown as ProductionOrder[], 'plan').error).toBe('Production plans contain gathering or crafting only.')
  })
})
