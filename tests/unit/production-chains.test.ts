import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/catalog.ts'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { compileProductionChain, productionChainConfirmation, productionChainPreview } from '../../src/game/production-chains.ts'
import type { GameCommand, GameState } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const craft = (recipeId: string, count: number, markMaker?: boolean) => ({ kind: 'craft' as const, recipeId, count, ...(markMaker === undefined ? {} : { markMaker }) })
const base = (inventory: Record<string, number> = {}): GameState => ({ ...progressedFixture('Chains', 0), inventory })
const tunerStock = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 }
const tunerOrders = [craft('portal-compound', 1), craft('portal-tuner', 2)]
const mealStock = { 'mirror-stew': 1, 'trail-stew': 1, minnow: 1, greens: 1, skater: 2, 'mirror-bloom': 2, eel: 3, 'tide-kelp': 3 }
const mealOrders = [craft('trail-stew', 1), craft('mirror-stew', 2), craft('tide-stew', 3)]

function confirmed(state: GameState, root = craft('portal-tuner', 2), workerId = 'tender'): GameCommand {
  const preview = productionChainPreview(publicState(state), root, workerId)
  expect(preview.error).toBeUndefined()
  expect(preview.expected).toBeTypeOf('string')
  return { type: 'applyProductionChain', root, workerId, choices: {}, expected: preview.expected! }
}

describe('bounded production-chain compilation', () => {
  it('compiles held stock and missing intermediates in execution order without mutating anything', () => {
    const state = base(tunerStock)
    const before = structuredClone(state)
    const result = compileProductionChain(publicState(state), craft('portal-tuner', 2))
    // Two tuners each consume one compound. One is held; exactly one must be made first.
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual(tunerOrders)
    expect(result.materials.direct).toEqual({ scrap: 4, fiber: 4, 'portal-compound': 2 })
    expect(state).toEqual(before)
    const marked = compileProductionChain(publicState(state), craft('portal-tuner', 2, true))
    expect(marked.orders).toEqual([craft('portal-compound', 1), craft('portal-tuner', 2, true)])
  })

  it('uses held meals before recursively producing the precise remaining three-stage chain', () => {
    // Three tide meals need three mirror meals; one is held. Two mirror meals need two
    // trail meals; one is held. Thus only one trail, two mirror, three tide cycles run.
    const result = compileProductionChain(publicState(base(mealStock)), craft('tide-stew', 3))
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual(mealOrders)
  })

  it('fits the existing six-order bound for a full capture chain without adding gathering orders', () => {
    const state = base({ scrap: 3, quartz: 1, 'portal-dust': 2, greens: 2, basalt: 1, resin: 1, 'mirror-bloom': 1, driftwood: 1, eel: 1 })
    const result = compileProductionChain(publicState(state), craft('tide-kit', 1))
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual([
      craft('capture-kit', 1), craft('portal-compound', 2), craft('prism-kit', 1),
      craft('prism-compound', 1), craft('tide-compound', 1), craft('tide-kit', 1),
    ])
  })

  it('combines repeated shared dependencies and rounds outputs once across branches', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { 'prism-compound': 1, 'tide-compound': 1 }
    catalog.recipes['prism-compound'].inputs = { 'portal-compound': 3 }
    catalog.recipes['tide-compound'].inputs = { 'portal-compound': 1 }
    catalog.recipes['portal-compound'].inputs = { scrap: 3 }
    catalog.recipes['portal-compound'].output = { itemId: 'portal-compound', quantity: 2 }
    // Four compounds consumed, one held: two cycles make four more, leaving one surplus.
    const result = compileProductionChain(publicState(base({ scrap: 6, 'portal-compound': 1 })), craft('capture-kit', 1), {}, catalog)
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual([craft('portal-compound', 2), craft('prism-compound', 1), craft('tide-compound', 1), craft('capture-kit', 1)])
    expect(result.materials.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 4, fromInventory: 1, produced: 4, cycles: 2 })
  })

  it('does not let an earlier intermediate spend stock still needed by the final recipe', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { 'portal-compound': 1, 'prism-compound': 1 }
    catalog.recipes['prism-compound'].inputs = { 'portal-compound': 1 }
    catalog.recipes['portal-compound'].inputs = { scrap: 3 }
    catalog.recipes['portal-compound'].output = { itemId: 'portal-compound', quantity: 2 }
    // The held compound is allocated to the final kit. Producing the additional compound
    // must precede the prism cycle even though the root's first ingredient is already held.
    const result = compileProductionChain(publicState(base({ 'portal-compound': 1, scrap: 3 })), craft('capture-kit', 1), {}, catalog)
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual([craft('portal-compound', 1), craft('prism-compound', 1), craft('capture-kit', 1)])
  })

  it('requires already-held leaves and explicit recipe alternatives; pending output is not physical inventory', () => {
    const state = base({ scrap: 4, fiber: 4, greens: 2 })
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] } }
    expect(compileProductionChain(publicState(state), craft('portal-tuner', 2)).error).toBeTruthy()
    const catalog = structuredClone(CATALOG)
    catalog.recipes = { ...catalog.recipes, 'alternate-compound': { ...catalog.recipes['portal-compound'], inputs: { scrap: 4 } } }
    const alternatives = base({ scrap: 4, greens: 2 })
    expect(compileProductionChain(publicState(alternatives), craft('brood-tonic', 1), {}, catalog).error).toBeTruthy()
    expect(compileProductionChain(publicState(alternatives), craft('brood-tonic', 1), { 'portal-compound': 'alternate-compound' }, catalog).orders)
      .toEqual([craft('alternate-compound', 1), craft('brood-tonic', 1)])
    expect(compileProductionChain(publicState(alternatives), craft('brood-tonic', 1), { 'portal-compound': null }, catalog).error).toBeTruthy()
    expect(compileProductionChain(publicState(alternatives), craft('brood-tonic', 1), { 'portal-compound': 'retired' }, catalog).error).toBeTruthy()
  })

  it('rejects cycles, missing references, invalid counts and more than six compiled orders', () => {
    const state = base({ scrap: 10 })
    const cyclic = structuredClone(CATALOG)
    cyclic.recipes['portal-compound'].inputs = { 'prism-compound': 1 }
    cyclic.recipes['prism-compound'].inputs = { 'portal-compound': 1 }
    expect(compileProductionChain(publicState(state), craft('portal-compound', 1), {}, cyclic).error).toBeTruthy()
    for (const id of ['missing', 'constructor', '__proto__']) expect(compileProductionChain(publicState(state), craft(id, 1)).error).toBeTruthy()
    for (const count of [0, -1, 1.5, 10_001, Infinity, NaN]) expect(compileProductionChain(publicState(state), craft('capture-kit', count)).error).toBeTruthy()
    const long = structuredClone(CATALOG)
    const ids = ['capture-kit', 'portal-compound', 'prism-compound', 'tide-compound', 'trail-stew', 'mirror-stew', 'tide-stew']
    ids.forEach((id, index) => { long.recipes[id].inputs = { [ids[index + 1] ?? 'scrap']: 1 } })
    const overflow = compileProductionChain(publicState(state), craft('capture-kit', 1), {}, long)
    expect(overflow.error).toBeTruthy()
    expect(overflow.orders).toEqual([])
  })
})

describe('chain confirmation and ordinary authoritative execution', () => {
  it('matches manually configuring the expected queue and replaces only selected partial work', () => {
    let state = base(tunerStock)
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } }, 0).state
    state = applyCommand(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 8 } }, 0).state
    state = applyCommand(state, { type: 'pauseActivity', workerId: state.buds[1].id }, 500).state
    state = advance(state, 1_000).state
    const before = structuredClone(state)
    const command = confirmed(state)
    const applied = applyCommand(state, command, state.lastAt).state
    let manual = applyCommand(state, { type: 'startActivity', order: tunerOrders[0] }, state.lastAt).state
    manual = applyCommand(manual, { type: 'queueActivity', order: tunerOrders[1] }, state.lastAt).state
    expect(applied).toEqual(manual)
    expect(applied.activities.tender).toMatchObject({ order: tunerOrders[0], queue: [tunerOrders[1]], remainingCount: 1, remainingMs: 5_000, nextAt: 6_000 })
    expect(applied.activities[state.buds[1].id]).toEqual(before.activities[state.buds[1].id])
    expect(applied.inventory).toEqual(before.inventory)
    expect(applied.pendingRewards).toEqual(before.pendingRewards)
    expect(state).toEqual(before)
  })

  it('checks every recipe and worker before mutation, including the final blueprint and Bud skill restrictions', () => {
    const state = base({ scrap: 3, basalt: 2, driftwood: 3, eel: 1, 'portal-compound': 1, resin: 1, 'mirror-bloom': 1 })
    const root = craft('tide-resonator', 1)
    const command = confirmed(state, root)
    state.discoveries = []
    const before = structuredClone(state)
    expect(() => applyCommand(state, command, 0)).toThrow(/Discover|patrol|prerequisite/i)
    expect(state).toEqual(before)
    const mixed = base(tunerStock)
    expect(productionChainPreview(publicState(mixed), craft('portal-tuner', 2), mixed.buds[0].id).error).toBeTruthy()
    mixed.buds[0].speciesId = 'beaconorb' // Both aptitudes exist, but one Bud's queue still cannot cross skills.
    expect(productionChainPreview(publicState(mixed), craft('portal-tuner', 2), mixed.buds[0].id).error).toMatch(/assigned skill/)
    expect(productionChainPreview(publicState(mixed), craft('portal-tuner', 2), 'another-account-worker').error).toMatch(/unavailable/)
    expect(productionChainPreview(publicState(base(mealStock)), craft('tide-stew', 3), base().buds[5].id).error).toBeUndefined()
  })

  it('requires renewed confirmation when compiled orders or selected configured work change, but ordinary ticks stay valid', () => {
    let state = base(tunerStock)
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } }, 0).state
    const command = confirmed(state)
    const progressed = advance(state, 1_000).state
    expect(productionChainConfirmation(publicState(state), 'tender', tunerOrders))
      .toBe(productionChainConfirmation(publicState(progressed), 'tender', tunerOrders))
    expect(() => applyCommand(progressed, command, 1_000)).not.toThrow()
    const changedStock = structuredClone(state)
    changedStock.inventory['portal-compound'] = 2
    const before = structuredClone(changedStock)
    expect(() => applyCommand(changedStock, command, 0)).toThrow(/changed/i)
    expect(changedStock).toEqual(before)
    // Extra held leaves change the stock assumptions without changing any fixed order.
    // Such an acquisition is safe to accept against the same selected configured work.
    const sameOrders = structuredClone(state)
    sameOrders.inventory['portal-dust'] += 3
    expect(compileProductionChain(publicState(sameOrders), craft('portal-tuner', 2)).orders).toEqual(tunerOrders)
    const allowed = applyCommand(sameOrders, command, 0).state
    expect(allowed.activities.tender).toMatchObject({ order: tunerOrders[0], queue: [tunerOrders[1]] })
    expect(allowed.inventory).toEqual(sameOrders.inventory)
    const insufficient = structuredClone(state)
    delete insufficient.inventory.greens
    expect(() => applyCommand(insufficient, command, 0)).toThrow(/Hold all required leaf materials first/)
    const changedWork = applyCommand(state, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } }, 0).state
    expect(() => applyCommand(changedWork, command, 0)).toThrow(/changed/i)
    const changedBoth = applyCommand(sameOrders, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } }, 0).state
    expect(() => applyCommand(changedBoth, command, 0)).toThrow(/changed/i)
  })

  it('has identical online/offline results and consumes all inputs only at ordinary completion', () => {
    const state = base(mealStock)
    const applied = applyCommand(state, confirmed(state, craft('tide-stew', 3)), 0).state
    expect(applied.inventory).toEqual(mealStock)
    const offline = advance(applied, 41_000).state
    const online = [1_000, 5_000, 14_000, 17_000, 30_000, 41_000].reduce((next, at) => advance(next, at).state, applied)
    expect(offline).toEqual(online)
    expect(offline.inventory).toEqual({ 'tide-stew': 3 })
    expect(offline.stats.crafted).toBe(state.stats.crafted + 6)
    expect(offline.activities.tender).toMatchObject({ status: 'complete', queue: [], remainingCount: 0 })
  })

  it('keeps fixed queued cycles through external spending and recovers using normal shortage rules', () => {
    const state = base(tunerStock)
    const applied = applyCommand(state, confirmed(state), 0).state
    let current = advance(applied, 5_000).state
    expect(current.inventory['portal-compound']).toBe(2)
    current.inventory.scrap -= 2 // Another explicit consumer spends two of the unreserved units.
    current = advance(current, 12_000).state
    expect(current.equipment).toHaveLength(1)
    expect(current.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 1, order: craft('portal-tuner', 2), stopReason: 'Missing required inputs.' })
    current.inventory.scrap = 2
    const recovered = advance(current, 19_000).state
    expect(recovered.equipment).toHaveLength(2)
    expect(recovered.stats.crafted).toBe(state.stats.crafted + 3)
    expect(recovered.activities.tender.status).toBe('complete')
  })

  it('preserves pending output and full-storage waiting, then recovers without duplicate output', () => {
    const state = base(tunerStock)
    const fullGear = inventoryCapacity(state) - Object.keys(state.inventory).length
    for (let index = 0; index < fullGear; index++) state.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    state.pendingRewards = { tender: { items: { minnow: 1 }, gear: [] } }
    const applied = applyCommand(state, confirmed(state), 0).state
    expect(applied.activities.tender.status).toBe('blocked')
    expect(applied.pendingRewards).toEqual(state.pendingRewards)
    expect(applied.inventory).toEqual(tunerStock)
    applied.equipment.pop()
    const recovered = advance(applied, 19_000).state
    expect(recovered.pendingRewards).toEqual({})
    expect(recovered.inventory).toEqual({ minnow: 1 })
    expect(recovered.equipment).toHaveLength(fullGear + 1)
    expect(recovered.stats.crafted).toBe(state.stats.crafted + 3)
  })

  it('keeps command and MCP boundaries bounded and rejects malformed chain intent', () => {
    const command = confirmed(base(tunerStock))
    expect(commandSchema.safeParse(command).success).toBe(true)
    expect(() => assertGameCommand(command)).not.toThrow()
    for (const invalid of [
      { ...command, workerId: '' }, { ...command, root: { kind: 'gather', nodeId: 'earth-scrap', count: 1 } },
      { ...command, root: craft('portal-tuner', 0) }, { ...command, root: { ...craft('portal-tuner', 1), count: null } },
      { ...command, choices: { 'portal-compound': 4 } }, { ...command, expected: '' }, { ...command, accountId: 'foreign' },
    ]) {
      expect(commandSchema.safeParse(invalid).success).toBe(false)
      expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
    }
  })
})
