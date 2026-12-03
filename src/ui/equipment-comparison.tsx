import { useState } from 'react'
import { GEAR_DEFINITIONS } from '../data/index.ts'
import type { Gear, GearSlot } from '../game/types.ts'
import { compareEquipment } from './equipment-model.ts'
import type { GamePanelProps } from './shared.tsx'

const gearLabel = (gear: Gear | null) => gear
  ? `${GEAR_DEFINITIONS[gear.definitionId].name} +${gear.bonus}${gear.technique ? ` · ${gear.technique}` : ''} · ${gear.id}${gear.maker ? ` · Made by ${gear.maker}` : ''}`
  : 'Unequipped'
const delta = (before: number, after: number) => `${after > before ? '+' : ''}${after - before}`

/** Inspection stays local; the explicit action applies the compared instance through the existing command. */
export function EquipmentComparison({ state, slot, disabled, run }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & { slot: GearSlot }) {
  const [choice, setChoice] = useState('')
  const gear = state.equipment.filter(entry => entry.slot === slot && Object.hasOwn(GEAR_DEFINITIONS, entry.definitionId)
    && GEAR_DEFINITIONS[entry.definitionId].slot === slot)
  const selectedId = choice === 'none' ? null : choice.slice('gear:'.length)
  const result = choice ? compareEquipment(state, slot, selectedId) : null
  const stale = Boolean(result && 'error' in result)
  const numericRow = (label: string, before: number, after: number) => <tr key={label}><th scope="row">{label}</th><td>{before}</td><td>{after} ({delta(before, after)})</td></tr>
  const textRow = (label: string, before: string, after: string) => <tr key={label}><th scope="row">{label}</th><td>{before}</td><td>{after}{before === after ? ' · unchanged' : ' · changed'}</td></tr>
  return <details className="surface subtle stack tight" aria-label={`${slot === 'weapon' ? 'Weapon' : 'Armor'} comparison`}>
    <summary>Compare owned {slot}</summary>
    <label>Preview {slot}<select value={stale ? '' : choice} onChange={event => setChoice(event.target.value)}>
      <option value="">Choose equipment to compare</option>
      <option value="none">Unequipped</option>
      {gear.map(entry => <option key={entry.id} value={`gear:${entry.id}`}>{gearLabel(entry)}</option>)}
    </select></label>
    {result && ('error' in result ? <p className="attention">{result.error}</p> : <div className="stack tight" aria-live="polite">
      <p><strong>Currently equipped:</strong> {gearLabel(result.current)}</p>
      <p><strong>Preview:</strong> {gearLabel(result.candidate)}</p>
      <table className="compare-table"><thead><tr><th scope="col">Loadout</th><th scope="col">Current</th><th scope="col">Preview (change)</th></tr></thead><tbody>
        {numericRow('Tender Attack', result.before.attack, result.after.attack)}
        {numericRow('Tender Health', result.before.health, result.after.health)}
        {numericRow('Battle Tender Attack', result.before.battleAttack, result.after.battleAttack)}
        {numericRow('Battle Tender Health', result.before.battleHealth, result.after.battleHealth)}
        {result.before.buds.map((bud, index) => numericRow(`${index + 1}. ${bud.name} Attack`, bud.attack, result.after.buds[index].attack))}
        {textRow('Primary discipline', result.before.discipline, result.after.discipline)}
        {textRow('Weapon technique', result.before.technique ?? 'None', result.after.technique ?? 'None')}
        {textRow('Armor effect', result.before.effect ?? 'None', result.after.effect ?? 'None')}
        {textRow('Resonance support', result.before.support ? 'Yes' : 'No', result.after.support ? 'Yes' : 'No')}
      </tbody></table>
      {result.requirements.map(requirement => <small key={requirement.label} className={requirement.met ? 'muted' : 'shortfall'}>{requirement.label} · Current Lv {requirement.current} · {requirement.met ? 'Met' : 'Not met'}</small>)}
      <p className={result.eligible ? 'muted' : 'shortfall'}>{result.eligible
        ? result.candidate?.id === result.current?.id ? 'This is already equipped.' : 'Eligible now. Apply this choice below.'
        : `Cannot apply now: ${result.blockers.join(' ')}`}</p>
      <button type="button" className="primary" disabled={disabled || !result.eligible || result.candidate?.id === result.current?.id} onClick={() => {
        if (disabled || !result.eligible || result.candidate?.id === result.current?.id) return
        void run({ type: 'equip', slot, gearId: result.candidate?.id ?? null })
      }}>{result.candidate ? `Equip compared ${slot}` : `Unequip ${slot}`}</button>
      <small className="muted">Battle values use your current formation, including reserve rounding and Command bonuses, before triggered effects. These are equipment facts, not a prediction of victory. Previewing keeps your equipment and presets unchanged.</small>
    </div>)}
  </details>
}
