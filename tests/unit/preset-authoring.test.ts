import { describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, buildFormation, inventoryCapacity, inventorySlotsUsed, publicState } from '../../src/game/index.ts'
import { executeCommand } from '../../src/game/commands.ts'
import { PRESET_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import { authorPresetReason, presetApplySnapshot, presetDeletionSnapshot, presetIntentSnapshot } from '../../src/game/presets.ts'
import { BATTLE_IDLE_MESSAGE, draftPresetRequirements, presetRequirements, unmet, UNEQUIP_STORAGE_MESSAGE } from '../../src/game/requirements.ts'
import type { FormationPreset, GameCommand, GameState } from '../../src/game/types.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

type Author = Extract<GameCommand, { type: 'authorPreset' }>
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const solo: FormationPreset = { name: 'Solo', budIds: [], weapon: null, armor: null }
const conflict = 'This saved preset changed while you were editing. Close the editor and reopen it before saving.'
const ownedBuds = 'Choose currently owned Buds for this preset. Remove or replace unavailable Buds before saving.'
const ownedGear = 'Choose currently owned equipment that fits each preset slot. Remove or replace unavailable gear before saving.'
function base() {
  const state = progressedFixture('Preset authoring', 0)
  state.inventory = { scrap: 40, fiber: 20 }
  state.equipment = [
    { id: 'owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'owned-slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 1, technique: 'Guard' },
    { id: 'owned-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
    { id: 'owned-maul', definitionId: 'basalt-maul', slot: 'weapon', bonus: 5 },
  ]
  state.loadout = { weapon: 'owned-blade', armor: 'owned-vest' }
  return state
}
function authored(preset = solo, slot = 0, expected = 'null'): Author { return { type: 'authorPreset', slot, preset, expected } }
function reject(state: GameState, command: Author, message: string, publicMessage = message) {
  const before = structuredClone(state)
  expect(() => applyCommand(state, command, state.lastAt)).toThrow(publicMessage)
  expect(state).toEqual(before)
  expect(() => executeCommand(state, command, state.lastAt)).toThrow(message)
  expect(state).toEqual(before)
}
function fillBag(state: GameState) {
  while (inventorySlotsUsed(state) < inventoryCapacity(state)) {
    state.equipment.push({ id: `preset-full-${state.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  }
}

describe('independently authored formation presets', () => {
  it('previews and saves future intent during partial patrol, work and breeding without touching live assets or pending output', () => {
    let state = base()
    state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } })
    state = run(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
    state = run(state, { type: 'pauseActivity', workerId: state.buds[0].id }, 1_000)
    state.breeding = { primaryId: state.buds[1].id, secondaryId: state.buds[4].id, speciesId: 'coilbit', readyAt: 100_000, enhanced: false }
    fillBag(state)
    state.pendingRewards = { Mining: { items: { 'portal-dust': 2 }, gear: [] } }
    state.presets = [null, { ...solo, name: 'Other slot' }]
    const draft: FormationPreset = { name: ' Tomorrow ', budIds: [state.buds[1].id, state.buds[0].id], weapon: 'owned-maul', armor: null }
    const before = structuredClone(state)
    expect(authorPresetReason(publicState(state), draft)).toBeUndefined()
    const requirements = draftPresetRequirements(publicState(state), draft)
    expect(requirements.filter(entry => !entry.met).map(entry => entry.message)).toEqual([
      BATTLE_IDLE_MESSAGE, 'A preset Bud is committed to work or breeding.', 'Requires Melee level 22.', UNEQUIP_STORAGE_MESSAGE,
    ])
    expect(state).toEqual(before)
    const result = applyCommand(state, authored(draft), state.lastAt)
    expect(result.message).toBe('Preset Tomorrow saved. Live formation and equipment continue unchanged.')
    expect(result.state.presets).toEqual([{ ...draft, name: 'Tomorrow' }, before.presets![1]])
    expect({ ...result.state, presets: before.presets }).toEqual(before)
    expect(() => applyCommand(result.state, { type: 'applyPreset', slot: 0, expected: presetApplySnapshot(result.state, 0) }, state.lastAt)).toThrow(BATTLE_IDLE_MESSAGE)
    expect(result.state.version).toBe(4)
  })

  it('reconciles elapsed time before saving and changes only the chosen slot relative to ordinary advancement', () => {
    let state = base()
    state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 5 } })
    const reconciled = advance(state, 5_000).state
    const result = applyCommand(state, authored(solo, 2), 5_000).state
    expect(result.presets).toEqual([null, null, solo])
    const { presets: _presets, ...withoutIntent } = result
    expect(withoutIntent).toEqual(reconciled)
    expect(result.activities.tender).toMatchObject({ remainingCount: 4, nextAt: 8_000, remainingMs: 3_000 })
    expect(result.inventory.scrap).toBe(42)
  })

  it('creates a solo preset or five explicit Buds, edits order and gear, and detaches the stored draft', () => {
    const state = base(), draft: FormationPreset = { name: 'Five', budIds: state.buds.slice(0, 5).map(bud => bud.id), weapon: 'owned-slinger', armor: 'owned-vest' }
    const saved = run(state, authored(draft))
    expect(saved.presets).toEqual([draft])
    expect(publicState(JSON.parse(JSON.stringify(saved)) as GameState).presets).toEqual([draft])
    const reordered: FormationPreset = { ...draft, name: 'Reordered', budIds: [...draft.budIds].reverse(), armor: null }
    // Key order is immaterial across JSONB serialization; only configured fields compare.
    const expected = JSON.stringify({ armor: draft.armor, weapon: draft.weapon, budIds: draft.budIds, name: draft.name })
    const edited = run(saved, authored(reordered, 0, expected))
    expect(edited.presets).toEqual([reordered])
    reordered.budIds.pop()
    expect(edited.presets![0]!.budIds).toHaveLength(5)
    expect(saved.presets![0]!.budIds).toEqual(draft.budIds)
    const soloSaved = run(edited, authored(solo, 1))
    expect(soloSaved.presets![1]).toEqual(solo)
    expect(presetIntentSnapshot(undefined)).toBe('null')
    expect(presetIntentSnapshot(null)).toBe('null')
    expect(presetIntentSnapshot(solo)).toBe('{"name":"Solo","budIds":[],"weapon":null,"armor":null}')
  })

  it('rejects concurrent capture, rename, clear and author changes while allowing unrelated slot edits', () => {
    const state = run(base(), authored(solo)), expected = JSON.stringify(solo), command = authored({ ...solo, name: 'My edit' }, 0, expected)
    for (const competing of [
      { type: 'savePreset', slot: 0, name: 'Captured' },
      { type: 'renamePreset', slot: 0, name: 'Renamed' },
      { type: 'clearPreset', slot: 0, expected: presetDeletionSnapshot(state, 0) },
      authored({ ...solo, name: 'Other edit' }, 0, expected),
    ] as GameCommand[]) reject(run(state, competing), command, conflict)
    reject(run(base(), authored(solo)), authored({ ...solo, name: 'Empty edit' }), conflict)
    const otherSlot = run(state, authored({ ...solo, name: 'Other slot' }, 2))
    const accepted = run(otherSlot, command)
    expect(accepted.presets).toEqual([{ ...solo, name: 'My edit' }, null, { ...solo, name: 'Other slot' }])
    expect({ ...accepted, presets: otherSlot.presets }).toEqual(otherSlot)
  })

  it('atomically refuses malformed shapes, duplicate members, invalid names and exceeded bounds through public and direct dispatch', () => {
    const state = run(base(), authored(solo)), expected = JSON.stringify(solo), id = state.buds[0].id
    const cases: [unknown, string, string][] = [
      [{ ...solo, budIds: [id, id] }, 'Preset Buds must be unique.', 'Preset Buds must be unique.'],
      [{ ...solo, budIds: state.buds.map(bud => bud.id) }, 'Choose up to 5 owned Buds for this preset.', 'Invalid game command.'],
      [{ ...solo, budIds: ['bad id'] }, 'Choose up to 5 owned Buds for this preset.', 'Invalid game command.'],
      [{ ...solo, name: '   ' }, 'Preset names are 1 to 24 printable characters.', 'Preset names are 1 to 24 printable characters.'],
      [{ ...solo, name: 'bell\u0007' }, 'Preset names are 1 to 24 printable characters.', 'Preset names are 1 to 24 printable characters.'],
      [{ ...solo, name: 'x'.repeat(25) }, 'Preset names are 1 to 24 printable characters.', 'Invalid game command.'],
      [{ ...solo, unknown: true }, 'Invalid formation preset.', 'Invalid game command.'],
      [{ name: 'Missing', budIds: [], weapon: null }, 'Choose owned equipment or Unequipped for each preset slot.', 'Invalid game command.'],
    ]
    for (const [preset, direct, publicError] of cases) reject(state, authored(preset as FormationPreset, 0, expected), direct, publicError)
    reject(state, authored(solo, 3, expected), 'Choose a preset slot from 1 to 3.', 'Invalid game command.')
    reject(state, authored(solo, 0.5, expected), 'Choose a preset slot from 1 to 3.', 'Invalid game command.')
    const sparse = { ...solo, budIds: Array<string>(1) }
    expect(() => executeCommand(state, authored(sparse, 0, expected), state.lastAt)).toThrow('Choose up to 5 owned Buds for this preset.')
    expect(state.presets).toEqual([solo])
  })

  it('checks current asset ownership and canonical gear slots, while retaining unavailable saved references for explicit remapping', () => {
    const state = base()
    for (const preset of [{ ...solo, budIds: ['foreign-bud'] }, { ...solo, budIds: ['released-bud'] }]) reject(state, authored(preset), ownedBuds)
    for (const preset of [{ ...solo, weapon: 'foreign-gear' }, { ...solo, armor: 'owned-blade' }]) reject(state, authored(preset), ownedGear)
    const corrupt = base()
    corrupt.equipment.push({ id: 'mismatched', definitionId: 'fiber-vest', slot: 'weapon', bonus: 1 })
    reject(corrupt, authored({ ...solo, weapon: 'mismatched' }), ownedGear)
    const retired: FormationPreset = { name: 'Earlier owned', budIds: ['released-bud'], weapon: 'sold-weapon', armor: null }
    state.presets = [retired]
    expect(unmet(presetRequirements(state, 0))?.message).toBe('1 Bud in this preset is no longer owned.')
    reject(state, authored({ ...retired, name: 'Rename only' }, 0, JSON.stringify(retired)), ownedBuds)
    const replacement: FormationPreset = { name: 'Remapped', budIds: [state.buds[4].id], weapon: 'owned-slinger', armor: null }
    const fixed = run(state, authored(replacement, 0, JSON.stringify(retired)))
    expect(fixed.presets).toEqual([replacement])
    expect(state.presets).toEqual([retired])
    expect({ ...fixed, presets: state.presets }).toEqual(state)
  })

  it('refuses malformed or unbounded snapshots and exposes the exact authoring command through both validators', () => {
    const state = base(), command = authored(solo)
    expect(() => assertGameCommand(command)).not.toThrow()
    expect(commandSchema.safeParse(command).success).toBe(true)
    for (const expected of ['', 'not-json', '[]', '{}', '{"name":"Solo","budIds":[],"weapon":null,"armor":null,"extra":true}', 'x'.repeat(PRESET_INTENT_SNAPSHOT_MAX + 1)]) {
      const malformed = { ...command, expected }
      const envelopeInvalid = !expected.length || expected.length > PRESET_INTENT_SNAPSHOT_MAX
      reject(state, malformed, 'Invalid saved preset snapshot.', envelopeInvalid ? 'Invalid game command.' : 'Invalid saved preset snapshot.')
      if (envelopeInvalid) expect(commandSchema.safeParse(malformed).success).toBe(false)
    }
    const extra = { ...command, accountId: 'foreign' }
    expect(() => assertGameCommand(extra)).toThrow('Invalid game command.')
    expect(commandSchema.safeParse(extra).success).toBe(false)
  })

  it('applies saved valid intent exactly like separate manual formation and gear commands after all restrictions pass', () => {
    const original = base(), draft: FormationPreset = { name: 'Ready', budIds: [original.buds[4].id, original.buds[0].id], weapon: 'owned-slinger', armor: null }
    const saved = run(original, authored(draft))
    expect(draftPresetRequirements(saved, draft)).toEqual(presetRequirements(saved, 0))
    expect(unmet(draftPresetRequirements(saved, draft))).toBeUndefined()
    const applied = run(saved, { type: 'applyPreset', slot: 0, expected: presetApplySnapshot(saved, 0) })
    const manual = run(run(run(saved, { type: 'setFormation', budIds: draft.budIds }), { type: 'equip', slot: 'weapon', gearId: draft.weapon }), { type: 'equip', slot: 'armor', gearId: null })
    expect(applied).toEqual(manual)
    expect(buildFormation(publicState(applied))).toEqual(buildFormation(publicState(manual)))
    const blocked = base()
    fillBag(blocked)
    const savedSolo = run(blocked, authored(solo))
    expect(() => applyCommand(savedSolo, { type: 'applyPreset', slot: 0, expected: presetApplySnapshot(savedSolo, 0) }, savedSolo.lastAt)).toThrow(UNEQUIP_STORAGE_MESSAGE)
    expect(savedSolo.formation).toEqual(blocked.formation)
    expect(savedSolo.loadout).toEqual(blocked.loadout)
  })
})
