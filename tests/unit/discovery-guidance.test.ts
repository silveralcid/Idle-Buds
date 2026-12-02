/// <reference lib="dom" />
import { describe, expect, it } from 'vitest'
import { CHALLENGES, CHALLENGE_COOLDOWN_MS, SPECIES, ZONES } from '../../src/data/catalog.ts'
import { addBud } from '../../src/game/breeding.ts'
import { hasDiscoveredSpecies, ownsSpecies, recordSpecies } from '../../src/game/collection.ts'
import { filterMatches } from '../../src/game/encounters.ts'
import { advance, applyCommand, createPlayer, publicState } from '../../src/game/index.ts'
import { MAX_BUDS } from '../../src/game/limits.ts'
import { migrateState } from '../../src/game/migrate.ts'
import type { GameState } from '../../src/game/types.ts'
import { assertGameCommand } from '../../src/game/validate.ts'
import { nextGoals } from '../../src/ui/goals-model.ts'
import { discoveredSpecies } from '../../src/ui/statistics-model.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'

const goals = (state: GameState) => nextGoals(publicState(state), 8)
const challenge = (state: GameState) => goals(state).find((goal) => goal.id.startsWith('challenge:'))
const collection = (state: GameState) => goals(state).find((goal) => goal.id.startsWith('collection:'))
const genes = { ivs: { attack: 3, health: 3, gather: 3, craft: 3 }, trait: 'Keen', sex: 'Female' } as const

describe('current ownership and permanent discovery', () => {
  it('keeps the saved new predicate distinct from never discovered after the last specimen is released', () => {
    let state = createPlayer('Discovery', 0, 'discovery')
    addBud(state, 'pebbleback', genes)
    recordSpecies(state, 'pebbleback', 'caught', 0)
    const unowned = { condition: 'new', itemId: 'capture-kit' } as const
    const undiscovered = { condition: 'undiscovered', itemId: 'capture-kit' } as const
    expect(filterMatches(state, unowned, SPECIES.pebbleback)).toBe(false)
    expect(filterMatches(state, undiscovered, SPECIES.pebbleback)).toBe(false)
    state = applyCommand(state, { type: 'releaseBud', budId: state.buds[0].id, confirm: true }, 0).state
    expect(ownsSpecies(state, 'pebbleback')).toBe(false)
    expect(hasDiscoveredSpecies(state, 'pebbleback')).toBe(true)
    expect(filterMatches(state, unowned, SPECIES.pebbleback)).toBe(true)
    expect(filterMatches(state, undiscovered, SPECIES.pebbleback)).toBe(false)
    expect(filterMatches(state, undiscovered, SPECIES.coilbit)).toBe(true)
    expect(discoveredSpecies(state)).toEqual(['pebbleback'])
    expect(state.speciesLog.pebbleback).toEqual({ caught: 1, hatched: 0, received: 0, firstAt: 0 })
  })

  it('preserves legacy filters on migration and records only knowable prior ownership', () => {
    const old = createPlayer('Legacy', 77, 'legacy')
    old.version = 3
    addBud(old, 'pebbleback', genes)
    old.captureFilters = [{ condition: 'new', itemId: 'prism-kit' }]
    Reflect.deleteProperty(old, 'speciesLog')
    const state = migrateState(old)
    expect(state.captureFilters).toEqual(old.captureFilters)
    expect(state.speciesLog).toEqual({ pebbleback: { caught: 0, hatched: 0, received: 0, firstAt: 77, migrated: true } })
    expect(hasDiscoveredSpecies(state, 'pebbleback')).toBe(true)
    expect(hasDiscoveredSpecies(state, 'spriglet')).toBe(false)
    expect(migrateState(JSON.parse(JSON.stringify(state)))).toEqual(state)
  })

  it('accepts the new predicate in both command contracts without permitting a value or an unknown device', () => {
    const valid = { type: 'setCaptureFilters', filters: [{ condition: 'undiscovered', itemId: 'capture-kit' }] }
    expect(() => assertGameCommand(valid)).not.toThrow()
    expect(commandSchema.safeParse(valid).success).toBe(true)
    for (const filter of [
      { condition: 'undiscovered', itemId: 'capture-kit', value: 'pebbleback' },
      { condition: 'undiscovered', itemId: 'missing-kit' },
      { condition: 'never', itemId: 'capture-kit' },
    ]) {
      const input = { type: 'setCaptureFilters', filters: [filter] }
      expect(() => assertGameCommand(input)).toThrow('Invalid game command.')
      expect(commandSchema.safeParse(input).success).toBe(false)
    }
  })
})

describe('challenge guidance', () => {
  it('names a fresh account prerequisite, updates with a formation, and removes first clears even at time zero', () => {
    let state = createPlayer('Challenges', 0, 'challenges')
    const locked = challenge(state)!
    expect(locked).toMatchObject({ id: 'challenge:bramble-warden', ready: false })
    expect(locked.requirements).toContainEqual({ label: 'Add a Bud to your formation', met: false, link: { href: '#formation', label: 'Manage formation' } })
    expect(locked.detail).toContain('Pierce')
    addBud(state, 'pebbleback', genes)
    state = applyCommand(state, { type: 'setFormation', budIds: [state.buds[0].id] }, 0).state
    expect(challenge(state)).toMatchObject({ id: 'challenge:bramble-warden', ready: true })
    state.challenges = { 'bramble-warden': { attempts: 1, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: true, waves: [] } } }
    const next = challenge(state)!
    expect(next).toMatchObject({ id: 'challenge:prism-swarm', ready: false })
    expect(next.requirements).toContainEqual(expect.objectContaining({ label: 'Production Lv 10 or 40 Earth wins', met: false }))
    expect(next.requirements).toContainEqual({ label: 'Production Lv 10 (now 1)', met: false, link: { href: '#mining', label: 'Go to Mining' } })
  })

  it('prefers an available uncleared challenge over a cooldown and explains patrol commitment', () => {
    let state = progressedFixture('Challenges', 0)
    state.challenges = { 'bramble-warden': { attempts: 1, clears: 0, lastAt: 0, last: { won: false, waves: [] } } }
    expect(challenge(state)).toMatchObject({ id: 'challenge:prism-swarm', ready: true })
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } }, 0).state
    expect(challenge(state)?.ready).toBe(false)
    expect(challenge(state)?.requirements).toContainEqual({ label: 'Stop the patrol first', met: false, link: { href: '#combat', label: 'Go to Combat' } })
    state = applyCommand(state, { type: 'stopActivity' }, 0).state
    state = advance(state, CHALLENGE_COOLDOWN_MS).state
    expect(challenge(state)).toMatchObject({ id: 'challenge:bramble-warden', ready: true })
    state.challenges = Object.fromEntries(Object.keys(CHALLENGES).map((id) => [id, { attempts: 1, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: true, waves: [] } }]))
    expect(challenge(state)).toBeUndefined()
  })
})

describe('actionable collection guidance', () => {
  it('suggests an open-zone missing species, changes after discovery, and omits locked-only candidates', () => {
    const state = createPlayer('Collection', 0, 'collection')
    state.inventory = { 'capture-kit': 1 }
    expect(collection(state)).toMatchObject({ id: 'collection:pebbleback', ready: true, action: { href: '#combat', label: 'View Earth patrol' } })
    recordSpecies(state, 'pebbleback', 'caught', 0)
    expect(collection(state)?.id).not.toBe('collection:pebbleback')
    for (const id of Object.keys(ZONES.earth.encounters)) recordSpecies(state, id, 'caught', 0)
    expect(collection(state)).toBeUndefined()
    expect(goals(state).some((goal) => goal.id === 'zone:glassreach')).toBe(true)
    state.unlockedZones.push('glassreach')
    const next = collection(state)!
    expect(next.id).toBe('collection:shardram')
    expect(next.ready).toBe(true)
  })

  it('blocks patrol guidance while Tender output awaits storage and becomes ready after space is recovered', () => {
    const state = createPlayer('Waiting output', 0, 'waiting-output')
    state.inventory = { 'capture-kit': 1 }
    state.storageReservations = Object.fromEntries(Array.from({ length: 23 }, (_, index) => [`gear-${index}`, { kind: 'gear' as const }]))
    state.pendingRewards.tender = { items: { scrap: 1 }, gear: [] }
    expect(collection(state)?.ready).toBe(false)
    expect(collection(state)?.requirements).toContainEqual({ label: 'Tender has no output waiting for space', met: false, link: { href: '#inventory', label: 'Make room in inventory' } })
    const blocked = applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } }, 0).state
    expect(blocked.activities.tender).toMatchObject({ status: 'blocked', nextAt: null, stopReason: 'Inventory full. Completed output is waiting.' })
    delete state.storageReservations['gear-0']
    const recovered = advance(state, 0).state
    expect(recovered.pendingRewards.tender).toBeUndefined()
    expect(recovered.inventory.scrap).toBe(1)
    expect(collection(recovered)?.ready).toBe(true)
    expect(applyCommand(recovered, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } }, 0).state.activities.tender.status).toBe('running')
  })

  it('checks the first matching rule, selected device stock, and escrow-reserved collection space', () => {
    const state = createPlayer('Capture preparation', 0, 'preparation')
    state.inventory = { 'capture-kit': 1 }
    state.captureFilters = [{ condition: 'any', itemId: 'skip' }, { condition: 'undiscovered', itemId: 'capture-kit' }]
    expect(collection(state)?.requirements).toContainEqual({ label: 'Set a capture rule that catches this species', met: false, link: { href: '#combat', label: 'Go to Combat' } })
    state.captureFilters = [{ condition: 'undiscovered', itemId: 'prism-kit' }]
    expect(collection(state)).toMatchObject({ ready: false })
    expect(collection(state)?.requirements).toContainEqual({ label: 'Prism Capture Kit in inventory', met: false, link: { href: '#inventory/prism-kit', label: 'Find Prism Capture Kit' } })
    state.inventory['prism-kit'] = 1
    expect(collection(state)?.ready).toBe(true)
    state.storageReservations = Object.fromEntries(Array.from({ length: MAX_BUDS }, (_, index) => [`reserved-${index}`, { kind: 'bud' as const }]))
    expect(collection(state)?.requirements).toContainEqual({ label: 'A free collection space', met: false, link: { href: '#buds', label: 'Manage collection' } })
    expect(collection(state)?.ready).toBe(false)
  })
})
