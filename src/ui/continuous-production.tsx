import { useState } from 'react'
import { continuousProductionLimitPreview, continuousProductionSnapshot } from '../game/continuous-production.ts'
import { MAX_ORDER_COUNT, TENDER_ID } from '../game/limits.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import type { ProductionOrder } from '../game/types.ts'
import { MaterialPlanner } from './material-plan.tsx'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budOptionLabel, number } from './view-model.ts'

type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & { workerId: string; close: () => void }

export function ContinuousProductionEditor({ state, disabled, run, workerId, close }: Props) {
  // Keep the reviewed worker and configured work even when polling removes or replaces its row.
  const [selection] = useState(() => {
    const order = state.activities[workerId]?.order
    const original: ProductionOrder | undefined = order && order.kind !== 'battle' && productionOrderCount(order) === null
      ? structuredClone(order) : undefined
    const bud = state.buds.find(entry => entry.id === workerId)
    const worker = workerId === TENDER_ID ? 'Tender' : bud ? budOptionLabel(state, bud) : 'Unavailable worker'
    return { original, worker, expected: continuousProductionSnapshot(state, workerId) }
  })
  const [cycles, setCycles] = useState('1')
  const [failed, setFailed] = useState(false)
  const count = cycles.trim() ? Number(cycles) : NaN
  const validCount = Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT
  const changed = selection.expected !== continuousProductionSnapshot(state, workerId)
  const preview = selection.original && validCount && !changed
    ? continuousProductionLimitPreview(state, workerId, count) : undefined
  const error = !selection.original ? 'Only current continuous gathering or crafting can be limited.'
    : !validCount ? `Choose a whole number of cycles from 1 to ${number(MAX_ORDER_COUNT)}.` : preview?.error
  const activity = state.activities[workerId]

  return <Modal title="Limit continuous work" close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || failed || error || !preview?.order) return
      if (await run({ type: 'limitContinuousProduction', workerId, count, expected: selection.expected })) close()
      else setFailed(true)
    }}>
      <p>Give this continuous assignment a finite stopping point while keeping its current cycle progress.</p>
      {selection.original && <>
        <section className="surface subtle stack tight" aria-label="Continuous work limit preview">
          <h3>Cycle limit preview</h3>
          <p><strong>{selection.worker} · {activityName(selection.original)}</strong></p>
          {validCount && <p>Complete <strong>{number(count)} further {count === 1 ? 'cycle' : 'cycles'}</strong>, then finish this order.</p>}
          <p>The count begins when this action is saved, after elapsed work is reconciled. It includes any unfinished cycle and a cycle held by a production reserve.</p>
          <p>Already-awarded pending output is not part of this limit. Its items and equipment rolls are kept.</p>
          {selection.original.kind === 'craft' && selection.original.markMaker && <small>Maker signature is kept.</small>}
          {activity?.status === 'paused' && <p className="attention">This assignment stays paused. Resume it separately when ready.</p>}
          {activity?.reserveHeld && <p className="attention">The held cycle keeps its earned time and finishes under the existing reserve and material rules.</p>}
        </section>
        <label>Further cycles<input type="number" min={1} max={MAX_ORDER_COUNT} step={1} required value={cycles} disabled={disabled}
          onChange={event => setCycles(event.target.value)} /></label>
        {preview?.order && preview.order.kind === 'craft' && <MaterialPlanner state={state} order={preview.order} navigate={false} />}
        <p className="muted">Setting a limit does not start or resume work. Material and storage blocks keep their normal recovery behavior. You can queue later work separately after setting the limit; materials are not reserved.</p>
      </>}
      {error && <p className="shortfall">Cannot set limit: {error}</p>}
      {changed && <p className="shortfall" role="alert">This configured work changed since the editor opened. Your draft is still here. Close and reopen the limit editor before saving.</p>}
      {failed && <p className="attention" role="alert">The cycle limit was not confirmed. Close and reopen the editor to review current work. If the connection failed, close this dialog to use the existing Retry action.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || changed || failed || Boolean(error) || !preview?.order}>Set cycle limit</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
