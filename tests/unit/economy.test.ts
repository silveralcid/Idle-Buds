import { describe, expect, it } from 'vitest'
import { STORE } from '../../server/market.ts'
import { fillTax, MARKET_TAX } from '../../src/game/market-rules.ts'
import { CATALOG } from '../../src/data/catalog.ts'
import { ITEM_ROLE, itemSources, itemUses } from '../../src/data/item-index.ts'

describe('general store', () => {
  it('buys for more than it pays and keeps stock within its cap', () => {
    for (const line of STORE) {
      expect(CATALOG.items[line.itemId], line.itemId).toBeDefined()
      expect(line.buyPrice, line.itemId).toBeGreaterThan(line.sellPrice)
      expect(line.quantity).toBeGreaterThan(0)
      expect(line.quantity).toBeLessThanOrEqual(line.maxStock)
    }
    expect(new Set(STORE.map((line) => line.itemId)).size).toBe(STORE.length)
  })

  it('never lets a craft round trip through the store profit', () => {
    const line = (id: string) => STORE.find((entry) => entry.itemId === id)
    const crafted = STORE.filter((entry) => Object.values(CATALOG.recipes).some((recipe) => 'itemId' in recipe.output && recipe.output.itemId === entry.itemId))
    expect(crafted.map((entry) => entry.itemId).sort()).toEqual(['capture-kit', 'trail-stew'])
    for (const out of crafted) {
      const recipe = Object.values(CATALOG.recipes).find((entry) => 'itemId' in entry.output && entry.output.itemId === out.itemId)!
      const quantity = (recipe.output as { quantity: number }).quantity
      const inputs = Object.entries(recipe.inputs)
      expect(inputs.every(([id]) => line(id)), out.itemId).toBe(true)
      expect(inputs.reduce((sum, [id, amount]) => sum + line(id)!.buyPrice * amount, 0), out.itemId).toBeGreaterThan(out.sellPrice * quantity)
      expect(out.sellPrice * quantity, out.itemId).toBeLessThanOrEqual(inputs.reduce((sum, [id, amount]) => sum + line(id)!.sellPrice * amount, 0))
    }
  })
})

describe('fill tax', () => {
  it('uses the selected round-down rule (E01 C2) by default', () => {
    expect(MARKET_TAX.rounding).toBe('floor')
    expect([1, 2, 9, 19, 20, 100].map((gross) => fillTax(gross, false))).toEqual([0, 0, 0, 0, 1, 5])
    expect(fillTax(30, false)).toBe(1)
  })

  it('the former round-up rule (C0/C1) never takes the whole fill', () => {
    expect([1, 2, 9, 19, 20, 100].map((gross) => fillTax(gross, false, 'ceil'))).toEqual([0, 1, 1, 1, 1, 5])
    expect([1, 2, 9, 19, 20, 100].map((gross) => fillTax(gross, true, 'ceil'))).toEqual([0, 1, 1, 1, 1, 3])
    expect(fillTax(30, false, 'ceil')).toBe(2)
  })

  it('rounds down without ever exceeding the rate', () => {
    expect([1, 2, 9, 19, 20, 100].map((gross) => fillTax(gross, false, 'floor'))).toEqual([0, 0, 0, 0, 1, 5])
    expect([1, 2, 9, 19, 20, 100].map((gross) => fillTax(gross, true, 'floor'))).toEqual([0, 0, 0, 0, 0, 3])
    for (let gross = 1; gross <= 2_000; gross += 1) {
      expect(fillTax(gross, false, 'floor')).toBeLessThanOrEqual(gross * MARKET_TAX.rate / 100)
      expect(fillTax(gross, true, 'floor')).toBeLessThanOrEqual(gross * MARKET_TAX.discountRate / 100)
      expect(fillTax(gross, false)).toBeLessThan(gross)
    }
  })
})

describe('item roles', () => {
  const ids = [...Object.keys(CATALOG.items), ...Object.keys(CATALOG.gear)]

  it('names a role for every item and gear id and nothing else', () => {
    expect(Object.keys(ITEM_ROLE).sort()).toEqual([...ids].sort())
    for (const id of Object.keys(CATALOG.gear)) expect(ITEM_ROLE[id], id).toBe('permanent')
    for (const id of ['trail-stew', 'capture-kit', 'brood-tonic']) expect(ITEM_ROLE[id], id).toBe('repeat')
    for (const id of ['scrap', 'portal-dust', 'portal-compound']) expect(ITEM_ROLE[id], id).toBe('input')
  })

  it('gives every non-permanent item a source and a consumer', () => {
    for (const id of ids.filter((entry) => ITEM_ROLE[entry] !== 'permanent')) {
      expect(itemSources(id).length, `${id} source`).toBeGreaterThan(0)
      expect(itemUses(id).length, `${id} consumer`).toBeGreaterThan(0)
    }
    for (const id of Object.keys(CATALOG.gear)) expect(itemSources(id).length, `${id} source`).toBeGreaterThan(0)
  })
})
