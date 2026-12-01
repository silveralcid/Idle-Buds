/// <reference lib="dom" />
// The UI view models are imported unrendered; they reference `window` in an unrelated function.
import { describe, expect, it } from 'vitest'
import { NODES, PRODUCTION_SKILLS, RECIPES, SKILLS, UPGRADES, ZONES } from '../../src/data/catalog.ts'
import { addBud } from '../../src/game/breeding.ts'
import {
  advance, applyCommand, budLevelForXp, createPlayer, levelForXp, MAX_XP, RULES_VERSION, SAVE_VERSION, upgradeRequirement,
} from '../../src/game/index.ts'
import { migrateState, V3_NODE_AND_RECIPE_ACCESS, V3_UPGRADE_ACCESS } from '../../src/game/migrate.ts'
import type { GameCommand, GameState, ProductionSkill, Skill, Upgrade } from '../../src/game/types.ts'
import { productionOptions } from '../../src/ui/production-model.ts'
import { publicState } from '../../src/game/state.ts'
import { unmet, zoneRequirements } from '../../src/game/requirements.ts'
import { convertXp, levelOnCurve, XP_CURVE_V1, XP_CURVE_V2, xpForLevel } from '../../src/game/xp-curve.ts'

/** The shipped (v1/v2) threshold, written independently of the curve module. */
const shipped = (level: number, factor: number) => factor * (level - 1) * level
const levels = Array.from({ length: 99 }, (_, index) => index + 1)
const apply = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

function v2Player(seed = 'pacing'): GameState {
  const state = createPlayer('Tester', 0, seed)
  state.version = 2
  state.unlockedZones = ['earth', 'glassreach', 'hollowtide']
  return state
}
function addTestBud(state: GameState, xp: number) {
  addBud(state, 'pebbleback', { ivs: { attack: 0, health: 0, gather: 0, craft: 0 }, sex: 'Female', trait: 'Stalwart' })
  state.buds.at(-1)!.xp = xp
}

describe('versioned XP curve', () => {
  it('matches the shipped curve through level 10, strictly increases, and hits the exact level 99 thresholds', () => {
    for (const [track, factor] of [['tender', 8], ['bud', 10]] as const) {
      for (const level of levels) {
        if (level <= 10) expect(xpForLevel(level, track), `${track} ${level}`).toBe(shipped(level, factor))
        else expect(xpForLevel(level, track)).toBeGreaterThan(xpForLevel(level - 1, track))
        expect(xpForLevel(level, track, XP_CURVE_V1)).toBe(shipped(level, factor))
      }
    }
    expect(xpForLevel(99, 'tender')).toBe(5_967_588)
    expect(xpForLevel(99, 'bud')).toBe(7_459_485)
    expect(xpForLevel(99, 'bud')).toBeLessThan(MAX_XP)
    expect(MAX_XP).toBe(10_000_000)
  })

  it('maps every threshold to its level on both tracks', () => {
    for (const level of levels) {
      expect(levelForXp(xpForLevel(level, 'tender'))).toBe(level)
      expect(budLevelForXp(xpForLevel(level, 'bud'))).toBe(level)
      if (level > 1) {
        expect(levelForXp(xpForLevel(level, 'tender') - 1)).toBe(level - 1)
        expect(budLevelForXp(xpForLevel(level, 'bud') - 1)).toBe(level - 1)
      }
    }
    expect(levelForXp(MAX_XP)).toBe(99)
  })

  it('bumps the save version but not the battle-rules version', () => {
    // RULES_VERSION seeds battle RNG and keys ranked defenses; version 2 adds the C01 combat roles.
    expect([RULES_VERSION, SAVE_VERSION]).toEqual([2, 4])
    expect(createPlayer('Tester', 0, 'seed').version).toBe(4)
  })
})

describe('XP conversion', () => {
  it('is monotonic, never lowers a level, and caps at the new level 99 threshold', () => {
    for (const [factor, track] of [[8, 'tender'], [10, 'bud']] as const) {
      let last = -1
      for (let xp = 0; xp <= 120_000; xp += 37) {
        const converted = convertXp(xp, factor, XP_CURVE_V1, XP_CURVE_V2)
        expect(converted).toBeGreaterThanOrEqual(last)
        expect(levelOnCurve(converted, factor, XP_CURVE_V2)).toBeGreaterThanOrEqual(levelOnCurve(xp, factor, XP_CURVE_V1))
        last = converted
      }
      expect(convertXp(1_000_000, factor, XP_CURVE_V1, XP_CURVE_V2)).toBe(xpForLevel(99, track))
    }
  })

  it('keeps every level and its fraction within one XP on both tracks without uplift', () => {
    for (const [factor, track] of [[8, 'tender'], [10, 'bud']] as const) {
      for (const level of levels.slice(0, 98)) {
        const from = shipped(level, factor)
        const span = shipped(level + 1, factor) - from
        const toSpan = xpForLevel(level + 1, track) - xpForLevel(level, track)
        for (const offset of [0, 1, Math.floor(span / 3), Math.floor(span / 2), span - 1]) {
          const converted = convertXp(from + offset, factor, XP_CURVE_V1, XP_CURVE_V2)
          expect(levelOnCurve(converted, factor, XP_CURVE_V2), `${track} ${level}+${offset}`).toBe(level)
          const newOffset = converted - xpForLevel(level, track)
          expect(Math.abs(newOffset / toSpan - offset / span)).toBeLessThanOrEqual(1 / toSpan + 1e-12)
        }
      }
    }
  })

  it('drops the fraction of an uplifted skill and starts it at the new level', () => {
    expect(convertXp(shipped(3, 8) + 5, 8, XP_CURVE_V1, XP_CURVE_V2, 10)).toBe(xpForLevel(10, 'tender'))
    expect(convertXp(shipped(12, 8) + 5, 8, XP_CURVE_V1, XP_CURVE_V2, 10)).toBeGreaterThan(xpForLevel(12, 'tender'))
  })
})

describe('save migration 2 to 3', () => {
  it('converts every Tender skill and Bud across levels 1 to 99, and nothing else', () => {
    const state = v2Player()
    state.coins = 77
    state.inventory = { scrap: 3 }
    state.stats.gathered = 9
    state.upgrades = { tool: 2, worker: 2, storage: 3, remote: 0 } // no purchasable rank, so no access uplift
    for (const level of levels) addTestBud(state, shipped(level, 10) + Math.floor(level / 2))
    state.buds.forEach((bud, index) => { bud.technique = index % 2 ? 'Guard' : undefined; bud.bond = index % 4 })
    SKILLS.forEach((skill, index) => { state.xp[skill] = shipped(1 + index * 14, 8) + index })
    const migrated = migrateState(state)
    expect(migrated.version).toBe(4)
    state.buds.forEach((bud, index) => {
      expect(budLevelForXp(migrated.buds[index].xp)).toBe(levels[index])
      expect(migrated.buds[index]).toEqual({ ...bud, xp: migrated.buds[index].xp })
    })
    for (const skill of SKILLS) expect(levelForXp(migrated.xp[skill])).toBeGreaterThanOrEqual(levelOnCurve(state.xp[skill], 8, XP_CURVE_V1))
    expect({ ...migrated, xp: {}, buds: [], version: 0, speciesLog: {} }).toEqual({ ...state, xp: {}, buds: [], version: 0, speciesLog: {} })
  })

  it('maps capped old XP to the new level 99 thresholds', () => {
    const state = v2Player()
    for (const skill of SKILLS) state.xp[skill] = 1_000_000
    addTestBud(state, 1_000_000)
    const migrated = migrateState(state)
    for (const skill of SKILLS) expect(migrated.xp[skill]).toBe(5_967_588)
    expect(migrated.buds[0].xp).toBe(7_459_485)
  })

  it('migrates version 1 through 2 to 3 with the relay refund intact', () => {
    const state = v2Player()
    state.version = 1
    state.upgrades.remote = 1
    state.xp.Melee = shipped(20, 8) + 40
    Reflect.deleteProperty(state, 'pendingRewards')
    Reflect.deleteProperty(state, 'storageReservations')
    const migrated = migrateState(state)
    expect(migrated.version).toBe(4)
    expect(migrated.upgrades.remote).toBe(0)
    expect(migrated.coins).toBe(UPGRADES.remote.coins)
    expect(migrated.inventory.quartz).toBe(2)
    expect(levelForXp(migrated.xp.Melee)).toBe(20)
  })

  it('is idempotent, leaves the current version untouched, and rejects unknown versions', () => {
    const state = v2Player()
    state.xp.Mining = shipped(5, 8) + 3
    state.xp.Melee = shipped(30, 8) + 100
    addTestBud(state, 12_345)
    const once = migrateState(state)
    expect(migrateState(once)).toEqual(once)
    expect(migrateState(JSON.parse(JSON.stringify(once)))).toEqual(once)
    expect(() => migrateState({ ...state, version: 5 })).toThrow('Unsupported')
  })

  it('does not uplift combat skills', () => {
    const state = v2Player()
    for (const skill of ['Melee', 'Ranged', 'Resonance', 'Vitality'] as const) state.xp[skill] = shipped(5, 8) + 10
    const migrated = migrateState(state)
    for (const skill of ['Melee', 'Ranged', 'Resonance', 'Vitality'] as const) {
      expect(levelForXp(migrated.xp[skill])).toBe(5)
      expect(migrated.xp[skill]).toBe(convertXp(shipped(5, 8) + 10, 8, XP_CURVE_V1, XP_CURVE_V2))
    }
  })

  it('keeps old Mining 5 able to start tide-basalt, and old Crafting 3 able to craft prism-kit', () => {
    const state = v2Player()
    state.xp.Mining = shipped(5, 8)
    state.xp.Crafting = shipped(3, 8)
    state.inventory = { 'capture-kit': 1, quartz: 1, 'portal-compound': 1 }
    const migrated = migrateState(state)
    expect(levelForXp(migrated.xp.Mining)).toBe(22)
    expect(migrated.xp.Mining).toBe(xpForLevel(22, 'tender'))
    expect(apply(migrated, { type: 'startActivity', order: { kind: 'gather', nodeId: 'tide-basalt' } }).activities.tender.order)
      .toEqual({ kind: 'gather', nodeId: 'tide-basalt' })
    expect(apply(migrated, { type: 'startActivity', order: { kind: 'craft', recipeId: 'prism-kit' } }).activities.tender.order)
      .toEqual({ kind: 'craft', recipeId: 'prism-kit' })
    expect(levelForXp(migrated.xp.Crafting)).toBe(12) // old 3 also reached Prism Vest, which now needs 12
  })

  it('does not raise skills for content that needed no progress (old level-1 requirements)', () => {
    const migrated = migrateState(v2Player())
    for (const skill of PRODUCTION_SKILLS) expect(levelForXp(migrated.xp[skill]), skill).toBe(1)
  })

  it('preserves Tide Resonator access only when its blueprint was discovered', () => {
    const state = v2Player()
    state.xp.Crafting = shipped(5, 8)
    state.upgrades = { tool: 2, worker: 2, storage: 3, remote: 0 }
    expect(levelForXp(migrateState(state).xp.Crafting)).toBe(22) // Tide Kit, without the blueprint
    expect(levelForXp(migrateState({ ...state, discoveries: ['tide-resonator'] }).xp.Crafting)).toBe(25)
  })

  it('keeps the next upgrade rank purchasable for an old Crafting 3 with worker rank 1', () => {
    const state = v2Player()
    state.xp.Crafting = shipped(3, 8) + 4
    state.upgrades.worker = 1
    state.stats.catches = 1
    state.coins = 1_000
    state.inventory = { scrap: 20, 'portal-compound': 5 }
    const migrated = migrateState(state)
    expect(levelForXp(migrated.xp.Crafting)).toBe(14)
    expect(apply(migrated, { type: 'buyUpgrade', upgrade: 'worker' }).upgrades.worker).toBe(2)
    const spent = JSON.parse(JSON.stringify(state)) as GameState
    spent.upgrades.worker = 2 // nothing left to buy: only the recipe uplift (Prism Vest, 12) applies
    expect(levelForXp(migrateState(spent).xp.Crafting)).toBe(12)
  })

  it('reports no earned XP for a migration with no elapsed time', () => {
    const state = v2Player()
    state.xp.Mining = shipped(5, 8) + 3
    state.xp.Melee = shipped(30, 8) + 100
    addTestBud(state, 4_321)
    const { state: migrated, summary } = advance(state, state.lastAt)
    expect(migrated.version).toBe(4)
    expect(summary.xp).toEqual({})
    expect(summary.budXp).toEqual({})
  })

  it('keeps zones earned under version 2 rules', () => {
    const state = createPlayer('Tester', 0, 'zones')
    state.version = 2
    state.stats.zoneWins.earth = 5
    expect(migrateState(state).unlockedZones).toEqual(['earth', 'glassreach'])
  })
})

/** Node and recipe ids at save v3 (main 72859b8). Later additions are exempt from the level-1 rule; keep this list literal. */
const V3_CONTENT_IDS = [
  'earth-scrap', 'earth-fiber', 'earth-minnow', 'earth-greens', 'glass-quartz', 'glass-resin', 'glass-skater', 'glass-bloom', 'glass-scrap',
  'tide-basalt', 'tide-wood', 'tide-eel', 'tide-kelp', 'tide-greens', 'capture-kit', 'prism-kit', 'tide-kit', 'trail-stew', 'mirror-stew',
  'tide-stew', 'portal-compound', 'prism-compound', 'tide-compound', 'brood-tonic', 'scrap-blade', 'bolt-slinger', 'portal-tuner',
  'fiber-vest', 'prism-vest', 'tide-resonator',
]
const G04_CONTENT_IDS = ['mirror-sling', 'prism-cleaver', 'glass-carapace', 'tide-recurve', 'basalt-maul', 'tide-shell']

describe('frozen migration requirement maps', () => {
  it('end on the current catalog requirements so a later retune needs a new migration step', () => {
    const mapped = new Set<string>()
    for (const skill of PRODUCTION_SKILLS) {
      for (const [id, [before, after]] of Object.entries(V3_NODE_AND_RECIPE_ACCESS[skill])) {
        const content = NODES[id] ?? RECIPES[id]
        expect(content.skill, id).toBe(skill)
        expect(content.level, id).toBe(after)
        expect(before, id).toBeLessThan(after)
        mapped.add(id)
      }
    }
    for (const [id, content] of [...Object.entries(NODES), ...Object.entries(RECIPES)]) {
      expect([...V3_CONTENT_IDS, ...G04_CONTENT_IDS], `${id} is new content: list it deliberately`).toContain(id)
      if (V3_CONTENT_IDS.includes(id) && !mapped.has(id)) expect(content.level, `${id} changed without a migration entry`).toBe(1)
    }
    for (const [id, access] of Object.entries(V3_UPGRADE_ACCESS) as [Exclude<Upgrade, 'remote'>, typeof V3_UPGRADE_ACCESS['tool']][]) {
      expect(access.skill).toBe(UPGRADES[id].skill)
      expect(access.ranks.map(([, after]) => after)).toEqual(UPGRADES[id].levels)
    }
    expect(ZONES.glassreach.access).toMatchObject({ wins: 40, productionLevel: 10 })
    expect(ZONES.hollowtide.access).toMatchObject({ wins: 250, productionLevel: 22 })
  })

  it('has one level per upgrade rank', () => {
    for (const upgrade of Object.values(UPGRADES)) expect(upgrade.levels).toHaveLength(upgrade.maxLevel)
  })
})

/** Everything gated by a skill level, with the exact level it requires. */
interface Gate { label: string; skill: Skill; level: number; check: (state: GameState) => { accepted: boolean; shown: boolean } }

function gates(): Gate[] {
  const result: Gate[] = []
  for (const [id, node] of Object.entries(NODES)) {
    result.push({ label: `node ${id}`, skill: node.skill, level: node.level, check: (state) => {
      const base = { ...state, unlockedZones: ['earth', 'glassreach', 'hollowtide'] as GameState['unlockedZones'] }
      const option = productionOptions(publicState(base), node.skill).find((entry) => entry.key === id)
      const accepted = tryApply(base, { type: 'startActivity', order: { kind: 'gather', nodeId: id } })
      // The UI hides slower duplicate sources (glass-scrap); those are level 1 and follow the command.
      return { accepted, shown: option ? option.requirement === undefined : accepted }
    } })
  }
  for (const [id, recipe] of Object.entries(RECIPES)) {
    result.push({ label: `recipe ${id}`, skill: recipe.skill, level: recipe.level, check: (state) => {
      const base = { ...state, discoveries: ['tide-resonator'], inventory: Object.fromEntries(Object.keys(recipe.inputs).map((item) => [item, 9])) }
      const option = productionOptions(publicState(base), recipe.skill).find((entry) => entry.key === id)
      return { accepted: tryApply(base, { type: 'startActivity', order: { kind: 'craft', recipeId: id } }),
        shown: option !== undefined && option.requirement === undefined }
    } })
  }
  for (const [id, upgrade] of Object.entries(UPGRADES) as [Upgrade, typeof UPGRADES[Upgrade]][]) {
    if (id === 'remote') continue
    upgrade.levels.forEach((level, rank) => result.push({ label: `upgrade ${id} rank ${rank + 1}`, skill: upgrade.skill, level, check: (state) => {
      const base = structuredClone(state)
      base.upgrades[id] = rank
      base.stats.catches = 1
      base.coins = 100_000
      base.inventory = Object.fromEntries(Object.keys(upgrade.items).map((item) => [item, 999]))
      const need = upgradeRequirement(upgrade, rank)
      // The UI's requirement line and affordability use the same helper as the command.
      return { accepted: tryApply(base, { type: 'buyUpgrade', upgrade: id }),
        shown: levelForXp(base.xp[upgrade.skill]) >= need.level }
    } }))
  }
  return result
}

function tryApply(state: GameState, command: GameCommand): boolean {
  try { applyCommand(state, command, state.lastAt); return true } catch { return false }
}

describe('server, UI and lab agree on every requirement, before and after a reload', () => {
  it('rejects one level below and accepts at the requirement for every node, recipe and upgrade rank', () => {
    const all = gates()
    expect(all.length).toBeGreaterThan(30)
    for (const gate of all) {
      for (const reload of [false, true]) {
        const state = createPlayer('Tester', 0, 'agreement')
        const set = (level: number) => {
          const next = structuredClone(state)
          next.xp[gate.skill] = xpForLevel(level, 'tender')
          return reload ? migrateState(JSON.parse(JSON.stringify(next))) : next
        }
        if (gate.level > 1) {
          const below = gate.check(set(gate.level - 1))
          expect(below, `${gate.label} below${reload ? ' after reload' : ''}`).toEqual({ accepted: false, shown: false })
        }
        const at = gate.check(set(gate.level))
        expect(at, `${gate.label} at${reload ? ' after reload' : ''}`).toEqual({ accepted: true, shown: true })
      }
    }
  })

  it('shows the outpost requirement text for the next rank from the shared helper', () => {
    for (const [id, upgrade] of Object.entries(UPGRADES) as [Upgrade, typeof UPGRADES[Upgrade]][]) {
      if (id === 'remote') continue
      upgrade.levels.forEach((level, rank) => {
        const need = upgradeRequirement(upgrade, rank)
        expect(need.level).toBe(level)
        expect(need.coins).toBe(upgrade.coins * (rank + 1))
        for (const [item, amount] of Object.entries(upgrade.items)) expect(need.items[item]).toBe(amount * (rank + 1))
        const state = createPlayer('Tester', 0, 'upgrade')
        state.upgrades[id] = rank
        state.stats.catches = 1
        state.coins = 100_000
        state.inventory = Object.fromEntries(Object.keys(upgrade.items).map((item) => [item, 999]))
        state.xp[upgrade.skill] = xpForLevel(Math.max(1, level - 1), 'tender')
        if (level > 1) expect(() => applyCommand(state, { type: 'buyUpgrade', upgrade: id }, 0)).toThrow(`Requires ${upgrade.skill} level ${level}.`)
      })
    }
  })

  it('uses the same zone requirement constants for the command and the UI', () => {
    const state = createPlayer('Tester', 0, 'zone')
    const access = ZONES.glassreach.access!
    state.xp.Mining = xpForLevel(access.productionLevel - 1, 'tender')
    expect(unmet(zoneRequirements(publicState(state), 'glassreach'))?.label).toBe('Production Lv 10 or 40 Earth wins')
    expect(() => apply(state, { type: 'unlockZone', zoneId: 'glassreach' })).toThrow('Meet this portal’s combat or production requirement first.')
    state.xp.Mining = xpForLevel(access.productionLevel, 'tender')
    expect(unmet(zoneRequirements(publicState(state), 'glassreach'))).toBeUndefined()
    expect(apply(state, { type: 'unlockZone', zoneId: 'glassreach' }).unlockedZones).toContain('glassreach')
  })
})

describe('migration invariants for production access', () => {
  it('never leaves a skill below any node, recipe or rank requirement it satisfied before', () => {
    for (const discoveries of [[], ['tide-resonator']]) {
      for (const skill of PRODUCTION_SKILLS as readonly ProductionSkill[]) {
        for (const oldLevel of levels.slice(0, 30)) {
          const state = { ...v2Player(), discoveries }
          state.xp[skill] = shipped(oldLevel, 8)
          const migrated = migrateState(state)
          const newLevel = levelForXp(migrated.xp[skill])
          expect(newLevel).toBeGreaterThanOrEqual(oldLevel)
          for (const [id, [before, after]] of Object.entries(V3_NODE_AND_RECIPE_ACCESS[skill])) {
            // A blueprint recipe was only usable before if its discovery had been found.
            const usable = id !== 'tide-resonator' || discoveries.includes('tide-resonator')
            // Level-1 content needed no earned progress, so it does not raise a skill.
            if (usable && before > 1 && oldLevel >= before) expect(newLevel, `${skill} ${oldLevel} ${id}`).toBeGreaterThanOrEqual(after)
          }
        }
      }
    }
  })
})
