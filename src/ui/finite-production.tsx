import { useState } from 'react'
import { finiteProductionExtensionPreview, finiteProductionSnapshot } from '../game/finite-production.ts'
import { MAX_ORDER_COUNT, TENDER_ID } from '../game/limits.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import type { ProductionOrder } from '../game/types.ts'
import { MaterialPlanner } from './material-plan.tsx'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budOptionLabel, number } from './view-model.ts'

type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & { workerId: string; close: () => void }

export function FiniteProductionEditor({ state, disabled, run, workerId, close }: Props) {
  // Keep the reviewed intent when polling completes, promotes or replaces its assignment row.
  const [selection] = useState(() => {
    const activity = state.activities[workerId]
    const order = activity?.order
    const original: ProductionOrder | undefined = order && order.kind !== 'battle' && productionOrderCount(order) !== null
      ? structuredClone(order) : undefined
    const bud = state.buds.find(entry => entry.id === workerId)
    const worker = workerId === TENDER_ID ? 'Tender' : bud ? budOptionLabel(state, bud) : 'Unavailable worker'
    return { workerId, original, worker, queued: activity?.queue.length ?? 0, expected: finiteProductionSnapshot(state, workerId) }
  })
  const [cycles, setCycles] = useState('1')
  const [failed, setFailed] = useState(false)
  const originalCount = selection.original ? productionOrderCount(selection.original) : null
  const capacity = originalCount === null ? 0 : MAX_ORDER_COUNT - originalCount
  const additionalCount = cycles.trim() ? Number(cycles) : NaN
  const validCount = Number.isSafeInteger(additionalCount) && additionalCount >= 1 && additionalCount <= capacity
  const changed = selection.expected !== finiteProductionSnapshot(state, selection.workerId)
  const preview = selection.original && validCount && !changed
    ? finiteProductionExtensionPreview(state, selection.workerId, additionalCount) : undefined
  const error = !selection.original ? 'Only unfinished finite gathering or crafting can be extended.'
    : capacity < 1 ? `This order already has the maximum ${number(MAX_ORDER_COUNT)} configured cycles. Queue more work separately.`
      : !validCount ? `Choose a whole number of additional cycles from 1 to ${number(capacity)}.` : preview?.error
  const activity = !changed ? state.activities[selection.workerId] : undefined
  const extraOrder = selection.original && validCount ? { ...selection.original, count: additionalCount } : undefined

  return <Modal title="Extend finite work" close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || failed || error || !preview?.order) return
      if (await run({ type: 'extendFiniteProduction', workerId: selection.workerId, additionalCount, expected: selection.expected })) close()
      else setFailed(true)
    }}>
      <p>Add cycles to this unfinished order while keeping its current cycle progress.</p>
      {selection.original && <>
        <section className="surface subtle stack tight" aria-label="Finite work extension preview">
          <h3>Additional cycles preview</h3>
          <p><strong>{selection.worker} · {activityName(selection.original)}</strong></p>
          <p>Configured quantity: {number(originalCount!)} {originalCount === 1 ? 'cycle' : 'cycles'}.</p>
          {validCount && <p>Add <strong>{number(additionalCount)} {additionalCount === 1 ? 'cycle' : 'cycles'}</strong> for a configured total of <strong>{number(originalCount! + additionalCount)}</strong>.</p>}
          {activity?.remainingCount !== undefined && activity.remainingCount !== null && <p>At the latest update, {number(activity.remainingCount)} unawarded {activity.remainingCount === 1 ? 'cycle remains' : 'cycles remain'}. Work can progress before this action is saved.</p>}
          <p>The additional quantity is added to the cycles still remaining after elapsed work is reconciled. An unfinished or reserve-held cycle is already included in that remaining count.</p>
          <p>Already-awarded pending output is kept and is not counted again.</p>
          <p>{selection.queued ? `Keeps all ${selection.queued} waiting orders in their current sequence. The additional cycles run before them and delay their start.` : 'This order finishes after its remaining cycles and these additional cycles.'}</p>
          {selection.original.kind === 'craft' && selection.original.markMaker && <small>Maker signature is kept.</small>}
          {activity?.status === 'paused' && <p className="attention">This assignment stays paused. Resume it separately when ready.</p>}
          {activity?.reserveHeld && <p className="attention">The held cycle keeps its earned time and finishes under the existing reserve and material rules.</p>}
        </section>
        <label>Additional cycles<input type="number" min={1} max={Math.max(1, capacity)} step={1} required value={cycles} disabled={disabled}
          onChange={event => setCycles(event.target.value)} /></label>
        {extraOrder?.kind === 'craft' && <section className="stack tight" aria-label="Additional cycle materials">
          <p>Material preview covers only the additional cycles. Current work and other workers may consume this held stock first; earlier consumption is not forecast and materials are not reserved.</p>
          <MaterialPlanner state={state} order={extraOrder} navigate={false} />
        </section>}
        <p className="muted">Adding cycles does not start or resume work. Material, reserve and storage blocks keep their normal recovery behavior. Finished orders cannot be extended.</p>
      </>}
      {error && <p className="shortfall">Cannot add cycles: {error}</p>}
      {changed && <p className="shortfall" role="alert">This configured work changed since the editor opened. Your draft is still here. Close and reopen the extension editor before saving.</p>}
      {failed && <p className="attention" role="alert">The additional cycles were not confirmed. Close and reopen the editor to review current work. If the connection failed, close this dialog to use the existing Retry action.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || changed || failed || Boolean(error) || !preview?.order}>Add cycles</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
