import { GEAR_DEFINITIONS } from '../data/index.ts'
import { inventoryCapacity, inventorySlotsUsed } from '../game/progression.ts'
import type { Activity, PlayerView } from '../game/types.ts'
import { Amounts } from './shared.tsx'
import { SourceList } from './item-links.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { budName, itemName, number } from './view-model.ts'
import { productionRecovery } from './production-recovery-model.ts'

export function ProductionRecovery({ state, activity, close }: { state: PlayerView; activity: Activity; close: () => void }) {
  const orders = productionRecovery(state, activity)
  if (!orders.length) return null
  return <details className="stack tight">
    <summary>Requirements and recovery for {budName(state, activity.workerId)}</summary>
    <section className="stack tight" aria-label={`${budName(state, activity.workerId)} production recovery`}>
      <p className="muted">Inputs below are for each order’s next cycle, checked separately against current stock. They are not reserved or added together. Finite material previews use remaining current cycles and configured queued cycles.</p>
      {activity.status === 'paused' ? <p>Paused work needs an explicit Resume.</p> : activity.status === 'blocked' && <p>Material and storage blocks resume automatically once the requirements are met.</p>}
      {activity.reserveHeld && <p>This cycle has earned its time and is waiting to consume inputs. When the production floor and inputs allow it, the cycle completes without repeating that time. Explicitly paused work still needs Resume.</p>}
      {activity.status === 'blocked' && activity.stopReason?.includes('Inventory full') && <a href="#inventory" onClick={close}>Make room in inventory</a>}
      {orders.map(entry => <article className="surface subtle stack tight" key={entry.position} aria-label={`${entry.position === 0 ? 'Current' : `Queued ${entry.position}`} ${entry.label} recovery`}>
        <h4>{entry.position === 0 ? 'Current order' : `Queued order ${entry.position}`} · {entry.label}</h4>
        {entry.missing.length ? <p className="shortfall">Missing prerequisites: {entry.missing.join('; ')}.</p> : <small>Known level, zone and blueprint prerequisites met.</small>}
        {entry.inputs.length ? <ul className="clean-list stack tight">{entry.inputs.map(input => <li key={input.id}>
          <strong>{itemName(input.id)}: need {number(input.required)} · own {number(input.owned)} · missing {number(input.missing)}</strong>
          {input.floor !== undefined && <p>Production floor {number(input.floor)} · Protected {number(input.protected!)} · Spendable {number(input.spendable!)} · Floor deficit {number(input.floorDeficit!)}. Missing includes the floor and this cycle’s consumption.</p>}
          <details><summary>Sources for {itemName(input.id)}</summary><SourceList state={state} itemId={input.id} onNavigate={close} /></details>
        </li>)}</ul> : entry.order?.kind === 'craft' && <small>Inputs for one cycle are currently available.</small>}
        {entry.order && <MaterialPlanner state={state} order={entry.order} onNavigate={close} />}
      </article>)}
    </section>
  </details>
}

/** Output is keyed by production lane, not always by a currently assigned worker. */
export function PendingProduction({ state, close }: { state: PlayerView; close: () => void }) {
  const pending = Object.entries(state.pendingRewards)
  if (!pending.length) return null
  return <section className="surface stack tight" aria-label="Pending production output">
    <h3>Completed output waiting for space</h3>
    <p>Inventory: {inventorySlotsUsed(state)}/{inventoryCapacity(state)} slots. Waiting output is kept even if its worker is stopped or reassigned. It is collected automatically when space allows.</p>
    {pending.map(([lane, reward]) => <div className="stack tight" key={lane}>
      <strong>{lane === 'tender' ? 'Tender' : lane} output</strong>
      <Amounts items={reward.items} />
      {reward.gear.map(gear => <small key={gear.id}>{GEAR_DEFINITIONS[gear.definitionId]?.name ?? 'Unavailable equipment definition'} +{gear.bonus}</small>)}
    </div>)}
    <a href="#inventory" onClick={close}>Manage inventory space</a>
  </section>
}
