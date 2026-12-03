import { CATALOG, itemLabel } from '../data/catalog.ts'
import type { ContentCatalog } from '../data/catalog.ts'
import { MAX_PRODUCTION_RESERVES, MAX_PRODUCTION_RESERVE, requireRule } from './limits.ts'
import type { GameState, PlayerView } from './types.ts'

/** Floors protect ordinary craft inputs only. Other item consumers retain their own rules. */
export function isProductionInput(itemId: string, catalog: ContentCatalog = CATALOG): boolean {
  return Object.hasOwn(catalog.items, itemId)
    && Object.values(catalog.recipes).some(recipe => Object.hasOwn(recipe.inputs, itemId))
}

export function productionReserveFloor(state: PlayerView, itemId: string, catalog: ContentCatalog = CATALOG): number {
  const floor = state.productionReserves && Object.hasOwn(state.productionReserves, itemId) ? state.productionReserves[itemId] : 0
  return isProductionInput(itemId, catalog) && Number.isSafeInteger(floor) && floor > 0 && floor <= MAX_PRODUCTION_RESERVE ? floor : 0
}

export function productionInputStock(state: PlayerView, itemId: string, catalog: ContentCatalog = CATALOG) {
  const raw = Object.hasOwn(state.inventory, itemId) ? state.inventory[itemId] : 0
  const owned = Object.hasOwn(catalog.items, itemId) && Number.isSafeInteger(raw) && raw > 0 ? raw : 0
  const floor = productionReserveFloor(state, itemId, catalog)
  return { owned, floor, protected: Math.min(owned, floor), spendable: Math.max(0, owned - floor), floorDeficit: Math.max(0, floor - owned) }
}

export function productionReserveReason(state: PlayerView, inputs: Readonly<Record<string, number>>): string | undefined {
  for (const [itemId, quantity] of Object.entries(inputs)) {
    const stock = productionInputStock(state, itemId)
    if (stock.floor && stock.spendable < quantity) {
      return `Production reserve: keep ${stock.floor} ${itemLabel(itemId)}. This cycle needs ${quantity} above the floor; ${stock.owned} owned.`
    }
  }
}

export function setProductionReserve(state: GameState, itemId: string, floor: number): string {
  requireRule(typeof itemId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(itemId)
    && Number.isSafeInteger(floor) && floor >= 0 && floor <= MAX_PRODUCTION_RESERVE, 'Choose a valid production reserve from 0 through 10,000.')
  requireRule(isProductionInput(itemId) || floor === 0 && state.productionReserves && Object.hasOwn(state.productionReserves, itemId),
    'Production reserves are available for current fungible recipe inputs only.')
  const next = Object.fromEntries(Object.entries(state.productionReserves ?? {}).filter(([id, quantity]) => id !== itemId && quantity !== 0))
  if (floor) {
    next[itemId] = floor
    requireRule(Object.keys(next).length <= MAX_PRODUCTION_RESERVES, 'Keep at most eight nonzero production reserves. Remove an existing floor first.')
  }
  if (Object.keys(next).length) state.productionReserves = next
  else delete state.productionReserves
  return floor ? 'Production input reserve saved.' : 'Production input reserve removed.'
}
