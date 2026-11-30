import { describe, expect, it } from 'vitest'
import type { MarketListing, WorldView } from '../../server/world-types.ts'
import { economyView, fillTax, gearMaterialCost, listingComparison } from '../../src/ui/market-model.ts'

const listing = (id: string, owner: string, side: 'sell' | 'buy', unitPrice: number, remaining = 2): MarketListing => ({ id, owner, side, asset: { kind: 'item', itemId: 'trail-stew' }, remaining, unitPrice })
const store = [
  { itemId: 'scrap', quantity: 10, maxStock: 40, buyPrice: 6, sellPrice: 1 },
  { itemId: 'fiber', quantity: 10, maxStock: 40, buyPrice: 7, sellPrice: 1 },
  { itemId: 'trail-stew', quantity: 6, maxStock: 12, buyPrice: 19, sellPrice: 3 },
]
const world = (listings: MarketListing[], bonus = false) => ({ store, listings, clan: bonus ? { bonus: true } : null }) as unknown as WorldView

describe('economyView', () => {
  const view = economyView({ name: 'me' }, world([listing('a', 'x', 'sell', 25), listing('b', 'y', 'sell', 21, 3), listing('c', 'me', 'sell', 5), listing('d', 'x', 'buy', 12), listing('e', 'y', 'buy', 15)]), 'trail-stew')
  it('finds the store line, cheapest listing, best order and open units, ignoring own postings', () => {
    expect(view.store?.buyPrice).toBe(19)
    expect(view.cheapestSell?.id).toBe('b')
    expect(view.bestBuy?.id).toBe('e')
    expect(view.openUnits).toBe(5)
  })
  it('nets proceeds after rounded-down tax, so a small fill is never taxed above the rate', () => {
    expect(view.taxRate).toBe(5)
    expect([view.net(10, 1), view.net(19, 1), view.net(20, 1), view.net(100, 1), view.net(1, 1), view.net(0, 3)]).toEqual([10, 19, 19, 95, 1, 0])
    expect(fillTax(20, false)).toBe(1)
    expect(economyView({ name: 'me' }, world([], true), 'scrap').net(100, 1)).toBe(97)
  })
  it('handles items with no store line or listings', () => {
    const none = economyView({ name: 'me' }, world([]), 'quartz')
    expect([none.store, none.cheapestSell, none.bestBuy, none.openUnits]).toEqual([null, null, null, 0])
  })
  it('compares a price with the store and cheapest listing', () => {
    expect(listingComparison(view, 17)).toEqual(['2 below store price (19)', '4 below cheapest other listing (21)'])
    expect(listingComparison(view, 19)[0]).toBe('same as store price (19)')
  })
})

describe('gearMaterialCost', () => {
  it('sums store prices when every input is stocked, else null', () => {
    expect(gearMaterialCost(world([]), 'scrap-blade')).toBe(4 * 6 + 7)
    expect(gearMaterialCost(world([]), 'prism-vest')).toBeNull()
  })
})
