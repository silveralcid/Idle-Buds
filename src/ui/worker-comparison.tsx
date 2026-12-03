import { useState } from 'react'
import { TENDER_ID } from '../game/limits.ts'
import type { PlayerView, ProductionOrder, ProductionSetup } from '../game/types.ts'
import { activityName, budName, budOptionLabel, number } from './view-model.ts'
import { compareProductionSetupWorker, compareProductionWorker } from './worker-model.ts'

export function WorkerComparison({ state, orders, mode, selectedId, onSelect, disabled = false, selectTender = true, setupContext }: {
  state: PlayerView; orders: ProductionOrder[]; mode: 'order' | 'plan' | 'queue'; selectedId: string
  onSelect?: (id: string) => void; disabled?: boolean; selectTender?: boolean
  setupContext?: { setup: ProductionSetup; entry: number }
}) {
  const [open, setOpen] = useState(false)
  return <details className="stack tight" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Compare workers for this {mode}</summary>
    {open && <section className="stack tight" aria-label={`Worker comparison for this ${mode}`}>
      <p className="muted">Cycle times are theoretical for these orders and current stats. Materials, storage, commitments and the offline cap affect completion. Selecting a worker does not start work.</p>
      {mode === 'queue' && <p className="muted">Eligibility checks appending after current finite work and its existing tail. Earlier work may spend shared inputs; no materials or future output are reserved.</p>}
      {setupContext && mode !== 'queue' && <p className="muted">Eligibility checks this worker for entry {setupContext.entry + 1} together with the entire draft setup.</p>}
      {selectedId !== TENDER_ID && !state.buds.some(bud => bud.id === selectedId) && <p className="attention">Selected worker is unavailable. Choose a worker explicitly.</p>}
      {[TENDER_ID, ...state.buds.map(bud => bud.id)].map(workerId => {
        const row = setupContext && mode !== 'queue' ? compareProductionSetupWorker(state, setupContext.setup, setupContext.entry, workerId)
          : compareProductionWorker(state, workerId, orders, mode)
        const bud = state.buds.find(entry => entry.id === workerId)
        const label = bud ? budOptionLabel(state, bud) : 'Tender'
        return <article className="surface subtle stack tight" key={workerId} aria-label={`${label} work comparison`}>
          <h4>{label}{selectedId === workerId ? ' · Selected' : ''}</h4>
          <small>{row.commitments.join(' · ') || 'No current commitment'}</small>
          <ul className="clean-list">{row.orders.map((entry, index) => <li key={index}>
            {activityName(entry.order)} · {entry.skill} aptitude {entry.aptitude ? 'Yes' : 'No'}{entry.durationMs !== undefined && ` · ${number(entry.durationMs / 1_000)}s per cycle`}
            {entry.missing.map(message => <small className="attention" key={message}>{message}</small>)}
          </li>)}</ul>
          {mode !== 'queue' && row.replacing && <small>Replaces {activityName(row.replacing.order)} and {row.replacing.queue.length} queued orders. Unfinished cycle progress is discarded.</small>}
          {mode !== 'queue' && row.displaced.length > 0 && <small className="attention">Also unassigns: {row.displaced.map(id => budName(state, id)).join(', ')}.</small>}
          {mode === 'queue' && row.keeping && <>
            <small>Keeps {activityName(row.keeping.order)} and {row.keeping.queue.length} existing queued orders. Adds these orders after them; current progress and explicit pause are preserved.</small>
            {row.keeping.status === 'blocked' && <small className="attention">Current work waits: {row.keeping.stopReason}</small>}
          </>}
          <small className={row.error ? 'shortfall' : 'muted'}>{row.error ? `Cannot use: ${row.error}` : 'Eligible now'}</small>
          {mode !== 'queue' && row.waiting && <small className="attention">Will wait: {row.waiting}</small>}
          {onSelect && (selectTender || workerId !== TENDER_ID) && <button type="button" className="small" disabled={disabled || Boolean(row.error) || selectedId === workerId} onClick={() => onSelect(workerId)}>Select {label}</button>}
        </article>
      })}
    </section>}
  </details>
}
