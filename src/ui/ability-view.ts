import { ABILITIES } from '../data/index.ts'
import { ABILITY_SCALE } from '../game/battle.ts'
import type { AbilityId } from '../game/types.ts'

/** Authored description text with the current resolver's effect magnitude; activation limits are unchanged. */
export function abilityDescription(id: AbilityId): string {
  const definition = ABILITIES[id]
  return definition.description.replaceAll('{amount}', String(definition.amount * ABILITY_SCALE))
}
