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

/** One honest sentence for why nobody can be matched, from the largest exclusion. Used by the server refusal and the UI. */
export function noOpponentReason(availability: RankedAvailability, now: number): string {
  if (availability.published === 0) return 'No other Tender has published a defense under the current battle rules yet.'
  const [top] = [...EXCLUSION_ORDER].sort((a, b) => availability.excluded[b] - availability.excluded[a])
  switch (top) {
    case 'progression': return 'No published defenses at your portal progression yet.'
    case 'strength': return 'No published defense is close to your team’s strength yet.'
    case 'rating': return 'Nobody is within your rating band right now.'
    case 'blocked': return 'The only defenses left belong to Tenders you have blocked or who blocked you.'
    case 'recent': return availability.nextAt === undefined ? 'You fought everyone available recently.'
      : `You fought everyone available recently — next opponent in ${wait(availability.nextAt - now)}.`
  }
}
