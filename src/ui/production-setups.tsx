import { useState } from 'react'
import { MAX_PRODUCTION_PLANS, MAX_PRODUCTION_SETUPS, MAX_QUEUE, MAX_SETUP_WORKERS, PRODUCTION_INTENT_SNAPSHOT_MAX, PRODUCTION_PLAN_NAME_MAX, TENDER_ID } from '../game/limits.ts'
import { authorProductionPlanReason, productionIntentSnapshot, productionOrderCount, productionPlanSaveReason } from '../game/production-plans.ts'
import { authorProductionSetupReason, draftProductionSetupPreview, inspectProductionSetup, productionSetupApplySnapshot, productionSetupDeletionSnapshot, productionSetupPreview, productionSetupQueuePreview, productionSetupQueueSnapshot, productionSetupSaveReason } from '../game/production-setups.ts'
import type { ActivityOrder, ProductionOrder, ProductionPlan, ProductionSetup } from '../game/types.ts'
import { activityName, budName, budOptionLabel, number } from './view-model.ts'
import { Modal, type GamePanelProps } from './shared.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { ProductionOrderEditor } from './production-order-editor.tsx'
import { editableProductionOrders, newProductionOrder } from './production-model.ts'
import { WorkerComparison } from './worker-comparison.tsx'

interface SetupDialog {
  kind: 'save' | 'rename'
  slot: number
  name: string
  workerIds: string[]
}

function SetupOrders({ orders, state }: { orders: ActivityOrder[]; state?: GamePanelProps['state'] }) {
  return <ol className="stack tight">{orders.map((order, index) => {
    const count = order.kind === 'battle' ? order.count ?? null : productionOrderCount(order)
    return <li key={index}>{activityName(order)} · {count === null ? 'Continuously' : `${number(count)} ${count === 1 ? 'cycle' : 'cycles'}`}{order.kind === 'craft' && order.markMaker ? ' · Maker signature' : ''}{state && order.kind !== 'battle' && <MaterialPlanner state={state} order={order} />}</li>
  })}</ol>
}

function SavedPlanCopy({ state, entry, disabled, onCopy }: Pick<GamePanelProps, 'state' | 'disabled'> & {
  entry: number; onCopy: (orders: ProductionOrder[]) => void
}) {
  const [review, setReview] = useState<{ slot: number; snapshot: string; plan: ProductionPlan | null } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const inspect = (slot: number) => {
    const plan = state.productionPlans?.[slot] ?? null
    setReview({ slot, snapshot: productionIntentSnapshot(plan), plan: structuredClone(plan) })
    setCopied(null)
  }
  const reason = review ? review.plan ? authorProductionPlanReason(review.plan) : 'This saved plan slot is empty.' : undefined
  const changed = Boolean(review && review.snapshot !== productionIntentSnapshot(state.productionPlans?.[review.slot] ?? null))
  return <details>
    <summary>Copy a saved plan</summary>
    <div className="stack tight">
      <label>Saved plan for entry {entry}<select value={review ? String(review.slot) : ''} disabled={disabled} onChange={event => {
        if (event.target.value === '') { setReview(null); setCopied(null) }
        else inspect(Number(event.target.value))
      }}>
        <option value="">Choose a saved plan</option>
        {Array.from({ length: MAX_PRODUCTION_PLANS }, (_, slot) => {
          const plan = state.productionPlans?.[slot]
          return <option key={slot} value={slot}>Plan slot {slot + 1} · {typeof plan?.name === 'string' ? plan.name : plan ? 'Unavailable saved plan' : 'Empty'}</option>
        })}
      </select></label>
      {review && <section className="stack tight" aria-label={`Saved plan preview for entry ${entry}`}>
        {review.plan && !reason && <><strong>{review.plan.name}</strong><SetupOrders orders={review.plan.orders} /></>}
        <p>Copying replaces only this entry’s draft orders. Its worker mapping stays the same. Save the setup, then apply it separately.</p>
        {reason && <p className="shortfall">Cannot copy: {reason}</p>}
        {changed && <p className="shortfall" role="alert">This saved plan changed since you reviewed it. Refresh the saved plan before copying.</p>}
        <div className="row">
          <button type="button" className="small" disabled={disabled || Boolean(reason) || changed} onClick={() => {
            if (!review.plan || reason || changed || disabled) return
            onCopy(structuredClone(review.plan.orders))
            setCopied(review.plan.name)
            setReview(null)
          }}>Copy plan orders</button>
          {changed && <button type="button" className="small" disabled={disabled} onClick={() => inspect(review.slot)}>Refresh saved plan</button>}
        </div>
      </section>}
      {copied && <output>Plan orders copied from {copied}. This draft is independent of the saved plan; editing either one leaves the other unchanged.</output>}
    </div>
  </details>
}

export function ProductionSetups({ state, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'>) {
  const [workerIds, setWorkerIds] = useState<string[]>([])
  const [dialog, setDialog] = useState<SetupDialog | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [authoring, setAuthoring] = useState<number | null>(null)
  const [applying, setApplying] = useState<{ slot: number; name: string } | null>(null)
  const [queueing, setQueueing] = useState<{ slot: number; name: string } | null>(null)
  const available = [{ id: TENDER_ID, label: 'Tender' }, ...state.buds.map(bud => ({ id: bud.id, label: budOptionLabel(state, bud) }))]
  const configured = available.filter(worker => Object.hasOwn(state.activities, worker.id) || workerIds.includes(worker.id))
  const missing = workerIds.filter(id => !available.some(worker => worker.id === id))
  const saveReason = productionSetupSaveReason(state, workerIds)
  const inspection = dialog ? inspectProductionSetup(state, dialog.slot) : undefined
  const saved = inspection?.setup
  const dialogSaveReason = dialog?.kind === 'save' ? productionSetupSaveReason(state, dialog.workerIds) : undefined
  const editing = dialog?.kind === 'save' || dialog?.kind === 'rename'

  return <section className="surface stack" aria-label="Production setups">
    <div className="spread"><h2>Production setups</h2><small>Reusable work for several workers</small></div>
    <p className="muted">Prepare up to three named setups with 1–{MAX_SETUP_WORKERS} workers, or capture their current work. Edit orders, copy a saved plan into an entry and choose worker mappings without changing live production. Save first, then apply to replace work or queue finite entries after existing work.</p>
    <details><summary>Choose workers to save ({workerIds.length}/{MAX_SETUP_WORKERS})</summary>
      <div className="stack tight">
        {!configured.length && !missing.length && <p>Configure gathering or crafting before saving a setup.</p>}
        {configured.map(worker => {
          const selected = workerIds.includes(worker.id)
          const reason = productionPlanSaveReason(state, worker.id)
          return <label className="check" key={worker.id}><input type="checkbox" checked={selected}
            disabled={disabled || (!selected && (Boolean(reason) || workerIds.length >= MAX_SETUP_WORKERS))}
            onChange={() => setWorkerIds(current => selected ? current.filter(id => id !== worker.id) : [...current, worker.id])} />
            {worker.label}{state.activities[worker.id] && ` · ${activityName(state.activities[worker.id].order)}`}{reason && ` · ${reason}`}
          </label>
        })}
        {missing.map(id => <label className="check" key={id}><input type="checkbox" checked disabled={disabled}
          onChange={() => setWorkerIds(current => current.filter(worker => worker !== id))} />Unavailable worker · {id}. Remove this selection.</label>)}
      </div>
    </details>
    {saveReason && <small className="muted">To capture current work: {saveReason}</small>}
    {Array.from({ length: MAX_PRODUCTION_SETUPS }, (_, slot) => {
      const exists = Boolean(state.productionSetups?.[slot])
      const current = exists ? inspectProductionSetup(state, slot) : undefined
      const setup = current?.setup
      const open = (kind: SetupDialog['kind']) => setDialog({ kind, slot, name: setup?.name ?? `Setup ${slot + 1}`,
        workerIds: kind === 'save' ? [...workerIds] : setup?.workers.map(worker => worker.workerId) ?? [] })
      return <article className="surface subtle stack tight" aria-label={`Production setup ${slot + 1}`} key={slot}>
        <h3>{setup?.name ?? (exists ? 'Unavailable saved setup' : `Setup slot ${slot + 1} · Empty`)}</h3>
        {setup?.workers.map((worker, index) => <div className="stack tight" key={index}>
          <strong>Entry {index + 1} · {available.find(entry => entry.id === worker.workerId)?.label ?? `Unavailable worker · ${worker.workerId}`}</strong>
          <SetupOrders orders={worker.orders} state={state} />
        </div>)}
        {current?.error && <p className="shortfall">{current.error} Replace or delete this saved setup.</p>}
        <div className="row">
          <button className="small" disabled={disabled} onClick={() => setAuthoring(slot)}>{exists ? 'Edit setup' : 'Create setup'}</button>
          <button className="small" disabled={disabled || Boolean(saveReason)} onClick={() => open('save')}>{exists ? 'Replace saved setup' : 'Save selected work'}</button>
          {exists && <>
            <button className="small" disabled={disabled || !setup} onClick={() => open('rename')}>Rename setup</button>
            <button className="small primary" disabled={disabled || !setup} onClick={() => setApplying({ slot, name: setup?.name ?? `Setup ${slot + 1}` })}>Apply setup</button>
            <button className="small" disabled={disabled || !setup} onClick={() => setQueueing({ slot, name: setup?.name ?? `Setup ${slot + 1}` })}>Queue setup</button>
            <button className="small" disabled={disabled} onClick={() => setDeleting(slot)}>Delete setup</button>
          </>}
        </div>
      </article>
    })}
    {dialog && <Modal title={dialog.kind === 'save' ? 'Save production setup' : 'Rename production setup'} close={() => setDialog(null)}>
      <form className="stack" onSubmit={async event => {
        event.preventDefault()
        const success = await run(dialog.kind === 'save' ? { type: 'saveProductionSetup', slot: dialog.slot, name: dialog.name, workerIds: dialog.workerIds }
          : { type: 'renameProductionSetup', slot: dialog.slot, name: dialog.name })
        if (success) setDialog(null)
      }}>
        {editing && <label>Setup name<input value={dialog.name} maxLength={PRODUCTION_PLAN_NAME_MAX} onChange={event => setDialog({ ...dialog, name: event.target.value })} /></label>}
        {dialog.kind === 'save' && <>
          <p>Save current production from: {dialog.workerIds.map(id => budName(state, id)).join(', ')}.</p>
          <p>Configured counts and maker signatures are saved. Work continues unchanged; earlier completed orders, partial progress and pending rewards are not copied into the setup.</p>
          {state.productionSetups?.[dialog.slot] && <p className="attention">This replaces the saved setup in slot {dialog.slot + 1}.</p>}
          {dialogSaveReason && <p className="shortfall">{dialogSaveReason}</p>}
        </>}
        <div className="row">
          <button className="primary" type="submit" disabled={disabled || (editing && !dialog.name.trim()) || Boolean(dialogSaveReason)
            || (dialog.kind === 'rename' && !saved)}>Save setup</button>
          <button type="button" disabled={disabled} onClick={() => setDialog(null)}>Cancel</button>
        </div>
      </form>
    </Modal>}
    {deleting !== null && <DeleteSetupDialog {...{ state, disabled, run }} slot={deleting} close={() => setDeleting(null)} />}
    {authoring !== null && <SetupAuthoringDialog {...{ state, disabled, run }} slot={authoring} close={() => setAuthoring(null)} />}
    {applying && <ApplySetupDialog {...{ state, disabled, run }} slot={applying.slot} initialName={applying.name} close={() => setApplying(null)} />}
    {queueing && <QueueSetupDialog {...{ state, disabled, run }} slot={queueing.slot} initialName={queueing.name} close={() => setQueueing(null)} />}
  </section>
}

function DeleteSetupDialog({ state, disabled, run, slot, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; close: () => void
}) {
  const capture = () => ({ source: structuredClone(state.productionSetups?.[slot] ?? null),
    setup: structuredClone(inspectProductionSetup(state, slot).setup), expected: productionSetupDeletionSnapshot(state, slot) })
  const [review, setReview] = useState(capture)
  const [failed, setFailed] = useState(false)
  const changed = review.expected !== productionSetupDeletionSnapshot(state, slot)
  const tooLarge = review.expected.length > PRODUCTION_INTENT_SNAPSHOT_MAX
  const name = typeof review.source?.name === 'string' ? review.source.name : `Setup ${slot + 1}`
  return <Modal title="Delete production setup" close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || failed || tooLarge || !review.source) return
      if (await run({ type: 'clearProductionSetup', slot, expected: review.expected })) close()
      else setFailed(true)
    }}>
      <p>Delete “{name}” from slot {slot + 1}? Current production and individual plans continue unchanged.</p>
      {review.setup ? <section className="stack tight" aria-label="Saved setup to delete">
        {review.setup.workers.map((worker, index) => <div className="stack tight" key={index}>
          <strong>Entry {index + 1} · {budName(state, worker.workerId)}</strong>
          <SetupOrders orders={worker.orders} state={state} />
        </div>)}
      </section> : <p>{review.source ? `This saved setup contains unavailable entries.${tooLarge ? '' : ' You can still delete the saved slot.'}` : 'This saved setup slot is empty.'}</p>}
      {tooLarge && <p className="attention" role="alert">This saved setup is too large to review for deletion. Replace the saved slot with a current work capture before deleting.</p>}
      {(changed || failed) && <p className="attention" role="alert">{changed
        ? 'This saved setup changed. Refresh the review before deleting.'
        : 'Deletion was not confirmed. Refresh the review before deleting again.'}
        {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={disabled || changed || failed || tooLarge || !review.source}>Confirm setup deletion</button>
        <button type="button" disabled={disabled} onClick={() => { setReview(capture()); setFailed(false) }}>Refresh review</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}

function ApplySetupDialog({ state, disabled, run, slot, initialName, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; initialName: string; close: () => void
}) {
  const capture = (ids: string[]) => ({
    setup: structuredClone(inspectProductionSetup(state, slot).setup), workerIds: [...ids],
    expected: productionSetupApplySnapshot(state, slot, ids), current: ids.map(id => structuredClone(state.activities[id])),
    workerNames: ids.map(id => id ? budName(state, id) : 'No worker selected'),
  })
  const [review, setReview] = useState(() => capture(inspectProductionSetup(state, slot).setup?.workers.map(worker => worker.workerId) ?? []))
  const [workerIds, setWorkerIds] = useState(() => [...review.workerIds])
  const [mappingChanged, setMappingChanged] = useState(false)
  const [failed, setFailed] = useState(false)
  const available = [{ id: TENDER_ID, label: 'Tender' }, ...state.buds.map(bud => ({ id: bud.id, label: budOptionLabel(state, bud) }))]
  const changed = review.expected !== productionSetupApplySnapshot(state, slot, review.workerIds)
  const preview = !changed ? productionSetupPreview(state, slot, review.workerIds) : undefined

  function refresh() {
    const source = inspectProductionSetup(state, slot).setup
    // Keep explicit choices attached to source entries when those entries are reordered.
    const ids = source?.workers.map(worker => {
      const previous = review.setup?.workers.findIndex(entry => entry.workerId === worker.workerId) ?? -1
      return previous >= 0 ? workerIds[previous] ?? '' : ''
    }) ?? []
    setWorkerIds(ids)
    setReview(capture(ids))
    setMappingChanged(false)
    setFailed(false)
  }

  return <Modal title={`Apply setup: ${review.setup?.name ?? initialName}`} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || mappingChanged || failed || !review.setup || !preview?.activities) return
      if (await run({ type: 'applyProductionSetup', slot, workerIds: [...review.workerIds], expected: review.expected })) close()
      else setFailed(true)
    }}>
      <p>Choose each worker, then refresh to review the complete setup before confirming. A mapping change keeps the previous reviewed orders and work visible until you refresh.</p>
      {review.setup?.workers.map((entry, index) => {
        const id = workerIds[index] ?? ''
        const known = available.some(worker => worker.id === id)
        const reviewedId = review.workerIds[index] ?? ''
        const current = review.current[index]
        const next = preview?.activities?.[reviewedId]
        return <article className="surface subtle stack tight" aria-label={`Setup entry ${index + 1}`} key={index}>
          <h3>Entry {index + 1}</h3>
          <section className="stack tight" aria-label={`Saved orders to apply for entry ${index + 1}`}>
            <h4>Saved orders to apply</h4>
            <SetupOrders orders={entry.orders} />
          </section>
          <label>Worker for entry {index + 1}<select value={id} disabled={disabled} onChange={event => {
            setWorkerIds(workerIds.map((workerId, at) => at === index ? event.target.value : workerId))
            setMappingChanged(true)
          }}>
            {!known && <option value={id} disabled>{id ? `Unavailable worker · ${id}` : 'Choose a worker'}</option>}
            {available.map(worker => <option key={worker.id} value={worker.id}>{worker.label}</option>)}
          </select></label>
          <p>Reviewed worker: <strong>{review.workerNames[index]}</strong></p>
          <section className="stack tight" aria-label={`Current work to replace for entry ${index + 1}`}>
            <h4>Current work to replace</h4>
            {current && <SetupOrders orders={[current.order, ...current.queue]} />}
            <p>{current ? `Replaces ${activityName(current.order)} and ${current.queue.length} queued orders for ${review.workerNames[index]}. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'}</p>
          </section>
          {next?.status === 'blocked' && <p className="attention">Will wait: {next.stopReason}</p>}
        </article>
      })}
      {!review.setup && <p>The saved setup is unavailable. Restore or edit it before applying.</p>}
      <p>Every selected entry must be valid before any work is replaced. All configured counts restart. Other workers, individual plans and completed output are kept. Missing inputs or full storage use the normal waiting and recovery rules.</p>
      {preview?.error && <p className="shortfall">Cannot apply: {preview.error}</p>}
      {(changed || mappingChanged || failed) && <p className="attention" role="alert">{changed
        ? 'The saved setup or configured work changed. Refresh the review before confirming.'
        : mappingChanged ? 'Worker mappings changed. Refresh the review before confirming.'
          : 'Setup application was not confirmed. Refresh the review before confirming again.'}
        {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={disabled || changed || mappingChanged || failed || !review.setup || !preview?.activities}>Confirm setup application</button>
        <button type="button" disabled={disabled} onClick={refresh}>Refresh review</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}

function QueueSetupDialog({ state, disabled, run, slot, initialName, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; initialName: string; close: () => void
}) {
  const capture = (ids: string[]) => ({
    ...productionSetupQueuePreview(state, slot, ids), workerIds: [...ids],
    snapshot: productionSetupQueueSnapshot(state, slot, ids), current: ids.map(id => structuredClone(state.activities[id])),
  })
  const [review, setReview] = useState(() => capture(inspectProductionSetup(state, slot).setup?.workers.map(worker => worker.workerId) ?? []))
  const [workerIds, setWorkerIds] = useState(() => [...review.workerIds])
  const [mappingChanged, setMappingChanged] = useState(false)
  const [failed, setFailed] = useState(false)
  const available = [{ id: TENDER_ID, label: 'Tender' }, ...state.buds.map(bud => ({ id: bud.id, label: budOptionLabel(state, bud) }))]
  const changed = review.snapshot !== productionSetupQueueSnapshot(state, slot, review.workerIds)
  const error = review.error ?? productionSetupQueuePreview(state, slot, review.workerIds).error

  function refresh() {
    const source = inspectProductionSetup(state, slot).setup
    // Keep explicit mappings with their source entries; a new entry needs a new choice.
    const ids = source?.workers.map(worker => {
      const previous = review.setup?.workers.findIndex(entry => entry.workerId === worker.workerId) ?? -1
      return previous >= 0 ? workerIds[previous] ?? '' : ''
    }) ?? []
    setWorkerIds(ids)
    setReview(capture(ids))
    setMappingChanged(false)
    setFailed(false)
  }

  return <Modal title={`Queue setup: ${review.setup?.name ?? initialName}`} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || changed || mappingChanged || error || failed || !review.expected) return
      if (await run({ type: 'queueProductionSetup', slot, workerIds: review.workerIds, expected: review.expected })) close()
      else setFailed(true)
    }}>
      <p>Append every saved entry to its explicitly mapped worker’s queue together. Current cycle progress, remaining quantities and earned output are kept. Paused work stays paused; queueing never starts or resumes it.</p>
      <p>Choose each worker, then refresh to review the complete setup before confirming. A mapping change keeps the previous reviewed orders visible until you refresh.</p>
      {review.setup?.workers.map((entry, index) => {
        const id = workerIds[index] ?? ''
        const known = available.some(worker => worker.id === id)
        const reviewedId = review.workerIds[index] ?? ''
        const current = review.current[index]
        const existing = current?.queue ?? []
        return <article className="surface subtle stack tight" aria-label={`Queued setup entry ${index + 1}`} key={index}>
          <h3>Entry {index + 1}</h3>
          <label>Queue worker for entry {index + 1}<select value={id} disabled={disabled} onChange={event => {
            setWorkerIds(workerIds.map((workerId, at) => at === index ? event.target.value : workerId))
            setMappingChanged(true)
          }}>
            {!known && <option value={id} disabled>{id ? `Unavailable worker · ${id}` : 'Choose a worker'}</option>}
            {available.map(worker => <option key={worker.id} value={worker.id}>{worker.label}</option>)}
          </select></label>
          <p>Reviewed worker: <strong>{reviewedId ? available.find(worker => worker.id === reviewedId)?.label ?? `Unavailable worker · ${reviewedId}` : 'No worker selected'}</strong></p>
          <section className="stack tight" aria-label={`Current work kept for entry ${index + 1}`}>
            <h4>Current work kept</h4>
            {current ? <SetupOrders orders={[current.order]} state={state} /> : <p>No current work to queue after.</p>}
            <small className="muted">Shows the configured order at review. Its elapsed progress and remaining count are preserved.</small>
          </section>
          <section className="stack tight" aria-label={`Existing queued orders for entry ${index + 1}`}>
            <h4>Existing queued orders</h4>
            {existing.length ? <SetupOrders orders={existing} state={state} /> : <p>No waiting orders.</p>}
          </section>
          <section className="stack tight" aria-label={`Saved orders to append for entry ${index + 1}`}>
            <h4>Saved orders to append</h4>
            <SetupOrders orders={entry.orders} state={state} />
          </section>
          <p>{number(existing.length)} existing + {number(entry.orders.length)} saved = {number(existing.length + entry.orders.length)} of {MAX_QUEUE} waiting slots.</p>
        </article>
      })}
      {!review.setup && <p>The saved setup is unavailable. Restore or edit it before queueing.</p>}
      <p>Every mapped queue must be valid before any is changed. Existing waiting orders stay first, followed by the saved orders shown. Other workers, saved plans and setups are kept.</p>
      <p className="muted">Workers execute independently and share materials. Other consumption, protected stock or full storage can make later work wait under ordinary rules. No materials are reserved and this setup does not coordinate timing. Each material preview stands alone.</p>
      {error && <p className="shortfall">Cannot queue setup: {error}</p>}
      {(changed || mappingChanged || failed) && <p className="attention" role="alert">{changed
        ? 'The saved setup or configured work changed. Refresh the setup queue preview before confirming.'
        : mappingChanged ? 'Worker mappings changed. Refresh the setup queue preview before confirming.'
          : 'Setup queueing was not confirmed. Refresh the setup queue preview before confirming again.'}
        {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={disabled || changed || mappingChanged || Boolean(error) || failed || !review.expected}>Confirm setup queueing</button>
        <button type="button" disabled={disabled} onClick={refresh}>Refresh setup queue preview</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}

function SetupAuthoringDialog({ state, disabled, run, slot, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; close: () => void
}) {
  const [expected] = useState(() => productionIntentSnapshot(state.productionSetups?.[slot] ?? null))
  const [wasSaved] = useState(() => Boolean(state.productionSetups?.[slot]))
  const [copyReviewReset, setCopyReviewReset] = useState(0)
  const [replacingUnreadable] = useState(() => {
    const saved = state.productionSetups?.[slot]
    return Boolean(saved) && !(Array.isArray(saved?.workers) && saved.workers.length > 0 && saved.workers.length <= MAX_SETUP_WORKERS
      && saved.workers.every(worker => worker && typeof worker.workerId === 'string' && editableProductionOrders(worker.orders)))
  })
  const [setup, setSetup] = useState<ProductionSetup>(() => {
    const saved = state.productionSetups?.[slot]
    return { name: typeof saved?.name === 'string' ? saved.name : `Setup ${slot + 1}`, workers: saved && !replacingUnreadable
      ? saved.workers.map(worker => ({ workerId: worker.workerId, orders: structuredClone(worker.orders) })) : [{ workerId: TENDER_ID, orders: [newProductionOrder()] }] }
  })
  const available = [{ id: TENDER_ID, label: 'Tender' }, ...state.buds.map(bud => ({ id: bud.id, label: budOptionLabel(state, bud) }))]
  const changed = expected !== productionIntentSnapshot(state.productionSetups?.[slot] ?? null)
  const reason = authorProductionSetupReason(state, setup)
  const preview = !reason ? draftProductionSetupPreview(state, setup, setup.workers.map(worker => worker.workerId)) : undefined
  const updateWorker = (index: number, value: ProductionSetup['workers'][number]) => setSetup({ ...setup, workers: setup.workers.map((worker, at) => at === index ? value : worker) })
  return <Modal title={wasSaved ? 'Edit production setup' : 'Create production setup'} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (reason || changed) return
      if (await run({ type: 'authorProductionSetup', slot, setup, expected })) close()
    }}>
      <p>Save future work for explicitly mapped owned workers. Current production continues; applying this setup is a separate action.</p>
      {replacingUnreadable && <p className="attention">The previous saved entries cannot be read. This draft starts with one new entry. Saving replaces the unreadable saved setup.</p>}
      <label>Setup name<input required maxLength={PRODUCTION_PLAN_NAME_MAX} value={setup.name} disabled={disabled} onChange={event => setSetup({ ...setup, name: event.target.value })} /></label>
      {setup.workers.map((worker, index) => {
        const known = available.some(option => option.id === worker.workerId)
        const orderReason = authorProductionPlanReason({ name: setup.name, orders: worker.orders })
        return <article className="stack tight" aria-label={`Draft setup entry ${index + 1}`} key={index}>
          <h3>Entry {index + 1}</h3>
          <label>Worker for entry {index + 1}<select value={worker.workerId} disabled={disabled} onChange={event => updateWorker(index, { ...worker, workerId: event.target.value })}>
            {!known && <option value={worker.workerId} disabled>{worker.workerId ? `Unavailable worker · ${worker.workerId}` : 'Choose a worker'}</option>}
            {available.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select></label>
          <SavedPlanCopy key={`${copyReviewReset}:${index}:${worker.workerId}`} state={state} entry={index + 1} disabled={disabled}
            onCopy={orders => updateWorker(index, { ...worker, orders })} />
          <ProductionOrderEditor state={state} orders={worker.orders} onChange={orders => updateWorker(index, { ...worker, orders })} disabled={disabled} />
          {!orderReason && <WorkerComparison state={state} orders={worker.orders} mode="plan" selectedId={worker.workerId} onSelect={workerId => updateWorker(index, { ...worker, workerId })} disabled={disabled} setupContext={{ setup, entry: index }} />}
          <button type="button" className="small" disabled={disabled || setup.workers.length === 1} onClick={() => {
            setSetup({ ...setup, workers: setup.workers.filter((_, at) => at !== index) })
            setCopyReviewReset(current => current + 1)
          }}>Remove worker</button>
        </article>
      })}
      <button type="button" className="small" disabled={disabled || setup.workers.length >= MAX_SETUP_WORKERS}
        onClick={() => setSetup({ ...setup, workers: [...setup.workers, { workerId: '', orders: [newProductionOrder()] }] })}>Add worker</button>
      <section className="stack tight" aria-label="Application preview">
        <h3>Application preview</h3>
        {preview?.error && <p className="attention">Cannot apply now: {preview.error} You can still save this setup.</p>}
        {preview?.activities && <>
          <p>All mapped entries can apply together. Saving keeps current work running.</p>
          {Object.entries(preview.activities).filter(([, activity]) => activity.status === 'blocked').map(([id, activity]) => <p key={id} className="attention">{budName(state, id)} will wait: {activity.stopReason}</p>)}
        </>}
        <p className="muted">The entire setup is checked again when applied. Current worker commitments can prevent application without preventing preparation.</p>
      </section>
      {reason && <p className="shortfall">Cannot save: {reason}</p>}
      {changed && <p className="shortfall" role="alert">This saved setup changed since the editor opened. Your draft is still here. Cancel and reopen the slot to edit the current version.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || Boolean(reason) || changed}>Save setup</button>
        <button type="button" disabled={disabled} onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
