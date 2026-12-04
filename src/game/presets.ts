import { GEAR_DEFINITIONS } from '../data/catalog.ts'
import { MAX_PRESETS, PRESET_INTENT_SNAPSHOT_MAX, PRESET_NAME_MAX, requireRule, RuleError } from './limits.ts'
import { presetRequirements, requireMet } from './requirements.ts'
import { assertSavedDeletionUnchanged, savedDeletionSnapshot } from './saved-deletion.ts'
import type { FormationPreset, GameState, PlayerView } from './types.ts'

const EMPTY_SLOT = 'This preset slot is empty.'
const INVALID_SNAPSHOT = 'Invalid saved preset snapshot.'
const INVALID_APPLICATION = 'Invalid preset application confirmation.'
const identifier = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)

function slotIndex(slot: number): number {
  requireRule(Number.isInteger(slot) && slot >= 0 && slot < MAX_PRESETS, 'Choose a preset slot from 1 to 3.')
  return slot
}

function presetName(name: string): string {
  const trimmed = name.trim()
  requireRule(trimmed.length >= 1 && trimmed.length <= PRESET_NAME_MAX && !/[\p{Cc}\p{Cf}]/u.test(trimmed), `Preset names are 1 to ${PRESET_NAME_MAX} printable characters.`)
  return trimmed
}

/** Saved references can outlive ownership; only new or edited intent checks current ownership below. */
function validatePreset(value: unknown): asserts value is FormationPreset {
  requireRule(value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null), 'Invalid formation preset.')
  const entry = value as Record<string, unknown>
  requireRule(Reflect.ownKeys(entry).every(key => key === 'name' || key === 'budIds' || key === 'weapon' || key === 'armor')
    && typeof entry.name === 'string', 'Invalid formation preset.')
  requireRule(entry.name.length <= PRESET_NAME_MAX, `Preset names are 1 to ${PRESET_NAME_MAX} printable characters.`)
  presetName(entry.name)
  requireRule(Array.isArray(entry.budIds) && entry.budIds.length <= 5 && Array.from(entry.budIds).every(identifier),
    'Choose up to 5 owned Buds for this preset.')
  requireRule(new Set(entry.budIds).size === entry.budIds.length, 'Preset Buds must be unique.')
  requireRule((entry.weapon === null || identifier(entry.weapon)) && (entry.armor === null || identifier(entry.armor)),
    'Choose owned equipment or Unequipped for each preset slot.')
}

function validateAuthoredPreset(state: PlayerView, entry: FormationPreset): void {
  validatePreset(entry)
  requireRule(entry.budIds.every(id => state.buds.some(bud => bud.id === id)),
    'Choose currently owned Buds for this preset. Remove or replace unavailable Buds before saving.')
  for (const slot of ['weapon', 'armor'] as const) {
    const id = entry[slot]
    if (id === null) continue
    const gear = state.equipment.find(piece => piece.id === id && piece.slot === slot)
    requireRule(gear && Object.hasOwn(GEAR_DEFINITIONS, gear.definitionId) && GEAR_DEFINITIONS[gear.definitionId].slot === slot,
      'Choose currently owned equipment that fits each preset slot. Remove or replace unavailable gear before saving.')
  }
}

/** Preparation ignores patrols, temporary commitments, equip levels and current storage space. */
export function authorPresetReason(state: PlayerView, entry: FormationPreset): string | undefined {
  try { validateAuthoredPreset(state, entry); return undefined }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return error.message
  }
}

/** Only configured fields matter; fixed key order survives PostgreSQL JSONB serialization. */
export function presetIntentSnapshot(entry: FormationPreset | null | undefined): string {
  return JSON.stringify(entry == null ? null : { name: entry.name, budIds: entry.budIds, weapon: entry.weapon, armor: entry.armor })
}

function applicationSnapshot(slot: number, entry: FormationPreset | null | undefined): string {
  return JSON.stringify({ type: 'applyPreset', slot, preset: JSON.parse(presetIntentSnapshot(entry)) })
}

/** Confirm the displayed saved source, without binding live formation, equipment or elapsed progress. */
export function presetApplySnapshot(state: PlayerView, slot: number): string {
  slotIndex(slot)
  const snapshot = applicationSnapshot(slot, state.presets?.[slot])
  requireRule(snapshot.length <= PRESET_INTENT_SNAPSHOT_MAX, INVALID_APPLICATION)
  return snapshot
}

/** Omission is decoded only for historical same-ID receipt recovery, never for a new application. */
function assertPresetApplicationUnchanged(state: PlayerView, slot: number, expected: string | undefined): void {
  requireRule(expected !== undefined, 'Review this saved preset before applying it.')
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRESET_INTENT_SNAPSHOT_MAX, INVALID_APPLICATION)
  let snapshot: string
  try {
    const parsed: unknown = JSON.parse(expected)
    requireRule(parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed), INVALID_APPLICATION)
    const entry = parsed as Record<string, unknown>
    requireRule(Reflect.ownKeys(entry).every(key => key === 'type' || key === 'slot' || key === 'preset')
      && entry.type === 'applyPreset' && entry.slot === slot && Object.hasOwn(entry, 'preset'), INVALID_APPLICATION)
    if (entry.preset !== null) validatePreset(entry.preset)
    snapshot = applicationSnapshot(slot, entry.preset as FormationPreset | null)
  } catch { throw new RuleError(INVALID_APPLICATION) }
  requireRule(snapshot === presetApplySnapshot(state, slot), 'This saved preset changed. Review it before applying.')
}

function assertPresetUnchanged(current: FormationPreset | null | undefined, expected: string): void {
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRESET_INTENT_SNAPSHOT_MAX, INVALID_SNAPSHOT)
  let previous: FormationPreset | null
  try {
    const parsed: unknown = JSON.parse(expected)
    if (parsed !== null) validatePreset(parsed)
    previous = parsed
  } catch { throw new RuleError(INVALID_SNAPSHOT) }
  requireRule(presetIntentSnapshot(current) === presetIntentSnapshot(previous),
    'This saved preset changed while you were editing. Close the editor and reopen it before saving.')
}

function saved(state: GameState, slot: number): FormationPreset {
  const entry = state.presets?.[slotIndex(slot)]
  requireRule(entry, EMPTY_SLOT)
  return entry
}

function store(state: GameState, slot: number, entry: FormationPreset | null): void {
  const presets = state.presets ?? []
  while (presets.length < MAX_PRESETS) presets.push(null)
  presets[slot] = entry
  // Keep the saved shape minimal: drop trailing empty slots, and the field itself when none remain.
  while (presets.length > 0 && presets[presets.length - 1] === null) presets.pop()
  if (presets.length === 0) delete state.presets
  else state.presets = presets
}

/** Captures the current formation and Tender loadout. Saving never changes either, so it is allowed during a patrol. */
export function savePreset(state: GameState, slot: number, name: string): string {
  const label = presetName(name)
  store(state, slotIndex(slot), { name: label, budIds: [...state.formation], weapon: state.loadout.weapon ?? null, armor: state.loadout.armor ?? null })
  return `Preset ${label} saved.`
}

/** The normal account transaction serializes this compare-and-save; no live formation or work changes. */
export function authorPreset(state: GameState, slot: number, entry: FormationPreset, expected: string): string {
  slotIndex(slot)
  validateAuthoredPreset(state, entry)
  assertPresetUnchanged(state.presets?.[slot], expected)
  const next = { name: presetName(entry.name), budIds: [...entry.budIds], weapon: entry.weapon, armor: entry.armor }
  store(state, slot, next)
  return `Preset ${next.name} saved. Live formation and equipment continue unchanged.`
}

export function renamePreset(state: GameState, slot: number, name: string): string {
  const entry = saved(state, slot)
  entry.name = presetName(name)
  return `Preset renamed to ${entry.name}.`
}

export function presetDeletionSnapshot(state: PlayerView, slot: number): string {
  return savedDeletionSnapshot('clearPreset', slotIndex(slot), state.presets?.[slot])
}

export function clearPreset(state: GameState, slot: number, expected?: string): string {
  slotIndex(slot)
  assertSavedDeletionUnchanged('clearPreset', slot, state.presets?.[slot], expected)
  const entry = saved(state, slot)
  store(state, slot, null)
  return `Preset ${entry.name} cleared.`
}

/** All-or-nothing: every rule is checked first, then formation and loadout change together. */
export function applyPreset(state: GameState, slot: number, expected?: string): string {
  slotIndex(slot)
  requireMet(presetRequirements(state, slot))
  assertPresetApplicationUnchanged(state, slot, expected)
  const entry = saved(state, slot)
  state.formation = [...entry.budIds]
  for (const gearSlot of ['weapon', 'armor'] as const) {
    const id = entry[gearSlot]
    if (id === null) delete state.loadout[gearSlot]
    else state.loadout[gearSlot] = id
  }
  return `Preset ${entry.name} applied.`
}
