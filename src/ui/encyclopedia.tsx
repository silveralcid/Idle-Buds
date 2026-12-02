import { useState } from 'react'
import type { PlayerView } from '../game/types.ts'
import type { Requirement } from '../game/requirements.ts'
import type { WorldView } from '../../server/world-types.ts'
import { MAX_ORDER_COUNT } from '../game/limits.ts'
import { RECIPES } from '../data/index.ts'
import { ENCYCLOPEDIA_CATEGORIES, encyclopediaDetail, searchEncyclopedia } from './encyclopedia-model.ts'
import type { EncyclopediaCategory, EncyclopediaDetail, EncyclopediaStatus } from './encyclopedia-model.ts'
import { Amounts } from './shared.tsx'
import { SourceList, UsedIn } from './item-links.tsx'
import { MaterialPlanner } from './material-plan.tsx'
import { ChallengeScout } from './challenge-scout.tsx'

function Requirements({ values }: { values: Requirement[] }) {
  return <ul className="clean-list stack tight">{values.map((requirement, index) => <li key={`${requirement.label}:${index}`}>
    <span className={requirement.met ? 'muted' : 'attention'}>{requirement.label} · {requirement.met ? 'Met' : 'Not met'}
      {requirement.current !== undefined && ` · Current ${requirement.current}`}
      {requirement.owned !== undefined && ` · Owned ${requirement.owned}`}
    </span>
    {requirement.options && <><small>One of these alternatives is enough:</small><Requirements values={requirement.options} /></>}
  </li>)}</ul>
}

function EncyclopediaInspector({ state, detail, world }: { state: PlayerView; detail: EncyclopediaDetail; world?: WorldView | null }) {
  const [quantity, setQuantity] = useState('1')
  const cycles = Number(quantity)
  const finite = Number.isSafeInteger(cycles) && cycles >= 1 && cycles <= MAX_ORDER_COUNT
  const recipe = detail.recipeId ? RECIPES[detail.recipeId] : undefined
  return <section className="surface stack" aria-label="Encyclopedia detail">
    <div className="spread"><div><small>{ENCYCLOPEDIA_CATEGORIES[detail.category]}</small><h2>{detail.name}</h2></div><a href="#encyclopedia">Close detail</a></div>
    <strong className={detail.status === 'missing' ? 'attention' : ''}>{detail.statusLabel}</strong>
    <p>{detail.summary}</p>
    {detail.facts.length > 0 && <ul>{detail.facts.map(fact => <li key={fact}>{fact}</li>)}</ul>}
    {detail.requirements.length > 0 && <section aria-label="Current requirements"><h3>Current requirements</h3><Requirements values={detail.requirements} /></section>}
    {detail.conditions.length > 0 && <section aria-label="Preparation"><h3>Preparation</h3><ul className="clean-list stack tight">{detail.conditions.map(condition => <li key={condition.label} className={condition.met ? 'muted' : 'attention'}>{condition.label} · {condition.met ? 'Met' : 'Not met'}{condition.link && <> · <a href={condition.link.href}>{condition.link.label}</a></>}</li>)}</ul></section>}
    {detail.notes.map(note => <p className="muted" key={note}>{note}</p>)}
    {detail.category === 'challenge' && <ChallengeScout challengeId={detail.id} />}
    {recipe && <section className="surface subtle stack" aria-label="Recipe materials">
      <h3>Materials per cycle</h3><Amounts items={recipe.inputs} inventory={state.inventory} />
      <label>Cycles to plan<input type="number" min="1" max={MAX_ORDER_COUNT} step="1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
      {finite ? <MaterialPlanner key={detail.recipeId} state={state} order={{ kind: 'craft', recipeId: detail.recipeId!, count: cycles }} /> : <p className="attention">Choose a whole number from 1 to {MAX_ORDER_COUNT} cycles.</p>}
    </section>}
    {detail.itemId && <section className="stack tight" aria-label="Sources and uses"><h3>Sources</h3><SourceList state={state} itemId={detail.itemId} world={world} /><h3>Used in</h3><UsedIn state={state} itemId={detail.itemId} /></section>}
    {detail.related.length > 0 && <section><h3>Related content</h3><ul className="clean-list item-links">{detail.related.map(related => <li key={related.href + related.label}><a href={related.href}>{related.label}</a></li>)}</ul></section>}
    <div className="row">{detail.actions.map(action => <a className="button" href={action.href} key={action.href + action.label}>{action.label}</a>)}</div>
  </section>
}

/** Definition browsing and planning receive no gameplay command callback. */
export function EncyclopediaPanel({ state, focus, world }: { state: PlayerView; focus: string | null; world?: WorldView | null }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<EncyclopediaCategory | 'all'>('all')
  const [status, setStatus] = useState<EncyclopediaStatus | 'all'>('all')
  const [page, setPage] = useState(0)
  const results = searchEncyclopedia(state, query, category, status, page, world)
  const selected = focus ? encyclopediaDetail(state, focus, world) : null
  return <div className="stack">
    <header className="section-heading"><h1 tabIndex={-1}>Encyclopedia</h1><p>Find existing content, inspect current requirements, and plan your next step.</p></header>
    <section className="surface stack" aria-label="Encyclopedia search">
      <label>Search encyclopedia<input type="search" maxLength={120} value={query} placeholder="Name, resource, skill or requirement" onChange={event => { setQuery(event.target.value); setPage(0) }} /></label>
      <div className="form-grid">
        <label>Category<select value={category} onChange={event => { setCategory(event.target.value as EncyclopediaCategory | 'all'); setPage(0) }}><option value="all">All categories</option>{Object.entries(ENCYCLOPEDIA_CATEGORIES).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label>Progress filter<select value={status} onChange={event => { setStatus(event.target.value as EncyclopediaStatus | 'all'); setPage(0) }}>
          <option value="all">All progress states</option><option value="earned">Earned or unlocked</option><option value="available">Requirements met or currently owned</option><option value="missing">Missing prerequisites</option><option value="conditional">Conditional</option><option value="unknown">Unknown current access</option>
        </select></label>
      </div>
      <small className="muted">Prerequisites and progress refresh with your current save. Availability labels describe the specific action; they do not guarantee production, acquisition or victory.</small>
    </section>
    {focus && !selected && <section className="surface stack" aria-label="Unavailable encyclopedia entry"><h2>Entry unavailable</h2><p>This reference is unknown or retired. Its requirements and completion are unknown.</p><a href="#encyclopedia">Clear unavailable entry</a></section>}
    {selected && <EncyclopediaInspector key={selected.key} state={state} detail={selected} world={world} />}
    <section className="stack" aria-label="Encyclopedia results">
      <div className="spread"><h2>Search results</h2><output aria-live="polite">{results.total} results · Page {results.page + 1} of {results.pages} · Showing {results.results.length}</output></div>
      {results.total === 0 && <p className="empty">No matching entries. Try another name, category or progress filter.</p>}
      <div className="grid">{results.results.map(result => <article className="surface stack tight" key={result.key}>
        <small>{ENCYCLOPEDIA_CATEGORIES[result.category]}</small><h3><a href={`#encyclopedia/${result.key}`}>{result.name}</a></h3>
        <p>{result.summary}</p><small className={result.status === 'missing' ? 'attention' : 'muted'}>{result.statusLabel}</small>
      </article>)}</div>
      {results.pages > 1 && <div className="row"><button type="button" disabled={results.page === 0} onClick={() => setPage(results.page - 1)}>Previous results</button><button type="button" disabled={results.page + 1 === results.pages} onClick={() => setPage(results.page + 1)}>Next results</button></div>}
    </section>
  </div>
}
