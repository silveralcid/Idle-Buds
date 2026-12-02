import { ABILITIES, AFFINITIES, CATALOG, COMBAT_SKILLS, PRODUCTION_SKILLS, SKILLS } from '../../src/data/catalog.ts'
import { MAX_LEVEL } from '../../src/game/xp-curve.ts'

export const currentCatalog = CATALOG
export type Catalog = typeof currentCatalog
export interface ContentFinding { code: string; path: string; message: string }

/** Static references and material graph only. This is not a combat or pacing proof. */
export function validateContent(catalog: Catalog = currentCatalog) {
  const errors: ContentFinding[] = []
  const warnings: ContentFinding[] = []
  const check = (condition: unknown, code: string, path: string, message: string) => {
    if (!condition) errors.push({ code, path, message })
    return !!condition
  }
  const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
  const definition = (value: unknown, path: string) => check(record(value), 'invalid_definition', path, 'Definition must be an object.')
  const entries = <T>(table: Readonly<Record<string, T>>, path: string): [string, T][] => {
    if (!definition(table, path)) return []
    for (const id of Object.keys(table)) check(id.trim().length > 0 && id === id.trim(), 'invalid_id', `${path}.${id}`, 'Definition IDs must be nonempty and have no surrounding whitespace.')
    return Object.entries(table)
  }
  const list = <T>(value: readonly T[], path: string): readonly T[] =>
    check(Array.isArray(value), 'invalid_list', path, 'Expected an array.') ? value : []
  const exists = (table: unknown, key: unknown) => record(table) && typeof key === 'string' && Object.hasOwn(table, key)
  const positive = (value: number) => Number.isSafeInteger(value) && value > 0
  const nonnegative = (value: number) => Number.isSafeInteger(value) && value >= 0
  const level = (value: number) => positive(value) && value <= MAX_LEVEL
  const text = (value: unknown, path: string) => check(typeof value === 'string' && value.trim().length > 0, 'missing_text', path, 'A nonempty string is required.')
  const item = (id: string, path: string) => check(exists(catalog.items, id), 'unknown_item', path, `Unknown item: ${id}`)
  const tier = (value: number, path: string) => check([1, 2, 3].includes(value), 'invalid_tier', path, 'Tier must be 1, 2 or 3.')
  const unique = (values: readonly unknown[], path: string) => check(new Set(values).size === values.length, 'duplicate_id', path, 'IDs must be unique.')
  const techniques = (value: readonly string[], path: string) => {
    const values = list(value, path)
    check(values.length > 0 && values.every(t => ['Strike', 'Guard', 'Mend'].includes(t)), 'unknown_technique', path, 'A nonempty list of supported techniques is required.')
    unique(values, path)
  }
  const named = (value: { name: string }, path: string) => text(value.name, `${path}.name`)
  const obtainable = new Set<string>()
  const obtainableGear = new Set<string>()
  const consumers = new Set<string>(['brood-tonic'])

  // These registries describe supported rules, not arbitrary new skills or ability handlers.
  for (const [key, supported] of [['affinities', AFFINITIES], ['skills', SKILLS], ['productionSkills', PRODUCTION_SKILLS], ['combatSkills', COMBAT_SKILLS]] as const) {
    const values = list<string>(catalog[key], key)
    unique(values, key)
    check(values.length === supported.length && values.every(value => (supported as readonly string[]).includes(value)), 'invalid_registry', key, 'Registry must contain each supported value exactly once.')
  }
  const production = list(catalog.productionSkills, 'productionSkills')
  const combat = list(catalog.combatSkills, 'combatSkills')
  const affinities = list(catalog.affinities, 'affinities')

  for (const [id, value] of entries(catalog.items, 'items')) {
    const path = `items.${id}`
    text(id, `${path}.id`)
    if (!definition(value, path)) continue
    named(value, path); text(value.description, `${path}.description`); tier(value.tier, path)
    check(!exists(catalog.gear, id), 'duplicate_id', path, 'Item and gear IDs must not collide in the shared item index.')
  }
  for (const [id, discovery] of entries(catalog.discoveries, 'discoveries')) {
    const path = `discoveries.${id}`
    if (!definition(discovery, path)) continue
    text(discovery.label, `${path}.label`)
    check(exists(catalog.zones, discovery.zoneId), 'unknown_zone', path, `Unknown zone: ${discovery.zoneId}`)
  }

  for (const [id, node] of entries(catalog.nodes, 'nodes')) {
    const path = `nodes.${id}`
    if (!definition(node, path)) continue
    named(node, path)
    item(node.itemId, `${path}.itemId`)
    check(exists(catalog.zones, node.zoneId), 'unknown_zone', path, `Unknown zone: ${node.zoneId}`)
    check(production.includes(node.skill), 'unknown_skill', path, `Unknown production skill: ${node.skill}`)
    check(positive(node.durationMs) && positive(node.xp) && level(node.level), 'invalid_node_values', path, `Duration and XP must be positive integers; level must be 1–${MAX_LEVEL}.`)
  }
  for (const [id, recipe] of entries(catalog.recipes, 'recipes')) {
    const path = `recipes.${id}`
    if (!definition(recipe, path)) continue
    named(recipe, path)
    check(['Crafting', 'Cooking', 'Synthesis'].includes(recipe.skill), 'invalid_recipe_skill', path, `Invalid recipe skill: ${recipe.skill}`)
    check(positive(recipe.durationMs) && positive(recipe.xp) && level(recipe.level), 'invalid_recipe_values', path, `Duration and XP must be positive integers; level must be 1–${MAX_LEVEL}.`)
    const inputs = entries(recipe.inputs, `${path}.inputs`)
    check(inputs.length > 0, 'empty_recipe_inputs', path, 'A recipe must consume at least one material.')
    for (const [input, quantity] of inputs) {
      item(input, `${path}.inputs.${input}`)
      consumers.add(input)
      check(positive(quantity), 'invalid_quantity', `${path}.inputs.${input}`, 'Input quantity must be a positive integer.')
    }
    if (definition(recipe.output, `${path}.output`)) {
      check(('itemId' in recipe.output) !== ('gearId' in recipe.output), 'invalid_recipe_output', `${path}.output`, 'Output must name exactly one item or gear definition.')
      if ('itemId' in recipe.output) {
        item(recipe.output.itemId, `${path}.output`)
        check(positive(recipe.output.quantity), 'invalid_quantity', `${path}.output`, 'Output quantity must be a positive integer.')
      } else check(exists(catalog.gear, recipe.output.gearId), 'unknown_gear', `${path}.output`, `Unknown gear: ${recipe.output.gearId}`)
    }
    if (recipe.discovery !== undefined) check(exists(catalog.discoveries, recipe.discovery), 'unknown_discovery', path, `No registered discovery grant: ${recipe.discovery}`)
  }
  for (const [id, gear] of entries(catalog.gear, 'gear')) {
    const path = `gear.${id}`
    if (!definition(gear, path)) continue
    named(gear, path)
    check(['weapon', 'armor'].includes(gear.slot), 'invalid_slot', path, `Invalid gear slot: ${gear.slot}`)
    check(level(gear.level) && nonnegative(gear.minBonus) && nonnegative(gear.maxBonus) && gear.maxBonus >= gear.minBonus,
      'invalid_gear_values', path, 'Gear level and bonus range are invalid.')
    if (gear.skill !== undefined) check(combat.filter(skill => skill !== 'Vitality').includes(gear.skill), 'unknown_skill', path, `Unknown equipment combat skill: ${gear.skill}`)
    techniques(gear.techniques, `${path}.techniques`)
  }

  const abilityIds: string[] = []
  for (const [id, ability] of entries(catalog.abilities, 'abilities')) {
    const path = `abilities.${id}`
    if (!definition(ability, path)) continue
    abilityIds.push(ability.id)
    check(ability.id === id, 'ability_id_mismatch', path, 'Ability key must match its ID.')
    check(exists(ABILITIES, id), 'unknown_ability', path, `No implemented signature handler: ${id}`)
    named(ability, path); text(ability.description, `${path}.description`); text(ability.target, `${path}.target`)
    check(['battle start', 'enters the frontline', 'first attack', 'survives a hit at half health or less', 'an ally Bud is defeated', 'this Bud is defeated'].includes(ability.trigger), 'invalid_ability_trigger', path, 'Unknown signature trigger.')
    check(nonnegative(ability.amount) && positive(ability.limit), 'invalid_ability_values', path, 'Ability amount must be a nonnegative integer and its limit a positive integer.')
  }
  unique(abilityIds, 'abilities')
  const speciesIds: string[] = []
  for (const [id, species] of entries(catalog.species, 'species')) {
    const path = `species.${id}`
    if (!definition(species, path)) continue
    speciesIds.push(species.id)
    named(species, path)
    check(species.id === id, 'species_id_mismatch', path, 'Species key must match its ID.')
    check(affinities.includes(species.affinity), 'unknown_affinity', path, `Unknown affinity: ${species.affinity}`)
    tier(species.tier, path)
    check(['Common', 'Uncommon', 'Rare'].includes(species.rarity), 'invalid_rarity', path, 'Unknown species rarity.')
    check(positive(species.attack) && positive(species.health), 'invalid_species_stats', path, 'Base attack and health must be positive integers.')
    const aptitudes = list(species.aptitudes, `${path}.aptitudes`)
    check(aptitudes.length > 0 && aptitudes.every(skill => production.includes(skill)), 'unknown_skill', path, 'A nonempty list of production aptitudes is required.')
    unique(aptitudes, `${path}.aptitudes`)
    check(['Strike', 'Guard', 'Mend'].includes(species.ability), 'unknown_technique', `${path}.ability`, 'Unknown species technique.')
    techniques(species.techniques, `${path}.techniques`)
    check(exists(catalog.abilities, species.signature), 'unknown_signature', `${path}.signature`, `Missing or unknown signature: ${species.signature}`)
    text(species.breedingGroup, `${path}.breedingGroup`)
    check(nonnegative(species.capturePenalty), 'invalid_capture_penalty', path, 'Capture penalty must be a nonnegative integer.')
    check(species.asexual === undefined || typeof species.asexual === 'boolean', 'invalid_asexual', path, 'Asexual must be a boolean when present.')
  }
  unique(speciesIds, 'species')

  const zones = entries(catalog.zones, 'zones')
  const reachableZones = new Set<string>()
  for (const [id, zone] of zones) {
    const path = `zones.${id}`
    if (!definition(zone, path)) continue
    named(zone, path); text(zone.description, `${path}.description`); tier(zone.tier, path)
    if (zone.access === undefined) reachableZones.add(id)
    else if (definition(zone.access, `${path}.access`)) {
      check(exists(catalog.zones, zone.access.previous), 'unknown_zone', `${path}.access`, `Unknown prerequisite zone: ${zone.access.previous}`)
      check(positive(zone.access.wins) && level(zone.access.productionLevel), 'invalid_zone_access', `${path}.access`, `Wins must be positive and production level must be 1–${MAX_LEVEL}.`)
    }
    check(positive(zone.durationMs), 'invalid_duration', path, 'Encounter duration must be positive.')
    const encounters = entries(zone.encounters, `${path}.encounters`)
    check(encounters.length > 0, 'empty_encounters', path, 'Zone must have an encounter.')
    for (const [speciesId, weight] of encounters) {
      check(exists(catalog.species, speciesId), 'unknown_species', `${path}.encounters`, `Unknown species: ${speciesId}`)
      check(positive(weight), 'invalid_weight', `${path}.encounters.${speciesId}`, 'Encounter weight must be a positive integer.')
    }
  }
  for (let pass = 0; pass < zones.length; pass += 1) {
    for (const [id, zone] of zones) if (zone?.access && reachableZones.has(zone.access.previous)) reachableZones.add(id)
  }
  for (const [id] of zones) check(reachableZones.has(id), 'unreachable_zone', `zones.${id}`, 'No prerequisite chain reaches an initially available zone.')
  const encountered = new Set(zones.filter(([id]) => reachableZones.has(id)).flatMap(([, zone]) => Object.keys(zone?.encounters ?? {})))
  for (const [id] of entries(catalog.species, 'species')) check(encountered.has(id), 'unreachable_species', `species.${id}`, 'No reachable zone encounter supplies this species; breeding preserves a parent species.')

  for (const [id, upgrade] of entries(catalog.upgrades, 'upgrades')) {
    const path = `upgrades.${id}`
    if (!definition(upgrade, path)) continue
    named(upgrade, path); text(upgrade.description, `${path}.description`)
    check(['tool', 'worker', 'storage', 'remote'].includes(id), 'unknown_upgrade', path, 'No implemented upgrade handler.')
    check(positive(upgrade.maxLevel) && positive(upgrade.coins), 'invalid_upgrade', path, 'Upgrade values must be positive integers.')
    check(production.includes(upgrade.skill), 'unknown_skill', path, `Unknown upgrade skill: ${upgrade.skill}`)
    const levels = list(upgrade.levels, `${path}.levels`)
    check(levels.length === upgrade.maxLevel && levels.every(level) && levels.every((value, index, all) => index === 0 || value > all[index - 1]), 'invalid_upgrade_levels', `${path}.levels`, 'Upgrade needs one increasing attainable skill level per rank.')
    for (const [input, quantity] of entries(upgrade.items, `${path}.items`)) {
      item(input, `${path}.items`)
      check(positive(quantity), 'invalid_quantity', `${path}.items.${input}`, 'Upgrade quantity must be positive.')
      if (id !== 'remote') consumers.add(input) // Retired definition still validates because legacy migration reads its costs.
    }
  }
  for (const id of ['tool', 'worker', 'storage', 'remote']) check(exists(catalog.upgrades, id), 'missing_upgrade', `upgrades.${id}`, 'Required upgrade definition is missing.')
  for (const [id, bonus] of entries(catalog.captureItems, 'captureItems')) {
    item(id, `captureItems.${id}`); consumers.add(id)
    check(nonnegative(bonus), 'invalid_capture_bonus', `captureItems.${id}`, 'Capture bonus must be a nonnegative integer.')
  }
  for (const [id, duration] of entries(catalog.food, 'food')) {
    item(id, `food.${id}`); consumers.add(id)
    check(positive(duration), 'invalid_food_duration', `food.${id}`, 'Food duration must be a positive integer.')
  }
  item('brood-tonic', 'breeding.enhanced')
  if (definition(catalog.starting, 'starting')) {
    check(exists(catalog.zones, catalog.starting.zoneId) && catalog.zones[catalog.starting.zoneId]?.access === undefined, 'invalid_starting_zone', 'starting.zoneId', 'The starting zone must exist and need no access.')
    check(exists(catalog.captureItems, catalog.starting.captureItemId), 'invalid_starting_capture', 'starting.captureItemId', 'The starting capture item must be a registered capture item.')
  }

  for (const [key, drop] of [['gatherBonus', catalog.gatherBonus], ['patrolWin', catalog.patrolWin]] as const) {
    if (!definition(drop, key)) continue
    item(drop.itemId, `${key}.itemId`)
    if (key === 'gatherBonus' && 'chance' in drop) {
      check(Number.isFinite(drop.chance) && drop.chance >= 0 && drop.chance <= 1, 'invalid_drop_chance', key, 'Drop chance must be between 0 and 1.')
      check(positive(drop.quantity), 'invalid_quantity', `${key}.quantity`, 'Drop quantity must be positive.')
      if (drop.chance > 0 && exists(catalog.items, drop.itemId)) obtainable.add(drop.itemId)
    } else if ('quantityPerTier' in drop) {
      check(positive(drop.quantityPerTier), 'invalid_quantity', `${key}.quantityPerTier`, 'Drop quantity per tier must be positive.')
      if (exists(catalog.items, drop.itemId)) obtainable.add(drop.itemId)
    } else check(false, 'invalid_drop', key, 'Required drop fields are missing.')
  }
  for (const [, node] of entries(catalog.nodes, 'nodes')) if (node && reachableZones.has(node.zoneId) && exists(catalog.items, node.itemId)) obtainable.add(node.itemId)

  const challengeIds: string[] = []
  for (const [id, challenge] of entries(catalog.challenges, 'challenges')) {
    const path = `challenges.${id}`
    if (!definition(challenge, path)) continue
    challengeIds.push(challenge.id)
    check(challenge.id === id, 'challenge_id_mismatch', path, 'Challenge key must match its ID.')
    named(challenge, path); text(challenge.title, `${path}.title`); text(challenge.question, `${path}.question`)
    check(exists(catalog.zones, challenge.zoneId), 'unknown_zone', path, `Unknown challenge zone: ${challenge.zoneId}`)
    const waves = list(challenge.waves, `${path}.waves`)
    check(waves.length > 0, 'empty_challenge', path, 'Challenge must contain at least one wave.')
    for (const [index, wave] of waves.entries()) {
      const units = list(wave, `${path}.waves.${index}`)
      check(units.length >= 1 && units.length <= 6, 'invalid_wave_size', `${path}.waves.${index}`, 'A wave needs a commander and at most five frontline Buds.')
      for (const speciesId of units) {
        check(exists(catalog.species, speciesId), 'unknown_species', `${path}.waves.${index}`, `Unknown species: ${speciesId}`)
      }
    }
    if (definition(challenge.foeScale, `${path}.foeScale`)) {
      check(Number.isFinite(challenge.foeScale.attack) && challenge.foeScale.attack > 0 && Number.isFinite(challenge.foeScale.health) && challenge.foeScale.health > 0, 'invalid_foe_scale', `${path}.foeScale`, 'Foe stat scales must be finite and positive.')
    }
    for (const kind of ['firstClear', 'repeat'] as const) {
      const reward = challenge[kind]
      const rewardPath = `${path}.${kind}`
      if (!definition(reward, rewardPath)) continue
      for (const [itemId, amount] of entries(reward.items === undefined ? {} : reward.items, `${rewardPath}.items`)) {
        item(itemId, `${rewardPath}.items.${itemId}`)
        check(positive(amount), 'invalid_quantity', `${rewardPath}.items.${itemId}`, 'Reward quantity must be positive.')
        if (reachableZones.has(challenge.zoneId) && exists(catalog.items, itemId)) obtainable.add(itemId)
      }
      if (reward.gearId !== undefined) {
        check(exists(catalog.gear, reward.gearId), 'unknown_gear', rewardPath, `Unknown reward gear: ${reward.gearId}`)
        check(kind === 'firstClear', 'repeat_gear_reward', rewardPath, 'Gear rewards are first-clear only.')
        if (reachableZones.has(challenge.zoneId) && exists(catalog.gear, reward.gearId)) obtainableGear.add(reward.gearId)
      }
    }
  }
  unique(challengeIds, 'challenges')
  const clanIds: string[] = []
  for (const [index, goal] of list(catalog.clanGoals, 'clanGoals').entries()) {
    const path = `clanGoals.${index}`
    if (!definition(goal, path)) continue
    clanIds.push(goal.id)
    text(goal.id, `${path}.id`); named(goal, path); item(goal.itemId, `${path}.itemId`)
    check(positive(goal.target), 'invalid_clan_target', path, 'Clan contribution target must be a positive integer.')
    consumers.add(goal.itemId)
  }
  unique(clanIds, 'clanGoals')

  // Fixed-point material reachability includes one-time challenge grants, but does not claim they
  // can fund indefinite production. It ignores XP gates, inventory management and combat feasibility.
  const recipes = entries(catalog.recipes, 'recipes')
  for (let pass = 0; pass < recipes.length; pass += 1) {
    for (const [, recipe] of recipes) {
      if (!recipe || !record(recipe.output) || !record(recipe.inputs)) continue
      if (recipe.discovery && !reachableZones.has(catalog.discoveries?.[recipe.discovery]?.zoneId)) continue
      if (Object.keys(recipe.inputs).every(input => obtainable.has(input))) {
        if ('itemId' in recipe.output) obtainable.add(recipe.output.itemId)
        else obtainableGear.add(recipe.output.gearId)
      }
    }
  }
  for (const [id, recipe] of recipes) {
    for (const input of Object.keys(recipe?.inputs ?? {})) check(obtainable.has(input), 'unreachable_material', `recipes.${id}.inputs.${input}`, `No registered material source reaches ${input}.`)
  }
  for (const [id] of entries(catalog.items, 'items')) {
    check(obtainable.has(id), 'unobtainable_item', `items.${id}`, `No registered material source reaches ${id}.`)
    check(consumers.has(id), 'no_registered_consumer', `items.${id}`, 'No recipe, upgrade, food, capture, breeding or clan consumer is registered; trading is not counted.')
  }
  for (const [id] of entries(catalog.gear, 'gear')) check(obtainableGear.has(id), 'unobtainable_gear', `gear.${id}`, `No registered recipe or challenge reward reaches ${id}.`)
  return {
    status: errors.length ? 'failed' as const : 'passed' as const,
    scope: 'Static catalog references, values and material/prerequisite graphs. Does not prove playable unlocks, acquisition costs, repeatable supply, balance, or fun. Duplicate object keys overwritten before validation are not recoverable.',
    counts: { items: entries(catalog.items, 'items').length, nodes: entries(catalog.nodes, 'nodes').length, recipes: recipes.length, species: entries(catalog.species, 'species').length,
      abilities: abilityIds.length, challenges: challengeIds.length, clanGoals: clanIds.length },
    errors, warnings, reachableItems: [...obtainable].sort(), reachableZones: [...reachableZones].sort(),
  }
}
