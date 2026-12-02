import { describe, expect, it } from 'vitest'
import { applyCommand, createPlayer, MAX_EGGS } from '../../src/game/index.ts'
import type { Bud, GameState } from '../../src/game/types.ts'
import { breedingPartners, TONIC_REQUIRED } from '../../src/ui/breeding-partners-model.ts'

function bud(id: string, speciesId: string, sex: Bud['sex'], iv: number, trait: Bud['trait'] = 'Keen'): Bud {
  return { id, speciesId, sex, ivs: { attack: iv, health: iv, gather: iv, craft: iv }, trait, xp: 0, bond: 0, protected: false }
}

function fixture(): GameState {
  const state = createPlayer('Partners', 0, 'partner-planner')
  state.buds = [
    bud('primary', 'pebbleback', 'Female', 2, 'Stalwart'),
    bud('mate', 'spriglet', 'Male', 8, 'Diligent'),
    bud('female', 'coilbit', 'Female', 4),
    bud('prism', 'shardram', 'Male', 6),
    bud('busy', 'tinwhisker', 'Male', 7),
    bud('orb', 'beaconorb', 'Asexual', 3),
    bud('root', 'roothalo', 'Asexual', 5),
  ]
  state.stats.catches = 7
  state.formation = ['busy']
  return state
}

describe('owned breeding partner shortlist', () => {
  it('separates compatibility from current availability and never mutates the player', () => {
    const state = fixture()
    const before = structuredClone(state)
    const result = breedingPartners(state, 'primary')
    expect(result).toMatchObject({ compatible: 2, available: 1, total: 6 })
    expect(result.partners.map(partner => partner.bud.id)).toEqual(['mate', 'busy'])
    expect(result.partners[0]).toMatchObject({ compatible: true, available: true, reason: null, comparison: { pair: { offspringSpeciesId: 'pebbleback' } } })
    expect(result.partners[1]).toMatchObject({ compatible: true, available: false, reason: 'Remove both Buds from work and formation first.', comparison: { b: { status: 'formation' } } })
    expect(breedingPartners(state, 'primary', false, 'available').partners.map(partner => partner.bud.id)).toEqual(['mate'])
    expect(state).toEqual(before)
  })

  it('includes exact sex and breeding-group reasons when inspecting all owned partners', () => {
    const result = breedingPartners(fixture(), 'primary', false, 'all')
    expect(result.partners.find(partner => partner.bud.id === 'female')).toMatchObject({ compatible: false, available: false, reason: 'This breeding group requires a male and female.' })
    expect(result.partners.find(partner => partner.bud.id === 'prism')).toMatchObject({ compatible: false, available: false, reason: 'These species are in different breeding groups.' })
    expect(result.partners.some(partner => partner.bud.id === 'primary')).toBe(false)
  })

  it('uses existing asexual exceptions and the explicitly selected primary species', () => {
    const state = fixture()
    expect(breedingPartners(state, 'orb').partners.map(partner => partner.bud.id)).toEqual(['root'])
    expect(breedingPartners(state, 'orb').partners[0].comparison.pair).toMatchObject({ canBreed: true, offspringSpeciesId: 'beaconorb' })
    expect(breedingPartners(state, 'root').partners[0].comparison.pair).toMatchObject({ canBreed: true, offspringSpeciesId: 'roothalo' })
    expect(breedingPartners(state, 'mate').partners.find(partner => partner.bud.id === 'primary')?.comparison.pair.offspringSpeciesId).toBe('spriglet')
  })

  it('reuses both parents actual IVs, traits and unchanged baseline/enhanced inheritance odds', () => {
    const comparison = breedingPartners(fixture(), 'primary').partners[0].comparison
    expect(comparison.a.trait).toBe('Stalwart')
    expect(comparison.b.trait).toBe('Diligent')
    expect(comparison.inheritance).toHaveLength(5)
    for (const line of comparison.inheritance.slice(0, 4)) {
      expect(line).toMatchObject({ a: 2, b: 8, parent: 0.4, enhancedParent: 0.45, max: 10 })
      expect(line.random).toBeCloseTo(0.2)
      expect(line.enhancedRandom).toBeCloseTo(0.1)
    }
    expect(comparison.inheritance[4]).toMatchObject({ a: 'Stalwart', b: 'Diligent', parent: 0.4, enhancedParent: 0.4 })
  })

  it('requested enhancement requires one currently owned tonic without consuming or guaranteeing it', () => {
    const state = fixture()
    const missing = breedingPartners(state, 'primary', true)
    expect(missing.available).toBe(0)
    expect(missing.partners.find(partner => partner.bud.id === 'mate')).toMatchObject({ compatible: true, available: false, reason: TONIC_REQUIRED })
    state.inventory['brood-tonic'] = 1
    expect(breedingPartners(state, 'primary', true).available).toBe(1)
    expect(state.inventory['brood-tonic']).toBe(1)
    delete state.inventory['brood-tonic']
    expect(breedingPartners(state, 'primary', true, 'available').partners).toEqual([])
    expect(breedingPartners(state, 'primary', false).available).toBe(1)
  })

  it('protecting an otherwise free partner does not make it unavailable', () => {
    const state = fixture()
    state.buds[1].protected = true
    expect(breedingPartners(state, 'primary').partners[0]).toMatchObject({ available: true, comparison: { b: { status: 'protected' } } })
  })

  it('keeps paused and queued work committed, then refreshes when the work is stopped', () => {
    let state = fixture()
    state = applyCommand(state, { type: 'startActivity', workerId: 'mate', order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } }, 0).state
    state = applyCommand(state, { type: 'queueActivity', workerId: 'mate', order: { kind: 'gather', nodeId: 'earth-fiber', count: 3 } }, 0).state
    state = applyCommand(state, { type: 'pauseActivity', workerId: 'mate' }, 0).state
    expect(state.activities.mate).toMatchObject({ status: 'paused', remainingCount: 2, queue: [{ kind: 'gather', nodeId: 'earth-fiber', count: 3 }] })
    expect(breedingPartners(state, 'primary').partners.find(partner => partner.bud.id === 'mate')).toMatchObject({ available: false, comparison: { b: { status: 'working', order: { kind: 'gather', nodeId: 'earth-fiber' } } } })
    state = applyCommand(state, { type: 'stopActivity', workerId: 'mate' }, 0).state
    expect(breedingPartners(state, 'primary').available).toBe(1)
    state.formation = ['primary']
    expect(breedingPartners(state, 'primary').available).toBe(0)
  })

  it('explains occupied breeding and full egg storage without reclassifying compatible genetics', () => {
    const state = fixture()
    state.eggs = Array.from({ length: MAX_EGGS }, (_, index) => ({ id: `egg-${index}`, speciesId: 'pebbleback', source: 'wild' as const, readyAt: 1_000 }))
    expect(breedingPartners(state, 'primary').partners[0]).toMatchObject({ compatible: true, available: false, reason: 'Your egg storage is full.' })
    state.eggs = []
    state.breeding = { primaryId: 'orb', secondaryId: 'root', speciesId: 'beaconorb', readyAt: 1_000, enhanced: false }
    expect(breedingPartners(state, 'primary').partners[0]).toMatchObject({ compatible: true, available: false, reason: 'Breeding is already in progress.' })
    state.breeding = { primaryId: 'primary', secondaryId: 'mate', speciesId: 'pebbleback', readyAt: 1_000, enhanced: false }
    expect(breedingPartners(state, 'primary').partners[0].comparison.a.status).toBe('breeding')
  })

  it('ignores stale and foreign primary IDs, never lists self, and drops sold partners', () => {
    const state = fixture()
    for (const id of ['', 'missing', 'foreign-account-bud']) expect(breedingPartners(state, id)).toMatchObject({ primary: null, total: 0, partners: [] })
    state.buds = state.buds.filter(bud => bud.id !== 'mate')
    expect(breedingPartners(state, 'primary', false, 'all').partners.some(partner => partner.bud.id === 'mate')).toBe(false)
    state.buds = state.buds.filter(bud => bud.id !== 'primary')
    expect(breedingPartners(state, 'primary').partners).toEqual([])
  })
})
