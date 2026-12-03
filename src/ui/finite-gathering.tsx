import { useState } from 'react'
import { activityAssigned } from '../game/breeding.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE, TENDER_ID } from '../game/limits.ts'
import type { ProductionOrder, ProductionSkill } from '../game/types.ts'
import type { ProductionOption } from './production-model.ts'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, budName, budOptionLabel, duration, number } from './view-model.ts'
import { WorkerComparison } from './worker-comparison.tsx'
import { compareProductionWorker } from './worker-model.ts'

type GatheringOption = ProductionOption & { order: Extract<ProductionOrder, { kind: 'gather' }> }
type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  skill: ProductionSkill; options: ProductionOption[]; initialNodeId?: string
}

export function FiniteGathering({ options, ...props }: Props) {
  const [open, setOpen] = useState(false)
  const gathering = options.filter((option): option is GatheringOption => option.order.kind === 'gather')
  if (!gathering.length) return null
  return <>
    <button type="button" disabled={props.disabled} onClick={() => setOpen(true)}>Prepare gathering</button>
    {open && <GatheringEditor {...props} options={gathering} close={() => setOpen(false)} />}
  </>
}

function GatheringEditor({ state, disabled, run, skill, options, initialNodeId, close }: Omit<Props, 'options'> & {
  options: GatheringOption[]; close: () => void
}) {
  const [nodeId, setNodeId] = useState(initialNodeId ?? options[0].order.nodeId)
  const [workerId, setWorkerId] = useState(TENDER_ID)
  const [cycles, setCycles] = useState('1')
  const [placement, setPlacement] = useState<'replace' | 'queue'>('replace')
  const selected = options.find(option => option.order.nodeId === nodeId)
  const count = cycles.trim() ? Number(cycles) : NaN
  const validCount = Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT
  const order: ProductionOrder | undefined = selected && validCount ? { kind: 'gather', nodeId, count } : undefined
  const preview = order ? compareProductionWorker(state, workerId, [order], placement === 'queue' ? 'queue' : 'order') : undefined
  const unavailable = workerId !== TENDER_ID && !state.buds.some(bud => bud.id === workerId)
  const current = placement === 'queue' ? preview?.keeping : preview?.replacing
  const error = !selected ? 'Choose an available gathering node.' : !validCount ? `Choose a whole number of cycles from 1 to ${number(MAX_ORDER_COUNT)}.` : preview?.error

  return <Modal title={`Prepare ${skill} gathering`} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || error || !order) return
      if (await run({ type: placement === 'queue' ? 'queueActivity' : 'startActivity', workerId, order })) close()
    }}>
      <p>Prepare one finite gathering order without using a saved-plan slot. Choosing a node, worker or quantity here does not change live work.</p>
      <label>Gathering node<select value={nodeId} disabled={disabled} onChange={event => setNodeId(event.target.value)}>
        {!selected && <option value={nodeId} disabled>Unavailable node</option>}
        {options.map(option => <option value={option.order.nodeId} key={option.order.nodeId}>{option.label}{option.requirement ? ` · ${option.requirement}` : ''}</option>)}
      </select></label>
      <label>Gathering worker<select value={workerId} disabled={disabled} onChange={event => setWorkerId(event.target.value)}>
        <option value={TENDER_ID}>Tender</option>
        {unavailable && <option value={workerId} disabled>Unavailable worker</option>}
        {state.buds.map(bud => <option value={bud.id} key={bud.id}>{budOptionLabel(state, bud)}</option>)}
      </select></label>
      <div className="form-grid">
        <label>Gathering cycles<input type="number" min={1} max={MAX_ORDER_COUNT} step={1} required value={cycles} disabled={disabled} onChange={event => setCycles(event.target.value)} /></label>
        <label>Gathering placement<select value={placement} disabled={disabled} onChange={event => setPlacement(event.target.value as 'replace' | 'queue')}>
          <option value="replace">Start or replace current work</option>
          <option value="queue">Queue after current work</option>
        </select></label>
      </div>
      <p className="muted">Quantities are work cycles, not an inventory target. Tools, food and bonus drops can change the items received. Storage and ordinary production rules still apply.</p>
      {order && <>
        <section className="surface subtle stack tight" aria-label="Finite gathering preview">
          <h3>Gathering preview</h3>
          <p><strong>{budName(state, workerId)} · {selected!.label} · {number(count)} {count === 1 ? 'cycle' : 'cycles'}</strong></p>
          {preview?.orders[0]?.durationMs !== undefined && <small>{duration(preview.orders[0].durationMs)} per cycle with current stats.</small>}
          {placement === 'queue' ? <>
            <p>{current ? `Keeps ${activityName(current.order)} and its ${current.queue.length} waiting orders. Appends this gathering order after them.` : 'Start a finite order before queueing gathering.'}</p>
            <p>Current progress, remaining cycles, earned output and explicit pause are kept. Queueing does not start or resume work.</p>
            <small>{current?.queue.length ?? 0} existing + 1 gathering = {(current?.queue.length ?? 0) + 1} of {MAX_QUEUE} waiting slots.</small>
            {current?.status === 'blocked' && <p className="attention">Current work waits: {current.stopReason}</p>}
          </> : <>
            <p>{current && activityAssigned(current) ? `Replaces ${activityName(current.order)} and its ${current.queue.length} queued orders. Unfinished cycle progress is discarded.` : 'Starts new work for this worker.'} Completed output and pending rewards are kept.</p>
            {!!preview?.displaced.length && <p className="attention">Also unassigns {preview.displaced.map(id => budName(state, id)).join(', ')} from this skill.</p>}
            {preview?.waiting && <p className="attention">Will wait: {preview.waiting}</p>}
          </>}
          <small className="muted">This preview follows current work and eligibility. Your selected node, worker and cycles stay fixed; the action checks the current state when it runs.</small>
        </section>
        <WorkerComparison state={state} orders={[order]} mode={placement === 'queue' ? 'queue' : 'order'} selectedId={workerId} onSelect={setWorkerId} disabled={disabled} />
      </>}
      {error && <p className="shortfall">Cannot {placement === 'queue' ? 'queue' : 'start'} gathering: {error}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || Boolean(error) || !order}>{placement === 'queue' ? 'Queue finite gathering' : 'Start finite gathering'}</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
