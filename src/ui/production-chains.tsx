import { useState } from 'react'
import { RECIPES } from '../data/index.ts'
import { MAX_ORDER_COUNT, MAX_PRODUCTION_PLANS, PRODUCTION_PLAN_NAME_MAX, TENDER_ID } from '../game/limits.ts'
import type { MaterialChoices, MaterialPlan } from '../game/material-plan.ts'
import { productionChainPreview } from '../game/production-chains.ts'
import { authorProductionPlanReason, productionIntentSnapshot, productionOrderCount } from '../game/production-plans.ts'
import type { Activity, FiniteCraftOrder, ProductionOrder } from '../game/types.ts'
import { MaterialPlanner } from './material-plan.tsx'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budName, budOptionLabel, itemName, number } from './view-model.ts'
import { WorkerComparison } from './worker-comparison.tsx'

type ChainProps = Pick<GamePanelProps, 'state' | 'disabled' | 'run'>
interface Confirmation {
  root: FiniteCraftOrder
  workerId: string
  choices: MaterialChoices
  orders: FiniteCraftOrder[]
  materials: MaterialPlan
  expected: string
  replacing?: Pick<Activity, 'order' | 'queue'>
}
interface SavedChain { slot: number; name: string; orders: FiniteCraftOrder[]; expected: string }

function ChainOrders({ orders }: { orders: readonly FiniteCraftOrder[] }) {
  return <ol className="stack tight" aria-label="Compiled orders">{orders.map((order, index) => <li key={index}>
    {activityName(order)} · {number(order.count)} {order.count === 1 ? 'cycle' : 'cycles'}{order.markMaker ? ' · Maker signature' : ''}
  </li>)}</ol>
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
  const [choices, setChoices] = useState<MaterialChoices>({})
  const [confirmed, setConfirmed] = useState<Confirmation | null>(null)
  const [saving, setSaving] = useState<SavedChain | null>(null)
  const preview = productionChainPreview(state, root, workerId, choices)
  const changed = Boolean(confirmed && confirmed.expected !== preview.expected)
  const unavailable = workerId !== TENDER_ID && !state.buds.some(bud => bud.id === workerId)
  const saveChanged = saving && saving.expected !== productionIntentSnapshot(state.productionPlans?.[saving.slot] ?? null)
  const saveReason = saving ? authorProductionPlanReason({ name: saving.name, orders: saving.orders }) : undefined
  const selectWorker = (id: string) => { setWorkerId(id); setConfirmed(null) }
  return <Modal title="Crafting chain" close={close}>
    {saving ? <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (saveChanged || saveReason) return
      if (await run({ type: 'authorProductionPlan', slot: saving.slot, plan: { name: saving.name, orders: saving.orders }, expected: saving.expected })) close()
    }}>
      <h3>Save compiled plan</h3>
      <p>Saves these ordinary fixed orders. Current work continues unchanged. Stock assumptions are not saved, and this plan does not adapt to later inventory changes.</p>
      <ChainOrders orders={saving.orders} />
      <label>Chain plan slot<select value={saving.slot} disabled={disabled} onChange={event => {
        const slot = Number(event.target.value)
        setSaving({ ...saving, slot, expected: productionIntentSnapshot(state.productionPlans?.[slot] ?? null) })
      }}>
        {Array.from({ length: MAX_PRODUCTION_PLANS }, (_, slot) => <option key={slot} value={slot}>Slot {slot + 1} · {state.productionPlans?.[slot]?.name ?? 'Empty'}</option>)}
      </select></label>
      <label>Chain plan name<input required maxLength={PRODUCTION_PLAN_NAME_MAX} value={saving.name} disabled={disabled} onChange={event => setSaving({ ...saving, name: event.target.value })} /></label>
      {state.productionPlans?.[saving.slot] && <p className="attention">Saving replaces “{state.productionPlans[saving.slot]!.name}” in this slot.</p>}
      {saveReason && <p className="shortfall">Cannot save: {saveReason}</p>}
      {saveChanged && <p className="shortfall" role="alert">This saved plan changed while you were editing. Return to the chain and choose the slot again.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || Boolean(saveReason) || Boolean(saveChanged)}>Save compiled plan</button>
        <button type="button" disabled={disabled} onClick={() => setSaving(null)}>Back to chain</button>
        <button type="button" disabled={disabled} onClick={close}>Cancel</button>
      </div>
    </form> : <div className="stack">
      <p>Prepare intermediate crafts and a final finite recipe for one worker, using materials you already hold. The chain must fit six orders.</p>
      <p>Final recipe: <strong>{RECIPES[root.recipeId].name}</strong></p>
      <label>Final recipe cycles<input type="number" min={1} max={MAX_ORDER_COUNT} step={1} value={root.count || ''} disabled={disabled}
        onChange={event => { setRoot({ ...root, count: Number(event.target.value) }); setConfirmed(null) }} /></label>
      <label>Chain worker<select value={workerId} disabled={disabled} onChange={event => selectWorker(event.target.value)}>
        <option value={TENDER_ID}>Tender</option>
        {unavailable && <option value={workerId} disabled>Unavailable worker</option>}
        {state.buds.map(bud => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)}</option>)}
      </select></label>
      <MaterialPlanner state={state} order={root} navigate={false} choices={choices} onChoicesChange={next => { setChoices(next); setConfirmed(null) }} />
      {preview.orders.length > 0 && <WorkerComparison state={state} orders={preview.orders} mode="plan" selectedId={workerId} onSelect={selectWorker} disabled={disabled} />}
      <p className="muted">Only physical inventory is counted. Pending output, market escrow and future drops are not supplies. Other workers keep their work and may spend these materials later. The chain can then wait under normal production rules; it does not reserve stock or replan.</p>
      {preview.error && <p className="shortfall">Cannot apply chain: {preview.error}</p>}
      <button type="button" disabled={disabled || Boolean(preview.error) || !preview.expected} onClick={() => {
        if (!preview.expected) return
        const replacing = state.activities[workerId]
        setConfirmed({ root: structuredClone(root), workerId, choices: structuredClone(choices), orders: structuredClone(preview.orders),
          materials: structuredClone(preview.materials), expected: preview.expected,
          ...(replacing && { replacing: { order: structuredClone(replacing.order), queue: structuredClone(replacing.queue) } }) })
      }}>Preview chain</button>
      {confirmed && <section className="surface subtle stack tight" aria-label="Confirmed chain">
        <h3>Confirmed chain</h3>
        <p>Worker: <strong>{budName(state, confirmed.workerId)}</strong></p>
        <ChainOrders orders={confirmed.orders} />
        <p>{confirmed.replacing ? `Replaces ${activityName(confirmed.replacing.order)} and ${confirmed.replacing.queue.length} queued orders. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'} Completed output, pending rewards and unselected workers are kept.</p>
        <details><summary>Stock assumptions</summary><ul className="stack tight">{confirmed.materials.lines.map(line => <li key={line.itemId}>
          {itemName(line.itemId)}: {number(line.needed)} consumed · {number(line.fromInventory)} from {number(line.owned)} held · {number(line.produced)} crafted.
          {line.floor > 0 && <> Floor {number(line.floor)} · protected {number(line.protected)} · spendable {number(line.spendable)} · floor deficit {number(line.floorDeficit)}.</>}
        </li>)}</ul></details>
        {preview.activity?.status === 'blocked' && <p className="attention">Will wait: {preview.activity.stopReason}</p>}
        {changed && <p className="shortfall" role="alert">The compiled chain or selected work changed. Preview the chain again before applying.</p>}
        <button type="button" className="primary" disabled={disabled || changed || Boolean(preview.error)} onClick={async () => {
          if (changed) return
          if (await run({ type: 'applyProductionChain', workerId: confirmed.workerId, root: confirmed.root, choices: confirmed.choices, expected: confirmed.expected })) close()
        }}>Confirm chain application</button>
      </section>}
      <div className="row">
        <button type="button" disabled={disabled || preview.orders.length === 0} onClick={() => setSaving({ slot: 0, name: `Chain ${RECIPES[root.recipeId].name}`.slice(0, PRODUCTION_PLAN_NAME_MAX),
          orders: structuredClone(preview.orders), expected: productionIntentSnapshot(state.productionPlans?.[0] ?? null) })}>Save chain as plan</button>
        <button type="button" disabled={disabled} onClick={close}>Cancel</button>
      </div>
    </div>}
  </Modal>
}
