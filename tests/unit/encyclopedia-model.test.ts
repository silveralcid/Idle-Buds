import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/index.ts'
import { createPlayer, xpForLevel } from '../../src/game/index.ts'
import { encyclopediaDetail, encyclopediaEntries, searchEncyclopedia } from '../../src/ui/encyclopedia-model.ts'
import { abilityDescription } from '../../src/ui/ability-view.ts'
import { parsePreferences } from '../../src/ui/preferences.ts'
import { objectiveMilestones } from '../../src/ui/objectives-model.ts'

const player = () => createPlayer('Explorer', 0, 'encyclopedia')

describe('canonical encyclopedia', () => {
  it('covers the actual release catalogs and existing milestones with distinct stable references', () => {
    const state = player()
    const entries = encyclopediaEntries(state)
    const ids = (category: string) => entries.filter(value => value.category === category).map(value => value.id).sort()
    expect(ids('species')).toEqual(Object.keys(CATALOG.species).sort())
    expect(ids('item')).toEqual(Object.keys(CATALOG.items).sort())
    expect(ids('recipe')).toEqual(Object.keys(CATALOG.recipes).sort())
    expect(ids('equipment')).toEqual(Object.keys(CATALOG.gear).sort())
    expect(ids('skill')).toEqual([...CATALOG.skills].sort())
    expect(ids('affinity')).toEqual([...CATALOG.affinities].sort())
    expect(ids('ability')).toEqual(Object.keys(CATALOG.abilities).sort())
    expect(ids('zone')).toEqual(['earth', 'glassreach', 'hollowtide'])
    expect(ids('upgrade')).toEqual(['storage', 'tool', 'worker'])
    expect(ids('discovery')).toEqual(['tide-resonator'])
    expect(ids('clan')).toEqual(['bramble-bundle', 'capture-cache', 'field-rations'])
    expect(ids('challenge')).toEqual(['bramble-warden', 'prism-swarm', 'tide-leviathan'])
    expect(ids('node')).toHaveLength(12)
    expect(ids('milestone')).toEqual(objectiveMilestones(state).map(value => value.id).sort())
    expect(entries.filter(value => value.category !== 'milestone')).toHaveLength(118)
    expect(entries).toHaveLength(118 + objectiveMilestones(state).length)
    expect(new Set(entries.map(value => value.key)).size).toBe(entries.length)
  })

  it('matches names and canonical metadata across case and word order with category isolation', () => {
    const state = player()
    expect(searchEncyclopedia(state, '  KIT   capture ', 'recipe').results.map(value => value.key)).toEqual(['recipe/capture-kit', 'recipe/prism-kit', 'recipe/tide-kit'])
    expect(searchEncyclopedia(state, 'GATHERING GLASSREACH', 'node').results.map(value => value.key)).toEqual(['node/glass-resin', 'node/glass-quartz', 'node/glass-bloom', 'node/glass-skater'])
    expect(searchEncyclopedia(state, 'ＲＡＬＬＹ', 'ability').results[0].key).toBe('ability/rally')
    expect(searchEncyclopedia(state, 'capture kit', 'species').total).toBe(0)
    expect(searchEncyclopedia(state, 'does not exist').results).toEqual([])
  })

  it('bounds each page to 24 distinct entries and clamps stale or malformed page selections', () => {
    const state = player()
    const expectedTotal = 118 + objectiveMilestones(state).length
    const expectedPages = Math.ceil(expectedTotal / 24)
    const first = searchEncyclopedia(state, '')
    const next = searchEncyclopedia(state, '', 'all', 'all', 1)
    expect(first).toMatchObject({ total: expectedTotal, page: 0, pages: expectedPages })
    expect(first.results).toHaveLength(24)
    expect(next.results).toHaveLength(24)
    expect(next.results.every(value => !first.results.some(prior => prior.key === value.key))).toBe(true)
    expect(searchEncyclopedia(state, '', 'all', 'all', 999)).toMatchObject({ page: expectedPages - 1 })
    expect(searchEncyclopedia(state, '', 'all', 'all', 999).results).toHaveLength(expectedTotal - 24 * (expectedPages - 1))
    for (const page of [-1, NaN, Infinity, 0.5]) expect(searchEncyclopedia(state, '', 'all', 'all', page).page).toBe(0)
    expect(searchEncyclopedia(state, 'rally', 'ability', 'all', 5)).toMatchObject({ total: 1, page: 0, pages: 1 })
  })

  it('keeps unknown, inherited object keys and retired references unavailable', () => {
    for (const key of ['recipe/missing', 'recipe/__proto__', 'ability/constructor', 'upgrade/remote', 'node/glass-scrap', 'zone/no-zone', 'unknown/earth', 'recipe/capture-kit/extra', '']) {
      expect(encyclopediaDetail(player(), key)).toBeNull()
    }
  })

  it('separates recipe prerequisites, blueprint discovery and empty material stock', () => {
    const state = player()
    state.inventory = {}
    let recipe = encyclopediaDetail(state, 'recipe/tide-resonator')!
    expect(recipe).toMatchObject({ status: 'missing', statusLabel: 'Recipe prerequisites missing', recipeId: 'tide-resonator' })
    expect(recipe.requirements).toMatchObject([{ kind: 'level', met: false, level: 25, current: 1 }, { kind: 'discovery', met: false, discovery: 'tide-resonator' }])
    state.xp.Crafting = xpForLevel(25, 'tender')
    recipe = encyclopediaDetail(state, 'recipe/tide-resonator')!
    expect(recipe.requirements.map(value => value.met)).toEqual([true, false])
    state.discoveries.push('tide-resonator')
    expect(encyclopediaDetail(state, 'recipe/tide-resonator')).toMatchObject({ status: 'available', statusLabel: 'Recipe prerequisites met' })
    expect(encyclopediaDetail(state, 'item/capture-kit')).toMatchObject({ status: 'conditional', statusLabel: '0 owned · sources vary', requirements: [] })
  })

  it('uses canonical zone alternatives and preserves grandfathered unlocked access', () => {
    const state = player()
    const locked = encyclopediaDetail(state, 'zone/glassreach')!
    expect(locked.status).toBe('missing')
    expect(locked.requirements[1]).toMatchObject({ kind: 'anyOf', met: false, options: [{ kind: 'level', current: 1, level: 10, met: false }, { kind: 'wins', current: 0, amount: 40, met: false }] })
    state.stats.zoneWins.earth = 40
    expect(encyclopediaDetail(state, 'zone/glassreach')?.status).toBe('available')
    state.unlockedZones.push('glassreach')
    state.stats.zoneWins.earth = 0
    expect(encyclopediaDetail(state, 'zone/glassreach')).toMatchObject({ status: 'earned', statusLabel: 'Zone unlocked', requirements: [] })
    expect(encyclopediaDetail(state, 'node/glass-quartz')?.requirements).toMatchObject([{ met: false, level: 10 }, { met: true, zoneId: 'glassreach' }])
  })

  it('preserves a discovered blueprint independently from current zone and crafting requirements', () => {
    const state = player()
    expect(encyclopediaDetail(state, 'discovery/tide-resonator')?.status).toBe('missing')
    state.discoveries.push('tide-resonator')
    expect(encyclopediaDetail(state, 'discovery/tide-resonator')).toMatchObject({ status: 'earned', statusLabel: 'Blueprint discovered', requirements: [] })
    expect(encyclopediaDetail(state, 'recipe/tide-resonator')?.status).toBe('missing')
  })

  it('keeps species acquisition conditional and preserves discovery when no specimen is owned', () => {
    const state = player()
    state.inventory = { 'capture-kit': 1 }
    const availableAttempt = encyclopediaDetail(state, 'species/pebbleback')!
    expect(availableAttempt.status).toBe('conditional')
    expect(availableAttempt.conditions.every(value => value.met)).toBe(true)
    state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
    expect(encyclopediaDetail(state, 'species/pebbleback')?.conditions).toContainEqual(expect.objectContaining({ met: false, label: 'Set a capture rule that catches this species' }))
    state.speciesLog.pebbleback = { caught: 1, hatched: 0, received: 0, firstAt: 0 }
    expect(encyclopediaDetail(state, 'species/pebbleback')).toMatchObject({ status: 'earned', statusLabel: 'Discovered · 0 owned', conditions: [] })
    expect(encyclopediaDetail(state, 'milestone/collection:first:v1')).toMatchObject({ status: 'earned', statusLabel: 'Milestone complete' })
  })

  it('separates equipment skill eligibility from ownership and rolls', () => {
    const state = player()
    expect(encyclopediaDetail(state, 'equipment/tide-resonator')).toMatchObject({ status: 'missing', requirements: [{ skill: 'Resonance', level: 3, current: 1, met: false }] })
    state.xp.Resonance = xpForLevel(3, 'tender')
    const gear = encyclopediaDetail(state, 'equipment/tide-resonator')!
    expect(gear).toMatchObject({ status: 'available', statusLabel: 'Equip skill requirement met' })
    expect(gear.facts).toEqual(['0 actual instances owned', 'Definition bonus range before Crafting mastery: 3–5', 'Techniques: Strike, Mend'])
    expect(gear.related).toContainEqual({ href: '#encyclopedia/recipe/tide-resonator', label: 'Tide Resonator recipe and materials' })
    expect(gear.actions).toContainEqual({ href: '#crafting/tide-resonator', label: 'View current crafting odds' })
    expect(state.equipment).toEqual([])
  })

  it('retains first clears at time zero while explaining current attempt requirements', () => {
    const state = player()
    expect(encyclopediaDetail(state, 'challenge/bramble-warden')).toMatchObject({ status: 'missing', statusLabel: 'Attempt prerequisites missing' })
    state.challenges = { 'bramble-warden': { attempts: 2, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: false, waves: [] } } }
    const cleared = encyclopediaDetail(state, 'challenge/bramble-warden')!
    expect(cleared).toMatchObject({ status: 'earned', statusLabel: 'First clear earned' })
    expect(cleared.requirements.filter(value => !value.met).map(value => value.label)).toEqual(['Add a Bud to your formation', 'Ready in 30m 0s'])
    expect(cleared.related).toContainEqual({ href: '#encyclopedia/item/portal-compound', label: 'First clear, one time: Portal Compound ×6' })
    expect(cleared.related).toContainEqual({ href: '#encyclopedia/item/portal-dust', label: 'Repeat clear: Portal Dust ×2' })
    expect(searchEncyclopedia(state, 'bramble warden', 'challenge', 'earned').total).toBe(1)
  })

  it('uses the next upgrade rank and never removes a previously earned rank', () => {
    const state = player()
    state.upgrades.storage = 1
    const upgrade = encyclopediaDetail(state, 'upgrade/storage')!
    expect(upgrade.facts).toEqual(['Owned rank 1/3'])
    expect(upgrade.requirements).toMatchObject([{ skill: 'Woodcutting', level: 8, met: false }, { itemId: 'fiber', amount: 10 }, { itemId: 'scrap', amount: 6 }, { kind: 'coins', amount: 40 }])
    state.upgrades.storage = 3
    expect(encyclopediaDetail(state, 'upgrade/storage')).toMatchObject({ status: 'earned', statusLabel: 'Fully upgraded', requirements: [] })
  })

  it('distinguishes unknown clan state from an actual active contribution goal', () => {
    const state = player()
    expect(encyclopediaDetail(state, 'clan/bramble-bundle')).toMatchObject({ status: 'unknown', statusLabel: 'Current clan state unknown' })
    expect(encyclopediaDetail(state, 'clan/bramble-bundle', { clan: null })).toMatchObject({ status: 'conditional', statusLabel: 'Depends on the active clan goal' })
    const world = { clan: { name: 'Explorers', goal: { id: 'bramble-bundle', name: 'Bramble Bundle', itemId: 'fiber', target: 40 }, progress: 7, completed: 0, contributed: 2, stageContributed: 2, bonus: false, history: [] } }
    const active = encyclopediaDetail(state, 'clan/bramble-bundle', world)!
    expect(active.statusLabel).toBe('Current clan goal')
    expect(active.facts).toContain('7/40 current clan progress')
  })

  it('recomputes changed progress and inventory without mutating any player state', () => {
    const state = player()
    const before = structuredClone(state)
    const entries = encyclopediaEntries(state)
    const keys = new Set(entries.map(value => value.key))
    for (const selected of entries) {
      const detail = encyclopediaDetail(state, selected.key)!
      expect(detail).not.toBeNull()
      for (const related of detail.related) expect(keys.has(related.href.slice('#encyclopedia/'.length)), related.href).toBe(true)
    }
    searchEncyclopedia(state, 'crafting', 'all', 'missing')
    expect(state).toEqual(before)
    state.inventory.scrap = 5
    expect(encyclopediaDetail(state, 'item/scrap')).toMatchObject({ status: 'available', statusLabel: '5 owned · sources vary' })
    state.xp.Crafting = xpForLevel(25, 'tender')
    expect(encyclopediaDetail(state, 'skill/Crafting')?.statusLabel).toBe('Current Lv 25')
  })

  it('appends the new navigation entry to older account preferences without resetting order', () => {
    const previous = { entries: { account: ['buds', 'inventory', 'overview', 'formation', 'nursery', 'statistics', 'journal'] }, pins: ['objective:collection:first:v1'] }
    const parsed = parsePreferences(JSON.stringify(previous))
    expect(parsed.entries.account).toEqual([...previous.entries.account, 'encyclopedia'])
    expect(parsed.pins).toEqual(previous.pins)
    expect(parsePreferences(JSON.stringify(parsed)).entries.account.filter(value => value === 'encyclopedia')).toHaveLength(1)
  })
})

describe('current signature ability descriptions', () => {
  it.each([
    ['rally', 'At the start of battle, every other Bud on its team with the same affinity gains +2 attack.'],
    ['bulwark', 'When it first enters the frontline, it gains 4 Guard.'],
    ['pierce', 'Its first attack ignores the enemy Guard, which stays up.'],
    ['second-wind', 'Once, when a hit leaves it at half health or less, it heals 6 health.'],
    ['avenge', 'When an ally Bud is defeated, it gains +4 attack (up to twice).'],
    ['last-gift', 'When defeated, the next unit on its team gains +6 health and heals 6.'],
  ] as const)('renders %s using the current magnitude and unchanged activation limit', (id, expected) => {
    expect(abilityDescription(id)).toBe(expected)
    expect(encyclopediaDetail(player(), `ability/${id}`)?.summary).toBe(expected)
  })
})
