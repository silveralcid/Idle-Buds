import { NODES, PRODUCTION_SKILLS, RECIPES } from '../data/index.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE } from '../game/limits.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import { unmet, workRequirements } from '../game/requirements.ts'
import type { PlayerView, ProductionOrder } from '../game/types.ts'
import { MaterialPlanner } from './material-plan.tsx'
import { newProductionOrder } from './production-model.ts'
import { itemName } from './view-model.ts'

const definitions = [
  ...Object.entries(NODES).map(([id, node]) => ({
    key: `gather:${id}`, label: `Gather ${itemName(node.itemId)} · ${node.name}`, skill: node.skill,
    order: { kind: 'gather', nodeId: id } as ProductionOrder, gear: false,
  })),
  ...Object.entries(RECIPES).map(([id, recipe]) => ({
    key: `craft:${id}`, label: recipe.name, skill: recipe.skill,
    order: { kind: 'craft', recipeId: id } as ProductionOrder, gear: 'gearId' in recipe.output,
  })),
]

function setCount(order: ProductionOrder, count: number | null): ProductionOrder {
  if (order.kind === 'craft') return { ...order, count }
  const { count: _count, ...gather } = order
  return count === null ? gather : { ...gather, count }
}

/** Local configured intent only. Saving and applying are owned by the parent dialog. */
export function ProductionOrderEditor({ state, orders, onChange, disabled }: {
  state: PlayerView; orders: ProductionOrder[]; onChange: (orders: ProductionOrder[]) => void; disabled: boolean
}) {
  const replace = (index: number, order: ProductionOrder) => onChange(orders.map((entry, at) => at === index ? order : entry))
  const move = (index: number, to: number) => {
    const next = [...orders]
    const [order] = next.splice(index, 1)
    next.splice(to, 0, order)
    onChange(next)
  }
  const continuous = orders.some(order => productionOrderCount(order) === null)
  return <div className="stack production-order-editor">
    <p className="muted">Choose 1–{MAX_QUEUE + 1} orders. Quantities are cycles. A continuous order must stand alone. Locked work can be saved for later.</p>
    {orders.map((order, index) => {
      const key = order.kind === 'gather' ? `gather:${order.nodeId}` : `craft:${order.recipeId}`
      const selected = definitions.find(definition => definition.key === key)
      const count = productionOrderCount(order)
      return <article className="surface subtle stack tight" aria-label={`Order ${index + 1}`} key={index}>
        <h4>Order {index + 1}</h4>
        <label>Production definition<select value={key} disabled={disabled} onChange={event => {
          const definition = definitions.find(entry => entry.key === event.target.value)
          if (!definition) return
          const next = setCount(definition.order, count)
          replace(index, next.kind === 'craft' && definition.gear && order.kind === 'craft' && order.markMaker ? { ...next, markMaker: true } : next)
        }}>
          {!selected && <option value={key} disabled>Unavailable definition · choose a replacement</option>}
          {PRODUCTION_SKILLS.map(skill => <optgroup key={skill} label={skill}>
            {definitions.filter(definition => definition.skill === skill).map(definition => {
              const reason = unmet(workRequirements(state, definition.order))?.label
              return <option key={definition.key} value={definition.key}>{definition.label}{reason ? ` · ${reason}` : ''}</option>
            })}
          </optgroup>)}
        </select></label>
        <div className="form-grid">
          <label>Repetition<select value={count === null ? 'continuous' : 'finite'} disabled={disabled} onChange={event => replace(index, setCount(order, event.target.value === 'continuous' ? null : 1))}>
            <option value="finite">Finite cycles</option>
            <option value="continuous" disabled={orders.length > 1}>Continuously</option>
          </select></label>
          {count !== null && <label>Quantity<input type="number" required min={1} max={MAX_ORDER_COUNT} step={1} value={count || ''} disabled={disabled}
            onChange={event => replace(index, setCount(order, Number(event.target.value)))} /></label>}
        </div>
        {selected?.gear && order.kind === 'craft' && <label className="check"><input type="checkbox" checked={Boolean(order.markMaker)} disabled={disabled}
          onChange={event => replace(index, { ...order, markMaker: event.target.checked })} />Maker signature</label>}
        {selected && <MaterialPlanner state={state} order={order} navigate={false} />}
        <div className="row">
          <button type="button" className="small" disabled={disabled || index === 0} onClick={() => move(index, index - 1)}>Move up</button>
          <button type="button" className="small" disabled={disabled || index === orders.length - 1} onClick={() => move(index, index + 1)}>Move down</button>
          <button type="button" className="small" disabled={disabled || orders.length === 1} onClick={() => onChange(orders.filter((_, at) => at !== index))}>Remove order</button>
        </div>
      </article>
    })}
    <button type="button" className="small" disabled={disabled || orders.length >= MAX_QUEUE + 1 || continuous} onClick={() => onChange([...orders, newProductionOrder()])}>Add order</button>
    {continuous && <small className="muted">Choose finite cycles to add another order.</small>}
  </div>
}
