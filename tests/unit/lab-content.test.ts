import { describe, expect, it } from 'vitest'
import { currentCatalog, validateContent } from '../../tools/lab/content.ts'

describe('catalog qualification', () => {
  it('qualifies current material references and labels its limits', () => {
    const report = validateContent()
    expect(report.errors).toEqual([])
    expect(report.status).toBe('passed')
    expect(report.reachableItems).toContain('tide-kit')
    expect(report.reachableZones).toEqual(['earth', 'glassreach', 'hollowtide'])
    expect(report.scope).toContain('Does not prove playable unlocks')
  })

  it('detects an unknown ingredient and a closed material dependency', () => {
    const broken = structuredClone(currentCatalog)
    broken.recipes['capture-kit'].inputs = { missing: 1 }
    broken.recipes['portal-compound'].inputs = { 'prism-compound': 1 }
    // Remove external compound rewards so this fixture actually is a closed material cycle.
    broken.challenges = {}
    const report = validateContent(broken)
    expect(report.status).toBe('failed')
    expect(report.errors).toContainEqual(expect.objectContaining({ code: 'unknown_item', path: 'recipes.capture-kit.inputs.missing' }))
    expect(report.errors).toContainEqual(expect.objectContaining({ code: 'unreachable_material', path: 'recipes.portal-compound.inputs.prism-compound' }))
  })

  it('detects an unreachable zone cycle and invalid timing', () => {
    const broken = structuredClone(currentCatalog)
    broken.zones.glassreach.access!.previous = 'hollowtide'
    broken.nodes['earth-scrap'].durationMs = 0
    const report = validateContent(broken)
    expect(report.errors.filter(error => error.code === 'unreachable_zone')).toHaveLength(2)
    expect(report.errors).toContainEqual(expect.objectContaining({ code: 'invalid_node_values' }))
  })
})


/** Allows intentionally malformed runtime fixtures without weakening the production catalog types. */
function invalidAt(path: string[], value: unknown) {
  const catalog = structuredClone(currentCatalog)
  let target: Record<string, unknown> = catalog
  for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>
  target[path[path.length - 1]] = value
  return catalog
}

describe('authoring defects', () => {
  it.each([
    { name: 'missing signature', at: ['species', 'pebbleback', 'signature'], value: undefined, code: 'unknown_signature', path: 'species.pebbleback.signature' },
    { name: 'unknown signature', at: ['species', 'pebbleback', 'signature'], value: 'teleport', code: 'unknown_signature', path: 'species.pebbleback.signature' },
    { name: 'negative food duration', at: ['food', 'trail-stew'], value: -1, code: 'invalid_food_duration', path: 'food.trail-stew' },
    { name: 'missing item name', at: ['items', 'scrap', 'name'], value: '', code: 'missing_text', path: 'items.scrap.name' },
    { name: 'impossible item tier', at: ['items', 'scrap', 'tier'], value: 4, code: 'invalid_tier', path: 'items.scrap' },
    { name: 'unknown aptitude', at: ['species', 'pebbleback', 'aptitudes'], value: ['Flying'], code: 'unknown_skill', path: 'species.pebbleback' },
    { name: 'unknown species technique', at: ['species', 'pebbleback', 'ability'], value: 'Teleport', code: 'unknown_technique', path: 'species.pebbleback.ability' },
    { name: 'empty teachable techniques', at: ['species', 'pebbleback', 'techniques'], value: [], code: 'unknown_technique', path: 'species.pebbleback.techniques' },
    { name: 'missing breeding group', at: ['species', 'pebbleback', 'breedingGroup'], value: undefined, code: 'missing_text', path: 'species.pebbleback.breedingGroup' },
    { name: 'negative capture penalty', at: ['species', 'pebbleback', 'capturePenalty'], value: -1, code: 'invalid_capture_penalty', path: 'species.pebbleback' },
    { name: 'duplicate species ID', at: ['species', 'pebbleback', 'id'], value: 'coilbit', code: 'duplicate_id', path: 'species' },
    { name: 'duplicate affinity', at: ['affinities'], value: ['Core', 'Core', 'Bloom', 'Echo'], code: 'duplicate_id', path: 'affinities' },
    { name: 'unknown skill registry value', at: ['productionSkills', '0'], value: 'Flying', code: 'invalid_registry', path: 'productionSkills' },
    { name: 'production skill on gear', at: ['gear', 'scrap-blade', 'skill'], value: 'Mining', code: 'unknown_skill', path: 'gear.scrap-blade' },
    { name: 'unattainable gear level', at: ['gear', 'scrap-blade', 'level'], value: 100, code: 'invalid_gear_values', path: 'gear.scrap-blade' },
    { name: 'unattainable node level', at: ['nodes', 'earth-scrap', 'level'], value: 100, code: 'invalid_node_values', path: 'nodes.earth-scrap' },
    { name: 'unattainable recipe level', at: ['recipes', 'capture-kit', 'level'], value: 100, code: 'invalid_recipe_values', path: 'recipes.capture-kit' },
    { name: 'unknown recipe discovery', at: ['recipes', 'capture-kit', 'discovery'], value: 'missing', code: 'unknown_discovery', path: 'recipes.capture-kit' },
    { name: 'ambiguous recipe output', at: ['recipes', 'capture-kit', 'output'], value: { itemId: 'capture-kit', quantity: 1, gearId: 'scrap-blade' }, code: 'invalid_recipe_output', path: 'recipes.capture-kit.output' },
    { name: 'unknown upgrade skill', at: ['upgrades', 'tool', 'skill'], value: 'Melee', code: 'unknown_skill', path: 'upgrades.tool' },
    { name: 'unattainable upgrade level', at: ['upgrades', 'tool', 'levels'], value: [2, 100], code: 'invalid_upgrade_levels', path: 'upgrades.tool.levels' },
    { name: 'negative zone win requirement', at: ['zones', 'glassreach', 'access', 'wins'], value: -1, code: 'invalid_zone_access', path: 'zones.glassreach.access' },
    { name: 'negative capture bonus', at: ['captureItems', 'capture-kit'], value: -1, code: 'invalid_capture_bonus', path: 'captureItems.capture-kit' },
    { name: 'invalid bonus chance', at: ['gatherBonus', 'chance'], value: 1.1, code: 'invalid_drop_chance', path: 'gatherBonus' },
    { name: 'zero patrol reward', at: ['patrolWin', 'quantityPerTier'], value: 0, code: 'invalid_quantity', path: 'patrolWin.quantityPerTier' },
    { name: 'negative ability amount', at: ['abilities', 'bulwark', 'amount'], value: -1, code: 'invalid_ability_values', path: 'abilities.bulwark' },
    { name: 'unknown ability trigger', at: ['abilities', 'bulwark', 'trigger'], value: 'on click', code: 'invalid_ability_trigger', path: 'abilities.bulwark' },
    { name: 'unknown challenge species', at: ['challenges', 'bramble-warden', 'waves'], value: [['missing']], code: 'unknown_species', path: 'challenges.bramble-warden.waves.0' },
    { name: 'missing challenge commander', at: ['challenges', 'bramble-warden', 'waves'], value: [[]], code: 'invalid_wave_size', path: 'challenges.bramble-warden.waves.0' },
    { name: 'empty challenge', at: ['challenges', 'bramble-warden', 'waves'], value: [], code: 'empty_challenge', path: 'challenges.bramble-warden' },
    { name: 'unknown challenge zone', at: ['challenges', 'bramble-warden', 'zoneId'], value: 'missing', code: 'unknown_zone', path: 'challenges.bramble-warden' },
    { name: 'nonfinite foe scale', at: ['challenges', 'bramble-warden', 'foeScale', 'attack'], value: Infinity, code: 'invalid_foe_scale', path: 'challenges.bramble-warden.foeScale' },
    { name: 'unknown challenge reward', at: ['challenges', 'bramble-warden', 'firstClear', 'items'], value: { missing: 1 }, code: 'unknown_item', path: 'challenges.bramble-warden.firstClear.items.missing' },
    { name: 'negative challenge reward', at: ['challenges', 'bramble-warden', 'repeat', 'items'], value: { 'portal-dust': -1 }, code: 'invalid_quantity', path: 'challenges.bramble-warden.repeat.items.portal-dust' },
    { name: 'unknown reward gear', at: ['challenges', 'tide-leviathan', 'firstClear', 'gearId'], value: 'missing', code: 'unknown_gear', path: 'challenges.tide-leviathan.firstClear' },
    { name: 'repeatable first-clear gear', at: ['challenges', 'tide-leviathan', 'repeat'], value: { gearId: 'tide-shell' }, code: 'repeat_gear_reward', path: 'challenges.tide-leviathan.repeat' },
    { name: 'unknown clan item', at: ['clanGoals', '0', 'itemId'], value: 'missing', code: 'unknown_item', path: 'clanGoals.0.itemId' },
    { name: 'negative clan target', at: ['clanGoals', '0', 'target'], value: -1, code: 'invalid_clan_target', path: 'clanGoals.0' },
    { name: 'duplicate clan ID', at: ['clanGoals', '1', 'id'], value: 'bramble-bundle', code: 'duplicate_id', path: 'clanGoals' },
  ])('rejects $name at its definition', ({ at, value, code, path }) => {
    const report = validateContent(invalidAt(at, value))
    expect(report.status).toBe('failed')
    expect(report.errors).toContainEqual(expect.objectContaining({ code, path, message: expect.any(String) }))
  })

  it.each([
    ['recipes', 'capture-kit', 'inputs'], ['recipes', 'capture-kit', 'output'], ['species', 'pebbleback', 'aptitudes'],
    ['gear', 'scrap-blade', 'techniques'], ['challenges', 'bramble-warden', 'waves'], ['upgrades', 'tool', 'items'],
    ['challenges', 'bramble-warden', 'foeScale'], ['challenges', 'bramble-warden', 'firstClear', 'items'],
    ['zones', 'earth', 'encounters'], ['nodes', 'earth-scrap'], ['items'],
  ])('reports malformed nested data without crashing: %j', (...path) => {
    const report = validateContent(invalidAt(path, null))
    expect(report.status).toBe('failed')
    expect(report.errors).toContainEqual(expect.objectContaining({ path: path.join('.') }))
  })

  it('recognizes a challenge source without pretending it proves repeatable supply', () => {
    const catalog = structuredClone(currentCatalog)
    // Portal/prism compounds have an external first-clear grant even when their recipes form a cycle.
    catalog.recipes['portal-compound'].inputs = { 'prism-compound': 1 }
    const report = validateContent(catalog)
    expect(report.reachableItems).toContain('portal-compound')
    expect(report.reachableItems).toContain('prism-compound')
    expect(report.errors).not.toContainEqual(expect.objectContaining({ code: 'unreachable_material', path: 'recipes.portal-compound.inputs.prism-compound' }))
    expect(report.scope).toContain('Does not prove playable unlocks, acquisition costs, repeatable supply')
  })

  it('rejects an unencounterable species while accepting repeated species within challenge waves', () => {
    const catalog = structuredClone(currentCatalog)
    for (const zone of Object.values(catalog.zones)) {
      zone.encounters = Object.fromEntries(Object.entries(zone.encounters).filter(([id]) => id !== 'pebbleback'))
    }
    expect(validateContent(catalog).errors).toContainEqual(expect.objectContaining({ code: 'unreachable_species', path: 'species.pebbleback' }))
    expect(validateContent().errors).toEqual([])
  })
})
