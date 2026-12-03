import { useState } from 'react'
import { MAX_ORDER_COUNT, TENDER_ID } from '../game/limits.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import { queuedProductionEditPreview, queuedProductionEditSnapshot } from '../game/queued-production.ts'
import type { ProductionOrder } from '../game/types.ts'
import { MaterialPlanner } from './material-plan.tsx'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budOptionLabel, number } from './view-model.ts'

type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  workerId: string; index: number; close: () => void
}

export function QueuedProductionEditor({ state, disabled, run, workerId, index, close }: Props) {
  // Keep the selected intent and local quantity even when polling advances or removes the queue.
  const [selection] = useState(() => {
    const order = state.activities[workerId]?.queue[index]
    const original: ProductionOrder | undefined = order && order.kind !== 'battle' && productionOrderCount(order) !== null
      ? structuredClone(order) : undefined
    return { original, expected: queuedProductionEditSnapshot(state, workerId, index) }
  })
  const originalCount = selection.original ? productionOrderCount(selection.original) : null
  const [cycles, setCycles] = useState(() => originalCount === null ? '' : String(originalCount))
  const [failed, setFailed] = useState(false)
  const count = cycles.trim() ? Number(cycles) : NaN
  const validCount = Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT
  const changed = selection.expected !== queuedProductionEditSnapshot(state, workerId, index)
  const preview = selection.original && validCount && !changed
    ? queuedProductionEditPreview(state, workerId, index, count) : undefined
  const error = !selection.original ? 'Only finite gathering or crafting orders that are still waiting can be edited.'
    : !validCount ? `Choose a whole number of cycles from 1 to ${number(MAX_ORDER_COUNT)}.` : preview?.error
  const bud = state.buds.find(entry => entry.id === workerId)
  const worker = workerId === TENDER_ID ? 'Tender' : bud ? budOptionLabel(state, bud) : 'Unavailable worker'

  return <Modal title="Edit queued quantity" close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || failed || error || !preview?.order) return
      if (await run({ type: 'editQueuedProductionCount', workerId, index, count, expected: selection.expected })) close()
      else setFailed(true)
    }}>
      <p>Change the cycles for this waiting order. Its worker, production definition, maker choice and queue position stay the same.</p>
      {selection.original && <>
        <section className="surface subtle stack tight" aria-label="Queued quantity preview">
          <h3>Quantity preview</h3>
          <p><strong>{worker} · {activityName(selection.original)}</strong></p>
          <p>Waiting position {index + 1} · Original quantity {number(originalCount!)} {originalCount === 1 ? 'cycle' : 'cycles'}.</p>
          {validCount && <p>Proposed quantity: <strong>{number(count)} {count === 1 ? 'cycle' : 'cycles'}</strong>.</p>}
          {selection.original.kind === 'craft' && selection.original.markMaker && <small>Maker signature is kept.</small>}
          <p className="muted">Current progress, remaining cycles, earned output and explicit pause are kept after elapsed work is reconciled. Saving does not start or resume work.</p>
        </section>
        <label>Queued cycles<input type="number" min={1} max={MAX_ORDER_COUNT} step={1} required value={cycles} disabled={disabled}
          onChange={event => setCycles(event.target.value)} /></label>
        {preview?.order && <MaterialPlanner state={state} order={preview.order} navigate={false} />}
        <p className="muted">Material shortages do not prevent this edit. Materials are not reserved; earlier orders and other workers can change stock, and this order may wait under ordinary production rules.</p>
      </>}
      {error && <p className="shortfall">Cannot save: {error}</p>}
      {changed && <p className="shortfall" role="alert">This queued work changed since the editor opened. Your draft is still here. Close and reopen the quantity editor before saving.</p>}
      {failed && <p className="attention" role="alert">The quantity change was not confirmed. Close and reopen the editor to review current work. If the connection failed, close this dialog to use the existing Retry action.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || changed || failed || Boolean(error) || !preview?.order}>Save quantity</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
