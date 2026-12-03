import { useState, type ReactNode } from 'react'
import { MAX_PRODUCTION_PLANS, PRODUCTION_PLAN_NAME_MAX } from '../game/limits.ts'
import { authorProductionPlanReason, productionIntentSnapshot } from '../game/production-plans.ts'
import type { FiniteCraftOrder } from '../game/types.ts'
import type { GamePanelProps } from './shared.tsx'

const labels = {
  chain: {
    title: 'Save compiled plan', slot: 'Chain plan slot', name: 'Chain plan name', save: 'Save compiled plan', back: 'Back to chain',
    conflict: 'This saved plan changed while you were editing. Return to the chain and choose the slot again.',
  },
  batch: {
    title: 'Save fixed batch plan', slot: 'Batch plan slot', name: 'Batch plan name', save: 'Save batch plan', back: 'Back to replenishment',
    conflict: 'This saved plan changed while you were editing. Return to replenishment and choose the slot again.',
  },
}

type Props = Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  source: keyof typeof labels
  orders: readonly FiniteCraftOrder[]
  initialName: string
  children: ReactNode
  back: () => void
  close: () => void
}

export function FixedProductionPlanSave({ state, disabled, run, source, orders, initialName, children, back, close }: Props) {
  const [draft, setDraft] = useState(() => ({
    slot: 0,
    name: initialName.slice(0, PRODUCTION_PLAN_NAME_MAX),
    orders: structuredClone([...orders]),
    expected: productionIntentSnapshot(state.productionPlans?.[0] ?? null),
  }))
  const wording = labels[source]
  const changed = draft.expected !== productionIntentSnapshot(state.productionPlans?.[draft.slot] ?? null)
  const reason = authorProductionPlanReason({ name: draft.name, orders: draft.orders })

  return <form className="stack" onSubmit={async event => {
    event.preventDefault()
    if (disabled || changed || reason) return
    if (await run({ type: 'authorProductionPlan', slot: draft.slot, plan: { name: draft.name, orders: draft.orders }, expected: draft.expected })) close()
  }}>
    <h3>{wording.title}</h3>
    {children}
    <label>{wording.slot}<select value={draft.slot} disabled={disabled} onChange={event => {
      const slot = Number(event.target.value)
      setDraft({ ...draft, slot, expected: productionIntentSnapshot(state.productionPlans?.[slot] ?? null) })
    }}>
      {Array.from({ length: MAX_PRODUCTION_PLANS }, (_, slot) => <option key={slot} value={slot}>Slot {slot + 1} · {state.productionPlans?.[slot]?.name ?? 'Empty'}</option>)}
    </select></label>
    <label>{wording.name}<input required maxLength={PRODUCTION_PLAN_NAME_MAX} value={draft.name} disabled={disabled} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
    {state.productionPlans?.[draft.slot] && <p className="attention">Saving replaces “{state.productionPlans[draft.slot]!.name}” in this slot.</p>}
    {reason && <p className="shortfall">Cannot save: {reason}</p>}
    {changed && <p className="shortfall" role="alert">{wording.conflict}</p>}
    <div className="row">
      <button type="submit" className="primary" disabled={disabled || Boolean(reason) || changed}>{wording.save}</button>
      <button type="button" disabled={disabled} onClick={back}>{wording.back}</button>
      <button type="button" disabled={disabled} onClick={close}>Cancel</button>
    </div>
  </form>
}
