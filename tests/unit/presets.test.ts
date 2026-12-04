import { describe, expect, it } from 'vitest'
import { advance, applyCommand, buildFormation, inventoryCapacity, inventorySlotsUsed, publicState, resolveBattle, RuleError } from '../../src/game/index.ts'
import type { FormationPreset, GameCommand, GameState } from '../../src/game/types.ts'
import { BATTLE_IDLE_MESSAGE, presetRequirements, unmet, UNEQUIP_STORAGE_MESSAGE } from '../../src/game/requirements.ts'
import { presetApplySnapshot, presetDeletionSnapshot } from '../../src/game/presets.ts'
import { keyMoments } from '../../src/game/battle-playback.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

const EMPTY = 'This preset slot is empty.'

/** Progressed fixture with two weapons and one armor owned; formation = buds[2], buds[3]; first weapon equipped. */
function base(): GameState {
  const state = progressedFixture('Presets', 0)
  state.equipment.push(
    { id: 'gear-a', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 },
    { id: 'gear-b', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 1 },
    { id: 'gear-c', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
  )
  state.loadout = { weapon: 'gear-a' }
  return state
}

// Existing synchronous eligibility cases apply a current reviewed card; independent confirmation cases cover omission and races.
const reviewed = (state: GameState, command: GameCommand): GameCommand => command.type === 'applyPreset'
  && Number.isInteger(command.slot) && command.slot >= 0 && command.slot < 3
  ? { ...command, expected: presetApplySnapshot(state, command.slot) }
  : command.type === 'clearPreset' && Number.isInteger(command.slot) && command.slot >= 0 && command.slot < 3
    ? { ...command, expected: presetDeletionSnapshot(state, command.slot) } : command
const run = (state: GameState, command: GameCommand) => applyCommand(structuredClone(state), reviewed(state, command), state.lastAt)
const ok = (state: GameState, ...commands: GameCommand[]) => commands.reduce((current, command) => run(current, command).state, state)

/** The rejected command message; the input state must be left exactly as it was. */
function refused(state: GameState, command: GameCommand): string {
  command = reviewed(state, command)
  const before = structuredClone(state)
  let message = ''
  try { applyCommand(state, command, state.lastAt) } catch (failure) {
    if (!(failure instanceof RuleError)) throw failure
    message = failure.message
  }
  expect(message).not.toBe('')
  expect(state).toEqual(before)
  return message
}

const withPreset = (state: GameState, preset: Partial<FormationPreset> & { budIds: string[] }, slot = 0): GameState => {
  const next = structuredClone(state)
  next.presets ??= []
  next.presets[slot] = { name: 'Raid', weapon: null, armor: null, ...preset }
  return next
}
const fillInventory = (state: GameState) => {
  const free = inventoryCapacity(state) - inventorySlotsUsed({ ...state, inventory: {} })
  state.inventory = Object.fromEntries(Array.from({ length: free }, (_, index) => [`filler-${index}`, 1]))
  expect(inventorySlotsUsed(state)).toBe(inventoryCapacity(state))
}

describe('saving, renaming, clearing and applying presets', () => {
  it('captures the formation and loadout, trims the name and exposes it in the public view', () => {
    const state = ok(base(), { type: 'equip', slot: 'armor', gearId: 'gear-c' }, { type: 'savePreset', slot: 1, name: '  Raid squad ' })
    const [empty, saved] = state.presets ?? []
    expect(empty).toBeNull()
    expect(saved).toEqual({ name: 'Raid squad', budIds: [state.buds[2].id, state.buds[3].id], weapon: 'gear-a', armor: 'gear-c' })
    expect(publicState(state).presets).toEqual(state.presets)
    expect(base().presets).toBeUndefined()
  })

  it('saves over, renames and clears a slot, dropping the field when nothing is left', () => {
    let state = ok(base(), { type: 'savePreset', slot: 2, name: 'One' })
    expect(state.presets).toHaveLength(3)
    state = ok(state, { type: 'setFormation', budIds: [] }, { type: 'savePreset', slot: 2, name: 'Solo' })
    expect(state.presets?.[2]).toMatchObject({ name: 'Solo', budIds: [] })
    state = ok(state, { type: 'renamePreset', slot: 2, name: 'Tender only' })
    expect(state.presets?.[2]?.name).toBe('Tender only')
    state = ok(state, { type: 'clearPreset', slot: 2 })
    expect(state.presets).toBeUndefined()
  })

  it('applies a saved formation and loadout together and keeps assets in place', () => {
    const start = ok(base(), { type: 'equip', slot: 'armor', gearId: 'gear-c' }, { type: 'savePreset', slot: 0, name: 'Pair' })
    const other = ok(start, { type: 'setFormation', budIds: [start.buds[4].id] }, { type: 'equip', slot: 'weapon', gearId: 'gear-b' }, { type: 'equip', slot: 'armor', gearId: null }, { type: 'savePreset', slot: 1, name: 'Other' })
    expect(other.formation).toEqual([start.buds[4].id])
    const back = run(other, { type: 'applyPreset', slot: 0 })
    expect(back.message).toBe('Preset Pair applied.')
    expect(back.state.formation).toEqual(start.formation)
    expect(back.state.loadout).toEqual({ weapon: 'gear-a', armor: 'gear-c' })
    expect(back.state.equipment).toEqual(other.equipment)
    expect(back.state.presets).toEqual(other.presets)
    const solo = ok(other, { type: 'setFormation', budIds: [] }, { type: 'equip', slot: 'weapon', gearId: null }, { type: 'savePreset', slot: 2, name: 'Bare' }, { type: 'applyPreset', slot: 0 }, { type: 'applyPreset', slot: 2 })
    expect(solo.formation).toEqual([])
    expect(solo.loadout).toEqual({})
  })

  it('applies a preset whose Buds are in the current formation, reordering it', () => {
    const state = base()
    const [first, second] = state.formation
    const reordered = withPreset(state, { budIds: [second, first], weapon: 'gear-a' })
    expect(ok(reordered, { type: 'applyPreset', slot: 0 }).formation).toEqual([second, first])
  })

  it('validates names, slots and extra fields', () => {
    const state = base()
    expect(refused(state, { type: 'savePreset', slot: 0, name: '   ' })).toBe('Preset names are 1 to 24 printable characters.')
    expect(refused(state, { type: 'savePreset', slot: 0, name: 'bell\u0007' })).toBe('Preset names are 1 to 24 printable characters.')
    expect(refused(state, { type: 'savePreset', slot: 0, name: 'x'.repeat(25) })).toBe('Invalid game command.')
    expect(refused(state, { type: 'savePreset', slot: 3, name: 'Four' })).toBe('Invalid game command.')
    expect(refused(state, { type: 'applyPreset', slot: -1 })).toBe('Invalid game command.')
    expect(refused(state, { type: 'applyPreset', slot: 0.5 })).toBe('Invalid game command.')
    expect(refused(state, { type: 'clearPreset', slot: 0, extra: 1 } as unknown as GameCommand)).toBe('Invalid game command.')
    expect(refused(state, { type: 'savePreset', slot: 0 } as unknown as GameCommand)).toBe('Invalid game command.')
    expect(ok(state, { type: 'savePreset', slot: 0, name: 'x'.repeat(24) }).presets?.[0]?.name).toHaveLength(24)
  })

  it('refuses to rename, clear or apply an empty slot', () => {
    const state = base()
    for (const type of ['applyPreset', 'clearPreset'] as const) expect(refused(state, { type, slot: 1 })).toBe(EMPTY)
    expect(refused(state, { type: 'renamePreset', slot: 1, name: 'Nope' })).toBe(EMPTY)
    expect(unmet(presetRequirements(state, 1))?.message).toBe(EMPTY)
  })
})

describe('apply refusals are exact and atomic', () => {
  it('refuses while a patrol is running, but still allows saving', () => {
    const patrolling = ok(base(), { type: 'savePreset', slot: 0, name: 'Raid' }, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
    expect(refused(patrolling, { type: 'applyPreset', slot: 0 })).toBe(BATTLE_IDLE_MESSAGE)
    expect(ok(patrolling, { type: 'savePreset', slot: 1, name: 'During' }).presets?.[1]?.name).toBe('During')
    const stopped = ok(patrolling, { type: 'stopActivity' })
    expect(run(stopped, { type: 'applyPreset', slot: 0 }).message).toBe('Preset Raid applied.')
  })

  it('names how many saved Buds are no longer owned', () => {
    const start = base()
    const state = withPreset(start, { budIds: [start.buds[0].id, start.buds[1].id, start.buds[2].id] })
    const one = ok(state, { type: 'releaseBud', budId: start.buds[0].id, confirm: true })
    expect(refused(one, { type: 'applyPreset', slot: 0 })).toBe('1 Bud in this preset is no longer owned.')
    const two = ok(one, { type: 'releaseBud', budId: start.buds[1].id, confirm: true })
    expect(refused(two, { type: 'applyPreset', slot: 0 })).toBe('2 Buds in this preset are no longer owned.')
  })

  it('refuses a Bud committed to work or breeding unless it is already in the formation', () => {
    const state = base()
    const worker = state.buds[4].id
    const busy = ok(withPreset(state, { budIds: [worker] }), { type: 'startActivity', workerId: worker, order: { kind: 'gather', nodeId: 'earth-scrap' } })
    expect(refused(busy, { type: 'applyPreset', slot: 0 })).toBe('A preset Bud is committed to work or breeding.')
    const breeding = withPreset(state, { budIds: [state.buds[0].id] })
    breeding.breeding = { primaryId: state.buds[0].id, secondaryId: state.buds[1].id, speciesId: state.buds[0].speciesId, readyAt: 1_000_000, enhanced: false }
    expect(refused(breeding, { type: 'applyPreset', slot: 0 })).toBe('A preset Bud is committed to work or breeding.')
  })

  it('refuses duplicate members', () => {
    const start = base()
    const state = withPreset(start, { budIds: [start.buds[0].id, start.buds[0].id] })
    expect(refused(state, { type: 'applyPreset', slot: 0 })).toBe('Preset Buds must be unique.')
  })

  it('refuses gear that is gone or above the combat level', () => {
    const state = base()
    expect(refused(withPreset(state, { budIds: [], weapon: 'gear-missing' }), { type: 'applyPreset', slot: 0 })).toBe('Preset gear is no longer owned.')
    expect(refused(withPreset(state, { budIds: [], armor: 'gear-b' }), { type: 'applyPreset', slot: 0 })).toBe('Preset gear is no longer owned.')
    const heavy = structuredClone(state)
    heavy.equipment.push({ id: 'gear-heavy', definitionId: 'basalt-maul', slot: 'weapon', bonus: 5 })
    expect(refused(withPreset(heavy, { budIds: [], weapon: 'gear-heavy' }), { type: 'applyPreset', slot: 0 })).toBe('Requires Melee level 22.')
  })

  it('checks storage for unequipping, but not for a swap that frees as many slots as it uses', () => {
    const full = base()
    fillInventory(full)
    expect(refused(withPreset(full, { budIds: [], weapon: null }), { type: 'applyPreset', slot: 0 })).toBe(UNEQUIP_STORAGE_MESSAGE)
    const swapped = run(withPreset(full, { budIds: [], weapon: 'gear-b' }), { type: 'applyPreset', slot: 0 }).state
    expect(swapped.loadout).toEqual({ weapon: 'gear-b' })
    expect(run(withPreset(base(), { budIds: [], weapon: null }), { type: 'applyPreset', slot: 0 }).state.loadout).toEqual({})
  })
})

describe('presets never change anything else', () => {
  const sans = (state: GameState) => {
    const { formation: _formation, loadout: _loadout, presets: _presets, lastAt: _lastAt, ...rest } = structuredClone(state)
    return rest
  }

  it('changes only formation, loadout and presets (activities, breeding, escrow stay put)', () => {
    const start = base()
    start.storageReservations = { listing: { kind: 'gear' } }
    start.breeding = { primaryId: start.buds[0].id, secondaryId: start.buds[1].id, speciesId: start.buds[0].speciesId, readyAt: 1_000_000, enhanced: false }
    let state = ok(start, { type: 'savePreset', slot: 0, name: 'A' })
    expect(sans(state)).toEqual(sans(start))
    state = ok(state, { type: 'setFormation', budIds: [] }, { type: 'savePreset', slot: 1, name: 'B' }, { type: 'applyPreset', slot: 0 }, { type: 'renamePreset', slot: 1, name: 'C' }, { type: 'clearPreset', slot: 1 })
    expect(sans(state)).toEqual(sans(start))
    expect(state.formation).toEqual(start.formation)
  })

  it('survives time advancing and the public view round trip', () => {
    const state = ok(base(), { type: 'savePreset', slot: 0, name: 'Keep' })
    expect(advance(state, 60_000).state.presets).toEqual(state.presets)
    expect(buildFormation(publicState(state)).buds.map((unit) => unit.id)).toEqual(state.formation)
  })
})

describe('presetRequirements agrees with applyPreset', () => {
  const agree = (label: string, state: GameState, slot = 0) => {
    const current = advance(structuredClone(state), state.lastAt).state
    const missing = unmet(presetRequirements(publicState(current), slot))
    let message: string | null = null
    try { applyCommand(structuredClone(state), { type: 'applyPreset', slot, expected: presetApplySnapshot(state, slot) }, state.lastAt) } catch (failure) {
      if (!(failure instanceof RuleError)) throw failure
      message = failure.message
    }
    expect(message, label).toBe(missing?.message ?? null)
  }

  it('matches for success, empty, patrol, missing, committed, duplicate, gear and storage states', () => {
    const state = base()
    const full = base()
    fillInventory(full)
    const worker = state.buds[4].id
    const states: [string, GameState][] = [
      ['empty', state],
      ['ok', withPreset(state, { budIds: [worker], weapon: 'gear-b', armor: 'gear-c' })],
      ['patrol', ok(withPreset(state, { budIds: [] }), { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })],
      ['missing', withPreset(state, { budIds: ['ghost'] })],
      ['committed', ok(withPreset(state, { budIds: [worker] }), { type: 'startActivity', workerId: worker, order: { kind: 'gather', nodeId: 'earth-scrap' } })],
      ['duplicate', withPreset(state, { budIds: [worker, worker] })],
      ['gear missing', withPreset(state, { budIds: [], weapon: 'gone' })],
      ['storage', withPreset(full, { budIds: [], weapon: null })],
      ['swap in full storage', withPreset(full, { budIds: [], weapon: 'gear-b' })],
    ]
    for (const [label, entry] of states) agree(label, entry)
    agree('other slot', withPreset(state, { budIds: [] }, 2), 2)
    agree('other slot empty', withPreset(state, { budIds: [] }, 2), 1)
  })

  it('reports labels the panel can show', () => {
    const missing = unmet(presetRequirements(publicState(withPreset(base(), { budIds: ['ghost'] })), 0))
    expect(missing).toMatchObject({ kind: 'preset', label: '1 saved Bud no longer owned' })
  })
})

describe('protocol schema and battle key moments', () => {
  it('describes the four preset commands', () => {
    for (const command of [{ type: 'savePreset', slot: 0, name: 'A' }, { type: 'renamePreset', slot: 2, name: 'B' }, { type: 'applyPreset', slot: 1 }, { type: 'clearPreset', slot: 0 }]) {
      expect(commandSchema.safeParse(command).success, command.type).toBe(true)
    }
    expect(commandSchema.safeParse({ type: 'applyPreset', slot: 3 }).success).toBe(false)
    expect(commandSchema.safeParse({ type: 'savePreset', slot: 0, name: '' }).success).toBe(false)
    expect(commandSchema.safeParse({ type: 'savePreset', slot: 0, name: 'x'.repeat(25) }).success).toBe(false)
  })

  it('lists each ability and defeat as Source -> Target: Effect amount (HP n) from recorded events', () => {
    const left = buildFormation(publicState(base()))
    const right = buildFormation(publicState(progressedFixture('Rival', 0)))
    const result = resolveBattle(left, right, 'presets-key-moments')
    const moments = keyMoments(result)
    const expected = result.events.filter((event) => event.type === 'ability' || event.type === 'defeat')
    expect(moments).toHaveLength(expected.length)
    expect(moments.length).toBeGreaterThan(0)
    for (const moment of moments) expect(moment.text).toMatch(/^.+ → .+: [A-Za-z ]+( \d+)? \(HP \d+\)$/)
    const defeat = result.events.findIndex((event) => event.type === 'defeat')
    if (defeat >= 0) expect(moments.find((moment) => moment.index === defeat)?.text).toMatch(/: Defeat \(HP 0\)$/)
    expect(keyMoments({ ...result, initial: undefined })).toEqual([])
  })
})
