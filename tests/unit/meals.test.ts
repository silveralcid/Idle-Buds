import { describe, expect, it } from 'vitest'
import { addBud } from '../../src/game/breeding.ts'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, publicState, RuleError } from '../../src/game/index.ts'
import { mealRenewal } from '../../src/game/meals.ts'
import type { GameCommand, GameState } from '../../src/game/types.ts'
import { advanceAbsence } from '../../tools/lab/journeys.ts'

const STEW = 'trail-stew'
const BONUS_MS = 300_000
const CYCLE_MS = 4_000
const HOUR = 3_600_000

function run(state: GameState, command: GameCommand, at: number): GameState {
  return applyCommand(state, command, at).state
}

/** A Tender gathering scrap from t=0 with `stock` meals and an optional plan. */
function tender(stock: number, plan: { reserve?: number } | null = { reserve: 0 }): GameState {
  let state = createPlayer('Cook', 0, 'meals')
  if (stock) state.inventory = { [STEW]: stock }
  if (plan) state = run(state, { type: 'setMealPlan', itemId: STEW, reserve: plan.reserve }, 0)
  return run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 0)
}

const stew = (state: GameState) => state.inventory[STEW] ?? 0

describe('keep-fed meal plan', () => {
  it('eats exactly one meal at the first completion and never before the bonus ends', () => {
    const state = tender(3)
    expect(advance(state, CYCLE_MS - 1).state).toMatchObject({ foodUntil: 0, inventory: { [STEW]: 3 } })
    const first = advance(state, CYCLE_MS).state
    expect(stew(first)).toBe(2)
    expect(first.foodUntil).toBe(CYCLE_MS + BONUS_MS)
    expect(first.inventory.scrap).toBe(2)
    const last = CYCLE_MS + BONUS_MS
    expect(stew(advance(state, last - 1).state)).toBe(2)
    const renewed = advance(state, last).state
    expect(stew(renewed)).toBe(1)
    expect(renewed.foodUntil).toBe(last + BONUS_MS)
  })

  it('leaves enabling free: nothing is eaten and foodUntil is untouched until a gather completes', () => {
    const state = run(createPlayer('Cook', 0, 'meals'), { type: 'setMealPlan', itemId: STEW }, 0)
    expect(state.mealPlan).toEqual({ itemId: STEW, reserve: 0 })
    expect(state.foodUntil).toBe(0)
    expect(createPlayer('Cook', 0, 'meals').mealPlan).toBeUndefined()
    expect(publicState(state).mealPlan).toEqual({ itemId: STEW, reserve: 0 })
  })

  it('matches one-shot and partitioned advancement across the 24 h cap, expiry and stock exhaustion', () => {
    for (const [stock, reserve] of [[5, 0], [5, 2], [400, 0]]) {
      const start = tender(stock, { reserve })
      const schedule = [30 * HOUR, 80 * HOUR]
      const oneShot = advanceAbsence(start, schedule, false)
      const partitioned = advanceAbsence(start, schedule, true)
      expect(partitioned.state).toEqual(oneShot.state)
      expect(oneShot.simulatedMs).toBe(partitioned.simulatedMs)
      expect(oneShot.state.stats.gathered).toBeGreaterThan(0)
      if (stock < 400) expect(stew(oneShot.state)).toBe(Math.min(stock, reserve))
    }
  })

  it('makes the bonus pay exactly the extra cycles and ends cleanly when supplies run out', () => {
    const planned = advance(tender(2), 2 * HOUR).state
    const unplanned = advance(tender(2, null), 2 * HOUR).state
    expect(stew(planned)).toBe(0)
    expect(planned.activities.tender.status).toBe('running')
    // Two meals cover 10 minutes = 150 cycles of one extra item each.
    expect(planned.stats.gathered - unplanned.stats.gathered).toBe(2 * BONUS_MS / CYCLE_MS)
    expect(planned.coins).toBe(unplanned.coins)
  })

  it('never goes below the reserve, and does nothing with no supply or a missing item', () => {
    expect(stew(advance(tender(3, { reserve: 3 }), HOUR).state)).toBe(3)
    expect(stew(advance(tender(3, { reserve: 2 }), HOUR).state)).toBe(2)
    expect(advance(tender(0), HOUR).state.foodUntil).toBe(0)
    const state = tender(1)
    state.mealPlan = { itemId: 'scrap', reserve: 0 }
    expect(mealRenewal(state, 0)).toBeNull()
    expect(advance(state, HOUR).state.inventory.scrap).toBe(HOUR / CYCLE_MS)
  })

  it('stops when disabled and leaves manual eating alone', () => {
    let state = advance(tender(3), CYCLE_MS).state
    state = run(state, { type: 'setMealPlan', itemId: null }, CYCLE_MS)
    expect(state.mealPlan).toBeUndefined()
    expect(stew(advance(state, 2 * HOUR).state)).toBe(2)
    const eaten = run(tender(3, null), { type: 'eat', itemId: STEW }, 0)
    expect(stew(eaten)).toBe(2)
    expect(eaten.foodUntil).toBe(BONUS_MS)
    expect(() => applyCommand(advance(tender(3), CYCLE_MS).state, { type: 'eat', itemId: STEW }, CYCLE_MS)).toThrow(new RuleError('A food bonus is already active.'))
  })

  it('does not eat while the lane waits on a full bag', () => {
    const state = tender(1)
    state.inventory = { [STEW]: 1 }
    for (let index = 0; inventorySlotsUsed(state) < inventoryCapacity(state); index += 1) state.inventory[`filler-${index}`] = 1
    state.pendingRewards.tender = { items: { scrap: 1 }, gear: [] }
    const waiting = advance(state, HOUR).state
    expect(stew(waiting)).toBe(1)
    expect(waiting.foodUntil).toBe(0)
    expect(waiting.activities.tender.status).toBe('blocked')
  })

  it('survives a reload and a repeated reconcile without duplicating a meal', () => {
    const once = advance(tender(3), CYCLE_MS).state
    const reloaded = JSON.parse(JSON.stringify(once)) as GameState
    expect(stew(advance(reloaded, CYCLE_MS).state)).toBe(2)
    expect(stew(advance(advance(reloaded, 10_000).state, 10_000).state)).toBe(2)
    const set = { type: 'setMealPlan', itemId: STEW, reserve: 1 } as const
    expect(run(run(once, set, CYCLE_MS), set, CYCLE_MS)).toEqual(run(once, set, CYCLE_MS))
  })

  it('is consumed only by Tender gathering, never patrol, crafting or Bud work', () => {
    const base = (): GameState => run(Object.assign(createPlayer('Cook', 0, 'meals'), { inventory: { [STEW]: 3, scrap: 20 } }), { type: 'setMealPlan', itemId: STEW }, 0)
    const patrol = run(base(), { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } }, 0)
    const crafting = run(base(), { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit' } }, 0)
    const budState = base()
    addBud(budState, 'pebbleback', { sex: 'Female', trait: 'Diligent', ivs: { attack: 1, health: 9, gather: 7, craft: 7 } })
    budState.stats.catches = 1
    const bud = run(budState, { type: 'startActivity', workerId: budState.buds[0].id, order: { kind: 'gather', nodeId: 'earth-scrap' } }, 0)
    for (const state of [patrol, crafting, bud]) {
      const after = advance(state, HOUR).state
      expect(stew(after)).toBe(3)
      expect(after.foodUntil).toBe(0)
    }
    expect(advance(tender(3), HOUR).state.foodUntil).toBeGreaterThan(0)
  })

  it('validates the command shape', () => {
    for (const command of [
      { type: 'setMealPlan' }, { type: 'setMealPlan', itemId: 'scrap' }, { type: 'setMealPlan', itemId: STEW, reserve: -1 },
      { type: 'setMealPlan', itemId: STEW, reserve: 10_001 }, { type: 'setMealPlan', itemId: STEW, reserve: 1.5 },
      { type: 'setMealPlan', itemId: STEW, reserve: '1' }, { type: 'setMealPlan', itemId: STEW, extra: 1 },
    ]) expect(() => assertGameCommand(command)).toThrow(RuleError)
    for (const command of [{ type: 'setMealPlan', itemId: null }, { type: 'setMealPlan', itemId: STEW }, { type: 'setMealPlan', itemId: STEW, reserve: 10_000 }])
      expect(() => assertGameCommand(command)).not.toThrow()
  })
})
