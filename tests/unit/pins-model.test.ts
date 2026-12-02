/// <reference lib="dom" />
import { describe, expect, it } from 'vitest'
import { createPlayer, applyCommand, publicState } from '../../src/game/index.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { parsePreferences } from '../../src/ui/preferences.ts'
import { nextGoals, trackedGoal } from '../../src/ui/goals-model.ts'
import { MAX_PINS, parsePins, pinnedTargets, togglePin } from '../../src/ui/pins-model.ts'

const fresh = () => createPlayer('Pins', 1_000, 'pins')
const first = 'objective:collection:first:v1'
const earth = 'objective:collection:zone:earth:v1'
const challenge = 'objective:challenge:first-clear:bramble-warden:v1'

describe('account UI pin preferences', () => {
  it('accepts older preferences and safely bounds malformed, duplicate and retired IDs', () => {
    expect(MAX_PINS).toBe(3)
    for (const raw of [null, '{}', '{broken', '{"pins":null}', '{"pins":{}}']) expect(parsePreferences(raw).pins).toEqual([])
    expect(parsePins([null, 17, {}, '', 'invalid', 'objective:<script>', first, first, earth, challenge, 'goal:zone:glassreach'])).toEqual([first, earth, challenge])
    const raw = JSON.stringify({ pins: ['objective:retired:v9', first, first] })
    expect(parsePreferences(raw).pins).toEqual(['objective:retired:v9', first])
  })

  it('toggles explicit targets without duplicates, replacing other pins or exceeding the limit', () => {
    const pins = [first, earth, challenge]
    expect(togglePin(pins, 'goal:zone:glassreach')).toEqual(pins)
    expect(togglePin(pins, earth)).toEqual([first, challenge])
    expect(togglePin(togglePin(pins, earth), earth)).toEqual([first, challenge, earth])
    expect(pins).toEqual([first, earth, challenge])
  })
})

describe('stable selected goals', () => {
  it('retains the selected upgrade rank when suggestions change and completes after the real command', () => {
    const state = fresh()
    state.xp.Mining = xpForLevel(2, 'tender')
    state.coins = 15
    state.inventory = { scrap: 4, fiber: 2 }
    const selected = trackedGoal(state, 'upgrade:tool:1')!
    expect(selected).toMatchObject({ complete: false, goal: { id: 'upgrade:tool:1', title: 'Gathering Tools 1/2', ready: true } })
    const after = applyCommand(state, { type: 'buyUpgrade', upgrade: 'tool' }, 1_000).state
    expect(nextGoals(after, 8).some(goal => goal.id === 'upgrade:tool:1')).toBe(false)
    expect(trackedGoal(after, 'upgrade:tool:1')).toMatchObject({ complete: true, goal: { id: 'upgrade:tool:1', title: 'Gathering Tools 1/2', requirements: [] } })
  })

  it('updates exact material shortfalls without changing the target or authoritative state', () => {
    const state = fresh()
    state.xp.Mining = xpForLevel(2, 'tender')
    state.coins = 15
    state.inventory = { scrap: 4, fiber: 1 }
    const before = structuredClone(state)
    expect(trackedGoal(state, 'upgrade:tool:1')?.goal.requirements).toContainEqual(expect.objectContaining({ label: 'Fiber 1/2', met: false }))
    expect(state).toEqual(before)
    state.inventory.fiber = 2
    expect(trackedGoal(state, 'upgrade:tool:1')?.goal.ready).toBe(true)
    state.upgrades.tool = 0
    expect(trackedGoal(state, 'upgrade:tool:2')?.goal.requirements[0]).toMatchObject({ met: false, label: 'First reach Gathering Tools 1' })
  })

  it('keeps level and zone targets independently of the next shortlist', () => {
    const state = fresh()
    expect(trackedGoal(state, 'unlock:Crafting:2')).toMatchObject({ complete: false, goal: { title: 'Crafting Lv 2' } })
    state.xp.Crafting = xpForLevel(3, 'tender')
    expect(trackedGoal(state, 'unlock:Crafting:2')).toMatchObject({ complete: true, goal: { id: 'unlock:Crafting:2' } })
    expect(trackedGoal(state, 'zone:glassreach')?.complete).toBe(false)
    state.unlockedZones.push('glassreach')
    expect(trackedGoal(state, 'zone:glassreach')).toMatchObject({ complete: true, goal: { title: 'Open Glassreach', requirements: [] } })
  })

  it('tracks blueprints from their durable discovery key rather than skill level', () => {
    const state = progressedFixture('BlueprintPins', 1_000)
    state.discoveries = []
    expect(trackedGoal(state, 'discover:tide-resonator')).toMatchObject({ complete: false, goal: { ready: false } })
    expect(trackedGoal(state, 'discover:tide-resonator')?.goal.requirements).toContainEqual(expect.objectContaining({ label: 'Win a Hollowtide patrol', met: false }))
    state.discoveries = ['tide-resonator']
    expect(trackedGoal(state, 'discover:tide-resonator')?.complete).toBe(true)
  })

  it('uses permanent species and first-clear facts, and never invents completion from unrelated totals', () => {
    const state = fresh()
    state.stats.catches = 99
    state.stats.wins = 99
    expect(trackedGoal(state, 'collection:coilbit')?.complete).toBe(false)
    expect(trackedGoal(state, 'challenge:bramble-warden')?.complete).toBe(false)
    state.speciesLog.coilbit = { caught: 1, hatched: 0, received: 0, firstAt: 0 }
    state.challenges = { 'bramble-warden': { attempts: 2, clears: 1, firstClearAt: 0, lastAt: 1_000, last: { won: false, waves: [] } } }
    expect(trackedGoal(state, 'collection:coilbit')).toMatchObject({ complete: true, goal: { requirements: [] } })
    expect(trackedGoal(state, 'challenge:bramble-warden')).toMatchObject({ complete: true, goal: { requirements: [] } })
  })

  it('keeps availability honest for selected collection targets outside current accessible pools', () => {
    const state = fresh()
    const unavailable = trackedGoal(state, 'collection:breakwater')!
    expect(unavailable.complete).toBe(false)
    expect(unavailable.goal.ready).toBe(false)
    expect(unavailable.goal.requirements[0]).toEqual({ label: 'Hollowtide patrol available', met: false })
    state.unlockedZones.push('glassreach', 'hollowtide')
    state.inventory['capture-kit'] = 1
    expect(trackedGoal(state, 'collection:breakwater')?.goal.requirements[0].met).toBe(true)
  })

  it('rejects unknown, prototype, malformed and transient goal IDs without a new history model', () => {
    const state = fresh()
    for (const id of ['technique', 'breeding', 'zone:__proto__', 'challenge:constructor', 'discover:toString', 'unlock:Mining:2:extra', 'unlock:Mining:02', 'unlock:Mining:99', 'upgrade:tool:0', 'upgrade:tool:3', 'upgrade:remote:1', 'zone:earth:v2', 'collection:not-a-species']) {
      expect(trackedGoal(state, id), id).toBeUndefined()
    }
  })
})

describe('pinned milestone progress', () => {
  it('refreshes progress and prerequisites from the save and preserves unavailable IDs safely', () => {
    const state = fresh()
    const pins = [earth, 'objective:challenge:first-clear:bramble-warden:v1', 'objective:retired:v9']
    expect(pinnedTargets(state, pins)).toMatchObject([
      { kind: 'objective', objective: { done: 0, total: 5, complete: false } },
      { kind: 'objective', objective: { complete: false, requirements: ['Add a Bud to your formation'] } },
      { id: 'objective:retired:v9', kind: 'unavailable' },
    ])
    state.speciesLog = Object.fromEntries(['pebbleback', 'coilbit', 'spriglet', 'whispermoth', 'tinwhisker'].map(id => [id, { caught: 1, hatched: 0, received: 0, firstAt: 0 }]))
    const before = JSON.stringify(state)
    expect(pinnedTargets(state, pins)[0]).toMatchObject({ kind: 'objective', objective: { done: 5, total: 5, complete: true } })
    expect(pinnedTargets(publicState(JSON.parse(before)), pins)).toEqual(pinnedTargets(state, pins))
    expect(JSON.stringify(state)).toBe(before)
  })
})
