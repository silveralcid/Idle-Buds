import type { JournalEntry } from '../game/types.ts'

export type JournalKind = JournalEntry['kind']

/** Player-facing names for each journal kind, in Settings order. The record keeps this list exhaustive. */
export const JOURNAL_KIND_LABELS: Record<JournalKind, string> = {
  skill: 'Skill level-ups',
  'bud-level': 'Bud level-ups',
  zone: 'Zones unlocked',
  species: 'New species recorded',
  hatch: 'Eggs hatched',
  challenge: 'First challenge clears',
  'gear-max': 'Maximum-bonus gear',
}
export const JOURNAL_KINDS = Object.keys(JOURNAL_KIND_LABELS) as JournalKind[]

/** Which journal kinds do not raise a toast. The Journal itself always keeps every entry. */
export interface JournalMuted { all: boolean; kinds: JournalKind[] }

export const noMuting = (): JournalMuted => ({ all: false, kinds: [] })

/** Reads stored muting defensively: anything unrecognised means nothing muted. */
export function parseMuted(value: unknown): JournalMuted {
  if (!value || typeof value !== 'object') return noMuting()
  const saved = value as Partial<Record<keyof JournalMuted, unknown>>
  const kinds = Array.isArray(saved.kinds) ? JOURNAL_KINDS.filter((kind) => (saved.kinds as unknown[]).includes(kind)) : []
  return { all: saved.all === true, kinds }
}

export const isMuted = (muted: JournalMuted, kind: JournalKind): boolean => muted.all || muted.kinds.includes(kind)

/** Entries newer than the seen marker that should raise a toast. */
export function notifiable(entries: readonly JournalEntry[], seen: number, muted: JournalMuted): JournalEntry[] {
  return entries.filter((entry) => entry.n > seen && !isMuted(muted, entry.kind))
}

/**
 * The marker to adopt so muted entries count as seen, or null when nothing changes. It advances only across a
 * run of muted entries that directly follows the marker, so an unmuted toast still waiting is never hidden, and
 * unmuting a kind later does not replay entries that arrived while it was muted.
 */
export function seenPastMuted(entries: readonly JournalEntry[], seen: number, muted: JournalMuted): number | null {
  let next = seen
  for (const entry of entries) {
    if (entry.n <= next) continue
    if (!isMuted(muted, entry.kind)) break
    next = entry.n
  }
  return next > seen ? next : null
}
