import { useState } from 'react'
import { GATHER_BONUS_DROP, GEAR_DEFINITIONS, RECIPES, SPECIES } from '../data/index.ts'
import { gearBonusOdds, masteryBreakpoints } from '../game/mastery.ts'
import { levelForXp, workerCapacity } from '../game/progression.ts'
import { activityAssigned } from '../game/breeding.ts'
import { activityDuration, orderSkill } from '../game/activities.ts'
import { MAX_ORDER_COUNT, TENDER_ID } from '../game/limits.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import { queueActionSnapshot } from '../game/queue-actions.ts'
import { equipRequirements, queueRequirements, unmet, workRequirements } from '../game/requirements.ts'
import type { Activity, ActivityOrder, Bud, Gear, PlayerView, ProductionSkill } from '../game/types.ts'
import { Amounts, BudMark, Empty } from './shared.tsx'
import { activityName, budName, budOptionLabel, duration, itemName, number } from './view-model.ts'
import { GetLinks, UsedIn } from './item-links.tsx'
import { ItemMark } from './production-elements.tsx'
import { productionOptions, productionPreparation, sameOrder } from './production-model.ts'
import { ProductionPlans } from './production-plans.tsx'
import { ProductionReplenishment } from './production-replenishment.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { WorkerComparison } from './worker-comparison.tsx'
import { compareProductionWorker } from './worker-model.ts'
import { ProductionChainControls } from './production-chains.tsx'
import { ProductionReserves } from './production-reserves.tsx'
import { FiniteGathering } from './finite-gathering.tsx'
import type { ProductionOption } from './production-model.ts'
import type { GamePanelProps } from './shared.tsx'
import './production.css'

export function ActivityMonitor(props: GamePanelProps) {
  const activities = Object.values(props.state.activities).filter(activityAssigned)
  return <section className="stack" aria-label="Active assignments">
    <div className="spread"><h2>Activities</h2><small>{activities.filter((activity) => activity.nextAt !== null).length} running</small></div>
    {activities.length === 0 ? <Empty>No active assignments.</Empty> : activities.map((activity) => <Assignment key={activity.workerId} {...props} activity={activity} />)}
  </section>
}

export function Assignment({ activity, state, now, disabled, run, onEditQueuedProduction, onLimitContinuousProduction, onExtendFiniteProduction }: GamePanelProps & { activity: Activity }) {
  const running = activity.nextAt !== null
  const assigned = activityAssigned(activity)
  const remaining = running ? Math.max(0, activity.nextAt! - now) : activity.remainingMs
  const elapsed = Math.max(0, Math.min(activity.durationMs, activity.durationMs - remaining))
  return <div className="assignment-strip stack tight">
    <div className="spread"><strong>{activityName(activity.order)}</strong><small>{budName(state, activity.workerId)}</small></div>
    <progress max={activity.durationMs} value={elapsed} aria-label={`${activityName(activity.order)} cycle progress`} />
    <div className="spread"><small className={running ? 'cycle' : 'attention'}>{running ? remaining ? duration(remaining) : 'Resolving…' : activity.stopReason ?? 'Paused'}{assigned && activity.remainingCount !== null && ` · ${number(activity.remainingCount)} left`}</small>
      {assigned && <div className="row">
        {activity.order.kind !== 'battle' && activity.status !== 'complete' && activity.remainingCount === null && productionOrderCount(activity.order) === null
          && <button className="small quiet" aria-label={`Limit ${activityName(activity.order)} cycles`} disabled={disabled} onClick={() => onLimitContinuousProduction(activity.workerId)}>Limit cycles</button>}
        {activity.order.kind !== 'battle' && activity.status !== 'complete' && activity.remainingCount !== null && activity.remainingCount > 0 && productionOrderCount(activity.order) !== null
          && <button className="small quiet" aria-label={`Add ${activityName(activity.order)} cycles`} disabled={disabled} onClick={() => onExtendFiniteProduction(activity.workerId)}>Add cycles</button>}
        {(running || activity.status === 'blocked') && <button className="small quiet" disabled={disabled} onClick={() => void run({ type: 'pauseActivity', workerId: activity.workerId })}>Pause</button>}
        {!running && activity.status === 'paused' && <button className="small quiet" disabled={disabled} onClick={() => void run({ type: 'resumeActivity', workerId: activity.workerId })}>Resume</button>}
        <button className="small quiet" disabled={disabled} onClick={() => void run({ type: 'stopActivity', workerId: activity.workerId })}>Stop</button>
      </div>}
    </div>
    <ActivityQueue {...{ activity, state, disabled, run, onEditQueuedProduction }} />
    {activity.status === 'blocked' && activity.stopReason?.includes('Inventory full') && <a className="assignment-storage" href="#inventory">Manage inventory</a>}
  </div>
}

/** Shared waiting-order controls for production assignments and the Tender's patrol. */
export function ActivityQueue({ activity, state, disabled, run, onEditQueuedProduction }: Pick<GamePanelProps, 'state' | 'disabled' | 'run' | 'onEditQueuedProduction'> & { activity: Activity }) {
  if (!activity.queue.length) return null
  return <ol className="assignment-queue clean-list" aria-label={`${budName(state, activity.workerId)} queue`}>{activity.queue.map((order, index) => {
    const name = activityName(order), count = order.count ?? 1, last = index === activity.queue.length - 1
    const inputs = order.kind === 'craft' ? Object.fromEntries(Object.entries(RECIPES[order.recipeId].inputs).map(([id, amount]) => [id, amount * count])) : null
    const removeExpected = queueActionSnapshot(state, activity.workerId, { type: 'removeQueued', index })
    const upExpected = index > 0 ? queueActionSnapshot(state, activity.workerId, { type: 'moveQueued', index, to: index - 1 }) : undefined
    const downExpected = !last ? queueActionSnapshot(state, activity.workerId, { type: 'moveQueued', index, to: index + 1 }) : undefined
    return <li key={index} className="queue-entry stack tight">
      <div className="spread"><span><small>{index + 1}.</small> <strong>{name} × {number(count)}</strong></span>
        <span className="row">
          {order.kind !== 'battle' && productionOrderCount(order) !== null && <button className="small quiet" aria-label={`Edit ${name} quantity`} disabled={disabled} onClick={() => onEditQueuedProduction(activity.workerId, index)}>Edit count</button>}
          <button className="small quiet" aria-label={`Move ${name} up`} disabled={disabled || index === 0} onClick={() => { if (!disabled && upExpected) void run({ type: 'moveQueued', workerId: activity.workerId, index, to: index - 1, expected: upExpected }) }}>Up</button>
          <button className="small quiet" aria-label={`Move ${name} down`} disabled={disabled || last} onClick={() => { if (!disabled && downExpected) void run({ type: 'moveQueued', workerId: activity.workerId, index, to: index + 1, expected: downExpected }) }}>Down</button>
          <button className="small quiet" aria-label={`Remove ${name} from queue`} disabled={disabled} onClick={() => { if (!disabled) void run({ type: 'removeQueued', workerId: activity.workerId, index, expected: removeExpected }) }}>Remove</button>
        </span></div>
      {inputs && <Amounts items={inputs} inventory={state.inventory} />}
    </li>
  })}</ol>
}

function CraftQuantity({ continuous, setContinuous, count, setCount }: {
  continuous: boolean; setContinuous: (value: boolean) => void; count: number; setCount: (value: number) => void
}) {
  return <div className="craft-quantity">
    <label>Make<select value={continuous ? 'continuous' : 'quantity'} onChange={(event) => setContinuous(event.target.value === 'continuous')}><option value="quantity">Quantity</option><option value="continuous">Continuously</option></select></label>
    {!continuous && <label>Quantity<input type="number" min={1} max={MAX_ORDER_COUNT} value={count} onChange={(event) => setCount(Math.max(1, Math.min(MAX_ORDER_COUNT, Number(event.target.value) || 1)))} /></label>}
  </div>
}

function QueueButton({ state, disabled, run, workerId, order }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & { workerId: string; order: ActivityOrder }) {
  // Queueing only means something behind assigned work; starting fresh uses Make.
  if (order.kind !== 'craft' || !activityAssigned(state.activities[workerId])) return null
  const reason = unmet([...workRequirements(state, order), ...queueRequirements(state, workerId, order)])?.label
  const name = activityName(order)
  return <>
    <button aria-label={`Queue ${name}`} disabled={disabled || Boolean(reason)} onClick={() => void run({ type: 'queueActivity', workerId, order })}>Queue after current</button>
    {reason && <small className="attention">{reason}</small>}
  </>
}

export function OrderControls({ state, disabled, run, order, startLabel, locked, startBlocked, workers, maker, initialCount = 1 }: GamePanelProps & {
  order: ActivityOrder; startLabel: string; locked?: string; startBlocked?: string; workers?: PlayerView['buds']; maker?: boolean; initialCount?: number
}) {
  const [worker, setWorker] = useState(TENDER_ID)
  const [count, setCount] = useState(initialCount)
  const [continuous, setContinuous] = useState(false)
  const [markMaker, setMarkMaker] = useState(false)
  const candidates = workers ?? state.buds
  const workerId = worker
  const unavailable = worker !== TENDER_ID && !candidates.some(bud => bud.id === worker)
  const current = state.activities[workerId]
  const active = current?.nextAt !== null && sameOrder(current?.order, order)
  const namedAction: ActivityOrder = order.kind === 'craft' ? { ...order, count: continuous ? null : count, ...(maker ? { markMaker } : {}) } : order
  const workerPreview = namedAction.kind !== 'battle' ? compareProductionWorker(state, workerId, [namedAction], 'order') : undefined
  return <div className="action-area stack tight">
    {(candidates.length > 0 || unavailable) && <label>Worker<select value={workerId} onChange={(event) => setWorker(event.target.value)}><option value={TENDER_ID}>Tender</option>{unavailable && <option value={workerId} disabled>Unavailable worker</option>}{candidates.map((bud) => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)}</option>)}</select></label>}
    {order.kind === 'craft' && <CraftQuantity {...{ continuous, setContinuous, count, setCount }} />}
    {maker && <label className="check"><input type="checkbox" checked={markMaker} onChange={(event) => setMarkMaker(event.target.checked)} /> Maker signature</label>}
    {namedAction.kind !== 'battle' && <MaterialPlanner state={state} order={namedAction} />}
    {namedAction.kind !== 'battle' && <WorkerComparison state={state} orders={[namedAction]} mode="order" selectedId={workerId} onSelect={setWorker} disabled={disabled} />}
    {workerPreview?.error && <small className="attention">{workerPreview.error}</small>}
    {workerPreview?.displaced.length ? <small className="attention">Starting also unassigns {workerPreview.displaced.map(id => budName(state, id)).join(', ')}.</small> : null}
    <button className="primary" aria-label={startLabel} disabled={disabled || Boolean(locked) || Boolean(workerPreview?.error) || (active && order.kind !== 'craft')} onClick={() => void run({ type: 'startActivity', order: namedAction, workerId })}>{active && order.kind !== 'craft' ? 'Active' : startLabel}</button>
    {!locked && <QueueButton {...{ state, disabled, run, workerId }} order={namedAction} />}
    {order.kind === 'craft' && <ProductionReplenishment {...{ state, disabled, run }} recipeId={order.recipeId} initialWorkerId={workerId} />}
    {namedAction.kind === 'craft' && <ProductionChainControls {...{ state, disabled, run, workerId }} order={namedAction} />}
    {order.kind === 'craft' && activityAssigned(current) && <small>Make now replaces the current order and its queue.</small>}
    {(locked || startBlocked) && <small className="attention">{locked ?? startBlocked}</small>}
  </div>
}

export function ProductionPanel({ skill, focus, ...props }: GamePanelProps & { skill: ProductionSkill; focus: string | null }) {
  const { state, disabled, run, now } = props
  const options = productionOptions(state, skill)
  const tender = state.activities[TENDER_ID]
  const tenderHere = tender && orderSkill(tender.order) === skill
  const preparation = productionPreparation(skill, focus)
  // App remounts changed routes; manual selection consumes this visit's count seed.
  const [seeded, setSeeded] = useState(preparation.status === 'ready')
  const [selection, setSelection] = useState(() => preparation.status === 'ready' ? preparation.recipeId
    : focus ?? options.find(option => sameOrder(tender?.order, option.order))?.key ?? options[0]?.key ?? '')
  const selected = options.find((option) => option.key === selection) ?? options.find((option) => sameOrder(tender?.order, option.order)) ?? options[0]
  const level = levelForXp(state.xp[skill])
  const gather = selected?.order.kind === 'gather'
  const output = gather ? 1 + state.upgrades.tool + Number(state.foodUntil > now) : selected?.quantity ?? 1
  if (preparation.status === 'unavailable') return <div className="production-page stack">
    <header className="section-heading"><h1 tabIndex={-1}>{skill}</h1></header>
    <section className="surface stack" aria-label="Unavailable production preparation">
      <h2>Production preparation unavailable</h2>
      <p>This recipe and cycle count cannot be prepared for {skill}. Open {skill} to choose an activity.</p>
      <a href={`#${skill.toLowerCase()}`}>Open {skill}</a>
    </section>
  </div>
  return <div className="production-page stack">
    <header className="section-heading production-heading"><h1 tabIndex={-1}>{skill}</h1><div className="row"><span className="tag live">Lv {level}</span><small>{number(state.xp[skill])} XP</small></div></header>
    <div className="production-layout">
      <div className="production-detail stack">
        <section className="surface stack" aria-label="Tender activity">
          <div className="spread"><h2>Tender</h2><span className="status-light" data-running={Boolean(tenderHere && tender.nextAt !== null)}>{tenderHere && activityAssigned(tender) ? 'Assigned' : 'Ready'}</span></div>
          {gather && state.mealPlan && <small className="muted">{(state.inventory[state.mealPlan.itemId] ?? 0) > state.mealPlan.reserve ? `Keep fed: ${itemName(state.mealPlan.itemId)} · ${number((state.inventory[state.mealPlan.itemId] ?? 0) - state.mealPlan.reserve)} above reserve` : `Keep fed: out of ${itemName(state.mealPlan.itemId)}; gathering continues without the bonus`}</small>}
          {tenderHere ? <Assignment {...props} activity={tender} /> : <p className="muted">{tender && activityAssigned(tender) ? `Working on ${activityName(tender.order)}` : 'Choose an activity.'}</p>}
        </section>
        {selected && <section className="surface production-focus stack" aria-label={`${selected.label} details`}>
          <div className="production-specimen"><ItemMark id={selected.itemId} large /><div><h2>{selected.label}</h2><small>{number(state.inventory[selected.itemId] ?? state.equipment.filter((gear) => gear.definitionId === selected.itemId).length)} owned</small></div></div>
          <div className="production-rewards"><div><small>Output</small><strong>×{output}</strong></div><div><small>Cycle</small><strong>{duration(selected.durationMs)}</strong></div><div><small>XP</small><strong>+{selected.xp}</strong></div></div>
          {selected.inputs && <div className="stack tight"><h3>Ingredients</h3><Amounts items={selected.inputs} inventory={state.inventory} />{Object.keys(selected.inputs).map((id) => <GetLinks key={id} state={state} itemId={id} />)}</div>}
          {selected.gear && <GearQuality state={state} gearId={selected.itemId} level={level} />}
          <div className="stack tight"><h3>Used in</h3><UsedIn state={state} itemId={selected.itemId} /></div>
          {gather ? <div className="bonus-drop"><ItemMark id={GATHER_BONUS_DROP.itemId} /><span>{itemName(GATHER_BONUS_DROP.itemId)}<small>{GATHER_BONUS_DROP.chance * 100}% chance · +{GATHER_BONUS_DROP.quantity}</small></span></div>
            : <OrderControls {...props} key={`${selected.key}/${seeded ? 'prepared' : 'manual'}`} order={selected.order} startLabel={`Make ${selected.label}`} locked={selected.requirement} maker={selected.gear}
              initialCount={seeded && preparation.status === 'ready' && selected.key === preparation.recipeId ? preparation.count : 1} />}
        </section>}
        <SkillBudPanel {...props} skill={skill} options={options} />
      </div>
      <section className="surface resource-list stack tight" aria-label={`${skill} activities`}>
        <div className="spread"><h2>{gather ? 'Resources' : 'Recipes'}</h2><small>{options.filter((option) => !option.requirement).length}/{options.length}</small></div>
        <FiniteGathering {...props} skill={skill} options={options} initialNodeId={selected?.order.kind === 'gather' ? selected.order.nodeId : undefined} />
        <div className="resource-options">{options.map((option) => {
          const running = tender?.nextAt !== null && sameOrder(tender?.order, option.order)
          return <button key={option.key} className="resource-option" data-selected={selected?.key === option.key} data-active={running} aria-label={`${option.order.kind === 'gather' ? 'Gather' : 'Select'} ${option.label}`} aria-pressed={running} disabled={disabled || (option.order.kind === 'gather' && Boolean(option.requirement))} onClick={() => {
            setSeeded(false)
            setSelection(option.key)
            if (option.order.kind === 'gather' && !running) void run({ type: 'startActivity', workerId: TENDER_ID, order: option.order })
          }}>
            <ItemMark id={option.itemId} /><span className="resource-copy"><strong>{option.label}</strong><small>{duration(option.durationMs)} <span>·</span> +{option.xp} XP</small></span>
            <span className="resource-end"><small className="resource-requirement">{option.requirement ?? ''}</small><span className="numeric">{number(state.inventory[option.itemId] ?? state.equipment.filter((gear) => gear.definitionId === option.itemId).length)}</span></span>
          </button>
        })}</div>
      </section>
    </div>
    <ProductionPlans {...props} />
    <ProductionReserves {...props} />
  </div>
}

function GearQuality({ state, gearId, level }: { state: PlayerView; gearId: string; level: number }) {
  const definition = GEAR_DEFINITIONS[gearId]
  const next = masteryBreakpoints(gearId).find((entry) => entry.level > level)
  const equip = equipRequirements(state, { definitionId: gearId } as Gear)[0]
  return <div className="stack tight" aria-label="Gear quality">
    <h3>Gear quality</h3>
    <small>Bonus odds at Crafting {level}</small>
    <ul className="gear-odds row">{gearBonusOdds(gearId, level).map((odds) => <li key={odds.bonus} className="tag">+{odds.bonus} {odds.percent}%</li>)}</ul>
    <small>{next ? `At Crafting ${next.level} the +${next.bonus} roll is no longer possible` : 'Best odds reached'}</small>
    {equip && <small>Equip requires {equip.label}</small>}
    <small>Techniques: {definition.techniques.join(', ')}</small>
  </div>
}

function SkillBudPanel({ skill, options, ...props }: GamePanelProps & { skill: ProductionSkill; options: ProductionOption[] }) {
  const { state, disabled, run } = props
  const assigned = Object.values(state.activities).find((activity) => activity.workerId !== TENDER_ID && orderSkill(activity.order) === skill && activityAssigned(activity))
  const candidates = state.buds.filter((bud) => SPECIES[bud.speciesId].aptitudes.includes(skill) && !state.formation.includes(bud.id) && state.breeding?.primaryId !== bud.id && state.breeding?.secondaryId !== bud.id)
  const [selectedBud, setSelectedBud] = useState('')
  const budId = selectedBud || assigned?.workerId || candidates[0]?.id || ''
  const bud = candidates.find((candidate) => candidate.id === budId)
  return <section className="surface skill-bud stack" aria-label={`${skill} Bud`}>
    <div className="spread"><h2>{skill} Bud</h2><small>{assigned ? '1 / 1' : '0 / 1'}</small></div>
    {candidates.length || selectedBud ? <>
      <div className="bud-slot">{bud && <BudMark speciesId={bud.speciesId} large />}<label>Bud<select value={budId} disabled={disabled} onChange={(event) => setSelectedBud(event.target.value)}>{!bud && <option value={budId} disabled>Unavailable or committed worker</option>}{candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{budOptionLabel(state, candidate)}</option>)}</select></label></div>
      {bud ? <BudWorkPicker {...props} bud={bud} options={options} compact onSelectWorker={setSelectedBud} /> : <p className="attention">Selected worker is unavailable or committed. Choose another worker explicitly.</p>}
      {assigned && <Assignment {...props} activity={assigned} />}
      {assigned && assigned.workerId !== budId && <small>Replaces {budName(state, assigned.workerId)}.</small>}
      {!assigned && workerCapacity(state) === 0 && <small>Catch a Bud to unlock your first work slot.</small>}
    </> : <div className="empty-bud"><span aria-hidden="true">+</span><p>{state.buds.length ? `No available Bud with ${skill} aptitude.` : 'Your first helper is waiting.'}</p><a href={state.buds.length ? '#buds' : '#combat'}>{state.buds.length ? 'View collection' : 'Find a Bud'}</a></div>}
    {assigned && candidates.length === 0 && <button disabled={disabled} onClick={() => void run({ type: 'stopActivity', workerId: assigned.workerId })}>Unassign Bud</button>}
  </section>
}

export function BudWorkPicker({ bud, options, compact = false, onSelectWorker, ...props }: GamePanelProps & { bud: Bud; options?: ProductionOption[]; compact?: boolean; onSelectWorker?: (id: string) => void }) {
  const { state, disabled, run } = props
  const choices = options ?? SPECIES[bud.speciesId].aptitudes.flatMap((skill) => productionOptions(state, skill))
  const available = choices.filter((option) => !option.requirement)
  const current = state.activities[bud.id]
  const [choice, setChoice] = useState('')
  const [continuous, setContinuous] = useState(true)
  const [count, setCount] = useState(1)
  const selected = available.find((option) => option.key === choice) ?? available.find((option) => sameOrder(current?.order, option.order)) ?? available[0]
  const sameQuantity = selected?.order.kind !== 'craft' || current?.order.kind === 'craft'
    && (current.order.count === undefined ? 1 : current.order.count) === (continuous ? null : count)
  const active = current?.nextAt !== null && selected && sameOrder(current?.order, selected.order) && sameQuantity
  const occupied = state.formation.includes(bud.id) || state.breeding?.primaryId === bud.id || state.breeding?.secondaryId === bud.id
  const otherWorker = selected && Object.values(state.activities).find((activity) => activity.workerId !== TENDER_ID && activity.workerId !== bud.id && activityAssigned(activity) && orderSkill(activity.order) === selected.skill)
  const workCount = Object.values(state.activities).filter((activity) => activity.workerId !== TENDER_ID && activityAssigned(activity)).length
  const noSlot = !activityAssigned(current) && !otherWorker && workCount >= workerCapacity(state)
  const order: ActivityOrder | undefined = selected?.order.kind === 'craft' ? { ...selected.order, count: continuous ? null : count } : selected?.order
  if (!available.length) return <small>No unlocked work for this Bud yet.</small>
  return <div className="stack tight bud-work-picker">
    <label>{compact ? 'Activity' : 'Work assignment'}<select value={selected!.key} disabled={disabled || occupied} onChange={(event) => setChoice(event.target.value)}>{available.map((option) => <option value={option.key} key={option.key}>{compact ? '' : `${option.skill} · `}{option.label}</option>)}</select></label>
    {selected?.order.kind === 'craft' && <CraftQuantity {...{ continuous, setContinuous, count, setCount }} />}
    {selected && <small className="bud-efficiency">{duration(activityDuration(state, bud.id, selected.order))} per cycle · +{selected.xp} Bud XP</small>}
    {order && order.kind !== 'battle' && <WorkerComparison state={state} orders={[order]} mode="order" selectedId={bud.id} onSelect={onSelectWorker ? id => { setChoice(selected!.key); onSelectWorker(id) } : undefined} selectTender={false} disabled={disabled} />}
    <button className="primary" disabled={disabled || occupied || noSlot || Boolean(active)} onClick={() => { if (order) void run({ type: 'startActivity', workerId: bud.id, order }) }}>{active ? 'Assigned' : `Assign ${budName(state, bud.id)}`}</button>
    {order && <QueueButton {...{ state, disabled: disabled || occupied, run }} workerId={bud.id} order={order} />}
    {occupied && <small>In {state.formation.includes(bud.id) ? 'formation' : 'breeding'}.</small>}
    {noSlot && <small>All {workerCapacity(state)} Bud work slots are used. <a href="#inventory">Upgrade capacity</a></small>}
    {otherWorker && !compact && <small>Replaces {budName(state, otherWorker.workerId)} in {selected!.skill}.</small>}
  </div>
}
