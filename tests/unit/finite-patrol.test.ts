import { describe, expect, it } from 'vitest'
import { advance, applyCommand, createPlayer, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { ActivityOrder, GameCommand, GameState } from '../../src/game/types.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { finitePatrolPreview } from '../../src/ui/finite-patrol-model.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const patrol = { kind: 'battle', zoneId: 'earth', count: 2 } as const
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 1 } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function strongSolo(seed = 'finite-patrol') {
  const state = createPlayer('Patroller', 0, seed)
  state.xp.Melee = xpForLevel(25, 'tender')
  state.xp.Vitality = xpForLevel(25, 'tender')
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  return state
}
function savedWorker() {
  let state = progressedFixture('Finite patrol keeper', 0)
  state.inventory = { scrap: 30, fiber: 4 }
  state.formation = []
  state.productionPlans = [{ name: 'Keep plan', orders: [kit] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [scrap] }] }]
  state.presets = [{ name: 'Keep preset', budIds: [state.buds[2].id], weapon: null, armor: null }]
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 4 } })
  return run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
}
function reject(state: GameState, command: GameCommand, message: string) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}

describe('finite patrols through ordinary activity authority', () => {
  it('counts two defeats as two encounters, completes exactly at 40 seconds, and preserves reload/partition equivalence', () => {
    const original = createPlayer('Solo novice', 0, 'loser')
    original.unlockedZones = ['earth', 'glassreach', 'hollowtide']
    original.inventory = { 'capture-kit': 2 }
    const order = { kind: 'battle', zoneId: 'hollowtide', count: 2 } as const
    const started = run(original, { type: 'startActivity', workerId: 'tender', order })
    expect(started.activities.tender).toMatchObject({ order, durationMs: 20_000, remainingCount: 2, nextAt: 20_000 })
    expect(advance(started, 19_999).state.stats.battles).toBe(0)
    const first = advance(started, 20_000).state
    expect(first.stats).toMatchObject({ battles: 1, wins: 0, catches: 0 })
    expect(first.lastEncounter?.battle.winner).toBe('right')
    expect(first.activities.tender.remainingCount).toBe(1)
    const complete = advance(started, 40_000).state
    expect(complete.stats).toMatchObject({ battles: 2, wins: 0, catches: 0 })
    expect(complete.lastEncounter).toMatchObject({ id: 'encounter-2', completedAt: 40_000, battle: { winner: 'right' }, capture: { outcome: 'skipped' } })
    expect(complete.inventory).toEqual({ 'capture-kit': 2 })
    expect(complete.coins).toBe(0)
    expect(complete.xp.Melee).toBe(18) // Tier-three defeat: 9 XP per encounter.
    expect(complete.xp.Vitality).toBe(10) // ceil(9 / 2), twice.
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, nextAt: null, remainingMs: 0, queue: [] })
    const partitioned = [19_999, 20_000, 39_999, 40_000].reduce((state, at) => advance(JSON.parse(JSON.stringify(state)) as GameState, at).state, started)
    expect(partitioned).toEqual(complete)
    const later = advance(complete, 100_000).state
    expect(later.stats).toEqual(complete.stats)
    expect(later.inventory).toEqual(complete.inventory)
    expect(later.lastEncounter).toEqual(complete.lastEncounter)
    reject(complete, { type: 'resumeActivity', workerId: 'tender' }, 'No paused activity to resume.')
  })

  it('awards ordinary winning rewards and consumes only the capture attempt enabled at execution time', () => {
    const original = strongSolo('finite-patrol-rewards')
    original.inventory = { 'capture-kit': 3 }
    original.captureFilters = [{ condition: 'any', itemId: 'capture-kit' }]
    const started = run(original, { type: 'startActivity', workerId: 'tender', order: patrol })
    const first = advance(started, 12_000).state
    expect(first.stats).toMatchObject({ battles: 1, wins: 1 })
    expect(first.lastEncounter?.capture.itemId).toBe('capture-kit')
    expect(['caught', 'failed']).toContain(first.lastEncounter?.capture.outcome)
    expect(first.inventory).toEqual({ 'capture-kit': 2, 'portal-dust': 1 })
    expect(first.coins).toBe(7)
    const skip = run(first, { type: 'setCaptureFilters', filters: [{ condition: 'any', itemId: 'skip' }] })
    const complete = advance(skip, 24_000).state
    expect(complete.stats).toMatchObject({ battles: 2, wins: 2, zoneWins: { earth: 2 } })
    expect(complete.inventory).toEqual({ 'capture-kit': 2, 'portal-dust': 2 })
    expect(complete.coins).toBe(14)
    expect(complete.xp.Melee - original.xp.Melee).toBe(24)
    expect(complete.xp.Vitality - original.xp.Vitality).toBe(12)
    expect(complete.lastEncounter?.capture).toMatchObject({ outcome: 'skipped', reason: 'Matching filter skipped capture.' })
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  })

  it('executes literal gathering, default finite crafting, patrol and gathering transitions in dependency order', () => {
    const original = strongSolo('finite-patrol-mixed')
    original.inventory = { scrap: 3 }
    const defaultKit: ActivityOrder = { kind: 'craft', recipeId: 'capture-kit' }
    const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 1 } as const
    let state = run(original, { type: 'startActivity', workerId: 'tender', order: scrap })
    for (const order of [defaultKit, patrol, fiber]) state = run(state, { type: 'queueActivity', workerId: 'tender', order })
    expect(state.activities.tender.queue).toEqual([defaultKit, patrol, fiber])
    expect(advance(state, 4_000).state.activities.tender).toMatchObject({ order: defaultKit, remainingCount: 1, nextAt: 9_000, queue: [patrol, fiber] })
    expect(advance(state, 9_000).state.activities.tender).toMatchObject({ order: patrol, remainingCount: 2, nextAt: 21_000, queue: [fiber] })
    expect(advance(state, 21_000).state.activities.tender).toMatchObject({ order: patrol, remainingCount: 1, nextAt: 33_000 })
    expect(advance(state, 33_000).state.activities.tender).toMatchObject({ order: fiber, remainingCount: 1, nextAt: 38_000, queue: [] })
    const complete = advance(state, 38_000).state
    expect(complete.activities.tender).toMatchObject({ order: fiber, remainingCount: 0, status: 'complete' })
    expect(complete.inventory).toMatchObject({ scrap: 1, 'capture-kit': 1, fiber: 1 })
    expect(complete.stats).toMatchObject({ gathered: 2, crafted: 1, battles: 2, wins: 2 })
    expect(complete.coins).toBe(16)
    const checkIns = [3_999, 4_000, 9_000, 20_999, 21_000, 33_000, 38_000].reduce((snapshot, at) => advance(JSON.parse(JSON.stringify(snapshot)) as GameState, at).state, state)
    expect(checkIns).toEqual(complete)
  })

  it('previews without mutation and appends without changing partial pause, pending output, earlier tail, other work or saved intent', () => {
    let state = run(savedWorker(), { type: 'startActivity', order: { ...kit, count: 4 } })
    state = run(state, { type: 'queueActivity', order: scrap })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({ id: `fp-pending-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
    const before = structuredClone(state)
    const preview = finitePatrolPreview(publicState(state), patrol, 'queue')
    expect(preview.error).toBeUndefined()
    expect(preview.current).toEqual(before.activities.tender)
    expect(preview.activity).toEqual({ ...before.activities.tender, queue: [scrap, patrol] })
    expect(state).toEqual(before)
    const queued = run(state, { type: 'queueActivity', workerId: 'tender', order: patrol })
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [scrap, patrol] })
    expect(queued.activities.tender).toMatchObject({ status: 'paused', remainingMs: 4_000, remainingCount: 4, nextAt: null })
    expect({ ...queued, activities: before.activities }).toEqual(before)
    const replacement = finitePatrolPreview(publicState(state), patrol, 'replace')
    expect(replacement.activity).toMatchObject({ order: patrol, remainingCount: 2, durationMs: 12_000, remainingMs: 12_000, nextAt: null, status: 'blocked', queue: [] })
    expect(replacement.waiting).toBe('Inventory full. Completed output is waiting.')
    expect(state).toEqual(before)
  })

  it('preserves a paused earned reserve hold and starts the appended patrol only after explicit resume consumes once', () => {
    let state = savedWorker()
    state.inventory = { scrap: 9 }
    state = run(state, { type: 'startActivity', order: kit })
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = advance(state, 5_000).state
    expect(state.activities.tender).toMatchObject({ status: 'blocked', reserveHeld: true, remainingMs: 0, remainingCount: 1 })
    state = run(state, { type: 'pauseActivity' }, 6_000)
    const before = structuredClone(state)
    const queued = run(state, { type: 'queueActivity', workerId: 'tender', order: patrol })
    expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [patrol] })
    expect({ ...queued, activities: before.activities }).toEqual(before)
    const released = run(queued, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    const paused = advance(JSON.parse(JSON.stringify(released)) as GameState, 100_000).state
    expect(paused.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, queue: [patrol] })
    expect(paused.inventory).toEqual({ scrap: 9 })
    const resumed = advance(run(paused, { type: 'resumeActivity' }), 100_000).state
    expect(resumed.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(resumed.stats.crafted).toBe(before.stats.crafted + 1)
    expect(resumed.activities.tender).toMatchObject({ order: patrol, remainingCount: 2, nextAt: 112_000, queue: [] })
    expect(resumed.activities.tender.reserveHeld).toBeUndefined()
    expect(resumed.activities[state.buds[1].id]).toEqual(before.activities[state.buds[1].id])
  })

  it('keeps already awarded patrol output while storage blocks and completes the remaining encounter exactly once after recovery', () => {
    const original = strongSolo('finite-patrol-storage')
    original.inventory = { 'trail-stew': 1 }
    original.equipment = Array.from({ length: inventoryCapacity(original) - 1 }, (_, index) => ({ id: `fp-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    const started = run(original, { type: 'startActivity', workerId: 'tender', order: patrol })
    const blocked = advance(started, 12_000).state
    expect(blocked.stats).toMatchObject({ battles: 1, wins: 1 })
    expect(blocked.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 1 }, gear: [] } })
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 1, nextAt: null })
    expect(advance(blocked, 60_000).state.stats.battles).toBe(1)
    const recovered = run(blocked, { type: 'eat', itemId: 'trail-stew' }, 60_000)
    expect(recovered.pendingRewards).toEqual({})
    expect(recovered.inventory).toEqual({ 'portal-dust': 1 })
    expect(recovered.activities.tender).toMatchObject({ status: 'running', remainingCount: 1, nextAt: 72_000 })
    const complete = advance(recovered, 72_000).state
    expect(complete.inventory).toEqual({ 'portal-dust': 2 })
    expect(complete.coins).toBe(14)
    expect(complete.stats).toMatchObject({ battles: 2, wins: 2 })
    expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
  })

  it('resumes the waiting tail after a paused final encounter has already earned and delivered its pending output', () => {
    const original = strongSolo('finite-patrol-earned-tail')
    original.inventory = { scrap: 1, 'trail-stew': 1 }
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `fp-tail-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    let state = run(original, { type: 'startActivity', workerId: 'tender', order: { ...patrol, count: 1 } })
    state = run(state, { type: 'queueActivity', workerId: 'tender', order: scrap })
    state = advance(state, 12_000).state
    expect(state.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 0, queue: [scrap] })
    expect(state.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 1 }, gear: [] } })
    state = run(state, { type: 'pauseActivity', workerId: 'tender' }, 13_000)
    state = run(state, { type: 'eat', itemId: 'trail-stew' }, 14_000)
    expect(state.pendingRewards).toEqual({})
    expect(state.inventory).toEqual({ scrap: 1, 'portal-dust': 1 })
    expect(state.activities.tender).toMatchObject({ status: 'paused', remainingCount: 0, nextAt: null, queue: [scrap] })
    const resumed = advance(run(state, { type: 'resumeActivity', workerId: 'tender' }, 15_000), 15_000).state
    expect(resumed.activities.tender).toMatchObject({ order: scrap, status: 'running', remainingCount: 1, nextAt: 19_000, queue: [] })
    const complete = advance(resumed, 40_000).state
    expect(complete.stats).toMatchObject({ battles: 1, wins: 1, gathered: 2 })
    expect(complete.coins).toBe(8)
    expect(complete.inventory.scrap).toBe(3) // One cycle adds two with the newly eaten meal; the initial Scrap stays.
    expect(complete.activities.tender).toMatchObject({ order: scrap, status: 'complete', remainingCount: 0, queue: [] })
  })

  it('rejects invalid, locked, non-Tender, idle, completed, continuous and full requests atomically', () => {
    const original = savedWorker()
    for (const count of [0, -1, 1.5, 10_001, null, Number.NaN, '2']) {
      const command = { type: 'startActivity', workerId: 'tender', order: { ...patrol, count } } as unknown as GameCommand
      expect(commandSchema.safeParse(command).success).toBe(false)
      reject(original, command, 'Invalid game command.')
    }
    reject(original, { type: 'startActivity', order: { ...patrol, zoneId: 'missing' } } as unknown as GameCommand, 'Invalid game command.')
    reject(original, { type: 'startActivity', workerId: original.buds[0].id, order: patrol }, 'The Tender must lead a battle.')
    reject(original, { type: 'queueActivity', workerId: original.buds[1].id, order: patrol }, 'The Tender must lead a battle.')
    const fresh = createPlayer('Locked', 0, 'finite-patrol-locked')
    reject(fresh, { type: 'startActivity', order: { ...patrol, zoneId: 'glassreach' } }, 'Meet this area’s combat or production requirement first.')
    expect(finitePatrolPreview(publicState(fresh), { ...patrol, zoneId: 'glassreach' }, 'replace').error).toBe('Meet this area’s combat or production requirement first.')
    reject(original, { type: 'queueActivity', order: patrol }, 'Start an activity before queuing another.')
    const completed = advance(run(strongSolo(), { type: 'startActivity', order: patrol }), 24_000).state
    reject(completed, { type: 'queueActivity', order: patrol }, 'Start an activity before queuing another.')
    const continuous = run(original, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
    reject(continuous, { type: 'queueActivity', order: patrol }, 'Choose a finite order before adding to its queue.')
    let full = run(original, { type: 'startActivity', order: kit })
    for (let index = 0; index < 5; index++) full = run(full, { type: 'queueActivity', order: scrap })
    reject(full, { type: 'queueActivity', order: patrol }, 'This work queue is full.')
    expect(finitePatrolPreview(publicState(full), patrol, 'queue').error).toBe('This work queue is full.')
    const maximum = { type: 'startActivity', workerId: 'tender', order: { ...patrol, count: 10_000 } } as const
    expect(commandSchema.safeParse(maximum).success).toBe(true)
    expect(run(original, maximum).activities.tender.remainingCount).toBe(10_000)
  })
})
