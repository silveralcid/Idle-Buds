import { ABILITIES } from '../data/index.ts'
import type { FormationPreset, PlayerView } from '../game/types.ts'
import { presetCombatPreview } from './preset-preview-model.ts'

/** This projection receives no gameplay command callback. Saving and applying stay separate. */
export function PresetCombatPreview({ state, preset }: { state: PlayerView; preset: FormationPreset }) {
  const preview = presetCombatPreview(state, preset)
  return <section className="stack tight" aria-label="Preset combat preview">
    <h4>Combat preview</h4>
    {'error' in preview ? <p className="attention">Combat preview unavailable: {preview.error}</p> : <>
      <p className="muted">Hypothetical values for this draft with your current skills and owned assets. Application eligibility is listed separately.</p>
      {preview.buds.length > 0 && <ol className="clean-list stack tight">{preview.buds.map((bud, index) => <li className="surface stack tight" key={bud.id} aria-label={`Preview frontline ${index + 1}`}>
        <div><strong>Frontline {index + 1} · {bud.name}</strong><small> · {bud.id} · {bud.affinity}</small></div>
        <dl className="stat-line">
          <div><dt>Battle Attack</dt><dd>{bud.battleAttack}</dd></div>
          <div><dt>Battle Health</dt><dd>{bud.battleHealth}</dd></div>
          <div><dt>Command Attack bonus</dt><dd>+{bud.battleAttack - bud.attack}</dd></div>
        </dl>
        <small>Species technique: {bud.ability} · Learned technique: {bud.technique ?? 'None'}</small>
        <small>Signature: {bud.signature ? ABILITIES[bud.signature].name : 'None'}</small>
      </li>)}</ol>}
      <section className="surface stack tight" aria-label="Preview Tender">
        <strong>Tender · {preview.buds.length ? 'Reserve' : 'Solo'}</strong>
        <dl className="stat-line">
          <div><dt>Base Attack</dt><dd>{preview.tender.attack}</dd></div>
          <div><dt>Base Health</dt><dd>{preview.tender.health}</dd></div>
          <div><dt>Battle Attack</dt><dd>{preview.tender.battleAttack}</dd></div>
          <div><dt>Battle Health</dt><dd>{preview.tender.battleHealth}</dd></div>
        </dl>
        <small>Primary discipline: {preview.tender.discipline} · Resonance support: {preview.tender.support ? 'Yes' : 'No'}</small>
        <small>Weapon technique: {preview.tender.technique ?? 'None'} · Armor effect: {preview.tender.effect ?? 'None'}</small>
      </section>
      <small className="muted">Battle values include reserve Tender rounding and Command bonuses, before triggered effects. Buds enter in the order shown, then the Tender. These values do not predict victory; future skill or Bud progress may change them.</small>
    </>}
  </section>
}
