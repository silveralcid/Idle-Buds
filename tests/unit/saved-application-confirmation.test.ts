import { describe, expect, it } from 'vitest'
import { decodeCommand } from '../../server/commands.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { advance, applyCommand, assertGameCommand, publicState } from '../../src/game/index.ts'
import { PRESET_INTENT_SNAPSHOT_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { applyPreset, presetApplySnapshot } from '../../src/game/presets.ts'
import { applyProductionPlan, productionPlanApplySnapshot } from '../../src/game/production-plans.ts'
import { applyProductionSetup, productionSetupApplySnapshot } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 3 } as const
const greens = { kind: 'gather', nodeId: 'earth-greens', count: 2 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 5 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 2 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } as const
const planChanged = 'This saved plan or configured work changed. Refresh the review and confirm again.'
const setupChanged = 'This saved setup or configured work changed. Refresh the review and confirm again.'
const presetChanged = 'This saved preset changed. Review it before applying.'
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

// Independently construct each public confirmation: no production snapshot helper computes expected payloads.
const configured = (state: PlayerView, workerId: string) => {
  const activity = state.activities[workerId]
  return activity ? { order: activity.order, queue: activity.queue } : null
}
function planRequest(state: PlayerView, slot = 0, workerId = 'tender') {
  return { type: 'applyProductionPlan' as const, slot, workerId,
    expected: JSON.stringify({ type: 'applyProductionPlan', slot, workerId, plan: state.productionPlans?.[slot] ?? null, work: configured(state, workerId) }) }
}
function setupRequest(state: PlayerView, workerIds = ['tender', state.buds[1].id], slot = 0) {
  return { type: 'applyProductionSetup' as const, slot, workerIds,
    expected: JSON.stringify({ type: 'applyProductionSetup', slot, workerIds, setup: state.productionSetups?.[slot] ?? null, work: workerIds.map(id => configured(state, id)) }) }
}
function presetRequest(state: PlayerView, slot = 0) {
  return { type: 'applyPreset' as const, slot,
    expected: JSON.stringify({ type: 'applyPreset', slot, preset: state.presets?.[slot] ?? null }) }
}
function fixture() {
  let state = progressedFixture('Application review', 0)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.equipment = [
    { id: 'review-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 },
    { id: 'review-slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 1 },
    { id: 'review-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
  ]
  state.loadout = { weapon: 'review-slinger' }
  state.productionPlans = [{ name: 'Supply batch', orders: [kit, blade] }]
  state.productionSetups = [{ name: 'Supply team', workers: [
    { workerId: 'tender', orders: [kit, blade] }, { workerId: state.buds[1].id, orders: [fiber] },
  ] }]
  state.presets = [{ name: 'Raid', budIds: [state.buds[2].id, state.buds[3].id], weapon: 'review-blade', armor: 'review-vest' }]
  state = run(state, { type: 'startActivity', order: scrap })
  state = run(state, { type: 'queueActivity', order: greens })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: fiber })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  return state
}
function rejects(state: GameState, command: GameCommand, message?: string) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  // Also test the raw mutating dispatcher so a discarded functional clone cannot conceal partial changes.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}

describe('reviewed saved application identity and preservation', () => {
  it('captures exact operation, source, slot and explicit production mapping with only configured work', () => {
    const state = fixture(), before = structuredClone(state), worker = state.buds[1].id
    expect(JSON.parse(productionPlanApplySnapshot(publicState(state), 0, 'tender'))).toEqual({
      type: 'applyProductionPlan', slot: 0, workerId: 'tender', plan: { name: 'Supply batch', orders: [kit, blade] },
      work: { order: scrap, queue: [greens] },
    })
    expect(JSON.parse(productionSetupApplySnapshot(publicState(state), 0, ['tender', worker]))).toEqual({
      type: 'applyProductionSetup', slot: 0, workerIds: ['tender', worker],
      setup: { name: 'Supply team', workers: [{ workerId: 'tender', orders: [kit, blade] }, { workerId: worker, orders: [fiber] }] },
      work: [{ order: scrap, queue: [greens] }, { order: fiber, queue: [] }],
    })
    expect(JSON.parse(presetApplySnapshot(publicState(state), 0))).toEqual({
      type: 'applyPreset', slot: 0, preset: { name: 'Raid', budIds: [state.buds[2].id, state.buds[3].id], weapon: 'review-blade', armor: 'review-vest' },
    })
    expect(state).toEqual(before)
  })

  it('accepts reordered JSON object keys and matches ordinary manual plan and setup application exactly', () => {
    const original = fixture(), worker = original.buds[1].id
    const plan = planRequest(original)
    plan.expected = JSON.stringify({ work: { queue: [greens], order: { count: 3, nodeId: 'earth-scrap', kind: 'gather' } },
      plan: { orders: [kit, blade], name: 'Supply batch' }, workerId: 'tender', slot: 0, type: 'applyProductionPlan' })
    const progressed = advance(original, 1_000).state
    const manual = run(run(progressed, { type: 'startActivity', order: kit }), { type: 'queueActivity', order: blade })
    const applied = run(original, plan, 1_000)
    expect(applied).toEqual(manual)
    expect(applied.activities[worker]).toEqual(original.activities[worker])
    const setup = setupRequest(original)
    setup.expected = JSON.stringify({ work: [configured(original, 'tender'), configured(original, worker)], setup: original.productionSetups![0],
      workerIds: ['tender', worker], slot: 0, type: 'applyProductionSetup' })
    const manualSetup = run(manual, { type: 'startActivity', workerId: worker, order: fiber })
    expect(run(original, setup, 1_000)).toEqual(manualSetup)
    expect(original.activities.tender).toMatchObject({ order: scrap, queue: [greens], remainingCount: 3 })
  })

  it('accepts ordinary count progress, pause, stock, reserve and pending-output changes without binding them as configuration', () => {
    const original = fixture(), plan = planRequest(original), setup = setupRequest(original)
    const changed = run(original, { type: 'pauseActivity' }, 4_500)
    changed.productionReserves = { scrap: 7 }
    changed.pendingRewards.Cooking = { items: { minnow: 2 }, gear: [] }
    changed.inventory = {}
    expect(changed.activities.tender).toMatchObject({ remainingCount: 2, remainingMs: 3_500, nextAt: null, status: 'paused' })
    expect(productionPlanApplySnapshot(changed, 0, 'tender')).toBe(productionPlanApplySnapshot(original, 0, 'tender'))
    expect(productionSetupApplySnapshot(changed, 0, setup.workerIds)).toBe(productionSetupApplySnapshot(original, 0, setup.workerIds))
    const before = structuredClone(changed)
    for (const command of [plan, setup]) {
      const applied = structuredClone(changed)
      executeCommand(applied, command, applied.lastAt)
      expect(applied.pendingRewards).toEqual(before.pendingRewards)
      expect(applied.productionReserves).toEqual({ scrap: 7 })
      expect(applied.inventory).toEqual({})
      expect(applied.productionPlans).toEqual(before.productionPlans)
      expect(applied.productionSetups).toEqual(before.productionSetups)
      expect(applied.presets).toEqual(before.presets)
      expect(applied.activities.tender).toMatchObject({ order: kit, queue: [blade], status: 'blocked' })
    }
    expect(changed).toEqual(before)
  })

  it('refuses every meaningful plan source or selected-work change, including rename and clear, before mutation', () => {
    const original = fixture(), command = planRequest(original)
    const changes: ((state: GameState) => void)[] = [
      state => { state.productionPlans![0]!.name = 'Different name' },
      state => { state.productionPlans![0]!.orders.reverse() },
      state => { state.productionPlans![0]!.orders[0] = { ...kit, count: 4 } },
      state => { state.productionPlans![0]!.orders[1] = { ...blade, markMaker: false } },
      state => { delete state.productionPlans },
      state => { state.activities.tender.order = { ...scrap, count: 4 } },
      state => { state.activities.tender.queue = [fiber, greens] },
      state => { delete state.activities.tender },
    ]
    for (const change of changes) {
      const changed = structuredClone(original); change(changed)
      rejects(changed, command, planChanged)
    }
    rejects(original, { ...command, slot: 1 }, planChanged)
    rejects(original, { ...command, workerId: original.buds[0].id }, planChanged)
    rejects(original, { ...command, expected: setupRequest(original).expected }, planChanged)
  })

  it('refuses setup entry reordering, saved remapping, changed ordered application mapping and either selected-work replacement', () => {
    const original = fixture(), command = setupRequest(original), worker = original.buds[1].id
    const changes: ((state: GameState) => void)[] = [
      state => { state.productionSetups![0]!.name = 'Different team' },
      state => { state.productionSetups![0]!.workers.reverse() },
      state => { state.productionSetups![0]!.workers[1].workerId = state.buds[5].id },
      state => { state.productionSetups![0]!.workers[1].orders = [{ ...fiber, count: 1 }] },
      state => { delete state.productionSetups },
      state => { state.activities.tender.queue = [] },
      state => { state.activities[worker].order = { ...fiber, count: 6 } },
      state => { delete state.activities[worker] },
    ]
    for (const change of changes) {
      const changed = structuredClone(original); change(changed)
      rejects(changed, command, setupChanged)
    }
    rejects(original, { ...command, workerIds: [...command.workerIds].reverse() }, setupChanged)
    rejects(original, { ...command, workerIds: ['tender', original.buds[5].id] }, setupChanged)
    rejects(original, { ...command, slot: 1 }, setupChanged)
    rejects(original, { ...command, expected: planRequest(original).expected }, setupChanged)
  })

  it('refuses command-time queue promotion while leaving every earned reward and newly current order intact', () => {
    let original = fixture()
    original = run(original, { type: 'startActivity', order: { ...scrap, count: 1 } })
    original = run(original, { type: 'queueActivity', order: greens })
    const commands = [planRequest(original), setupRequest(original)]
    const reconciled = advance(original, 4_000).state
    expect(reconciled.activities.tender).toMatchObject({ order: greens, queue: [], remainingCount: 2 })
    expect(reconciled.inventory.scrap).toBe(31)
    expect(reconciled.stats.gathered).toBe(original.stats.gathered + 1)
    expect(reconciled.xp.Mining - original.xp.Mining).toBe(8)
    for (const command of commands) {
      const message = command.type === 'applyProductionPlan' ? planChanged : setupChanged
      expect(() => applyCommand(original, command, 4_000)).toThrow(message)
      rejects(reconciled, command, message)
    }
  })

  it('binds preset source including name, ordered IDs and exact equipment instances while applying only formation and loadout', () => {
    const original = fixture(), command = presetRequest(original)
    const changes: ((state: GameState) => void)[] = [
      state => { state.presets![0]!.name = 'Other name' },
      state => { state.presets![0]!.budIds.reverse() },
      state => { state.presets![0]!.budIds = [state.buds[4].id] },
      state => { state.presets![0]!.weapon = 'review-slinger' },
      state => { state.presets![0]!.armor = null },
    ]
    for (const change of changes) {
      const changed = structuredClone(original); change(changed)
      rejects(changed, command, presetChanged)
    }
    const cleared = structuredClone(original); delete cleared.presets
    rejects(cleared, command, 'This preset slot is empty.')
    let current = run(original, { type: 'setFormation', budIds: [original.buds[4].id] })
    current.inventory.scrap = 25
    current.productionReserves = { scrap: 7 }
    current = advance(current, 1_000).state
    command.expected = JSON.stringify({ preset: { armor: 'review-vest', weapon: 'review-blade', budIds: original.presets![0]!.budIds, name: 'Raid' }, slot: 0, type: 'applyPreset' })
    expect(presetApplySnapshot(current, 0)).toBe(presetApplySnapshot(original, 0))
    const expected = structuredClone(current)
    expected.formation = [original.buds[2].id, original.buds[3].id]
    expected.loadout = { weapon: 'review-blade', armor: 'review-vest' }
    expect(run(current, command)).toEqual(expected)
  })

  it('still applies authoritative ownership and temporary commitment checks after review', () => {
    const original = fixture()
    const preset = presetRequest(original), plan = planRequest(original, 0, original.buds[0].id)
    const lost = structuredClone(original)
    lost.buds = lost.buds.filter(bud => bud.id !== original.buds[2].id)
    rejects(lost, preset, '1 Bud in this preset is no longer owned.')
    const busy = structuredClone(original)
    busy.breeding = { primaryId: original.buds[2].id, secondaryId: original.buds[3].id, speciesId: 'pebbleback', readyAt: 100_000, enhanced: false }
    rejects(busy, preset, 'A preset Bud is committed to work or breeding.')
    const workerLost = structuredClone(original)
    workerLost.buds = workerLost.buds.filter(bud => bud.id !== original.buds[0].id)
    rejects(workerLost, plan, 'This Bud is unavailable.')
  })

  it('documents the bounded identity limit: identical reconstructed saved intent is accepted', () => {
    const original = fixture(), requests = [planRequest(original), setupRequest(original), presetRequest(original)]
    const reconstructed = structuredClone(original)
    reconstructed.productionPlans = JSON.parse(JSON.stringify(original.productionPlans))
    reconstructed.productionSetups = JSON.parse(JSON.stringify(original.productionSetups))
    reconstructed.presets = JSON.parse(JSON.stringify(original.presets))
    for (const command of requests) expect(run(reconstructed, command)).toEqual(run(original, command))
  })
})

describe('saved application transport compatibility and raw mutator guards', () => {
  it('keeps omitted confirmations decodable for historical receipts but refuses all three new executions', () => {
    const state = fixture(), id = '00000000-0000-4000-8000-000000000001'
    const cases: [GameCommand, string][] = [
      [{ type: 'applyProductionPlan', slot: 0 }, 'Refresh the saved plan review before applying.'],
      [{ type: 'applyProductionSetup', slot: 0, workerIds: ['tender', state.buds[1].id] }, 'Refresh the saved setup review before applying.'],
      [{ type: 'applyPreset', slot: 0 }, 'Review this saved preset before applying it.'],
    ]
    for (const [command, message] of cases) {
      expect(() => assertGameCommand(command)).not.toThrow()
      expect(commandSchema.safeParse(command).success).toBe(true)
      expect(decodeCommand({ id, command }).command).toEqual(command)
      rejects(state, command, message)
    }
    const before = structuredClone(state)
    expect(() => applyProductionPlan(state, 0, 'tender', state.lastAt)).toThrow(cases[0][1])
    expect(() => applyProductionSetup(state, 0, ['tender', state.buds[1].id], state.lastAt)).toThrow(cases[1][1])
    expect(() => applyPreset(state, 0)).toThrow(cases[2][1])
    expect(state).toEqual(before)
  })

  it('rejects malformed, oversized and forged public requests and invalid confirmation JSON without mutation', () => {
    const state = fixture()
    for (const valid of [planRequest(state), setupRequest(state), presetRequest(state)]) {
      const bound = valid.type === 'applyPreset' ? PRESET_INTENT_SNAPSHOT_MAX : PRODUCTION_INTENT_SNAPSHOT_MAX
      expect(() => assertGameCommand(valid)).not.toThrow()
      expect(commandSchema.safeParse(valid).success).toBe(true)
      for (const malformed of [
        { ...valid, expected: null }, { ...valid, expected: 7 }, { ...valid, expected: '' },
        { ...valid, expected: 'x'.repeat(bound + 1) }, { ...valid, accountId: 'another-account' },
      ]) {
        expect(() => assertGameCommand(malformed)).toThrow('Invalid game command.')
        expect(commandSchema.safeParse(malformed).success).toBe(false)
      }
      for (const expected of ['{', 'null', '[]', '{}', JSON.stringify({ ...JSON.parse(valid.expected), extra: true })]) {
        rejects(state, { ...valid, expected })
      }
    }
  })
})
