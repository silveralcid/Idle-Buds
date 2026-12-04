import { useState } from 'react'
import type { ChallengeReward } from '../data/catalog.ts'
import { ABILITIES, AFFINITIES, CAPTURE_ITEMS, CHALLENGE_COOLDOWN_MS, CHALLENGES, COMBAT_SKILLS, GEAR_DEFINITIONS, SPECIES, ZONES } from '../data/index.ts'
import { buildFormation, isBudCommitted, levelForXp, MAX_CAPTURE_RULES, TENDER_ID } from '../game/index.ts'
import { MAX_PRESETS, PRESET_INTENT_SNAPSHOT_MAX, PRESET_NAME_MAX } from '../game/limits.ts'
import { activityAssigned } from '../game/breeding.ts'
import { challengeRequirements } from '../game/challenges.ts'
import { presetApplySnapshot, presetDeletionSnapshot } from '../game/presets.ts'
import type { CaptureFilter, GearSlot, ZoneId } from '../game/types.ts'
import { BattleReplay } from './battle-replay.tsx'
import { Empty } from './shared.tsx'
import { equipRequirements, presetRequirements, unmet, zoneRequirements } from '../game/requirements.ts'
import { budName, duration, itemName, number, speciesName } from './view-model.ts'
import type { GamePanelProps } from './shared.tsx'
import { EquipmentComparison } from './equipment-comparison.tsx'
import { ChallengeScout } from './challenge-scout.tsx'
import { PresetEditor } from './preset-editor.tsx'
import { ActivityQueue, Assignment } from './activities.tsx'
import { FinitePatrol } from './finite-patrol.tsx'
import { capturePreview } from './capture-preview-model.ts'

export { BattleLog } from './battle-replay.tsx'

export function CombatPanel(props: GamePanelProps) {
  const { state, now, disabled, run } = props
  const encounter = state.lastEncounter
  const activity = state.activities[TENDER_ID]
  const patrol = activity?.order.kind === 'battle' ? activity : undefined
  return <div className="stack">
    <header className="section-heading spread"><h1 tabIndex={-1}>Combat</h1><a href="#formation">Manage formation</a></header>
    <section className="surface"><dl className="stat-line">{COMBAT_SKILLS.map((skill) => <div key={skill}><dt>{skill}</dt><dd>Lv {levelForXp(state.xp[skill])}</dd></div>)}</dl></section>
    {patrol && <section className="surface stack tight" aria-label="Active patrol">
      <div className="combat-status">
        <div><strong>{patrol.order.kind === 'battle' && ZONES[patrol.order.zoneId].name}</strong><small className="muted"> · {patrol.nextAt === null ? patrol.stopReason : `Next encounter in ${duration(patrol.nextAt - now)}`}</small></div>
        <div className="row">
          {activityAssigned(patrol) && (patrol.nextAt !== null || patrol.status === 'blocked') && <button disabled={disabled} onClick={() => void run({ type: 'pauseActivity' })}>Pause patrol</button>}
          {activityAssigned(patrol) && patrol.nextAt === null && <button disabled={disabled} onClick={() => void run({ type: 'resumeActivity' })}>Resume patrol</button>}
          <button disabled={disabled} onClick={() => void run({ type: 'stopActivity' })}>Stop patrol</button>
        </div>
      </div>
      <small>{patrol.remainingCount === null ? 'Continuous patrol' : `${number(patrol.remainingCount)} ${patrol.remainingCount === 1 ? 'encounter' : 'encounters'} remaining`}</small>
      <ActivityQueue {...props} activity={patrol} />
      {patrol.status === 'blocked' && patrol.stopReason?.includes('Inventory full') && <a href="#inventory">Manage inventory</a>}
    </section>}
    {activity && !patrol && activity.queue.some(order => order.kind === 'battle') && <section className="surface stack tight" aria-label="Tender work before patrol">
      <h2>Current Tender work</h2>
      <Assignment {...props} activity={activity} />
    </section>}
    {encounter && <article className="surface line stack tight" aria-label="Latest encounter">
      <BattleReplay result={encounter.battle} battleId={encounter.id ?? `legacy-${state.stats.battles}`} leftLabel={state.name} rightLabel={ZONES[encounter.zoneId].name} />
      <small className="muted">Latest capture: {encounter.capture.reason}</small>
    </article>}
    {!encounter && <section className="surface stack"><Empty>Choose a patrol to begin. Your Tender can fight solo.</Empty><p className="muted">Your formation battles automatically. Watch each clash here.</p></section>}
    <h2>Patrols</h2>
    <FinitePatrol {...props} />
    <div className="patrol-list">{(Object.entries(ZONES) as [ZoneId, typeof ZONES[ZoneId]][]).map(([zoneId, zone]) => {
      const locked = unmet(zoneRequirements(state, zoneId))
      const weight = Object.values(zone.encounters).reduce((sum, value) => sum + value, 0)
      const active = patrol?.order.kind === 'battle' && patrol.order.zoneId === zoneId && patrol.nextAt !== null
      return <article className="surface stack patrol-option" key={zoneId} aria-label={`${zone.name} patrol`}>
        <h3>{zone.name}</h3>
        {locked && <small className="shortfall">{locked.label}</small>}
        <small>{duration(zone.durationMs)} per battle · {state.stats.zoneWins[zoneId]} wins</small>
        <details><summary>Encounter pool</summary><ul className="list">{Object.entries(zone.encounters).map(([id, odds]) => <li className="spread" key={id}>{speciesName(id)} <small>{Math.round(100 * odds / weight)}%</small></li>)}</ul></details>
        <button className={active ? '' : 'primary'} disabled={disabled || !!locked || active} onClick={() => void run({ type: 'startActivity', order: { kind: 'battle', zoneId } })}>{active ? 'Patrolling' : `Patrol ${zone.name}`}</button>
      </article>
    })}</div>
    <ChallengesSection {...props} />
    <CapturePanel {...props} />
  </div>
}

function rewardText(reward: ChallengeReward): string {
  return [
    ...Object.entries(reward.items ?? {}).map(([id, amount]) => `${itemName(id)} ×${amount}`),
    ...reward.gearId ? [`${GEAR_DEFINITIONS[reward.gearId].name} +${GEAR_DEFINITIONS[reward.gearId].maxBonus}`] : [],
  ].join(', ')
}

function ChallengesSection({ state, now, disabled, run }: GamePanelProps) {
  const [replayId, setReplayId] = useState<string | null>(null)
  return <section className="stack" aria-label="Challenges">
    <h2>Challenges</h2>
    <p className="muted">Fixed foes, no coins. Your formation fights each wave in order and keeps its health between waves. Each challenge rests {duration(CHALLENGE_COOLDOWN_MS)} after an attempt.</p>
    <div className="patrol-list">{Object.values(CHALLENGES).map((challenge) => {
      const record = state.challenges?.[challenge.id]
      const blocked = unmet(challengeRequirements(state, challenge.id, now))
      const cleared = record?.firstClearAt !== undefined
      const open = replayId === challenge.id && record
      return <article className="surface stack challenge-option" key={challenge.id} aria-label={`${challenge.name} challenge`}>
        <div className="spread"><h3>{challenge.name}</h3>{cleared && <span className="tag live">Cleared · {challenge.title}</span>}</div>
        <small className="muted">{ZONES[challenge.zoneId].name} · {challenge.waves.length} {challenge.waves.length === 1 ? 'wave' : 'waves'}</small>
        <p>{challenge.question}</p>
        <ChallengeScout challengeId={challenge.id} />
        <small>First clear{cleared ? ' (earned)' : ''}: {rewardText(challenge.firstClear)} and the title {challenge.title}</small>
        <small>Repeat clears: {rewardText(challenge.repeat)}</small>
        {blocked && <small className="shortfall">{blocked.label}</small>}
        {record && <small>{record.attempts} {record.attempts === 1 ? 'attempt' : 'attempts'} · {record.clears} {record.clears === 1 ? 'clear' : 'clears'}</small>}
        <button className="primary" disabled={disabled || !!blocked} onClick={() => void run({ type: 'attemptChallenge', challengeId: challenge.id })}>Attempt {challenge.name}</button>
        {record && <div className="stack tight">
          <div className="spread"><strong>Last attempt: {record.last.won ? 'Victory' : 'Defeat'}</strong><small className="muted">{record.last.waves.length} of {challenge.waves.length} {challenge.waves.length === 1 ? 'wave' : 'waves'} fought</small></div>
          <button className="small" aria-expanded={!!open} onClick={() => setReplayId(open ? null : challenge.id)}>{open ? 'Hide replay' : 'Watch replay'}</button>
        </div>}
        {open && record.last.waves.map((wave, index) => <div className="stack tight" key={index}>
          <h4>Wave {index + 1}</h4>
          <BattleReplay result={wave} battleId={`challenge-${challenge.id}-${record.attempts}-${index}`} leftLabel={state.name} rightLabel={`${challenge.name} · wave ${index + 1}`} autoPlay={false} />
        </div>)}
      </article>
    })}</div>
  </section>
}

const filterConditions: { value: CaptureFilter['condition']; label: string }[] = [
  { value: 'new', label: 'Not currently owned' }, { value: 'undiscovered', label: 'Never discovered' },
  { value: 'rarity', label: 'Rarity' }, { value: 'species', label: 'Species' },
  { value: 'affinity', label: 'Affinity' }, { value: 'any', label: 'All encounters' },
]
const filterValues = {
  rarity: ['Common', 'Uncommon', 'Rare'].map((value) => [value, value]),
  species: Object.values(SPECIES).map((species) => [species.id, species.name]),
  affinity: AFFINITIES.map((value) => [value, value]),
}

function CapturePanel({ state, disabled, run }: GamePanelProps) {
  const [draft, setDraft] = useState<CaptureFilter[] | null>(null)
  const [previewSpecies, setPreviewSpecies] = useState(Object.keys(SPECIES)[0])
  const filters = draft ?? state.captureFilters
  const preview = capturePreview(state, filters, previewSpecies)
  const previewCondition = filterConditions.find(entry => entry.value === preview.rule?.condition)?.label
  const previewValue = preview.rule?.value && (preview.rule.condition === 'species' ? speciesName(preview.rule.value) : preview.rule.value)
  function update(index: number, filter: CaptureFilter) {
    setDraft(filters.map((entry, position) => position === index ? filter : entry))
  }
  function move(index: number, step: number) {
    const reordered = [...filters]
    const [entry] = reordered.splice(index, 1)
    reordered.splice(index + step, 0, entry)
    setDraft(reordered)
  }
  return <section className="surface stack" aria-label="Automatic capture">
    <div className="spread"><h2>Automatic capture</h2><a href="#crafting">Craft capture devices</a></div>
    <p className="muted">After a victory the first matching rule decides whether to use one device or skip. A failed attempt still uses its device.</p>
    <small>Not currently owned includes species you previously sold or released. Never discovered uses your permanent discovery record; specimens removed before that record existed have unknown history.</small>
    <ul className="amounts">{Object.keys(CAPTURE_ITEMS).map((id) => <li key={id}>{itemName(id)} <strong>{number(state.inventory[id] ?? 0)}</strong></li>)}</ul>
    {filters.length === 0 && <Empty>No capture rules set. Add a rule to catch Buds.</Empty>}
    <ol className="clean-list stack">{filters.map((rule, index) => <li key={index} className="stack tight">
      <div className="form-grid">
        <label>Match<select value={rule.condition} onChange={(event) => {
          const condition = event.target.value as CaptureFilter['condition']
          const value = condition in filterValues ? filterValues[condition as keyof typeof filterValues][0][0] : undefined
          update(index, { itemId: rule.itemId, condition, ...(value && { value }) })
        }}>{filterConditions.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}</select></label>
        {rule.condition in filterValues && <label>Value<select value={rule.value} onChange={(event) => update(index, { ...rule, value: event.target.value })}>
          {filterValues[rule.condition as keyof typeof filterValues].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        <label>Action<select value={rule.itemId} onChange={(event) => update(index, { ...rule, itemId: event.target.value })}>
          <option value="skip">Skip capture</option>{Object.keys(CAPTURE_ITEMS).map((id) => <option key={id} value={id}>{itemName(id)}</option>)}
        </select></label>
      </div>
      <div className="row">
        <button type="button" className="small quiet" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move rule ${index + 1} up`}>Move up</button>
        <button type="button" className="small quiet" disabled={index === filters.length - 1} onClick={() => move(index, 1)} aria-label={`Move rule ${index + 1} down`}>Move down</button>
        <button type="button" className="small quiet" onClick={() => setDraft(filters.filter((_, position) => position !== index))} aria-label={`Remove rule ${index + 1}`}>Remove</button>
      </div>
    </li>)}</ol>
    <div className="row">
      <button disabled={filters.length >= MAX_CAPTURE_RULES} onClick={() => setDraft([...filters, { condition: 'any', itemId: 'capture-kit' }])}>Add capture rule</button>
      {draft && <><button className="primary" disabled={disabled} onClick={async () => { if (await run({ type: 'setCaptureFilters', filters })) setDraft(null) }}>Save capture rules</button><button onClick={() => setDraft(null)}>Discard changes</button></>}
    </div>
    {filters.length >= MAX_CAPTURE_RULES && <small>Maximum {MAX_CAPTURE_RULES} rules.</small>}
    <details>
      <summary>Preview capture rules</summary>
      <section className="surface subtle stack tight" aria-label="Capture rule preview">
        <h3>Capture rule preview</h3>
        <p>{draft ? 'Evaluating unsaved rules. Save capture rules separately to use them during patrols.' : 'Evaluating saved rules.'}</p>
        <label>Preview species<select value={previewSpecies} onChange={event => setPreviewSpecies(event.target.value)}>
          {Object.values(SPECIES).map(species => <option key={species.id} value={species.id}>{species.name}</option>)}
        </select></label>
        <small>Inspect how these rules would respond after a victory. Choosing a species here does not select a patrol encounter.</small>
        {preview.rule && preview.ruleIndex !== null && <>
          <p><strong>First match: Rule {preview.ruleIndex + 1}</strong> · {previewCondition}{previewValue && `: ${previewValue}`}</p>
          <p>Action: {preview.rule.itemId === 'skip' ? 'Skip capture' : itemName(preview.rule.itemId)}</p>
        </>}
        <output aria-live="polite">{preview.status === 'no-match' ? 'No rule matches this species. Capture would be skipped.'
          : preview.status === 'skip' ? 'The first matching rule skips capture. No device would be used.'
          : preview.status === 'full' ? 'Your collection is full. No capture attempt would be made.'
          : preview.status === 'out-of-stock' ? 'The first matching device is out of stock. Later rules are not tried.'
          : preview.status === 'ready' ? 'Eligible for one capture attempt after a victory.' : 'Choose a known species to preview.'}</output>
        {preview.stock !== null && <>
          <p>Selected device in inventory: <strong>{number(preview.stock)}</strong> · Collection spaces: {preview.slotsUsed}/{preview.capacity}</p>
          <p>Chance per attempt with current stats: <strong>{preview.chance}%</strong></p>
          <small>Each attempt uses one device, including a failure. Actual chance is checked after victory-time skill XP, so it may differ from this current-stat preview.</small>
        </>}
        <small>The first matching rule decides. Later rules do not replace a skip or an unavailable device. Previewing spends nothing and does not save rules.</small>
      </section>
    </details>
  </section>
}

export function FormationPanel({ state, disabled, run }: GamePanelProps) {
  const order = state.activities[TENDER_ID]
  const inCombat = order?.order.kind === 'battle' && activityAssigned(order)
  const editingDisabled = disabled || inCombat
  const team = buildFormation(state)
  const active = state.formation
  const available = state.buds.filter((bud) => !active.includes(bud.id) && !isBudCommitted(state, bud.id))
  function move(index: number, step: number) {
    const reordered = [...active]
    const [budId] = reordered.splice(index, 1)
    reordered.splice(index + step, 0, budId)
    void run({ type: 'setFormation', budIds: reordered })
  }

  return <div className="stack">
    <header className="section-heading"><h1 tabIndex={-1}>Formation</h1><p>Order up to five Buds from the frontline back. The Tender joins the fight once the frontline Buds fall.</p></header>
    {inCombat && <div className="banner spread"><span>Your formation is on patrol.</span><button disabled={disabled} onClick={() => void run({ type: 'stopActivity' })}>Stop patrol to edit</button></div>}
    <section className="surface stack" aria-label="Lineup">
      <div className="spread"><h2>Lineup</h2><span className="tag">{active.length}/5 Buds</span></div>
      {active.length === 0 && <Empty>Your Tender is fighting solo.</Empty>}
      {active.length > 0 && <ol className="clean-list stack">{team.buds.map((unit, index) => <li key={unit.id}>
        <div className="spread"><div><h3>{unit.name}</h3><small>{unit.attack} Attack · {unit.health} Health · {unit.ability}{unit.technique && ` · ${unit.technique}`}{unit.signature && ` · ${ABILITIES[unit.signature].name}`}</small></div>
          <div className="row">
            <button className="small quiet" disabled={editingDisabled || index === 0} onClick={() => move(index, -1)} aria-label={`Move ${unit.name} forward`}>Forward</button>
            <button className="small quiet" disabled={editingDisabled || index === active.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${unit.name} back`}>Back</button>
            <button className="small" disabled={editingDisabled} onClick={() => void run({ type: 'setFormation', budIds: active.filter((id) => id !== unit.id) })} aria-label={`Remove ${unit.name} from formation`}>Remove</button>
          </div>
        </div>
      </li>)}</ol>}
      <div className="surface subtle spread"><h3>Tender</h3><small>{team.commander.attack} Attack · {team.commander.health} Health{team.commander.technique && ` · ${team.commander.technique}`}</small></div>
      {available.length > 0 && active.length < 5 && <div className="row">{available.map((bud) => <button key={bud.id} disabled={editingDisabled} onClick={() => void run({ type: 'setFormation', budIds: [...active, bud.id] })}>Add {budName(state, bud.id)} · {bud.id}</button>)}</div>}
      {state.buds.length === 0 && <a href="#combat">Go to patrols to catch your first Bud</a>}
    </section>
    <section className="surface stack" aria-label="Tender equipment">
      <h2>Tender equipment</h2>
      {(['weapon', 'armor'] as GearSlot[]).map((slot) => <div className="stack tight" key={slot}>
        <label>{slot === 'weapon' ? 'Weapon' : 'Armor'}<select value={state.loadout[slot] ?? ''} disabled={editingDisabled} onChange={(event) => void run({ type: 'equip', slot, gearId: event.target.value || null })}>
          <option value="">Unequipped</option>{state.equipment.filter((gear) => gear.slot === slot).map((gear) => {
            const definition = GEAR_DEFINITIONS[gear.definitionId]
            const locked = unmet(equipRequirements(state, gear))
            return <option key={gear.id} value={gear.id} disabled={Boolean(locked)}>{definition.name} +{gear.bonus}{gear.technique && ` · ${gear.technique}`}{gear.maker && ` · Made by ${gear.maker}`}{locked && ` · Requires ${locked.label}`}</option>
          })}
        </select></label>
        <EquipmentComparison key={`${state.name}:${slot}`} state={state} slot={slot} disabled={disabled} run={run} />
      </div>)}
      <a href="#crafting">See equipment recipes</a>
    </section>
    <PresetsSection state={state} disabled={disabled} run={run} />
  </div>
}

function PresetsSection({ state, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'>) {
  const [renaming, setRenaming] = useState<{ slot: number; name: string } | null>(null)
  const [authoring, setAuthoring] = useState<number | null>(null)
  const gearName = (id: string | null) => {
    const gear = id === null ? undefined : state.equipment.find((entry) => entry.id === id)
    return gear ? GEAR_DEFINITIONS[gear.definitionId].name : id === null ? 'None' : 'Missing gear'
  }
  return <section className="surface stack" aria-label="Presets">
    <div className="spread"><h2>Presets</h2><small className="muted">Saved formation and gear</small></div>
    <p className="muted">Prepare or edit a preset while your patrol and production continue, or capture the current lineup and equipment. Saving and applying are separate actions.</p>
    {Array.from({ length: MAX_PRESETS }, (_, slot) => {
      const saved = state.presets?.[slot] ?? null
      const blocked = saved ? unmet(presetRequirements(state, slot)) : undefined
      const expected = saved ? presetApplySnapshot(state, slot) : undefined
      const deletionExpected = saved ? presetDeletionSnapshot(state, slot) : undefined
      const deletionTooLarge = deletionExpected !== undefined && deletionExpected.length > PRESET_INTENT_SNAPSHOT_MAX
      return <article className="surface subtle stack tight preset-slot" key={slot} aria-label={`Preset ${slot + 1}`}>
        {renaming?.slot === slot ? <form className="row" onSubmit={async (event) => {
          event.preventDefault()
          if (await run({ type: 'renamePreset', slot, name: renaming.name })) setRenaming(null)
        }}>
          <label>Preset name<input value={renaming.name} maxLength={PRESET_NAME_MAX} onChange={(event) => setRenaming({ slot, name: event.target.value })} /></label>
          <button className="small primary" type="submit" disabled={disabled || renaming.name.trim() === ''}>Save name</button>
          <button className="small" type="button" onClick={() => setRenaming(null)}>Cancel</button>
        </form> : <h3>{saved ? saved.name : `Slot ${slot + 1} · Empty`}</h3>}
        {saved && <small>{saved.budIds.length > 0 ? saved.budIds.map((id) => budName(state, id)).join(', ') : 'Tender solo'} · Weapon: {gearName(saved.weapon)} · Armor: {gearName(saved.armor)}</small>}
        <div className="row">
          <button className="small" disabled={disabled} onClick={() => setAuthoring(slot)}>{saved ? 'Edit preset' : 'Create preset'}</button>
          <button className="small" disabled={disabled} onClick={() => void run({ type: 'savePreset', slot, name: saved?.name ?? `Preset ${slot + 1}` })}>Save current</button>
          {saved && <>
            <button className="small" disabled={disabled} onClick={() => setRenaming({ slot, name: saved.name })}>Rename</button>
            <button className="small primary" disabled={disabled || Boolean(blocked)} onClick={() => void run({ type: 'applyPreset', slot, expected })}>Apply</button>
            <button className="small" disabled={disabled || deletionTooLarge} onClick={() => void run({ type: 'clearPreset', slot, expected: deletionExpected })}>Clear</button>
          </>}
        </div>
        {deletionTooLarge && <p className="attention" role="alert">This saved preset is too large to review for deletion. Replace the saved slot with a current formation capture before deleting.</p>}
        {blocked && <small className="shortfall">Cannot apply: {blocked.label}</small>}
      </article>
    })}
    {authoring !== null && <PresetEditor {...{ state, disabled, run }} slot={authoring} close={() => setAuthoring(null)} />}
  </section>
}
