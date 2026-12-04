import { useState } from 'react'
import { GEAR_DEFINITIONS } from '../data/index.ts'
import { PRESET_NAME_MAX } from '../game/limits.ts'
import { authorPresetReason, presetIntentSnapshot } from '../game/presets.ts'
import { draftPresetRequirements, equipRequirements, unmet } from '../game/requirements.ts'
import type { FormationPreset, Gear, GearSlot, PlayerView } from '../game/types.ts'
import { Modal, type GamePanelProps } from './shared.tsx'
import { budOptionLabel } from './view-model.ts'
import { PresetCombatPreview } from './preset-combat-preview.tsx'

const gearLabel = (gear: Gear) => `${GEAR_DEFINITIONS[gear.definitionId].name} +${gear.bonus}${gear.technique ? ` · ${gear.technique}` : ''} · ${gear.id}${gear.maker ? ` · Made by ${gear.maker}` : ''}`
const ownedGear = (state: PlayerView, slot: GearSlot) => state.equipment.filter(gear => gear.slot === slot && GEAR_DEFINITIONS[gear.definitionId]?.slot === slot)

export function PresetEditor({ state, disabled, run, slot, close }: Pick<GamePanelProps, 'state' | 'disabled' | 'run'> & {
  slot: number; close: () => void
}) {
  // Snapshot only once: polling must not replace the selected slot or local edits.
  const [expected] = useState(() => presetIntentSnapshot(state.presets?.[slot]))
  const [wasSaved] = useState(() => Boolean(state.presets?.[slot]))
  const [preset, setPreset] = useState<FormationPreset>(() => structuredClone(state.presets?.[slot] ?? {
    name: `Preset ${slot + 1}`, budIds: [], weapon: null, armor: null,
  }))
  const [addId, setAddId] = useState('')
  const changed = expected !== presetIntentSnapshot(state.presets?.[slot])
  const reason = authorPresetReason(state, preset)
  const blockers = reason ? [] : draftPresetRequirements(state, preset).filter(requirement => !requirement.met)
  const available = state.buds.filter(bud => !preset.budIds.includes(bud.id))
  const adding = available.find(bud => bud.id === addId)
  const budLabel = (id: string) => {
    const bud = state.buds.find(entry => entry.id === id)
    return bud ? budOptionLabel(state, bud) : `Unavailable Bud · ${id}`
  }
  const equipmentLabel = (slot: GearSlot) => {
    const id = preset[slot]
    const gear = ownedGear(state, slot).find(entry => entry.id === id)
    return id === null ? 'Unequipped' : gear ? gearLabel(gear) : `Unavailable gear · ${id}`
  }
  function move(index: number, to: number) {
    const budIds = [...preset.budIds]
    budIds.splice(to, 0, ...budIds.splice(index, 1))
    setPreset({ ...preset, budIds })
  }

  return <Modal title={wasSaved ? 'Edit formation preset' : 'Create formation preset'} close={close}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (disabled || reason || changed) return
      if (await run({ type: 'authorPreset', slot, preset, expected })) close()
    }}>
      <p>Prepare a saved lineup and Tender loadout while current work continues. Saving changes only this preset; applying it is a separate action.</p>
      <label>Preset name<input required maxLength={PRESET_NAME_MAX} value={preset.name} disabled={disabled} onChange={event => setPreset({ ...preset, name: event.target.value })} /></label>
      <section className="stack tight" aria-label="Preset lineup">
        <div className="spread"><h3>Proposed lineup</h3><small>{preset.budIds.length}/5 Buds</small></div>
        <p className="muted">Order Buds from the frontline back. An empty lineup keeps the Tender solo. Owned Buds can be prepared while working or breeding; applying waits until they are available.</p>
        {preset.budIds.length === 0 && <p>Tender solo</p>}
        <ol className="clean-list stack tight">{preset.budIds.map((id, index) => <li className="surface subtle stack tight" key={index} aria-label={`Preset lineup position ${index + 1}`}>
          <label>Preset Bud {index + 1}<select value={id} disabled={disabled} onChange={event => setPreset({ ...preset, budIds: preset.budIds.map((entry, at) => at === index ? event.target.value : entry) })}>
            {!state.buds.some(bud => bud.id === id) && <option value={id} disabled>{budLabel(id)}</option>}
            {state.buds.map(bud => <option value={bud.id} key={bud.id} disabled={preset.budIds.some((entry, at) => at !== index && entry === bud.id)}>{budOptionLabel(state, bud)}</option>)}
          </select></label>
          <div className="row">
            <button type="button" className="small" aria-label={`Move preset Bud ${index + 1} forward`} disabled={disabled || index === 0} onClick={() => move(index, index - 1)}>Forward</button>
            <button type="button" className="small" aria-label={`Move preset Bud ${index + 1} back`} disabled={disabled || index === preset.budIds.length - 1} onClick={() => move(index, index + 1)}>Back</button>
            <button type="button" className="small" aria-label={`Remove preset Bud ${index + 1}`} disabled={disabled} onClick={() => setPreset({ ...preset, budIds: preset.budIds.filter((_, at) => at !== index) })}>Remove</button>
          </div>
        </li>)}</ol>
        <label>Add preset Bud<select value={addId} disabled={disabled || preset.budIds.length >= 5} onChange={event => setAddId(event.target.value)}>
          <option value="">Choose an owned Bud</option>
          {addId && !adding && <option value={addId} disabled>Unavailable or already selected Bud · {addId}</option>}
          {available.map(bud => <option value={bud.id} key={bud.id}>{budOptionLabel(state, bud)}</option>)}
        </select></label>
        <button type="button" className="small" disabled={disabled || !adding || preset.budIds.length >= 5} onClick={() => {
          if (!adding) return
          setPreset({ ...preset, budIds: [...preset.budIds, adding.id] })
          setAddId('')
        }}>Add Bud</button>
      </section>
      <section className="stack tight" aria-label="Preset equipment">
        <h3>Proposed Tender equipment</h3>
        <p className="muted">Choose actual owned equipment or unequipped. Gear with unmet level requirements can be saved for later.</p>
        {(['weapon', 'armor'] as const).map(slot => {
          const choices = ownedGear(state, slot)
          const id = preset[slot]
          return <label key={slot}>Preset {slot}<select value={id ?? ''} disabled={disabled} onChange={event => setPreset({ ...preset, [slot]: event.target.value || null })}>
            <option value="">Unequipped</option>
            {id !== null && !choices.some(gear => gear.id === id) && <option value={id} disabled>Unavailable gear · {id}</option>}
            {choices.map(gear => {
              const locked = unmet(equipRequirements(state, gear))
              return <option value={gear.id} key={gear.id}>{gearLabel(gear)}{locked ? ` · Requires ${locked.label}` : ''}</option>
            })}
          </select></label>
        })}
      </section>
      <section className="surface subtle stack tight" aria-label="Preset application preview">
        <h3>Application preview</h3>
        <p>Lineup: {preset.budIds.length ? preset.budIds.map(budLabel).join(' → ') : 'Tender solo'}.</p>
        <p>Weapon: {equipmentLabel('weapon')}</p>
        <p>Armor: {equipmentLabel('armor')}</p>
        <PresetCombatPreview state={state} preset={preset} />
        {!reason && (blockers.length ? <>
          <p className="attention">Cannot apply now. You can still save this preset.</p>
          <ul>{blockers.map((requirement, index) => <li key={index}>{requirement.label}</li>)}</ul>
        </> : <p>Eligible to apply now. Save first, then use Apply separately.</p>)}
        <small className="muted">Previewing and saving leave the live lineup, equipment, work and published ranked defense unchanged. Application requirements are checked again when you apply.</small>
      </section>
      {reason && <p className="shortfall">Cannot save: {reason}</p>}
      {changed && <p className="shortfall" role="alert">This saved preset changed since the editor opened. Your draft is still here. Cancel and reopen the slot to edit the current version.</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={disabled || Boolean(reason) || changed}>Save preset</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Modal>
}
