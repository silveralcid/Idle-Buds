import { describe, expect, it } from 'vitest'
import { SPECIES } from '../../src/data/catalog.ts'
import { activityDuration, advance, applyCommand, budCombatStats, breedingPreview, createPlayer, publicState, SAVE_VERSION } from '../../src/game/index.ts'
import { addBud, addEgg, ENHANCED_PARENT_IV_WEIGHT, hatchEgg, INCUBATION_MS, IV_KEYS, PARENT_IV_WEIGHT, PARENT_TRAIT_WEIGHT, rollGenetics } from '../../src/game/breeding.ts'
import { recordSpecies } from '../../src/game/collection.ts'
import { compareBuds, defaultCompareSkill } from '../../src/game/compare.ts'
import { completeEncounter } from '../../src/game/encounters.ts'
import { migrateState } from '../../src/game/migrate.ts'
import { workRequirements } from '../../src/game/requirements.ts'
import type { Bud, EggGenetics, GameCommand, GameState } from '../../src/game/types.ts'

const apply = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const genes = (value: number, trait: EggGenetics['trait'] = 'Keen', sex: EggGenetics['sex'] = 'Female'): EggGenetics =>
  ({ ivs: { attack: value, health: value, gather: value, craft: value }, sex, trait })
const total = (state: GameState) => Object.values(state.speciesLog).reduce((sum, record) => sum + record.caught + record.hatched + record.received, 0)

describe('species record', () => {
  it('starts empty and creates a record once, incrementing only the named count', () => {
    const state = createPlayer('Tester', 0, 'log')
    expect(state.speciesLog).toEqual({})
    recordSpecies(state, 'pebbleback', 'caught', 5)
    recordSpecies(state, 'pebbleback', 'caught', 9)
    expect(state.speciesLog).toEqual({ pebbleback: { caught: 2, hatched: 0, received: 0, firstAt: 5 } })
  })

  it('a wild capture adds exactly one caught', () => {
    for (let index = 0; index < 400; index += 1) {
      const state = createPlayer('Tester', 0, `capture-${index}`)
      state.inventory = { 'capture-kit': 5 }
      completeEncounter(state, 'earth', 1_000)
      if (state.stats.catches === 0) continue
      const species = state.buds[0].speciesId
      expect(state.speciesLog).toEqual({ [species]: { caught: 1, hatched: 0, received: 0, firstAt: 1_000 } })
      return
    }
    throw new Error('No seeded encounter captured a Bud.')
  })

  it('hatching adds exactly one hatched, for wild and bred eggs alike', () => {
    const state = createPlayer('Tester', 0, 'hatch')
    addEgg(state, 'pebbleback', genes(3), 0, 'wild')
    addEgg(state, 'spriglet', genes(4), 0, 'bred')
    const [wild, bred] = state.eggs
    hatchEgg(state, wild.id, INCUBATION_MS)
    expect(state.speciesLog).toEqual({ pebbleback: { caught: 0, hatched: 1, received: 0, firstAt: INCUBATION_MS } })
    hatchEgg(state, bred.id, INCUBATION_MS + 1)
    expect(state.speciesLog.spriglet).toEqual({ caught: 0, hatched: 1, received: 0, firstAt: INCUBATION_MS + 1 })
    expect(total(state)).toBe(2)
  })

  it('release keeps the record while the owned count drops', () => {
    let state = createPlayer('Tester', 0, 'release')
    addEgg(state, 'pebbleback', genes(3), 0, 'bred')
    hatchEgg(state, state.eggs[0].id, INCUBATION_MS)
    state.lastAt = INCUBATION_MS
    state = apply(state, { type: 'releaseBud', budId: state.buds[0].id, confirm: true })
    expect(state.buds).toHaveLength(0)
    expect(state.speciesLog.pebbleback.hatched).toBe(1)
  })

  it('the public view carries the log and still hides egg genetics', () => {
    const state = createPlayer('Tester', 0, 'public')
    addEgg(state, 'pebbleback', genes(3), 0, 'wild')
    recordSpecies(state, 'pebbleback', 'caught', 0)
    const view = publicState(state)
    expect(view.speciesLog).toEqual(state.speciesLog)
    expect(view).not.toHaveProperty('eggGenetics')
  })
})

describe('save migration 3 to 4', () => {
  const v3 = () => {
    const state = createPlayer('Tester', 0, 'v3')
    state.version = 3
    state.lastAt = 77
    addBud(state, 'pebbleback', genes(1))
    addBud(state, 'pebbleback', genes(2))
    addBud(state, 'spriglet', genes(3))
    addEgg(state, 'coilbit', genes(4), 0, 'wild')
    addEgg(state, 'spriglet', genes(6), 0, 'bred')
    return state
  }

  it('seeds owned species only (eggs are not catches), leaving everything else equal', () => {
    const old = v3()
    const migrated = migrateState(old)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.speciesLog).toEqual({
      pebbleback: { caught: 0, hatched: 0, received: 0, firstAt: 77, migrated: true },
      spriglet: { caught: 0, hatched: 0, received: 0, firstAt: 77, migrated: true },
    })
    expect({ ...migrated, speciesLog: {}, version: 0 }).toEqual({ ...old, speciesLog: {}, version: 0 })
  })

  it('is idempotent, and a v2 save without a log also gets one', () => {
    const once = migrateState(v3())
    expect(migrateState(once)).toEqual(once)
    expect(migrateState(JSON.parse(JSON.stringify(once)))).toEqual(once)
    const old = v3()
    old.version = 2
    Reflect.deleteProperty(old, 'speciesLog')
    expect(migrateState(old).speciesLog).toEqual(once.speciesLog)
    expect(advance(v3(), 100).state.speciesLog).toEqual(once.speciesLog)
  })
})

describe('inheritance constants', () => {
  it('drive rollGenetics: an IV roll below the weight takes the primary parent, the next band the secondary', () => {
    const primary: Bud = { id: 'a', speciesId: 'pebbleback', ...genes(2, 'Stalwart'), xp: 0, protected: false, bond: 0 }
    const secondary: Bud = { ...primary, id: 'b', ...genes(9, 'Diligent') }
    const rolls = (values: number[]) => () => values.shift() ?? 0.5
    const roll = (base: number, enhanced: boolean) => rollGenetics(SPECIES.pebbleback, rolls([...IV_KEYS.map(() => base), base]), { primary, secondary, enhanced })
    for (const [weight, enhanced] of [[PARENT_IV_WEIGHT, false], [ENHANCED_PARENT_IV_WEIGHT, true]] as const) {
      expect(roll(weight - 1e-9, enhanced).ivs.attack).toBe(2)
      expect(roll(weight + 1e-9, enhanced).ivs.attack).toBe(9)
      expect(roll(2 * weight - 1e-9, enhanced).ivs.attack).toBe(9)
    }
    expect(roll(PARENT_TRAIT_WEIGHT - 1e-9, false).trait).toBe('Stalwart')
    expect(roll(PARENT_TRAIT_WEIGHT + 1e-9, false).trait).toBe('Diligent')
  })
})

describe('compareBuds', () => {
  function setup() {
    let state = createPlayer('Tester', 0, 'compare')
    state.stats.catches = 1
    addBud(state, 'pebbleback', { ...genes(7, 'Keen', 'Female') })
    addBud(state, 'spriglet', { ...genes(3, 'Diligent', 'Male') })
    state.xp.Mining = 500
    state = apply(state, { type: 'protectBud', budId: state.buds[1].id, protected: true })
    return state
  }

  it('reports combat, work, breeding and status from the owning helpers', () => {
    const state = setup()
    const [a, b] = state.buds
    const result = compareBuds(state, a.id, b.id, 'Mining')!
    for (const [side, bud] of [[result.a, a], [result.b, b]] as const) {
      expect(side.attack).toBe(budCombatStats(bud).attack)
      expect(side.health).toBe(budCombatStats(bud).health)
      expect(side.technique).toBe(SPECIES[bud.speciesId].ability)
      expect(side.signature).toBe(SPECIES[bud.speciesId].signature)
      expect(side.work.aptitude).toBe(SPECIES[bud.speciesId].aptitudes.includes('Mining'))
    }
    expect(result.order).toEqual({ kind: 'gather', nodeId: 'earth-scrap' })
    expect(workRequirements(state, result.order as never).every((entry) => entry.met)).toBe(true)
    for (const side of [result.a, result.b]) if (side.work.aptitude) expect(side.work.cycleMs).toBe(activityDuration(state, side.bud.id, result.order!))
    const preview = breedingPreview(state, a.id, b.id)
    expect(result.pair).toEqual({ canBreed: preview.reason === null && preview.speciesId !== null, offspringSpeciesId: preview.speciesId, reason: preview.reason })
    expect([result.a.status, result.b.status]).toEqual(['free', 'protected'])
    expect(result.inheritance.find((line) => line.key === 'gather')).toMatchObject({ a: 7, b: 3, parent: PARENT_IV_WEIGHT, enhancedParent: ENHANCED_PARENT_IV_WEIGHT })
    expect(result.inheritance.find((line) => line.key === 'trait')).toMatchObject({ a: 'Keen', b: 'Diligent', parent: PARENT_TRAIT_WEIGHT })
  })

  it('defaults to the first shared aptitude, else Mining', () => {
    const state = setup()
    const pair = (x: string, y: string) => defaultCompareSkill({ ...state.buds[0], speciesId: x }, { ...state.buds[0], speciesId: y })
    expect(pair('pebbleback', 'breakwater')).toBe('Mining')
    const shared = PRODUCTION_FIRST_SHARED({ ...state.buds[0], speciesId: 'spriglet' }, { ...state.buds[0], speciesId: 'kelpkeeper' })
    expect(pair('spriglet', 'kelpkeeper')).toBe(shared)
    const species = Object.keys(SPECIES)
    const disjoint = species.flatMap((x) => species.filter((y) => !SPECIES[x].aptitudes.some((skill) => SPECIES[y].aptitudes.includes(skill))).map((y) => [x, y]))[0]
    if (disjoint) expect(pair(disjoint[0], disjoint[1])).toBe('Mining')
  })

  it('shows formation and work status, a locked-skill reason, and learned technique', () => {
    let state = setup()
    state = apply(state, { type: 'setFormation', budIds: [state.buds[0].id] })
    const [a, b] = state.buds
    expect(defaultCompareSkill(a, b)).toBe(PRODUCTION_FIRST_SHARED(a, b))
    state.buds[0].technique = 'Guard'
    expect(compareBuds(state, a.id, b.id)!.a.learned).toBe('Guard')
    const result = compareBuds(state, a.id, b.id, 'Synthesis')!
    expect(result.a.status).toBe('formation')
    expect(result.pair.reason).toBe(breedingPreview(state, a.id, b.id).reason)
    expect(compareBuds(state, a.id, a.id)).toBeNull()
  })
})

function PRODUCTION_FIRST_SHARED(a: Bud, b: Bud) {
  const order = ['Mining', 'Woodcutting', 'Fishing', 'Farming', 'Cooking', 'Crafting', 'Synthesis'] as const
  return order.find((skill) => SPECIES[a.speciesId].aptitudes.includes(skill) && SPECIES[b.speciesId].aptitudes.includes(skill)) ?? 'Mining'
}
