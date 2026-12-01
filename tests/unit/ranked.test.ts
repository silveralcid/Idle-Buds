import { describe, expect, it } from 'vitest'
import { buildFormation, createPlayer, resolveBattle } from '../../src/game/index.ts'
import { noOpponentReason } from '../../src/game/ranked.ts'
import type { RankedAvailability } from '../../src/game/ranked.ts'
import { rankedRequirements, unmet } from '../../src/game/requirements.ts'
import { preparedFixture } from '../../tools/fixtures.ts'

const NOW = Date.parse('2026-11-26T10:00:00.000Z')
const none = { progression: 0, strength: 0, rating: 0, blocked: 0, recent: 0 }
const availability = (published: number, excluded: Partial<RankedAvailability['excluded']>, nextAt?: number): RankedAvailability =>
  ({ eligible: 0, published, excluded: { ...none, ...excluded }, nextAt })

describe('ranked access and availability wording', () => {
  it('lists the capture, win and formation requirements with progress and the commands’ messages', () => {
    const fresh = createPlayer('fresh', NOW, 'ranked-requirements')
    const [capture, wins, formation] = rankedRequirements(fresh)
    expect([capture.met, wins.met, formation.met]).toEqual([false, false, false])
    expect(unmet(rankedRequirements(fresh))?.message).toBe('Catch a wild Bud and win three encounters to unlock ranked play.')
    const ready = preparedFixture('ready', NOW, ['pebbleback'], 5)
    expect(unmet(rankedRequirements(ready))).toBeUndefined()
    ready.stats.wins = 2
    expect(rankedRequirements(ready)[1]).toMatchObject({ met: false, current: 2, amount: 3 })
    ready.stats.wins = 3
    ready.formation = []
    expect(unmet(rankedRequirements(ready))?.message).toBe('Add at least one Bud to your formation for ranked play.')
  })

  it('names the deepest non-zero exclusion, which is true of every defense counted in it', () => {
    expect(noOpponentReason(availability(0, {}), NOW)).toMatch(/No other Tender has published/)
    // Defenses counted under a later reason passed every earlier check, so progression only wins when it is alone.
    expect(noOpponentReason(availability(5, { progression: 5 }), NOW)).toBe('No published defenses at your portal progression yet.')
    expect(noOpponentReason(availability(5, { progression: 4, strength: 1 }), NOW)).toBe('No defense at your portal progression is close to your team’s strength yet.')
    expect(noOpponentReason(availability(5, { progression: 4, rating: 1 }), NOW)).toBe('Defenses near your strength are outside your rating band right now.')
    expect(noOpponentReason(availability(3, { rating: 2, blocked: 1 }), NOW)).toMatch(/blocked/)
    expect(noOpponentReason(availability(5, { progression: 3, recent: 2 }, NOW + 240_000), NOW)).toBe('You fought everyone available recently — next opponent in 4m.')
    expect(noOpponentReason(availability(2, { recent: 2 }, NOW + 20_000), NOW)).toMatch(/in 20s.$/)
    expect(noOpponentReason(availability(2, { recent: 2 }), NOW)).toBe('You fought everyone available recently.')
  })
})

describe('paired sides', () => {
  const species = [['pebbleback', 'coilbit'], ['breakwater', 'mirrorgill', 'whispermoth'], ['spriglet'], ['shardram', 'kelpkeeper', 'tinwhisker', 'latticelark', 'breakwater']]
  const teams = species.flatMap((ids, index) => [5, 20, 40].map((level) => buildFormation(preparedFixture(`pair-${index}-${level}`, NOW, ids, level))))
  const SEEDS = 400

  // Exact mirroring does not hold under one seed (checked), so compare win rates over independent seeds per side.
  // 66 comparisons, so the bound is 3.5 sigma of the difference of two independent proportions.
  it('keeps every battle a valid contest and wins a mirrored fight about as often from either side', () => {
    let checked = 0
    for (const [index, a] of teams.entries()) {
      for (const b of teams.slice(index + 1)) {
        let asLeft = 0
        let asRight = 0
        for (let seed = 0; seed < SEEDS; seed += 1) {
          const forward = resolveBattle(a, b, `pair-${seed}`)
          const mirror = resolveBattle(b, a, `pair-${seed}:mirror`)
          expect(['left', 'right', 'draw']).toContain(forward.winner)
          expect(forward.initial).toEqual({ left: a, right: b })
          if (forward.winner === 'left') asLeft += 1
          if (mirror.winner === 'right') asRight += 1
        }
        const p = (asLeft + asRight) / (2 * SEEDS)
        const sigma = Math.sqrt((2 * p * (1 - p)) / SEEDS)
        expect(Math.abs(asLeft - asRight) / SEEDS, `pair ${index}`).toBeLessThanOrEqual(3.5 * sigma + 1 / SEEDS)
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(50)
  })
})
