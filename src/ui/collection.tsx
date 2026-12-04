import { useState } from 'react'
import { ABILITIES, AFFINITIES, PRODUCTION_SKILLS, SPECIES, ZONES } from '../data/index.ts'
import { activityAssigned, BREEDING_MS, breedingPreview, isBudCommitted } from '../game/breeding.ts'
import { compareBuds, defaultCompareSkill, filterOwnedBuds } from '../game/compare.ts'
import type { RosterStatus } from '../game/compare.ts'
import { budCombatStats } from '../game/battle.ts'
import { budLevelForXp, budSlotsUsed, itemCount } from '../game/progression.ts'
import { MAX_BUDS, MAX_EGGS, TENDER_ID } from '../game/limits.ts'
import { techniqueRequirements, unmet } from '../game/requirements.ts'
import type { Affinity, Bud, ProductionSkill, SpeciesRecord, ZoneId } from '../game/types.ts'
import { BudMark, Empty, Modal } from './shared.tsx'
import { activityName, budName, budOptionLabel, duration, itemName, number, speciesName } from './view-model.ts'
import type { GamePanelProps } from './shared.tsx'
import { Assignment, BudWorkPicker } from './activities.tsx'
import { hasDiscoveredSpecies, ownsSpecies } from '../game/collection.ts'
import { abilityDescription } from './ability-view.ts'
import { BreedingPartners } from './breeding-partners.tsx'
import { TONIC_REQUIRED } from './breeding-partners-model.ts'

export function CollectionPanel(props: GamePanelProps) {
  const { state } = props
  const [filter, setFilter] = useState<Affinity | ''>('')
  const [aptitude, setAptitude] = useState<ProductionSkill | ''>('')
  const [status, setStatus] = useState<RosterStatus>('all')
  const [sort, setSort] = useState('recent')
  const [view, setView] = useState<'owned' | 'field'>('owned')
  const [speciesFilter, setSpeciesFilter] = useState('all')
  const [speciesSort, setSpeciesSort] = useState('catalog')
  const collection = filterOwnedBuds(state, { affinity: filter, aptitude, status })
  const fieldGuide = Object.values(SPECIES).filter((species) => {
    if (filter && species.affinity !== filter) return false
    const owned = ownsSpecies(state, species.id)
    const discovered = hasDiscoveredSpecies(state, species.id)
    switch (speciesFilter) {
      case 'owned': return owned
      case 'missing': return !owned
      case 'previous': return discovered && !owned
      case 'discovered': return discovered
      case 'undiscovered': return !discovered
      case 'accessible': return !discovered && state.unlockedZones.some((zoneId) => (ZONES[zoneId].encounters[species.id] ?? 0) > 0)
      default: return true
    }
  })
  if (speciesSort === 'name') fieldGuide.sort((left, right) => left.name.localeCompare(right.name))
  else if (speciesSort === 'discovery') fieldGuide.sort((left, right) => (state.speciesLog[right.id]?.firstAt ?? -1) - (state.speciesLog[left.id]?.firstAt ?? -1))
  if (sort === 'level') collection.sort((x, y) => y.xp - x.xp)
  else if (sort === 'name') collection.sort((x, y) => speciesName(x.speciesId).localeCompare(speciesName(y.speciesId)))
  else collection.reverse()
  const ownedCounts = new Map<string, number>()
  for (const bud of state.buds) ownedCounts.set(bud.speciesId, (ownedCounts.get(bud.speciesId) ?? 0) + 1)
  const discovered = Object.keys(SPECIES).filter((id) => hasDiscoveredSpecies(state, id)).length
  const [selected, setSelected] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  const [condensation, setCondensation] = useState<CondensationSelection | null>(null)
  const selection = selected.filter((id) => state.buds.some((bud) => bud.id === id))
  const toggle = (id: string) => setSelected(selection.includes(id) ? selection.filter((entry) => entry !== id) : [...selection, id].slice(-2))
  return <div className="stack">
    <header className="section-heading"><h1 tabIndex={-1}>Collection</h1><p>{budSlotsUsed(state)}/{MAX_BUDS} spaces · {discovered}/{Object.keys(SPECIES).length} species discovered · {ownedCounts.size} owned{budSlotsUsed(state) > state.buds.length && ` · ${budSlotsUsed(state) - state.buds.length} reserved in market (listed Buds appear in Market)`}</p></header>
    <div className="spread">
      <div className="segmented" aria-label="Collection view">
        <button aria-pressed={view === 'owned'} onClick={() => setView('owned')}>My Buds</button>
        <button aria-pressed={view === 'field'} onClick={() => setView('field')}>Species catalog</button>
      </div>
      <div className="row">
        <label>Affinity<select value={filter} onChange={(event) => setFilter(event.target.value as Affinity | '')}><option value="">All affinities</option>{AFFINITIES.map((affinity) => <option key={affinity}>{affinity}</option>)}</select></label>
        {view === 'owned' && <>
          <label>Work aptitude<select value={aptitude} onChange={(event) => setAptitude(event.target.value as ProductionSkill | '')}><option value="">All aptitudes</option>{PRODUCTION_SKILLS.map((skill) => <option key={skill}>{skill}</option>)}</select></label>
          <label>Bud status<select value={status} onChange={(event) => setStatus(event.target.value as RosterStatus)}>
            <option value="all">All statuses</option><option value="available">Available</option><option value="working">Working</option>
            <option value="formation">In formation</option><option value="breeding">Breeding</option><option value="protected">Protected</option>
          </select></label>
          <label>Sort Buds<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Newest first</option><option value="level">Highest XP</option><option value="name">Species name</option></select></label>
          {(filter || aptitude || status !== 'all') && <button onClick={() => { setFilter(''); setAptitude(''); setStatus('all') }}>Clear filters</button>}
        </>}
        {view === 'field' && <>
          <label>Species status<select value={speciesFilter} onChange={(event) => setSpeciesFilter(event.target.value)}>
            <option value="all">All species</option><option value="owned">Currently owned</option><option value="missing">Not currently owned</option>
            <option value="previous">Discovered, none owned</option><option value="discovered">Discovered</option><option value="undiscovered">Never discovered</option><option value="accessible">Undiscovered in open zones</option>
          </select></label>
          <label>Sort species<select value={speciesSort} onChange={(event) => setSpeciesSort(event.target.value)}><option value="catalog">Catalog order</option><option value="name">Species name</option><option value="discovery">Recently discovered</option></select></label>
        </>}
      </div>
    </div>
    {view === 'owned' ? <>
      <small>Available means free from work, formation and breeding. Working includes paused or blocked assignments. Protection is independent of availability.</small>
      {state.buds.length === 0 ? <Empty>Craft a Capture Kit and win an Earth patrol to earn your first Bud. <a href="#combat">Go to Combat</a></Empty> : collection.length === 0 && <Empty>No owned Buds match these filters. Clear filters to see your roster.</Empty>}
      {selection.length > 0 && <output className="surface spread"><span>Compare: {selection.map((id) => budName(state, id)).join(' vs ')}{selection.length < 2 && ' · choose one more Bud'}</span><span className="row"><button className="primary" disabled={selection.length < 2} onClick={() => setComparing(true)}>Compare Buds</button><button onClick={() => setSelected([])}>Clear</button></span></output>}
      <div className="grid">{collection.map((bud) => <BudCard key={bud.id} bud={bud} compared={selection.includes(bud.id)} toggleCompare={() => toggle(bud.id)} openCondensation={setCondensation} {...props} />)}</div>
      {comparing && selection.length === 2 && <ComparePanel key={`${selection[0]}:${selection[1]}`} state={state} aId={selection[0]} bId={selection[1]} breedingActions={props} close={() => setComparing(false)} />}
    </> : <>
      <small>Never discovered means no recorded discovery. Species removed before discovery tracking began have unknown history; selling or releasing a recorded species keeps its discovery.</small>
      {fieldGuide.length === 0 && <Empty>No species match these filters.</Empty>}
      <div className="grid">{fieldGuide.map((species) => <article key={species.id} className="surface stack tight" aria-label={`${species.name} species`}>
      <div className="bud-heading"><BudMark speciesId={species.id} /><div><h2>{species.name}</h2><small>{species.affinity} · Tier {species.tier} · {species.rarity}</small></div></div>
      <div className="row"><span className={ownedCounts.has(species.id) ? 'tag live' : 'tag'}>{ownedCounts.has(species.id) ? `Owned ×${ownedCounts.get(species.id)}` : state.speciesLog[species.id] ? 'Discovered · none owned' : 'Undiscovered'}</span><span className="tag">{species.breedingGroup} group</span></div>
      {state.speciesLog[species.id] && <small>{recordText(state.speciesLog[species.id])}</small>}
      <p>{species.aptitudes.join(', ')}</p>
      <p><strong>{ABILITIES[species.signature].name}</strong> · {abilityDescription(species.signature)}</p>
      <p className="muted">{species.ability} technique</p>
      <div className="row">{(Object.keys(ZONES) as ZoneId[]).filter((zoneId) => (ZONES[zoneId].encounters[species.id] ?? 0) > 0).map((zoneId) => state.unlockedZones.includes(zoneId)
        ? <a href="#combat" key={zoneId}>Find in {ZONES[zoneId].name}</a>
        : <span className="muted" key={zoneId}>{ZONES[zoneId].name} · locked</span>)}</div>
    </article>)}</div></>}
    {condensation && <CondensationConfirmation {...props} selection={condensation} close={() => setCondensation(null)} />}
  </div>
}

function recordText(record: SpeciesRecord) {
  const counts = ([['Caught', record.caught], ['Hatched', record.hatched], ['Received', record.received]] as const).filter(([, count]) => count > 0).map(([label, count]) => `${label} ${count}`)
  return [...counts, ...record.migrated ? ['Recorded at the collection update; earlier history unknown'] : []].join(' · ')
}

const STATUS_TEXT = { formation: 'In formation', working: 'Working', breeding: 'Breeding', protected: 'Protected', free: 'Free' } as const
const percent = (value: number) => `${Math.round(value * 100)} %`

function ComparePanel({ state, aId, bId, close, breedingActions }: {
  state: GamePanelProps['state']; aId: string; bId: string; close: () => void
  breedingActions?: Pick<GamePanelProps, 'disabled' | 'run'>
}) {
  const first = state.buds.find((bud) => bud.id === aId)!
  const second = state.buds.find((bud) => bud.id === bId)!
  const [skill, setSkill] = useState<ProductionSkill>(defaultCompareSkill(first, second))
  const [useTonic, setTonic] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const result = compareBuds(state, aId, bId, skill)
  if (!result) return null
  const { a, b } = result
  const tonic = itemCount(state, 'brood-tonic')
  const blocker = result.pair.reason ?? (useTonic && tonic < 1 ? TONIC_REQUIRED : null)
  const statusText = (side: typeof a) => side.order ? `Working · ${activityName(side.order)}` : STATUS_TEXT[side.status]
  const techniqueText = (side: typeof a) => side.learned ? `Learned: ${side.learned}` : `Not learned (species: ${side.technique})`
  const workText = (side: typeof a) => !side.work.aptitude ? 'No aptitude' : side.work.cycleMs === undefined ? 'Aptitude · no open order' : `Aptitude · ${duration(side.work.cycleMs)} per cycle`
  const row = (label: string, x: string | number, y: string | number) => <tr key={label}><th scope="row">{label}</th><td>{x}</td><td>{y}</td></tr>
  return <Modal title="Compare Buds" close={close}><div className="stack compare">
    <label>Production skill<select value={skill} onChange={(event) => setSkill(event.target.value as ProductionSkill)}>{PRODUCTION_SKILLS.map((entry) => <option key={entry}>{entry}</option>)}</select></label>
    <table className="compare-table"><thead><tr><th scope="col">Stat</th><th scope="col">A · {speciesName(a.bud.speciesId)}</th><th scope="col">B · {speciesName(b.bud.speciesId)}</th></tr></thead><tbody>
      {row('Status', statusText(a), statusText(b))}
      {row('Attack', a.attack, b.attack)}
      {row('Health', a.health, b.health)}
      {row('Technique', techniqueText(a), techniqueText(b))}
      {row('Signature', ABILITIES[a.signature].name, ABILITIES[b.signature].name)}
      {row(`${skill} work`, workText(a), workText(b))}
      {row('Sex', a.sex, b.sex)}
      {row('Trait', a.trait, b.trait)}
      {row('Breeding group', a.breedingGroup, b.breedingGroup)}
    </tbody></table>
    <p className="muted">{result.order ? `${skill} work is compared on ${activityName(result.order)}, the highest-level order you can start now.` : `No ${skill} order is open to you yet${result.workReason ? ` · ${result.workReason}` : ''}`}</p>
    <p><strong>Breeding</strong> · {result.pair.canBreed ? `These Buds can breed (${speciesName(result.pair.offspringSpeciesId!)}).` : result.pair.reason}</p>
    <ul className="list">{result.inheritance.map((line) => <li key={line.key}>{line.label}: {percent(line.parent)} {line.a} (A) · {percent(line.parent)} {line.b} (B) · {percent(line.random)} random{line.max === undefined ? '' : ` 0–${line.max}`}</li>)}</ul>
    <small>With a Brood Tonic each IV share rises to {percent(result.inheritance[0].enhancedParent)} per parent, leaving {percent(result.inheritance[0].enhancedRandom)} random.</small>
    {breedingActions && <section className="surface subtle stack tight" aria-label="Breed compared pair">
      <h3>Breed this pair</h3>
      <p>A · {budName(state, aId)} ({aId}) is the primary parent. B · {budName(state, bId)} ({bId}) is the partner.</p>
      {result.pair.offspringSpeciesId && <p>Offspring species · <strong>{speciesName(result.pair.offspringSpeciesId)}</strong></p>}
      <small>Both parents stay in your collection and are committed until they produce an egg in {duration(BREEDING_MS)}. The egg then incubates separately.</small>
      <label className="check"><input type="checkbox" checked={useTonic} disabled={breedingActions.disabled || attempted} onChange={(event) => setTonic(event.target.checked)} /> Use one Brood Tonic ({tonic} available)</label>
      <small>{useTonic ? 'Consumes 1 Brood Tonic when breeding begins.' : 'No materials required.'}</small>
      {blocker && <p className="attention">{blocker}</p>}
      {unconfirmed && <p role="alert">Breeding was not confirmed. Close this comparison to review the server message or retry the original request.</p>}
      <button className="primary" disabled={breedingActions.disabled || attempted || Boolean(blocker)} onClick={async () => {
        if (breedingActions.disabled || attempted || blocker) return
        setAttempted(true)
        if (await breedingActions.run({ type: 'breed', primaryId: aId, secondaryId: bId, enhanced: useTonic })) close()
        else setUnconfirmed(true)
      }}>Begin breeding this pair</button>
    </section>}
    <div className="row"><button onClick={close}>Close</button></div>
  </div></Modal>
}

type CondensationSelection = { recipientId: string; recipientName: string; donorId: string; donorName: string }

function CondensationConfirmation({ state, disabled, run, selection, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  selection: CondensationSelection; close: () => void
}) {
  const recipient = state.buds.find(bud => bud.id === selection.recipientId)
  const donor = state.buds.find(bud => bud.id === selection.donorId)
  const problem = !recipient ? 'The selected recipient is no longer owned.'
    : !donor ? 'The selected donor is no longer owned.'
    : recipient.id === donor.id || recipient.speciesId !== donor.speciesId ? 'Choose two different Buds of the same species.'
    : donor.protected ? 'The selected donor is now protected.'
    : isBudCommitted(state, recipient.id) || isBudCommitted(state, donor.id) ? 'A selected Bud is now assigned to work, formation or breeding.'
    : recipient.bond >= 3 ? 'The selected recipient has reached its bond limit.' : null
  const [refusal, setRefusal] = useState<string | null>(null)
  const [attempted, setAttempted] = useState(false)
  // Once observed, an unavailable selection must be reviewed again even if a later poll restores eligibility.
  if (problem && refusal === null) setRefusal(problem)
  const blocked = refusal ?? problem
  return <Modal title="Condense duplicate Bud?" close={close}><div className="stack">
    <p>The donor {selection.donorName} ({selection.donorId}) will permanently leave your collection to improve the bond of {selection.recipientName} ({selection.recipientId}).</p>
    {blocked && <p className="shortfall" role="alert">{blocked} Close this confirmation and review your selection before trying again.</p>}
    <div className="row"><button onClick={close}>{attempted ? 'Close confirmation' : 'Keep both Buds'}</button><button className="danger" disabled={disabled || Boolean(blocked) || attempted} onClick={async () => {
      if (disabled || blocked || attempted) return
      setAttempted(true)
      if (await run({ type: 'condenseBud', budId: selection.recipientId, donorId: selection.donorId, confirm: true })) close()
      else setRefusal('Condensation was not confirmed here. If the connection failed, close this dialog to use the existing Retry action.')
    }}>Condense permanently</button></div>
  </div></Modal>
}

function BudCard({ bud, compared, toggleCompare, openCondensation, ...props }: GamePanelProps & {
  bud: Bud; compared: boolean; toggleCompare: () => void; openCondensation: (selection: CondensationSelection) => void
}) {
  const { state, disabled, run } = props
  const species = SPECIES[bud.speciesId]
  const trainedLevel = budLevelForXp(bud.xp)
  const stats = budCombatStats(bud)
  const occupied = isBudCommitted(state, bud.id)
  const working = activityAssigned(state.activities[bud.id])
  const tenderOrder = state.activities[TENDER_ID]
  const inCombat = tenderOrder?.order.kind === 'battle' && activityAssigned(tenderOrder)
  const trainingLock = inCombat ? 'Stop the active patrol first.' : occupied && !state.formation.includes(bud.id) ? 'Remove this Bud from work or breeding first.'
    : unmet(techniqueRequirements(state, bud))?.message ?? null
  const [releaseOpen, setReleaseOpen] = useState(false)
  const [donor, setDonor] = useState('')
  const [technique, setTechnique] = useState(species.techniques[0])
  const donors = state.buds.filter((candidate) => candidate.id !== bud.id && candidate.speciesId === bud.speciesId && !candidate.protected && !isBudCommitted(state, candidate.id))
  const donorId = donors.some((candidate) => candidate.id === donor) ? donor : donors[0]?.id ?? ''
  return <article className="surface stack" aria-label={`${species.name} ${bud.id}`}>
    <div className="bud-heading"><BudMark speciesId={bud.speciesId} large /><div><h2>{species.name}</h2><small>{species.affinity} · {species.rarity} · {bud.sex}</small></div></div>
    <div className="row"><button aria-pressed={compared} onClick={toggleCompare}>{compared ? 'Selected to compare' : 'Compare'}</button></div>
    <div className="row"><span className="tag">Lv {trainedLevel}</span><span className="tag">{bud.trait}</span>{bud.protected && <span className="tag live">Protected</span>}{occupied && <span className="tag live">{working ? 'Assigned' : state.formation.includes(bud.id) ? 'In formation' : 'Breeding'}</span>}</div>
    <dl className="stat-line bud-stats"><div><dt>Attack</dt><dd>{stats.attack}</dd></div><div><dt>Health</dt><dd>{stats.health}</dd></div><div><dt>Signature</dt><dd>{ABILITIES[species.signature].name}</dd></div><div><dt>Technique</dt><dd>{species.ability}</dd></div></dl>
    <small>{ABILITIES[species.signature].name} · {abilityDescription(species.signature)}</small>
    <small>Aptitudes · {species.aptitudes.join(', ')}</small>
    {working && <><p className="muted">Assigned to {activityName(state.activities[bud.id].order)}.</p><Assignment {...props} activity={state.activities[bud.id]} /></>}
    {(!occupied || working) && <details className="bud-assignment" open={!working}><summary>{working ? 'Change assignment' : 'Assign work'}</summary><BudWorkPicker {...props} bud={bud} /></details>}
    <details>
      <summary>Inspect {species.name}</summary>
      <div className="stack">
        <dl className="stat-line bud-stats">{Object.entries(bud.ivs).map(([stat, value]) => <div key={stat}><dt className="capitalize">{stat} IV</dt><dd>{value}/10</dd></div>)}</dl>
        <small>{number(bud.xp)} XP · Bond {bud.bond} · {species.breedingGroup} breeding group</small>
        <p>{bud.technique ? `Learned technique · ${bud.technique}` : 'No learned technique'}</p>
        <div className="form-grid">
          <label>Learnable technique<select value={technique} onChange={(event) => setTechnique(event.target.value as typeof technique)}>{species.techniques.map((entry) => <option key={entry}>{entry}</option>)}</select></label>
          <button disabled={disabled || Boolean(trainingLock) || technique === bud.technique} onClick={() => void run({ type: 'teachBud', budId: bud.id, technique })}>Teach technique</button>
        </div>
        {trainingLock && <small>{trainingLock}</small>}
        <div className="row">
          <button disabled={disabled} onClick={() => void run({ type: 'protectBud', budId: bud.id, protected: !bud.protected })}>{bud.protected ? 'Remove protection' : 'Protect Bud'}</button>
          {!occupied && !bud.protected && <button className="danger" disabled={disabled} onClick={() => setReleaseOpen(true)}>Release Bud</button>}
        </div>
        {!occupied && bud.bond < 3 && donors.length > 0 && <div className="form-grid">
          <label>Condensation donor<select value={donorId} onChange={(event) => setDonor(event.target.value)}>{donors.map((candidate) => <option key={candidate.id} value={candidate.id}>{budOptionLabel(state, candidate)}</option>)}</select></label>
          <button disabled={disabled} onClick={() => openCondensation({ recipientId: bud.id, recipientName: species.name, donorId, donorName: species.name })}>Condense duplicate</button>
        </div>}
      </div>
    </details>
    {releaseOpen && <Modal title={`Release ${species.name}?`} close={() => setReleaseOpen(false)}><div className="stack">
      <p>{species.name} ({bud.id}) will permanently leave your collection.</p>
      <div className="row"><button onClick={() => setReleaseOpen(false)}>Keep Bud</button><button className="danger" disabled={disabled} onClick={async () => { await run({ type: 'releaseBud', budId: bud.id, confirm: true }); setReleaseOpen(false) }}>Release permanently</button></div>
    </div></Modal>}
  </article>
}

export function NurseryPanel({ state, now, disabled, run }: GamePanelProps) {
  const [primaryId, setPrimary] = useState('')
  const [secondaryId, setSecondary] = useState('')
  const [useTonic, setTonic] = useState(false)
  const [inspectedId, setInspected] = useState<string | null>(null)
  const primary = state.buds.some(bud => bud.id === primaryId) ? primaryId : ''
  const secondary = secondaryId !== primary && state.buds.some(bud => bud.id === secondaryId) ? secondaryId : ''
  const preview = breedingPreview(state, primary, secondary)
  const tonic = itemCount(state, 'brood-tonic')
  const blocker = preview.reason ?? (useTonic && tonic < 1 ? TONIC_REQUIRED : null)
  const { breeding, eggs } = state
  return <div className="stack">
    <header className="section-heading"><h1 tabIndex={-1}>Nursery</h1><p>Pair compatible Buds, incubate their eggs, and inspect each hatchling in your collection.</p></header>
    <section className="surface stack">
      <h2>Breeding pair</h2>
      {breeding && <div className="surface subtle spread"><strong>{budName(state, breeding.primaryId)} × {budName(state, breeding.secondaryId)}</strong><span className="tag live">{breeding.readyAt > now ? `Egg in ${duration(breeding.readyAt - now)}` : 'Processing egg…'}</span></div>}
      {state.buds.length < 2 && <Empty>Breeding requires two compatible Buds free from work and formation. <a href="#buds">View your Buds</a></Empty>}
      {state.buds.length > 0 && <form className="stack" onSubmit={(event) => { event.preventDefault(); if (!disabled && !blocker) void run({ type: 'breed', primaryId: primary, secondaryId: secondary, enhanced: useTonic }) }}>
          <div className="form-grid">
            <label>Primary parent<select value={primary} required onChange={event => { setPrimary(event.target.value); setSecondary(''); setInspected(null) }}>
              <option value="">Choose Bud</option>{state.buds.map(bud => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)} · {bud.sex} · {SPECIES[bud.speciesId].breedingGroup}</option>)}
            </select></label>
            <label>Partner<select value={secondary} required onChange={event => setSecondary(event.target.value)}>
              <option value="">Choose Bud</option>{state.buds.filter(bud => bud.id !== primary).map(bud => <option key={bud.id} value={bud.id}>{budOptionLabel(state, bud)} · {bud.sex} · {SPECIES[bud.speciesId].breedingGroup}</option>)}
            </select></label>
          </div>
          {primaryId && !primary && <p className="attention">The selected primary parent is no longer owned. Choose another primary parent.</p>}
          {secondaryId && !secondary && <p className="attention">The selected partner is no longer available in your owned roster. Choose another partner.</p>}
          {preview.speciesId && <p>Offspring species · <strong>{speciesName(preview.speciesId)}</strong></p>}
          {blocker && <p className="muted">{blocker}</p>}
          <label className="check"><input type="checkbox" checked={useTonic} onChange={(event) => setTonic(event.target.checked)} /> Use one Brood Tonic ({tonic} available)</label>
          <small>Each IV may come from either parent or be rolled anew. {itemName('brood-tonic')} increases the odds of inheriting an IV.</small>
          <BreedingPartners key={state.name} state={state} primaryId={primary} partnerId={secondary} enhanced={useTonic} choose={setSecondary} inspect={setInspected} />
          <div className="row"><button className="primary" disabled={disabled || Boolean(blocker)}>Begin breeding</button><small>{duration(BREEDING_MS)} · {useTonic ? '1 Brood Tonic' : 'No materials required'}</small></div>
        </form>}
    </section>
    {inspectedId && primary && inspectedId !== primary && state.buds.some(bud => bud.id === inspectedId)
      && <ComparePanel key={`${primary}:${inspectedId}`} state={state} aId={primary} bId={inspectedId} close={() => setInspected(null)} />}
    <section className="surface stack">
      <div className="spread"><h2>Incubator</h2><span className="tag">{eggs.length}/{MAX_EGGS} eggs</span></div>
      {eggs.length === 0 && <Empty>No eggs incubating. Breed a pair or look for wild eggs on patrol after your first catch.</Empty>}
      <ul className="list">{eggs.map((egg) => <li className="surface subtle spread" key={egg.id}>
        <div><strong>{speciesName(egg.speciesId)} egg</strong><p className="muted">{egg.source === 'wild' ? 'Wild egg' : 'Bred egg'} · {egg.readyAt <= state.lastAt ? 'Ready to hatch' : egg.readyAt <= now ? 'Checking incubation…' : duration(egg.readyAt - now)}</p></div>
        <button disabled={disabled || egg.readyAt > state.lastAt || budSlotsUsed(state) >= MAX_BUDS} onClick={() => void run({ type: 'hatch', eggId: egg.id })}>Hatch egg</button>
      </li>)}</ul>
      {budSlotsUsed(state) >= MAX_BUDS && <small className="attention">Make space in your collection before hatching an egg.</small>}
    </section>
  </div>
}
