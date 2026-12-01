import { RECIPES } from '../data/index.ts'
import { fillTax, MARKET_TAX } from '../game/market-rules.ts'
import type { MarketListing, StoreLine, WorldView } from '../../server/world-types.ts'

// The tax rule has one source, shared with the server's fill path.
export { fillTax, MARKET_TAX } from '../game/market-rules.ts'

export interface EconomyView {
  store: StoreLine | null
  cheapestSell: MarketListing | null
  bestBuy: MarketListing | null
  openUnits: number
  taxRate: number
  /** Coins the seller keeps after tax for `quantity` units at `price`. */
  net: (price: number, quantity: number) => number
}

const itemListings = (world: WorldView, itemId: string, side: MarketListing['side'], own: string) =>
  world.listings.filter((listing) => listing.side === side && listing.asset.kind === 'item' && listing.asset.itemId === itemId && listing.owner !== own)

/** Where an item stands against the general store and the player market, from the viewer's side (their own postings are excluded). */
export function economyView(state: { name: string }, world: WorldView, itemId: string): EconomyView {
  const discount = Boolean(world.clan?.bonus)
  const sells = itemListings(world, itemId, 'sell', state.name)
  return {
    store: world.store.find((line) => line.itemId === itemId) ?? null,
    cheapestSell: sells.reduce<MarketListing | null>((best, listing) => !best || listing.unitPrice < best.unitPrice ? listing : best, null),
    bestBuy: itemListings(world, itemId, 'buy', state.name).reduce<MarketListing | null>((best, listing) => !best || listing.unitPrice > best.unitPrice ? listing : best, null),
    openUnits: sells.reduce((sum, listing) => sum + listing.remaining, 0),
    taxRate: discount ? MARKET_TAX.discountRate : MARKET_TAX.rate,
    net: (price, quantity) => { const gross = price * quantity; return gross > 0 ? gross - fillTax(gross, discount) : 0 },
  }
}

const signed = (value: number) => value === 0 ? 'same as' : `${Math.abs(value)} ${value < 0 ? 'below' : 'above'}`

/** How a sell listing's unit price compares with the store's buy price and the cheapest other listing. */
export function listingComparison(view: EconomyView, unitPrice: number): string[] {
  const lines: string[] = []
  if (view.store) lines.push(`${signed(unitPrice - view.store.buyPrice)} store price (${view.store.buyPrice})`)
  if (view.cheapestSell && view.cheapestSell.unitPrice !== unitPrice) lines.push(`${signed(unitPrice - view.cheapestSell.unitPrice)} cheapest other listing (${view.cheapestSell.unitPrice})`)
  return lines
}

/** Store cost of a gear recipe's materials, or null when any input is player-only (no store line). */
export function gearMaterialCost(world: WorldView, gearId: string): number | null {
  const recipe = Object.values(RECIPES).find((entry) => 'gearId' in entry.output && entry.output.gearId === gearId)
  if (!recipe) return null
  let total = 0
  for (const [itemId, amount] of Object.entries(recipe.inputs)) {
    const line = world.store.find((entry) => entry.itemId === itemId)
    if (!line) return null
    total += line.buyPrice * amount
  }
  return total
}
