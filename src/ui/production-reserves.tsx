import { useState } from 'react'
import { ITEM_DEFINITIONS } from '../data/catalog.ts'
import { MAX_PRODUCTION_RESERVES, MAX_PRODUCTION_RESERVE } from '../game/limits.ts'
import { isProductionInput, productionInputStock } from '../game/production-reserves.ts'
import { Modal, type GamePanelProps } from './shared.tsx'
import { itemName, number } from './view-model.ts'

const inputs = Object.keys(ITEM_DEFINITIONS).filter(id => isProductionInput(id))
  .sort((left, right) => itemName(left).localeCompare(itemName(right)))

export function ProductionReserves({ state, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'>) {
  const [editing, setEditing] = useState<{ itemId: string; value: string } | null>(null)
  const floors = Object.entries(state.productionReserves ?? {}).filter(([, floor]) => floor !== 0)
  const floor = editing ? Number(editing.value) : 0
  const valid = editing && editing.value.trim() !== '' && Number.isSafeInteger(floor) && floor >= 0 && floor <= MAX_PRODUCTION_RESERVE
  const overLimit = editing && floor > 0 && !Object.hasOwn(state.productionReserves ?? {}, editing.itemId) && floors.length >= MAX_PRODUCTION_RESERVES
  const stock = editing ? productionInputStock(state, editing.itemId) : null
  return <section className="surface stack" aria-label="Production input reserves">
    <div className="spread"><h2>Production input reserves</h2><small>{floors.length}/{MAX_PRODUCTION_RESERVES} floors</small></div>
    <p>Keep a floor of physical stock when recipes consume ingredients in Crafting, Cooking or Synthesis. These floors do not stop captures, eating, keep-fed meals, upgrades, breeding, trading, selling or clan contributions.</p>
    <p className="muted">Running cycles keep their progress. If a floor prevents consumption at completion, the earned cycle waits for enough inputs or a lower floor. Paused work stays paused. Floors do not gather or replenish stock.</p>
    {floors.length > 0 ? <ul className="clean-list stack tight">{floors.map(([itemId, quantity]) => {
      const known = isProductionInput(itemId)
      const current = productionInputStock(state, itemId)
      return <li key={itemId} className="surface subtle stack tight">
        <strong>{known ? itemName(itemId) : `Unavailable input (${itemId})`} · floor {number(quantity)}</strong>
        {known ? <small>Physical {number(current.owned)} · Protected {number(current.protected)} · Spendable {number(current.spendable)} · Floor deficit {number(current.floorDeficit)}</small>
          : <small>This retired reference is inactive. Remove it to free a floor slot.</small>}
        <div className="row">
          {known && <button type="button" disabled={disabled} onClick={() => setEditing({ itemId, value: String(quantity) })}>Edit {itemName(itemId)} floor</button>}
          <button type="button" disabled={disabled} onClick={() => void run({ type: 'setProductionReserve', itemId, floor: 0 })}>Remove {known ? itemName(itemId) : itemId} floor</button>
        </div>
      </li>
    })}</ul> : <p>No production input floors set.</p>}
    <button type="button" disabled={disabled || floors.length >= MAX_PRODUCTION_RESERVES} onClick={() => {
      const itemId = inputs.find(id => !state.productionReserves?.[id]) ?? inputs[0]
      setEditing({ itemId, value: '1' })
    }}>Add production floor</button>
    {editing && <Modal title="Production input floor" close={() => setEditing(null)}><form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (!valid || overLimit) return
      if (await run({ type: 'setProductionReserve', itemId: editing.itemId, floor })) setEditing(null)
    }}>
      <label>Reserve item<select value={editing.itemId} disabled={disabled} onChange={event => {
        const itemId = event.target.value
        setEditing({ itemId, value: String(state.productionReserves?.[itemId] ?? 1) })
      }}>{inputs.map(itemId => <option key={itemId} value={itemId}>{itemName(itemId)}</option>)}</select></label>
      <label>Production floor<input type="number" min={0} max={MAX_PRODUCTION_RESERVE} step={1} value={editing.value} disabled={disabled}
        onChange={event => setEditing({ ...editing, value: event.target.value })} /></label>
      <p>Zero removes the floor. Only ordinary recipe input consumption is protected. Saving takes effect after normal elapsed work is reconciled.</p>
      <p>Physical stock: {number(stock!.owned)}. {valid && <>With this floor: protected {number(Math.min(stock!.owned, floor))}, spendable {number(Math.max(0, stock!.owned - floor))}, floor deficit {number(Math.max(0, floor - stock!.owned))}.</>}</p>
      {!valid && <p className="shortfall">Choose a whole number from 0 through 10,000.</p>}
      {overLimit && <p className="shortfall">Remove an existing floor before adding a ninth.</p>}
      <div className="row"><button type="submit" className="primary" disabled={disabled || !valid || Boolean(overLimit)}>Save production floor</button>
        <button type="button" disabled={disabled} onClick={() => setEditing(null)}>Cancel</button></div>
    </form></Modal>}
  </section>
}
