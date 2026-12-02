import { useState } from 'react'
import { SPECIES } from '../data/index.ts'
import type { BudComparisonSide } from '../game/compare.ts'
import type { PlayerView } from '../game/types.ts'
import { breedingPartners } from './breeding-partners-model.ts'
import type { PartnerFilter } from './breeding-partners-model.ts'
import { activityName, budOptionLabel, speciesName } from './view-model.ts'

function commitment(side: BudComparisonSide): string {
  if (side.order) return `Working: ${activityName(side.order)}`
  return { formation: 'In formation', breeding: 'Breeding', working: 'Working', protected: 'Available · protected', free: 'Available' }[side.status]
}

/** Filtering, inspecting and selecting a proposed partner are local presentation actions only. */
export function BreedingPartners({ state, primaryId, partnerId, enhanced, choose, inspect }: {
  state: PlayerView; primaryId: string; partnerId: string; enhanced: boolean
  choose: (id: string) => void; inspect: (id: string) => void
}) {
  const [filter, setFilter] = useState<PartnerFilter>('compatible')
  const [expanded, setExpanded] = useState(false)
  const result = breedingPartners(state, primaryId, enhanced, filter)
  const shown = expanded ? result.partners : result.partners.slice(0, 8)
  return <section className="surface subtle stack" aria-label="Breeding partner planner">
    <h3>Find a partner</h3>
    {!result.primary ? <p className="muted">Choose an owned primary parent to explore partners. Its species determines the offspring.</p> : <>
      <p>Primary: <strong>{budOptionLabel(state, result.primary)}</strong> · {result.primary.sex} · {SPECIES[result.primary.speciesId].breedingGroup} group</p>
      <label>Show partners<select value={filter} onChange={event => { setFilter(event.target.value as PartnerFilter); setExpanded(false) }}>
        <option value="compatible">Compatible partners</option><option value="available">Available now</option><option value="all">All owned partners</option>
      </select></label>
      <small>{result.compatible} compatible · {result.available} available now · {result.total} other owned Buds. Available partners appear first.</small>
      {result.partners.length === 0 && <p className="muted">No partners match this filter. Choose All owned partners to inspect compatibility and current blockers.</p>}
      <div className="stack">{shown.map(partner => <article key={partner.bud.id} className="surface stack tight" aria-label={`${speciesName(partner.bud.speciesId)} partner ${partner.bud.id}`}>
        <div className="spread"><h4>{budOptionLabel(state, partner.bud)}</h4><span className={partner.available ? 'tag live' : 'tag'}>{partner.available ? 'Available now' : partner.compatible ? 'Compatible · unavailable' : 'Incompatible'}</span></div>
        <small>{partner.bud.sex} · {partner.comparison.b.breedingGroup} group · {partner.bud.trait}</small>
        <small>Primary: {commitment(partner.comparison.a)} · Partner: {commitment(partner.comparison.b)}</small>
        <dl className="stat-line">{partner.comparison.inheritance.filter(line => line.max !== undefined).map(line => <div key={line.key}><dt>{line.label}</dt><dd>{line.b}</dd></div>)}</dl>
        {partner.compatible && <p>Offspring species: <strong>{speciesName(partner.comparison.pair.offspringSpeciesId!)}</strong></p>}
        {partner.reason && <p className="attention">{partner.reason}</p>}
        <div className="row">
          <button type="button" className="small" disabled={!partner.compatible} aria-pressed={partnerId === partner.bud.id} onClick={() => choose(partner.bud.id)}>{partnerId === partner.bud.id ? 'Selected partner' : 'Select partner'}</button>
          <button type="button" className="small quiet" onClick={() => inspect(partner.bud.id)}>Compare with primary</button>
        </div>
      </article>)}</div>
      {result.partners.length > 8 && <button type="button" className="small" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer partners' : `Show all ${result.partners.length} matching partners`}</button>}
      <small className="muted">Compare with primary shows both parents' IVs and traits with the existing inheritance odds. Offspring quality remains random. Selecting a partner prepares the pair; use Begin breeding when ready.</small>
    </>}
  </section>
}
