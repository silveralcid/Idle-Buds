import { GEAR_DEFINITIONS, itemLabel, ITEM_DEFINITIONS, RECIPES } from '../data/index.ts'
import { itemSources } from '../data/item-index.ts'
import { equipRequirements, workRequirements } from '../game/requirements.ts'
import type { PlayerView } from '../game/types.ts'
import type { MarketListing, WorldView } from '../../server/world-types.ts'

// Three desired gear definitions fit the existing three-slot planning convention;
// six market watches leave room for a target and several of its ingredients.
export const MAX_EQUIPMENT_WISHES = 3
export const MAX_MARKET_WATCHES = 6

const definitionId = /^[a-z0-9][a-z0-9-]{0,79}$/
const watchId = /^(item|gear):[a-z0-9][a-z0-9-]{0,79}$/

/** Retired IDs stay removable. Malformed entries never become catalog lookups. */
export function parseEquipmentWishes(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && definitionId.test(id)))].slice(0, MAX_EQUIPMENT_WISHES) : []
}

export function parseMarketWatches(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && watchId.test(id)))].slice(0, MAX_MARKET_WATCHES) : []
}

export function toggleEquipmentWish(wishes: readonly string[], id: string): string[] {
  const current = parseEquipmentWishes(wishes)
  if (current.includes(id)) return current.filter(entry => entry !== id)
  return Object.hasOwn(GEAR_DEFINITIONS, id) ? parseEquipmentWishes([...current, id]) : current
}

export function toggleMarketWatch(watches: readonly string[], id: string): string[] {
  const current = parseMarketWatches(watches)
  if (current.includes(id)) return current.filter(entry => entry !== id)
  return marketTarget(id) ? parseMarketWatches([...current, id]) : current
}

/** Watch definitions, never a listing or an owned equipment instance. */
export function marketTarget(key: string) {
  if (!watchId.test(key)) return null
  const [kind, id] = key.split(':')
  const catalog = kind === 'gear' ? GEAR_DEFINITIONS : ITEM_DEFINITIONS
  return Object.hasOwn(catalog, id) ? { kind, id, name: kind === 'gear' ? catalog[id].name : itemLabel(id), href: `#inventory/${id}` } : null
}

/** A definition matches positive loaded listings, regardless of owner or side. */
export function marketListingMatchesTarget(listing: MarketListing, target: NonNullable<ReturnType<typeof marketTarget>>) {
  return listing.remaining > 0 && (target.kind === 'item'
    ? listing.asset.kind === 'item' && listing.asset.itemId === target.id
    : listing.asset.kind === 'gear' && listing.gear?.definitionId === target.id)
}

export type MarketListingFilter = 'all' | 'sell' | 'buy' | 'mine'

/** Absent focus browses normally; an invalid explicit focus never substitutes another target. */
export function marketListingView(listings: readonly MarketListing[], owner: string, focus: string | null, side: MarketListingFilter) {
  const target = focus === null ? null : marketTarget(focus)
  const invalid = focus !== null && target === null
  return {
    target, invalid,
    listings: invalid ? [] : listings.filter(listing => listing.remaining > 0
      && (!target || marketListingMatchesTarget(listing, target))
      && (side === 'all' || (side === 'mine' ? listing.owner === owner : listing.side === side))),
  }
}

export function equipmentAcquisition(state: PlayerView, id: string) {
  if (!Object.hasOwn(GEAR_DEFINITIONS, id)) return null
  return {
    definition: GEAR_DEFINITIONS[id],
    owned: state.equipment.filter(gear => gear.definitionId === id).length,
    equip: equipRequirements(state, { definitionId: id }),
    recipes: itemSources(id).filter(source => source.kind === 'recipe').map(source => ({
      id: source.recipeId, recipe: RECIPES[source.recipeId],
      requirements: workRequirements(state, { kind: 'craft', recipeId: source.recipeId }),
    })),
  }
}

/** Latest bounded world snapshot only, not global market absence or pricing. Hide failed refreshes. */
export function acquisitionMarket(state: Pick<PlayerView, 'name'>, world: WorldView | null | undefined, key: string, unavailable = false) {
  const target = marketTarget(key)
  if (!target) return { status: 'retired' as const }
  if (unavailable) return { status: 'unavailable' as const }
  if (!world) return { status: 'loading' as const }
  const matches = (listing: MarketListing) => listing.owner !== state.name && marketListingMatchesTarget(listing, target)
  const offers = world.listings.filter(listing => listing.side === 'sell' && matches(listing))
  const orders = target.kind === 'item' ? world.listings.filter(listing => listing.side === 'buy' && matches(listing)) : []
  return {
    status: 'current' as const,
    store: target.kind === 'item' ? world.store.find(line => line.itemId === target.id) ?? null : null,
    offerCount: offers.length, offerUnits: offers.reduce((sum, listing) => sum + listing.remaining, 0),
    lowestOffer: offers.length ? Math.min(...offers.map(listing => listing.unitPrice)) : null,
    orderCount: orders.length, orderUnits: orders.reduce((sum, listing) => sum + listing.remaining, 0),
    highestOrder: orders.length ? Math.max(...orders.map(listing => listing.unitPrice)) : null,
    tradingUnlocked: world.tradingUnlocked,
  }
}
