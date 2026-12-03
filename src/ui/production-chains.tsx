import { useState } from 'react'
import { RECIPES } from '../data/index.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE, TENDER_ID } from '../game/limits.ts'
import type { MaterialChoices, MaterialPlan } from '../game/material-plan.ts'
import { productionChainPreview, queuedProductionChainPreview } from '../game/production-chains.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import type { Activity, ActivityOrder, FiniteCraftOrder, ProductionOrder } from '../game/types.ts'
import { FixedProductionPlanSave } from './fixed-production-plan-save.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budName, budOptionLabel, itemName, number } from './view-model.ts'
import { WorkerComparison } from './worker-comparison.tsx'

type ChainProps = Pick<GamePanelProps, 'state' | 'disabled' | 'run'>
type Placement = 'replace' | 'queue'
interface Confirmation {
  root: FiniteCraftOrder
  workerId: string
  placement: Placement
  choices: MaterialChoices
  orders: FiniteCraftOrder[]
  materials: MaterialPlan
  expected: string
  current?: Pick<Activity, 'order' | 'queue'>
}
interface SavedChain { name: string; orders: FiniteCraftOrder[] }

function ChainOrders({ orders, label = 'Compiled orders' }: { orders: readonly ActivityOrder[]; label?: string }) {
  return <ol className="stack tight" aria-label={label}>{orders.map((order, index) => {
    const count = order.kind === 'battle' ? order.count ?? null : productionOrderCount(order)
    return <li key={index}>{activityName(order)} · {count === null ? 'Continuously' : `${number(count)} ${count === 1 ? 'cycle' : 'cycles'}`}{order.kind === 'craft' && order.markMaker ? ' · Maker signature' : ''}</li>
  })}</ol>
}

export function ProductionChainControls({ state, disabled, run, order, workerId }: ChainProps & {
  order: Extract<ProductionOrder, { kind: 'craft' }>; workerId: string
}) {
  const [open, setOpen] = useState(false)
  const cycles = productionOrderCount(order)
  const finite = cycles !== null && Number.isSafeInteger(cycles) && cycles >= 1 && cycles <= MAX_ORDER_COUNT
  return <>
    <button type="button" disabled={disabled || !finite} onClick={() => setOpen(true)}>Build crafting chain</button>
    {!finite && <small className="muted">Choose a finite quantity to build a crafting chain.</small>}
    {open && <ChainDialog {...{ state, disabled, run }} initialRoot={{ ...order, count: cycles ?? 1 }} initialWorkerId={workerId} close={() => setOpen(false)} />}
  </>
}

function ChainDialog({ state, disabled, run, initialRoot, initialWorkerId, close }: ChainProps & {
  initialRoot: FiniteCraftOrder; initialWorkerId: string; close: () => void
}) {
  const [root, setRoot] = useState<FiniteCraftOrder>(() => structuredClone(initialRoot))
  const [workerId, setWorkerId] = useState(initialWorkerId)
  const [placement, setPlacement] = useState<Placement>('replace')
  const [choices, setChoices] = useState<MaterialChoices>({})
  const [confirmed, setConfirmed] = useState<Confirmation | null>(null)
  const [saving, setSaving] = useState<SavedChain | null>(null)
  const [failed, setFailed] = useState(false)
  const preview = placement === 'queue' ? queuedProductionChainPreview(state, root, workerId, choices)
    : productionChainPreview(state, root, workerId, choices)
  const changed = Boolean(confirmed && confirmed.expected !== preview.expected)
  const unavailable = workerId !== TENDER_ID && !state.buds.some(bud => bud.id === workerId)
  const selectWorker = (id: string) => { setWorkerId(id); setConfirmed(null); setFailed(false) }
  return <Modal title="Crafting chain" close={close}>
    {saving ? <FixedProductionPlanSave {...{ state, disabled, run, close }} source="chain" initialName={saving.name} orders={saving.orders} back={() => setSaving(null)}>
      <p>Saves these ordinary fixed orders. Current work continues unchanged. Stock assumptions are not saved, and this plan does not adapt to later inventory changes.</p>
      <ChainOrders orders={saving.orders} />
    </FixedProductionPlanSave> : <div className="stack">
      <p>Prepare intermediate crafts and a final finite recipe for one worker, using materials you already hold. {placement === 'queue' ? 'All compiled orders and the existing tail must fit five waiting slots.' : 'The chain must fit six orders.'}</p>
      <p>Final recipe: <strong>{RECIPES[root.recipeId].name}</strong></p>
      <label>Chain placement<select value={placement} disabled={disabled} onChange={event => { setPlacement(event.target.value as Placement); setConfirmed(null); setFailed(false) }}>
        <option value="replace">Replace current work</option>
        <option value="queue">Queue chain after current work</option>
      </select></label>
      <label>Final recipe cycles<input type="number" min={1} max={MAX_ORDER_COUNT} step={1} value={root.count || ''} disabled={disabled}
        onChange={event => { setRoot({ ...root, count: Number(event.target.value) }); setConfirmed(null); setFailed(false) }} /></label>
      <label>Chain worker<select value={workerId} disabled={disabled} onChange={event => selectWorker(event.target.value)}>
        <option value={TENDER_ID}>Tender</option>
        {unavailable && <option value={workerId} disabled>Unavailable worker</option>}
        {state.buds.map(bud => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)}</option>)}
      </select></label>
      <MaterialPlanner state={state} order={root} navigate={false} choices={choices} onChoicesChange={next => { setChoices(next); setConfirmed(null); setFailed(false) }} />
      {preview.orders.length > 0 && <WorkerComparison state={state} orders={preview.orders} mode={placement === 'queue' ? 'queue' : 'plan'} selectedId={workerId} onSelect={selectWorker} disabled={disabled} />}
      <p className="muted">Only physical inventory is counted. Pending output, market escrow, future drops and unearned current or queued output are not supplies. Other workers keep their work and may spend these materials later. The chain can then wait under normal production rules; it does not reserve stock or replan.</p>
      {placement === 'queue' && <p className="muted">Current and earlier queued work may consume the shown inputs before this chain starts. Their consumption is not forecast or reserved. The compiled orders stay fixed; they may wait for materials, reserve floors or storage and do not guarantee future stock.</p>}
      {preview.error && <p className="shortfall">Cannot {placement === 'queue' ? 'queue' : 'apply'} chain: {preview.error}</p>}
      <button type="button" disabled={disabled || Boolean(preview.error) || !preview.expected} onClick={() => {
        if (disabled || preview.error || !preview.expected) return
        const current = state.activities[workerId]
        setConfirmed({ root: structuredClone(root), workerId, placement, choices: structuredClone(choices), orders: structuredClone(preview.orders),
          materials: structuredClone(preview.materials), expected: preview.expected,
          ...(current && { current: { order: structuredClone(current.order), queue: structuredClone(current.queue) } }) })
        setFailed(false)
      }}>Preview chain</button>
      {confirmed && <section className="surface subtle stack tight" aria-label="Confirmed chain">
        <h3>Confirmed chain</h3>
        <p>Worker: <strong>{budName(state, confirmed.workerId)}</strong></p>
        {confirmed.placement === 'queue' && <>
          <section className="stack tight" aria-label="Current work kept">
            <h4>Current work kept</h4>
            {confirmed.current && <ChainOrders orders={[confirmed.current.order]} label="Kept current order" />}
            <p>Shows the configured current order. Its progress, remaining quantities and earned output are preserved. Paused work stays paused.</p>
          </section>
          <section className="stack tight" aria-label="Existing queued orders">
            <h4>Existing queued orders</h4>
            {confirmed.current?.queue.length ? <ChainOrders orders={confirmed.current.queue} label="Existing queue" /> : <p>No waiting orders.</p>}
          </section>
          <h4>Compiled orders appended after the existing queue</h4>
        </>}
        <ChainOrders orders={confirmed.orders} />
        {confirmed.placement === 'queue' ? <section className="stack tight" aria-label="Queue usage">
          <p>{number(confirmed.current?.queue.length ?? 0)} existing + {number(confirmed.orders.length)} chain = {number((confirmed.current?.queue.length ?? 0) + confirmed.orders.length)} of {MAX_QUEUE} waiting slots.</p>
          <p>Every compiled order is appended together. Current work and its tail stay in place; queueing never starts or resumes an assignment. Completed output, pending rewards, unselected workers and saved plans or setups are kept.</p>
        </section> : <p>{confirmed.current ? `Replaces ${activityName(confirmed.current.order)} and ${confirmed.current.queue.length} queued orders. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'} Completed output, pending rewards and unselected workers are kept.</p>}
        <details><summary>Stock assumptions</summary><ul className="stack tight">{confirmed.materials.lines.map(line => <li key={line.itemId}>
          {itemName(line.itemId)}: {number(line.needed)} consumed · {number(line.fromInventory)} from {number(line.owned)} held · {number(line.produced)} crafted.
          {line.floor > 0 && <> Floor {number(line.floor)} · protected {number(line.protected)} · spendable {number(line.spendable)} · floor deficit {number(line.floorDeficit)}.</>}
        </li>)}</ul></details>
        {preview.activity?.status === 'blocked' && <p className="attention">{placement === 'queue' ? 'Current work waits' : 'Will wait'}: {preview.activity.stopReason}</p>}
        {(changed || failed) && <p className="shortfall" role="alert">{changed
          ? `The compiled chain or selected work changed. Preview the chain again before ${confirmed.placement === 'queue' ? 'queueing' : 'applying'}.`
          : 'The chain was not confirmed. Preview the chain again before confirming.'}
          {failed && ' If the connection failed, close this dialog to use the existing command retry.'}</p>}
        <button type="button" className="primary" disabled={disabled || changed || Boolean(preview.error) || failed} onClick={async () => {
          if (disabled || changed || preview.error || failed) return
          if (await run({ type: confirmed.placement === 'queue' ? 'queueProductionChain' : 'applyProductionChain', workerId: confirmed.workerId, root: confirmed.root, choices: confirmed.choices, expected: confirmed.expected })) close()
          else setFailed(true)
        }}>{confirmed.placement === 'queue' ? 'Confirm chain queueing' : 'Confirm chain application'}</button>
      </section>}
      <div className="row">
        <button type="button" disabled={disabled || preview.orders.length === 0} onClick={() => setSaving({ name: `Chain ${RECIPES[root.recipeId].name}`,
          orders: structuredClone(preview.orders) })}>Save chain as plan</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </div>}
  </Modal>
}
