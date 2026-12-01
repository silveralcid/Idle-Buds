import { CAPTURE_ITEMS, GATHER_BONUS_DROP, GEAR_DEFINITIONS, NODES, RECIPES, SPECIES, ZONES } from '../src/data/catalog.ts'
import { captureChance } from '../src/game/encounters.ts'
import { gearBonusOdds } from '../src/game/mastery.ts'
import { levelForXp } from '../src/game/progression.ts'
import type { GameState, ZoneId } from '../src/game/types.ts'

// Acquisition cost in expected Tender-minutes of legal play (docs/evidence/tests/gear-balance-c05-2026-12-01.md).
// Pure functions of the catalog and the game's own helpers. `state` is the tier's Tender: it fixes unlocked zones,
// skill levels, discoveries and the gathering-tool rank, which sets the yield per gather cycle.
const MINUTE = 60_000

/** Items per Tender gather cycle (activities.ts: 1 + tool upgrades; no food). */
export const gatherYield = (state: GameState) => 1 + state.upgrades.tool

const skillAt = (state: GameState, skill: keyof GameState['xp']) => levelForXp(state.xp[skill])

function accessibleNodes(state: GameState) {
  return Object.values(NODES).filter((node) => state.unlockedZones.includes(node.zoneId) && skillAt(state, node.skill) >= node.level)
}

function craftable(state: GameState, recipeId: string): boolean {
  const recipe = RECIPES[recipeId]
  return skillAt(state, recipe.skill) >= recipe.level && (!recipe.discovery || state.discoveries.includes(recipe.discovery))
}

/** Expected minutes for one unit of an item: the cheapest accessible node, the bonus drop, or a craft. Infinity if unobtainable. */
export function itemMinutes(itemId: string, state: GameState): number {
  const quantity = gatherYield(state)
  const nodes = accessibleNodes(state)
  let best = Math.min(Infinity, ...nodes.filter((node) => node.itemId === itemId).map((node) => node.durationMs / MINUTE / quantity))
  if (itemId === GATHER_BONUS_DROP.itemId && nodes.length) {
    // A bonus drop per gather cycle at the cheapest cycle; the cycle's own item is a by-product and is not credited.
    best = Math.min(best, Math.min(...nodes.map((node) => node.durationMs)) / MINUTE / GATHER_BONUS_DROP.chance / GATHER_BONUS_DROP.quantity)
  }
  for (const [id, recipe] of Object.entries(RECIPES)) {
    if ('itemId' in recipe.output && recipe.output.itemId === itemId) best = Math.min(best, recipeMinutes(id, state) / recipe.output.quantity)
  }
  return best
}

/** Expected minutes for one craft (inputs plus recipe duration). Infinity if the recipe is not available at this tier. */
export function recipeMinutes(recipeId: string, state: GameState): number {
  if (!craftable(state, recipeId)) return Infinity
  const recipe = RECIPES[recipeId]
  return Object.entries(recipe.inputs).reduce((sum, [id, count]) => sum + count * itemMinutes(id, state), recipe.durationMs / MINUTE)
}

/** Probability that a craft at this Crafting level rolls at least `minBonus`. */
export function bonusAtLeast(definitionId: string, minBonus: number, craftingLevel: number): number {
  return gearBonusOdds(definitionId, craftingLevel).filter((entry) => entry.bonus >= minBonus).reduce((sum, entry) => sum + entry.chance, 0)
}

/** The bonus at which the cumulative roll distribution first reaches one half. */
export function medianBonus(definitionId: string, craftingLevel: number): number {
  let cumulative = 0
  for (const entry of gearBonusOdds(definitionId, craftingLevel)) {
    cumulative += entry.chance
    if (cumulative >= 0.5) return entry.bonus
  }
  return GEAR_DEFINITIONS[definitionId].maxBonus
}

/** Expected minutes to craft until a roll of at least `minBonus` (recipe cost times expected crafts). Gear recipes share the gear's id. */
export function gearMinutes(definitionId: string, minBonus: number, craftingLevel: number, state: GameState): number {
  const chance = bonusAtLeast(definitionId, minBonus, craftingLevel)
  return chance > 0 ? recipeMinutes(definitionId, state) / chance : Infinity
}

/** The capture item of a zone's tier: capture-kit, prism-kit, tide-kit. */
export const zoneCaptureItem = (zoneId: ZoneId) => Object.keys(CAPTURE_ITEMS)[ZONES[zoneId].tier - 1]

/**
 * Expected minutes to meet and catch one Bud of a species. Patrols needed = 1 / (encounter share * capture chance),
 * each lasting the zone's patrol duration; every encounter of the species spends one capture item, so 1 / chance items.
 * Assumes the patrol is won (capture needs a win; fixtures are built to win their own tier's patrols).
 */
export function budMinutes(speciesId: string, zoneId: ZoneId, state: GameState) {
  const zone = ZONES[zoneId]
  const weight = zone.encounters[speciesId] ?? 0
  const share = weight / Object.values(zone.encounters).reduce((sum, value) => sum + value, 0)
  const itemId = zoneCaptureItem(zoneId)
  const chance = SPECIES[speciesId] ? captureChance(state, speciesId, itemId) / 100 : 0
  if (share === 0 || chance === 0) return { minutes: Infinity, patrolMinutes: Infinity, itemMinutes: Infinity, itemId, share, chance, patrols: Infinity, items: Infinity }
  const patrols = 1 / (share * chance)
  const items = 1 / chance
  const patrolMinutes = patrols * zone.durationMs / MINUTE
  const itemCost = items * itemMinutes(itemId, state)
  return { minutes: patrolMinutes + itemCost, patrolMinutes, itemMinutes: itemCost, itemId, share, chance, patrols, items }
}
