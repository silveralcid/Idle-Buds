import { describe, expect, it } from 'vitest'
import { g01PacingChecks } from '../../tools/lab/journeys.ts'

// Independent example observations and thresholds from G01's declared target table, not the helper's constants.
const observations = {
  firstKit: 60_000, firstCatch: 180_000, firstAssignedWorker: 180_000, glassreachUnlocked: 1_080_000,
  hollowtideUnlocked: 14_400_000, firstGearEquipped: 360_000, firstBreedingStarted: 480_000, firstHatch: 720_000,
}
const cases = [
  ['firstKit', 'first-kit', 0, 180_000],
  ['firstCatch', 'first-catch', 0, 360_000],
  ['firstAssignedWorker', 'first-worker', 0, 480_000],
  ['glassreachUnlocked', 'glassreach', 600_000, 2_700_000],
  ['hollowtideUnlocked', 'hollowtide', 5_400_000, 43_200_000],
  ['firstGearEquipped', 'first-gear', 0, 1_200_000],
  ['firstBreedingStarted', 'first-breeding', 0, 3_600_000],
] as const

describe('G01 numerical acceptance', () => {
  it('names exactly seven timed targets and the 24-hour skill target; hatch remains reachability only', () => {
    const checks = g01PacingChecks({ ...observations, firstHatch: null }, 'frequent', 42)
    expect(checks.map(check => check.id)).toEqual([
      'pacing-g01-first-kit', 'pacing-g01-first-catch', 'pacing-g01-first-worker', 'pacing-g01-glassreach',
      'pacing-g01-hollowtide', 'pacing-g01-first-gear', 'pacing-g01-first-breeding', 'pacing-g01-top-level-24h',
    ])
    expect(checks.every(check => check.passed)).toBe(true)
  })

  it('accepts every inclusive time boundary and rejects one millisecond outside it', () => {
    for (const [key, id, minimum, maximum] of cases) {
      for (const [value, passed] of [[minimum, true], [maximum, true], [minimum - 1, false], [maximum + 1, false]] as const) {
        const check = g01PacingChecks({ ...observations, [key]: value }, 'frequent', 42).find(check => check.id === `pacing-g01-${id}`)
        expect(check?.passed, `${key} at ${value}`).toBe(passed)
      }
    }
  })

  it('rejects every missing or nonfinite time instead of treating it as zero', () => {
    for (const [key, id] of cases) {
      for (const value of [null, undefined, NaN, Infinity, -Infinity]) {
        const check = g01PacingChecks({ ...observations, [key]: value }, 'frequent', 42).find(check => check.id === `pacing-g01-${id}`)
        expect(check?.passed, `${key} at ${value}`).toBe(false)
      }
    }
  })

  it('uses the declared return-specific Hollowtide limits', () => {
    const tide = (value: number, variant: string) => g01PacingChecks({ ...observations, hollowtideUnlocked: value }, variant, 42).find(check => check.id === 'pacing-g01-hollowtide')
    expect(tide(86_400_000, 'daily')?.passed).toBe(true)
    expect(tide(86_400_001, 'daily')?.passed).toBe(false)
    expect(tide(86_400_000, 'frequent')?.passed).toBe(false)
    expect(tide(5_399_999, 'frequent')?.passed).toBe(false)
    expect(tide(5_399_999, 'daily')?.passed).toBe(true)
    expect(() => g01PacingChecks(observations, 'weekly', 42)).toThrow('Unknown journey return variant.')
  })

  it('rejects a late but reached milestone and an absent or excessive 24-hour skill observation', () => {
    const late = g01PacingChecks({ ...observations, firstBreedingStarted: 14_400_000 }, 'frequent', 42)
    expect(late.filter(check => !check.passed).map(check => check.id)).toEqual(['pacing-g01-first-breeding'])
    for (const [level, passed] of [[1, true], [60, true], [0, false], [61, false], [null, false], [NaN, false], [Infinity, false]] as const) {
      expect(g01PacingChecks(observations, 'frequent', level).at(-1)?.passed, `level ${level}`).toBe(passed)
    }
  })
})
