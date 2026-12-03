import { describe, expect, it } from 'vitest'
import { advance, applyCommand, createPlayer, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { GameCommand, GameState, ProductionOrder } from '../../src/game/types.ts'
import { compareProductionWorker } from '../../src/ui/worker-model.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 3 }
const quartz: ProductionOrder = { kind: 'gather', nodeId: 'glass-quartz', count: 2 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 4 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function fixture() {
  const state = progressedFixture('Finite gathering', 0)
  state.formation = []
  state.inventory = { scrap: 60, fiber: 8 }
  state.productionPlans = [{ name: 'Keep plan', orders: [kit] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [kit] }] }]
  return state
}
function reject(state: GameState, command: GameCommand, message: string) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}

describe('finite gathering through ordinary production commands', () => {
  it('runs three cycles with literal ordinary tool, food-expiry and bonus output, then stays complete across reload and partitions', () => {
    // Independent seedrandom draws for this fixed seed/domain/indices 1–3 are
    // 0.0961613215, 0.5102560103, 0.0192489926: only the last is below 0.075.
    const original = createPlayer('Gatherer', 0, 'finite-gather-1')
    original.upgrades.tool = 1
    original.foodUntil = 8_000
    const started = run(original, { type: 'startActivity', workerId: 'tender', order: scrap })
    expect(started.activities.tender).toMatchObject({ order: scrap, remainingCount: 3, durationMs: 4_000, nextAt: 4_000 })
    const nearly = advance(started, 11_999).state
    expect(nearly.inventory.scrap).toBe(5) // Three at 4s; food expires before the two at 8s.
    expect(nearly.activities.tender.remainingCount).toBe(1)
    const complete = advance(started, 12_000).state
    expect(complete.inventory).toEqual({ scrap: 7, 'portal-dust': 1 })
    expect(complete.stats.gathered).toBe(7)
    expect(complete.xp.Mining).toBe(24)
    expect(complete.coins).toBe(3)
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null, queue: [] })
    const partitioned = [3_999, 4_000, 7_999, 8_000, 11_999, 12_000].reduce((state, at) => advance(JSON.parse(JSON.stringify(state)) as GameState, at).state, started)
    expect(partitioned).toEqual(complete)
    const later = advance(complete, 60_000).state
    expect(later.inventory).toEqual(complete.inventory)
    expect(later.activities).toEqual(complete.activities)
    expect(later.xp).toEqual(complete.xp)
  })

  it('read-only comparison and a cross-skill Tender append preserve partial pause, pending output, other work and saved intent', () => {
    let state = run(fixture(), { type: 'startActivity', order: kit })
    state = run(state, { type: 'queueActivity', order: scrap })
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({ id: `fg-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] } }
    const before = structuredClone(state)
    const preview = compareProductionWorker(publicState(state), 'tender', [quartz], 'queue')
    expect(preview.error).toBeUndefined()
    expect(preview.keeping).toEqual(state.activities.tender)
    expect(preview.orders).toMatchObject([{ order: quartz, skill: 'Mining', aptitude: true, durationMs: 6_000 }])
    expect(state).toEqual(before)
    const queued = run(state, { type: 'queueActivity', workerId: 'tender', order: quartz })
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [scrap, quartz] })
    expect(queued.activities.tender).toMatchObject({ remainingMs: 4_000, remainingCount: 4, nextAt: null, status: 'paused' })
    expect({ ...queued, activities: before.activities }).toEqual(before)
    expect(advance(queued, 60_000).state.activities).toEqual(queued.activities)
  })

  it('replaces only the selected work through ordinary start semantics and reports displaced same-skill Bud work', () => {
    let state = run(fixture(), { type: 'startActivity', order: kit })
    state = run(state, { type: 'queueActivity', order: scrap })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: scrap })
    const before = structuredClone(state)
    const preview = compareProductionWorker(publicState(state), state.buds[1].id, [quartz], 'order')
    expect(preview.error).toBeUndefined()
    expect(preview.displaced).toEqual([state.buds[0].id])
    expect(state).toEqual(before)
    const replaced = run(state, { type: 'startActivity', workerId: 'tender', order: quartz })
    expect(replaced.activities.tender).toMatchObject({ order: quartz, queue: [], durationMs: 6_000, remainingMs: 6_000, remainingCount: 2, nextAt: 7_000 })
    expect(replaced.zoneId).toBe('glassreach') // Ordinary Tender gathering follows the selected node's zone.
    expect({ ...replaced, activities: state.activities, zoneId: state.zoneId }).toEqual(state)
    expect(replaced.activities[state.buds[0].id]).toEqual(state.activities[state.buds[0].id])
  })

  it('allows an eligible Bud same-skill gathering tail while refusing cross-skill, continuous, full, committed and foreign requests atomically', () => {
    const original = fixture(), workerId = original.buds[0].id
    const mining = run(original, { type: 'startActivity', workerId, order: scrap })
    expect(run(mining, { type: 'queueActivity', workerId, order: quartz }).activities[workerId].queue).toEqual([quartz])
    const crafting = run(original, { type: 'startActivity', workerId, order: kit })
    reject(crafting, { type: 'queueActivity', workerId, order: scrap }, 'A Bud’s queue stays within its assigned skill.')
    const continuous = run(original, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
    reject(continuous, { type: 'queueActivity', order: scrap }, 'Choose a finite order before adding to its queue.')
    let full = run(original, { type: 'startActivity', order: scrap })
    for (let index = 0; index < 5; index++) full = run(full, { type: 'queueActivity', order: quartz })
    reject(full, { type: 'queueActivity', order: scrap }, 'This work queue is full.')
    reject(original, { type: 'startActivity', workerId: 'foreign-worker', order: scrap }, 'This Bud is unavailable.')
    const committed = run(original, { type: 'setFormation', budIds: [workerId] })
    reject(committed, { type: 'startActivity', workerId, order: scrap }, 'Remove this Bud from the battle formation first.')
    reject(original, { type: 'startActivity', workerId: original.buds[2].id, order: scrap }, 'This Bud lacks the required work aptitude.')
    const locked = fixture()
    locked.xp.Mining = 0
    reject(locked, { type: 'startActivity', order: quartz }, 'Requires Mining level 10.')
  })

  it('keeps the existing strict finite-count and canonical-node contracts, including the 10,000-cycle boundary', () => {
    for (const count of [0, -1, 1.5, 10_001, null, Number.NaN, '3']) {
      const command = { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count } } as unknown as GameCommand
      expect(commandSchema.safeParse(command).success).toBe(false)
      reject(fixture(), command, 'Invalid game command.')
    }
    reject(fixture(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'unknown', count: 3 } }, 'Invalid game command.')
    const maximum = { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count: 10_000 } } as const
    expect(commandSchema.safeParse(maximum).success).toBe(true)
    expect(run(fixture(), maximum).activities.tender.remainingCount).toBe(10_000)
  })
})
