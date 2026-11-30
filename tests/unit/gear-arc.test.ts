import { describe, expect, it } from 'vitest'
import { CRAFT_MASTERY, GEAR_DEFINITIONS, RECIPES } from '../../src/data/catalog.ts'
import { validateContent } from '../../tools/lab/content.ts'
import { advance, applyCommand, createPlayer, levelForXp } from '../../src/game/index.ts'
import { gearBonusOdds, masteryBreakpoints, masteryShift } from '../../src/game/mastery.ts'
import { equipRequirements, unmet } from '../../src/game/requirements.ts'
import { publicState } from '../../src/game/state.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import type { GameState } from '../../src/game/types.ts'

const NEW_GEAR = ['mirror-sling', 'prism-cleaver', 'glass-carapace', 'tide-recurve', 'basalt-maul', 'tide-shell']
/** The six pre-G04 definitions and recipes, written literally. */
const OLD_GEAR = {
  'scrap-blade': { name: 'Scrap Blade', slot: 'weapon', skill: 'Melee', level: 1, minBonus: 1, maxBonus: 3, techniques: ['Strike', 'Guard'] },
  'bolt-slinger': { name: 'Bolt Slinger', slot: 'weapon', skill: 'Ranged', level: 1, minBonus: 1, maxBonus: 3, techniques: ['Strike', 'Guard'] },
  'portal-tuner': { name: 'Portal Tuner', slot: 'weapon', skill: 'Resonance', level: 1, minBonus: 1, maxBonus: 3, techniques: ['Strike', 'Mend'] },
  'fiber-vest': { name: 'Fiber Vest', slot: 'armor', level: 1, minBonus: 2, maxBonus: 5, techniques: ['Guard'] },
  'prism-vest': { name: 'Prism Vest', slot: 'armor', skill: 'Resonance', level: 1, minBonus: 1, maxBonus: 4, techniques: ['Mend', 'Guard'] },
  'tide-resonator': { name: 'Tide Resonator', slot: 'weapon', skill: 'Resonance', level: 3, minBonus: 3, maxBonus: 5, techniques: ['Strike', 'Mend'] },
}
const OLD_RECIPES = {
  'scrap-blade': { skill: 'Crafting', level: 1, durationMs: 7_000, xp: 14, inputs: { scrap: 4, fiber: 1 } },
  'bolt-slinger': { skill: 'Crafting', level: 3, durationMs: 7_000, xp: 14, inputs: { scrap: 3, fiber: 2 } },
  'portal-tuner': { skill: 'Crafting', level: 8, durationMs: 7_000, xp: 15, inputs: { scrap: 2, fiber: 2, 'portal-compound': 1 } },
  'fiber-vest': { skill: 'Crafting', level: 2, durationMs: 7_000, xp: 14, inputs: { fiber: 3, scrap: 1 } },
  'prism-vest': { skill: 'Crafting', level: 12, durationMs: 7_000, xp: 19, inputs: { quartz: 2, fiber: 3, 'portal-compound': 1 } },
  'tide-resonator': { skill: 'Crafting', level: 25, durationMs: 9_000, xp: 28, inputs: { basalt: 2, driftwood: 2, 'tide-compound': 1, scrap: 3 } },
}
const rangeOf = (id: string) => GEAR_DEFINITIONS[id].maxBonus - GEAR_DEFINITIONS[id].minBonus + 1
const levels = Array.from({ length: 60 }, (_, index) => index + 1)

/** Crafts one gear at a Crafting level on its own seed. */
function craftOnce(id: string, level: number, seed: string): GameState {
  let state = createPlayer('Smith', 0, seed)
  state.xp.Crafting = xpForLevel(level, 'tender')
  state.unlockedZones = ['earth', 'glassreach', 'hollowtide']
  state.inventory = Object.fromEntries(Object.entries(RECIPES[id].inputs).map(([item, amount]) => [item, amount * 2]))
  state = applyCommand(state, { type: 'startActivity', order: { kind: 'craft', recipeId: id, count: 1 } }, 0).state
  return advance(state, RECIPES[id].durationMs + 1_000).state
}

describe('crafting mastery odds', () => {
  it('uses the selected cap and never exceeds it', () => {
    expect(CRAFT_MASTERY).toEqual({ perLevel: 0.01, cap: 0.4 })
    expect(masteryShift(1)).toBe(0)
    expect(masteryShift(21)).toBeCloseTo(0.2)
    expect(masteryShift(41)).toBeCloseTo(0.4)
    expect(masteryShift(99)).toBe(0.4)
  })

  it('lists exact odds that sum to 100 and only improve with level', () => {
    for (const id of Object.keys(GEAR_DEFINITIONS)) {
      let previous = -1
      for (const level of levels) {
        const odds = gearBonusOdds(id, level)
        expect(odds.reduce((sum, entry) => sum + entry.chance, 0)).toBeCloseTo(1, 12)
        expect(odds.every((entry) => entry.chance > 0)).toBe(true)
        const mean = odds.reduce((sum, entry) => sum + entry.bonus * entry.chance, 0)
        expect(mean).toBeGreaterThanOrEqual(previous)
        previous = mean
      }
    }
    expect(gearBonusOdds('prism-cleaver', 1).map((entry) => entry.percent)).toEqual(['33.3', '33.3', '33.3'])
    expect(gearBonusOdds('prism-cleaver', 35).map((entry) => entry.bonus)).toEqual([4, 5])
  })

  it('matches the real roll over a seeded sample', () => {
    for (const [id, level] of [['prism-cleaver', 25], ['glass-carapace', 30], ['mirror-sling', 12]] as const) {
      const samples = 400
      const counts = new Map<number, number>()
      for (let index = 0; index < samples; index += 1) {
        const gear = craftOnce(id, level, `odds-${id}-${index}`).equipment[0]
        counts.set(gear.bonus, (counts.get(gear.bonus) ?? 0) + 1)
      }
      const odds = gearBonusOdds(id, level)
      for (const entry of odds) expect(Math.abs((counts.get(entry.bonus) ?? 0) / samples - entry.chance), `${id} +${entry.bonus}`).toBeLessThan(0.08)
      for (const bonus of counts.keys()) expect(odds.some((entry) => entry.bonus === bonus), `${id} rolled impossible +${bonus}`).toBe(true)
    }
  })

  it('has breakpoints where the lowest roll becomes impossible', () => {
    expect(masteryBreakpoints('prism-cleaver')).toEqual([{ level: 35, bonus: 3 }])
    expect(masteryBreakpoints('glass-carapace')).toEqual([{ level: 26, bonus: 4 }])
    for (const id of Object.keys(GEAR_DEFINITIONS).filter((gear) => rangeOf(gear) >= 3)) {
      const [first] = masteryBreakpoints(id)
      expect(first.level, id).toBeLessThanOrEqual(50)
      expect(gearBonusOdds(id, first.level - 1).some((entry) => entry.bonus === first.bonus)).toBe(true)
      expect(gearBonusOdds(id, first.level).some((entry) => entry.bonus === first.bonus)).toBe(false)
    }
  })

  it('shows the old cap never removes a lowest roll while the selected cap does', () => {
    for (const id of Object.keys(GEAR_DEFINITIONS).filter((gear) => rangeOf(gear) >= 3)) {
      expect(0.2, id).toBeLessThan(1 / rangeOf(id))
      expect(CRAFT_MASTERY.cap, id).toBeGreaterThanOrEqual(1 / rangeOf(id))
    }
  })
})

describe('three-tier equipment arc', () => {
  it('passes catalog validation', () => expect(validateContent().errors).toEqual([]))

  it('leaves every pre-G04 definition untouched', () => {
    for (const [id, definition] of Object.entries(OLD_GEAR)) expect(GEAR_DEFINITIONS[id]).toEqual(definition)
    for (const [id, recipe] of Object.entries(OLD_RECIPES)) expect(RECIPES[id]).toMatchObject({ ...recipe, output: { gearId: id } })
  })

  it('adds exactly the declared tiers', () => {
    expect(Object.keys(GEAR_DEFINITIONS)).toEqual([...Object.keys(OLD_GEAR), ...NEW_GEAR])
    const declared = [['mirror-sling', 12, 18, 7_000], ['prism-cleaver', 13, 19, 7_000], ['glass-carapace', 14, 20, 7_000],
      ['tide-recurve', 22, 27, 9_000], ['basalt-maul', 23, 28, 9_000], ['tide-shell', 24, 28, 9_000]] as const
    for (const [id, level, xp, durationMs] of declared) expect(RECIPES[id]).toMatchObject({ skill: 'Crafting', level, xp, durationMs, output: { gearId: id } })
    expect(GEAR_DEFINITIONS['glass-carapace'].skill).toBeUndefined()
  })

  it('gives each tier options that do not dominate one another, with at least two such pairs', () => {
    const definition = (id: string) => GEAR_DEFINITIONS[id]
    const axes = (id: string) => [
      definition(id).slot === 'weapon' ? definition(id).maxBonus : 0,
      definition(id).slot === 'armor' && !definition(id).skill ? definition(id).maxBonus : 0,
      ...['Strike', 'Guard', 'Mend'].map((technique) => Number((definition(id).techniques as readonly string[]).includes(technique))),
    ]
    const dominates = (a: string, b: string) => axes(a).every((value, index) => value >= axes(b)[index]) && axes(a).some((value, index) => value > axes(b)[index])
    let pairs = 0
    for (const tier of [NEW_GEAR.slice(0, 3), NEW_GEAR.slice(3)]) {
      for (const a of tier) for (const b of tier) if (a !== b) expect(dominates(a, b), `${a} dominates ${b}`).toBe(false)
      pairs += tier.length * (tier.length - 1) / 2
    }
    expect(pairs).toBeGreaterThanOrEqual(2)
  })

  it('crafts each new gear with a bonus in range and a listed technique', () => {
    for (const id of NEW_GEAR) {
      const definition = GEAR_DEFINITIONS[id]
      const gear = craftOnce(id, RECIPES[id].level, `arc-${id}`).equipment[0]
      expect(gear.definitionId).toBe(id)
      expect(gear.bonus).toBeGreaterThanOrEqual(definition.minBonus)
      expect(gear.bonus).toBeLessThanOrEqual(definition.maxBonus)
      expect(definition.techniques).toContain(gear.technique)
    }
  })

  it('equips only with the declared discipline level', () => {
    const wants: Record<string, ['Melee' | 'Ranged' | 'Resonance' | 'Vitality', number]> = {
      'mirror-sling': ['Ranged', 10], 'prism-cleaver': ['Melee', 10], 'glass-carapace': ['Vitality', 10],
      'tide-recurve': ['Ranged', 22], 'basalt-maul': ['Melee', 22], 'tide-shell': ['Resonance', 22],
    }
    for (const id of NEW_GEAR) {
      const [skill, level] = wants[id]
      const state = craftOnce(id, RECIPES[id].level, `equip-${id}`)
      const gear = state.equipment[0]
      const equip = () => applyCommand(state, { type: 'equip', slot: gear.slot, gearId: gear.id }, state.lastAt).state
      state.xp[skill] = xpForLevel(level - 1, 'tender')
      expect(unmet(equipRequirements(publicState(state), gear))?.label, id).toBe(`${skill} Lv ${level}`)
      expect(equip, id).toThrow(`Requires ${skill} level ${level}.`)
      state.xp[skill] = xpForLevel(level, 'tender')
      expect(levelForXp(state.xp[skill])).toBe(level)
      expect(equip().loadout[gear.slot]).toBe(gear.id)
    }
  })
})
