/** Counts of other Tenders' published defenses, from one player's current lineup. Never names or teams. */
export interface RankedAvailability {
  /** Defenses this player could be matched with right now. */
  eligible: number
  /** Other Tenders' defenses published under the current battle rules. */
  published: number
  /** Why the rest are not eligible; each defense is counted once, under its first reason. */
  excluded: { progression: number; strength: number; rating: number; blocked: number; recent: number }
  /** Earliest time a recently fought opponent becomes available again, when that is the only thing in the way. */
  nextAt?: number
}

const EXCLUSION_ORDER = ['progression', 'strength', 'rating', 'blocked', 'recent'] as const

function wait(ms: number) {
  const seconds = Math.max(1, Math.ceil(ms / 1_000))
  return seconds >= 60 ? `${Math.ceil(seconds / 60)}m` : `${seconds}s`
}

/**
 * One honest sentence for why nobody can be matched. Each defense is counted under its first failing check, so
 * the deepest non-zero reason is true of every defense in it: all of them passed the earlier checks.
 * Used by the server refusal and the UI.
 */
export function noOpponentReason(availability: RankedAvailability, now: number): string {
  if (availability.published === 0) return 'No other Tender has published a defense under the current battle rules yet.'
  const deepest = [...EXCLUSION_ORDER].reverse().find((reason) => availability.excluded[reason] > 0)
  switch (deepest) {
    case 'recent': return availability.nextAt === undefined ? 'You fought everyone available recently.'
      : `You fought everyone available recently — next opponent in ${wait(availability.nextAt - now)}.`
    case 'blocked': return 'The only defenses within your range belong to Tenders you have blocked or who blocked you.'
    case 'rating': return 'Defenses near your strength are outside your rating band right now.'
    case 'strength': return 'No defense at your portal progression is close to your team’s strength yet.'
    default: return 'No published defenses at your portal progression yet.'
  }
}
