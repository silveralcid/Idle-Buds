import { useState } from 'react'
import { RECIPES } from '../data/index.ts'
import type { PlayerView, ProductionOrder } from '../game/types.ts'
import { materialPlan } from './material-plan.ts'
import type { MaterialChoices } from './material-plan.ts'
import { SourceList } from './item-links.tsx'
import { itemName, number } from './view-model.ts'

/** Read-only disclosure: intentionally receives no command callback. */
export function MaterialPlanner({ state, order, onNavigate, navigate = true, choices: suppliedChoices, onChoicesChange }: {
  state: PlayerView; order: ProductionOrder; onNavigate?: () => void; navigate?: boolean
  choices?: MaterialChoices; onChoicesChange?: (choices: MaterialChoices) => void
}) {
  const [open, setOpen] = useState(false)
  const [localChoices, setLocalChoices] = useState<MaterialChoices>({})
  const choices = suppliedChoices ?? localChoices
  const setChoices = onChoicesChange ?? setLocalChoices
  const plan = open ? materialPlan(state, order, choices) : null
  return <details className="material-planner stack tight" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Plan materials</summary>
    {plan && <section className="stack tight" aria-label="Material dependency preview">
      {plan.output && <p><strong>{number(plan.cycles!)} {plan.cycles === 1 ? 'cycle' : 'cycles'} → {number(plan.output.quantity)} {itemName(plan.output.itemId)}</strong></p>}
      {plan.output && <details><summary>Other sources for {itemName(plan.output.itemId)}</summary><SourceList state={state} itemId={plan.output.itemId} onNavigate={onNavigate} navigate={navigate} /></details>}
      {!navigate && <small className="muted">Sources are listed for this draft. Save or cancel the editor before navigating to another activity.</small>}
      <p className="muted">Inventory is shared across this preview and counted once. Each preview stands alone. Existing work can change stock; no materials are reserved and no work is started.</p>
      {plan.problems.map(problem => <p className="attention" key={problem}>{problem}</p>)}
      {plan.requirements.map(requirement => <small className={requirement.met ? 'muted' : 'attention'} key={requirement.label}>{requirement.label} · {requirement.met ? 'Met' : 'Not met'}</small>)}
      {plan.cycles !== null && order.kind === 'gather' && !plan.problems.length && <p>Gathering needs no recipe ingredients. Output depends on the worker and active bonuses.</p>}
      {!!Object.keys(plan.direct).length && <div><h4>Direct ingredients</h4><ul>{Object.entries(plan.direct).map(([id, amount]) => <li key={id}>{itemName(id)} ×{number(amount)} · {number(state.inventory[id] ?? 0)} owned</li>)}</ul></div>}
      {!!plan.lines.length && <>
        <h4>Materials and upstream requirements</h4>
        <p className="muted">Missing crafted materials expand through the selected recipe, even when its prerequisites are locked. Conditional rewards and purchases are alternatives, never assumed supplies. This is not a completion-time forecast.</p>
        {plan.lines.map(line => <article className="surface subtle stack tight" key={line.itemId} aria-label={`${itemName(line.itemId)} material`}>
          <h4>{itemName(line.itemId)}</h4>
          <p>Needed {number(line.needed)} · Owned {number(line.owned)} · Use from stock {number(line.fromInventory)} · Missing {number(line.needed - line.fromInventory + line.floorDeficit)}</p>
          {line.floor > 0 && <p>Production floor {number(line.floor)} · Protected {number(line.protected)} · Spendable {number(line.spendable)} · Floor deficit {number(line.floorDeficit)}. Needed is actual recipe consumption; the floor deficit is established once across this preview.</p>}
          <small>Used for: {line.parents.map(itemName).join(', ')}</small>
          {line.recipes.length > 0 && line.needed > line.fromInventory && <label>Recipe for {itemName(line.itemId)}<select value={Object.hasOwn(choices, line.itemId) ? choices[line.itemId] ?? 'other-source' : line.recipes.length === 1 ? line.recipes[0] : ''} onChange={event => setChoices({ ...choices, [line.itemId]: event.target.value === 'other-source' ? null : event.target.value })}>
            {line.recipes.length > 1 && <option value="">Choose a recipe</option>}
            {line.recipes.map(id => <option value={id} key={id}>{RECIPES[id].name}</option>)}
            <option value="other-source">Acquire elsewhere</option>
          </select></label>}
          {line.recipeId && <small>Plan {number(line.cycles)} {line.cycles === 1 ? 'cycle' : 'cycles'} of {RECIPES[line.recipeId].name} → {number(line.produced)}. Rounded excess is available to other branches in this preview.</small>}
          {line.acquire > 0 && <strong className="attention">Acquire elsewhere: {number(line.acquire)}</strong>}
          {line.requirements.map(requirement => <small key={requirement.label} className={requirement.met ? 'muted' : 'attention'}>{requirement.label} · {requirement.met ? 'Met' : 'Not met'}</small>)}
          {[...new Set(line.problems)].map(problem => <small className="attention" key={problem}>{problem}</small>)}
          <details><summary>Sources for {itemName(line.itemId)}</summary><SourceList state={state} itemId={line.itemId} onNavigate={onNavigate} navigate={navigate} /></details>
        </article>)}
      </>}
    </section>}
  </details>
}
