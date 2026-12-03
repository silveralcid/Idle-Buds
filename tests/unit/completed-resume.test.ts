import { describe, expect, it } from 'vitest'
import { addBud } from '../../src/game/breeding.ts'
import { advance, applyCommand, createPlayer, inventoryCapacity, inventorySlotsUsed } from '../../src/game/index.ts'
import type { GameCommand, GameState } from '../../src/game/types.ts'

const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 1 } as const
const run = (state: GameState, command: GameCommand, at: number) => applyCommand(state, command, at).state

describe('resuming a completed production prefix', () => {
  it('keeps a Bud’s earned gear pending, then resumes its same-skill tail without repeating the completed craft', () => {
    let state = createPlayer('Completed crafter', 0, 'completed-craft-resume')
    addBud(state, 'pebbleback', { sex: 'Female', trait: 'Diligent', ivs: { attack: 0, health: 0, gather: 0, craft: 0 } })
    const workerId = state.buds[0].id
    state.stats.catches = 1
    state.inventory = { scrap: 12, fiber: 2, 'capture-kit': 1 }
    state.equipment = Array.from({ length: inventoryCapacity(state) - 3 }, (_, index) => ({
      id: `completed-filler-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    const equippedId = state.equipment[0].id
    state = run(state, { type: 'equip', slot: 'weapon', gearId: equippedId }, 0)
    expect(inventorySlotsUsed(state)).toBe(23)
    state = run(state, { type: 'startActivity', workerId, order: blade }, 0)
    state = run(state, { type: 'queueActivity', workerId, order: kit }, 0)
    // A level-one, zero-IV Bud without the crafting trait takes ceil(7000 × .991) ms.
    expect(state.activities[workerId]).toMatchObject({ durationMs: 6_937, nextAt: 6_937, remainingCount: 1, queue: [kit] })
    state = run(state, { type: 'equip', slot: 'weapon', gearId: null }, 1_000)
    expect(inventorySlotsUsed(state)).toBe(24)
    state = advance(state, 6_937).state
    expect(state.inventory).toEqual({ scrap: 8, fiber: 1, 'capture-kit': 1 })
    expect(state.stats.crafted).toBe(1)
    expect(state.buds[0].xp).toBe(14)
    expect(state.xp.Crafting).toBe(0)
    expect(state.activities[workerId]).toMatchObject({ order: blade, status: 'blocked', remainingCount: 0, nextAt: null, queue: [kit] })
    expect(state.pendingRewards.Crafting).toMatchObject({ items: {}, gear: [{ definitionId: 'scrap-blade', maker: 'Completed crafter' }] })
    expect(state.pendingRewards.Crafting.gear).toHaveLength(1)
    const earnedGear = structuredClone(state.pendingRewards.Crafting.gear[0])
    const earnedRngCounter = state.rngCounter
    const earnedNextId = state.nextId
    const alreadyOwnedGear = structuredClone(state.equipment)

    state = run(state, { type: 'pauseActivity', workerId }, 7_000)
    const waiting = applyCommand(state, { type: 'resumeActivity', workerId }, 8_000)
    expect(waiting.message).toBe('Activity will resume when ready.')
    state = waiting.state
    expect(state.activities[workerId]).toMatchObject({ order: blade, status: 'blocked', remainingCount: 0, nextAt: null, queue: [kit] })
    expect(state.pendingRewards).toEqual({ Crafting: { items: {}, gear: [earnedGear] } })
    expect(state.equipment).toEqual(alreadyOwnedGear)
    expect(state.inventory).toEqual({ scrap: 8, fiber: 1, 'capture-kit': 1 })
    expect(state.stats.crafted).toBe(1)
    expect(state.buds[0].xp).toBe(14)
    expect(state.rngCounter).toBe(earnedRngCounter)
    expect(state.nextId).toBe(earnedNextId)

    // Claiming the earned output must not undo a second explicit pause.
    state = run(state, { type: 'pauseActivity', workerId }, 8_500)
    state = run(state, { type: 'equip', slot: 'weapon', gearId: equippedId }, 9_000)
    expect(state.pendingRewards).toEqual({})
    expect(state.equipment).toEqual([...alreadyOwnedGear, earnedGear])
    expect(state.activities[workerId]).toMatchObject({ order: blade, status: 'paused', remainingCount: 0, nextAt: null, queue: [kit] })
    const resumed = applyCommand(state, { type: 'resumeActivity', workerId }, 10_000)
    expect(resumed.message).toBe('Activity resumed.')
    state = resumed.state
    // Fourteen XP is still level one; the waiting kit takes ceil(5000 × .991) ms.
    expect(state.activities[workerId]).toMatchObject({ order: kit, status: 'running', durationMs: 4_955, remainingMs: 4_955, remainingCount: 1, nextAt: 14_955, queue: [] })
    const beforeTail = advance(state, 14_954).state
    expect(beforeTail.inventory).toEqual({ scrap: 8, fiber: 1, 'capture-kit': 1 })
    expect(beforeTail.stats.crafted).toBe(1)
    expect(beforeTail.buds[0].xp).toBe(14)
    expect(beforeTail.equipment).toEqual([...alreadyOwnedGear, earnedGear])
    expect(beforeTail.rngCounter).toBe(earnedRngCounter)
    expect(beforeTail.nextId).toBe(earnedNextId)

    const completed = advance(state, 14_955).state
    expect(completed.inventory).toEqual({ scrap: 5, fiber: 1, 'capture-kit': 2 })
    expect(completed.stats.crafted).toBe(2)
    expect(completed.buds[0].xp).toBe(26)
    expect(completed.xp.Crafting).toBe(0)
    expect(completed.equipment).toEqual([...alreadyOwnedGear, earnedGear])
    expect(completed.pendingRewards).toEqual({})
    expect(completed.rngCounter).toBe(earnedRngCounter)
    expect(completed.nextId).toBe(earnedNextId)
    expect(completed.activities[workerId]).toMatchObject({ order: kit, status: 'complete', remainingCount: 0, nextAt: null, remainingMs: 0, queue: [] })
    const later = advance(completed, 60_000).state
    expect(later.inventory).toEqual(completed.inventory)
    expect(later.equipment).toEqual(completed.equipment)
    expect(later.stats).toEqual(completed.stats)
    expect(later.buds).toEqual(completed.buds)
    expect(later.rngCounter).toBe(earnedRngCounter)
    expect(later.nextId).toBe(earnedNextId)
  })
})
