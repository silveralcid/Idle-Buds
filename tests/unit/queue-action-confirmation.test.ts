import { describe, expect, it } from 'vitest'
import { decodeCommand } from '../../server/commands.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { MAX_QUEUE, PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { assertQueueActionUnchanged, queueActionSnapshot } from '../../src/game/queue-actions.ts'
import type { QueueAction } from '../../src/game/queue-actions.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 3 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 1 } as const
const greens = { kind: 'gather', nodeId: 'earth-greens', count: 1 } as const
const minnow = { kind: 'gather', nodeId: 'earth-minnow', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit' } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true } as const
const patrol = { kind: 'battle', zoneId: 'earth', count: 1 } as const
const stale = 'This configured work changed. Review the current queue before trying again.'
const missing = 'Refresh current work before changing its queue.'
type QueueCommand = Extract<GameCommand, { type: 'removeQueued' | 'moveQueued' }>
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

// Construct the public confirmation independently of the helper whose contract is being checked.
function request<A extends QueueAction>(state: PlayerView, action: A, workerId = 'tender'): A & { workerId: string; expected: string } {
  const activity = state.activities[workerId]
  return { ...action, workerId, expected: JSON.stringify({ workerId, ...action,
    work: activity ? { order: activity.order, queue: activity.queue } : null,
  }) }
}
function queued(tail: ActivityOrder[] = [fiber, greens, minnow], count = 3) {
  let state = progressedFixture('Queue confirmation', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.productionPlans = [{ name: 'Keep plan', orders: [blade] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  state.presets = [{ name: 'Keep formation', budIds: [state.buds[2].id], weapon: null, armor: null }]
  state = run(state, { type: 'startActivity', order: { ...scrap, count } })
  for (const order of tail) state = run(state, { type: 'queueActivity', order })
  return state
}
function onlyQueue(state: GameState, tail: ActivityOrder[], workerId = 'tender') {
  const expected = structuredClone(state)
  expected.activities[workerId].queue = structuredClone(tail)
  return expected
}
function rejectsWithoutMutation(state: GameState, command: QueueCommand, message?: string) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  // Raw mutation entrypoint prevents applyCommand's discarded clone from concealing partial writes.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}

describe('confirmed removal and reordering of waiting work', () => {
  it('captures operation, positions, worker and all configured work without mutation or binding elapsed progress', () => {
    const state = queued([kit, blade, patrol]), before = structuredClone(state)
    const action = { type: 'moveQueued', index: 2, to: 0 } as const
    const snapshot = queueActionSnapshot(publicState(state), 'tender', action)
    expect(JSON.parse(snapshot)).toEqual({ workerId: 'tender', ...action, work: {
      order: { kind: 'gather', nodeId: 'earth-scrap', count: 3 },
      queue: [
        { kind: 'craft', recipeId: 'capture-kit' },
        { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true },
        { kind: 'battle', zoneId: 'earth', count: 1 },
      ],
    } })
    expect(state).toEqual(before)
    const reorderedKeys = JSON.stringify({ work: { queue: before.activities.tender.queue, order: before.activities.tender.order }, to: 0, index: 2, type: 'moveQueued', workerId: 'tender' })
    expect(() => assertQueueActionUnchanged(state, 'tender', action, reorderedKeys)).not.toThrow()
    expect(state).toEqual(before)
    const paused = run(state, { type: 'pauseActivity' }, 4_500)
    paused.inventory = {}
    paused.pendingRewards.Cooking = { items: { minnow: 1 }, gear: [] }
    expect(paused.activities.tender).toMatchObject({ status: 'paused', remainingCount: 2, remainingMs: 3_500, nextAt: null })
    expect(queueActionSnapshot(paused, 'tender', action)).toBe(snapshot)
    const actual = structuredClone(paused)
    executeCommand(actual, { ...action, workerId: 'tender', expected: snapshot }, actual.lastAt)
    expect(actual).toEqual(onlyQueue(paused, [patrol, kit, blade]))
  })

  it('removes, moves down and moves up exact entries at five-slot capacity while preserving partial work and saved intent', () => {
    let state = run(queued([kit, blade, patrol, fiber, greens]), { type: 'pauseActivity' }, 1_000)
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { ...fiber, count: 5 } })
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
    const original = structuredClone(state)
    const down = request(state, { type: 'moveQueued', index: 1, to: 3 })
    executeCommand(state, down, state.lastAt)
    expect(state).toEqual(onlyQueue(original, [kit, patrol, fiber, blade, greens]))
    const moved = structuredClone(state)
    executeCommand(state, request(state, { type: 'moveQueued', index: 3, to: 0 }), state.lastAt)
    expect(state).toEqual(onlyQueue(moved, [blade, kit, patrol, fiber, greens]))
    const beforeRemoval = structuredClone(state)
    executeCommand(state, request(state, { type: 'removeQueued', index: 2 }), state.lastAt)
    expect(state).toEqual(onlyQueue(beforeRemoval, [blade, kit, fiber, greens]))
    expect(state.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null, remainingCount: 3 })
    expect(state.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
    expect(state.productionPlans).toEqual(original.productionPlans)
    expect(state.productionSetups).toEqual(original.productionSetups)
    expect(state.presets).toEqual(original.presets)
  })

  it('rejects both reproduced position races when ordinary reconciliation promotes the reviewed first waiting order', () => {
    const original = queued([fiber, greens, minnow], 1)
    const actions: QueueAction[] = [{ type: 'removeQueued', index: 0 }, { type: 'moveQueued', index: 0, to: 1 }]
    const reconciled = advance(original, 4_000).state
    expect(reconciled.activities.tender).toMatchObject({ order: fiber, queue: [greens, minnow], remainingCount: 1 })
    expect(reconciled.inventory.scrap).toBe(31)
    expect(reconciled.stats.gathered).toBe(original.stats.gathered + 1)
    expect(reconciled.xp.Mining - original.xp.Mining).toBe(8)
    for (const action of actions) {
      const command = request(original, action), before = structuredClone(original)
      expect(() => applyCommand(original, command, 4_000)).toThrow(stale)
      expect(original).toEqual(before)
      rejectsWithoutMutation(reconciled, command, stale)
      expect(reconciled.activities.tender.queue).toEqual([greens, minnow])
    }
  })

  it('rejects current replacement and every meaningful tail change without touching another waiting entry', () => {
    const source = run(queued([kit, blade, patrol]), { type: 'pauseActivity' }, 1_000)
    const actions: QueueAction[] = [{ type: 'removeQueued', index: 1 }, { type: 'moveQueued', index: 1, to: 0 }]
    const changes: ((state: GameState) => void)[] = [
      state => { state.activities.tender.order = { kind: 'gather', nodeId: 'earth-scrap', count: 4 } },
      state => { state.activities.tender.order = { kind: 'craft', recipeId: 'capture-kit', count: 3 } },
      state => { state.activities.tender.queue = [blade, kit, patrol] },
      state => { state.activities.tender.queue = [kit, blade] },
      state => { state.activities.tender.queue = [kit, blade, patrol, fiber] },
      state => { state.activities.tender.queue[1] = { ...blade, count: 3 } },
      state => { state.activities.tender.queue[1] = { ...blade, markMaker: false } },
    ]
    for (const change of changes) for (const action of actions) {
      const state = structuredClone(source)
      change(state)
      rejectsWithoutMutation(state, request(source, action), stale)
    }
  })

  it('binds the worker, operation, selected index and destination instead of accepting another action with the same tail', () => {
    const state = queued()
    const remove = request(state, { type: 'removeQueued', index: 0 })
    const move = request(state, { type: 'moveQueued', index: 0, to: 1 })
    for (const command of [
      { ...remove, index: 1 },
      { ...move, to: 2 },
      { ...move, index: 1, to: 0 },
      { type: 'moveQueued', workerId: 'tender', index: 0, to: 1, expected: remove.expected },
      { ...remove, expected: request(state, { type: 'removeQueued', index: 0 }, 'another-worker').expected },
    ] satisfies QueueCommand[]) rejectsWithoutMutation(state, command, stale)
    const foreign = structuredClone(state)
    foreign.activities['not-owned'] = { ...structuredClone(state.activities.tender), workerId: 'not-owned' }
    rejectsWithoutMutation(foreign, request(foreign, { type: 'removeQueued', index: 0 }, 'not-owned'), 'This Bud is unavailable.')
  })

  it('preserves a paused earned reserve hold and later consumes the held cycle exactly once through ordinary resume', () => {
    let state = createPlayer('Held queue action', 0, 'held-queue-action')
    state.inventory = { scrap: 9 }
    state = run(state, { type: 'startActivity', order: { ...kit, count: 1 } })
    for (const order of [fiber, greens, minnow]) state = run(state, { type: 'queueActivity', order })
    const command = request(state, { type: 'moveQueued', index: 2, to: 0 })
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = run(advance(state, 5_000).state, { type: 'pauseActivity' }, 6_000)
    expect(state.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, remainingCount: 1, nextAt: null })
    const before = structuredClone(state)
    state = run(state, command)
    expect(state).toEqual(onlyQueue(before, [minnow, fiber, greens]))
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 })
    expect(state.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingCount: 1, nextAt: null })
    state = run(state, { type: 'resumeActivity' })
    state = advance(state, 6_000).state
    expect(state.inventory).toEqual({ scrap: 6, 'capture-kit': 1 })
    expect(state.stats.crafted).toBe(1)
    expect(state.xp.Crafting).toBe(12)
    expect(state.activities.tender).toMatchObject({ order: minnow, remainingCount: 1, queue: [fiber, greens] })
  })

  it('keeps an already-awarded pending gear instance when removing the sole tail of a paused completed order', () => {
    let state = queued([], 3)
    state.inventory = { scrap: 12, fiber: 3 }
    state = run(state, { type: 'startActivity', order: { ...blade, count: 1 } })
    state = run(state, { type: 'queueActivity', order: kit })
    state.equipment = Array.from({ length: inventoryCapacity(state) - 2 }, (_, index) => ({
      id: `queue-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    state = advance(state, 7_000).state
    state = run(state, { type: 'pauseActivity' }, 8_000)
    expect(state.activities.tender).toMatchObject({ status: 'paused', remainingCount: 0, queue: [kit] })
    expect(state.pendingRewards.tender.gear).toHaveLength(1)
    const awarded = structuredClone(state.pendingRewards.tender.gear[0]), before = structuredClone(state)
    state = run(state, request(state, { type: 'removeQueued', index: 0 }))
    expect(state).toEqual(onlyQueue(before, []))
    expect(state.pendingRewards.tender.gear).toEqual([awarded])
    expect(advance(state, 100_000).state.pendingRewards).toEqual(before.pendingRewards)
    expect(state.rngCounter).toBe(before.rngCounter)
    expect(state.nextId).toBe(before.nextId)
  })

  it('rejects missing, malformed and oversized confirmations and invalid action positions before raw mutation', () => {
    const state = queued(), valid = request(state, { type: 'removeQueued', index: 0 })
    rejectsWithoutMutation(state, { type: 'removeQueued', index: 0 }, missing)
    rejectsWithoutMutation(state, { type: 'moveQueued', index: 0, to: 1 }, missing)
    for (const expected of ['', '{', 'null', '{}', '[]', 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1)]) {
      rejectsWithoutMutation(state, { ...valid, expected })
      const before = structuredClone(state)
      expect(() => assertQueueActionUnchanged(state, 'tender', { type: 'removeQueued', index: 0 }, expected)).toThrow()
      expect(state).toEqual(before)
    }
    for (const action of [
      { type: 'removeQueued', index: -1 }, { type: 'removeQueued', index: 1.5 }, { type: 'removeQueued', index: MAX_QUEUE },
      { type: 'moveQueued', index: 0, to: -1 }, { type: 'moveQueued', index: 0, to: 1.5 },
      { type: 'moveQueued', index: 0, to: MAX_QUEUE }, { type: 'moveQueued', index: 1, to: 1 },
    ] satisfies QueueAction[]) rejectsWithoutMutation(state, request(state, action))
    rejectsWithoutMutation(createPlayer('No work', 0, 'empty-queue'), request(state, { type: 'removeQueued', index: 0 }))
  })

  it('decodes legacy receipt payloads through HTTP and MCP but refuses new legacy execution', () => {
    const state = queued(), id = '00000000-0000-4000-8000-000000000001'
    for (const action of [{ type: 'removeQueued', index: 0 }, { type: 'moveQueued', index: 0, to: 1 }] satisfies QueueAction[]) {
      const valid = request(state, action)
      expect(() => assertGameCommand(valid)).not.toThrow()
      expect(commandSchema.safeParse(valid).success).toBe(true)
      expect(decodeCommand({ id, command: action }).command).toEqual(action)
      expect(commandSchema.safeParse(action).success).toBe(true)
      rejectsWithoutMutation(state, action, missing)
      for (const malformed of [
        { ...valid, expected: null }, { ...valid, expected: '' }, { ...valid, expected: 17 },
        { ...valid, expected: 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1) },
        { ...valid, index: -1 }, { ...valid, index: 1.5 }, { ...valid, index: 5 },
        { ...valid, workerId: 'not a worker' }, { ...valid, accountId: 'another-account' },
      ]) {
        expect(() => assertGameCommand(malformed)).toThrow('Invalid game command.')
        expect(commandSchema.safeParse(malformed).success).toBe(false)
      }
    }
  })
})
