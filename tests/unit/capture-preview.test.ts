import { describe, expect, it } from 'vitest'
import { addBud } from '../../src/game/breeding.ts'
import { recordSpecies } from '../../src/game/collection.ts'
import { applyCommand, createPlayer, xpForLevel } from '../../src/game/index.ts'
import type { CaptureFilter, GameState } from '../../src/game/types.ts'
import { capturePreview } from '../../src/ui/capture-preview-model.ts'

const genes = { ivs: { attack: 3, health: 4, gather: 5, craft: 6 }, trait: 'Keen', sex: 'Female' } as const
const anyKit: CaptureFilter = { condition: 'any', itemId: 'capture-kit' }
const empty = { ruleIndex: null, rule: null, stock: null, chance: null, slotsUsed: 0, capacity: 100 }

function fixture(): GameState {
  const state = createPlayer('Capture inspection', 1_000, 'capture-inspection-seed')
  state.inventory = { 'capture-kit': 3, 'prism-kit': 2, 'tide-kit': 1 }
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  return state
}

describe('capture rule preview selection', () => {
  it.each([
    { condition: 'any', itemId: 'capture-kit' },
    { condition: 'new', itemId: 'capture-kit' },
    { condition: 'undiscovered', itemId: 'capture-kit' },
    { condition: 'species', value: 'pebbleback', itemId: 'capture-kit' },
    { condition: 'rarity', value: 'Common', itemId: 'capture-kit' },
    { condition: 'affinity', value: 'Core', itemId: 'capture-kit' },
  ] satisfies CaptureFilter[])('finds the $condition predicate after a nonmatching rule and evaluates the supplied draft', rule => {
    const state = fixture()
    const result = capturePreview(state, [{ condition: 'species', value: 'coilbit', itemId: 'skip' }, rule], 'pebbleback')
    expect(result).toEqual({ status: 'ready', ruleIndex: 1, rule, stock: 3, chance: 88, slotsUsed: 0, capacity: 100 })
    expect(result.rule).not.toBe(rule)
    expect(state.captureFilters).toEqual([{ condition: 'any', itemId: 'skip' }])
  })

  it.each([
    { condition: 'species', value: 'coilbit', itemId: 'capture-kit' },
    { condition: 'rarity', value: 'Rare', itemId: 'capture-kit' },
    { condition: 'affinity', value: 'Surge', itemId: 'capture-kit' },
  ] satisfies CaptureFilter[])('does not match the wrong $condition value', rule => {
    expect(capturePreview(fixture(), [rule], 'pebbleback')).toEqual({ ...empty, status: 'no-match' })
  })

  it('keeps a first matching skip ahead of stocked later rules, even with full collection space', () => {
    const state = fixture()
    state.storageReservations = Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`escrow-${index}`, { kind: 'bud' as const }]))
    const skip: CaptureFilter = { condition: 'any', itemId: 'skip' }
    expect(capturePreview(state, [skip, anyKit], 'pebbleback')).toEqual({
      status: 'skip', ruleIndex: 0, rule: skip, stock: null, chance: null, slotsUsed: 100, capacity: 100,
    })
  })

  it('does not fall back from an unavailable first device or count pending and escrow items as physical stock', () => {
    const state = fixture()
    delete state.inventory['prism-kit']
    state.pendingRewards = { tender: { items: { 'prism-kit': 7 }, gear: [] } }
    state.storageReservations = { 'listed-prisms': { kind: 'item', itemId: 'prism-kit' } }
    const first: CaptureFilter = { condition: 'species', value: 'pebbleback', itemId: 'prism-kit' }
    expect(capturePreview(state, [first, anyKit], 'pebbleback')).toEqual({
      status: 'out-of-stock', ruleIndex: 0, rule: first, stock: 0, chance: 98, slotsUsed: 0, capacity: 100,
    })
    state.inventory['prism-kit'] = 1
    expect(capturePreview(state, [first, anyKit], 'pebbleback')).toMatchObject({ status: 'ready', stock: 1, chance: 98, ruleIndex: 0 })
  })

  it('reports an empty policy without inventing an implicit catch-all rule', () => {
    const state = fixture()
    expect(capturePreview(state, [], 'pebbleback')).toEqual({ ...empty, status: 'no-match' })
    state.storageReservations = Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`escrow-${index}`, { kind: 'bud' as const }]))
    expect(capturePreview(state, [], 'pebbleback')).toEqual({ ...empty, slotsUsed: 100, status: 'no-match' })
  })

  it.each(['retired-species', '__proto__', 'constructor'])('rejects unknown species %s without matching a catch-all', speciesId => {
    expect(capturePreview(fixture(), [anyKit], speciesId)).toEqual({ ...empty, status: 'unknown-species' })
  })

  it('distinguishes current ownership, recorded discovery after release, and never-discovered species', () => {
    let state = fixture()
    addBud(state, 'pebbleback', genes)
    recordSpecies(state, 'pebbleback', 'caught', state.lastAt)
    const filters: CaptureFilter[] = [
      { condition: 'undiscovered', itemId: 'capture-kit' },
      { condition: 'new', itemId: 'prism-kit' },
      { condition: 'any', itemId: 'skip' },
    ]
    expect(capturePreview(state, filters, 'pebbleback')).toEqual({
      status: 'skip', ruleIndex: 2, rule: filters[2], stock: null, chance: null, slotsUsed: 1, capacity: 100,
    })
    state = applyCommand(state, { type: 'releaseBud', budId: state.buds[0].id, confirm: true }, state.lastAt).state
    expect(capturePreview(state, filters, 'pebbleback')).toEqual({
      status: 'ready', ruleIndex: 1, rule: filters[1], stock: 2, chance: 98, slotsUsed: 0, capacity: 100,
    })
    expect(capturePreview(state, filters, 'whispermoth')).toEqual({
      status: 'ready', ruleIndex: 0, rule: filters[0], stock: 3, chance: 82, slotsUsed: 0, capacity: 100,
    })
  })

  it('uses owned specimens and zero-count historical records as discovery evidence', () => {
    const state = fixture()
    const filters: CaptureFilter[] = [{ condition: 'undiscovered', itemId: 'capture-kit' }]
    addBud(state, 'pebbleback', genes)
    expect(state.speciesLog).toEqual({})
    expect(capturePreview(state, filters, 'pebbleback')).toMatchObject({ status: 'no-match', ruleIndex: null })
    state.speciesLog.coilbit = { caught: 0, hatched: 0, received: 0, firstAt: 0, migrated: true }
    expect(capturePreview(state, filters, 'coilbit')).toMatchObject({ status: 'no-match', ruleIndex: null })
    expect(capturePreview(state, [{ condition: 'new', itemId: 'capture-kit' }], 'coilbit')).toMatchObject({ status: 'ready', chance: 86 })
  })
})

describe('capture capacity and current conditional chance', () => {
  it('counts owned Buds plus Bud escrow, excludes item and gear reservations, and reports full before missing stock', () => {
    const state = fixture()
    for (let index = 0; index < 99; index += 1) addBud(state, 'pebbleback', genes)
    state.storageReservations = { item: { kind: 'item', itemId: 'capture-kit' }, gear: { kind: 'gear' } }
    expect(capturePreview(state, [anyKit], 'roothalo')).toMatchObject({ status: 'ready', slotsUsed: 99, capacity: 100, stock: 3, chance: 40 })
    state.storageReservations.bud = { kind: 'bud' }
    delete state.inventory['capture-kit']
    expect(capturePreview(state, [anyKit], 'roothalo')).toEqual({
      status: 'full', ruleIndex: 0, rule: anyKit, stock: 0, chance: 40, slotsUsed: 100, capacity: 100,
    })
    delete state.storageReservations.bud
    expect(capturePreview(state, [anyKit], 'roothalo')).toMatchObject({ status: 'out-of-stock', slotsUsed: 99 })
    addBud(state, 'pebbleback', genes)
    state.inventory['capture-kit'] = 1
    expect(capturePreview(state, [anyKit], 'roothalo')).toMatchObject({ status: 'full', slotsUsed: 100, stock: 1 })
  })

  it.each([
    { speciesId: 'roothalo', itemId: 'capture-kit', melee: 1, vitality: 1, chance: 40 },
    { speciesId: 'roothalo', itemId: 'prism-kit', melee: 1, vitality: 1, chance: 62 },
    { speciesId: 'roothalo', itemId: 'tide-kit', melee: 1, vitality: 1, chance: 80 },
    { speciesId: 'roothalo', itemId: 'capture-kit', melee: 7, vitality: 7, chance: 52 },
    { speciesId: 'roothalo', itemId: 'prism-kit', melee: 7, vitality: 7, chance: 74 },
    { speciesId: 'roothalo', itemId: 'tide-kit', melee: 7, vitality: 7, chance: 92 },
    { speciesId: 'roothalo', itemId: 'capture-kit', melee: 99, vitality: 99, chance: 52 },
    { speciesId: 'pebbleback', itemId: 'capture-kit', melee: 7, vitality: 7, chance: 98 },
    { speciesId: 'pebbleback', itemId: 'tide-kit', melee: 1, vitality: 1, chance: 98 },
  ])('shows $chance% for $speciesId with $itemId at Melee $melee / Vitality $vitality', ({ speciesId, itemId, melee, vitality, chance }) => {
    const state = fixture()
    state.xp.Melee = xpForLevel(melee, 'tender')
    state.xp.Vitality = xpForLevel(vitality, 'tender')
    // Roothalo starts at 40%; devices add 0/22/40. Mastery adds at most 12, and final chance caps at 98%.
    expect(capturePreview(state, [{ condition: 'any', itemId }], speciesId).chance).toBe(chance)
  })

  it('uses the currently equipped weapon discipline rather than the highest skill or armor support', () => {
    const state = fixture()
    state.xp.Melee = xpForLevel(2, 'tender')
    state.xp.Ranged = xpForLevel(6, 'tender')
    state.xp.Resonance = xpForLevel(9, 'tender')
    state.xp.Vitality = xpForLevel(3, 'tender')
    state.equipment = [
      { id: 'blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3 },
      { id: 'slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 2 },
      { id: 'tuner', definitionId: 'portal-tuner', slot: 'weapon', bonus: 1 },
      { id: 'support', definitionId: 'prism-vest', slot: 'armor', bonus: 3 },
    ]
    state.loadout = { weapon: 'blade', armor: 'support' }
    expect(capturePreview(state, [anyKit], 'roothalo').chance).toBe(43)
    state.loadout.weapon = 'slinger'
    expect(capturePreview(state, [anyKit], 'roothalo').chance).toBe(47)
    state.loadout.weapon = 'tuner'
    expect(capturePreview(state, [anyKit], 'roothalo').chance).toBe(50)
    delete state.loadout.weapon
    expect(capturePreview(state, [anyKit], 'roothalo').chance).toBe(43)
  })

  it('uses current XP at a mastery threshold without awarding prospective victory XP', () => {
    const state = fixture()
    state.xp.Melee = 15 // Tender level 2 starts at 16 XP.
    expect(capturePreview(state, [anyKit], 'roothalo').chance).toBe(40)
    expect(state.xp.Melee).toBe(15)
    state.xp.Melee = 16
    expect(capturePreview(state, [anyKit], 'roothalo').chance).toBe(41)
  })
})

it('leaves complete state, RNG, saved policy and the supplied draft unchanged, with detached returned rules', () => {
  let state = fixture()
  addBud(state, 'pebbleback', genes)
  state = applyCommand(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 3 } }, state.lastAt).state
  state = applyCommand(state, { type: 'pauseActivity' }, state.lastAt + 1_000).state
  state.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] } }
  state.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 5 }] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 4 }] }] }]
  state.presets = [{ name: 'Keep preset', budIds: [state.buds[0].id], weapon: null, armor: null }]
  const filters: CaptureFilter[] = [{ condition: 'species', value: 'pebbleback', itemId: 'prism-kit' }, anyKit]
  const before = structuredClone(state), draftBefore = structuredClone(filters)
  const first = capturePreview(state, filters, 'pebbleback')
  capturePreview(state, filters, 'roothalo')
  capturePreview(state, filters, '__proto__')
  expect(state).toEqual(before)
  expect({ seed: state.seed, rngCounter: state.rngCounter, nextId: state.nextId }).toEqual({ seed: before.seed, rngCounter: before.rngCounter, nextId: before.nextId })
  expect(filters).toEqual(draftBefore)
  first.rule!.itemId = 'skip'
  expect(filters).toEqual(draftBefore)
  expect(state).toEqual(before)
})
