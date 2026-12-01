import { useState } from 'react'
import type { FormEvent } from 'react'
import { DELETE_PHRASE } from '../account-contract.ts'
import { accountAction } from './api.ts'

type Result = { text: string; error?: boolean } | null

function useAction(run: () => Promise<string>) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result>(null)
  async function submit(event: FormEvent, done?: () => void) {
    event.preventDefault()
    setBusy(true)
    setResult(null)
    try {
      setResult({ text: await run() })
      done?.()
    } catch (error) {
      setResult({ text: (error as Error).message, error: true })
    } finally { setBusy(false) }
  }
  return { busy, result, submit }
}

function Status({ result }: { result: Result }) {
  return result ? <p role={result.error ? 'alert' : 'status'} className={result.error ? 'attention' : undefined}>{result.text}</p> : null
}

export function AccountSettings({ endSession }: { endSession: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [elsewhere, setElsewhere] = useState('')
  const [erase, setErase] = useState('')
  const [phrase, setPhrase] = useState('')
  const change = useAction(() => accountAction('password', { currentPassword: current, newPassword: next }))
  const others = useAction(() => accountAction('sign-out-others', { currentPassword: elsewhere }))
  const remove = useAction(() => accountAction('delete', { currentPassword: erase, confirmation: phrase }))
  return <section className="surface subtle stack" aria-labelledby="account-heading">
    <h3 id="account-heading">Account</h3>
    <form className="stack tight" onSubmit={(event) => void change.submit(event, () => { setCurrent(''); setNext('') })}>
      <h4>Change password</h4>
      <label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={(event) => setCurrent(event.target.value)} /></label>
      <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={next} onChange={(event) => setNext(event.target.value)} /></label>
      <small>At least 12 characters. Your other devices are signed out.</small>
      <button disabled={change.busy}>Change password</button>
      <Status result={change.result} />
    </form>
    <form className="stack tight" onSubmit={(event) => void others.submit(event, () => setElsewhere(''))}>
      <h4>Sign out everywhere else</h4>
      <label>Current password<input type="password" autoComplete="current-password" required value={elsewhere} onChange={(event) => setElsewhere(event.target.value)} /></label>
      <button disabled={others.busy}>Sign out other devices</button>
      <Status result={others.result} />
    </form>
    <div className="stack tight">
      <h4>Download my data</h4>
      <small>A JSON file with your profile, progress, market history, clan, friends, chat messages and ranked matches.</small>
      <a className="button" href="/api/account/export" download>Download my data</a>
    </div>
    <form className="stack tight" onSubmit={(event) => void remove.submit(event, endSession)}>
      <h4>Delete my account</h4>
      <p className="attention">This is permanent. Your progress, Buds, gear, credits and open listings are destroyed, you leave your clan, and your friends and chat messages are removed. Other players see you as “Deleted Tender” in ranked history. Download your data first if you want a copy.</p>
      <label>Current password<input type="password" autoComplete="current-password" required value={erase} onChange={(event) => setErase(event.target.value)} /></label>
      <label>Type {DELETE_PHRASE} to confirm<input autoComplete="off" required value={phrase} onChange={(event) => setPhrase(event.target.value)} /></label>
      <button className="danger" disabled={remove.busy || phrase !== DELETE_PHRASE}>Delete my account</button>
      <Status result={remove.result} />
    </form>
  </section>
}
