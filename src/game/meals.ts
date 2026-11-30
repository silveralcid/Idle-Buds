import { FOOD_DURATION } from '../data/catalog.ts'
import { itemCount } from './progression.ts'
import type { PlayerView } from './types.ts'

/** The one meal a Tender gather completion at `at` would eat to keep the bonus running, or null. */
export function mealRenewal(state: PlayerView, at: number): string | null {
  const plan = state.mealPlan
  if (!plan || state.foodUntil > at || !Object.hasOwn(FOOD_DURATION, plan.itemId)) return null
  return itemCount(state, plan.itemId) > plan.reserve ? plan.itemId : null
}
