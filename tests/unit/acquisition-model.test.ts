import { describe, expect, it } from 'vitest'
import type { MarketListing, WorldView } from '../../server/world-types.ts'
import { createPlayer } from '../../src/game/index.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { acquisitionMarket, equipmentAcquisition, marketTarget, MAX_EQUIPMENT_WISHES, MAX_MARKET_WATCHES, parseEquipmentWishes, parseMarketWatches, toggleEquipmentWish, toggleMarketWatch } from '../../src/ui/acquisition-model.ts'
import { materialPlan } from '../../src/ui/material-plan.ts'
import { defaultPreferences, parsePreferences } from '../../src/ui/preferences.ts'
import { itemName } from '../../src/ui/view-model.ts'

const itemOffer = (id: string, side: 'sell' | 'buy', owner: string, remaining: number, unitPrice: number): MarketListing => ({ id, owner, side, remaining, unitPrice, asset: { kind: 'item', itemId: 'scrap' } })
const gearOffer = (id: string, owner: string, remaining: number, bonus: number, unitPrice: number): MarketListing => ({ id, owner, side: 'sell', remaining, unitPrice, asset: { kind: 'gear', instanceId: `instance-${id}` }, gear: { id: `instance-${id}`, definitionId: 'scrap-blade', slot: 'weapon', bonus } })
const world = (listings: MarketListing[] = [], tradingUnlocked = true) => ({
  listings, tradingUnlocked, store: [{ itemId: 'scrap', quantity: 7, maxStock: 40, buyPrice: 6, sellPrice: 1 }],
}) as WorldView

describe('bounded acquisition preferences', () => {
  it('preserves older preferences and rejects malformed storage', () => {
    for (const raw of [null, '{broken', '{}', '{"equipmentWishes":null,"marketWatches":{}}']) {
      expect(parsePreferences(raw).equipmentWishes).toEqual([])
      expect(parsePreferences(raw).marketWatches).toEqual([])
    }
    const saved = { ...defaultPreferences(), equipmentWishes: ['scrap-blade'], marketWatches: ['item:scrap', 'gear:scrap-blade'] }
    expect(parsePreferences(JSON.stringify(saved))).toEqual(saved)
  })

  it('deduplicates, bounds and retains only syntactically safe IDs, including removable retired ones', () => {
    expect(MAX_EQUIPMENT_WISHES).toBe(3)
    expect(MAX_MARKET_WATCHES).toBe(6)
    expect(parseEquipmentWishes([null, 5, {}, '__proto__', '', 'scrap-blade', 'scrap-blade', 'retired-gear', 'fiber-vest', 'tide-shell'])).toEqual(['scrap-blade', 'retired-gear', 'fiber-vest'])
    expect(parseMarketWatches(['item:scrap', 'item:scrap', 'gear:retired', 'bud:pebbleback', 'item:__proto__', null, 'item:fiber', 'item:greens', 'item:minnow', 'gear:fiber-vest', 'item:resin'])).toEqual(['item:scrap', 'gear:retired', 'item:fiber', 'item:greens', 'item:minnow', 'gear:fiber-vest'])
    expect(parseEquipmentWishes(['x'.repeat(81)])).toEqual([])
    expect(parseMarketWatches(['item:' + 'x'.repeat(81)])).toEqual([])
  })

  it('requires known definitions to add, protects limits and allows retired entries to be removed', () => {
    const wishes = ['scrap-blade', 'bolt-slinger', 'fiber-vest']
    expect(toggleEquipmentWish(wishes, 'portal-tuner')).toEqual(wishes)
    expect(toggleEquipmentWish(wishes, 'scrap-blade')).toEqual(['bolt-slinger', 'fiber-vest'])
    expect(toggleEquipmentWish([], 'owned-scrap-blade')).toEqual([])
    expect(toggleEquipmentWish(['retired-gear'], 'retired-gear')).toEqual([])
    const watches = ['item:scrap', 'item:fiber', 'item:greens', 'item:minnow', 'gear:scrap-blade', 'gear:fiber-vest']
    expect(toggleMarketWatch(watches, 'item:resin')).toEqual(watches)
    expect(toggleMarketWatch(watches, 'gear:scrap-blade')).toEqual(['item:scrap', 'item:fiber', 'item:greens', 'item:minnow', 'gear:fiber-vest'])
    expect(toggleMarketWatch([], 'gear:owned-scrap-blade')).toEqual([])
    expect(toggleMarketWatch(['item:retired'], 'item:retired')).toEqual([])
  })
})

describe('equipment definition acquisition', () => {
  it('distinguishes definitions from actual instances and counts owned rolls without selecting one', () => {
    const state = createPlayer('me', 0, 'acquisition-fixture')
    state.equipment = [
      { id: 'first-roll', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Guard' },
      { id: 'second-roll', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike' },
    ]
    state.loadout.weapon = 'second-roll'
    const before = structuredClone(state)
    const view = equipmentAcquisition(state, 'scrap-blade')!
    expect(view.owned).toBe(2)
    expect(view.equip).toMatchObject([{ label: 'Melee Lv 1', met: true, current: 1 }])
    expect(view.recipes.map(recipe => recipe.id)).toEqual(['scrap-blade'])
    expect(view.recipes[0].recipe.inputs).toEqual({ scrap: 4, fiber: 1 })
    expect(equipmentAcquisition(state, 'second-roll')).toBeNull()
    expect(equipmentAcquisition(state, 'constructor')).toBeNull()
    expect(marketTarget('gear:second-roll')).toBeNull()
    expect(marketTarget('gear:scrap-blade')).toEqual({ kind: 'gear', id: 'scrap-blade', name: 'Scrap Blade', href: '#inventory/scrap-blade' })
    expect(marketTarget('item:scrap')).toEqual({ kind: 'item', id: 'scrap', name: 'Scrap', href: '#inventory/scrap' })
    expect([itemName('scrap-blade'), itemName('scrap'), itemName('unknown')]).toEqual(['Scrap Blade', 'Scrap', 'unknown'])
    expect(marketTarget('item:scrap-blade')).toBeNull()
    expect(state).toEqual(before)
  })

  it('uses live authoritative equip, crafting level and blueprint prerequisites', () => {
    const state = createPlayer('me', 0, 'acquisition-fixture')
    let view = equipmentAcquisition(state, 'tide-resonator')!
    expect(view.equip).toMatchObject([{ label: 'Resonance Lv 3', met: false, current: 1 }])
    expect(view.recipes[0].requirements.map(requirement => [requirement.kind, requirement.met])).toEqual([['level', false], ['discovery', false]])
    state.xp.Resonance = xpForLevel(3, 'tender')
    state.xp.Crafting = xpForLevel(25, 'tender')
    view = equipmentAcquisition(state, 'tide-resonator')!
    expect(view.equip[0].met).toBe(true)
    expect(view.recipes[0].requirements.map(requirement => requirement.met)).toEqual([true, false])
    state.discoveries.push('tide-resonator')
    expect(equipmentAcquisition(state, 'tide-resonator')!.recipes[0].requirements.every(requirement => requirement.met)).toBe(true)
  })

  it('feeds a selected finite gear recipe into the existing material planner without counting owned gear as ingredients', () => {
    const state = createPlayer('me', 0, 'acquisition-fixture')
    state.inventory = { scrap: 3, fiber: 1 }
    state.equipment = [{ id: 'owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3 }]
    const before = structuredClone(state)
    const recipe = equipmentAcquisition(state, 'scrap-blade')!.recipes[0]
    const plan = materialPlan(state, { kind: 'craft', recipeId: recipe.id, count: 2 })
    expect(plan.output).toEqual({ itemId: 'scrap-blade', quantity: 2 })
    expect(plan.direct).toEqual({ scrap: 8, fiber: 2 })
    expect(plan.lines.map(line => [line.itemId, line.needed, line.fromInventory, line.acquire])).toEqual([['scrap', 8, 3, 5], ['fiber', 2, 1, 1]])
    expect(state).toEqual(before)
  })
})

describe('reliable current market snapshots', () => {
  it('distinguishes no data, failed refresh and a loaded empty market from retired targets', () => {
    expect(acquisitionMarket({ name: 'me' }, null, 'item:scrap')).toEqual({ status: 'loading' })
    expect(acquisitionMarket({ name: 'me' }, null, 'item:scrap', true)).toEqual({ status: 'unavailable' })
    expect(acquisitionMarket({ name: 'me' }, world(), 'item:scrap', true)).toEqual({ status: 'unavailable' })
    expect(acquisitionMarket({ name: 'me' }, world(), 'gear:unknown')).toEqual({ status: 'retired' })
    expect(acquisitionMarket({ name: 'me' }, world(), 'item:quartz')).toMatchObject({ status: 'current', store: null, offerCount: 0, offerUnits: 0, lowestOffer: null, orderCount: 0, highestOrder: null })
  })

  it('counts only other players positive open offers and funded orders for the selected item', () => {
    const snapshot = world([
      itemOffer('a', 'sell', 'alice', 2, 9), itemOffer('b', 'sell', 'bob', 4, 7),
      itemOffer('own', 'sell', 'me', 50, 1), itemOffer('sold', 'sell', 'alice', 0, 1),
      itemOffer('buy-a', 'buy', 'alice', 8, 4), itemOffer('buy-b', 'buy', 'bob', 3, 5),
      itemOffer('buy-own', 'buy', 'me', 50, 20), itemOffer('buy-filled', 'buy', 'alice', 0, 100),
      { ...itemOffer('other-item', 'sell', 'bob', 99, 1), asset: { kind: 'item', itemId: 'fiber' } },
      gearOffer('gear', 'bob', 1, 3, 2),
    ])
    const before = structuredClone(snapshot)
    expect(acquisitionMarket({ name: 'me' }, snapshot, 'item:scrap')).toEqual({
      status: 'current', store: { itemId: 'scrap', quantity: 7, maxStock: 40, buyPrice: 6, sellPrice: 1 },
      offerCount: 2, offerUnits: 6, lowestOffer: 7, orderCount: 2, orderUnits: 11, highestOrder: 5, tradingUnlocked: true,
    })
    expect(snapshot).toEqual(before)
  })

  it('matches gear definitions across differing actual rolls, excluding instance IDs and unavailable payloads', () => {
    const snapshot = world([
      gearOffer('low', 'alice', 1, 1, 12), gearOffer('high', 'bob', 1, 3, 30),
      gearOffer('own', 'me', 1, 3, 1), gearOffer('sold', 'bob', 0, 3, 1),
      { ...gearOffer('missing-payload', 'bob', 1, 3, 1), gear: undefined },
      { ...gearOffer('misleading-instance', 'bob', 1, 3, 1), asset: { kind: 'gear', instanceId: 'scrap-blade' }, gear: { id: 'scrap-blade', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3 } },
    ], false)
    expect(acquisitionMarket({ name: 'me' }, snapshot, 'gear:scrap-blade')).toEqual({ status: 'current', store: null, offerCount: 2, offerUnits: 2, lowestOffer: 12, orderCount: 0, orderUnits: 0, highestOrder: null, tradingUnlocked: false })
  })

  it('recomputes remaining stock and offers after a refreshed world response, with no inferred history', () => {
    const snapshot = world([itemOffer('offer', 'sell', 'alice', 5, 9)])
    expect(acquisitionMarket({ name: 'me' }, snapshot, 'item:scrap')).toMatchObject({ offerUnits: 5, lowestOffer: 9, store: { quantity: 7 } })
    snapshot.store[0].quantity = 0
    snapshot.listings[0].remaining = 0
    expect(acquisitionMarket({ name: 'me' }, snapshot, 'item:scrap')).toMatchObject({ offerUnits: 0, lowestOffer: null, store: { quantity: 0 } })
  })

  it('summarizes only the bounded loaded snapshot when a matching offer falls outside it', () => {
    const all = Array.from({ length: 100 }, (_, index): MarketListing => ({ ...itemOffer(`recent-${index}`, 'sell', 'alice', 1, 3), asset: { kind: 'item', itemId: 'fiber' } }))
    const omitted = itemOffer('older-scrap', 'sell', 'bob', 5, 2)
    const loaded = world([...all, omitted].slice(0, 100))
    expect(acquisitionMarket({ name: 'me' }, loaded, 'item:scrap')).toMatchObject({ status: 'current', offerCount: 0, offerUnits: 0, lowestOffer: null })
    expect(acquisitionMarket({ name: 'me' }, world([omitted]), 'item:scrap')).toMatchObject({ offerCount: 1, offerUnits: 5, lowestOffer: 2 })
  })
})
