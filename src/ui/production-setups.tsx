import { useState } from 'react'
import { MAX_PRODUCTION_SETUPS, MAX_SETUP_WORKERS, PRODUCTION_PLAN_NAME_MAX, TENDER_ID } from '../game/limits.ts'
import { productionOrderCount, productionPlanSaveReason } from '../game/production-plans.ts'
import { inspectProductionSetup, productionSetupPreview, productionSetupSaveReason } from '../game/production-setups.ts'
import type { ProductionOrder } from '../game/types.ts'
import { activityName, budName, budOptionLabel, number } from './view-model.ts'
import { Modal, type GamePanelProps } from './shared.tsx'
import { MaterialPlanner } from './material-plan.tsx'

interface SetupDialog {
  kind: 'save' | 'rename' | 'apply' | 'clear'
  slot: number
  name: string
  workerIds: string[]
}

function SetupOrders({ orders, state }: { orders: ProductionOrder[]; state?: GamePanelProps['state'] }) {
  return <ol className="stack tight">{orders.map((order, index) => {
    const count = productionOrderCount(order)
    return <li key={index}>{activityName(order)} · {count === null ? 'Continuously' : `${number(count)} ${count === 1 ? 'cycle' : 'cycles'}`}{order.kind === 'craft' && order.markMaker ? ' · Maker signature' : ''}{state && <MaterialPlanner state={state} order={order} />}</li>
  })}</ol>
}

export function ProductionSetups({ state, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'>) {
  const [workerIds, setWorkerIds] = useState<string[]>([])
  const [dialog, setDialog] = useState<SetupDialog | null>(null)
  const available = [{ id: TENDER_ID, label: 'Tender' }, ...state.buds.map(bud => ({ id: bud.id, label: budOptionLabel(state, bud) }))]
  const configured = available.filter(worker => Object.hasOwn(state.activities, worker.id) || workerIds.includes(worker.id))
  const missing = workerIds.filter(id => !available.some(worker => worker.id === id))
  const saveReason = productionSetupSaveReason(state, workerIds)
  const inspection = dialog ? inspectProductionSetup(state, dialog.slot) : undefined
  const saved = inspection?.setup
  const preview = dialog?.kind === 'apply' ? productionSetupPreview(state, dialog.slot, dialog.workerIds) : undefined
  const dialogSaveReason = dialog?.kind === 'save' ? productionSetupSaveReason(state, dialog.workerIds) : undefined
  const editing = dialog?.kind === 'save' || dialog?.kind === 'rename'

  return <section className="surface stack" aria-label="Production setups">
    <div className="spread"><h2>Production setups</h2><small>Reusable work for several workers</small></div>
    <p className="muted">Save up to three named setups with 1–{MAX_SETUP_WORKERS} workers. Choose the current work to save, then explicitly map every saved entry before applying. Individual production plans stay separate.</p>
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
    {saveReason && <small className="muted">To save: {saveReason}</small>}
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
          <button className="small" disabled={disabled || Boolean(saveReason)} onClick={() => open('save')}>{exists ? 'Replace saved setup' : 'Save selected work'}</button>
          {exists && <>
            <button className="small" disabled={disabled || !setup} onClick={() => open('rename')}>Rename setup</button>
            <button className="small primary" disabled={disabled || !setup} onClick={() => open('apply')}>Apply setup</button>
            <button className="small" disabled={disabled} onClick={() => open('clear')}>Delete setup</button>
          </>}
        </div>
      </article>
    })}
    {dialog && <Modal title={dialog.kind === 'apply' ? `Apply setup: ${saved?.name ?? dialog.name}` : dialog.kind === 'clear' ? 'Delete production setup' : dialog.kind === 'save' ? 'Save production setup' : 'Rename production setup'} close={() => setDialog(null)}>
      <form className="stack" onSubmit={async event => {
        event.preventDefault()
        const success = await run(dialog.kind === 'save' ? { type: 'saveProductionSetup', slot: dialog.slot, name: dialog.name, workerIds: dialog.workerIds }
          : dialog.kind === 'rename' ? { type: 'renameProductionSetup', slot: dialog.slot, name: dialog.name }
            : dialog.kind === 'apply' ? { type: 'applyProductionSetup', slot: dialog.slot, workerIds: dialog.workerIds }
              : { type: 'clearProductionSetup', slot: dialog.slot })
        if (success) setDialog(null)
      }}>
        {editing && <label>Setup name<input value={dialog.name} maxLength={PRODUCTION_PLAN_NAME_MAX} onChange={event => setDialog({ ...dialog, name: event.target.value })} /></label>}
        {dialog.kind === 'save' && <>
          <p>Save current production from: {dialog.workerIds.map(id => budName(state, id)).join(', ')}.</p>
          <p>Configured counts and maker signatures are saved. Work continues unchanged; earlier completed orders, partial progress and pending rewards are not copied into the setup.</p>
          {state.productionSetups?.[dialog.slot] && <p className="attention">This replaces the saved setup in slot {dialog.slot + 1}.</p>}
          {dialogSaveReason && <p className="shortfall">{dialogSaveReason}</p>}
        </>}
        {dialog.kind === 'apply' && <>
          {saved?.workers.map((worker, index) => {
            const id = dialog.workerIds[index] ?? ''
            const known = available.some(option => option.id === id)
            const replacing = state.activities[id]
            const next = preview?.activities?.[id]
            return <article className="surface subtle stack tight" aria-label={`Setup entry ${index + 1}`} key={index}>
              <h3>Entry {index + 1}</h3><SetupOrders orders={worker.orders} />
              <label>Worker for entry {index + 1}<select value={id} disabled={disabled} onChange={event => setDialog({ ...dialog, workerIds: dialog.workerIds.map((value, entry) => entry === index ? event.target.value : value) })}>
                {!known && <option value={id} disabled>{id ? `Unavailable worker · ${id}` : 'Choose a worker'}</option>}
                {available.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select></label>
              <p>{replacing ? `Replaces ${activityName(replacing.order)} and ${replacing.queue.length} queued orders for ${budName(state, id)}. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'}</p>
              {next?.status === 'blocked' && <p className="attention">Will wait: {next.stopReason}</p>}
            </article>
          })}
          <p>Every selected entry must be valid before any work is replaced. All configured counts restart. Other workers, individual plans and completed output are kept. Missing inputs or full storage use the normal waiting and recovery rules.</p>
          {preview?.error && <p className="shortfall">Cannot apply: {preview.error}</p>}
        </>}
        {dialog.kind === 'clear' && <p>Delete this saved setup? Current production and individual plans continue unchanged.</p>}
        <div className="row">
          <button className="primary" type="submit" disabled={disabled || (editing && !dialog.name.trim()) || Boolean(dialogSaveReason)
            || (dialog.kind === 'apply' && !preview?.activities) || (dialog.kind === 'rename' && !saved)}>{dialog.kind === 'apply' ? 'Confirm setup application' : dialog.kind === 'clear' ? 'Confirm setup deletion' : 'Save setup'}</button>
          <button type="button" disabled={disabled} onClick={() => setDialog(null)}>Cancel</button>
        </div>
      </form>
    </Modal>}
  </section>
}
