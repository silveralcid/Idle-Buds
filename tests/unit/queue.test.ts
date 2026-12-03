import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { describe, expect, it } from 'vitest'
import { addBud } from '../../src/game/breeding.ts'
import { advance, applyCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, MAX_QUEUE, publicState, RuleError } from '../../src/game/index.ts'
import { queueRequirements, unmet } from '../../src/game/requirements.ts'
import type { ActivityOrder, GameCommand, GameState, Gear } from '../../src/game/types.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'

const craft = (recipeId: string, count?: number): ActivityOrder => ({ kind: 'craft', recipeId, ...count ? { count } : {} })
const gatherScrap: ActivityOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 1 }
const kit = craft('capture-kit', 2)
const vest = craft('fiber-vest')
const blade = craft('scrap-blade')
const recipeIds = (state: GameState, workerId = 'tender') => state.activities[workerId].queue.map((order) => order.kind === 'craft' ? order.recipeId : order.kind)

function run(state: GameState, command: GameCommand, at: number): GameState {
  return applyCommand(state, command, at).state
}

function reject(state: GameState, command: GameCommand, message: string, at = state.lastAt): void {
  expect(() => applyCommand(structuredClone(state), command, at)).toThrow(new RuleError(message))
}

/** Crafting level 3 with exactly the inputs for kit ×2 + vest + blade, plus one surplus of each. */
function crafter(seed = 'queue'): GameState {
  const state = createPlayer('Queue', 0, seed)
  state.xp.Crafting = xpForLevel(3, 'tender')
  state.inventory = { scrap: 12, fiber: 5 }
  return state
}

function batch(): GameState {
  let state = run(crafter(), { type: 'startActivity', order: kit }, 0)
  state = run(state, { type: 'queueActivity', order: vest }, 1)
  return run(state, { type: 'queueActivity', order: blade }, 2)
}

function budWorker(state: GameState, speciesId = 'pebbleback') {
  addBud(state, speciesId, { sex: 'Female', trait: 'Precise', ivs: { attack: 1, health: 9, gather: 7, craft: 7 } })
  state.stats.catches = 1
  state.upgrades.worker = 1
  return state.buds[state.buds.length - 1]
}

function filler(index: number): Gear {
  return { id: `filler-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Guard' }
}

function fillBag(state: GameState): void {
  while (inventorySlotsUsed(state) < inventoryCapacity(state)) state.equipment.push(filler(state.equipment.length))
}

describe('three finite recipes in one queue', () => {
  it('runs in the arranged order, conserves inputs exactly and leaves a completed, empty queue', () => {
    let state = batch()
    state = run(state, { type: 'moveQueued', index: 1, to: 0, expected: queueActionSnapshot(state, 'tender', { type: 'moveQueued', index: 1, to: 0 }) }, 3)
    expect(recipeIds(state)).toEqual(['scrap-blade', 'fiber-vest'])
    state = advance(state, 60_000).state
    expect(state.equipment.map((gear) => gear.definitionId)).toEqual(['scrap-blade', 'fiber-vest'])
    expect(state.stats.crafted).toBe(4)
    expect(state.inventory).toEqual({ scrap: 12 - 6 - 4 - 1, fiber: 5 - 1 - 3, 'capture-kit': 2 })
    expect(state.activities.tender).toMatchObject({ status: 'complete', queue: [], remainingCount: 0 })
    expect(state.pendingRewards).toEqual({})
  })

  it('survives reload and equals the same decisions across foreground check-ins', () => {
    const state = batch()
    const reloaded = JSON.parse(JSON.stringify(state)) as GameState
    expect(reloaded).toEqual(state)
    expect(publicState(reloaded)).toEqual(publicState(state))
    expect(recipeIds(reloaded)).toEqual(['fiber-vest', 'scrap-blade'])
    for (const endpoint of [2, 4_999, 5_000, 12_000, 19_000, 24_000, 60_000]) {
      const continuous = advance(state, endpoint)
      const marks = [...new Set([2, ...[4_999, 5_000, 10_000, 12_000, 17_000, 19_000, 24_000].filter((at) => at < endpoint), endpoint])]
      const checkIns = marks.reduce((snapshot, at) => advance(JSON.parse(JSON.stringify(snapshot)) as GameState, at).state, state)
      expect(checkIns).toEqual(continuous.state)
    }
  })

  it('keeps pause across advance and reload, then replaces unfinished work and queue but not output or pending rewards', () => {
    let state = run(batch(), { type: 'pauseActivity' }, 6_000)
    state = JSON.parse(JSON.stringify(advance(state, 3_600_000).state)) as GameState
    expect(state.activities.tender).toMatchObject({ status: 'paused', nextAt: null })
    expect(recipeIds(state)).toEqual(['fiber-vest', 'scrap-blade'])
    expect(state.stats.crafted).toBe(1)
    state.pendingRewards.tender = { items: { greens: 1 }, gear: [] }
    fillBag(state)
    const replaced = run(state, { type: 'startActivity', order: gatherScrap }, state.lastAt)
    expect(replaced.activities.tender.queue).toEqual([])
    expect(replaced.activities.tender.order).toEqual(gatherScrap)
    expect(replaced.inventory['capture-kit']).toBe(1)
    expect(replaced.pendingRewards.tender).toEqual({ items: { greens: 1 }, gear: [] })
  })
})

describe('blocked queued work recovers on its own', () => {
  it('waits on missing inputs, then resumes the queue when a Bud supplies them', () => {
    let state = createPlayer('Queue', 0, 'bud-supply')
    state.xp.Crafting = xpForLevel(3, 'tender')
    state.inventory = { fiber: 1 }
    const bud = budWorker(state)
    state = run(state, { type: 'startActivity', workerId: bud.id, order: { kind: 'gather', nodeId: 'earth-scrap' } }, 0)
    state = run(state, { type: 'startActivity', order: craft('capture-kit', 1) }, 0)
    state = run(state, { type: 'queueActivity', order: blade }, 0)
    expect(state.activities.tender).toMatchObject({ status: 'blocked', stopReason: 'Missing required inputs.' })
    state = advance(state, 120_000).state
    expect(state.stats.crafted).toBe(2)
    expect(state.inventory['capture-kit']).toBe(1)
    expect(state.activities.tender).toMatchObject({ status: 'complete', queue: [] })
  })

  it('waits on full storage and continues once a slot frees', () => {
    let state = crafter('full-bag')
    state.inventory = { scrap: 4 }
    state.equipment = [{ ...filler(0), id: 'wearable' }]
    fillBag(state)
    state = run(state, { type: 'startActivity', order: craft('capture-kit', 1) }, 0)
    state = run(state, { type: 'queueActivity', order: craft('capture-kit', 1) }, 0)
    expect(state.activities.tender).toMatchObject({ status: 'blocked', stopReason: 'Inventory full. Free a slot to continue.' })
    state = advance(state, 60_000).state
    expect(state.stats.crafted).toBe(0)
    state = run(state, { type: 'equip', slot: 'weapon', gearId: 'wearable' }, 60_000)
    expect(state.activities.tender.status).toBe('running')
    state = advance(state, 120_000).state
    expect(state.stats.crafted).toBe(1)
    expect(state.activities.tender.status).toBe('blocked')
  })
})

describe('removeQueued and moveQueued', () => {
  it('reorders exactly and removes only the chosen waiting order', () => {
    let state = batch()
    state = run(state, { type: 'moveQueued', index: 0, to: 1, expected: queueActionSnapshot(state, 'tender', { type: 'moveQueued', index: 0, to: 1 }) }, 3)
    const current = structuredClone(state.activities.tender)
    expect(recipeIds(state)).toEqual(['scrap-blade', 'fiber-vest'])
    state = run(state, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 0 }) }, 3)
    expect(recipeIds(state)).toEqual(['fiber-vest'])
    expect({ ...state.activities.tender, queue: [] }).toEqual({ ...current, queue: [] })
    expect(state.inventory).toEqual({ scrap: 12, fiber: 5 })
  })

  it('rejects stale positions, no-op moves, missing work and unknown Buds', () => {
    const state = batch()
    reject(state, { type: 'removeQueued', index: 2, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 2 }) }, 'That queued order is no longer waiting.')
    reject(state, { type: 'moveQueued', index: 2, to: 0, expected: queueActionSnapshot(state, 'tender', { type: 'moveQueued', index: 2, to: 0 }) }, 'Choose another position in this queue.')
    reject(state, { type: 'moveQueued', index: 0, to: 2, expected: queueActionSnapshot(state, 'tender', { type: 'moveQueued', index: 0, to: 2 }) }, 'Choose another position in this queue.')
    reject(state, { type: 'moveQueued', index: 1, to: 1, expected: queueActionSnapshot(state, 'tender', { type: 'moveQueued', index: 1, to: 1 }) }, 'Choose another position in this queue.')
    reject(crafter(), { type: 'removeQueued', index: 0, expected: queueActionSnapshot(crafter(), 'tender', { type: 'removeQueued', index: 0 }) }, 'That queued order is no longer waiting.')
    reject(crafter(), { type: 'moveQueued', index: 0, to: 1, expected: queueActionSnapshot(crafter(), 'tender', { type: 'moveQueued', index: 0, to: 1 }) }, 'Choose another position in this queue.')
    reject(state, { type: 'removeQueued', workerId: 'missing', index: 0, expected: queueActionSnapshot(state, 'missing', { type: 'removeQueued', index: 0 }) }, 'This Bud is unavailable.')
    reject(state, { type: 'moveQueued', workerId: 'missing', index: 0, to: 1, expected: queueActionSnapshot(state, 'missing', { type: 'moveQueued', index: 0, to: 1 }) }, 'This Bud is unavailable.')
  })

  it('rejects malformed positions and keys as invalid commands', () => {
    for (const bad of [-1, 1.5, MAX_QUEUE, Number.NaN, '1', null]) {
      reject(batch(), { type: 'removeQueued', index: bad } as unknown as GameCommand, 'Invalid game command.')
      reject(batch(), { type: 'moveQueued', index: 0, to: bad } as unknown as GameCommand, 'Invalid game command.')
    }
    reject(batch(), { type: 'moveQueued', index: 0 } as unknown as GameCommand, 'Invalid game command.')
    reject(batch(), { type: 'removeQueued', index: 0, to: 1 } as unknown as GameCommand, 'Invalid game command.')
  })
})

describe('queue limits', () => {
  it('keeps Bud queues in one skill and out of formation and breeding, and caps length', () => {
    const state = createPlayer('Queue', 0, 'bud-queue')
    state.xp.Crafting = xpForLevel(3, 'tender')
    state.inventory = { scrap: 100, fiber: 20 }
    const bud = budWorker(state)
    const partner = budWorker(state)
    let working = run(state, { type: 'startActivity', workerId: bud.id, order: craft('capture-kit', 2) }, 0)
    working = run(working, { type: 'queueActivity', workerId: bud.id, order: craft('scrap-blade') }, 0)
    expect(recipeIds(working, bud.id)).toEqual(['scrap-blade'])
    reject(working, { type: 'queueActivity', workerId: bud.id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 1 } }, 'A Bud’s queue stays within its assigned skill.')
    const formed = run(state, { type: 'setFormation', budIds: [partner.id] }, 0)
    reject(formed, { type: 'queueActivity', workerId: partner.id, order: craft('scrap-blade') }, 'Remove this Bud from the battle formation first.')
    const breeding = structuredClone(state)
    breeding.breeding = { primaryId: partner.id, secondaryId: bud.id, speciesId: 'pebbleback', readyAt: 1e9, enhanced: false }
    reject(breeding, { type: 'queueActivity', workerId: partner.id, order: craft('scrap-blade') }, 'This Bud is breeding.')
    let full = run(crafter(), { type: 'startActivity', order: craft('capture-kit', 5) }, 0)
    for (let index = 0; index < MAX_QUEUE; index += 1) full = run(full, { type: 'queueActivity', order: craft('capture-kit') }, 0)
    reject(full, { type: 'queueActivity', order: craft('capture-kit') }, 'This work queue is full.')
    expect(unmet(queueRequirements(publicState(full), 'tender', kit))).toMatchObject({ label: `Queue full (${MAX_QUEUE})`, current: MAX_QUEUE, amount: MAX_QUEUE })
  })

  it('pins the five queue rule messages and labels', () => {
    const state = crafter()
    const unassigned = queueRequirements(publicState(state), 'tender', kit)
    expect(unassigned.map(({ message }) => message)).toEqual([
      'Start an activity before queuing another.', 'Choose a finite order before adding to its queue.', 'Queued orders need a finite cycle count.',
      'A Bud’s queue stays within its assigned skill.', 'This work queue is full.',
    ])
    expect(unassigned.map(({ label }) => label)).toEqual([
      'Start an order first', 'Current order is continuous: make it finite or replace it', 'Choose a quantity to queue',
      'Same skill as the current work', `Queue full (${MAX_QUEUE})`,
    ])
    expect(unassigned.filter(({ met }) => !met).map(({ label }) => label)).toEqual(['Start an order first'])
  })
})

describe('queueRequirements agrees with queueActivity', () => {
  it('is unmet exactly when the command fails, with the same message', () => {
    const bud = createPlayer('Queue', 0, 'agree')
    bud.xp.Crafting = xpForLevel(3, 'tender')
    bud.inventory = { scrap: 100, fiber: 20 }
    const worker = budWorker(bud)
    const fullQueue = run(crafter(), { type: 'startActivity', order: craft('capture-kit', 5) }, 0)
    for (let index = 0; index < MAX_QUEUE; index += 1) fullQueue.activities.tender.queue.push(craft('capture-kit'))
    const states: [string, GameState, string][] = [
      ['idle', crafter(), 'tender'],
      ['finite', run(crafter(), { type: 'startActivity', order: kit }, 0), 'tender'],
      ['continuous', run(crafter(), { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: null } }, 0), 'tender'],
      ['gather continuous', run(crafter(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 0), 'tender'],
      ['full', fullQueue, 'tender'],
      ['bud', run(bud, { type: 'startActivity', workerId: worker.id, order: craft('capture-kit', 2) }, 0), worker.id],
    ]
    const orders: ActivityOrder[] = [kit, vest, craft('capture-kit', undefined), { kind: 'craft', recipeId: 'capture-kit', count: null }, gatherScrap, { kind: 'gather', nodeId: 'earth-scrap' }]
    let agreed = 0
    for (const [label, state, workerId] of states) {
      for (const order of orders) {
        const missing = unmet(queueRequirements(publicState(state), workerId, order))
        let message: string | null = null
        try { applyCommand(structuredClone(state), { type: 'queueActivity', workerId: workerId === 'tender' ? undefined : workerId, order }, state.lastAt) } catch (failure) {
          if (!(failure instanceof RuleError)) throw failure
          message = failure.message
        }
        expect(message, `${label} ${JSON.stringify(order)}`).toBe(missing?.message ?? null)
        agreed += 1
      }
    }
    expect(agreed).toBe(states.length * orders.length)
  })
})
