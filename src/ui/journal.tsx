import { useEffect } from 'react'
import type { PlayerView } from '../game/types.ts'
import type { Preferences } from './preferences.ts'
import { Empty } from './shared.tsx'
import { journalText } from './journal-text.ts'
import './journal.css'

const MAX_TOASTS = 3

const newest = (state: PlayerView) => state.journal?.at(-1)?.n ?? 0

/**
 * Keeps the client-side "last seen" marker valid. The first visit adopts the current journal as seen so
 * an existing account is not flooded, and a marker beyond the journal (a different save) is clamped.
 */
function useSeenMarker(state: PlayerView, seen: number | null, update: (change: Partial<Preferences>) => void) {
  const latest = newest(state)
  useEffect(() => {
    if (seen === null || seen > latest) update({ journalSeen: latest })
  }, [seen, latest, update])
}

/** Unobtrusive, dismissible notices for entries newer than the marker, announced politely. */
export function JournalToasts({ state, seen, update }: {
  state: PlayerView; seen: number | null; update: (change: Partial<Preferences>) => void
}) {
  useSeenMarker(state, seen, update)
  const fresh = seen === null ? [] : (state.journal ?? []).filter((entry) => entry.n > seen)
  const shown = fresh.slice(-MAX_TOASTS)
  return <output className="journal-toasts" aria-live="polite" aria-label="Journal notifications">
    {shown.map((entry) => <div className="journal-toast" key={entry.n}>
      <span>{journalText(entry)}</span>
      <button className="quiet small" aria-label={`Dismiss: ${journalText(entry)}`} onClick={() => update({ journalSeen: entry.n })}>Dismiss</button>
    </div>)}
    {fresh.length > shown.length && <small className="journal-more">{fresh.length - shown.length} earlier {fresh.length - shown.length === 1 ? 'entry' : 'entries'} in the <a href="#journal">Journal</a>.</small>}
  </output>
}

export function JournalPanel({ state, update }: { state: PlayerView; update: (change: Partial<Preferences>) => void }) {
  const latest = newest(state)
  // Reading the journal marks everything in it as seen.
  useEffect(() => { update({ journalSeen: latest }) }, [latest, update])
  const entries = [...(state.journal ?? [])].reverse()
  return <section className="surface stack" aria-labelledby="journal-heading">
    <h1 id="journal-heading" tabIndex={-1}>Journal</h1>
    <p className="muted">Milestones from your latest play, newest first. Only the last 50 are kept.</p>
    {entries.length === 0 ? <Empty>Nothing yet. Level up, discover a species or hatch an egg and it will appear here.</Empty>
      : <ol className="journal-list">{entries.map((entry) => <li key={entry.n}>
        <span>{journalText(entry)}</span> <time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleString()}</time>
      </li>)}</ol>}
  </section>
}
