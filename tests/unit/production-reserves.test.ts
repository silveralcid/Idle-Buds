import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/catalog.ts'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { materialPlan } from '../../src/game/material-plan.ts'
import { compileProductionChain, productionChainPreview } from '../../src/game/production-chains.ts'
import { isProductionInput, productionInputStock, productionReserveFloor } from '../../src/game/production-reserves.ts'
import type { GameCommand, GameState } from '../../src/game/types.ts'
import { productionRecovery } from '../../src/ui/production-recovery-model.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { preparedFixture, progressedFixture } from '../../tools/fixtures.ts'

const craft = (recipeId: string, count = 1) => ({ kind: 'craft' as const, recipeId, count })
const base = (inventory: Record<string, number> = {}): GameState => ({ ...progressedFixture('Reserves', 0), inventory })
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const floor = (state: GameState, itemId: string, value: number, at = state.lastAt) => run(state, { type: 'setProductionReserve', itemId, floor: value }, at)
const start = (state: GameState, recipeId = 'capture-kit', count = 1, at = state.lastAt) => run(state, { type: 'startActivity', order: craft(recipeId, count) }, at)

function heldKit(count = 1) {
  const running = start(base({ scrap: 9 }), 'capture-kit', count)
  return advance(floor(running, 'scrap', 7, 2_000), 5_000).state
}

describe('bounded production-input floors', () => {
  it('matches the baseline when settings are missing, empty or explicitly removed', () => {
    const state = base({ scrap: 6 })
    const baseline = advance(start(state, 'capture-kit', 2), 10_000).state
    const empty = advance(start({ ...state, productionReserves: {} }, 'capture-kit', 2), 10_000).state
    delete empty.productionReserves
    expect(empty).toEqual(baseline)
    const removed = floor(floor(state, 'scrap', 10), 'scrap', 0)
    expect(removed.productionReserves).toBeUndefined()
    expect(advance(start(removed, 'capture-kit', 2), 10_000).state).toEqual(baseline)
    expect(baseline.inventory).toEqual({ 'capture-kit': 2 })
  })

  it('distinguishes physical, protected, spendable and missing floor stock without counting pending output', () => {
    const state = base({ scrap: 1 })
    state.productionReserves = { scrap: 3 }
    state.pendingRewards = { tender: { items: { scrap: 10 }, gear: [] } }
    const before = structuredClone(state)
    expect(productionInputStock(state, 'scrap')).toEqual({ owned: 1, floor: 3, protected: 1, spendable: 0, floorDeficit: 2 })
    state.inventory.scrap = 5
    expect(productionInputStock(state, 'scrap')).toEqual({ owned: 5, floor: 3, protected: 3, spendable: 2, floorDeficit: 0 })
    state.inventory.scrap = 1
    expect(state).toEqual(before)
    expect(isProductionInput('scrap')).toBe(true)
    for (const id of ['coins', 'scrap-blade', 'retired', '__proto__', 'constructor']) expect(isProductionInput(id)).toBe(false)
  })

  it.each([2, 3, 5, 6, 7])('checks floor plus one complete input consumption against %i physical Scrap', (owned) => {
    const state = start(floor(base({ scrap: owned }), 'scrap', 3))
    const completed = advance(state, 5_000).state
    if (owned < 6) {
      expect(state.activities.tender).toMatchObject({ status: 'blocked', remainingMs: 5_000, nextAt: null })
      expect(completed.inventory).toEqual({ scrap: owned })
      expect(completed.stats.crafted).toBe(state.stats.crafted)
      expect(completed.activities.tender.reserveHeld).toBeUndefined()
    } else {
      expect(state.activities.tender.status).toBe('running')
      expect(completed.inventory).toEqual({ scrap: owned - 3, 'capture-kit': 1 })
      expect(completed.activities.tender.status).toBe('complete')
    }
  })

  it('accepts eight floors up to 10,000 and rejects excess or invalid new settings atomically', () => {
    let state = base()
    for (const id of ['scrap', 'fiber', 'quartz', 'basalt', 'greens', 'minnow', 'skater', 'eel']) state = floor(state, id, 10_000)
    expect(Object.keys(state.productionReserves!)).toHaveLength(8)
    const before = structuredClone(state)
    expect(() => floor(state, 'portal-dust', 1)).toThrow(/eight/i)
    for (const id of ['coins', 'scrap-blade', 'retired', '__proto__', 'constructor', state.buds[0].id]) expect(() => floor(state, id, 1)).toThrow(/recipe inputs/i)
    expect(state).toEqual(before)
    state = floor(state, 'scrap', 0)
    state = floor(state, 'portal-dust', 1)
    expect(Object.keys(state.productionReserves!)).toHaveLength(8)
    expect(state.productionReserves!.scrap).toBeUndefined()
    const valid = { type: 'setProductionReserve', itemId: 'scrap', floor: 10_000 }
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.safeParse(valid).success).toBe(true)
    for (const invalid of [
      ...[-1, 1.5, 10_001, Infinity, NaN, '1'].map(value => ({ ...valid, floor: value })),
      { ...valid, itemId: '' }, { ...valid, itemId: 'invalid item' }, { ...valid, accountId: 'foreign' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('keeps retired saved references inert and explicitly removable without a save migration', () => {
    const state = base({ scrap: 3 })
    state.productionReserves = { 'retired-input': 8, 'scrap-blade': 4, scrap: 0 }
    expect(productionReserveFloor(state, 'retired-input')).toBe(0)
    expect(productionReserveFloor(state, 'scrap-blade')).toBe(0)
    const finished = advance(start(state), 5_000).state
    expect(finished.inventory).toEqual({ 'capture-kit': 1 })
    expect(finished.version).toBe(4)
    const removed = floor(floor(finished, 'retired-input', 0), 'scrap-blade', 0)
    expect(removed.productionReserves).toBeUndefined()
    expect(removed.activities).toEqual(finished.activities)
  })

  it.each([
    ['capture-kit', 'scrap', { scrap: 3 }, 3, 5_000],
    ['trail-stew', 'minnow', { minnow: 1, greens: 1 }, 1, 5_000],
    ['portal-compound', 'portal-dust', { 'portal-dust': 1, greens: 1 }, 1, 5_000],
    ['scrap-blade', 'scrap', { scrap: 4, fiber: 1 }, 4, 7_000],
  ] as const)('protects ordinary %s inputs, including Cooking, Synthesis and equipment recipes', (recipeId, itemId, inventory, value, duration) => {
    const state = start(floor(base(inventory), itemId, value), recipeId)
    expect(state.activities.tender.status).toBe('blocked')
    expect(advance(state, duration).state.inventory).toEqual(inventory)
    expect(advance(state, duration).state.stats.crafted).toBe(20)
    const released = floor(state, itemId, 0)
    expect(advance(released, duration).state.stats.crafted).toBe(21)
  })

  it('does not change manual eating, the separate keep-fed reserve, upgrades or captures', () => {
    const food = floor(base({ 'trail-stew': 1 }), 'trail-stew', 1)
    const eaten = run(food, { type: 'eat', itemId: 'trail-stew' })
    expect(eaten.inventory['trail-stew']).toBeUndefined()
    expect(eaten.foodUntil).toBe(300_000)
    const fed = run(run(food, { type: 'setMealPlan', itemId: 'trail-stew', reserve: 0 }), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 1 } })
    expect(advance(fed, 4_000).state.inventory['trail-stew']).toBeUndefined()
    const mealProtected = run(run(food, { type: 'setMealPlan', itemId: 'trail-stew', reserve: 1 }), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 1 } })
    expect(advance(mealProtected, 4_000).state.inventory['trail-stew']).toBe(1)
    const upgrade = floor(floor(base({ scrap: 8, fiber: 4 }), 'scrap', 8), 'fiber', 4)
    expect(run(upgrade, { type: 'buyUpgrade', upgrade: 'tool' }).inventory).toEqual({})
    let hunter = preparedFixture('Reserve capture', 0, ['pebbleback', 'coilbit', 'spriglet'], 25)
    hunter.inventory = { 'capture-kit': 1 }
    hunter = floor(hunter, 'capture-kit', 1)
    const captured = advance(run(hunter, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } }), 12_000).state
    expect(captured.lastEncounter?.capture.itemId).toBe('capture-kit')
    expect(captured.inventory['capture-kit']).toBeUndefined()
    expect(captured.productionReserves).toEqual({ 'capture-kit': 1 })
  })
})

describe('reserve-specific earned-cycle holds', () => {
  it('reconciles already-earned work before applying a floor and leaves a running cycle uninterrupted', () => {
    const initial = start(base({ scrap: 9 }), 'capture-kit', 3)
    const beforeCompletion = floor(initial, 'scrap', 7, 2_000)
    expect(beforeCompletion.activities.tender).toMatchObject({ status: 'running', nextAt: 5_000, remainingMs: 3_000 })
    expect(beforeCompletion.inventory).toEqual({ scrap: 9 })
    const afterCompletion = floor(initial, 'scrap', 6, 5_000)
    expect(afterCompletion.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(afterCompletion.stats.crafted).toBe(initial.stats.crafted + 1)
    // The next cycle started at t=5,000 before the new command changed its floor.
    expect(afterCompletion.activities.tender).toMatchObject({ status: 'running', nextAt: 10_000, remainingCount: 2 })
    expect(advance(afterCompletion, 10_000).state.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0, remainingCount: 2 })
  })

  it('retains all elapsed time and awards inputs, output and XP once on same-time recovery', () => {
    const held = heldKit(3)
    expect(held.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0, nextAt: null, remainingCount: 3 })
    expect(held.inventory).toEqual({ scrap: 9 })
    expect(held.stats.crafted).toBe(20)
    expect(held.rngCounter).toBe(base().rngCounter)
    const reloaded = JSON.parse(JSON.stringify(held)) as GameState
    expect(advance(reloaded, 20_000).state.inventory).toEqual({ scrap: 9 })
    const released = floor(reloaded, 'scrap', 6, 20_000)
    expect(released.activities.tender).toMatchObject({ nextAt: 20_000, remainingMs: 0, reserveHeld: true })
    const completed = advance(released, 20_000).state
    expect(completed.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(completed.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2, remainingMs: 5_000 })
    expect(completed.activities.tender.reserveHeld).toBeUndefined()
    expect(completed.stats.crafted).toBe(21)
    expect(completed.xp.Crafting - held.xp.Crafting).toBe(12)
    expect(advance(completed, 20_000).state).toEqual(completed)
    const finish = advance(floor(completed, 'scrap', 0, 22_000), 32_000).state
    expect(finish.inventory).toEqual({ 'capture-kit': 3 })
    expect(finish.stats.crafted).toBe(23)
    expect(finish.xp.Crafting - held.xp.Crafting).toBe(36)
  })

  it('preserves partial time when a paused running cycle resumes under a newly raised floor', () => {
    const paused = run(start(base({ scrap: 3 })), { type: 'pauseActivity' }, 2_000)
    const protectedState = floor(paused, 'scrap', 3)
    const resumed = run(protectedState, { type: 'resumeActivity' })
    expect(resumed.activities.tender).toMatchObject({ status: 'running', nextAt: 5_000, remainingMs: 3_000 })
    const held = advance(resumed, 5_000).state
    expect(held.activities.tender).toMatchObject({ reserveHeld: true, remainingMs: 0, remainingCount: 1 })
    const complete = advance(floor(held, 'scrap', 0), 5_000).state
    expect(complete.inventory).toEqual({ 'capture-kit': 1 })
    expect(complete.activities.tender.status).toBe('complete')
  })

  it('never unpauses an explicitly paused earned hold when settings or inventory change', () => {
    const paused = run(heldKit(), { type: 'pauseActivity' }, 6_000)
    const released = floor(paused, 'scrap', 0, 7_000)
    expect(released.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, nextAt: null, remainingMs: 0 })
    const later = advance(released, 100_000).state
    expect(later.inventory).toEqual({ scrap: 9 })
    expect(later.stats.crafted).toBe(20)
    const completed = advance(run(later, { type: 'resumeActivity' }), 100_000).state
    expect(completed.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(completed.stats.crafted).toBe(21)
    expect(completed.activities.tender.status).toBe('complete')
  })

  it('can recover held time from physical inventory replenishment without touching unrelated work', () => {
    let held = heldKit()
    held = run(held, { type: 'startActivity', workerId: held.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } })
    const other = structuredClone(held.activities[held.buds[1].id])
    held.inventory.scrap = 10
    const completed = advance(held, held.lastAt).state
    expect(completed.inventory).toEqual({ scrap: 7, 'capture-kit': 1 })
    expect(completed.activities[held.buds[1].id]).toEqual(other)
    expect(completed.activities.tender.status).toBe('complete')
  })

  it('retains an earned hold when a floor is removed but another consumer has spent its physical inputs', () => {
    const held = heldKit()
    held.inventory.scrap = 2
    const missing = floor(held, 'scrap', 0, 20_000)
    expect(missing.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0, stopReason: 'Missing required inputs.' })
    expect(missing.stats.crafted).toBe(20)
    missing.inventory.scrap = 3
    const recovered = advance(missing, 20_000).state
    expect(recovered.inventory).toEqual({ 'capture-kit': 1 })
    expect(recovered.stats.crafted).toBe(21)
    expect(recovered.activities.tender.status).toBe('complete')
  })

  it('keeps continuous work ordinary and checks its floor before starting every new cycle', () => {
    let state = floor(base({ scrap: 8 }), 'scrap', 2)
    state = run(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: null } })
    state = advance(state, 10_000).state
    expect(state.inventory).toEqual({ scrap: 2, 'capture-kit': 2 })
    expect(state.activities.tender).toMatchObject({ status: 'blocked', remainingCount: null, remainingMs: 5_000, nextAt: null })
    expect(state.activities.tender.reserveHeld).toBeUndefined()
    state.inventory.scrap += 3
    const recovered = advance(state, 15_000).state
    expect(recovered.inventory).toEqual({ scrap: 2, 'capture-kit': 3 })
    expect(recovered.activities.tender.remainingCount).toBeNull()
    expect(recovered.stats.crafted).toBe(23)
  })

  it('keeps ordinary physical-shortage checks on a resumed partial cycle', () => {
    const paused = run(start(base({ scrap: 3 })), { type: 'pauseActivity' }, 2_000)
    paused.inventory = {}
    const resumed = run(paused, { type: 'resumeActivity' })
    expect(resumed.activities.tender).toMatchObject({ status: 'blocked', nextAt: null, stopReason: 'Missing required inputs.' })
    expect(resumed.activities.tender.reserveHeld).toBeUndefined()
    expect(resumed.stats.crafted).toBe(20)
  })

  it('preserves existing sorted worker arbitration when two cycles compete for the last spendable input', () => {
    let state = floor(base({ scrap: 6 }), 'scrap', 3)
    const bud = state.buds[0]
    bud.xp = 0; bud.ivs.craft = 0; bud.bond = 0; bud.trait = 'Diligent'
    state = start(state)
    state = run(state, { type: 'startActivity', workerId: bud.id, order: craft('capture-kit') }, 45)
    expect(state.activities[bud.id].nextAt).toBe(5_000) // 4,955ms at the independent level-one 0-IV efficiency.
    expect(state.activities.tender.nextAt).toBe(5_000)
    const reversed = structuredClone(state)
    reversed.activities = Object.fromEntries(Object.entries(reversed.activities).reverse())
    const first = advance(state, 5_000).state
    const second = advance(reversed, 5_000).state
    expect(second).toEqual(first)
    expect(first.inventory).toEqual({ scrap: 3, 'capture-kit': 1 })
    expect(first.activities[bud.id].status).toBe('complete')
    expect(first.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0, remainingCount: 1 })
    expect(first.stats.crafted).toBe(21)
    expect(first.xp.Crafting).toBe(state.xp.Crafting)
    expect(first.buds.find(entry => entry.id === bud.id)!.xp).toBe(12)
  })

  it('keeps prior pending output, then buffers one newly earned held output when storage remains full', () => {
    let state = start(base({ scrap: 10 }))
    for (let index = 0; index < inventoryCapacity(state) - 1; index++) state.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    state = advance(floor(state, 'scrap', 8, 2_000), 5_000).state
    state.pendingRewards.tender = { items: { minnow: 1 }, gear: [] }
    state = floor(state, 'scrap', 7, 6_000)
    expect(state.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0 })
    expect(state.stats.crafted).toBe(20)
    state.equipment.pop()
    const earned = advance(state, 6_000).state
    expect(earned.inventory).toEqual({ scrap: 7, minnow: 1 })
    expect(earned.pendingRewards.tender).toEqual({ items: { 'capture-kit': 1 }, gear: [] })
    expect(earned.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 0 })
    expect(earned.activities.tender.reserveHeld).toBeUndefined()
    expect(earned.stats.crafted).toBe(21)
    earned.equipment.pop()
    const claimed = advance(earned, 6_000).state
    expect(claimed.pendingRewards).toEqual({})
    expect(claimed.inventory).toEqual({ scrap: 7, minnow: 1, 'capture-kit': 1 })
    expect(claimed.activities.tender.status).toBe('complete')
    expect(advance(claimed, 30_000).state.stats.crafted).toBe(21)
  })

  it('rolls held equipment once and preserves online/offline partition equivalence through a queue', () => {
    let running = start(base({ scrap: 8, fiber: 2 }), 'scrap-blade', 1)
    running = run(running, { type: 'queueActivity', order: craft('scrap-blade') })
    running = floor(running, 'scrap', 5, 2_000)
    const offline = advance(running, 20_000).state
    const online = [4_000, 7_000, 9_000, 20_000].reduce((state, at) => advance(state, at).state, running)
    expect(online).toEqual(offline)
    expect(offline.equipment).toEqual([])
    expect(offline.activities.tender).toMatchObject({ reserveHeld: true, remainingMs: 0, queue: [craft('scrap-blade')] })
    const released = floor(offline, 'scrap', 0)
    const atRelease = advance(released, 20_000).state
    expect(atRelease.equipment).toHaveLength(1)
    expect(atRelease.activities.tender).toMatchObject({ order: craft('scrap-blade'), nextAt: 27_000, remainingMs: 7_000 })
    const together = advance(released, 27_000).state
    const partitioned = advance(advance(released, 20_000).state, 27_000).state
    expect(partitioned).toEqual(together)
    expect(together.equipment).toHaveLength(2)
    expect(new Set(together.equipment.map(gear => gear.id)).size).toBe(2)
    expect(together.stats.crafted).toBe(22)
    expect(together.xp.Crafting - running.xp.Crafting).toBe(28)
    expect(advance(together, 27_000).state).toEqual(together)
  })
})

describe('shared reserve-aware material accounting and fixed chains', () => {
  it('makes three intermediate units for one consumed unit plus a floor of two across F28, F35 and F40A', () => {
    const state = floor(base({ 'portal-dust': 3, greens: 3, scrap: 2, fiber: 2 }), 'portal-compound', 2)
    const before = structuredClone(state)
    const root = craft('portal-tuner')
    const planned = materialPlan(publicState(state), root)
    expect(planned.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 1, owned: 0, floor: 2, protected: 0, spendable: 0, floorDeficit: 2, produced: 3, cycles: 3, acquire: 0 })
    const chain = compileProductionChain(publicState(state), root)
    expect(chain.error).toBeUndefined()
    expect(chain.orders).toEqual([craft('portal-compound', 3), root])
    const active = start(state, 'portal-tuner')
    expect(productionRecovery(publicState(active), active.activities.tender)[0].inputs).toEqual([
      { id: 'portal-compound', required: 1, owned: 0, missing: 3, floor: 2, protected: 0, spendable: 0, floorDeficit: 2 },
    ])
    const preview = productionChainPreview(publicState(state), root, 'tender')
    expect(preview.error).toBeUndefined()
    const applied = run(state, { type: 'applyProductionChain', root, workerId: 'tender', choices: {}, expected: preview.expected! })
    const finished = advance(applied, 22_000).state
    expect(finished.inventory).toEqual({ 'portal-compound': 2 })
    expect(finished.equipment).toHaveLength(1)
    expect(finished.stats.crafted).toBe(state.stats.crafted + 4)
    expect(state).toEqual(before)
  })

  it('establishes a shared intermediate floor once when another dependency branch consumes one more unit', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { 'portal-compound': 1, 'prism-compound': 1 }
    catalog.recipes['prism-compound'].inputs = { 'portal-compound': 1 }
    catalog.recipes['portal-compound'].inputs = { scrap: 1 }
    const state = floor(base({ scrap: 4 }), 'portal-compound', 2)
    const result = compileProductionChain(publicState(state), craft('capture-kit'), {}, catalog)
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual([craft('portal-compound', 4), craft('prism-compound'), craft('capture-kit')])
    expect(result.materials.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 2, produced: 4, cycles: 4, floorDeficit: 2 })
    expect(result.materials.lines.find(line => line.itemId === 'scrap')).toMatchObject({ needed: 4, fromInventory: 4, acquire: 0 })
  })

  it('rounds a two-output intermediate to three cycles for three consumed units plus a floor of two', () => {
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { 'portal-compound': 3 }
    catalog.recipes['portal-compound'].inputs = { scrap: 1 }
    catalog.recipes['portal-compound'].output = { itemId: 'portal-compound', quantity: 2 }
    const state = floor(base({ scrap: 3 }), 'portal-compound', 2)
    const result = compileProductionChain(publicState(state), craft('capture-kit'), {}, catalog)
    expect(result.error).toBeUndefined()
    expect(result.orders).toEqual([craft('portal-compound', 3), craft('capture-kit')])
    const intermediate = result.materials.lines.find(line => line.itemId === 'portal-compound')!
    expect(intermediate).toMatchObject({ needed: 3, produced: 6, cycles: 3, floorDeficit: 2 })
    expect(intermediate.produced - intermediate.needed).toBe(3)
  })

  it('requires held leaf materials above their floors and never replenishes a final-output floor by itself', () => {
    const blocked = floor(base({ scrap: 3 }), 'scrap', 2)
    const result = compileProductionChain(publicState(blocked), craft('capture-kit'))
    expect(result.error).toBeTruthy()
    expect(result.orders).toEqual([])
    expect(result.materials.lines[0]).toMatchObject({ needed: 3, owned: 3, protected: 2, spendable: 1, floorDeficit: 0, acquire: 2 })
    const outputFloor = floor(base({ scrap: 3 }), 'capture-kit', 2)
    expect(compileProductionChain(publicState(outputFloor), craft('capture-kit')).orders).toEqual([craft('capture-kit')])
    expect(materialPlan(publicState(outputFloor), craft('capture-kit')).lines.map(line => line.itemId)).toEqual(['scrap'])
  })
})
