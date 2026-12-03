import type { PlayerView } from '../game/types.ts'
import type { WorldView } from '../../server/world-types.ts'
import { economyView, gearMaterialCost } from './market-model.ts'
import { sourceViews, useViews } from './goals-model.ts'
import type { SourceView, UseView } from './goals-model.ts'
import { itemName } from './view-model.ts'

function SourceLink({ source, itemId, onNavigate, navigate = true }: { source: SourceView; itemId: string; onNavigate?: () => void; navigate?: boolean }) {
  return <>
    {navigate ? <a href={source.href} onClick={onNavigate} aria-label={`Get ${itemName(itemId)} from ${source.label}`}>{source.label}</a> : <span>{source.label}</span>}
    {source.detail && <small className="muted"> {source.detail}</small>}
    {!source.available && source.requirement && <small className="attention"> {source.requirement}</small>}
  </>
}

/** Compact "where do I get this" row for a recipe ingredient: the first obtainable source, plus the market. */
export function GetLinks({ state, itemId }: { state: PlayerView; itemId: string }) {
  const sources = sourceViews(state, itemId)
  const market = sources.find((source) => source.href === '#market')
  const first = sources.find((source) => source !== market && source.available) ?? sources.find((source) => source !== market)
  const shown = [first, market].filter((source): source is SourceView => Boolean(source))
  return <div className="item-links"><strong>{itemName(itemId)}</strong>{shown.map((source) => <span key={source.href + source.label}><SourceLink source={source} itemId={itemId} /></span>)}</div>
}

export function SourceList({ state, itemId, world, onNavigate, navigate = true }: { state: PlayerView; itemId: string; world?: WorldView | null; onNavigate?: () => void; navigate?: boolean }) {
  return <ul className="clean-list item-links">{sourceViews(state, itemId, world).map((source) => <li key={source.href + source.label}><SourceLink source={source} itemId={itemId} onNavigate={onNavigate} navigate={navigate} /></li>)}</ul>
}

function UseItem({ view }: { view: UseView }) {
  return <li><a href={view.href}>{view.label}</a> <small className="muted">{view.detail}</small></li>
}

export function UsedIn({ state, itemId, limit = 4 }: { state: PlayerView; itemId: string; limit?: number }) {
  const views = useViews(state, itemId)
  if (!views.length) return <p className="muted">No known uses.</p>
  return <>
    <ul className="clean-list item-links">{views.slice(0, limit).map((view) => <UseItem key={view.href + view.label} view={view} />)}</ul>
    {views.length > limit && <details><summary>More</summary><ul className="clean-list item-links">{views.slice(limit).map((view) => <UseItem key={view.href + view.label} view={view} />)}</ul></details>}
  </>
}

/** Inventory inspector: what the store and the player market pay for this item, and what a seller keeps after tax. */
export function MarketStanding({ state, world, itemId, gear }: { state: PlayerView; world: WorldView; itemId: string; gear: boolean }) {
  if (gear) {
    const cost = gearMaterialCost(world, itemId)
    return <div className="stack tight" aria-label="Market standing"><h3>Market</h3><small>{cost === null ? 'Some materials are player-only.' : `Materials at store prices: ${cost}`}</small></div>
  }
  const view = economyView(state, world, itemId)
  const reference = view.cheapestSell?.unitPrice ?? view.store?.buyPrice
  return <div className="stack tight" aria-label="Market standing"><h3>Market</h3>
    <ul className="clean-list">
      <li>{view.store ? `Store buys at ${view.store.sellPrice} · sells at ${view.store.buyPrice} (${view.store.quantity} in stock)` : 'Not sold in the general store.'}</li>
      <li>{view.cheapestSell ? `Cheapest listing ${view.cheapestSell.unitPrice} · ${view.openUnits} open` : 'No open listings.'}</li>
      <li>{view.bestBuy ? `Best buy order ${view.bestBuy.unitPrice}` : 'No open buy orders.'}</li>
      {reference !== undefined && <li>Listing 1 at {reference}: you receive {view.net(reference, 1)} after {view.taxRate}% tax.</li>}
    </ul></div>
}
