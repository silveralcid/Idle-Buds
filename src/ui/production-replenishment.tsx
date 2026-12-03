import { useState } from 'react'
import { RECIPES } from '../data/index.ts'
import { activityAssigned } from '../game/breeding.ts'
import { MAX_ORDER_COUNT, TENDER_ID } from '../game/limits.ts'
import { calculateReplenishment, productionWorkSnapshot, replenishmentPreview, type ReplenishmentBatch } from '../game/production-replenishment.ts'
import type { Activity, ProductionOrder } from '../game/types.ts'
import { FixedProductionPlanSave } from './fixed-production-plan-save.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budName, budOptionLabel, itemName, number } from './view-model.ts'
import { WorkerComparison } from './worker-comparison.tsx'

interface Confirmation {
  batch: ReplenishmentBatch
  workerId: string
  expectedWork: string
  replacing?: Activity
}

type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & { recipeId: string; initialWorkerId: string }

export function ProductionReplenishment(props: Props) {
  const [open, setOpen] = useState(false)
  const recipe = RECIPES[props.recipeId]
  if (!recipe || !('itemId' in recipe.output)) return null
  return <>
    <button type="button" disabled={props.disabled} onClick={() => setOpen(true)}>Replenish stock</button>
    {open && <ReplenishmentEditor {...props} close={() => setOpen(false)} />}
  </>
}

function ReplenishmentEditor({ state, disabled, run, recipeId, initialWorkerId, close }: Props & { close: () => void }) {
  const [workerId, setWorkerId] = useState(initialWorkerId)
  const [desired, setDesired] = useState(() => String(Math.min(MAX_ORDER_COUNT, calculateReplenishment(state, recipeId, 0).countedStock + 1)))
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [saving, setSaving] = useState<ReplenishmentBatch | null>(null)
  const [failed, setFailed] = useState(false)
  const desiredStock = desired.trim() ? Number(desired) : NaN
  const preview = replenishmentPreview(state, recipeId, workerId, desiredStock)
  const batch = preview.batch
  const unavailable = workerId !== TENDER_ID && !state.buds.some(bud => bud.id === workerId)
  const changed = confirmation !== null && (batch?.cycles !== confirmation.batch.cycles || productionWorkSnapshot(state, workerId) !== confirmation.expectedWork)
  const order: ProductionOrder | undefined = batch && batch.cycles > 0 ? { kind: 'craft', recipeId, count: batch.cycles } : undefined

  function changeWorker(id: string) { setWorkerId(id); setConfirmation(null); setFailed(false) }
  function confirmPreview() {
    if (!batch || preview.error) return
    setConfirmation({ batch, workerId, expectedWork: productionWorkSnapshot(state, workerId), replacing: structuredClone(state.activities[workerId]) })
    setFailed(false)
  }

  return <Modal title={`Replenish ${RECIPES[recipeId].name}`} close={close}>
    {saving ? <FixedProductionPlanSave {...{ state, disabled, run, close }} source="batch" initialName={`Batch ${RECIPES[saving.recipeId].name}`}
      orders={[{ kind: 'craft', recipeId: saving.recipeId, count: saving.cycles }]}
      back={() => { setSaving(null); setConfirmation(null); setFailed(false) }}>
      <p>Saves these reviewed fixed cycles for later. Current work continues unchanged. The stock snapshot below stays fixed while you review this plan.</p>
      <section className="surface subtle stack tight" aria-label="Fixed batch plan preview">
        <p>Recipe: <strong>{RECIPES[saving.recipeId].name}</strong> · Desired {number(saving.desiredStock)} {itemName(saving.itemId)}</p>
        <p>Inventory {number(saving.inventoryStock)} + Pending {number(saving.pendingStock)} = Counted stock {number(saving.countedStock)}</p>
        <p><strong>{number(saving.cycles)} cycles → {number(saving.expectedOutput)} {itemName(saving.itemId)}</strong></p>
      </section>
      <p className="muted">Only the recipe and fixed cycle count are saved. Desired stock and worker selection are not saved. Choose a worker when applying this plan later; current eligibility is checked then. Later stock changes do not adjust the saved cycles or restart production.</p>
    </FixedProductionPlanSave> : <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (!confirmation || changed || preview.error || disabled || failed) return
      const accepted = await run({ type: 'replenishProduction', recipeId, workerId: confirmation.workerId,
        desiredStock: confirmation.batch.desiredStock, expectedCycles: confirmation.batch.cycles, expectedWork: confirmation.expectedWork })
      if (accepted) close()
      else setFailed(true)
    }}>
      <p>Choose desired stock to calculate one fixed crafting batch. Counted stock includes physical inventory and already-awarded pending output from every lane. Marketplace escrow and future output are excluded.</p>
      <label>Replenishment worker<select value={workerId} disabled={disabled} onChange={event => changeWorker(event.target.value)}>
        <option value={TENDER_ID}>Tender</option>
        {unavailable && <option value={workerId} disabled>Unavailable worker</option>}
        {state.buds.map(bud => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)}</option>)}
      </select></label>
      <label>Desired stock<input type="number" required min={0} max={MAX_ORDER_COUNT} step={1} value={desired} disabled={disabled} onChange={event => { setDesired(event.target.value); setConfirmation(null); setFailed(false) }} /></label>
      <p className="muted">The batch will not grow after spending, shrink after acquisitions or restart automatically. It does not guarantee a final inventory balance.</p>
      {!confirmation && <button type="button" disabled={disabled || Boolean(preview.error)} onClick={confirmPreview}>Preview batch</button>}
      {confirmation && <section className="surface subtle stack tight" aria-label="Replenishment confirmation">
        <h3>Confirm fixed batch</h3>
        <p>{budName(state, confirmation.workerId)} · Desired {number(confirmation.batch.desiredStock)} {itemName(confirmation.batch.itemId)}</p>
        <p>Inventory {number(confirmation.batch.inventoryStock)} + Pending {number(confirmation.batch.pendingStock)} = Counted stock {number(confirmation.batch.countedStock)}</p>
        <p><strong>{number(confirmation.batch.cycles)} cycles → {number(confirmation.batch.expectedOutput)} {itemName(confirmation.batch.itemId)}</strong></p>
        {confirmation.batch.cycles === 0 ? <p>Stock already satisfies this request. Confirmation keeps current work.</p> : <>
          {confirmation.replacing && activityAssigned(confirmation.replacing)
            ? <p className="attention">Replaces {activityName(confirmation.replacing.order)} and {confirmation.replacing.queue.length} queued orders for {budName(state, confirmation.workerId)}. Unfinished cycle progress is discarded.</p>
            : <p>Starts a new assignment for {budName(state, confirmation.workerId)}.</p>}
          <p>Other workers and already-awarded pending output are kept. Inputs are consumed through ordinary completion.</p>
        </>}
        {changed && <p className="attention" role="alert">Stock or configured work changed. Refresh the preview before confirming.</p>}
        <button type="button" disabled={disabled || Boolean(preview.error)} onClick={confirmPreview}>Refresh preview</button>
      </section>}
      {order && <>
        <MaterialPlanner state={state} order={order} navigate={false} />
        <WorkerComparison state={state} orders={[order]} mode="plan" selectedId={workerId} onSelect={changeWorker} disabled={disabled} />
      </>}
      {preview.error && <p className="shortfall">Cannot replenish: {preview.error}</p>}
      {preview.activity?.status === 'blocked' && <p className="attention">Can start and wait: {preview.activity.stopReason}</p>}
      {failed && <p className="attention" role="alert">The batch was not confirmed. Review current stock and work, then refresh the preview. If the connection failed, close this dialog to use the existing command retry.</p>}
      <p className="muted">Save batch as plan opens a separate review of the current calculation for later use, without applying it.</p>
      <div className="row">
        {confirmation && <button type="submit" className="primary" disabled={disabled || changed || Boolean(preview.error) || failed}>{confirmation.batch.cycles === 0 ? 'Confirm no changes' : 'Confirm replenishment'}</button>}
        <button type="button" disabled={disabled || !batch || batch.cycles <= 0} onClick={() => {
          if (!disabled && batch && batch.cycles > 0) setSaving(structuredClone(batch))
        }}>Save batch as plan</button>
        <button type="button" disabled={disabled} onClick={close}>Cancel</button>
      </div>
    </form>}
  </Modal>
}
