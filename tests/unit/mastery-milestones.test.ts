import { describe, expect, it } from 'vitest'
import { CRAFT_MASTERY, NODES, RECIPES, SKILLS } from '../../src/data/catalog.ts'
import { createPlayer } from '../../src/game/index.ts'
import { migrateState } from '../../src/game/migrate.ts'
import type { GameState, Skill } from '../../src/game/types.ts'
import { objectiveMilestones } from '../../src/ui/objectives-model.ts'
import { parsePins, pinnedTargets, togglePin } from '../../src/ui/pins-model.ts'

const production: Skill[] = ['Mining', 'Woodcutting', 'Fishing', 'Farming', 'Crafting', 'Cooking', 'Synthesis']
const combat: Skill[] = ['Melee', 'Ranged', 'Resonance', 'Vitality']
const fresh = () => createPlayer('Mastery', 1_000, 'mastery')
const mastery = (state: GameState) => objectiveMilestones(state).filter(entry => entry.masteryGroup)
const find = (state: GameState, id: string) => objectiveMilestones(state).find(entry => entry.id === id)!

describe('fixed earned-skill mastery milestones', () => {
  it('adds a bounded stable family with exact fresh progress and valid production/combat links', () => {
    const state = fresh()
    const goals = mastery(state)
    expect(goals.map(goal => goal.id)).toEqual([
      'mastery:production:25:v1', 'mastery:combat:22:v1', 'mastery:crafting:41:v1',
      'mastery:skill:Mining:99:v1', 'mastery:skill:Woodcutting:99:v1', 'mastery:skill:Fishing:99:v1',
      'mastery:skill:Farming:99:v1', 'mastery:skill:Crafting:99:v1', 'mastery:skill:Cooking:99:v1',
      'mastery:skill:Synthesis:99:v1', 'mastery:skill:Melee:99:v1', 'mastery:skill:Ranged:99:v1',
      'mastery:skill:Resonance:99:v1', 'mastery:skill:Vitality:99:v1',
    ])
    expect(goals.filter(goal => goal.masteryGroup === 'progression')).toHaveLength(3)
    expect(goals.filter(goal => goal.masteryGroup === 'production')).toHaveLength(7)
    expect(goals.filter(goal => goal.masteryGroup === 'combat')).toHaveLength(4)
    expect(find(state, 'mastery:production:25:v1')).toMatchObject({ done: 0, total: 7, complete: false })
    expect(find(state, 'mastery:combat:22:v1')).toMatchObject({ done: 0, total: 4, complete: false })
    expect(find(state, 'mastery:crafting:41:v1')).toMatchObject({ done: 1, total: 41, complete: false, missing: [{ id: 'Crafting', label: 'Crafting Lv 1 / 41', href: '#crafting' }] })
    expect(find(state, 'mastery:skill:Vitality:99:v1')).toMatchObject({ done: 1, total: 99, missing: [{ id: 'Vitality', label: 'Vitality Lv 1 / 99', href: '#combat' }] })
    expect(find(state, 'mastery:skill:Fishing:99:v1').action).toEqual({ href: '#fishing', label: 'Train Fishing' })
  })

  // Independent exact rational calculations: floor(8*(L-1)*L*(21/20)^(L-10)).
  // These fixtures deliberately do not call xpForLevel or a milestone helper for expected thresholds.
  it.each([
    { id: 'mastery:combat:22:v1', skills: combat, target: 22, xp: 6_637, total: 4 },
    { id: 'mastery:production:25:v1', skills: production, target: 25, xp: 9_978, total: 7 },
    { id: 'mastery:crafting:41:v1', skills: ['Crafting'] as Skill[], target: 41, xp: 59_539, total: 41 },
    { id: 'mastery:skill:Mining:99:v1', skills: ['Mining'] as Skill[], target: 99, xp: 5_967_588, total: 99 },
  ])('resolves $id immediately below, at and above its exact earned XP boundary', ({ id, skills, target, xp, total }) => {
    const state = fresh()
    for (const offset of [-1, 0, 1]) {
      for (const skill of skills) state.xp[skill] = xp + offset
      const goal = find(state, id)
      expect(goal).toMatchObject({ total, complete: offset >= 0,
        done: offset < 0 ? skills.length === 1 ? target - 1 : 0 : total })
      expect(goal.missing.map(entry => entry.label)).toEqual(offset < 0 ? skills.map(skill => `${skill} Lv ${target - 1} / ${target}`) : [])
    }
  })

  it('counts qualifying skills exactly once and identifies the remaining current levels', () => {
    const state = fresh()
    Object.assign(state.xp, { Mining: 9_978, Woodcutting: 10_000_000, Fishing: 9_977, Crafting: 9_978, Cooking: 9_978,
      Melee: 10_000_000, Ranged: 6_637, Resonance: 6_636 })
    expect(find(state, 'mastery:production:25:v1')).toMatchObject({ done: 4, total: 7, complete: false, missing: [
      { id: 'Fishing', label: 'Fishing Lv 24 / 25', href: '#fishing' },
      { id: 'Farming', label: 'Farming Lv 1 / 25', href: '#farming' },
      { id: 'Synthesis', label: 'Synthesis Lv 1 / 25', href: '#synthesis' },
    ], action: { href: '#fishing', label: 'Train next skill' } })
    expect(find(state, 'mastery:combat:22:v1')).toMatchObject({ done: 2, total: 4, missing: [
      { id: 'Resonance', label: 'Resonance Lv 21 / 22', href: '#combat' },
      { id: 'Vitality', label: 'Vitality Lv 1 / 22', href: '#combat' },
    ] })
    expect(find(state, 'mastery:skill:Woodcutting:99:v1')).toMatchObject({ done: 99, total: 99, complete: true, missing: [] })
  })

  it('does not infer earned Tender levels from Buds, equipment, lifetime counters or journal entries', () => {
    const state = fresh()
    state.buds = [{ id: 'strong-bud', speciesId: 'pebbleback', sex: 'Female', ivs: { attack: 31, health: 31, gather: 31, craft: 31 }, trait: 'Keen', xp: 10_000_000, protected: false, bond: 4 }]
    state.equipment = [{ id: 'gear', definitionId: 'tide-resonator', slot: 'weapon', bonus: 4 }]
    state.loadout.weapon = 'gear'
    state.stats.crafted = 1_000_000
    state.stats.gathered = 1_000_000
    state.journal = [{ n: 1, at: 0, kind: 'skill', skill: 'Crafting', level: 99 }]
    const before = JSON.stringify(state)
    const goals = mastery(state)
    expect(goals.every(goal => !goal.complete)).toBe(true)
    expect(find(state, 'mastery:crafting:41:v1').done).toBe(1)
    expect(mastery(JSON.parse(before))).toEqual(goals)
    expect(JSON.stringify(state)).toBe(before)
    for (const goal of goals) {
      expect(goal).not.toHaveProperty('completedAt')
      expect(goal).not.toHaveProperty('firstAt')
      expect(goal).not.toHaveProperty('reward')
    }
  })

  it('keeps completed v1 skill rosters and numerical targets fixed when content and mastery rules expand', () => {
    const state = fresh()
    for (const skill of [...production, ...combat]) state.xp[skill] = 10_000_000
    const before = mastery(state)
    expect(before).toHaveLength(14)
    expect(before.every(goal => goal.complete)).toBe(true)
    const rules = CRAFT_MASTERY as { cap: number; perLevel: number }
    const oldRules = { ...rules }
    const skills = SKILLS as Skill[]
    const nodes = NODES as Record<string, (typeof NODES)[string]>
    const oldRecipeLevel = RECIPES['capture-kit'].level
    try {
      rules.cap = 0.8
      rules.perLevel = 0.005
      skills.push('Future' as Skill)
      RECIPES['capture-kit'].level = 99
      nodes['future-node'] = { ...NODES['earth-scrap'], level: 99 }
      expect(mastery(state)).toEqual(before)
    } finally {
      Object.assign(rules, oldRules)
      skills.pop()
      RECIPES['capture-kit'].level = oldRecipeLevel
      delete nodes['future-node']
    }
  })

  it('recognizes level-preserving legacy migrations without adding historical completion dates or save fields', () => {
    for (const version of [1, 2, 3, 4]) {
      const state = fresh(); state.version = version
      for (const skill of production) state.xp[skill] = version <= 2 ? 4_800 : 9_978
      for (const skill of combat) state.xp[skill] = version <= 2 ? 3_696 : 6_637
      state.xp.Crafting = version <= 2 ? 13_120 : 59_539
      state.xp.Mining = version <= 2 ? 77_616 : 5_967_588
      const original = structuredClone(state)
      const migrated = migrateState(state)
      const before = JSON.stringify(migrated)
      expect(find(migrated, 'mastery:production:25:v1')).toMatchObject({ done: 7, total: 7, complete: true })
      expect(find(migrated, 'mastery:combat:22:v1')).toMatchObject({ done: 4, total: 4, complete: true })
      expect(find(migrated, 'mastery:crafting:41:v1')).toMatchObject({ done: 41, total: 41, complete: true })
      expect(find(migrated, 'mastery:skill:Mining:99:v1')).toMatchObject({ done: 99, total: 99, complete: true })
      expect(find(migrated, 'mastery:skill:Ranged:99:v1')).toMatchObject({ done: 22, total: 99, complete: false })
      expect(JSON.stringify(migrated)).toBe(before)
      expect(state).toEqual(original)
    }
  })

  it('feeds the existing pin resolver, duplicate prevention and three-pin limit without changing tracking storage', () => {
    const state = fresh()
    const craft = 'objective:mastery:crafting:41:v1'
    const mining = 'objective:mastery:skill:Mining:99:v1'
    const combat = 'objective:mastery:combat:22:v1'
    const pins = parsePins([craft, craft, mining, combat, 'objective:mastery:production:25:v1'])
    expect(pins).toEqual([craft, mining, combat])
    expect(togglePin(pins, 'objective:collection:first:v1')).toEqual(pins)
    expect(pinnedTargets(state, pins)[0]).toMatchObject({ kind: 'objective', objective: { done: 1, total: 41, complete: false } })
    state.xp.Crafting = 59_539
    const before = JSON.stringify(state)
    expect(pinnedTargets(JSON.parse(before), JSON.parse(JSON.stringify(pins)))[0]).toMatchObject({ kind: 'objective', objective: { done: 41, total: 41, complete: true } })
    expect(pinnedTargets(state, ['objective:mastery:crafting:41:v2', 'objective:mastery:skill:Future:99:v1'])).toEqual([
      { id: 'objective:mastery:crafting:41:v2', kind: 'unavailable' }, { id: 'objective:mastery:skill:Future:99:v1', kind: 'unavailable' },
    ])
    expect(JSON.stringify(state)).toBe(before)
  })
})
