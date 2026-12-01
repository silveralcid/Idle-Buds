import { describe, expect, it } from 'vitest'
import { RECIPES } from '../../src/data/catalog.ts'
import { bonusAtLeast, budMinutes, gearMinutes, itemMinutes, recipeMinutes } from '../../tools/acquisition-cost.ts'
import { tierFixtures, tierState, TIERS, type TierId } from '../../tools/c05-fixtures.ts'

const tiers = Object.keys(TIERS) as TierId[]

describe('acquisition cost', () => {
  it('prices a crafted item at its inputs plus its duration', () => {
    const state = tierState('T1')
    const recipe = RECIPES['capture-kit']
    const expected = 3 * itemMinutes('scrap', state) + recipe.durationMs / 60_000
    expect(itemMinutes('capture-kit', state)).toBeCloseTo(expected, 9)
    expect(recipeMinutes('capture-kit', state)).toBeCloseTo(expected, 9)
  })

  it('never makes a higher required bonus cheaper', () => {
    const state = tierState('T2')
    let previous = 0
    for (const bonus of [3, 4, 5]) {
      const cost = gearMinutes('prism-cleaver', bonus, 22, state)
      expect(cost).toBeGreaterThanOrEqual(previous)
      previous = cost
    }
    expect(bonusAtLeast('prism-cleaver', 3, 22)).toBe(1)
  })

  it('prices a rarer encounter higher in the same zone', () => {
    const state = tierState('T1')
    expect(budMinutes('whispermoth', 'earth', state).minutes).toBeGreaterThan(budMinutes('pebbleback', 'earth', state).minutes)
  })

  it('keeps every fixture within its budget and builds deterministically', () => {
    for (const tier of tiers) {
      const first = tierFixtures(tier)
      for (const fixture of Object.values(first.styles)) if (fixture) expect(fixture.spentMinutes).toBeLessThanOrEqual(first.budgetMinutes + 1e-9)
      expect(tierFixtures(tier)).toEqual(first)
    }
  })
})
