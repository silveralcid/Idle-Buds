import { Component, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { FEEDBACK_CATEGORIES, FEEDBACK_LIMITS } from '../../server/feedback-types.ts'
import type { FeedbackKind } from '../../server/feedback-types.ts'
import { submitFeedback } from './api.ts'
import { feedbackContext, recordError } from './feedback-capture.ts'
import { Modal } from './shared.tsx'

const titles: Record<FeedbackKind, string> = { bug: 'Report a bug', feedback: 'Submit feedback', error: 'Report this crash' }

export function FeedbackDialog({ kind, close, prefill = '' }: { kind: FeedbackKind; close: () => void; prefill?: string }) {
  const categories = FEEDBACK_CATEGORIES[kind]
  const [category, setCategory] = useState(categories[0])
  const [message, setMessage] = useState(prefill)
  const [include, setInclude] = useState(true)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  // Captured when the form opens or the toggle changes, so the preview matches what is sent.
  const context = useMemo(() => feedbackContext(include), [include])

  async function send(event: FormEvent) {
    event.preventDefault()
    if (sending || !message.trim()) return
    setSending(true)
    setResult(await submitFeedback({ kind, category, message: message.trim(), context }))
    setSending(false)
  }

  if (result?.ok) {
    return <Modal title={titles[kind]} close={close}><div className="stack">
      <output>{result.message}</output>
      <button className="primary" onClick={close}>Close</button>
    </div></Modal>
  }
  return <Modal title={titles[kind]} close={close}>
    <form className="stack" onSubmit={(event) => void send(event)}>
      {kind !== 'error' && <label>Category
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.map((entry) => <option key={entry} value={entry}>{entry[0].toUpperCase() + entry.slice(1)}</option>)}
        </select>
      </label>}
      <label>{kind === 'bug' ? 'What went wrong?' : kind === 'error' ? 'What were you doing?' : 'What would you like to tell us?'}
        <textarea required rows={5} maxLength={FEEDBACK_LIMITS.message} value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>
      <small>{message.length}/{FEEDBACK_LIMITS.message}. Never include passwords. Reports are stored on this game's server only.</small>
      <section className="surface subtle stack tight" aria-label="Attached information">
        <h3>Attached information</h3>
        <small>Build {context.build} · rules {context.rulesVersion} · save {context.saveVersion}</small>
        <small>Screen {context.screen || '(none)'} · window {context.viewport.width}x{context.viewport.height} · game time {context.gameTime}</small>
        <label className="check"><input type="checkbox" checked={include} onChange={(event) => setInclude(event.target.checked)} />Include recent activity</label>
        <small>Last {FEEDBACK_LIMITS.commands} action types ({context.commands.length} now) and recent errors ({context.errors.length} now). Action values and chat text are never included.</small>
        <details><summary>Show exactly what will be sent</summary><pre className="feedback-context">{JSON.stringify(context, null, 2)}</pre></details>
      </section>
      {result && <p role="alert" className="attention">{result.message}</p>}
      <div className="row">
        <button className="primary" disabled={sending || !message.trim()}>{sending ? 'Sending…' : 'Send report'}</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}

// Test-only crash trigger. The flag is a build-time constant set only by tools/test.mjs for the browser
// suite, so a normal build removes this code and players have no way to trigger it.
const TEST_HOOKS = import.meta.env.VITE_IDLE_BUDS_TEST_HOOKS === '1'

function CrashProbe() {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    const arm = () => setArmed(true)
    window.addEventListener('idle-buds-test-crash', arm)
    return () => window.removeEventListener('idle-buds-test-crash', arm)
  }, [])
  if (armed) throw new Error('Forced test crash')
  return null
}

function CrashScreen() {
  const [reporting, setReporting] = useState(false)
  return <main className="auth-layout" id="main-content">
    <section className="auth-card stack" role="alert">
      <h1>Something went wrong</h1>
      <p>Idle Buds hit a problem and stopped. Your progress is saved on the server, so reloading is safe.</p>
      <div className="row">
        <button className="primary" onClick={() => window.location.replace(window.location.pathname)}>Reload</button>
        <button onClick={() => setReporting(true)}>Report this crash</button>
      </div>
      <small>Nothing is sent unless you choose to report.</small>
    </section>
    {reporting && <FeedbackDialog kind="error" prefill="The game crashed while I was playing. " close={() => setReporting(false)} />}
  </main>
}

export class CrashBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }
  static getDerivedStateFromError() { return { crashed: true } }
  componentDidCatch(error: unknown) { recordError(error) }
  render() {
    if (this.state.crashed) return <CrashScreen />
    return <>{TEST_HOOKS && <CrashProbe />}{this.props.children}</>
  }
}
