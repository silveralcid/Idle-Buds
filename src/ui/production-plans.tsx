import { useState } from 'react'
import { MAX_PRODUCTION_PLANS, PRODUCTION_PLAN_NAME_MAX, TENDER_ID } from '../game/limits.ts'
import { authorProductionPlanReason, draftProductionPlanPreview, productionIntentSnapshot, productionOrderCount, productionPlanPreview, productionPlanSaveReason } from '../game/production-plans.ts'
import type { ProductionOrder, ProductionPlan } from '../game/types.ts'
import { activityName, budName, budOptionLabel, number } from './view-model.ts'
import { Modal } from './shared.tsx'
import { ProductionSetups } from './production-setups.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { WorkerComparison } from './worker-comparison.tsx'
import { ProductionOrderEditor } from './production-order-editor.tsx'
import { editableProductionOrders, newProductionOrder } from './production-model.ts'
import type { GamePanelProps } from './shared.tsx'

interface PlanDialog {
  kind: 'save' | 'rename' | 'apply' | 'clear'
  slot: number
  name: string
  workerId: string
}

function Orders({ orders, state }: { orders: ProductionOrder[]; state: GamePanelProps['state'] }) {
  return <ol className="stack tight">{orders.map((order, index) => {
    const count = productionOrderCount(order)
    return <li key={index}>{activityName(order)} · {count === null ? 'Continuously' : `${number(count)} ${count === 1 ? 'cycle' : 'cycles'}`}{order.kind === 'craft' && order.markMaker ? ' · Maker signature' : ''}<MaterialPlanner state={state} order={order} /></li>
  })}</ol>
}

export function ProductionPlans({ state, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'>) {
  const [worker, setWorker] = useState(TENDER_ID)
  const [dialog, setDialog] = useState<PlanDialog | null>(null)
  const [authoring, setAuthoring] = useState<{ slot: number; workerId: string } | null>(null)
  const workerId = worker
  const unavailable = worker !== TENDER_ID && !state.buds.some(bud => bud.id === worker)
  const saveReason = productionPlanSaveReason(state, workerId)
  const editing = dialog?.kind === 'save' || dialog?.kind === 'rename'
  const saved = dialog ? state.productionPlans?.[dialog.slot] : null
  const preview = dialog?.kind === 'apply' ? productionPlanPreview(state, dialog.slot, dialog.workerId) : undefined
  const replacing = dialog?.kind === 'apply' ? state.activities[dialog.workerId] : undefined
  const dialogSaveReason = dialog?.kind === 'save' ? productionPlanSaveReason(state, dialog.workerId) : undefined

  return <><section className="surface stack" aria-label="Production plans">
    <div className="spread"><h2>Production plans</h2><small>Reusable work for one worker</small></div>
    <p className="muted">Prepare or edit gathering and crafting plans while current work continues, or capture a worker’s configured orders. Save first, then apply separately to an eligible worker. Saved quantities restart from the beginning.</p>
    <label>Plan worker<select value={workerId} disabled={disabled} onChange={(event) => setWorker(event.target.value)}>
      <option value={TENDER_ID}>Tender</option>
      {unavailable && <option value={workerId} disabled>Unavailable worker</option>}
      {state.buds.map((bud) => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)}</option>)}
    </select></label>
    {saveReason ? <small className="muted">To capture current work: {saveReason}</small>
      : <small>Save from: {budName(state, workerId)} · {activityName(state.activities[workerId].order)}{state.activities[workerId].queue.length > 0 ? ` + ${state.activities[workerId].queue.length} queued` : ''}. Uses configured quantities, not quantities remaining.</small>}
    {Array.from({ length: MAX_PRODUCTION_PLANS }, (_, slot) => {
      const plan = state.productionPlans?.[slot]
      const result = plan ? productionPlanPreview(state, slot, workerId) : undefined
      const readable = plan && editableProductionOrders(plan.orders)
      const open = (kind: PlanDialog['kind']) => setDialog({ kind, slot, name: plan?.name ?? `Plan ${slot + 1}`, workerId })
      return <article className="surface subtle stack tight production-plan-slot" key={slot} aria-label={`Production plan ${slot + 1}`}>
        <h3>{plan?.name ?? `Slot ${slot + 1} · Empty`}</h3>
        {plan && readable && <Orders orders={plan.orders} state={state} />}
        {plan && readable && <WorkerComparison state={state} orders={plan.orders} mode="plan" selectedId={workerId} onSelect={setWorker} disabled={disabled} />}
        <div className="row">
          <button className="small" disabled={disabled} onClick={() => setAuthoring({ slot, workerId })}>{plan ? 'Edit plan' : 'Create plan'}</button>
          <button className="small" disabled={disabled || Boolean(saveReason)} onClick={() => open('save')}>{plan ? 'Replace saved plan' : 'Save current work'}</button>
          {plan && <>
            <button className="small" disabled={disabled} onClick={() => open('rename')}>Rename</button>
            <button className="small primary" disabled={disabled || Boolean(result?.error)} onClick={() => open('apply')}>Apply plan</button>
            <button className="small" disabled={disabled} onClick={() => open('clear')}>Delete</button>
          </>}
        </div>
        {result?.error && <small className="shortfall">Cannot apply to {budName(state, workerId)}: {result.error}</small>}
        {result?.activity?.status === 'blocked' && <small className="attention">Can apply and wait: {result.activity.stopReason}</small>}
      </article>
    })}
    {dialog && <Modal title={dialog.kind === 'apply' ? `Apply ${saved?.name ?? dialog.name}` : dialog.kind === 'clear' ? 'Delete production plan' : dialog.kind === 'save' ? 'Save production plan' : 'Rename production plan'} close={() => setDialog(null)}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault()
        const success = await run(dialog.kind === 'save' ? { type: 'saveProductionPlan', slot: dialog.slot, name: dialog.name, workerId: dialog.workerId }
          : dialog.kind === 'rename' ? { type: 'renameProductionPlan', slot: dialog.slot, name: dialog.name }
            : dialog.kind === 'apply' ? { type: 'applyProductionPlan', slot: dialog.slot, workerId: dialog.workerId }
              : { type: 'clearProductionPlan', slot: dialog.slot })
        if (success) setDialog(null)
      }}>
        {editing && <label>Plan name<input value={dialog.name} maxLength={PRODUCTION_PLAN_NAME_MAX} onChange={(event) => setDialog({ ...dialog, name: event.target.value })} /></label>}
        {dialog.kind === 'save' && <>
          <p>Saves {budName(state, dialog.workerId)}’s current order and queue with their original configured quantities. Work continues unchanged.</p>
          {saved && <p className="attention">Replaces the saved plan “{saved.name}”.</p>}
          {dialogSaveReason && <p className="shortfall">{dialogSaveReason}</p>}
        </>}
        {dialog.kind === 'apply' && <>
          <p>Worker: <strong>{budName(state, dialog.workerId)}</strong></p>
          {saved && <Orders orders={saved.orders} state={state} />}
          <p>{replacing ? `Replaces ${activityName(replacing.order)} and its ${replacing.queue.length} queued ${replacing.queue.length === 1 ? 'order' : 'orders'}. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'} Completed output and pending rewards are kept.</p>
          <p>All saved quantities start again. Missing inputs or full storage wait and resume automatically. Other workers are kept in place.</p>
          {preview?.error && <p className="shortfall">Cannot apply: {preview.error}</p>}
          {preview?.activity?.status === 'blocked' && <p className="attention">Will wait: {preview.activity.stopReason}</p>}
        </>}
        {dialog.kind === 'clear' && <p>Delete “{saved?.name ?? dialog.name}”? Current production continues unchanged.</p>}
        <div className="row">
          <button className="primary" type="submit" disabled={disabled || (editing && dialog.name.trim() === '') || Boolean(preview?.error) || Boolean(dialogSaveReason)}>{dialog.kind === 'apply' ? 'Confirm application' : dialog.kind === 'clear' ? 'Delete plan' : 'Save plan'}</button>
          <button type="button" disabled={disabled} onClick={() => setDialog(null)}>Cancel</button>
        </div>
      </form>
    </Modal>}
    {authoring && <PlanAuthoringDialog {...{ state, disabled, run }} slot={authoring.slot} initialWorkerId={authoring.workerId} close={() => setAuthoring(null)} />}
  </section><ProductionSetups state={state} disabled={disabled} run={run} /></>
}

function PlanAuthoringDialog({ state, disabled, run, slot, initialWorkerId, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; initialWorkerId: string; close: () => void
}) {
  // Capture both the slot and draft once. Progress polling must never replace local edits.
  const [expected] = useState(() => productionIntentSnapshot(state.productionPlans?.[slot] ?? null))
  const [wasSaved] = useState(() => Boolean(state.productionPlans?.[slot]))
  const [replacingUnreadable] = useState(() => Boolean(state.productionPlans?.[slot]) && !editableProductionOrders(state.productionPlans?.[slot]?.orders))
  const [plan, setPlan] = useState<ProductionPlan>(() => {
    const saved = state.productionPlans?.[slot]
    return { name: typeof saved?.name === 'string' ? saved.name : `Plan ${slot + 1}`, orders: saved && editableProductionOrders(saved.orders) ? structuredClone(saved.orders) : [newProductionOrder()] }
  })
  const [workerId, setWorkerId] = useState(initialWorkerId)
  const changed = expected !== productionIntentSnapshot(state.productionPlans?.[slot] ?? null)
  const reason = authorProductionPlanReason(plan)
  const preview = !reason ? draftProductionPlanPreview(state, plan, workerId) : undefined
  const unavailable = workerId !== TENDER_ID && !state.buds.some(bud => bud.id === workerId)
  return <Modal title={wasSaved ? 'Edit production plan' : 'Create production plan'} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (reason || changed) return
      if (await run({ type: 'authorProductionPlan', slot, plan, expected })) close()
    }}>
      <p>Save future work without changing any live assignment. Applying this plan is a separate action.</p>
      {replacingUnreadable && <p className="attention">The previous saved orders cannot be read. This draft starts with one new order. Saving replaces the unreadable saved plan.</p>}
      <label>Plan name<input required maxLength={PRODUCTION_PLAN_NAME_MAX} value={plan.name} disabled={disabled} onChange={event => setPlan({ ...plan, name: event.target.value })} /></label>
      <ProductionOrderEditor state={state} orders={plan.orders} onChange={orders => setPlan({ ...plan, orders })} disabled={disabled} />
      <section className="stack tight" aria-label="Application preview">
        <h3>Application preview</h3>
        <label>Preview worker<select value={workerId} disabled={disabled} onChange={event => setWorkerId(event.target.value)}>
          <option value={TENDER_ID}>Tender</option>
          {unavailable && <option value={workerId} disabled>Unavailable worker</option>}
          {state.buds.map(bud => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)}</option>)}
        </select></label>
        {!reason && <WorkerComparison state={state} orders={plan.orders} mode="plan" selectedId={workerId} onSelect={setWorkerId} disabled={disabled} />}
        {preview?.error && <p className="attention">Cannot apply now: {preview.error} You can still save this plan.</p>}
        {preview?.activity && <p className={preview.activity.status === 'blocked' ? 'attention' : 'muted'}>{preview.activity.status === 'blocked' ? `Can apply and wait: ${preview.activity.stopReason}` : 'Eligible to apply now.'} Saving keeps current work running.</p>}
      </section>
      {reason && <p className="shortfall">Cannot save: {reason}</p>}
      {changed && <p className="shortfall" role="alert">This saved plan changed since the editor opened. Your draft is still here. Cancel and reopen the slot to edit the current version.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || Boolean(reason) || changed}>Save plan</button>
        <button type="button" disabled={disabled} onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
