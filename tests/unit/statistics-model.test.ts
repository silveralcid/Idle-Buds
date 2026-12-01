import { describe, expect, it } from 'vitest'
import { CHALLENGES, DISCOVERIES, SKILLS, SPECIES, ZONES } from '../../src/data/catalog.ts'
import { createPlayer } from '../../src/game/index.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { preparedFixture } from '../../tools/fixtures.ts'
import { completionLog, discoveredSpecies, lifetimeTotals, MASTERY_CAP_LEVEL, skillContentCap, skillRows, totalLevel } from '../../src/ui/statistics-model.ts'

const byId = (log: ReturnType<typeof completionLog>, id: string) => log.categories.find((entry) => entry.id === id)!

describe('statistics model', () => {
  it('a fresh account is at 0 percent, with totals from the catalog', () => {
    const log = completionLog(createPlayer('Fresh', 0, 'stats'))
    expect(log.overall).toBe(4) // only the starting zone (1 of 3, 33 %) is done: floor(33 / 7)
    for (const id of ['species', 'skills', 'mastery', 'challenges', 'titles', 'discoveries']) expect(byId(log, id).percent).toBe(0)
    expect(byId(log, 'species').total).toBe(Object.keys(SPECIES).length)
    expect(byId(log, 'challenges').total).toBe(Object.keys(CHALLENGES).length)
    expect(byId(log, 'titles').total).toBe(Object.keys(CHALLENGES).length)
    expect(byId(log, 'discoveries').total).toBe(Object.keys(DISCOVERIES).length)
    expect(byId(log, 'zones').total).toBe(Object.keys(ZONES).length)
    expect(byId(log, 'zones').done).toBe(1)
    expect(totalLevel(createPlayer('Fresh', 0, 'stats'))).toBe(SKILLS.length)
  })

  it('skill caps come from content, not 99, and Vitality has none', () => {
    expect(skillContentCap('Vitality')).toBeNull()
    for (const row of skillRows(createPlayer('Fresh', 0, 'stats'))) {
      if (row.cap !== null) expect(row.cap).toBeLessThan(99)
      expect(row.percent === null || row.percent === 0).toBe(true)
    }
    expect(skillContentCap('Crafting')).toBe(25)
  })

  it('a prepared fixture shows expected values', () => {
    const state = preparedFixture('Prepared', 1_000, ['breakwater', 'mirrorgill', 'whispermoth'], 40)
    const log = completionLog(state)
    expect(discoveredSpecies(state).sort()).toEqual(['breakwater', 'coilbit', 'kelpkeeper', 'mirrorgill', 'pebbleback', 'shardram', 'spriglet', 'tinwhisker', 'whispermoth'].sort())
    expect(byId(log, 'species').done).toBe(9)
    expect(byId(log, 'zones').percent).toBe(100)
    expect(byId(log, 'discoveries').done).toBe(1)
    // Production skills are level 25 (past every cap but Crafting's 25, which is met); combat skills are 40.
    expect(skillRows(state).filter((row) => row.cap !== null).every((row) => row.percent === 100)).toBe(true)
    expect(byId(log, 'skills').percent).toBe(100)
    expect(byId(log, 'mastery')).toMatchObject({ done: 24, total: MASTERY_CAP_LEVEL - 1 })
    expect(lifetimeTotals(state).find((entry) => entry.label === 'Battles won')?.value).toBe(30)
    state.challenges = { 'bramble-warden': { attempts: 2, clears: 1, firstClearAt: 5, lastAt: 5, last: { won: true, waves: [] } }, 'prism-swarm': { attempts: 1, clears: 0, lastAt: 6, last: { won: false, waves: [] } } }
    const after = completionLog(state)
    expect(byId(after, 'challenges').done).toBe(1)
    expect(byId(after, 'titles').done).toBe(1)
  })

  it('counts each catalog entry exactly once', () => {
    const state = createPlayer('Dupes', 0, 'dupes')
    state.speciesLog = { pebbleback: { caught: 3, hatched: 1, received: 0, firstAt: 1 }, 'not-a-species': { caught: 1, hatched: 0, received: 0, firstAt: 1 } }
    state.buds = []
    expect(discoveredSpecies(state)).toEqual(['pebbleback'])
    state.unlockedZones = ['earth', 'earth', 'glassreach']
    const log = completionLog(state)
    for (const entry of log.categories) {
      const ids = entry.entries.map((item) => item.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(entry.done).toBeLessThanOrEqual(entry.total)
    }
    expect(byId(log, 'species').done).toBe(1)
    expect(byId(log, 'zones').done).toBe(2)
    state.xp.Mining = xpForLevel(99, 'tender')
    expect(skillRows(state).find((row) => row.skill === 'Mining')?.percent).toBe(100)
  })
})
