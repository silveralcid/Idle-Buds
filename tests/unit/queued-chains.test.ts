import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../src/data/catalog.ts'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, inventorySlotsUsed, publicState, RuleError } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { compileProductionChain, productionChainConfirmation, productionChainPreview, queuedProductionChainPreview } from '../../src/game/production-chains.ts'
import { prepareProductionPlanQueue } from '../../src/game/production-plans.ts'
import type { FiniteCraftOrder, GameCommand, GameState, ProductionOrder } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type QueueChain = Extract<GameCommand, { type: 'queueProductionChain' }>
const craft = (recipeId: string, count: number, markMaker?: boolean): FiniteCraftOrder => ({ kind: 'craft', recipeId, count, ...(markMaker === undefined ? {} : { markMaker }) })
const root = craft('portal-tuner', 2, true)
const orders = [craft('portal-compound', 1), craft('portal-tuner', 2, true)]
const tail: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 6 }
const stock = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function request(state: GameState, selected = root, workerId = 'tender', literalOrders = orders): QueueChain {
  return { type: 'queueProductionChain', root: selected, workerId, choices: {}, expected: productionChainConfirmation(state, workerId, literalOrders) }
}
function base(inventory: Record<string, number> = stock) {
  const state = progressedFixture('Queued chains', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { ...inventory }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [structuredClone(tail)] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [structuredClone(scrap)] }] }))
  return state
}
function working(inventory?: Record<string, number>) {
  return run(run(base(inventory), { type: 'startActivity', order: scrap }), { type: 'queueActivity', order: tail })
}
function rejects(state: GameState, command: QueueChain, message: string | RegExp, validatedMessage = message) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(validatedMessage)
  expect(state).toEqual(before)
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}
function fillBag(state: GameState) {
  while (inventorySlotsUsed(state) < inventoryCapacity(state)) {
    state.equipment.push({ id: `queued-chain-full-${state.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  }
}

describe('compiled fixed chains appended to ordinary current work', () => {
  it('previews and appends independent dependency-ordered cycles after the existing tail, matching manual queue commands', () => {
    let state = working()
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
    state = advance(state, 1_000).state
    const before = structuredClone(state)
    const preview = queuedProductionChainPreview(publicState(state), root, 'tender')
    // Two tuners consume two compounds. One is held, so one synthesis cycle precedes both tuners.
    expect(preview.error).toBeUndefined()
    expect(preview.orders).toEqual([craft('portal-compound', 1), craft('portal-tuner', 2, true)])
    expect(preview.materials.direct).toEqual({ scrap: 4, fiber: 4, 'portal-compound': 2 })
    expect(preview.activity).toEqual({ ...state.activities.tender, queue: [tail, ...orders] })
    expect(state).toEqual(before)
    const result = applyCommand(state, request(state), state.lastAt)
    expect(result.message).toBe('Crafting chain queued with 2 fixed orders. Current work and existing queued orders are kept.')
    expect(result.state).toEqual(run(run(state, { type: 'queueActivity', order: craft('portal-compound', 1) }), { type: 'queueActivity', order: craft('portal-tuner', 2, true) }))
    expect(result.state.activities.tender).toMatchObject({ order: scrap, remainingCount: 6, remainingMs: 3_000, durationMs: 4_000, nextAt: 4_000, queue: [tail, ...orders] })
    expect(result.state.activities[state.buds[1].id]).toEqual(state.activities[state.buds[1].id])
    expect({ ...result.state, activities: state.activities }).toEqual(state)
    preview.orders[0].count = 99
    preview.activity!.queue[0].count = 98
    expect(result.state.activities.tender.queue).toEqual([tail, ...orders])
    expect(state).toEqual(before)
  })

  it('preserves a genuine partial pause, unselected work, every saved slot and full-storage pending rewards', () => {
    let state = working()
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
    state = run(state, { type: 'pauseActivity' }, 1_000)
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
    fillBag(state)
    state.pendingRewards = { tender: { items: { minnow: 1 }, gear: [] }, Mining: { items: { basalt: 1 }, gear: [] } }
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [tail, ...orders] })
    expect(queued.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null })
    expect(queued.activities[state.buds[1].id]).toEqual(state.activities[state.buds[1].id])
    expect({ ...queued, activities: state.activities }).toEqual(state)
    const later = advance(queued, 60_000).state
    expect(later.activities).toEqual(queued.activities)
    expect(later.inventory).toEqual(state.inventory)
    expect(later.pendingRewards).toEqual(state.pendingRewards)
  })

  it.each([false, true])('keeps an earned reserve hold with explicit pause=%s without replaying earned time', (pause) => {
    let state = base({ ...stock, scrap: 9 })
    state = run(state, { type: 'startActivity', order: craft('capture-kit', 3) })
    state = run(state, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, 2_000)
    state = advance(state, 5_000).state
    if (pause) state = run(state, { type: 'pauseActivity' })
    expect(state.activities.tender).toMatchObject({ status: pause ? 'paused' : 'blocked', reserveHeld: true, remainingMs: 0, nextAt: null })
    const one = craft('portal-tuner', 1, true)
    const queued = run(state, request(state, one, 'tender', [one]))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: [one] })
    expect({ ...queued, activities: state.activities }).toEqual(state)
    let released = run(queued, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 7_000)
    if (pause) {
      expect(released.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, nextAt: null })
      expect(released.inventory['capture-kit']).toBeUndefined()
      released = run(released, { type: 'resumeActivity' })
    }
    const resumed = advance(released, 7_000).state
    expect(resumed.inventory).toEqual({ ...stock, scrap: 6, 'capture-kit': 1 })
    expect(resumed.stats.crafted).toBe(state.stats.crafted + 1)
    expect(resumed.xp.Crafting).toBe(state.xp.Crafting + 12)
    expect(resumed.activities.tender).toMatchObject({ remainingCount: 2, remainingMs: 5_000, nextAt: 12_000, queue: [one] })
    expect(resumed.activities.tender.reserveHeld).toBeUndefined()
  })

  it('rejects a later generated order after the first passes actual queue admission, without any live partial append', () => {
    let state = base()
    const worker = state.buds[0].id
    state.buds[0].speciesId = 'beaconorb' // Both Synthesis and Crafting aptitudes; the assigned-skill boundary remains.
    state = run(state, { type: 'startActivity', workerId: worker, order: craft('portal-compound', 3) })
    expect(compileProductionChain(state, root).orders).toEqual(orders)
    expect(compileProductionChain(state, root).error).toBeUndefined()
    const first = run(state, { type: 'queueActivity', workerId: worker, order: craft('portal-compound', 1) })
    expect(first.activities[worker].queue).toEqual([craft('portal-compound', 1)])
    expect(() => executeCommand(first, { type: 'queueActivity', workerId: worker, order: craft('portal-tuner', 2, true) }, first.lastAt)).toThrow('A Bud’s queue stays within its assigned skill.')
    expect(queuedProductionChainPreview(state, root, worker)).toMatchObject({ orders, error: 'A Bud’s queue stays within its assigned skill.' })
    rejects(state, request(state, root, worker), 'A Bud’s queue stays within its assigned skill.')
    expect(state.activities[worker].queue).toEqual([])
  })

  it('fits exactly five waiting slots and refuses overflow and a canonical six-order replacement chain atomically', () => {
    let state = working()
    state = run(run(state, { type: 'queueActivity', order: tail }), { type: 'queueActivity', order: tail })
    expect(run(state, request(state)).activities.tender.queue).toEqual([tail, tail, tail, ...orders])
    const overflow = run(state, { type: 'queueActivity', order: tail })
    rejects(overflow, request(overflow), 'This work queue is full.')
    const supplies = { scrap: 3, quartz: 1, 'portal-dust': 2, greens: 2, basalt: 1, resin: 1, 'mirror-bloom': 1, driftwood: 1, eel: 1 }
    const six = run(base(supplies), { type: 'startActivity', order: scrap })
    const final = craft('tide-kit', 1)
    const sixOrders = [craft('capture-kit', 1), craft('portal-compound', 2), craft('prism-kit', 1), craft('prism-compound', 1), craft('tide-compound', 1), craft('tide-kit', 1)]
    expect(compileProductionChain(six, final).orders).toEqual(sixOrders)
    expect(productionChainPreview(six, final, 'tender').error).toBeUndefined()
    expect(queuedProductionChainPreview(six, final, 'tender')).toMatchObject({ orders: sixOrders, error: 'This work queue is full.' })
    rejects(six, request(six, final, 'tender', sixOrders), 'This work queue is full.')
    expect(six.activities.tender.queue).toEqual([])
  })

  it('requires finite assigned work and owned eligible workers while allowing Tender after finite battle work', () => {
    const idle = base()
    rejects(idle, request(idle), 'Start an activity before queuing another.')
    const complete = advance(run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 1 } }), 4_000).state
    rejects(complete, request(complete), 'Start an activity before queuing another.')
    const continuous = run(base(), { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
    rejects(continuous, request(continuous), 'Choose a finite order before adding to its queue.')
    const owned = working()
    rejects(owned, request(owned, root, 'foreign-worker'), 'This Bud is unavailable.')
    const worker = owned.buds[0].id
    owned.formation.push(worker)
    rejects(owned, request(owned, root, worker), 'Remove this Bud from the battle formation first.')
    const battleBase = base()
    battleBase.formation = [battleBase.buds[2].id, battleBase.buds[3].id]
    const battle = run(battleBase, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 2 } })
    expect(run(battle, request(battle)).activities.tender).toEqual({ ...battle.activities.tender, queue: orders })
  })

  it('rejects changed physical compilation, floors or configured work while elapsed progress and harmless extra leaves remain valid', () => {
    const state = working({ ...stock, 'portal-dust': 3, greens: 3 }), confirmation = request(state)
    const progressed = advance(state, 5_000).state
    expect(run(progressed, confirmation).activities.tender).toEqual({ ...progressed.activities.tender, queue: [tail, ...orders] })
    const acquired = structuredClone(state)
    acquired.inventory['portal-compound'] = 2
    expect(compileProductionChain(acquired, root).orders).toEqual([root])
    rejects(acquired, confirmation, /crafting chain or the selected work changed/)
    const protectedStock = run(state, { type: 'setProductionReserve', itemId: 'portal-compound', floor: 1 })
    expect(compileProductionChain(protectedStock, root).orders).toEqual([craft('portal-compound', 2), root])
    rejects(protectedStock, confirmation, /crafting chain or the selected work changed/)
    const moreLeaves = structuredClone(state)
    moreLeaves.inventory['portal-dust'] += 3
    expect(run(moreLeaves, confirmation).activities.tender.queue).toEqual([tail, ...orders])
    const insufficient = structuredClone(state)
    delete insufficient.inventory.greens
    rejects(insufficient, confirmation, /Hold all required leaf materials first/)
    for (const changed of [
      { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } },
      { type: 'queueActivity', order: tail }, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(state, 'tender', { type: 'removeQueued', index: 0 }) },
    ] as GameCommand[]) rejects(run(state, changed), confirmation, /crafting chain or the selected work changed/)
    rejects(advance(state, 24_000).state, confirmation, /crafting chain or the selected work changed/)
  })

  it('retains floor-aware intermediate quantities, including independent two-output rounding', () => {
    let state = base({ 'portal-dust': 3, greens: 4, scrap: 2, fiber: 2, minnow: 1 })
    state.productionReserves = { 'portal-compound': 2 }
    state = run(state, { type: 'startActivity', order: craft('trail-stew', 1) })
    const final = craft('portal-tuner', 1), expected = [craft('portal-compound', 3), final]
    const preview = queuedProductionChainPreview(state, final, 'tender')
    expect(preview.orders).toEqual(expected)
    expect(preview.materials.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 1, owned: 0, floor: 2, floorDeficit: 2, produced: 3, cycles: 3 })
    const queued = run(state, request(state, final, 'tender', expected))
    expect(queued.activities.tender.queue).toEqual(expected)
    const finished = advance(queued, 27_000).state
    expect(finished.inventory).toEqual({ 'trail-stew': 1, 'portal-compound': 2 })
    expect(finished.equipment.map(gear => gear.definitionId)).toEqual(['portal-tuner'])
    const catalog = structuredClone(CATALOG)
    catalog.recipes['capture-kit'].inputs = { 'portal-compound': 3 }
    catalog.recipes['portal-compound'].inputs = { scrap: 1 }
    catalog.recipes['portal-compound'].output = { itemId: 'portal-compound', quantity: 2 }
    const rounding = run(base({ scrap: 3 }), { type: 'startActivity', order: scrap })
    rounding.productionReserves = { 'portal-compound': 2 }
    const compiled = compileProductionChain(rounding, craft('capture-kit', 1), {}, catalog)
    expect(compiled.error).toBeUndefined()
    expect(compiled.orders).toEqual([craft('portal-compound', 3), craft('capture-kit', 1)])
    expect(compiled.materials.lines.find(line => line.itemId === 'portal-compound')).toMatchObject({ needed: 3, floorDeficit: 2, produced: 6, cycles: 3 })
    expect(prepareProductionPlanQueue(rounding, { name: 'Rounded', orders: compiled.orders }, 'tender').queue).toEqual([craft('portal-compound', 3), craft('capture-kit', 1)])
  })

  it('does not forecast a Prism Kit prefix consuming the held compound: a fixed tuner-only chain blocks and recovers normally', () => {
    let state = base({ 'portal-compound': 1, 'capture-kit': 1, quartz: 1, scrap: 2, fiber: 2 })
    state = run(state, { type: 'startActivity', order: craft('prism-kit', 1) })
    const final = craft('portal-tuner', 1, true)
    expect(queuedProductionChainPreview(state, final, 'tender').orders).toEqual([final])
    const queued = run(state, request(state, final, 'tender', [final]))
    expect(queued).toEqual(run(state, { type: 'queueActivity', order: final }))
    expect(advance(queued, 5_999).state.inventory).toEqual(state.inventory)
    const blocked = advance(queued, 6_000).state
    expect(blocked.inventory).toEqual({ scrap: 2, fiber: 2, 'prism-kit': 1 })
    expect(blocked.activities.tender).toMatchObject({ order: final, remainingCount: 1, queue: [], status: 'blocked', stopReason: 'Missing required inputs.' })
    expect(blocked.equipment).toEqual([])
    expect(blocked.stats.crafted).toBe(state.stats.crafted + 1)
    const online = [1_000, 5_999, 6_000, 20_000].reduce((next, at) => advance(next, at).state, queued)
    expect(online).toEqual(advance(queued, 20_000).state)
    expect(online.activities.tender.order).toEqual(final)
    blocked.inventory['portal-compound'] = 1
    const supplied = run(blocked, { type: 'protectBud', budId: blocked.buds[0].id, protected: true })
    const finished = advance(supplied, 13_000).state
    expect(finished.inventory).toEqual({ 'prism-kit': 1 })
    expect(finished.equipment.map(gear => [gear.definitionId, gear.maker])).toEqual([['portal-tuner', 'Queued chains']])
    expect(finished.stats.crafted).toBe(state.stats.crafted + 2)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
  })

  it('recovers full-storage pending output and executes the fixed prefix and chain equally online, offline and manually', () => {
    let state = base({ ...stock, 'portal-dust': 2, greens: 2 })
    state = run(state, { type: 'startActivity', order: craft('portal-compound', 1) })
    state = run(state, { type: 'pauseActivity' })
    fillBag(state)
    const fullGear = state.equipment.length
    state.pendingRewards = { tender: { items: { minnow: 1 }, gear: [] } }
    const queued = run(state, request(state))
    expect(queued.activities.tender).toEqual({ ...state.activities.tender, queue: orders })
    expect(queued.pendingRewards).toEqual(state.pendingRewards)
    const waiting = run(queued, { type: 'resumeActivity' })
    expect(waiting.activities.tender.status).toBe('blocked')
    waiting.equipment.pop()
    const offline = advance(waiting, 24_000).state
    const online = [1_000, 5_000, 10_000, 17_000, 24_000].reduce((next, at) => advance(next, at).state, waiting)
    expect(online).toEqual(offline)
    expect(offline.inventory).toEqual({ 'portal-compound': 1, minnow: 1 })
    expect(offline.pendingRewards).toEqual({})
    expect(offline.equipment).toHaveLength(fullGear + 1)
    expect(offline.equipment.filter(gear => gear.definitionId === 'portal-tuner').map(gear => gear.maker)).toEqual(['Queued chains', 'Queued chains'])
    expect(offline.stats.crafted).toBe(state.stats.crafted + 4)
    expect(offline.activities.tender).toMatchObject({ status: 'complete', queue: [], remainingCount: 0 })
    const manual = run(run(state, { type: 'queueActivity', order: orders[0] }), { type: 'queueActivity', order: orders[1] })
    const manualWaiting = run(manual, { type: 'resumeActivity' })
    manualWaiting.equipment.pop()
    expect(advance(manualWaiting, 24_000).state).toEqual(offline)
  })

  it('keeps shared and MCP confirmation shapes bounded and atomically refuses malformed intent', () => {
    const state = working(), valid = request(state)
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.parse(valid)).toEqual(valid)
    for (const invalid of [
      { ...valid, workerId: undefined }, { ...valid, root: craft('portal-tuner', 0) }, { ...valid, root: { ...root, count: null } },
      { ...valid, choices: { 'portal-compound': 4 } }, { ...valid, expected: '' }, { ...valid, expected: 'x'.repeat(8193) }, { ...valid, accountId: 'other' },
    ]) {
      expect(() => assertGameCommand(invalid)).toThrow(RuleError)
      expect(commandSchema.safeParse(invalid).success).toBe(false)
    }
    rejects(state, { ...valid, choices: { 'portal-compound': 'capture-kit' } }, /unavailable or makes a different item/, 'Invalid game command.')
    rejects(state, { ...valid, expected: 'null' }, /crafting chain or the selected work changed/)
    const before = structuredClone(state)
    // Invalid public shapes are rejected by the shared validator above; direct dispatch
    // must also reject safely, with its own rule-specific errors.
    expect(() => executeCommand(state, { ...valid, expected: '' }, state.lastAt)).toThrow('Invalid crafting chain confirmation.')
    expect(state).toEqual(before)
    expect(() => executeCommand(state, { ...valid, root: craft('portal-tuner', 0) }, state.lastAt)).toThrow('Choose a finite final recipe quantity.')
    expect(state).toEqual(before)
  })
})
