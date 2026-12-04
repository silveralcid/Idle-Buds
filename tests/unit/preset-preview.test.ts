import { describe, expect, it } from 'vitest'
import { applyCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, xpForLevel } from '../../src/game/index.ts'
import { draftPresetRequirements } from '../../src/game/requirements.ts'
import type { FormationPreset, GameState } from '../../src/game/types.ts'
import { presetCombatPreview } from '../../src/ui/preset-preview-model.ts'

function fixture(): GameState {
  const state = createPlayer('Preset preview', 0, 'preset-combat-preview')
  state.xp.Ranged = xpForLevel(12, 'tender')
  state.xp.Vitality = xpForLevel(10, 'tender')
  state.stats.catches = 2
  state.equipment = [
    { id: 'blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3, technique: 'Guard', maker: 'Artisan' },
    { id: 'vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
    { id: 'support', definitionId: 'prism-vest', slot: 'armor', bonus: 4 },
    { id: 'locked', definitionId: 'basalt-maul', slot: 'weapon', bonus: 7, technique: 'Guard' },
  ]
  state.buds = [
    { id: 'pebble', speciesId: 'pebbleback', sex: 'Female', xp: xpForLevel(10, 'bud'), bond: 2, protected: true,
      ivs: { attack: 10, health: 9, gather: 0, craft: 0 }, trait: 'Keen', technique: 'Strike' },
    { id: 'sprig', speciesId: 'spriglet', sex: 'Male', xp: xpForLevel(5, 'bud'), bond: 0, protected: false,
      ivs: { attack: 5, health: 6, gather: 0, craft: 0 }, trait: 'Stalwart', technique: 'Guard' },
  ]
  state.formation = ['pebble']
  state.loadout = { weapon: 'blade', armor: 'vest' }
  state.presets = [{ name: 'Live', budIds: ['pebble'], weapon: 'blade', armor: 'vest' }]
  state.pendingRewards = { Mining: { items: { scrap: 2 }, gear: [] } }
  return state
}

function draft(): FormationPreset { return { name: 'Alternative', budIds: ['sprig', 'pebble'], weapon: 'slinger', armor: 'support' } }

function preview(state: GameState, preset = draft()) {
  const beforeState = structuredClone(state), beforePreset = structuredClone(preset)
  const result = presetCombatPreview(state, preset)
  expect(state).toEqual(beforeState)
  expect(preset).toEqual(beforePreset)
  if ('error' in result) throw new Error(result.error)
  return result
}

describe('whole-preset combat preview', () => {
  it('uses exact draft order and both gear instances with independent current-level, IV and trait values', () => {
    const result = preview(fixture())
    // Ranged 12, +3 weapon: 4 + 3 + 3 = 10. Vitality 10, +4 armor: 16 + 4 + 5 = 25.
    // The reserve Tender is 5/12; floor(10 * .15) adds 1 Attack to each Bud.
    expect(result.tender).toEqual({ attack: 10, health: 25, battleAttack: 5, battleHealth: 12,
      discipline: 'Ranged', support: true, technique: 'Guard', effect: 'Mend' })
    // Spriglet: Attack 2 + 1 IV = 3; Health 7 + 2 IV + 1 level + 2 Stalwart = 12.
    // Pebbleback: Attack 2 + 2 IV + 1 level + 1 Keen = 6; Health 8 + 3 IV + 2 level = 13.
    expect(result.buds).toEqual([
      { id: 'sprig', name: 'Spriglet', speciesId: 'spriglet', affinity: 'Bloom', attack: 3, health: 12,
        battleAttack: 4, battleHealth: 12, ability: 'Mend', signature: 'second-wind', technique: 'Guard' },
      { id: 'pebble', name: 'Pebbleback', speciesId: 'pebbleback', affinity: 'Core', attack: 6, health: 13,
        battleAttack: 7, battleHealth: 13, ability: 'Guard', signature: 'bulwark', technique: 'Strike' },
    ])
  })

  it('shows a solo Tender and deliberate unequipping independently of the current lineup and loadout', () => {
    const state = fixture()
    const solo = { ...draft(), budIds: [] }
    expect(preview(state, solo)).toMatchObject({ buds: [], tender: { attack: 10, health: 25, battleAttack: 10, battleHealth: 25 } })
    const bare = { ...solo, weapon: null, armor: null }
    expect(preview(state, bare).tender).toEqual({ attack: 4, health: 21, battleAttack: 4, battleHealth: 21,
      discipline: 'Melee', support: false, technique: undefined, effect: undefined })
    const one = preview(state, { ...bare, budIds: ['pebble'] })
    expect(one.tender).toMatchObject({ battleAttack: 2, battleHealth: 10 })
    expect(one.buds[0]).toMatchObject({ attack: 6, battleAttack: 6, health: 13, battleHealth: 13 })
  })

  it('keeps numbers available while a draft name is being edited and returns detached values', () => {
    const state = fixture(), preset = draft()
    const result = preview(state, preset)
    for (const name of ['', ' ', 'A'.repeat(25), '\n']) expect(preview(state, { ...preset, name })).toEqual(result)
    result.buds[0].attack = 0
    result.buds[0].id = 'changed-preview-only'
    result.tender.attack = 0
    expect(state.buds[1].id).toBe('sprig')
    expect(preset.budIds).toEqual(['sprig', 'pebble'])
    const unchanged = preview(state, preset)
    expect(unchanged.buds[0]).toMatchObject({ id: 'sprig', attack: 3 })
    expect(unchanged.tender.attack).toBe(10)
  })

  it('keeps hypothetical stats separate from patrol, work, level and unequip-storage blockers', () => {
    let state = fixture()
    state.formation = []
    state = applyCommand(state, { type: 'startActivity', workerId: 'pebble', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } }, 0).state
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, 0).state
    while (inventorySlotsUsed(state) < inventoryCapacity(state)) {
      state.equipment.push({ id: `stored-${state.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    }
    const preset = { ...draft(), budIds: ['pebble'], weapon: 'locked', armor: null }
    const before = structuredClone(state)
    expect(draftPresetRequirements(state, preset).filter(entry => !entry.met).map(entry => entry.message)).toEqual([
      'Stop the current battle order before changing your formation or gear.', 'A preset Bud is committed to work or breeding.',
      'Requires Melee level 22.', 'Free an inventory slot before unequipping.',
    ])
    expect(preview(state, preset)).toMatchObject({
      buds: [{ id: 'pebble', battleAttack: 7, battleHealth: 13 }],
      tender: { attack: 11, health: 21, battleAttack: 5, battleHealth: 10, discipline: 'Melee', support: false },
    })
    expect(state).toEqual(before)
  })

  it('refreshes current skills and owned Bud progress without changing the exact configured draft', () => {
    const state = fixture(), preset = draft()
    state.xp.Ranged = xpForLevel(16, 'tender')
    state.xp.Vitality = xpForLevel(12, 'tender')
    state.buds[0].xp = xpForLevel(20, 'bud')
    const result = preview(state, preset)
    expect(result.tender).toMatchObject({ attack: 11, health: 26, battleAttack: 5, battleHealth: 13 })
    expect(result.buds[1]).toMatchObject({ id: 'pebble', attack: 7, health: 15, battleAttack: 8, battleHealth: 15 })
    expect(preset).toEqual({ name: 'Alternative', budIds: ['sprig', 'pebble'], weapon: 'slinger', armor: 'support' })
    expect(preview(state, { ...preset, budIds: ['pebble', 'sprig'] }).buds.map(bud => bud.id)).toEqual(['pebble', 'sprig'])
  })

  it('reports actual armor effects and leaves signature triggers unapplied', () => {
    const state = fixture()
    state.equipment.find(gear => gear.id === 'support')!.technique = 'Guard'
    state.buds = [
      { id: 'rally', speciesId: 'sparkshrew', sex: 'Female', xp: 0, bond: 0, protected: false,
        ivs: { attack: 0, health: 0, gather: 0, craft: 0 }, trait: 'Diligent' },
      { id: 'ally', speciesId: 'coilbit', sex: 'Male', xp: 0, bond: 0, protected: false,
        ivs: { attack: 0, health: 0, gather: 0, craft: 0 }, trait: 'Diligent' },
    ]
    const result = preview(state, { ...draft(), budIds: ['rally', 'ally'] })
    expect(result.tender).toMatchObject({ effect: 'Guard', support: true, technique: 'Guard' })
    // Command adds one to raw 4 and 3. Rally's +2 same-affinity trigger has not happened.
    expect(result.buds).toMatchObject([
      { id: 'rally', battleAttack: 5, battleHealth: 8, signature: 'rally', technique: undefined },
      { id: 'ally', battleAttack: 4, battleHealth: 6, signature: 'pierce', technique: undefined },
    ])
  })

  it('refuses the entire preview for missing, escrowed or foreign references instead of substituting assets', () => {
    const state = fixture()
    const unavailable = 'Choose currently owned Buds for this preset. Remove or replace unavailable Buds before saving.'
    const unavailableGear = 'Choose currently owned equipment that fits each preset slot. Remove or replace unavailable gear before saving.'
    for (const budIds of [['sprig', 'missing'], ['another-account-bud']]) expect(presetCombatPreview(state, { ...draft(), budIds })).toEqual({ error: unavailable })
    for (const weapon of ['missing', 'another-account-gear', 'vest']) expect(presetCombatPreview(state, { ...draft(), weapon })).toEqual({ error: unavailableGear })
    state.buds = state.buds.filter(bud => bud.id !== 'pebble')
    state.storageReservations = { offer: { kind: 'bud' } }
    expect(presetCombatPreview(state, draft())).toEqual({ error: unavailable })
    state.equipment = state.equipment.filter(gear => gear.id !== 'slinger')
    expect(presetCombatPreview(state, { ...draft(), budIds: [] })).toEqual({ error: unavailableGear })
  })

  it('rejects invalid draft membership, unknown species and noncanonical gear definitions or slots', () => {
    const state = fixture()
    expect(presetCombatPreview(state, { ...draft(), budIds: ['pebble', 'pebble'] })).toEqual({ error: 'Preset Buds must be unique.' })
    expect(presetCombatPreview(state, { ...draft(), budIds: Array(6).fill('pebble') })).toEqual({ error: 'Choose up to 5 owned Buds for this preset.' })
    expect(presetCombatPreview(state, { ...draft(), budIds: [''] })).toEqual({ error: 'Choose up to 5 owned Buds for this preset.' })
    state.buds[0].speciesId = 'constructor'
    expect(presetCombatPreview(state, draft())).toEqual({ error: 'The species of Bud pebble is unavailable. Remove or replace that Bud to preview.' })
    const preset = { ...draft(), budIds: ['sprig'] }
    state.equipment.find(gear => gear.id === 'slinger')!.definitionId = 'constructor'
    expect(presetCombatPreview(state, preset)).toEqual({ error: 'Choose currently owned equipment that fits each preset slot. Remove or replace unavailable gear before saving.' })
    state.equipment.find(gear => gear.id === 'slinger')!.definitionId = 'fiber-vest'
    expect(presetCombatPreview(state, preset)).toHaveProperty('error')
  })

  it('does not use stale current references when every explicit draft reference is valid', () => {
    const state = fixture()
    state.formation = ['unavailable-live-bud']
    state.loadout = { weapon: 'unavailable-live-weapon', armor: 'unavailable-live-armor' }
    expect(preview(state)).toMatchObject({ buds: [{ id: 'sprig', battleAttack: 4 }, { id: 'pebble', battleAttack: 7 }],
      tender: { attack: 10, health: 25, battleAttack: 5, battleHealth: 12 } })
  })
})
