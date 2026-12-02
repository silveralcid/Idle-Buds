import { describe, expect, it } from 'vitest'
import { applyCommand, createPlayer, xpForLevel } from '../../src/game/index.ts'
import { BATTLE_IDLE_MESSAGE, UNEQUIP_STORAGE_MESSAGE } from '../../src/game/requirements.ts'
import type { GameState, GearSlot } from '../../src/game/types.ts'
import { compareEquipment } from '../../src/ui/equipment-model.ts'

function fixture(): GameState {
  const state = createPlayer('Equipment', 0, 'equipment-preview')
  state.xp.Ranged = xpForLevel(12, 'tender')
  state.xp.Vitality = xpForLevel(10, 'tender')
  state.equipment = [
    { id: 'blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3, technique: 'Guard', maker: 'Artisan' },
    { id: 'vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
    { id: 'support', definitionId: 'prism-vest', slot: 'armor', bonus: 4 },
    { id: 'locked', definitionId: 'basalt-maul', slot: 'weapon', bonus: 7, technique: 'Guard' },
  ]
  state.loadout = { weapon: 'blade', armor: 'vest' }
  state.presets = [{ name: 'Keep', budIds: [], weapon: 'blade', armor: 'vest' }]
  return state
}

function preview(state: GameState, slot: GearSlot, id: string | null) {
  const before = structuredClone(state)
  const result = compareEquipment(state, slot, id)
  expect(state).toEqual(before)
  if ('error' in result) throw new Error(result.error)
  return result
}

describe('owned equipment previews', () => {
  it('the same actual instance has zero change and preserves ownership, loadout and presets', () => {
    const result = preview(fixture(), 'weapon', 'blade')
    expect(result.after).toEqual(result.before)
    expect(result.eligible).toBe(true)
    expect(result.current?.id).toBe('blade')
    expect(result.candidate?.id).toBe('blade')
  })

  it('uses each weapon discipline and current skill, not only the difference between rolls', () => {
    const result = preview(fixture(), 'weapon', 'slinger')
    // Melee 1, +2 weapon: 4 + 2 + 0 = 6. Ranged 12, +3 weapon: 4 + 3 + 3 = 10.
    // Vitality 10, +3 armor: 16 + 3 + 5 = 24. Solo Tender uses those exact stats.
    expect(result.before).toMatchObject({ attack: 6, health: 24, battleAttack: 6, battleHealth: 24, discipline: 'Melee', technique: 'Strike' })
    expect(result.after).toMatchObject({ attack: 10, health: 24, battleAttack: 10, battleHealth: 24, discipline: 'Ranged', technique: 'Guard' })
    expect(result.candidate?.maker).toBe('Artisan')
    expect(result.eligible).toBe(true)
  })

  it('includes reserve rounding and Command changes for the actual formation', () => {
    const state = fixture()
    state.buds = [{ id: 'bud', speciesId: 'pebbleback', sex: 'Female', xp: 0, bond: 0, protected: false,
      ivs: { attack: 0, health: 0, gather: 0, craft: 0 }, trait: 'Diligent' }]
    state.formation = ['bud']
    const result = preview(state, 'weapon', 'slinger')
    // 6 -> 10 raw attack: reserve 3 -> 5; floor(15% * attack) goes 0 -> 1.
    expect(result.before).toMatchObject({ battleAttack: 3, battleHealth: 12, buds: [{ id: 'bud', attack: 2 }] })
    expect(result.after).toMatchObject({ battleAttack: 5, battleHealth: 12, buds: [{ id: 'bud', attack: 3 }] })
    const armor = preview(state, 'armor', 'support')
    expect(armor.before.health).toBe(24)
    expect(armor.after.health).toBe(25)
    expect(armor.after.battleHealth).toBe(12)
  })

  it('shows armor effect fallback and support while preserving the equipped weapon', () => {
    const result = preview(fixture(), 'armor', 'support')
    expect(result.before).toMatchObject({ health: 24, effect: 'Guard', support: false, technique: 'Strike', discipline: 'Melee' })
    expect(result.after).toMatchObject({ health: 25, effect: 'Mend', support: true, technique: 'Strike', discipline: 'Melee' })
  })

  it('compares both an unequipped current slot and deliberate unequipping', () => {
    const state = fixture()
    delete state.loadout.weapon
    const adding = preview(state, 'weapon', 'slinger')
    expect(adding.current).toBeNull()
    expect(adding.before).toMatchObject({ attack: 4, discipline: 'Melee', technique: undefined })
    expect(adding.after.attack).toBe(10)
    const removing = preview(fixture(), 'armor', null)
    expect(removing.candidate).toBeNull()
    expect(removing.after).toMatchObject({ health: 21, effect: undefined, support: false })
    expect(removing.eligible).toBe(true)
  })

  it('retains hypothetical stats while explaining unmet skill requirements', () => {
    const state = fixture()
    const result = preview(state, 'weapon', 'locked')
    expect(result.after.attack).toBe(11)
    expect(result.eligible).toBe(false)
    expect(result.blockers).toEqual(['Requires Melee level 22.'])
    expect(result.requirements).toMatchObject([{ current: 1, level: 22, met: false }])
    state.xp.Melee = xpForLevel(22, 'tender')
    expect(preview(state, 'weapon', 'locked')).toMatchObject({ eligible: true, after: { attack: 16 } })
  })

  it('explains active patrol restrictions while leaving the preview available', () => {
    const state = applyCommand(fixture(), { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, 0).state
    expect(preview(state, 'weapon', 'slinger')).toMatchObject({ eligible: false, blockers: [BATTLE_IDLE_MESSAGE], after: { attack: 10 } })
  })

  it('checks the real unequip storage rule without blocking a same-slot swap', () => {
    const state = fixture()
    // Three stored gear pieces + twenty-one item slots fill the initial 24-slot bag.
    state.inventory = Object.fromEntries(Array.from({ length: 21 }, (_, index) => [`test-${index}`, 1]))
    expect(preview(state, 'weapon', null)).toMatchObject({ eligible: false, blockers: [UNEQUIP_STORAGE_MESSAGE] })
    expect(preview(state, 'weapon', 'slinger').eligible).toBe(true)
  })

  it('refuses missing, traded, cross-account, wrong-slot and unknown-definition instances', () => {
    const state = fixture()
    for (const id of ['missing', 'another-account-gear', 'vest']) expect(compareEquipment(state, 'weapon', id)).toHaveProperty('error')
    state.equipment = state.equipment.filter(gear => gear.id !== 'slinger')
    expect(compareEquipment(state, 'weapon', 'slinger')).toHaveProperty('error')
    state.equipment.push({ id: 'unknown', definitionId: 'constructor', slot: 'weapon', bonus: 1 })
    expect(compareEquipment(state, 'weapon', 'unknown')).toHaveProperty('error')
    state.loadout.armor = 'gone'
    expect(compareEquipment(state, 'weapon', 'blade')).toEqual({ error: 'Equipped gear is unavailable. Refresh your equipment before comparing.' })
  })
})
