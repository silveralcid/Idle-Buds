import { useState } from 'react'
import { GEAR_DEFINITIONS, ITEM_DEFINITIONS } from '../data/index.ts'
import { MAX_ORDER_COUNT } from '../game/limits.ts'
import type { PlayerView } from '../game/types.ts'
import type { WorldView } from '../../server/world-types.ts'
import { acquisitionMarket, equipmentAcquisition, marketTarget, MAX_EQUIPMENT_WISHES, MAX_MARKET_WATCHES, toggleEquipmentWish, toggleMarketWatch } from './acquisition-model.ts'
import { MaterialPlanner } from './material-plan.tsx'
import { productionPreparationHref } from './production-model.ts'
import { itemName, number } from './view-model.ts'

export interface WishControls { equipmentWishes: string[]; setEquipmentWishes: (ids: string[]) => void }
export interface WatchControls { marketWatches: string[]; setMarketWatches: (ids: string[]) => void }
export interface AcquisitionControls extends WishControls, WatchControls { stored: boolean }
interface MarketData { state: PlayerView; world?: WorldView | null; marketUnavailable: boolean }

export function WishButton({ id, equipmentWishes, setEquipmentWishes }: WishControls & { id: string }) {
  const definition = Object.hasOwn(GEAR_DEFINITIONS, id) ? GEAR_DEFINITIONS[id] : undefined
  if (!definition) return null
  const selected = equipmentWishes.includes(id)
  return <button className="small" aria-pressed={selected} disabled={!selected && equipmentWishes.length >= MAX_EQUIPMENT_WISHES} onClick={() => setEquipmentWishes(toggleEquipmentWish(equipmentWishes, id))}>
    {selected ? `Remove ${definition.name} from wishlist` : `Wishlist ${definition.name}`}
  </button>
}

export function WatchButton({ id, marketWatches, setMarketWatches }: WatchControls & { id: string }) {
  const target = marketTarget(id)
  if (!target) return null
  const selected = marketWatches.includes(id)
  return <button className="small" aria-pressed={selected} disabled={!selected && marketWatches.length >= MAX_MARKET_WATCHES} onClick={() => setMarketWatches(toggleMarketWatch(marketWatches, id))}>
    {selected ? `Stop watching ${target.name}` : `Watch market for ${target.name}`}
  </button>
}

function StorageNote({ stored }: { stored: boolean }) {
  return <small className={stored ? 'muted' : 'attention'}>{stored ? 'Saved for this account on this browser. Reset interface preferences clears these lists.' : 'Browser storage is unavailable. These lists last only for this session.'}</small>
}

export function EquipmentWishlist({ state, equipmentWishes, setEquipmentWishes }: WishControls & { state: PlayerView }) {
  const [id, setId] = useState('')
  return <section className="stack tight" aria-label="Equipment wishlist">
    <div className="spread"><h2>Equipment wishlist</h2><small>{equipmentWishes.length}/{MAX_EQUIPMENT_WISHES} desired definitions</small></div>
    <p className="muted">Choose existing equipment to work toward. A desired definition does not select a rolled item or change your loadout.</p>
    <label>Desired equipment<select value={id} onChange={event => setId(event.target.value)}><option value="">Choose a definition</option>{Object.entries(GEAR_DEFINITIONS).map(([key, gear]) => <option value={key} key={key}>{gear.name}</option>)}</select></label>
    <button disabled={!id || equipmentWishes.includes(id) || equipmentWishes.length >= MAX_EQUIPMENT_WISHES} onClick={() => setEquipmentWishes(toggleEquipmentWish(equipmentWishes, id))}>Add equipment to wishlist</button>
    {equipmentWishes.length >= MAX_EQUIPMENT_WISHES && <small>Remove a definition to make room for another.</small>}
    {equipmentWishes.length === 0 && <p className="muted">No desired equipment yet.</p>}
    {equipmentWishes.map(key => {
      const view = equipmentAcquisition(state, key)
      return <article className="surface subtle stack tight" aria-label={view ? `${view.definition.name} wishlist` : 'Unavailable equipment wish'} key={key}>
        {view ? <><h3>{view.definition.name}</h3><small>{number(view.owned)} in inventory or equipped</small>
          {view.equip.map(requirement => <small key={requirement.label}>Equip: {requirement.label} · {requirement.met ? 'Met' : 'Not met'}</small>)}
          <a href={`#inventory/${key}`}>Plan acquisition of {view.definition.name}</a></> : <><h3>Unavailable equipment definition</h3><small>This saved definition is unknown or retired.</small></>}
        <button className="quiet small" onClick={() => setEquipmentWishes(toggleEquipmentWish(equipmentWishes, key))}>{view ? `Remove ${view.definition.name} from wishlist` : 'Remove unavailable equipment wish'}</button>
      </article>
    })}
  </section>
}

/** Definitions only; this view has no gameplay command callback and creates no gear instance. */
export function EquipmentAcquisition({ state, id, ...controls }: WishControls & { state: PlayerView; id: string }) {
  const [recipeId, setRecipeId] = useState('')
  const [cycles, setCycles] = useState('1')
  const view = equipmentAcquisition(state, id)
  if (!view) return null
  const recipe = view.recipes.find(entry => entry.id === recipeId)
  const count = Number(cycles)
  const validCount = Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT
  const preparationHref = recipe && validCount ? productionPreparationHref(recipe.id, count) : null
  return <section className="stack tight" aria-label="Equipment acquisition">
    <h3>Plan this equipment</h3>
    <WishButton {...controls} id={id} />
    <small>Desired definition only. Actual bonuses and techniques depend on the crafted or offered item.</small>
    {view.equip.map(requirement => <small className={requirement.met ? 'muted' : 'attention'} key={requirement.label}>Equip: {requirement.label} · {requirement.met ? 'Met' : 'Not met'} (current {requirement.current})</small>)}
    {view.recipes.length > 0 ? <>
      <label>Acquisition recipe<select value={recipe?.id ?? ''} onChange={event => setRecipeId(event.target.value)}><option value="">Choose a recipe to plan</option>{view.recipes.map(entry => <option key={entry.id} value={entry.id}>{entry.recipe.name}</option>)}</select></label>
      {recipe && <>
        {recipe.requirements.map(requirement => <small className={requirement.met ? 'muted' : 'attention'} key={requirement.label}>Craft: {requirement.label} · {requirement.met ? 'Met' : 'Not met'}</small>)}
        <label>Acquisition cycles<input type="number" min="1" max={MAX_ORDER_COUNT} step="1" value={cycles} onChange={event => setCycles(event.target.value)} /></label>
        {validCount ? <MaterialPlanner key={recipe.id} state={state} order={{ kind: 'craft', recipeId: recipe.id, count }} /> : <small className="attention">Choose a whole cycle count from 1 to {number(MAX_ORDER_COUNT)}.</small>}
        {preparationHref && <>
          <a href={preparationHref}>Open {recipe.recipe.name} production</a>
          <small className="muted">Prepares {number(count)} {count === 1 ? 'cycle' : 'cycles'}. Choose Make or Queue in production.</small>
        </>}
      </>}
    </> : <small>No crafting recipe is known for this definition. Check its sources below.</small>}
  </section>
}

function MarketSnapshot({ id, state, world, marketUnavailable }: MarketData & { id: string }) {
  const view = acquisitionMarket(state, world, id, marketUnavailable)
  if (view.status !== 'current') return <p className="muted">{view.status === 'loading' ? 'Current market data has not loaded yet.' : view.status === 'unavailable' ? 'Current market data is unavailable. Previous stock and offers are not shown.' : 'This saved definition is unknown or retired.'}</p>
  return <div className="stack tight" aria-label="Current market supply">
    <small>{view.store ? `General store: ${number(view.store.quantity)} in stock · ${number(view.store.buyPrice)} coins each` : 'Not sold by the general store.'}</small>
    <small>{view.offerCount ? `Shown player offers: ${number(view.offerUnits)} for sale in ${view.offerCount} ${view.offerCount === 1 ? 'offer' : 'offers'} · lowest shown offer ${number(view.lowestOffer!)} coins each` : 'No matching sell offers in the loaded market snapshot.'}</small>
    {view.orderCount > 0 && <small>Shown funded buy orders: {number(view.orderUnits)} units · highest shown price {number(view.highestOrder!)} coins each</small>}
    {!view.tradingUnlocked && <small className="attention">Player trading is locked. Gather five items or finish a recipe to trade.</small>}
  </div>
}

export function MarketWatchlist({ state, world, marketUnavailable, marketWatches, setMarketWatches, stored, onOpenMarket }: MarketData & WatchControls & { stored: boolean; onOpenMarket?: () => void }) {
  const [id, setId] = useState('')
  return <section className="surface stack" aria-label="Market watchlist">
    <div className="spread"><h2>Market watchlist</h2><small>{marketWatches.length}/{MAX_MARKET_WATCHES} watched definitions</small></div>
    <p className="muted">Store stock and player offers from the latest world refresh. The loaded market snapshot may not include every offer. Own postings are excluded. Prices and supply can change before a purchase; coins, storage and trading requirements still apply. Gear watches include any roll of that definition.</p>
    <StorageNote stored={stored} />
    <label>Watch a supply or equipment definition<select value={id} onChange={event => setId(event.target.value)}><option value="">Choose a definition</option>
      <optgroup label="Supplies">{Object.keys(ITEM_DEFINITIONS).map(key => <option value={`item:${key}`} key={key}>{itemName(key)}</option>)}</optgroup>
      <optgroup label="Equipment definitions">{Object.entries(GEAR_DEFINITIONS).map(([key, gear]) => <option value={`gear:${key}`} key={key}>{gear.name}</option>)}</optgroup>
    </select></label>
    <button disabled={!id || marketWatches.includes(id) || marketWatches.length >= MAX_MARKET_WATCHES} onClick={() => setMarketWatches(toggleMarketWatch(marketWatches, id))}>Add market watch</button>
    {marketWatches.length >= MAX_MARKET_WATCHES && <small>Remove a watch to make room for another.</small>}
    {marketWatches.length === 0 && <p className="muted">No market watches yet.</p>}
    <div className="grid">{marketWatches.map(key => {
      const target = marketTarget(key)
      return <article className="surface subtle stack tight" aria-label={target ? `${target.name} market watch` : 'Unavailable market watch'} key={key}>
        <h3>{target?.name ?? 'Unavailable market definition'}</h3>
        <MarketSnapshot id={key} state={state} world={world} marketUnavailable={marketUnavailable} />
        {target && <div className="row"><a href={target.href}>Inspect {target.name} sources</a><a href={`#market/${key}`} onClick={event => {
          if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onOpenMarket?.()
        }}>View {target.name} listings</a></div>}
        <button className="quiet small" onClick={() => setMarketWatches(toggleMarketWatch(marketWatches, key))}>{target ? `Stop watching ${target.name}` : 'Remove unavailable market watch'}</button>
      </article>
    })}</div>
  </section>
}

export function AcquisitionTracking(props: MarketData & AcquisitionControls) {
  return <details className="surface stack" aria-label="Acquisition tracking"><summary>Acquisition tracking · {props.equipmentWishes.length} desired equipment · {props.marketWatches.length} market watches</summary>
    <div className="stack"><StorageNote stored={props.stored} /><EquipmentWishlist state={props.state} equipmentWishes={props.equipmentWishes} setEquipmentWishes={props.setEquipmentWishes} /><MarketWatchlist {...props} /></div>
  </details>
}
