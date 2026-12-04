import { SPECIES } from '../data/index.ts'
import { battleRoster, buildFormation, getLoadout } from '../game/battle.ts'
import { RULES_VERSION } from '../game/limits.ts'
import { authorPresetReason } from '../game/presets.ts'
import type { BattleUnit, CombatSkill, FormationPreset, PlayerView, Technique } from '../game/types.ts'

export interface PresetCombatPreview {
  buds: (BattleUnit & { battleAttack: number; battleHealth: number })[]
  tender: {
    attack: number
    health: number
    battleAttack: number
    battleHealth: number
    discipline: CombatSkill
    support: boolean
    technique?: Technique
    effect?: Technique
  }
}

/** Inspect this exact draft with current owned assets and skills, without applying or simulating it. */
export function presetCombatPreview(state: PlayerView, preset: FormationPreset): PresetCombatPreview | { error: string } {
  // A name is required to save, but editing it does not invalidate an otherwise inspectable team.
  const problem = authorPresetReason(state, { ...preset, name: 'Combat preview' })
  if (problem) return { error: problem }
  for (const id of preset.budIds) {
    const bud = state.buds.find(entry => entry.id === id)!
    if (!Object.hasOwn(SPECIES, bud.speciesId)) return { error: `The species of Bud ${id} is unavailable. Remove or replace that Bud to preview.` }
  }
  const candidate: PlayerView = {
    ...state,
    formation: [...preset.budIds],
    loadout: {
      ...(preset.weapon !== null && { weapon: preset.weapon }),
      ...(preset.armor !== null && { armor: preset.armor }),
    },
  }
  const formation = buildFormation(candidate)
  const roster = battleRoster(formation, 'preview', RULES_VERSION)
  const tender = roster[roster.length - 1]
  const { discipline, support } = getLoadout(candidate)
  return {
    buds: formation.buds.map((bud, index) => ({ ...bud, battleAttack: roster[index].attack, battleHealth: roster[index].health })),
    tender: {
      attack: formation.commander.attack, health: formation.commander.health,
      battleAttack: tender.attack, battleHealth: tender.health,
      discipline, support, technique: formation.commander.technique, effect: formation.commander.ability,
    },
  }
}
