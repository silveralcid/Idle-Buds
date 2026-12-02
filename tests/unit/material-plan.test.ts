import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/catalog.ts'
import { createPlayer } from '../../src/game/index.ts'
import { materialPlan } from '../../src/ui/material-plan.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const fixture = () => {
  const state = progressedFixture('Materials', 100_000)
  state.inventory = {}
  return state
}

describe('finite material planning', () => {
  it('accounts for direct and upstream shared stock exactly once without mutating the save', () => {
    const state = fixture()
    state.inventory = { 'portal-compound': 1, greens: 2, 'portal-dust': 1 }
    const before = structuredClone(state)
    // Two tonics need two compounds and four greens. One compound is owned; making the
    // other costs one extra green and one dust. Five greens total minus two owned = three.
    const plan = materialPlan(state, { kind: 'craft', recipeId: 'brood-tonic', count: 2 })
    expect(plan.direct).toEqual({ 'portal-compound': 2, greens: 4 })
    expect(plan.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 2, fromInventory: 1, cycles: 1, produced: 1, acquire: 0 })
    expect(plan.lines.find(line => line.itemId === 'greens')).toMatchObject({ needed: 5, owned: 2, fromInventory: 2, acquire: 3 })
    expect(plan.lines.find(line => line.itemId === 'portal-dust')).toMatchObject({ needed: 1, fromInventory: 1, acquire: 0 })
    expect(state).toEqual(before)
    state.inventory['portal-compound'] = 2
    const changed = materialPlan(state, { kind: 'craft', recipeId: 'brood-tonic', count: 2 })
    expect(changed.lines.find(line => line.itemId === 'greens')).toMatchObject({ needed: 4, fromInventory: 2, acquire: 2 })
    expect(changed.lines.some(line => line.itemId === 'portal-dust')).toBe(false)
  })

  it('rounds intermediate output and reuses surplus across independent branches', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { 'prism-compound': 1, 'portal-compound': 1 }
    catalog.recipes['prism-compound'].inputs = { 'portal-compound': 1 }
    catalog.recipes['portal-compound'].inputs = { scrap: 3 }
    catalog.recipes['portal-compound'].output = { itemId: 'portal-compound', quantity: 2 }
    const state = fixture()
    state.inventory = { scrap: 2 }
    // One batch makes two compound: one for the prism branch, one for the direct branch.
    const plan = materialPlan(state, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, {}, catalog)
    expect(plan.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 2, cycles: 1, produced: 2, acquire: 0 })
    expect(plan.lines.find(line => line.itemId === 'scrap')).toMatchObject({ needed: 3, fromInventory: 2, acquire: 1 })
    expect(plan.problems).toEqual([])
  })

  it('plans configured cycles rather than subtracting existing target output', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].output = { itemId: 'capture-kit', quantity: 3 }
    const state = fixture()
    state.inventory = { 'capture-kit': 20, scrap: 1 }
    const plan = materialPlan(state, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, {}, catalog)
    expect(plan.output).toEqual({ itemId: 'capture-kit', quantity: 6 })
    expect(plan.lines[0]).toMatchObject({ needed: 6, fromInventory: 1, acquire: 5 })
  })

  it('does not silently choose between alternative recipes and supports explicit other-source choices', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes = { ...catalog.recipes, 'alternate-compound': { ...catalog.recipes['portal-compound'], inputs: { scrap: 4 } } }
    const order = { kind: 'craft', recipeId: 'brood-tonic', count: 1 } as const
    const undecided = materialPlan(fixture(), order, {}, catalog)
    expect(undecided.lines[0]).toMatchObject({ acquire: 1, cycles: 0 })
    expect(undecided.lines[0].problems[0]).toContain('Choose a recipe')
    expect(undecided.lines.some(line => line.itemId === 'portal-dust')).toBe(false)
    const selected = materialPlan(fixture(), order, { 'portal-compound': 'alternate-compound' }, catalog)
    expect(selected.lines.find(line => line.itemId === 'scrap')).toMatchObject({ needed: 4, acquire: 4 })
    const elsewhere = materialPlan(fixture(), order, { 'portal-compound': null }, catalog)
    expect(elsewhere.lines[0]).toMatchObject({ acquire: 1, problems: [] })
    expect(materialPlan(fixture(), order, { 'portal-compound': 'retired' }, catalog).lines[0].problems[0]).toContain('unavailable')
  })

  it('terminates cycles and never finances an ingredient with its own unfinished output', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['portal-compound'].inputs = { 'prism-compound': 1 }
    catalog.recipes['prism-compound'].inputs = { 'portal-compound': 1 }
    const plan = materialPlan(fixture(), { kind: 'craft', recipeId: 'brood-tonic', count: 1 }, {}, catalog)
    expect(plan.lines.find(line => line.itemId === 'portal-compound')?.problems).toContain('Dependency cycle: brood-tonic → portal-compound → prism-compound → portal-compound. Acquire this material elsewhere or choose another recipe.')
    expect(plan.lines.find(line => line.itemId === 'portal-compound')?.acquire).toBe(1)
    expect(plan.lines.length).toBe(3)
  })

  it('shows every skill and blueprint prerequisite while allowing a locked recipe preview', () => {
    const state = createPlayer('Fresh', 0, 'materials')
    const plan = materialPlan(state, { kind: 'craft', recipeId: 'tide-resonator', count: 1 })
    expect(plan.requirements.map(entry => [entry.label, entry.met])).toEqual([['Crafting Lv 25', false], ['Win a Hollowtide patrol', false]])
    expect(plan.lines.find(line => line.itemId === 'tide-compound')?.requirements[0]).toMatchObject({ label: 'Synthesis Lv 22', met: false })
    expect(plan.lines.find(line => line.itemId === 'prism-compound')?.requirements[0]).toMatchObject({ label: 'Synthesis Lv 10', met: false })
  })

  it('does not credit one-time or repeat challenge rewards, chance drops or market availability as owned supplies', () => {
    const state = fixture()
    const plan = materialPlan(state, { kind: 'craft', recipeId: 'brood-tonic', count: 7 })
    expect(plan.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 7, fromInventory: 0, produced: 7 })
    expect(plan.lines.find(line => line.itemId === 'portal-dust')).toMatchObject({ acquire: 7 })
    state.challenges = { 'bramble-warden': { attempts: 1, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: true, waves: [] } } }
    expect(materialPlan(state, { kind: 'craft', recipeId: 'brood-tonic', count: 7 }).lines).toEqual(plan.lines)
  })

  it('handles missing references, inherited keys and invalid numeric content without hanging or changing inventory', () => {
    for (const recipeId of ['missing', '__proto__', 'constructor']) expect(materialPlan(fixture(), { kind: 'craft', recipeId }).problems[0]).toContain('unavailable')
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { missing: 2, constructor: 1 }
    const missing = materialPlan(fixture(), { kind: 'craft', recipeId: 'capture-kit' }, {}, catalog)
    expect(missing.lines.every(line => line.problems[0].includes('Unknown material'))).toBe(true)
    catalog.recipes['capture-kit'].inputs = { scrap: Number.MAX_SAFE_INTEGER }
    expect(materialPlan(fixture(), { kind: 'craft', recipeId: 'capture-kit', count: 2 }, {}, catalog).problems[0]).toContain('oversized')
    catalog.recipes['capture-kit'].inputs = { 'portal-compound': 1 }
    catalog.recipes['portal-compound'].output = { itemId: 'portal-compound', quantity: 0 }
    expect(materialPlan(fixture(), { kind: 'craft', recipeId: 'capture-kit' }, {}, catalog).lines[0].problems[0]).toContain('Invalid')
  })

  it('distinguishes continuous work and finite gathering from finite crafting', () => {
    expect(materialPlan(fixture(), { kind: 'craft', recipeId: 'capture-kit', count: null })).toMatchObject({ cycles: null, lines: [], direct: {} })
    expect(materialPlan(fixture(), { kind: 'gather', nodeId: 'earth-scrap' }).problems[0]).toContain('Continuous')
    expect(materialPlan(fixture(), { kind: 'gather', nodeId: 'earth-scrap', count: 4 })).toMatchObject({ cycles: 4, lines: [], problems: [] })
    for (const count of [0, -1, 1.5, 10001, Infinity, NaN]) expect(materialPlan(fixture(), { kind: 'craft', recipeId: 'capture-kit', count }).problems[0]).toContain('valid finite')
  })
})
