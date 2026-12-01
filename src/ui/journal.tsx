import { useEffect, useState } from 'react'
import type { PlayerView } from '../game/types.ts'
import type { Preferences } from './preferences.ts'
import { Empty } from './shared.tsx'
import { journalText } from './journal-text.ts'
import { notifiable, seenPastMuted } from './journal-notify.ts'
import './journal.css'

const MAX_TOASTS = 3
const NARROW_TOASTS = 1
export const TOAST_MS = 6_000
const NARROW = '(max-width: 580px)'

function useToastLimit(): number {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches)
  useEffect(() => {
    const query = window.matchMedia(NARROW)
    const change = () => setNarrow(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return narrow ? NARROW_TOASTS : MAX_TOASTS
}

const newest = (state: PlayerView) => state.journal?.at(-1)?.n ?? 0

/**
 * Keeps the client-side "last seen" marker valid. The first visit adopts the current journal as seen so
 * an existing account is not flooded, and a marker beyond the journal (a different save) is clamped.
 */
function useSeenMarker(state: PlayerView, preferences: Preferences, update: (change: Partial<Preferences>) => void) {
  const latest = newest(state)
  const { journalSeen: seen, journalMuted: muted } = preferences
  useEffect(() => {
    if (seen === null || seen > latest) { update({ journalSeen: latest }); return }
    // Muted entries count as seen, so unmuting a kind later never replays what arrived while it was muted.
    const past = seenPastMuted(state.journal ?? [], seen, muted)
    if (past !== null) update({ journalSeen: past })
  }, [seen, latest, muted, state.journal, update])
}

/** Unobtrusive, dismissible notices for entries newer than the marker, announced politely. */
export function JournalToasts({ state, preferences, update }: {
  state: PlayerView; preferences: Preferences; update: (change: Partial<Preferences>) => void
}) {
  const seen = preferences.journalSeen
  useSeenMarker(state, preferences, update)
  const limit = useToastLimit()
  // Toasts fade out on their own without being marked seen; the Journal page still shows them as new.
  const [hiddenUpTo, setHiddenUpTo] = useState(0)
  const fresh = seen === null ? [] : notifiable(state.journal ?? [], Math.max(seen, hiddenUpTo), preferences.journalMuted)
  const shown = fresh.slice(-limit)
  const newestShown = shown.at(-1)?.n
  useEffect(() => {
    if (newestShown === undefined) return
    const timer = window.setTimeout(() => setHiddenUpTo(newestShown), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [newestShown])
  return <output className="journal-toasts" aria-live="polite" aria-label="Journal notifications">
    {shown.map((entry) => <div className="journal-toast" key={entry.n}>
      <span>{journalText(entry)}</span>
      <button className="quiet small" aria-label={`Dismiss: ${journalText(entry)}`} onClick={() => update({ journalSeen: entry.n })}>Dismiss</button>
    </div>)}
    {fresh.length > shown.length && <small className="journal-more">+{fresh.length - shown.length} more in the Journal</small>}
  </output>
}

export function JournalPanel({ state, seen, update }: { state: PlayerView; seen: number | null; update: (change: Partial<Preferences>) => void }) {
  const latest = newest(state)
  // Entries unread when the page opened keep their New tag while it stays open.
  const [unreadAfter] = useState(seen ?? latest)
  // Reading the journal marks everything in it as seen.
  useEffect(() => { update({ journalSeen: latest }) }, [latest, update])
  const entries = [...(state.journal ?? [])].reverse()
  return <section className="surface stack" aria-labelledby="journal-heading">
    <h1 id="journal-heading" tabIndex={-1}>Journal</h1>
    <p className="muted">Milestones from your latest play, newest first. Only the last 50 are kept.</p>
    {entries.length === 0 ? <Empty>Nothing yet. Level up, discover a species or hatch an egg and it will appear here.</Empty>
      : <ol className="journal-list">{entries.map((entry) => <li key={entry.n}>
        <span>{journalText(entry)}{entry.n > unreadAfter && <strong className="journal-new"> New</strong>}</span> <time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleString()}</time>
      </li>)}</ol>}
  </section>
}
