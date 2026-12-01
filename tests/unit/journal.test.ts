import { describe, expect, it } from 'vitest'
import { GEAR_DEFINITIONS } from '../../src/data/catalog.ts'
import { advance, applyCommand, createPlayer, publicState } from '../../src/game/index.ts'
import { addBud, addEgg, INCUBATION_MS, rollGenetics } from '../../src/game/breeding.ts'
import { SPECIES } from '../../src/data/catalog.ts'
import { MAX_JOURNAL } from '../../src/game/limits.ts'
import { note } from '../../src/game/journal.ts'
import { earnBudXp, earnXp } from '../../src/game/progression.ts'
import { eventRandom } from '../../src/game/random.ts'
import { recordSpecies } from '../../src/game/collection.ts'
import { migrateState } from '../../src/game/migrate.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { preparedFixture } from '../../tools/fixtures.ts'
import type { GameState } from '../../src/game/types.ts'

const kinds = (state: { journal?: { kind: string }[] }) => (state.journal ?? []).map((entry) => entry.kind)

describe('journal sources', () => {
  it('starts absent and does not change the save version', () => {
    const state = createPlayer('Tester', 0, 'j')
    expect(state.journal).toBeUndefined()
    expect(migrateState(state).journal).toBeUndefined()
  })

  it('records a Tender skill level-up once, at the simulated time', () => {
    const state = createPlayer('Tester', 0, 'j')
    earnXp(state, 'Mining', 1, 5)
    expect(state.journal).toBeUndefined()
    earnXp(state, 'Mining', xpForLevel(2, 'tender'), 7)
    expect(state.journal).toEqual([{ n: 1, at: 7, kind: 'skill', skill: 'Mining', level: 2 }])
  })

  it('records a Bud level-up', () => {
    const state = createPlayer('Tester', 0, 'j')
    addBud(state, 'pebbleback', rollGenetics(SPECIES.pebbleback, eventRandom(state, 'x')))
    earnBudXp(state, state.buds[0], xpForLevel(2, 'bud'), 9)
    expect(state.journal).toEqual([{ n: 1, at: 9, kind: 'bud-level', budId: state.buds[0].id, speciesId: 'pebbleback', level: 2 }])
  })

  it('records a zone unlock, the first record of a species and a hatch', () => {
    let state = createPlayer('Tester', 0, 'j')
    state.xp.Mining = xpForLevel(10, 'tender')
    state = applyCommand(state, { type: 'unlockZone', zoneId: 'glassreach' }, 1_000).state
    expect(state.journal).toMatchObject([{ kind: 'zone', zoneId: 'glassreach', at: 0 }])

    recordSpecies(state, 'pebbleback', 'caught', 2_000)
    recordSpecies(state, 'pebbleback', 'caught', 3_000)
    expect(state.journal!.filter((entry) => entry.kind === 'species')).toEqual([{ n: 2, at: 2_000, kind: 'species', speciesId: 'pebbleback' }])

    addEgg(state, 'spriglet', rollGenetics(SPECIES.spriglet, eventRandom(state, 'e')), 0, 'wild')
    state = applyCommand({ ...state, lastAt: INCUBATION_MS }, { type: 'hatch', eggId: state.eggs[0].id }, INCUBATION_MS).state
    expect(kinds(state).slice(-2)).toEqual(['species', 'hatch'])
    expect(state.journal!.at(-1)).toMatchObject({ kind: 'hatch', speciesId: 'spriglet', at: INCUBATION_MS })
  })

  it('records a challenge first clear only once', () => {
    let state = preparedFixture('j-challenge', 0, ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram'], 40)
    state.journal = undefined
    state = applyCommand(state, { type: 'attemptChallenge', challengeId: 'bramble-warden' }, 0).state
    expect(state.journal!.filter((entry) => entry.kind === 'challenge')).toHaveLength(1)
    state = applyCommand(state, { type: 'attemptChallenge', challengeId: 'bramble-warden' }, 31 * 60_000).state
    expect(state.journal!.filter((entry) => entry.kind === 'challenge')).toHaveLength(1)
  })

  it('records gear crafted at its maximum bonus and only then', () => {
    const maxed = new Set<number>()
    for (let seed = 0; seed < 60; seed += 1) {
      let state = createPlayer('Tester', 0, `gear-${seed}`)
      state.xp.Crafting = xpForLevel(30, 'tender')
      state.inventory = { scrap: 50, fiber: 50 }
      state = applyCommand(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'scrap-blade' } }, 0).state
      state = advance(state, 3_600_000).state
      const gear = state.equipment[0]
      if (!gear) continue
      const entry = state.journal?.find((item) => item.kind === 'gear-max')
      expect(Boolean(entry)).toBe(gear.bonus === GEAR_DEFINITIONS[gear.definitionId].maxBonus)
      maxed.add(gear.bonus)
    }
    expect(maxed.size).toBeGreaterThan(0)
  })
})

describe('journal gear spam guard', () => {
  it('journals one maximum roll per definition while a maximum piece is owned', () => {
    let state = createPlayer('Tester', 0, 'gear-spam')
    state.xp.Crafting = xpForLevel(60, 'tender')
    state.inventory = { scrap: 400, fiber: 100 }
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 20 } }, 0).state
    state = advance(state, 3_600_000).state
    const max = GEAR_DEFINITIONS['scrap-blade'].maxBonus
    expect(state.equipment.filter((gear) => gear.bonus === max).length).toBeGreaterThan(1)
    expect(state.journal!.filter((entry) => entry.kind === 'gear-max')).toHaveLength(1)
  })
})

describe('journal cap and parity', () => {
  it('keeps the newest entries with ever-increasing numbers', () => {
    const state = createPlayer('Tester', 0, 'j')
    for (let index = 0; index < MAX_JOURNAL + 7; index += 1) note(state, { at: index, kind: 'zone', zoneId: 'earth' })
    expect(state.journal).toHaveLength(MAX_JOURNAL)
    expect(state.journal![0].n).toBe(8)
    expect(state.journal!.at(-1)!.n).toBe(MAX_JOURNAL + 7)
  })

  it('is identical advancing in one step or in many over the same span, and carries no hidden data', () => {
    let start: GameState = createPlayer('Tester', 0, 'parity')
    start.xp.Mining = xpForLevel(8, 'tender')
    start = applyCommand(start, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 0).state
    const end = 6 * 3_600_000
    const once = advance(start, end).state
    let stepped = start
    for (let at = 61_000; at < end; at += 61_000) stepped = advance(stepped, at).state
    stepped = advance(stepped, end).state
    expect(once.journal?.length).toBeGreaterThan(0)
    expect(stepped.journal).toEqual(once.journal)
    expect(JSON.stringify(publicState(once).journal)).not.toContain('parity')
    expect(publicState(once).journal).toEqual(once.journal)
  })
})
