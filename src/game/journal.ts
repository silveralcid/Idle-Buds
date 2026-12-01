import { MAX_JOURNAL } from './limits.ts'
import type { JournalEntry, JournalFact, PlayerView } from './types.ts'

/** The one writer of the journal: appends a fact at simulated time, numbers it and keeps the newest MAX_JOURNAL. */
export function note(state: Pick<PlayerView, 'journal'>, fact: JournalFact): void {
  const journal = state.journal ??= []
  journal.push({ ...fact, n: (journal.at(-1)?.n ?? 0) + 1 } as JournalEntry)
  if (journal.length > MAX_JOURNAL) journal.splice(0, journal.length - MAX_JOURNAL)
}
