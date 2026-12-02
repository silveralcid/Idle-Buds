import { describe, expect, it, vi } from 'vitest'
import { ALTERNATE_CATALOG } from '../fixtures/alternate-catalog.ts'
import { currentCatalog, validateContent } from '../../tools/lab/content.ts'
import {
  advance, applyCommand, assertGameCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, levelForXp, publicState, RuleError, SAVE_VERSION,
} from '../../src/game/index.ts'
import { migrateState } from '../../src/game/migrate.ts'
import type { ActivityOrder, GameCommand, GameState } from '../../src/game/types.ts'

// Every rule imports its content from src/data/catalog.ts, so replacing that module swaps the whole game's content.
vi.mock('../../src/data/catalog.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/data/catalog.ts')>()
  const { ALTERNATE_CATALOG: alt } = await import('../fixtures/alternate-catalog.ts')
  return {
    ...actual, ...alt,
    CATALOG: {
      ...actual.CATALOG,
      abilities: actual.ABILITIES, challenges: alt.CHALLENGES, clanGoals: [],
      items: alt.ITEM_DEFINITIONS, nodes: alt.NODES, recipes: alt.RECIPES, gear: alt.GEAR_DEFINITIONS, species: alt.SPECIES, zones: alt.ZONES,
      upgrades: alt.UPGRADES, captureItems: alt.CAPTURE_ITEMS, food: alt.FOOD_DURATION, gatherBonus: alt.GATHER_BONUS_DROP,
      patrolWin: alt.PATROL_WIN_DROP, discoveries: alt.DISCOVERIES, starting: alt.STARTING,
    },
  }
})

const reject = (command: unknown) => expect(() => assertGameCommand(command)).toThrow(RuleError)
const gather = (nodeId: string, count: number): ActivityOrder => ({ kind: 'gather', nodeId, count })
const craft = (recipeId: string, count?: number): ActivityOrder => ({ kind: 'craft', recipeId, ...count === undefined ? {} : { count } })

function levelGateError(state: GameState, now: number): unknown {
  try {
    applyCommand(state, { type: 'startActivity', order: craft('reed-vest') }, now)
  } catch (error) {
    return error
  }
  return undefined
}

/** Gather, craft past a level gate, craft gear and a consumable. Returns each checkpoint. */
function journey() {
  let state = createPlayer('Tester', 0, 'alt-seed')
  state = applyCommand(state, { type: 'startActivity', order: gather('marsh-reed', 8) }, 0).state
  state = applyCommand(state, { type: 'queueActivity', order: gather('marsh-salt', 4) }, 0).state
  state = applyCommand(state, { type: 'queueActivity', order: gather('marsh-pearl', 3) }, 0).state
  const gathered = advance(state, 60_000).state
  const gated = levelGateError(gathered, 60_000)
  let next = applyCommand(gathered, { type: 'startActivity', order: craft('snare', 2) }, 60_000).state
  const snares = advance(next, 70_000).state
  next = applyCommand(snares, { type: 'startActivity', order: craft('reed-vest') }, 70_000).state
  const vest = advance(next, 80_000).state
  next = applyCommand(vest, { type: 'startActivity', order: craft('brood-tonic') }, 80_000).state
  return { gathered, gated, snares, vest, final: advance(next, 90_000).state }
}

describe('alternate catalog on the shared idler rules', () => {
  it('is the catalog every rule reads', () => {
    expect(Object.keys(currentCatalog.items)).toEqual(Object.keys(ALTERNATE_CATALOG.ITEM_DEFINITIONS))
    const player = createPlayer('Tester', 0, 'alt-seed')
    expect(player.captureFilters).toEqual([{ condition: 'any', itemId: 'snare' }])
    expect(player.zoneId).toBe('earth')
    expect(Object.keys(player.stats.zoneWins)).toEqual(['earth', 'glassreach', 'hollowtide'])
  })

  it('validates alternate ids and rejects Idle Buds-only ids', () => {
    for (const command of [
      { type: 'startActivity', order: gather('marsh-reed', 1) },
      { type: 'queueActivity', order: craft('snare', 1) },
      { type: 'setCaptureFilters', filters: [{ condition: 'any', itemId: 'snare' }] },
      { type: 'travel', zoneId: 'glassreach' },
    ] satisfies GameCommand[]) expect(() => assertGameCommand(command)).not.toThrow()
    reject({ type: 'startActivity', order: gather('earth-scrap', 1) })
    reject({ type: 'startActivity', order: craft('capture-kit', 1) })
    reject({ type: 'setCaptureFilters', filters: [{ condition: 'any', itemId: 'capture-kit' }] })
    reject({ type: 'eat', itemId: 'trail-stew' })
    reject({ type: 'attemptChallenge', challengeId: 'bramble-warden' })
  })

  it('runs gather, level-gated craft, gear and consumable production through the scheduler', () => {
    const { gathered, gated, snares, vest, final } = journey()
    expect(gathered.inventory).toMatchObject({ reed: 8, salt: 4 })
    expect(gathered.inventory.pearl).toBeGreaterThanOrEqual(3)
    expect(gated).toBeInstanceOf(RuleError)
    expect((gated as RuleError).message).toBe('Requires Crafting level 2.')
    expect(snares.inventory).toMatchObject({ snare: 2, reed: 4, salt: 2 })
    expect(levelForXp(snares.xp.Crafting)).toBe(2)
    expect(vest.equipment).toHaveLength(1)
    expect(vest.equipment[0]).toMatchObject({ definitionId: 'reed-vest', slot: 'armor' })
    expect(vest.equipment[0].bonus).toBeGreaterThanOrEqual(1)
    expect(vest.equipment[0].bonus).toBeLessThanOrEqual(3)
    expect(final.inventory['brood-tonic']).toBe(1)
    expect(final.stats).toMatchObject({ crafted: 4, gathered: 15 })
  })

  it('keeps the inventory consistent', () => {
    const { gathered, snares, vest, final } = journey()
    for (const state of [gathered, snares, vest, final]) {
      for (const [id, count] of Object.entries(state.inventory)) {
        expect(currentCatalog.items[id], `orphaned item ${id}`).toBeDefined()
        expect(Number.isSafeInteger(count) && count > 0).toBe(true)
      }
      for (const piece of state.equipment) expect(currentCatalog.gear[piece.definitionId]).toBeDefined()
      expect(inventorySlotsUsed(state)).toBeLessThanOrEqual(inventoryCapacity(state))
      expect(state.pendingRewards).toEqual({})
    }
    expect(inventoryCapacity(final)).toBe(24)
  })

  it('gives the same result offline in one step as in partitioned steps', () => {
    const start = applyCommand(createPlayer('Tester', 0, 'alt-offline'), { type: 'startActivity', order: { kind: 'gather', nodeId: 'marsh-reed' } }, 0).state
    const whole = advance(start, 3_600_000).state
    let parts = start
    for (let at = 7_777; at < 3_600_000; at += 7_777) parts = advance(parts, at).state
    expect(advance(parts, 3_600_000).state).toEqual(whole)
    expect(whole.inventory.reed).toBeGreaterThan(100)
  })

  it('round-trips through the public view, JSON and the save-version migration', () => {
    const { final } = journey()
    expect(final.version).toBe(SAVE_VERSION)
    expect(JSON.parse(JSON.stringify(final))).toEqual(final)
    expect(migrateState(final)).toEqual(final)
    const view = publicState(final)
    expect(view).not.toHaveProperty('seed')
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    expect(advance(JSON.parse(JSON.stringify(final)) as GameState, 95_000).state.lastAt).toBe(95_000)
  })

  it('passes the content validators, and the validators still fail a broken alternate catalog', () => {
    const report = validateContent()
    expect(report.errors).toEqual([])
    expect(report.reachableItems).toEqual(['brood-tonic', 'pearl', 'reed', 'salt', 'snare'])
    const broken = structuredClone(currentCatalog)
    broken.recipes.snare.inputs = { missing: 1 }
    broken.starting = { ...broken.starting, captureItemId: 'capture-kit' }
    expect(validateContent(broken).errors.map((error) => error.code)).toEqual(expect.arrayContaining(['unknown_item', 'invalid_starting_capture']))
  })

  it('still qualifies the Idle Buds catalog', async () => {
    const actual = await vi.importActual<typeof import('../../src/data/catalog.ts')>('../../src/data/catalog.ts')
    const report = validateContent(actual.CATALOG)
    expect(report.errors).toEqual([])
    expect(report.reachableItems).toContain('tide-kit')
    expect(actual.CATALOG.starting).toEqual({ zoneId: 'earth', captureItemId: 'capture-kit' })
  })
})
