/// <reference lib="dom" />
import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/catalog.ts'
import { itemSources, itemUses } from '../../src/data/item-index.ts'
import { createPlayer } from '../../src/game/index.ts'
import { sourceViews, useViews } from '../../src/ui/goals-model.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import type { WorldView } from '../../server/world-types.ts'

const state = () => progressedFixture('Collector', 2_000_000)
const market = (): Pick<WorldView, 'store' | 'listings' | 'tradingUnlocked'> => ({ store: [], listings: [], tradingUnlocked: true })

describe('canonical item relationships', () => {
  it('finds the missing one-time challenge rewards and repeat grants independently', () => {
    expect(itemSources('tide-shell')).toContainEqual({ kind: 'challenge', challengeId: 'tide-leviathan', reward: 'firstClear', quantity: 1 })
    expect(itemSources('portal-compound')).toContainEqual({ kind: 'challenge', challengeId: 'bramble-warden', reward: 'firstClear', quantity: 6 })
    expect(itemSources('portal-dust')).toContainEqual({ kind: 'challenge', challengeId: 'bramble-warden', reward: 'repeat', quantity: 2 })
    expect(itemSources('prism-compound')).toContainEqual({ kind: 'challenge', challengeId: 'prism-swarm', reward: 'firstClear', quantity: 8 })
    expect(itemSources('quartz')).toContainEqual({ kind: 'challenge', challengeId: 'prism-swarm', reward: 'repeat', quantity: 3 })
    expect(itemSources('tide-kelp')).toContainEqual({ kind: 'challenge', challengeId: 'tide-leviathan', reward: 'repeat', quantity: 2 })
  })

  it('finds every current clan contribution and reusable gear without treating them as recipes', () => {
    expect(itemUses('fiber')).toContainEqual({ kind: 'clan', goalId: 'bramble-bundle', name: 'Bramble Bundle', target: 40 })
    expect(itemUses('trail-stew')).toContainEqual({ kind: 'clan', goalId: 'field-rations', name: 'Field Rations', target: 10 })
    expect(itemUses('capture-kit')).toContainEqual({ kind: 'clan', goalId: 'capture-cache', name: 'Capture Cache', target: 10 })
    expect(itemUses('tide-shell')).toContainEqual({ kind: 'equip', slot: 'armor', skill: 'Resonance', level: 22 })
    expect(useViews(state(), 'fiber')).toContainEqual({ label: 'Bramble Bundle', href: '#community', detail: 'Optional clan contribution · 40 total when this goal is active' })
  })

  it('uses altered canonical definitions rather than hardcoded reward lists', () => {
    const catalog = structuredClone(CATALOG)
    catalog.challenges['bramble-warden'].firstClear = { items: { scrap: 7 } }
    expect(itemSources('scrap', catalog)).toContainEqual({ kind: 'challenge', challengeId: 'bramble-warden', reward: 'firstClear', quantity: 7 })
    expect(itemSources('portal-compound', catalog).some(source => source.kind === 'challenge')).toBe(false)
    expect(itemSources('scrap').some(source => source.kind === 'challenge')).toBe(false)
  })

  it('does not invent relationships or a purchasing source for unknown definitions', () => {
    for (const id of ['missing-item', '__proto__', 'constructor']) {
      expect(itemSources(id)).toEqual([])
      expect(itemUses(id)).toEqual([])
      expect(sourceViews(state(), id)).toEqual([])
    }
  })
})

describe('conditional acquisition views', () => {
  it('marks first clear as one time and removes availability after a clear at timestamp zero', () => {
    const view = state()
    expect(sourceViews(view, 'portal-compound').find(source => source.label.includes('Bramble Warden'))).toMatchObject({ available: true, label: 'Bramble Warden · First clear (one time)' })
    view.challenges = { 'bramble-warden': { attempts: 1, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: true, waves: [] } } }
    expect(sourceViews(view, 'portal-compound').find(source => source.label.includes('Bramble Warden'))).toMatchObject({ available: false, requirement: 'First-clear reward already earned' })
    expect(sourceViews(view, 'portal-dust').find(source => source.label.includes('Bramble Warden'))).toMatchObject({ available: true, label: 'Bramble Warden · Repeat clears' })
  })

  it('explains repeat eligibility, locked zones, formations and cooldowns with existing requirements', () => {
    const fresh = createPlayer('Fresh', 0, 'relations')
    expect(sourceViews(fresh, 'tide-shell').find(source => source.label.includes('Leviathan'))?.requirement).toBe('Hollowtide access')
    expect(sourceViews(fresh, 'portal-compound').find(source => source.label.includes('Warden'))?.requirement).toBe('Add a Bud to your formation')
    const view = state()
    expect(sourceViews(view, 'quartz').find(source => source.label.includes('Swarm'))?.requirement).toBe('Clear once before repeat rewards become available')
    view.challenges = { 'prism-swarm': { attempts: 1, clears: 1, firstClearAt: view.lastAt, lastAt: view.lastAt, last: { won: true, waves: [] } } }
    expect(sourceViews(view, 'quartz').find(source => source.label.includes('Swarm'))?.requirement).toBe('Ready in 30m 0s')
  })

  it('never promises stock without current world data', () => {
    const view = sourceViews(state(), 'scrap').at(-1)
    expect(view).toMatchObject({ label: 'Market', available: false, detail: 'Purchase · Player-dependent supply' })
    expect(sourceViews(state(), 'scrap', market()).at(-1)?.requirement).toBe('No matching player listings')
  })

  it('shows the actual store listing and checks stock, affordability and space for one unit', () => {
    const view = state()
    const world = market()
    world.store = [{ itemId: 'scrap', quantity: 4, maxStock: 40, buyPrice: 6, sellPrice: 1 }]
    const store = () => sourceViews(view, 'scrap', world).find(source => source.label === 'General store')
    expect(store()).toMatchObject({ available: true, detail: 'Purchase · 4 in stock · 6 coins each' })
    view.coins = 5
    expect(store()?.requirement).toBe('Need 6 coins')
    world.store[0].quantity = 0
    expect(store()?.requirement).toBe('Out of stock')
    world.store[0].quantity = 4
    view.coins = 10
    delete view.inventory.scrap
    view.storageReservations = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`hold-${i}`, { kind: 'gear' as const }]))
    expect(store()?.requirement).toBe('Free an inventory slot')
  })

  it('checks market unlock, excludes own and exhausted listings, and sees eligible item/gear offers', () => {
    const view = state()
    const world = market()
    world.listings = [{ id: 'sell', owner: view.name, side: 'sell', asset: { kind: 'item', itemId: 'scrap' }, remaining: 1, unitPrice: 1 }]
    const listing = () => sourceViews(view, 'scrap', world).at(-1)
    expect(listing()?.requirement).toBe('No matching player listings')
    world.listings[0].owner = 'Other'
    world.listings[0].remaining = 0
    expect(listing()?.available).toBe(false)
    world.listings[0].remaining = 1
    expect(listing()?.available).toBe(true)
    world.tradingUnlocked = false
    expect(listing()?.requirement).toBe('Gather five items or finish a recipe to unlock trading')
    world.tradingUnlocked = true
    world.listings = [{ id: 'gear', owner: 'Other', side: 'sell', asset: { kind: 'gear', instanceId: 'shell' }, remaining: 1, unitPrice: 10, gear: { id: 'shell', definitionId: 'tide-shell', slot: 'armor', bonus: 6 } }]
    expect(sourceViews(view, 'tide-shell', world).at(-1)?.available).toBe(true)
    view.coins = 9
    expect(sourceViews(view, 'tide-shell', world).at(-1)?.requirement).toBe('Need 10 coins')
  })
})
