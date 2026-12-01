import { describe, expect, it } from 'vitest'
import { CLAN_GOALS, CLAN_GOAL_MAX, clanGoal, TAX_BENEFIT_STAGE } from '../../src/game/clan-goals.ts'
import { CATALOG } from '../../src/data/catalog.ts'

describe('evergreen clan goals', () => {
  it('starts with the existing 40-fiber goal and cycles forever with constant targets', () => {
    expect(clanGoal(0)).toMatchObject({ id: 'bramble-bundle', itemId: 'fiber', target: 40 })
    expect(clanGoal(1).id).toBe('field-rations')
    expect(clanGoal(2).id).toBe('capture-cache')
    for (let stage = 0; stage < 30; stage++) {
      expect(clanGoal(stage + CLAN_GOALS.length)).toEqual(clanGoal(stage))
    }
    expect(clanGoal(300).target).toBe(clanGoal(0).target)
  })

  it('accepts only real items and bounds a donation by the largest target', () => {
    for (const goal of CLAN_GOALS) expect(CATALOG.items[goal.itemId], goal.id).toBeDefined()
    expect(CLAN_GOAL_MAX).toBe(40)
  })

  it('earns the tax benefit once the first goal is complete', () => {
    expect(TAX_BENEFIT_STAGE).toBe(1)
  })
})
