import { describe, expect, it } from 'vitest'
import { SPECIES, TRAITS } from '../../src/data/catalog.ts'
import { advance, applyCommand, breedingPreview, BREEDING_MS, createPlayer, isBudCommitted, MAX_BUDS, MAX_EGGS, publicState } from '../../src/game/index.ts'
import { addBud, addEgg, rollGenetics } from '../../src/game/breeding.ts'
import { migrateState } from '../../src/game/migrate.ts'
import { sourceFor } from '../../src/game/random.ts'
import type { Bud, EggGenetics, GameCommand, GameState } from '../../src/game/types.ts'

const IVS = ['attack', 'health', 'gather', 'craft'] as const
const EGGS = 4_000
const apply = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

function pair(seed: string, primaryIvs: EggGenetics['ivs'], secondaryIvs: EggGenetics['ivs']) {
  const state = createPlayer('Tester', 0, seed)
  addBud(state, 'pebbleback', { ivs: primaryIvs, sex: 'Female', trait: 'Stalwart' })
  addBud(state, 'spriglet', { ivs: secondaryIvs, sex: 'Male', trait: 'Diligent' })
  state.stats.catches = 2
  return state
}
const mixedPair = (seed = 'mixed') => pair(seed, { attack: 0, health: 10, gather: 2, craft: 8 }, { attack: 10, health: 0, gather: 8, craft: 2 })

function sample(primary: Bud, secondary: Bud, enhanced: boolean, domain: string) {
  return Array.from({ length: EGGS }, (_, index) => rollGenetics(SPECIES.pebbleback, sourceFor('breeding-validation', domain, index), { primary, secondary, enhanced }))
}

// Per IV: roll < w -> primary; w <= roll < 2w -> secondary; otherwise uniform 0..10 (1/11 each, so it can coincide with a parent).
const expectedParent = (weight: number) => weight + (1 - 2 * weight) / 11

describe('inheritance frequencies', () => {
  const state = mixedPair()
  const [primary, secondary] = state.buds
  for (const [arm, weight] of [['baseline', 0.4], ['enhanced', 0.45]] as const) {
    it(`${arm}: each parent IV is inherited at ${weight} plus the 1/11 coincidental match (${EGGS} eggs, 4 IVs)`, () => {
      const eggs = sample(primary, secondary, arm === 'enhanced', arm)
      let primaryMatches = 0
      let secondaryMatches = 0
      let neither = 0
      for (const egg of eggs) {
        for (const iv of IVS) {
          expect(Number.isInteger(egg.ivs[iv]) && egg.ivs[iv] >= 0 && egg.ivs[iv] <= 10).toBe(true)
          // The parents differ on every IV, so a match identifies the branch (a coincidence is counted with its parent).
          if (egg.ivs[iv] === primary.ivs[iv]) primaryMatches += 1
          else if (egg.ivs[iv] === secondary.ivs[iv]) secondaryMatches += 1
          else neither += 1
        }
      }
      const trials = EGGS * IVS.length
      // 16,000 trials: sigma is about 0.004 on a 0.42-0.46 rate, so 0.02 is about five sigma.
      expect(Math.abs(primaryMatches / trials - expectedParent(weight))).toBeLessThan(0.02)
      expect(Math.abs(secondaryMatches / trials - expectedParent(weight))).toBeLessThan(0.02)
      expect(Math.abs(neither / trials - (1 - 2 * expectedParent(weight)))).toBeLessThan(0.02)
    })
  }

  it('the tonic raises the chance of a parent value by about 0.082 per IV (0.836 to 0.918)', () => {
    const rate = (enhanced: boolean) => sample(primary, secondary, enhanced, 'delta')
      .reduce((total, egg) => total + IVS.filter((iv) => egg.ivs[iv] === primary.ivs[iv] || egg.ivs[iv] === secondary.ivs[iv]).length, 0) / (EGGS * IVS.length)
    expect(expectedParent(0.45) * 2 - expectedParent(0.4) * 2).toBeCloseTo(0.0818, 3)
    expect(Math.abs(rate(false) - 2 * expectedParent(0.4))).toBeLessThan(0.02)
    expect(Math.abs(rate(true) - 2 * expectedParent(0.45))).toBeLessThan(0.02)
  })

  it('distinguishes primary from secondary: swapping the parents swaps the matched branch', () => {
    const swapped = sample(secondary, primary, false, 'baseline')
    const matches = swapped.reduce((total, egg) => total + IVS.filter((iv) => egg.ivs[iv] === secondary.ivs[iv]).length, 0) / (EGGS * IVS.length)
    expect(Math.abs(matches - expectedParent(0.4))).toBeLessThan(0.02)
  })

  it('does not raise IVs when both parents are weak: inheritance is not stronger offspring', () => {
    const weak = pair('weak', { attack: 0, health: 0, gather: 0, craft: 0 }, { attack: 0, health: 0, gather: 0, craft: 0 })
    const mean = (enhanced: boolean) => sample(weak.buds[0], weak.buds[1], enhanced, `weak-${enhanced}`)
      .reduce((total, egg) => total + IVS.reduce((sum, iv) => sum + egg.ivs[iv], 0), 0) / (EGGS * IVS.length)
    // Mean IV = (1 - 2w) * 5: 1.0 baseline, 0.5 enhanced. The tonic never lifts a weak line.
    expect(Math.abs(mean(false) - 1)).toBeLessThan(0.1)
    expect(Math.abs(mean(true) - 0.5)).toBeLessThan(0.1)
    expect(mean(true)).toBeLessThan(mean(false))
  })

  it('traits follow 0.4 primary, 0.4 secondary, 0.2 random; sex is an even split and asexual species stay asexual', () => {
    const eggs = sample(primary, secondary, true, 'trait')
    const share = (trait: string) => eggs.filter((egg) => egg.trait === trait).length / EGGS
    // The tonic does not change the trait rule. Random picks coincide at 1/4.
    expect(Math.abs(share('Stalwart') - (0.4 + 0.2 / TRAITS.length))).toBeLessThan(0.04)
    expect(Math.abs(share('Diligent') - (0.4 + 0.2 / TRAITS.length))).toBeLessThan(0.04)
    expect(Math.abs(share('Keen') - 0.2 / TRAITS.length)).toBeLessThan(0.04)
    expect(eggs.every((egg) => TRAITS.includes(egg.trait))).toBe(true)
    expect(Math.abs(eggs.filter((egg) => egg.sex === 'Female').length / EGGS - 0.5)).toBeLessThan(0.04)
    expect(eggs.every((egg) => egg.sex === 'Female' || egg.sex === 'Male')).toBe(true)
    const orb = rollGenetics(SPECIES.beaconorb, sourceFor('breeding-validation', 'orb', 0), { primary, secondary, enhanced: false })
    expect(orb.sex).toBe('Asexual')
  })
})

describe('egg identity and hidden genetics', () => {
  function bred(seed = 'egg') {
    let state = mixedPair(seed)
    state = apply(state, { type: 'breed', primaryId: state.buds[0].id, secondaryId: state.buds[1].id })
    return advance(state, BREEDING_MS).state
  }

  it('keeps the egg and its genetics through a JSON round trip, retries and later hatch, and hatches exactly the stored genetics', () => {
    const state = bred()
    const [egg] = state.eggs
    const stored = structuredClone(state.eggGenetics[egg.id])
    const reloaded = JSON.parse(JSON.stringify(state)) as GameState
    expect(reloaded.eggs).toEqual(state.eggs)
    expect(reloaded.eggGenetics[egg.id]).toEqual(stored)
    // Advancing again or repeating the completion time neither rerolls nor replaces the egg.
    const later = advance(advance(reloaded, egg.readyAt - 1).state, egg.readyAt - 1).state
    expect(later.eggs).toEqual(state.eggs)
    expect(later.eggGenetics).toEqual(state.eggGenetics)
    const hatched = apply(later, { type: 'hatch', eggId: egg.id }, egg.readyAt)
    expect(hatched.buds.at(-1)).toMatchObject({ speciesId: egg.speciesId, ...stored })
    expect(hatched.eggGenetics).toEqual({})
    expect(hatched.stats.hatched).toBe(1)
    // A retried hatch is refused and cannot produce a second Bud.
    expect(() => apply(hatched, { type: 'hatch', eggId: egg.id }, egg.readyAt)).toThrow('unavailable')
    expect(hatched.buds).toHaveLength(3)
  })

  it('refuses to hatch into a full collection without changing the egg or its genetics, then hatches the same genetics', () => {
    const state = bred('full')
    const [egg] = state.eggs
    const stored = structuredClone(state.eggGenetics[egg.id])
    while (state.buds.length < MAX_BUDS) addBud(state, 'pebbleback', { ivs: { attack: 1, health: 1, gather: 1, craft: 1 }, sex: 'Female', trait: 'Keen' })
    const before = structuredClone(state)
    expect(() => apply(state, { type: 'hatch', eggId: egg.id }, egg.readyAt)).toThrow('collection is full')
    expect(state).toEqual(before)
    const retried = apply(state, { type: 'releaseBud', budId: state.buds.at(-1)!.id, confirm: true }, egg.readyAt)
    const hatched = apply(retried, { type: 'hatch', eggId: egg.id }, egg.readyAt)
    expect(hatched.buds.at(-1)).toMatchObject({ speciesId: egg.speciesId, ...stored })
  })

  it('never exposes unhatched genetics in the public view', () => {
    const state = bred('public')
    const stored = state.eggGenetics[state.eggs[0].id]
    const view = publicState(state)
    expect(Object.hasOwn(view, 'eggGenetics')).toBe(false)
    expect(Object.hasOwn(view, 'seed')).toBe(false)
    expect(Object.keys(view.eggs[0]).sort()).toEqual(['id', 'readyAt', 'source', 'speciesId'])
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(stored))
    // A wild egg is held the same way.
    const wild = createPlayer('Tester', 0, 'wild')
    addEgg(wild, 'pebbleback', rollGenetics(SPECIES.pebbleback, sourceFor('wild', 'x', 0)), 0, 'wild')
    expect(JSON.stringify(publicState(wild))).not.toContain('eggGenetics')
  })
})

describe('parent reservation', () => {
  it('blocks work, formation, another breeding and release while breeding, then releases the parents at completion', () => {
    let state = mixedPair('reserve')
    const [primary, secondary] = state.buds
    state = apply(state, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id })
    expect(isBudCommitted(state, primary.id) && isBudCommitted(state, secondary.id)).toBe(true)
    expect(() => apply(state, { type: 'startActivity', workerId: primary.id, order: { kind: 'gather', nodeId: 'earth-scrap' } })).toThrow('breeding')
    expect(() => apply(state, { type: 'startActivity', workerId: secondary.id, order: { kind: 'gather', nodeId: 'earth-greens' } })).toThrow('breeding')
    expect(() => apply(state, { type: 'setFormation', budIds: [primary.id] })).toThrow('committed')
    expect(() => apply(state, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id })).toThrow()
    expect(breedingPreview(state, primary.id, secondary.id).reason).not.toBeNull()
    expect(() => apply(state, { type: 'releaseBud', budId: secondary.id, confirm: true })).toThrow()
    const done = advance(state, BREEDING_MS).state
    expect(done.breeding).toBeNull()
    expect(isBudCommitted(done, primary.id) || isBudCommitted(done, secondary.id)).toBe(false)
    expect(apply(done, { type: 'setFormation', budIds: [primary.id, secondary.id] }).formation).toEqual([primary.id, secondary.id])
  })

  it('refuses parents that already work or fight, and a breeding while egg storage is full', () => {
    const state = mixedPair('busy')
    const [primary, secondary] = state.buds
    const working = apply(state, { type: 'startActivity', workerId: primary.id, order: { kind: 'gather', nodeId: 'earth-scrap' } })
    expect(() => apply(working, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id })).toThrow('Remove both Buds')
    const fighting = apply(state, { type: 'setFormation', budIds: [secondary.id] })
    expect(() => apply(fighting, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id })).toThrow('Remove both Buds')
    for (let index = 0; index < MAX_EGGS; index += 1) addEgg(state, 'pebbleback', rollGenetics(SPECIES.pebbleback, sourceFor('full-eggs', 'x', index)), 0, 'wild')
    expect(() => apply(state, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id })).toThrow('egg storage is full')
  })
})

describe('the optional Brood Tonic', () => {
  it('breeds normally without a tonic, and enhanced breeding consumes exactly one and refuses without one', () => {
    let state = mixedPair('tonic')
    const [primary, secondary] = state.buds
    const plain = apply(state, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id })
    expect(plain.breeding?.enhanced).toBe(false)
    expect(() => apply(state, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id, enhanced: true })).toThrow('Brood Tonic')
    expect(state.breeding).toBeNull()
    state.inventory['brood-tonic'] = 2
    state = apply(state, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id, enhanced: true })
    expect(state.breeding?.enhanced).toBe(true)
    expect(state.inventory['brood-tonic']).toBe(1)
    const egg = advance(state, BREEDING_MS).state
    expect(egg.inventory['brood-tonic']).toBe(1)
    expect(egg.eggs).toHaveLength(1)
  })
})

describe('saves carry parents, eggs and traits through migration', () => {
  it('keeps an in-progress breeding, an egg with hidden genetics, and Bud traits and IVs across v2 to v3', () => {
    let state = mixedPair('migrate')
    state = apply(state, { type: 'breed', primaryId: state.buds[0].id, secondaryId: state.buds[1].id })
    addEgg(state, 'pebbleback', { ivs: { attack: 3, health: 4, gather: 5, craft: 6 }, sex: 'Male', trait: 'Precise' }, 0, 'wild')
    state.version = 2
    const migrated = migrateState(JSON.parse(JSON.stringify(state)))
    expect(migrated.version).toBe(4)
    expect(migrated.breeding).toEqual(state.breeding)
    expect(migrated.eggs).toEqual(state.eggs)
    expect(migrated.eggGenetics).toEqual(state.eggGenetics)
    const identity = (bud: Bud) => ({ id: bud.id, ivs: bud.ivs, sex: bud.sex, trait: bud.trait })
    expect(migrated.buds.map(identity)).toEqual(state.buds.map(identity))
  })
})
