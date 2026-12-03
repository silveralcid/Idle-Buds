import { useState } from 'react'
import { ZONES } from '../data/index.ts'
import { activityAssigned } from '../game/breeding.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE, TENDER_ID } from '../game/limits.ts'
import { unmet, zoneRequirements } from '../game/requirements.ts'
import type { ZoneId } from '../game/types.ts'
import { finitePatrolPreview, type FinitePatrolOrder } from './finite-patrol-model.ts'
import { Modal, type GamePanelProps } from './shared.tsx'
import { activityName, duration, number } from './view-model.ts'

type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'>

export function FinitePatrol(props: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" disabled={props.disabled} onClick={() => setOpen(true)}>Prepare patrol</button>
    {open && <PatrolEditor {...props} close={() => setOpen(false)} />}
  </>
}

function PatrolEditor({ state, disabled, run, close }: Props & { close: () => void }) {
  const [zoneId, setZoneId] = useState<ZoneId>(() => {
    const current = state.activities[TENDER_ID]?.order
    return current?.kind === 'battle' ? current.zoneId : state.zoneId
  })
  const [encounters, setEncounters] = useState('1')
  const [placement, setPlacement] = useState<'replace' | 'queue'>('replace')
  const count = encounters.trim() ? Number(encounters) : NaN
  const validCount = Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT
  const zone = Object.hasOwn(ZONES, zoneId) ? ZONES[zoneId] : undefined
  const order: FinitePatrolOrder | undefined = zone && validCount ? { kind: 'battle', zoneId, count } : undefined
  const preview = order ? finitePatrolPreview(state, order, placement) : undefined
  const current = preview?.current
  const error = !zone ? 'Choose an available patrol zone.' : !validCount
    ? `Choose a whole number of encounters from 1 to ${number(MAX_ORDER_COUNT)}.` : preview?.error

  return <Modal title="Prepare patrol" close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || error || !order) return
      if (await run({ type: placement === 'queue' ? 'queueActivity' : 'startActivity', workerId: TENDER_ID, order })) close()
    }}>
      <p>Prepare a finite patrol led by the Tender. Choosing a zone, quantity or placement here leaves current work unchanged.</p>
      <label>Patrol zone<select value={zoneId} disabled={disabled} onChange={event => setZoneId(event.target.value as ZoneId)}>
        {!zone && <option value={zoneId} disabled>Unavailable zone</option>}
        {(Object.entries(ZONES) as [ZoneId, typeof ZONES[ZoneId]][]).map(([id, entry]) => {
          const locked = unmet(zoneRequirements(state, id))
          return <option value={id} key={id}>{entry.name}{locked ? ` · ${locked.label}` : ''}</option>
        })}
      </select></label>
      <div className="stack tight">
        <label>Patrol encounters<input type="number" min={1} max={MAX_ORDER_COUNT} step={1} required value={encounters} disabled={disabled} onChange={event => setEncounters(event.target.value)} /></label>
        <label>Patrol placement<select value={placement} disabled={disabled} onChange={event => setPlacement(event.target.value as 'replace' | 'queue')}>
          <option value="replace">Start or replace Tender work</option>
          <option value="queue">Queue after current Tender work</option>
        </select></label>
      </div>
      <p className="muted">Every encounter, including a defeat, uses one count. Victories and captures are not guaranteed. Ordinary capture rules, device consumption, rewards and storage limits still apply.</p>
      <p className="muted">Encounters use your formation, equipment and capture rules in effect when they resolve. Queueing does not bind or reserve a saved formation preset.</p>
      {order && <section className="surface subtle stack tight" aria-label="Finite patrol preview">
        <h3>Patrol preview</h3>
        <p><strong>Tender · {zone!.name} · {number(count)} {count === 1 ? 'encounter' : 'encounters'}</strong></p>
        <small>{duration(zone!.durationMs)} per encounter. Waiting work, storage and the offline cap affect completion.</small>
        {placement === 'queue' ? <>
          <p>{current && activityAssigned(current) ? `Keeps ${activityName(current.order)} and its ${current.queue.length} waiting orders. Appends this patrol after them.` : 'Start a finite order before queueing a patrol.'}</p>
          <p>Current progress, remaining cycles, earned output and explicit pause are kept. Queueing does not start or resume work.</p>
          <small>{current?.queue.length ?? 0} existing + 1 patrol = {(current?.queue.length ?? 0) + 1} of {MAX_QUEUE} waiting slots.</small>
          {current?.status === 'blocked' && <p className="attention">Current work waits: {current.stopReason}</p>}
        </> : <>
          <p>{current && activityAssigned(current) ? `Replaces ${activityName(current.order)} and its ${current.queue.length} queued orders. Unfinished cycle progress is discarded.` : 'Starts new work for the Tender.'} Completed output, pending rewards and other workers are kept.</p>
          {preview?.waiting && <p className="attention">Will wait: {preview.waiting}</p>}
        </>}
        {current && activityAssigned(current) && <small>Current order: {activityName(current.order)} · {current.remainingCount === null ? 'Continuous' : `${number(current.remainingCount)} remaining`}.</small>}
        {!!current?.queue.length && <div className="stack tight">
          <h4>Existing waiting orders</h4>
          <ol>{current.queue.map((entry, index) => <li key={index}>{activityName(entry)} · {number(entry.count ?? 1)} {entry.kind === 'battle' ? 'encounters' : 'cycles'}</li>)}</ol>
        </div>}
        <small className="muted">This preview follows current work and eligibility. Your zone, quantity and placement stay fixed; the action checks current state when it runs.</small>
      </section>}
      {error && <p className="shortfall">Cannot {placement === 'queue' ? 'queue' : 'start'} patrol: {error}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || Boolean(error) || !order}>{placement === 'queue' ? 'Queue finite patrol' : 'Start finite patrol'}</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
