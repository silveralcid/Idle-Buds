import { MAX_PRESETS, PRESET_NAME_MAX, requireRule } from './limits.ts'
import { presetRequirements, requireMet } from './requirements.ts'
import type { FormationPreset, GameState } from './types.ts'

const EMPTY_SLOT = 'This preset slot is empty.'

function slotIndex(slot: number): number {
  requireRule(Number.isInteger(slot) && slot >= 0 && slot < MAX_PRESETS, 'Choose a preset slot from 1 to 3.')
  return slot
}

function presetName(name: string): string {
  const trimmed = name.trim()
  requireRule(trimmed.length >= 1 && trimmed.length <= PRESET_NAME_MAX && !/[\p{Cc}\p{Cf}]/u.test(trimmed), `Preset names are 1 to ${PRESET_NAME_MAX} printable characters.`)
  return trimmed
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

export function renamePreset(state: GameState, slot: number, name: string): string {
  const entry = saved(state, slot)
  entry.name = presetName(name)
  return `Preset renamed to ${entry.name}.`
}

export function clearPreset(state: GameState, slot: number): string {
  const entry = saved(state, slot)
  store(state, slot, null)
  return `Preset ${entry.name} cleared.`
}

/** All-or-nothing: every rule is checked first, then formation and loadout change together. */
export function applyPreset(state: GameState, slot: number): string {
  slotIndex(slot)
  requireMet(presetRequirements(state, slot))
  const entry = saved(state, slot)
  state.formation = [...entry.budIds]
  for (const gearSlot of ['weapon', 'armor'] as const) {
    const id = entry[gearSlot]
    if (id === null) delete state.loadout[gearSlot]
    else state.loadout[gearSlot] = id
  }
  return `Preset ${entry.name} applied.`
}
