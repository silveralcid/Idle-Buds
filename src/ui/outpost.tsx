import { useEffect, useRef, useState } from 'react'
import { CAPTURE_ITEMS, FOOD_DURATION, GEAR_DEFINITIONS, ITEM_DEFINITIONS, UPGRADES, ZONES } from '../data/index.ts'
import { activityAssigned } from '../game/breeding.ts'
import { canReceiveGear, inventoryCapacity, inventorySlotsUsed, upgradeRequirement, workerCapacity } from '../game/progression.ts'
import { equipRequirements, unmet, upgradeRequirements } from '../game/requirements.ts'
import { TENDER_ID } from '../game/limits.ts'
import type { WorldView } from '../../server/world-types.ts'
import type { AdvanceSummary, Gear, GearSlot, PlayerView, Upgrade } from '../game/types.ts'
import { nextGoals, openingGuide, trackedGoal } from './goals-model.ts'
import type { Goal } from './goals-model.ts'
import { MarketStanding, SourceList, UsedIn } from './item-links.tsx'
import { Amounts, Empty } from './shared.tsx'
import { budName, duration, itemName, number } from './view-model.ts'
import type { GamePanelProps } from './shared.tsx'
import { ItemMark } from './production-elements.tsx'
import { MAX_PINS, pinnedTargets } from './pins-model.ts'
import { PinButton, type PinControls } from './pins.tsx'
import { AcquisitionTracking, EquipmentAcquisition, WatchButton, type AcquisitionControls } from './acquisition.tsx'
import './production.css'

export function OutpostHero({ state }: { state: PlayerView }) {
  const zone = ZONES[state.zoneId]
  return <header className="hero surface">
    <div className="portal-art" aria-hidden="true"><i /><b /><span /></div>
    <div className="stack tight">
      <small className="designation">NEON FRONTIER</small>
      <h1 tabIndex={-1}>Your outpost</h1>
      <p>{zone.description}</p>
    </div>
    <dl className="stat-line">
      <div><dt>Coins</dt><dd>{number(state.coins)}</dd></div>
      <div><dt>Buds</dt><dd>{number(state.buds.length)}</dd></div>
      <div><dt>Zone access</dt><dd>{state.unlockedZones.length}/{Object.keys(ZONES).length}</dd></div>
    </dl>
  </header>
}

export function FieldGuide({ state }: { state: PlayerView }) {
  const steps = openingGuide(state)
  if (steps.every((step) => step.done)) return null
  const next = steps.find((step) => !step.done)!
  return <section className="surface stack" aria-label="First expedition">
    <div className="spread"><h2>First expedition</h2><small>{steps.filter((step) => step.done).length}/{steps.length}</small></div>
    <div className="spread"><div className="stack tight"><strong>{next.title}</strong><small>{next.detail}</small></div><a className="button primary" href={next.href}>{next.button}</a></div>
    <details><summary>View steps</summary><ol className="guide">{steps.map((step) => <li className="row" key={step.title} data-done={step.done}>
      <div className="guide-copy"><strong>{step.title}{step.done && <span className="tag live">Complete</span>}</strong><p className="muted">{step.detail}</p></div>
    </li>)}</ol></details>
  </section>
}

function GoalCard({ goal, complete, controls }: { goal: Goal; complete?: boolean; controls?: PinControls }) {
  return <article className="surface stack goal" aria-label={goal.title}>
    <div className="spread"><h3>{goal.title}</h3><span className={goal.ready ? 'tag live' : 'tag'}>{complete ? 'Complete' : goal.ready ? 'Ready' : 'Locked'}</span></div>
    <p className="muted">{goal.detail}</p>
    <ul className="clean-list goal-requirements">{goal.requirements.map((requirement) => <li key={requirement.label} className={requirement.met ? '' : 'shortfall'}>
      <span aria-hidden="true">{requirement.met ? '✓' : '○'}</span> <span className="sr-only">{requirement.met ? 'Met:' : 'Needed:'}</span>
      {requirement.link && !requirement.met ? <a href={requirement.link.href}>{requirement.label}</a> : requirement.label}
    </li>)}</ul>
    <a className={goal.ready ? 'button primary' : 'button'} href={goal.action.href}>{goal.action.label}</a>
    {controls && <PinButton id={`goal:${goal.id}`} title={goal.title} {...controls} />}
  </article>
}

export function NextGoals({ state, ...controls }: { state: PlayerView } & PinControls) {
  const [expanded, setExpanded] = useState(false)
  const goals = nextGoals(state, 8)
  if (!goals.length) return null
  return <section className="surface stack" aria-label="Next goals">
    <h2>Next goals</h2>
    <div className="grid">{(expanded ? goals : goals.slice(0, 3)).map((goal) => <GoalCard key={goal.id} goal={goal} controls={trackedGoal(state, goal.id) ? controls : undefined} />)}</div>
    {goals.length > 3 && <button className="quiet" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer goals' : `Show more goals (${goals.length - 3})`}</button>}
  </section>
}

export function PinnedObjectives({ state, stored, ...controls }: { state: PlayerView; stored: boolean } & PinControls) {
  const targets = pinnedTargets(state, controls.pins)
  return <section className="surface stack" aria-label="Pinned objectives">
    <div className="spread"><h2>Pinned objectives</h2><small>{targets.length}/{MAX_PINS} pinned</small></div>
    <p className="muted">Track up to {MAX_PINS} goals or milestones. Pins apply to this account in this browser. Progress updates from your game save.</p>
    {!stored && <p className="attention">This browser cannot save preferences. Your pins will reset when this tab closes.</p>}
    {targets.length ? <div className="grid">{targets.map((target) => target.kind === 'goal'
      ? <GoalCard key={target.id} goal={target.goal} complete={target.complete} controls={controls} />
      : target.kind === 'objective' ? <article className="surface stack" key={target.id} aria-label={target.objective.title}>
        <div className="spread"><h3>{target.objective.title}</h3><span className={target.objective.complete ? 'tag live' : 'tag'}>{target.objective.complete ? 'Complete' : 'In progress'}</span></div>
        <strong>Progress: {target.objective.done} / {target.objective.total}</strong>
        <p className="muted">{target.objective.detail}</p>
        {target.objective.requirements.length > 0 && <p className="shortfall">Preparation needed: {target.objective.requirements.join('; ')}.</p>}
        <a href={target.objective.action.href}>{target.objective.action.label}</a>
        <PinButton id={target.id} title={target.objective.title} {...controls} />
      </article> : <article className="surface stack" key={target.id} aria-label="Unavailable objective">
        <h3>Unavailable objective</h3><p className="muted">This saved goal or milestone is no longer available. You can unpin it and choose another.</p>
        <PinButton id={target.id} title="unavailable objective" {...controls} />
      </article>)}</div> : <p>No objectives pinned. Choose a goal below or a milestone in <a href="#statistics">Statistics</a>.</p>}
    {targets.length >= MAX_PINS && <p className="muted">Unpin an objective to make room for another.</p>}
    <a href="#statistics">Browse milestones</a>
  </section>
}

export function OverviewGuidance({ state, guide, stored, ...controls }: { state: PlayerView; guide: boolean; stored: boolean } & PinControls) {
  return <>
    <PinnedObjectives state={state} stored={stored} {...controls} />
    {guide && openingGuide(state).some((step) => !step.done) ? <FieldGuide state={state} /> : <>
      <NextGoals state={state} {...controls} />
      <section className="surface stack" aria-label="Quick links"><h2>Your next move</h2><div className="row"><a className="button" href="#mining">Gather</a><a className="button" href="#combat">Battle</a><a className="button" href="#buds">Manage Buds</a></div></section>
    </>}
  </>
}

export function ReturnSummary({ state, summary, dismiss }: { state: PlayerView; summary: AdvanceSummary; dismiss: () => void }) {
  return <section className="surface line stack" aria-label="While you were away">
    <div className="spread"><h2>While you were away</h2><button className="quiet small" onClick={dismiss}>Dismiss summary</button></div>
    <p>{number(summary.cycles)} completed {summary.cycles === 1 ? 'cycle' : 'cycles'} over {duration(summary.simulatedMs)} of activity time.</p>
    {Object.keys(summary.items).length > 0 && <Amounts items={summary.items} />}
    <ul className="amounts">
      {summary.coins > 0 && <li><strong>+{number(summary.coins)}</strong> coins</li>}
      {summary.catches > 0 && <li><strong>+{number(summary.catches)}</strong> Buds</li>}
      {summary.eggs > 0 && <li><strong>+{number(summary.eggs)}</strong> eggs</li>}
      {Object.entries(summary.budXp).map(([id, xp]) => <li key={id}><strong>+{number(xp)}</strong> {budName(state, id)} XP</li>)}
      {Object.entries(summary.xp).map(([skill, xp]) => <li key={skill}><strong>+{number(xp)}</strong> {skill} XP</li>)}
    </ul>
    {summary.discardedMs > 0 && <p className="attention">The offline limit was reached. {duration(summary.discardedMs)} fell outside the catch-up window.</p>}
    {summary.stopped.length > 0 && <ul className="clean-list">{summary.stopped.map(({ workerId, reason }) => <li key={workerId}>{budName(state, workerId)} · {reason}</li>)}</ul>}
  </section>
}

interface InventoryEntry { key: string; itemId: string; label: string; count: number; kind: 'materials' | 'consumables' | 'equipment'; gear?: Gear }

function KeepFed({ state, now, disabled, run, itemId, label, stock }: GamePanelProps & { itemId: string; label: string; stock: number }) {
  const plan = state.mealPlan
  const active = plan?.itemId === itemId
  const [reserve, setReserve] = useState(String(active ? plan.reserve : 0))
  const keep = Math.min(10_000, Math.max(0, Math.floor(Number(reserve)) || 0))
  const above = Math.max(0, stock - (active ? plan.reserve : keep))
  return <div className="stack tight" aria-label="Keep fed">
    <h3>Keep fed</h3>
    {state.foodUntil > now && <small>Meal bonus · {duration(state.foodUntil - now)} left</small>}
    <label>Keep at least<input type="number" min="0" max="10000" step="1" value={reserve} disabled={active} onChange={(event) => setReserve(event.target.value)} /></label>
    {active ? <button disabled={disabled} onClick={() => void run({ type: 'setMealPlan', itemId: null })}>Stop keeping fed</button>
      : <button className="primary" disabled={disabled} aria-label={`Keep fed with ${label}`} onClick={() => void run({ type: 'setMealPlan', itemId, reserve: keep })}>Keep fed with {label}</button>}
    <small>{number(above)} above the reserve. Covers about {duration(above * FOOD_DURATION[itemId])} of gathering. When supplies run out, gathering continues without the bonus.</small>
  </div>
}

export function InventoryPanel(props: GamePanelProps & AcquisitionControls & { focus: string | null; world?: WorldView | null; marketUnavailable: boolean }) {
  const { state, now, disabled, run } = props
  const capacity = inventoryCapacity(state)
  const used = inventorySlotsUsed(state)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedKey, setSelectedKey] = useState(props.focus && props.focus !== 'upgrades' ? props.focus : '')
  const upgrades = useRef<HTMLDetailsElement>(null)
  const inspector = useRef<HTMLElement>(null)
  const gearEntries: InventoryEntry[] = state.equipment.map((gear) => ({ key: gear.id, itemId: gear.definitionId, label: GEAR_DEFINITIONS[gear.definitionId].name, count: 1, kind: 'equipment', gear }))
  const entries: InventoryEntry[] = [...Object.entries(state.inventory).filter(([, amount]) => amount > 0).map(([id, amount]): InventoryEntry => ({ key: id, itemId: id, label: itemName(id), count: amount, kind: id in FOOD_DURATION || id in CAPTURE_ITEMS || id === 'brood-tonic' ? 'consumables' : 'materials' })), ...gearEntries.filter((entry) => !Object.values(state.loadout).includes(entry.key))]
    .sort((left, right) => left.label.localeCompare(right.label))
  const visible = entries.filter((entry) => (filter === 'all' || entry.kind === filter) && entry.label.toLowerCase().includes(query.toLowerCase()))
  const selected = [...entries, ...gearEntries].find((entry) => entry.key === selectedKey) ?? catalogEntry(state, selectedKey)
  const patrol = state.activities[TENDER_ID]
  const inCombat = patrol?.order.kind === 'battle' && activityAssigned(patrol)
  const reservations = Object.values(state.storageReservations).filter((reservation) => reservation.kind !== 'bud').length
  useEffect(() => {
    if (props.focus !== 'upgrades' || !upgrades.current) return
    upgrades.current.open = true
    upgrades.current.scrollIntoView({ block: 'start' })
  }, [props.focus])
  function inspect(key: string) {
    setSelectedKey(key)
    if (window.matchMedia('(max-width: 760px)').matches) window.requestAnimationFrame(() => inspector.current?.scrollIntoView({ block: 'nearest' }))
  }
  return <div className="stack">
    <header className="section-heading production-heading"><h1 tabIndex={-1}>Inventory</h1><span className={used >= capacity ? 'tag alert' : 'tag'}>{used}/{capacity} slots</span></header>
    <AcquisitionTracking state={state} world={props.world} marketUnavailable={props.marketUnavailable} stored={props.stored} equipmentWishes={props.equipmentWishes} setEquipmentWishes={props.setEquipmentWishes} marketWatches={props.marketWatches} setMarketWatches={props.setMarketWatches} />
    <div className="inventory-layout">
      <section className="surface stack" aria-label="Stored items">
        <div className="inventory-toolbar"><label>Search items<input type="search" placeholder="Find an item…" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label>Filter<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All items</option><option value="materials">Materials</option><option value="consumables">Consumables</option><option value="equipment">Equipment</option></select></label></div>
        {state.foodUntil > now && <span className="tag live">Meal bonus · {duration(state.foodUntil - now)}</span>}
        {visible.length ? <div className="inventory-grid">{visible.map((entry) => <button key={entry.key} className="inventory-slot" data-selected={selected?.key === entry.key} aria-label={`Inspect ${entry.label}${entry.gear ? ` +${entry.gear.bonus}` : ''}`} aria-pressed={selected?.key === entry.key} onClick={() => inspect(entry.key)}>
          <ItemMark id={entry.itemId} /><span className="inventory-item-name">{entry.label}</span><strong className="inventory-quantity">{entry.gear ? `+${entry.gear.bonus}` : number(entry.count)}</strong>
        </button>)}</div> : <Empty>{entries.length ? 'No items match this filter.' : <>Your inventory is empty. <a href="#mining">Gather Scrap</a></>}</Empty>}
        <div className="spread inventory-footer"><small>Unlimited stacks</small><div className="row"><a href="#buds">Buds ({state.buds.length})</a><a href="#nursery">Eggs ({state.eggs.length})</a></div></div>
        {reservations > 0 && <small>{reservations} market {reservations === 1 ? 'listing reserves' : 'listings reserve'} return space.</small>}
      </section>
      <aside className="inventory-side stack">
        <section className="surface stack inventory-inspector" ref={inspector} aria-label="Item details">
          {selected ? <>
            <div className="production-specimen"><ItemMark id={selected.itemId} large /><div><h2>{selected.label}</h2><small>{selected.gear ? selected.gear.slot : `${number(selected.count)} owned`}</small></div></div>
            {selected.gear ? <GearDetails {...props} gear={selected.gear} inCombat={inCombat} /> : <>
              <p className="muted">{ITEM_DEFINITIONS[selected.itemId]?.description}</p>
              {selected.itemId in FOOD_DURATION && <button className="primary" disabled={disabled || state.foodUntil > now} onClick={() => void run({ type: 'eat', itemId: selected.itemId })}>Eat {selected.label}</button>}
              {selected.itemId in FOOD_DURATION && <KeepFed {...props} itemId={selected.itemId} label={selected.label} stock={selected.count} />}
              {selected.itemId in CAPTURE_ITEMS && <a href="#combat">Set capture rules</a>}
              {selected.itemId === 'brood-tonic' && <a href="#nursery">Use in nursery</a>}
              <a href="#market">Trade in market</a>
            </>}
            {selected.kind === 'equipment' && <EquipmentAcquisition key={selected.itemId} state={state} id={selected.itemId} equipmentWishes={props.equipmentWishes} setEquipmentWishes={props.setEquipmentWishes} />}
            <WatchButton id={`${selected.kind === 'equipment' ? 'gear' : 'item'}:${selected.itemId}`} marketWatches={props.marketWatches} setMarketWatches={props.setMarketWatches} />
            {props.world && !props.marketUnavailable && <MarketStanding state={state} world={props.world} itemId={selected.itemId} gear={selected.kind === 'equipment'} />}
            <div className="stack tight"><h3>Sources</h3><SourceList state={state} itemId={selected.itemId} world={props.marketUnavailable ? null : props.world} /></div>
            <div className="stack tight"><h3>Used in</h3><UsedIn state={state} itemId={selected.itemId} /></div>
          </> : <div className="empty-inspector"><span aria-hidden="true">▣</span><p>Select an item to inspect it.</p></div>}
        </section>
        <section className="surface stack" aria-label="Equipped gear"><div className="spread"><h2>Equipment</h2><a href="#formation">Formation</a></div>
          {(['weapon', 'armor'] as GearSlot[]).map((slot) => {
            const gear = state.equipment.find((entry) => entry.id === state.loadout[slot])
            return <button className="equipped-slot" key={slot} disabled={!gear} aria-label={gear ? `Inspect equipped ${GEAR_DEFINITIONS[gear.definitionId].name}` : `Empty ${slot} slot`} onClick={() => gear && inspect(gear.id)}>
              {gear ? <ItemMark id={gear.definitionId} /> : <span className="empty-gear" aria-hidden="true">+</span>}<span><small className="capitalize">{slot}</small><strong>{gear ? `${GEAR_DEFINITIONS[gear.definitionId].name} +${gear.bonus}` : 'Empty'}</strong></span>
            </button>
          })}
          <small>Equipped gear uses no inventory slots.</small>
        </section>
      </aside>
    </div>
    {Boolean(state.pendingRefundCoins) && <p className="banner">{number(state.pendingRefundCoins!)} refunded coins are waiting for wallet space. They will be added automatically.</p>}
    {Object.entries(state.pendingRewards).length > 0 && <section className="surface stack" aria-label="Waiting rewards"><div className="spread"><h2>Waiting for space</h2><small>Collected automatically</small></div>
      {Object.entries(state.pendingRewards).map(([lane, reward]) => <div className="stack tight" key={lane}><strong>{lane === TENDER_ID ? 'Tender' : lane}</strong><Amounts items={reward.items} />{reward.gear.map((gear) => <p key={gear.id}>{GEAR_DEFINITIONS[gear.definitionId].name} +{gear.bonus}</p>)}</div>)}
    </section>}
    <details className="surface" aria-label="Permanent upgrades" ref={upgrades}><summary>Permanent upgrades · {workerCapacity(state)} Bud work slots</summary>
      <div className="grid">{(Object.entries(UPGRADES) as [Upgrade, typeof UPGRADES[Upgrade]][]).map(([id, upgrade]) => {
        if (id === 'remote') return null
        const rank = state.upgrades[id]
        const { level: requiredLevel, coins, items } = upgradeRequirement(upgrade, rank)
        const requirements = upgradeRequirements(state, id)
        const missing = requirements.filter((requirement) => !requirement.met)
        const available = !unmet(requirements)
        return <article key={id} className="surface stack">
          <div className="spread"><h3>{upgrade.name}</h3><span className="tag">{rank}/{upgrade.maxLevel}</span></div>
          <p className="muted">{upgrade.description}</p>
          {rank >= upgrade.maxLevel ? <span className="tag live">Fully upgraded</span> : <>
            <p>Requires {upgrade.skill} level {requiredLevel} · {number(coins)} coins</p>
            <Amounts items={items} inventory={state.inventory} />
            {missing.length > 0 && <ul className="clean-list" aria-label={`${upgrade.name} missing requirements`}>{missing.map((requirement) => <li className="shortfall" key={requirement.label}>Needs {requirement.label}</li>)}</ul>}
            <button className="primary" disabled={disabled || !available} onClick={() => void run({ type: 'buyUpgrade', upgrade: id })}>Upgrade {upgrade.name}</button>
          </>}
        </article>
      })}</div>
    </details>
  </div>
}

function GearDetails({ gear, state, disabled, run, inCombat }: GamePanelProps & { gear: Gear; inCombat: boolean }) {
  const locked = unmet(equipRequirements(state, gear))
  const eligible = !locked
  const equipped = state.loadout[gear.slot] === gear.id
  const full = equipped && !canReceiveGear(state)
  const definition = GEAR_DEFINITIONS[gear.definitionId]
  const role = gear.slot === 'weapon' ? `${definition.skill ?? 'Melee'} weapon` : definition.skill === 'Resonance' ? 'Resonance support armor' : 'Vitality armor'
  return <>
    <small>{role} · bonus range {definition.minBonus}–{definition.maxBonus} · Techniques: {definition.techniques.join(', ')}</small>
    <dl className="stat-line"><div><dt>{gear.slot === 'weapon' ? 'Attack' : 'Health'}</dt><dd>+{gear.bonus}</dd></div>{gear.technique && <div><dt>Technique</dt><dd>{gear.technique}</dd></div>}</dl>
    {gear.maker && <small>Made by {gear.maker}</small>}
    {locked && <small className="attention">Requires {locked.label}</small>}
    {inCombat && <small className="attention">Stop your patrol to change equipment.</small>}
    {full && <small className="attention">Free one inventory slot to unequip.</small>}
    <button className="primary" disabled={disabled || inCombat || !eligible || full} onClick={() => void run({ type: 'equip', slot: gear.slot, gearId: equipped ? null : gear.id })}>{equipped ? 'Unequip' : 'Equip'}</button>
    {!equipped && <a href="#market">Trade in market</a>}
  </>
}

function catalogEntry(state: PlayerView, key: string): InventoryEntry | undefined {
  if (Object.hasOwn(ITEM_DEFINITIONS, key)) return { key, itemId: key, label: itemName(key), count: state.inventory[key] ?? 0, kind: 'materials' }
  if (Object.hasOwn(GEAR_DEFINITIONS, key)) return { key, itemId: key, label: GEAR_DEFINITIONS[key].name, count: state.equipment.filter((gear) => gear.definitionId === key).length, kind: 'equipment' }
}
