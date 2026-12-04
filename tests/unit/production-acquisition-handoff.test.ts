import { describe, expect, it } from 'vitest'
import { createPlayer } from '../../src/game/index.ts'
import { equipmentAcquisition } from '../../src/ui/acquisition-model.ts'
import { materialPlan } from '../../src/ui/material-plan.ts'
import { productionOptions, productionPreparation, productionPreparationHref } from '../../src/ui/production-model.ts'

describe('finite acquisition production preparation', () => {
  it('links exact canonical recipes and finite counts without worker or execution settings', () => {
    expect(productionPreparationHref('scrap-blade', 2)).toBe('#crafting/scrap-blade/cycles/2')
    expect(productionPreparationHref('scrap-blade', 1)).toBe('#crafting/scrap-blade/cycles/1')
    expect(productionPreparationHref('scrap-blade', 10_000)).toBe('#crafting/scrap-blade/cycles/10000')
    expect(productionPreparationHref('portal-compound', 3)).toBe('#synthesis/portal-compound/cycles/3')
    expect(productionPreparationHref('trail-stew', 4)).toBe('#cooking/trail-stew/cycles/4')
  })

  it('does not construct links for unknown references, gathering nodes or invalid finite counts', () => {
    for (const id of ['', 'retired-recipe', 'owned-blade', 'earth-scrap', 'constructor', '__proto__', 'toString']) {
      expect(productionPreparationHref(id, 2)).toBeNull()
    }
    for (const count of [0, -1, 1.5, 10_001, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(productionPreparationHref('scrap-blade', count)).toBeNull()
    }
  })

  it('leaves plain and recipe-only routes to their existing selection behavior', () => {
    for (const focus of [null, '', 'scrap-blade', 'retired-recipe', 'earth-scrap']) {
      expect(productionPreparation('Crafting', focus)).toEqual({ status: 'legacy' })
    }
    expect(productionPreparation('Mining', 'earth-scrap')).toEqual({ status: 'legacy' })
  })

  it('reads exact finite intent at both count boundaries and across canonical recipe skills', () => {
    expect(productionPreparation('Crafting', 'scrap-blade/cycles/2')).toEqual({ status: 'ready', recipeId: 'scrap-blade', count: 2 })
    expect(productionPreparation('Crafting', 'scrap-blade/cycles/1')).toEqual({ status: 'ready', recipeId: 'scrap-blade', count: 1 })
    expect(productionPreparation('Crafting', 'scrap-blade/cycles/10000')).toEqual({ status: 'ready', recipeId: 'scrap-blade', count: 10_000 })
    expect(productionPreparation('Synthesis', 'portal-compound/cycles/3')).toEqual({ status: 'ready', recipeId: 'portal-compound', count: 3 })
    expect(productionPreparation('Cooking', 'trail-stew/cycles/4')).toEqual({ status: 'ready', recipeId: 'trail-stew', count: 4 })
  })

  it('refuses malformed extended routes and noncanonical or invalid count text without a default recipe', () => {
    for (const focus of [
      '/', 'cycles/2', 'scrap-blade/', 'scrap-blade/cycles', 'scrap-blade/count/2',
      'scrap-blade//cycles/2', 'scrap-blade/cycles/2/', 'scrap-blade/cycles/2/extra',
      'scrap-blade/cycles/2?worker=tender', 'scrap-blade/cycles/2?maker=true',
    ]) expect(productionPreparation('Crafting', focus)).toEqual({ status: 'unavailable' })
    for (const text of ['', '0', '-1', '+2', '02', '2.0', '1.5', '1e2', '0x2', ' 2', '2 ', '2\n', '2%20', 'NaN', 'Infinity', 'continuous', '10001', '9007199254740992']) {
      expect(productionPreparation('Crafting', `scrap-blade/cycles/${text}`)).toEqual({ status: 'unavailable' })
    }
  })

  it('refuses unknown, inherited, instance, wrong-skill and gathering references in explicit preparation', () => {
    for (const id of ['', 'retired-recipe', 'owned-blade', 'constructor', '__proto__', 'toString', '%73crap-blade']) {
      expect(productionPreparation('Crafting', `${id}/cycles/2`)).toEqual({ status: 'unavailable' })
    }
    expect(productionPreparation('Synthesis', 'scrap-blade/cycles/2')).toEqual({ status: 'unavailable' })
    expect(productionPreparation('Crafting', 'portal-compound/cycles/2')).toEqual({ status: 'unavailable' })
    expect(productionPreparation('Mining', 'earth-scrap/cycles/2')).toEqual({ status: 'unavailable' })
  })

  it('preserves selected new cycles and their literal material needs without consuming stock or owned rolls', () => {
    const state = createPlayer('handoff', 0, 'acquisition-production-handoff')
    state.inventory = { scrap: 3, fiber: 1 }
    state.equipment = [
      { id: 'first-owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Guard' },
      { id: 'second-owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike' },
    ]
    state.loadout.weapon = 'second-owned-blade'
    const before = structuredClone(state)
    const acquisition = equipmentAcquisition(state, 'scrap-blade')!
    expect(acquisition.recipes.map(recipe => recipe.id)).toEqual(['scrap-blade'])
    expect(acquisition.owned).toBe(2)
    expect(productionPreparationHref(acquisition.recipes[0].id, 2)).toBe('#crafting/scrap-blade/cycles/2')
    const intent = productionPreparation('Crafting', 'scrap-blade/cycles/2')
    expect(intent).toEqual({ status: 'ready', recipeId: 'scrap-blade', count: 2 })
    if (intent.status !== 'ready') throw new Error('Expected the exact finite recipe preparation.')
    const plan = materialPlan(state, { kind: 'craft', recipeId: intent.recipeId, count: intent.count })
    expect(plan.output).toEqual({ itemId: 'scrap-blade', quantity: 2 })
    expect(plan.direct).toEqual({ scrap: 8, fiber: 2 })
    expect(plan.lines.map(line => [line.itemId, line.needed, line.fromInventory, line.acquire])).toEqual([
      ['scrap', 8, 3, 5], ['fiber', 2, 1, 1],
    ])
    expect(state).toEqual(before)
  })

  it('allows a known locked recipe to be prepared while retaining its current authoritative requirements', () => {
    const state = createPlayer('locked', 0, 'acquisition-production-locked')
    const before = structuredClone(state)
    expect(productionPreparationHref('tide-resonator', 2)).toBe('#crafting/tide-resonator/cycles/2')
    expect(productionPreparation('Crafting', 'tide-resonator/cycles/2')).toEqual({ status: 'ready', recipeId: 'tide-resonator', count: 2 })
    const recipe = equipmentAcquisition(state, 'tide-resonator')!.recipes[0]
    expect(recipe.requirements.map(requirement => [requirement.kind, requirement.met])).toEqual([['level', false], ['discovery', false]])
    expect(productionOptions(state, 'Crafting').find(option => option.key === 'tide-resonator')?.requirement).toBe('Crafting Lv 25')
    expect(state).toEqual(before)
  })
})
