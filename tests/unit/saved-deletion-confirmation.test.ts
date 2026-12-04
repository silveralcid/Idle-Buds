import { describe, expect, it } from 'vitest'
import { decodeCommand } from '../../server/commands.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { advance, applyCommand, assertGameCommand, inventoryCapacity, inventorySlotsUsed, publicState } from '../../src/game/index.ts'
import { PRESET_INTENT_SNAPSHOT_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { clearPreset, presetDeletionSnapshot } from '../../src/game/presets.ts'
import { clearProductionPlan, productionPlanDeletionSnapshot } from '../../src/game/production-plans.ts'
import { clearProductionSetup, productionSetupDeletionSnapshot } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type Kind = 'plan' | 'setup' | 'preset'
type DeletionRequest = Extract<GameCommand, { type: 'clearProductionPlan' | 'clearProductionSetup' | 'clearPreset' }> & { expected: string }
const kinds: Kind[] = ['plan', 'setup', 'preset']
const fields = { plan: 'productionPlans', setup: 'productionSetups', preset: 'presets' } as const
const types = { plan: 'clearProductionPlan', setup: 'clearProductionSetup', preset: 'clearPreset' } as const
const snapshots = { plan: productionPlanDeletionSnapshot, setup: productionSetupDeletionSnapshot, preset: presetDeletionSnapshot }
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 2 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 5 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 2 } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const source = (state: PlayerView, kind: Kind, slot = 0) => state[fields[kind]]?.[slot] ?? null
const missing = (kind: Kind) => `Review this saved ${kind} before deleting it.`
const stale = (kind: Kind) => `This saved ${kind} changed. Review it before deleting.`

// Literal wire envelopes are independent of the deletion snapshot implementations.
function request(state: PlayerView, kind: Kind, slot = 0): DeletionRequest {
  return { type: types[kind], slot, expected: JSON.stringify({ type: types[kind], slot, source: source(state, kind, slot) }) }
}
function author(state: PlayerView, kind: Kind, replacement: boolean, slot = 0): GameCommand {
  const name = replacement ? 'Replacement intent' : 'Reviewed intent'
  const orders = replacement ? [fiber, kit] : [scrap, kit]
  const expected = JSON.stringify(source(state, kind, slot))
  if (kind === 'plan') return { type: 'authorProductionPlan', slot, plan: { name, orders }, expected }
  if (kind === 'setup') return { type: 'authorProductionSetup', slot, setup: { name, workers: [
    { workerId: 'tender', orders }, { workerId: state.buds[1].id, orders: [fiber] },
  ] }, expected }
  return { type: 'authorPreset', slot, preset: { name, budIds: replacement ? [state.buds[3].id, state.buds[2].id] : [state.buds[2].id, state.buds[3].id], weapon: replacement ? null : 'delete-blade', armor: null }, expected }
}
function fixture() {
  let state = progressedFixture('Deletion review', 0)
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.equipment = [{ id: 'delete-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 }]
  state.loadout = { weapon: 'delete-blade' }
  state.formation = [state.buds[2].id]
  for (const kind of kinds) {
    state = run(state, author(state, kind, false))
    state = run(state, author(state, kind, true, 2))
  }
  state = run(state, { type: 'startActivity', order: { ...scrap, count: 6 } })
  state = run(state, { type: 'queueActivity', order: fiber })
  return state
}
function rejects(state: GameState, command: GameCommand, message?: string) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
  // A discarded functional clone must not conceal a partly applied deletion.
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}
function withoutSelected<T extends GameState | PlayerView>(state: T, kind: Kind, slot = 0): T {
  const expected = structuredClone(state)
  const entries = expected[fields[kind]]!
  entries[slot] = null
  while (entries.length && entries.at(-1) === null) entries.pop()
  if (!entries.length) delete expected[fields[kind]]
  return expected
}

describe('reviewed saved deletion identity and preservation', () => {
  it('captures the exact raw source, action and slot without current gameplay or other slots', () => {
    const state = fixture(), before = structuredClone(state)
    for (const kind of kinds) {
      expect(JSON.parse(snapshots[kind](publicState(state), 0))).toEqual({ type: types[kind], slot: 0, source: source(state, kind) })
      expect(JSON.parse(snapshots[kind](publicState(state), 1))).toEqual({ type: types[kind], slot: 1, source: null })
    }
    expect(state).toEqual(before)
  })

  it.each(kinds)('refuses an older %s deletion after legitimate authoring replaces its reviewed source', kind => {
    const original = fixture(), command = request(original, kind)
    const changed = run(original, author(original, kind, true))
    expect(source(changed, kind)).not.toEqual(source(original, kind))
    rejects(changed, command, stale(kind))
    expect(run(changed, request(changed, kind))).toEqual(withoutSelected(changed, kind))
  })

  it('treats source name, ordered entries, quantities and exact asset references as significant', () => {
    const original = fixture()
    const changes: [Kind, (state: GameState) => void][] = [
      ['plan', state => { state.productionPlans![0]!.name = 'Renamed' }],
      ['plan', state => { state.productionPlans![0]!.orders.reverse() }],
      ['plan', state => { state.productionPlans![0]!.orders[0] = { ...scrap, count: 3 } }],
      ['setup', state => { state.productionSetups![0]!.name = 'Renamed' }],
      ['setup', state => { state.productionSetups![0]!.workers.reverse() }],
      ['setup', state => { state.productionSetups![0]!.workers[0].orders.reverse() }],
      ['setup', state => { state.productionSetups![0]!.workers[1].workerId = state.buds[0].id }],
      ['preset', state => { state.presets![0]!.name = 'Renamed' }],
      ['preset', state => { state.presets![0]!.budIds.reverse() }],
      ['preset', state => { state.presets![0]!.weapon = null }],
    ]
    for (const [kind, change] of changes) {
      const changed = structuredClone(original); change(changed)
      rejects(changed, request(original, kind), stale(kind))
    }
    for (const kind of kinds) {
      const cleared = run(original, request(original, kind))
      rejects(cleared, request(original, kind), stale(kind))
      const recreated = run(cleared, author(cleared, kind, true))
      rejects(recreated, request(original, kind), stale(kind))
    }
  })

  it('deletes only the selected slot after normal progress, preserving work, stock, pending output and other intent', () => {
    const original = fixture(), commands = kinds.map(kind => request(original, kind))
    let changed = run(original, { type: 'pauseActivity' }, 4_500)
    expect(changed.activities.tender).toMatchObject({ remainingCount: 5, remainingMs: 3_500, status: 'paused' })
    changed.productionReserves = { scrap: 7 }
    for (const kind of kinds) changed = run(changed, author(changed, kind, false, 2))
    // Full actual storage keeps earned output pending through normal reconciliation.
    while (inventorySlotsUsed(changed) < inventoryCapacity(changed)) {
      changed.equipment.push({ id: `delete-full-${changed.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    }
    changed.pendingRewards.Cooking = { items: { minnow: 2 }, gear: [] }
    for (const [index, kind] of kinds.entries()) {
      expect(snapshots[kind](changed, 0)).toBe(snapshots[kind](original, 0))
      const direct = structuredClone(changed)
      executeCommand(direct, commands[index], direct.lastAt)
      expect(direct).toEqual(withoutSelected(changed, kind))
      const deleted = run(changed, commands[index])
      expect(deleted).toEqual(withoutSelected(changed, kind))
      expect(deleted.pendingRewards.Cooking).toEqual({ items: { minnow: 2 }, gear: [] })
      expect(deleted.inventory.minnow).toBeUndefined()
    }
    const afterTime = advance(original, 9_000).state
    expect(afterTime.activities.tender.remainingCount).toBe(4)
    expect(afterTime.inventory.scrap).toBe(32)
    for (const [index, kind] of kinds.entries()) expect(run(original, commands[index], 9_000)).toEqual(withoutSelected(afterTime, kind))
  })

  it('accepts canonical object-key reordering and identical reconstruction, while binding action and slot', () => {
    const original = fixture()
    for (const kind of kinds) {
      const command = request(original, kind)
      const reversed = JSON.stringify({ source: source(original, kind), slot: 0, type: types[kind] }, (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).reverse()) : value)
      expect(run(original, { ...command, expected: reversed })).toEqual(withoutSelected(original, kind))
      const reconstructed = JSON.parse(JSON.stringify(original)) as GameState
      expect(run(reconstructed, command)).toEqual(withoutSelected(original, kind))
      rejects(original, { ...command, slot: 2 })
      const otherKind = kinds[(kinds.indexOf(kind) + 1) % kinds.length]
      rejects(original, { ...request(original, otherKind), expected: command.expected })
    }
  })

  it('confirms unreadable or retired saved intent exactly and keeps its recovery deletion available', () => {
    const original = fixture()
    const malformed: [Kind, unknown][] = [
      ['plan', { name: 'Old recipe', orders: [{ kind: 'craft', recipeId: 'retired', count: 2 }], retired: true }],
      ['setup', { name: 'Unreadable', workers: [], retired: { version: 1 } }],
      ['setup', { name: 'Old worker', workers: [{ workerId: 'gone', orders: [{ kind: 'gather', nodeId: 'retired', count: 3 }] }] }],
      ['preset', { name: 'Old roster', budIds: ['gone'], weapon: 'retired-gear', armor: null, retired: true }],
    ]
    for (const [kind, value] of malformed) {
      const state = structuredClone(original)
      ;(state[fields[kind]] as unknown[])[0] = value
      expect(JSON.parse(snapshots[kind](state, 0))).toEqual({ type: types[kind], slot: 0, source: value })
      const command = request(state, kind)
      expect(run(state, command)).toEqual(withoutSelected(state, kind))
      const altered = structuredClone(state)
      ;(altered[fields[kind]] as unknown[])[0] = { ...value as object, extra: 'newly changed' }
      rejects(altered, command, stale(kind))
    }
  })

  it('inspects oversized malformed sources without throwing and refuses full or truncated deletion confirmations', () => {
    const original = fixture()
    for (const kind of kinds) {
      const state = structuredClone(original), bound = kind === 'preset' ? PRESET_INTENT_SNAPSHOT_MAX : PRODUCTION_INTENT_SNAPSHOT_MAX
      const oversized = { ...source(original, kind)!, legacyNote: 'x'.repeat(bound) }
      ;(state[fields[kind]] as unknown[])[0] = oversized
      const before = structuredClone(state)
      const snapshot = snapshots[kind](state, 0)
      expect(snapshot.length).toBeGreaterThan(bound)
      expect(JSON.parse(snapshot)).toEqual({ type: types[kind], slot: 0, source: oversized })
      expect(state).toEqual(before)
      const command = { type: types[kind], slot: 0, expected: snapshot }
      expect(() => assertGameCommand(command)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(command).success).toBe(false)
      rejects(state, command)
      // A cut byte string is invalid; a valid envelope omitting the large field is a different source.
      rejects(state, { ...command, expected: snapshot.slice(0, bound) })
      const reduced = request(original, kind)
      expect(reduced.expected.length).toBeLessThanOrEqual(bound)
      rejects(state, reduced, stale(kind))
      expect(state).toEqual(before)
    }
  })
})

describe('deletion confirmation transport and execution boundaries', () => {
  it('keeps omitted confirmation decodable for historical receipts but refuses fresh execution and raw clear functions', () => {
    const state = fixture(), id = '00000000-0000-4000-8000-000000000001'
    for (const kind of kinds) {
      const command = { type: types[kind], slot: 0 }
      expect(() => assertGameCommand(command)).not.toThrow()
      expect(commandSchema.safeParse(command).success).toBe(true)
      expect(decodeCommand({ id, command }).command).toEqual(command)
      rejects(state, command, missing(kind))
    }
    const before = structuredClone(state)
    expect(() => clearProductionPlan(state, 0)).toThrow(missing('plan'))
    expect(() => clearProductionSetup(state, 0)).toThrow(missing('setup'))
    expect(() => clearPreset(state, 0)).toThrow(missing('preset'))
    expect(state).toEqual(before)
  })

  it('rejects malformed, oversized, forged and invalid confirmation payloads without mutation', () => {
    const state = fixture()
    for (const kind of kinds) {
      const valid = request(state, kind), bound = kind === 'preset' ? PRESET_INTENT_SNAPSHOT_MAX : PRODUCTION_INTENT_SNAPSHOT_MAX
      expect(() => assertGameCommand(valid)).not.toThrow()
      expect(commandSchema.safeParse(valid).success).toBe(true)
      for (const invalid of [
        { ...valid, expected: '' }, { ...valid, expected: 7 }, { ...valid, expected: null },
        { ...valid, expected: 'x'.repeat(bound + 1) }, { ...valid, accountId: 'other' },
        { ...valid, slot: -1 }, { ...valid, slot: 3 },
      ]) {
        expect(() => assertGameCommand(invalid)).toThrow('Invalid game command.')
        expect(commandSchema.safeParse(invalid).success).toBe(false)
      }
      for (const expected of ['{', 'null', '[]', '{}', JSON.stringify({ ...JSON.parse(valid.expected), extra: true })]) rejects(state, { ...valid, expected })
      rejects(state, request(state, kind, 1), kind === 'preset' ? 'This preset slot is empty.' : `This production ${kind} slot is empty.`)
    }
  })
})
