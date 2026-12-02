import { describe, expect, it } from 'vitest'
import { CHALLENGES, SPECIES, ZONES } from '../../src/data/catalog.ts'
import { createPlayer } from '../../src/game/index.ts'
import { migrateState } from '../../src/game/migrate.ts'
import { objectiveMilestones } from '../../src/ui/objectives-model.ts'
import type { GameState, Species } from '../../src/game/types.ts'

const fresh = () => createPlayer('Milestones', 1_000, 'milestones')
const byId = (state: GameState, id: string) => objectiveMilestones(state).find(entry => entry.id === id)!
const discovery = { caught: 1, hatched: 0, received: 0, firstAt: 0 }
const clear = { attempts: 3, clears: 1, firstClearAt: 0, lastAt: 900, last: { won: false, waves: [] } }

describe('durable collection and challenge milestones', () => {
  it('gives a fresh player the bounded versioned objectives and exact missing targets', () => {
    const state = fresh()
    const milestones = objectiveMilestones(state).filter(entry => !entry.masteryGroup)
    expect(milestones.map(entry => entry.id)).toEqual([
      'collection:first:v1', 'collection:zone:earth:v1', 'collection:zone:glassreach:v1', 'collection:zone:hollowtide:v1',
      'challenge:first-clear:bramble-warden:v1', 'challenge:first-clear:prism-swarm:v1', 'challenge:first-clear:tide-leviathan:v1', 'challenge:all:v1',
    ])
    expect(milestones.every(entry => entry.done === 0 && !entry.complete)).toBe(true)
    expect(byId(state, 'collection:zone:earth:v1')).toMatchObject({ total: 5, requirements: [] })
    expect(byId(state, 'collection:zone:earth:v1').missing.map(entry => entry.id)).toEqual(['pebbleback', 'coilbit', 'spriglet', 'whispermoth', 'tinwhisker'])
    // These pin v1's authored conditions. Changing a roster requires an explicit objective-version decision.
    expect(byId(state, 'collection:zone:glassreach:v1').missing.map(entry => entry.id)).toEqual(['coilbit', 'shardram', 'sparkshrew', 'latticelark', 'mirrorgill', 'beaconorb'])
    expect(byId(state, 'collection:zone:hollowtide:v1').missing.map(entry => entry.id)).toEqual(['mirrorgill', 'breakwater', 'voltrail', 'kelpkeeper', 'chantfin', 'roothalo'])
    expect(byId(state, 'challenge:all:v1')).toMatchObject({ total: 3, done: 0, complete: false })
    for (const zoneId of ['earth', 'glassreach', 'hollowtide'] as const) {
      expect(ZONES[zoneId]).toBeDefined()
      for (const target of byId(state, `collection:zone:${zoneId}:v1`).missing) {
        expect(SPECIES[target.id]?.id, target.id).toBe(target.id)
        expect(SPECIES[target.id].name).toBe(target.label)
      }
    }
    for (const id of ['bramble-warden', 'prism-swarm', 'tide-leviathan']) expect(CHALLENGES[id]?.id, id).toBe(id)
  })

  it('keeps completed v1 conditions and objective IDs unchanged when the catalog expands', () => {
    const state = fresh()
    state.speciesLog = Object.fromEntries(['pebbleback', 'coilbit', 'spriglet', 'whispermoth', 'tinwhisker'].map(id => [id, { ...discovery }]))
    state.challenges = Object.fromEntries(['bramble-warden', 'prism-swarm', 'tide-leviathan'].map(id => [id, structuredClone(clear)]))
    const before = objectiveMilestones(state)
    const species = SPECIES as Record<string, Species>
    const encounters = ZONES.earth.encounters as Record<string, number>
    const challenges = CHALLENGES as Record<string, (typeof CHALLENGES)[string]>
    try {
      species['future-species'] = { ...structuredClone(SPECIES.breakwater), id: 'future-species', name: 'Future Species' }
      encounters['future-species'] = 1
      challenges['future-challenge'] = { ...structuredClone(CHALLENGES['bramble-warden']), id: 'future-challenge', name: 'Future Challenge' }
      expect(byId(state, 'collection:zone:earth:v1')).toMatchObject({ done: 5, total: 5, complete: true, missing: [] })
      expect(byId(state, 'challenge:all:v1')).toMatchObject({ done: 3, total: 3, complete: true, missing: [] })
      expect(objectiveMilestones(state)).toEqual(before)
    } finally {
      delete species['future-species']
      delete encounters['future-species']
      delete challenges['future-challenge']
    }
  })

  it('keeps lifetime discoveries after every owned specimen has left', () => {
    const state = fresh()
    state.speciesLog = Object.fromEntries(['pebbleback', 'coilbit', 'spriglet', 'whispermoth', 'tinwhisker'].map(id => [id, { ...discovery }]))
    state.buds = []
    expect(byId(state, 'collection:first:v1')).toMatchObject({ done: 1, complete: true, missing: [] })
    expect(byId(state, 'collection:zone:earth:v1')).toMatchObject({ done: 5, total: 5, complete: true, missing: [], requirements: [] })
    expect(byId(state, 'collection:zone:glassreach:v1').done).toBe(1) // Coilbit is shared by both encounter pools.
  })

  it('counts currently owned fallback and migrated discoveries once without inventing history', () => {
    const state = fresh()
    state.speciesLog = { pebbleback: { caught: 0, hatched: 0, received: 0, firstAt: 1_000, migrated: true } }
    state.buds = [
      { id: 'one', speciesId: 'pebbleback', sex: 'Female', ivs: { attack: 1, health: 1, gather: 1, craft: 1 }, trait: 'Keen', xp: 0, protected: false, bond: 0 },
      { id: 'two', speciesId: 'coilbit', sex: 'Male', ivs: { attack: 1, health: 1, gather: 1, craft: 1 }, trait: 'Keen', xp: 0, protected: false, bond: 0 },
    ]
    const before = structuredClone(state)
    expect(byId(state, 'collection:zone:earth:v1')).toMatchObject({ done: 2, total: 5, complete: false })
    expect(state).toEqual(before)
    expect(state.speciesLog.coilbit).toBeUndefined()
  })

  it('does not reconstruct missing historical species or clears from totals or a bounded journal', () => {
    const state = fresh()
    state.stats.catches = 100
    state.stats.wins = 100
    state.journal = [{ n: 1, at: 0, kind: 'species', speciesId: 'pebbleback' }, { n: 2, at: 0, kind: 'challenge', challengeId: 'bramble-warden' }]
    state.challenges = { 'bramble-warden': { attempts: 2, clears: 1, lastAt: 900, last: { won: true, waves: [] } } }
    expect(byId(state, 'collection:first:v1').complete).toBe(false)
    expect(byId(state, 'challenge:first-clear:bramble-warden:v1').complete).toBe(false)
    expect(byId(state, 'challenge:all:v1').done).toBe(0)
  })

  it('uses first-clear records including timestamp zero, and later defeats do not remove completion', () => {
    const state = fresh()
    state.challenges = { 'bramble-warden': structuredClone(clear), 'prism-swarm': structuredClone(clear), 'tide-leviathan': structuredClone(clear) }
    expect(byId(state, 'challenge:first-clear:bramble-warden:v1')).toMatchObject({ done: 1, complete: true, requirements: [] })
    expect(byId(state, 'challenge:all:v1')).toMatchObject({ done: 3, total: 3, complete: true, missing: [] })
    state.challenges['not-a-challenge'] = structuredClone(clear)
    expect(byId(state, 'challenge:all:v1').done).toBe(3)
  })

  it('shows current prerequisites and updates them without altering objective progress', () => {
    const state = fresh()
    expect(byId(state, 'collection:zone:glassreach:v1').requirements).toEqual(['Production Lv 10 or 40 Earth wins'])
    expect(byId(state, 'challenge:first-clear:bramble-warden:v1').requirements).toEqual(['Add a Bud to your formation'])
    state.unlockedZones.push('glassreach')
    state.buds = [{ id: 'owned-bud', speciesId: 'pebbleback', sex: 'Female', ivs: { attack: 1, health: 1, gather: 1, craft: 1 }, trait: 'Keen', xp: 0, protected: false, bond: 0 }]
    state.formation.push(state.buds[0].id)
    expect(byId(state, 'collection:zone:glassreach:v1').requirements).toEqual([])
    expect(byId(state, 'challenge:first-clear:bramble-warden:v1')).toMatchObject({ done: 0, requirements: [] })
  })

  it('preserves recoverable v3 discoveries through migration without fabricating removed specimens', () => {
    const legacy = fresh()
    legacy.version = 3
    Reflect.deleteProperty(legacy, 'speciesLog')
    legacy.stats.catches = 50
    legacy.buds = [{ id: 'legacy-bud', speciesId: 'pebbleback', sex: 'Female', ivs: { attack: 1, health: 1, gather: 1, craft: 1 }, trait: 'Keen', xp: 0, protected: false, bond: 0 }]
    const migrated = migrateState(legacy)
    expect(migrated.speciesLog.pebbleback).toMatchObject({ caught: 0, hatched: 0, received: 0, migrated: true })
    migrated.buds = []
    expect(byId(migrated, 'collection:zone:earth:v1')).toMatchObject({ done: 1, total: 5 })
    expect(byId(migrated, 'collection:zone:earth:v1').missing.map(entry => entry.id)).toEqual(['coilbit', 'spriglet', 'whispermoth', 'tinwhisker'])
  })

  it('is deterministic across repeated reads and JSON reload without adding claims, counters or journal entries', () => {
    const state = fresh()
    state.speciesLog = { coilbit: { ...discovery } }
    state.challenges = { 'bramble-warden': structuredClone(clear) }
    state.journal = [{ n: 1, at: 100, kind: 'species', speciesId: 'coilbit' }]
    const before = JSON.stringify(state)
    const first = objectiveMilestones(state)
    expect(objectiveMilestones(state)).toEqual(first)
    expect(objectiveMilestones(JSON.parse(before))).toEqual(first)
    expect(JSON.stringify(state)).toBe(before)
  })
})
