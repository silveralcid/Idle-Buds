/// <reference lib="dom" />
// The UI view models are imported unrendered; they reference `window` in an unrelated function.
import { describe, expect, it } from 'vitest'
import { CATALOG, GEAR_DEFINITIONS, ITEM_DEFINITIONS, NODES, RECIPES, SPECIES, UPGRADES, ZONES } from '../../src/data/catalog.ts'
import { isRedundantNode, itemSources, itemUses } from '../../src/data/item-index.ts'
import { advance, applyCommand, createPlayer, publicState, RuleError } from '../../src/game/index.ts'
import type { GameCommand, GameState, ProductionSkill, Upgrade, ZoneId } from '../../src/game/types.ts'
import { techniqueRequirements, unmet, upgradeRequirements, workRequirements, zoneRequirements } from '../../src/game/requirements.ts'
import type { Requirement } from '../../src/game/requirements.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { eventRandom } from '../../src/game/random.ts'
import { journeyActions } from '../../tools/lab/journey-policy.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { nextGoals, openingGuide, sourceViews, useViews } from '../../src/ui/goals-model.ts'

const seed = 'idle-buds-goals'
const fresh = () => createPlayer('Goals', 0, seed)

/** Plays the public-view policy on the pure engine for a mid-game state (as in lab-journeys). */
function earnedState(minutes: number): GameState {
  let state = createPlayer('Goals Journey', 0, seed)
  for (let at = 0; at <= minutes * 60_000; at += 30_000) {
    if (at > 0) state = advance(state, at).state
    for (const command of journeyActions(publicState(state)).commands) {
      try { state = applyCommand(state, command, at).state } catch (failure) { if (!(failure instanceof RuleError)) throw failure }
    }
  }
  return state
}

function legalStates(): [string, GameState][] {
  const poor = progressedFixture('Poor', 0)
  poor.coins = 0
  poor.inventory = {}
  const novice = progressedFixture('Novice', 0)
  for (const skill of Object.keys(novice.xp) as (keyof typeof novice.xp)[]) novice.xp[skill] = xpForLevel(2, 'tender')
  novice.unlockedZones = ['earth']
  novice.discoveries = []
  novice.stats.zoneWins = { earth: 0, glassreach: 0, hollowtide: 0 }
  return [
    ['fresh', fresh()],
    ...[0, 3, 15, 45, 240].map((minutes): [string, GameState] => [`journey ${minutes}m`, earnedState(minutes)]),
    ['progressed', progressedFixture('Progressed', 0)], ['progressed without coins or items', poor], ['progressed novice', novice],
  ]
}

/** Runs a command on a clone and returns the RuleError message, or null on success. */
function attempt(state: GameState, command: GameCommand): string | null {
  try { applyCommand(structuredClone(state), command, state.lastAt); return null } catch (failure) {
    if (failure instanceof RuleError) return failure.message
    throw failure
  }
}

/** Requirements are read from the same state the command sees: the one advanced to the command time. */
function agree(label: string, state: GameState, requirements: (view: ReturnType<typeof publicState>) => Requirement[], command: GameCommand) {
  const missing = unmet(requirements(publicState(advance(structuredClone(state), state.lastAt).state)))
  expect(attempt(state, command), label).toBe(missing?.message ?? null)
}

describe('requirements agree with commands', () => {
  for (const [name, state] of legalStates()) {
    it(`for every upgrade, node, recipe and zone: ${name}`, () => {
      for (const id of Object.keys(UPGRADES).filter((entry) => entry !== 'remote') as Upgrade[]) {
        agree(`upgrade ${id}`, state, (view) => upgradeRequirements(view, id), { type: 'buyUpgrade', upgrade: id })
      }
      for (const nodeId of Object.keys(NODES)) {
        agree(`node ${nodeId}`, state, (view) => workRequirements(view, { kind: 'gather', nodeId }), { type: 'startActivity', order: { kind: 'gather', nodeId } })
      }
      for (const recipeId of Object.keys(RECIPES)) {
        agree(`recipe ${recipeId}`, state, (view) => workRequirements(view, { kind: 'craft', recipeId }), { type: 'startActivity', order: { kind: 'craft', recipeId } })
      }
      for (const zoneId of Object.keys(ZONES) as ZoneId[]) {
        agree(`zone ${zoneId}`, state, (view) => zoneRequirements(view, zoneId), { type: 'unlockZone', zoneId })
      }
    })

    it(`teaching a technique follows techniqueRequirements: ${name}`, () => {
      const bare = structuredClone(state)
      bare.activities = {}
      bare.breeding = null
      for (const bud of bare.buds) {
        const technique = SPECIES[bud.speciesId].techniques[0]
        const requirements = techniqueRequirements(publicState(bare), bud)
        const failure = attempt(bare, { type: 'teachBud', budId: bud.id, technique })
        if (unmet(requirements)) expect(failure).toBe(unmet(requirements)!.message)
        else expect(failure).not.toBe(requirements[0].message)
      }
    })
  }

  it('reports a maxed upgrade as a single limit requirement', () => {
    const state = progressedFixture('Maxed', 0)
    state.upgrades.tool = UPGRADES.tool.maxLevel
    expect(upgradeRequirements(publicState(state), 'tool')).toEqual([{ kind: 'limit', met: false, label: 'Fully upgraded', message: 'This upgrade is at its limit.' }])
  })

  it('names the best Bud level and gives zone access as an anyOf of level or wins', () => {
    const state = fresh()
    expect(techniqueRequirements(publicState(state)).map((entry) => [entry.kind, entry.current])).toEqual([['budLevel', 0], ['level', 1]])
    const [access, either] = zoneRequirements(publicState(state), 'glassreach')
    expect([access.met, either.met, either.label]).toEqual([true, false, 'Production Lv 10 or 40 Earth wins'])
    expect(either.options?.map((option) => option.kind)).toEqual(['level', 'wins'])
  })
})

/** HEAD (4f1b0b8) message literals, written independently of requirements.ts, for states that fail several checks at once. */
describe('command messages and check order are pinned', () => {
  const withBud = (speciesId: string) => {
    const state = fresh()
    addBud(state, speciesId, rollGenetics(SPECIES[speciesId], eventRandom(state, `pin-${speciesId}`)))
    return state
  }
  const cases: [string, () => GameState, (state: GameState) => GameCommand, string][] = [
    ['maxed upgrade before everything else', () => { const s = fresh(); s.upgrades.tool = UPGRADES.tool.maxLevel; return s }, () => ({ type: 'buyUpgrade', upgrade: 'tool' }), 'This upgrade is at its limit.'],
    ['first catch before level, items and coins', fresh, () => ({ type: 'buyUpgrade', upgrade: 'worker' }), 'Earn your first capture to unlock Bud work.'],
    ['upgrade level before items and coins', fresh, () => ({ type: 'buyUpgrade', upgrade: 'storage' }), 'Requires Woodcutting level 2.'],
    ['upgrade items before coins', () => { const s = fresh(); s.xp.Woodcutting = xpForLevel(2, 'tender'); return s }, () => ({ type: 'buyUpgrade', upgrade: 'storage' }), 'Missing required upgrade materials.'],
    ['upgrade coins last', () => { const s = fresh(); s.xp.Woodcutting = xpForLevel(2, 'tender'); s.inventory = { fiber: 5, scrap: 3 }; return s }, () => ({ type: 'buyUpgrade', upgrade: 'storage' }), 'You need more coins.'],
    ['node level before zone', fresh, () => ({ type: 'startActivity', order: { kind: 'gather', nodeId: 'tide-basalt' } }), 'Requires Mining level 22.'],
    ['recipe level before discovery', fresh, () => ({ type: 'startActivity', order: { kind: 'craft', recipeId: 'tide-resonator' } }), 'Requires Crafting level 25.'],
    ['missing blueprint', () => { const s = fresh(); s.xp.Crafting = xpForLevel(25, 'tender'); return s }, () => ({ type: 'startActivity', order: { kind: 'craft', recipeId: 'tide-resonator' } }), 'Discover this recipe before crafting it.'],
    ['Bud: skill level before aptitude', () => withBud('pebbleback'), (s) => ({ type: 'startActivity', workerId: s.buds[0].id, order: { kind: 'gather', nodeId: 'glass-resin' } }), 'Requires Woodcutting level 10.'],
    ['Bud: aptitude before zone', () => { const s = withBud('pebbleback'); s.xp.Woodcutting = xpForLevel(22, 'tender'); s.unlockedZones = ['earth']; s.stats.zoneWins.earth = 0; return s },
      (s) => ({ type: 'startActivity', workerId: s.buds[0].id, order: { kind: 'gather', nodeId: 'tide-wood' } }), 'This Bud lacks the required work aptitude.'],
    ['teaching needs Bud and Vitality levels', () => withBud('pebbleback'), (s) => ({ type: 'teachBud', budId: s.buds[0].id, technique: 'Strike' }), 'Requires a level 2 Bud and Vitality level 2.'],
    ['equipping needs the gear skill level', () => { const s = fresh(); s.equipment = [{ id: 'gear-pin', definitionId: 'tide-resonator', slot: 'weapon', bonus: 3, technique: 'Strike' }]; return s },
      () => ({ type: 'equip', slot: 'weapon', gearId: 'gear-pin' }), 'Requires Resonance level 3.'],
  ]
  for (const [name, build, command, message] of cases) {
    it(name, () => {
      const state = build()
      expect(attempt(state, command(state))).toBe(message)
    })
  }
})

describe('item index', () => {
  it('lists Scrap from its canonical node only, and what consumes it', () => {
    const sources = itemSources('scrap')
    expect(sources).toEqual([expect.objectContaining({ kind: 'node', nodeId: 'earth-scrap' })])
    expect(isRedundantNode('glass-scrap')).toBe(true)
    const uses = itemUses('scrap')
    for (const recipeId of ['capture-kit', 'scrap-blade', 'bolt-slinger', 'portal-tuner', 'fiber-vest', 'tide-resonator']) {
      expect(uses).toContainEqual(expect.objectContaining({ kind: 'recipe', recipeId }))
    }
    for (const upgrade of ['tool', 'worker', 'storage']) expect(uses).toContainEqual(expect.objectContaining({ kind: 'upgrade', upgrade }))
    expect(uses.some((use) => use.kind === 'upgrade' && use.upgrade === 'remote')).toBe(false)
  })

  it('knows non-recipe grants, gear recipes, capture, food and breeding uses', () => {
    expect(itemSources('portal-dust').map((source) => source.kind)).toEqual(['gatherBonus', 'patrolWin', 'challenge'])
    expect(itemSources('tide-resonator')).toEqual([expect.objectContaining({ kind: 'recipe', recipeId: 'tide-resonator', discovery: 'tide-resonator' })])
    expect(itemUses('prism-kit')).toContainEqual({ kind: 'capture', bonus: 22 })
    expect(itemUses('trail-stew')).toContainEqual(expect.objectContaining({ kind: 'food' }))
    expect(itemUses('brood-tonic')).toContainEqual({ kind: 'breeding' })
  })

  it('derives from the catalog it is given, never a second list', () => {
    const catalog = structuredClone(CATALOG)
    ;(catalog.recipes as Record<string, typeof RECIPES[string]>)['test-recipe'] = { name: 'Test', skill: 'Crafting', level: 1, durationMs: 1, xp: 1, inputs: { scrap: 1 }, output: { itemId: 'capture-kit', quantity: 1 } }
    expect(itemUses('scrap', catalog)).toContainEqual(expect.objectContaining({ kind: 'recipe', recipeId: 'test-recipe' }))
    expect(itemUses('scrap')).not.toContainEqual(expect.objectContaining({ recipeId: 'test-recipe' }))
  })
})

describe('source and use views', () => {
  it('gives every item and gear definition a way to get it', () => {
    const view = publicState(fresh())
    for (const id of [...Object.keys(ITEM_DEFINITIONS), ...Object.keys(GEAR_DEFINITIONS)]) {
      const views = sourceViews(view, id)
      expect(views.length, id).toBeGreaterThanOrEqual(1)
      expect(views.some((entry) => entry.href !== '#market'), id).toBe(true)
      expect(views.at(-1)).toEqual({ label: 'Market', href: '#market', available: false, detail: 'Purchase · Player-dependent supply', requirement: 'Listings, stock and prices depend on other players' })
    }
  })

  it('shows what blocks a source and clears it as the player progresses', () => {
    const early = sourceViews(publicState(fresh()), 'quartz')
    expect(early.find((entry) => entry.href === '#mining/glass-quartz')).toEqual(expect.objectContaining({ available: false, requirement: 'Mining Lv 10' }))
    expect(early.at(-1)?.label).toBe('Market')
    const late = sourceViews(publicState(progressedFixture('Late', 0)), 'quartz')
    expect(late.find((entry) => entry.href === '#mining/glass-quartz')?.available).toBe(true)
    expect(late.find((entry) => entry.label === 'Prism Swarm · Repeat clears')).toEqual(expect.objectContaining({ available: false, requirement: 'Clear once before repeat rewards become available' }))
  })

  it('links uses back to the crafting and inventory views', () => {
    const views = useViews(publicState(fresh()), 'scrap')
    expect(views).toContainEqual({ label: 'Capture Kit', href: '#crafting/capture-kit', detail: '×3 · Crafting Lv 1' })
    expect(views).toContainEqual({ label: 'Storage Racks', href: '#inventory/upgrades', detail: 'Permanent upgrade' })
    expect(useViews(publicState(fresh()), 'capture-kit')).toContainEqual({ label: 'Capture device', href: '#combat', detail: 'Basic capture' })
  })
})

describe('opening guide', () => {
  const firstOpen = (state: GameState) => openingGuide(publicState(state)).findIndex((step) => !step.done)

  it('is completed only by the item each step names', () => {
    const state = fresh()
    expect(firstOpen(state)).toBe(0)
    Object.assign(state.inventory, { fiber: 5, 'trail-stew': 1 })
    state.stats.gathered = 5
    state.stats.crafted = 1
    expect(firstOpen(state)).toBe(0)
    state.inventory.scrap = 3
    expect(firstOpen(state)).toBe(1)
    state.inventory['capture-kit'] = 1
    expect(firstOpen(state)).toBe(2)
  })

  it('returns to the first step after a failed capture leaves no kit and no Scrap', () => {
    const state = fresh()
    state.inventory = {}
    state.stats.gathered = 3
    state.stats.crafted = 1
    state.stats.battles = 1
    expect(firstOpen(state)).toBe(0)
    expect(openingGuide(publicState(state))[0]).toEqual(expect.objectContaining({ href: '#mining/earth-scrap', detail: 'Collect 3 Scrap.' }))
  })
})

describe('next goals', () => {
  const ids = (state: GameState, limit = 6) => nextGoals(publicState(state), limit).map((goal) => goal.id)

  it('is deterministic, bounded, non-empty and survives a save reload', () => {
    for (const [name, state] of [['fresh', fresh()], ['journey', earnedState(15)], ['progressed', progressedFixture('P', 0)]] as const) {
      const view = publicState(state)
      const goals = nextGoals(view)
      expect(goals.length, name).toBeGreaterThan(0)
      expect(goals.length).toBeLessThanOrEqual(3)
      expect(nextGoals(view)).toEqual(goals)
      expect(nextGoals(JSON.parse(JSON.stringify(view)))).toEqual(goals)
      expect(nextGoals(view, 1)).toHaveLength(1)
    }
  })

  it('puts ready goals first and names exactly what is missing with a link', () => {
    const state = fresh()
    const goals = nextGoals(publicState(state), 6)
    const upgrade = goals.find((goal) => goal.id === 'upgrade:tool:1')!
    expect(upgrade.ready).toBe(false)
    expect(upgrade.requirements.map((entry) => entry.label)).toEqual(['Mining Lv 2 (now 1)', 'Scrap 0/4', 'Fiber 0/2', '0/15 coins'])
    expect(upgrade.requirements[1].link).toEqual({ href: '#mining/earth-scrap', label: 'Mining · Salvage Verge' })
    expect(upgrade.requirements[3].link).toEqual({ href: '#market', label: 'Market' })
    expect(goals.find((goal) => goal.id.startsWith('zone:'))?.requirements.map((entry) => entry.label)).toEqual(
      ['Earth access', 'Production Lv 10 or 40 Earth wins', 'Production Lv 10 (now 1)', '0/40 Earth wins'])
    state.xp.Mining = xpForLevel(2, 'tender')
    Object.assign(state, { coins: 15, inventory: { scrap: 4, fiber: 2 } })
    const ready = nextGoals(publicState(state), 6)
    expect(ready[0]).toEqual(expect.objectContaining({ id: 'upgrade:tool:1', ready: true }))
  })

  it('updates after an upgrade, an inventory change, a finished craft and a level-up', () => {
    const state = fresh()
    state.xp.Mining = xpForLevel(2, 'tender')
    Object.assign(state, { coins: 15, inventory: { scrap: 4, fiber: 2 } })
    expect(ids(state)).toContain('upgrade:tool:1')
    const bought = applyCommand(state, { type: 'buyUpgrade', upgrade: 'tool' }, 0).state
    expect(ids(bought)).not.toContain('upgrade:tool:1')

    const before = fresh()
    const base = JSON.stringify(nextGoals(publicState(before), 6))
    before.inventory = { scrap: 3 }
    const stocked = JSON.stringify(nextGoals(publicState(before), 6))
    expect(stocked).not.toBe(base)
    expect(stocked).toContain('Scrap 3/')
    const started = applyCommand(before, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit' } }, 0).state
    const crafted = advance(started, 6_000).state
    expect(crafted.inventory['capture-kit']).toBe(1)
    expect(JSON.stringify(nextGoals(publicState(crafted), 6))).toContain('Scrap 0/')
    expect(openingGuide(publicState(crafted))[1].done).toBe(true)

    const leveled = fresh()
    const level = (skill: ProductionSkill, state: GameState) => ids(state).filter((id) => id.startsWith(`unlock:${skill}`))
    expect(level('Crafting', leveled)).toEqual(['unlock:Crafting:2'])
    leveled.xp.Crafting = xpForLevel(2, 'tender')
    expect(level('Crafting', leveled)).toEqual(['unlock:Crafting:3'])
  })

  it('suggests the blueprint only once its recipe level is reached and breeding only for a pair', () => {
    const state = progressedFixture('Blueprint', 0)
    state.discoveries = []
    expect(nextGoals(publicState(state), 6).find((goal) => goal.id === 'discover:tide-resonator')?.requirements.map((entry) => entry.label))
      .toEqual(['Crafting Lv 25 (now 25)', 'Win a Hollowtide patrol'])
    const goals = nextGoals(publicState(state), 6)
    const breeding = goals.find((goal) => goal.id === 'breeding')!
    expect(breeding.ready).toBe(true)
    state.buds = state.buds.slice(0, 1)
    expect(ids(state)).not.toContain('breeding')
  })
})
