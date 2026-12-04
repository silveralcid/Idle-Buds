import { useState } from 'react'
import { MAX_PRODUCTION_PLANS, MAX_QUEUE, PRODUCTION_INTENT_SNAPSHOT_MAX, PRODUCTION_PLAN_NAME_MAX, TENDER_ID } from '../game/limits.ts'
import { authorProductionPlanReason, draftProductionPlanPreview, productionIntentSnapshot, productionOrderCount, productionPlanApplySnapshot, productionPlanDeletionSnapshot, productionPlanPreview, productionPlanQueuePreview, productionPlanQueueSnapshot, productionPlanSaveReason } from '../game/production-plans.ts'
import type { ActivityOrder, ProductionPlan } from '../game/types.ts'
import { activityName, budName, budOptionLabel, number } from './view-model.ts'
import { Modal } from './shared.tsx'
import { ProductionSetups } from './production-setups.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { WorkerComparison } from './worker-comparison.tsx'
import { ProductionOrderEditor } from './production-order-editor.tsx'
import { editableProductionOrders, newProductionOrder } from './production-model.ts'
import type { GamePanelProps } from './shared.tsx'

interface PlanDialog {
  kind: 'save' | 'rename'
  slot: number
  name: string
  workerId: string
}

function Orders({ orders, state }: { orders: ActivityOrder[]; state: GamePanelProps['state'] }) {
  return <ol className="stack tight">{orders.map((order, index) => {
    const count = order.kind === 'battle' ? order.count ?? null : productionOrderCount(order)
    return <li key={index}>{activityName(order)} · {count === null ? 'Continuously' : `${number(count)} ${count === 1 ? 'cycle' : 'cycles'}`}{order.kind === 'craft' && order.markMaker ? ' · Maker signature' : ''}{order.kind !== 'battle' && <MaterialPlanner state={state} order={order} />}</li>
  })}</ol>
}

export function ProductionPlans({ state, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'>) {
  const [worker, setWorker] = useState(TENDER_ID)
  const [dialog, setDialog] = useState<PlanDialog | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [authoring, setAuthoring] = useState<{ slot: number; workerId: string } | null>(null)
  const [applying, setApplying] = useState<{ slot: number; workerId: string; name: string } | null>(null)
  const [queueing, setQueueing] = useState<{ slot: number; workerId: string; name: string } | null>(null)
  const workerId = worker
  const unavailable = worker !== TENDER_ID && !state.buds.some(bud => bud.id === worker)
  const saveReason = productionPlanSaveReason(state, workerId)
  const editing = dialog?.kind === 'save' || dialog?.kind === 'rename'
  const saved = dialog ? state.productionPlans?.[dialog.slot] : null
  const dialogSaveReason = dialog?.kind === 'save' ? productionPlanSaveReason(state, dialog.workerId) : undefined

  return <><section className="surface stack" aria-label="Production plans">
    <div className="spread"><h2>Production plans</h2><small>Reusable work for one worker</small></div>
    <p className="muted">Prepare or edit gathering and crafting plans while current work continues, or capture a worker’s configured orders. Apply a saved plan to replace work, or queue a finite plan after existing finite work. Saved orders use their full configured quantities; queueing keeps current progress.</p>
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
      const queueResult = plan ? productionPlanQueuePreview(state, slot, workerId) : undefined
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
            <button className="small primary" disabled={disabled || Boolean(result?.error)} onClick={() => setApplying({ slot, workerId, name: plan.name })}>Apply plan</button>
            <button className="small" disabled={disabled || !queueResult?.expected || Boolean(queueResult.error)} onClick={() => setQueueing({ slot, workerId, name: plan.name })}>Queue plan</button>
            <button className="small" disabled={disabled} onClick={() => setDeleting(slot)}>Delete</button>
          </>}
        </div>
        {result?.error && <small className="shortfall">Cannot apply to {budName(state, workerId)}: {result.error}</small>}
        {result?.activity?.status === 'blocked' && <small className="attention">Can apply and wait: {result.activity.stopReason}</small>}
        {queueResult?.error && <small className="shortfall">Cannot queue to {budName(state, workerId)}: {queueResult.error}</small>}
      </article>
    })}
    {dialog && <Modal title={dialog.kind === 'save' ? 'Save production plan' : 'Rename production plan'} close={() => setDialog(null)}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault()
        const success = await run(dialog.kind === 'save' ? { type: 'saveProductionPlan', slot: dialog.slot, name: dialog.name, workerId: dialog.workerId }
          : { type: 'renameProductionPlan', slot: dialog.slot, name: dialog.name })
        if (success) setDialog(null)
      }}>
        {editing && <label>Plan name<input value={dialog.name} maxLength={PRODUCTION_PLAN_NAME_MAX} onChange={(event) => setDialog({ ...dialog, name: event.target.value })} /></label>}
        {dialog.kind === 'save' && <>
          <p>Saves {budName(state, dialog.workerId)}’s current order and queue with their original configured quantities. Work continues unchanged.</p>
          {saved && <p className="attention">Replaces the saved plan “{saved.name}”.</p>}
          {dialogSaveReason && <p className="shortfall">{dialogSaveReason}</p>}
        </>}
        <div className="row">
          <button className="primary" type="submit" disabled={disabled || (editing && dialog.name.trim() === '') || Boolean(dialogSaveReason)}>Save plan</button>
          <button type="button" disabled={disabled} onClick={() => setDialog(null)}>Cancel</button>
        </div>
      </form>
    </Modal>}
    {deleting !== null && <DeletePlanDialog {...{ state, disabled, run }} slot={deleting} close={() => setDeleting(null)} />}
    {authoring && <PlanAuthoringDialog {...{ state, disabled, run }} slot={authoring.slot} initialWorkerId={authoring.workerId} close={() => setAuthoring(null)} />}
    {applying && <ApplyPlanDialog {...{ state, disabled, run }} slot={applying.slot} workerId={applying.workerId} initialName={applying.name} close={() => setApplying(null)} />}
    {queueing && <QueuePlanDialog {...{ state, disabled, run }} slot={queueing.slot} workerId={queueing.workerId} initialName={queueing.name} close={() => setQueueing(null)} />}
  </section><ProductionSetups state={state} disabled={disabled} run={run} /></>
}

function DeletePlanDialog({ state, disabled, run, slot, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; close: () => void
}) {
  const capture = () => ({ source: structuredClone(state.productionPlans?.[slot] ?? null), expected: productionPlanDeletionSnapshot(state, slot) })
  const [review, setReview] = useState(capture)
  const [failed, setFailed] = useState(false)
  const changed = review.expected !== productionPlanDeletionSnapshot(state, slot)
  const tooLarge = review.expected.length > PRODUCTION_INTENT_SNAPSHOT_MAX
  const name = typeof review.source?.name === 'string' ? review.source.name : `Plan ${slot + 1}`
  return <Modal title="Delete production plan" close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || failed || tooLarge || !review.source) return
      if (await run({ type: 'clearProductionPlan', slot, expected: review.expected })) close()
      else setFailed(true)
    }}>
      <p>Delete “{name}” from slot {slot + 1}? Current production continues unchanged.</p>
      {review.source && editableProductionOrders(review.source.orders)
        ? <section className="stack tight" aria-label="Saved plan to delete"><Orders orders={review.source.orders} state={state} /></section>
        : <p>{review.source ? `This saved plan contains unavailable orders.${tooLarge ? '' : ' You can still delete the saved slot.'}` : 'This saved plan slot is empty.'}</p>}
      {tooLarge && <p className="attention" role="alert">This saved plan is too large to review for deletion. Replace the saved slot with a current work capture before deleting.</p>}
      {(changed || failed) && <p className="attention" role="alert">{changed
        ? 'This saved plan changed. Refresh the review before deleting.'
        : 'Deletion was not confirmed. Refresh the review before deleting again.'}
        {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={disabled || changed || failed || tooLarge || !review.source}>Delete plan</button>
        <button type="button" disabled={disabled} onClick={() => { setReview(capture()); setFailed(false) }}>Refresh review</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}

function ApplyPlanDialog({ state, disabled, run, slot, workerId, initialName, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; workerId: string; initialName: string; close: () => void
}) {
  const capture = () => {
    const plan = state.productionPlans?.[slot]
    return {
      plan: plan && editableProductionOrders(plan.orders) ? structuredClone(plan) : undefined,
      current: structuredClone(state.activities[workerId]), expected: productionPlanApplySnapshot(state, slot, workerId),
      workerName: budName(state, workerId),
    }
  }
  const [review, setReview] = useState(capture)
  const [failed, setFailed] = useState(false)
  const changed = review.expected !== productionPlanApplySnapshot(state, slot, workerId)
  const preview = !changed ? productionPlanPreview(state, slot, workerId) : undefined

  return <Modal title={`Apply ${review.plan?.name ?? initialName}`} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || failed || !review.plan || !preview?.activity) return
      if (await run({ type: 'applyProductionPlan', slot, workerId, expected: review.expected })) close()
      else setFailed(true)
    }}>
      <p>Worker: <strong>{review.workerName}</strong></p>
      <section className="stack tight" aria-label="Saved orders to apply">
        <h3>Saved orders to apply</h3>
        {review.plan ? <Orders orders={review.plan.orders} state={state} /> : <p>The saved plan is unavailable.</p>}
      </section>
      <section className="surface subtle stack tight" aria-label="Current work to replace">
        <h3>Current work to replace</h3>
        {review.current && <Orders orders={[review.current.order, ...review.current.queue]} state={state} />}
        <p>{review.current ? `Replaces ${activityName(review.current.order)} and its ${review.current.queue.length} queued ${review.current.queue.length === 1 ? 'order' : 'orders'}. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'} Completed output and pending rewards are kept.</p>
      </section>
      <p>All saved quantities start again. Missing inputs or full storage wait and resume automatically. Other workers are kept in place.</p>
      {preview?.error && <p className="shortfall">Cannot apply: {preview.error}</p>}
      {preview?.activity?.status === 'blocked' && <p className="attention">Will wait: {preview.activity.stopReason}</p>}
      {(changed || failed) && <p className="attention" role="alert">{changed
        ? 'The saved plan or configured work changed. Refresh the review before confirming.'
        : 'Application was not confirmed. Refresh the review before confirming again.'}
        {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={disabled || changed || failed || !review.plan || !preview?.activity}>Confirm application</button>
        <button type="button" disabled={disabled} onClick={() => { setReview(capture()); setFailed(false) }}>Refresh review</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}

function QueuePlanDialog({ state, disabled, run, slot, workerId, initialName, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; workerId: string; initialName: string; close: () => void
}) {
  const capture = () => ({ ...productionPlanQueuePreview(state, slot, workerId), current: structuredClone(state.activities[workerId]) })
  const [review, setReview] = useState(capture)
  const [failed, setFailed] = useState(false)
  const changed = review.expected !== undefined && review.expected !== productionPlanQueueSnapshot(state, slot, workerId)
  const error = review.error ?? productionPlanQueuePreview(state, slot, workerId).error
  const existing = review.current?.queue ?? []
  const appended = review.plan?.orders ?? []
  const total = existing.length + appended.length

  return <Modal title={`Queue ${review.plan?.name ?? initialName}`} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || error || failed || !review.expected) return
      if (await run({ type: 'queueProductionPlan', slot, workerId, expected: review.expected })) close()
      else setFailed(true)
    }}>
      <p>Worker: <strong>{budName(state, workerId)}</strong></p>
      <p>Append this saved plan after the existing queue. Current cycle progress, remaining quantities and earned output are kept. Paused work stays paused; queueing never starts or resumes it.</p>
      <section className="surface subtle stack tight" aria-label="Current work kept">
        <h3>Current work kept</h3>
        {review.current ? <Orders orders={[review.current.order]} state={state} /> : <p>No current work to queue after.</p>}
        <small className="muted">Shows the configured order at review. Its elapsed progress and remaining count are preserved.</small>
      </section>
      <section className="stack tight" aria-label="Existing queued orders">
        <h3>Existing queued orders</h3>
        {existing.length ? <Orders orders={existing} state={state} /> : <p>No waiting orders.</p>}
      </section>
      <section className="stack tight" aria-label="Saved orders to append">
        <h3>Saved orders to append</h3>
        {review.plan ? <Orders orders={appended} state={state} /> : <p>The saved plan is unavailable.</p>}
      </section>
      <section className="surface subtle stack tight" aria-label="Resulting queued orders">
        <h3>Queue after confirmation</h3>
        <p>{number(existing.length)} existing + {number(appended.length)} saved = {number(total)} of {MAX_QUEUE} waiting slots.</p>
        <p>The existing orders stay first, followed by all saved orders in the sequence shown. Other workers and saved plans are unchanged.</p>
      </section>
      <p className="muted">Missing materials, protected stock or full storage can make later work wait under ordinary production rules. No materials are reserved. Each material preview stands alone.</p>
      {error && <p className="shortfall">Cannot queue: {error}</p>}
      {(changed || failed) && <p className="attention" role="alert">{changed
        ? 'The saved plan or configured work changed. Refresh the queue preview before confirming.'
        : 'Queueing was not confirmed. Review current work and refresh the queue preview before confirming again.'}
        {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={disabled || changed || Boolean(error) || failed || !review.expected}>Confirm queueing</button>
        <button type="button" disabled={disabled} onClick={() => { setReview(capture()); setFailed(false) }}>Refresh queue preview</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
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
