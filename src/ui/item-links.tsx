import type { PlayerView } from '../game/types.ts'
import { sourceViews, useViews } from './goals-model.ts'
import type { SourceView, UseView } from './goals-model.ts'
import { itemName } from './view-model.ts'

function SourceLink({ source, itemId }: { source: SourceView; itemId: string }) {
  return <>
    <a href={source.href} aria-label={`Get ${itemName(itemId)} from ${source.label}`}>{source.label}</a>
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

export function SourceList({ state, itemId }: { state: PlayerView; itemId: string }) {
  return <ul className="clean-list item-links">{sourceViews(state, itemId).map((source) => <li key={source.href + source.label}><SourceLink source={source} itemId={itemId} /></li>)}</ul>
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
