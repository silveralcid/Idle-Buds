import { describe, expect, it } from 'vitest'
import type { MarketListing, WorldView } from '../../server/world-types.ts'
import { acquisitionMarket, marketListingView, marketTarget } from '../../src/ui/acquisition-model.ts'

const itemListings: MarketListing[] = [
  { id: 'own-buy', owner: 'me', side: 'buy', asset: { kind: 'item', itemId: 'scrap' }, remaining: 7, unitPrice: 4 },
  { id: 'other-sell', owner: 'alice', side: 'sell', asset: { kind: 'item', itemId: 'scrap' }, remaining: 5, unitPrice: 9 },
  { id: 'fiber-sell', owner: 'bob', side: 'sell', asset: { kind: 'item', itemId: 'fiber' }, remaining: 8, unitPrice: 2 },
  { id: 'other-buy', owner: 'bob', side: 'buy', asset: { kind: 'item', itemId: 'scrap' }, remaining: 2, unitPrice: 5 },
  { id: 'own-sell', owner: 'me', side: 'sell', asset: { kind: 'item', itemId: 'scrap' }, remaining: 4, unitPrice: 7 },
  { id: 'filled', owner: 'alice', side: 'sell', asset: { kind: 'item', itemId: 'scrap' }, remaining: 0, unitPrice: 1 },
  { id: 'negative', owner: 'alice', side: 'buy', asset: { kind: 'item', itemId: 'scrap' }, remaining: -1, unitPrice: 20 },
  { id: 'bud', owner: 'bob', side: 'sell', asset: { kind: 'bud', instanceId: 'scrap' }, remaining: 1, unitPrice: 20 },
  {
    id: 'gear', owner: 'bob', side: 'sell', asset: { kind: 'gear', instanceId: 'scrap' }, remaining: 1, unitPrice: 15,
    gear: { id: 'scrap', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 },
  },
]

const gearListings: MarketListing[] = [
  {
    id: 'high-roll', owner: 'alice', side: 'sell', asset: { kind: 'gear', instanceId: 'blade-high' }, remaining: 1, unitPrice: 35,
    gear: { id: 'blade-high', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike', maker: 'alice' },
  },
  {
    id: 'misleading-instance', owner: 'bob', side: 'sell', asset: { kind: 'gear', instanceId: 'scrap-blade' }, remaining: 1, unitPrice: 12,
    gear: { id: 'scrap-blade', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3 },
  },
  {
    id: 'low-roll', owner: 'bob', side: 'sell', asset: { kind: 'gear', instanceId: 'blade-low' }, remaining: 1, unitPrice: 18,
    gear: { id: 'blade-low', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Guard', maker: 'bob' },
  },
  {
    id: 'own-gear', owner: 'me', side: 'sell', asset: { kind: 'gear', instanceId: 'blade-own' }, remaining: 1, unitPrice: 5,
    gear: { id: 'blade-own', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 },
  },
  { id: 'missing-payload', owner: 'bob', side: 'sell', asset: { kind: 'gear', instanceId: 'blade-missing' }, remaining: 1, unitPrice: 1 },
  { id: 'wrong-kind', owner: 'bob', side: 'sell', asset: { kind: 'item', itemId: 'scrap-blade' }, remaining: 4, unitPrice: 1 },
  {
    id: 'filled-gear', owner: 'alice', side: 'sell', asset: { kind: 'gear', instanceId: 'blade-filled' }, remaining: 0, unitPrice: 1,
    gear: { id: 'blade-filled', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3 },
  },
]

describe('watched definition listing focus', () => {
  it('matches exact supplies in server order and composes every existing side filter, including own posts', () => {
    const before = structuredClone(itemListings)
    const all = marketListingView(itemListings, 'me', 'item:scrap', 'all')
    expect(all.target).toEqual({ kind: 'item', id: 'scrap', name: 'Scrap', href: '#inventory/scrap' })
    expect(all.invalid).toBe(false)
    expect(all.listings.map(listing => listing.id)).toEqual(['own-buy', 'other-sell', 'other-buy', 'own-sell'])
    expect(marketListingView(itemListings, 'me', 'item:scrap', 'sell').listings.map(listing => listing.id)).toEqual(['other-sell', 'own-sell'])
    expect(marketListingView(itemListings, 'me', 'item:scrap', 'buy').listings.map(listing => listing.id)).toEqual(['own-buy', 'other-buy'])
    expect(marketListingView(itemListings, 'me', 'item:scrap', 'mine').listings.map(listing => listing.id)).toEqual(['own-buy', 'own-sell'])
    expect(itemListings).toEqual(before)
  })

  it('matches equipment definitions across actual rolls without selecting an instance or sorting by price', () => {
    const before = structuredClone(gearListings)
    const all = marketListingView(gearListings, 'me', 'gear:scrap-blade', 'all')
    expect(all.target).toEqual({ kind: 'gear', id: 'scrap-blade', name: 'Scrap Blade', href: '#inventory/scrap-blade' })
    expect(all.listings.map(listing => [listing.id, listing.gear?.id, listing.gear?.bonus, listing.gear?.technique])).toEqual([
      ['high-roll', 'blade-high', 3, 'Strike'], ['low-roll', 'blade-low', 1, 'Guard'], ['own-gear', 'blade-own', 2, undefined],
    ])
    expect(marketListingView(gearListings, 'me', 'gear:scrap-blade', 'sell').listings.map(listing => listing.id)).toEqual(['high-roll', 'low-roll', 'own-gear'])
    expect(marketListingView(gearListings, 'me', 'gear:scrap-blade', 'mine').listings.map(listing => listing.id)).toEqual(['own-gear'])
    expect(marketListingView(gearListings, 'me', 'gear:scrap-blade', 'buy').listings).toEqual([])
    expect(gearListings).toEqual(before)
  })

  it('keeps absent focus unfiltered and distinct from invalid or empty explicit focus', () => {
    const before = structuredClone(itemListings)
    const unfiltered = marketListingView(itemListings, 'me', null, 'all')
    expect(unfiltered.target).toBeNull()
    expect(unfiltered.invalid).toBe(false)
    expect(unfiltered.listings.map(listing => listing.id)).toEqual(['own-buy', 'other-sell', 'fiber-sell', 'other-buy', 'own-sell', 'bud', 'gear'])
    expect(marketListingView(itemListings, 'me', null, 'mine').listings.map(listing => listing.id)).toEqual(['own-buy', 'own-sell'])
    expect(marketListingView(itemListings, 'me', '', 'all')).toEqual({ target: null, invalid: true, listings: [] })
    expect(itemListings).toEqual(before)
  })

  it('rejects malformed, retired, wrong-catalog and instance targets without falling back to all listings', () => {
    const before = structuredClone(gearListings)
    for (const focus of ['item:', 'gear:', 'scrap', 'item:retired-supply', 'gear:retired-gear', 'item:scrap-blade', 'gear:scrap', 'gear:blade-low', 'bud:pebbleback', 'item:__proto__', 'gear:constructor', 'item:scrap/extra', 'item%3Ascrap', 'item:Scrap', `item:${'x'.repeat(81)}`]) {
      expect(marketTarget(focus), focus).toBeNull()
      expect(marketListingView(gearListings, 'me', focus, 'all'), focus).toEqual({ target: null, invalid: true, listings: [] })
    }
    expect(gearListings).toEqual(before)
  })

  it('keeps a known definition distinct from an empty loaded snapshot', () => {
    expect(marketListingView(itemListings, 'me', 'item:quartz', 'all')).toEqual({
      target: { kind: 'item', id: 'quartz', name: 'Quartz', href: '#inventory/quartz' }, invalid: false, listings: [],
    })
  })

  it('retains own-posting exclusion only in the acquisition summary with the same positive definition matcher', () => {
    const world = { listings: itemListings, store: [], tradingUnlocked: true } as unknown as WorldView
    const before = structuredClone(world)
    expect(acquisitionMarket({ name: 'me' }, world, 'item:scrap')).toEqual({
      status: 'current', store: null, offerCount: 1, offerUnits: 5, lowestOffer: 9,
      orderCount: 1, orderUnits: 2, highestOrder: 5, tradingUnlocked: true,
    })
    expect(marketListingView(world.listings, 'me', 'item:scrap', 'all').listings.map(listing => listing.id)).toEqual(['own-buy', 'other-sell', 'other-buy', 'own-sell'])
    expect(world).toEqual(before)
    const equipmentWorld = { listings: gearListings, store: [], tradingUnlocked: true } as unknown as WorldView
    const equipmentBefore = structuredClone(equipmentWorld)
    expect(acquisitionMarket({ name: 'me' }, equipmentWorld, 'gear:scrap-blade')).toEqual({
      status: 'current', store: null, offerCount: 2, offerUnits: 2, lowestOffer: 18,
      orderCount: 0, orderUnits: 0, highestOrder: null, tradingUnlocked: true,
    })
    expect(equipmentWorld).toEqual(equipmentBefore)
  })
})
