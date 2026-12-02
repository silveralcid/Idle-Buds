import { GEAR_DEFINITIONS } from '../data/index.ts'
import { battleRoster, buildFormation, getLoadout } from '../game/battle.ts'
import { activityAssigned } from '../game/breeding.ts'
import { RULES_VERSION, TENDER_ID } from '../game/limits.ts'
import { canReceiveGear } from '../game/progression.ts'
import { BATTLE_IDLE_MESSAGE, equipRequirements, UNEQUIP_STORAGE_MESSAGE } from '../game/requirements.ts'
import type { CombatSkill, Gear, GearSlot, PlayerView, Technique } from '../game/types.ts'

interface LoadoutNumbers {
  attack: number
  health: number
  battleAttack: number
  battleHealth: number
  discipline: CombatSkill
  support: boolean
  technique?: Technique
  effect?: Technique
  buds: { id: string; name: string; attack: number }[]
}

export interface EquipmentComparison {
  current: Gear | null
  candidate: Gear | null
  before: LoadoutNumbers
  after: LoadoutNumbers
  requirements: ReturnType<typeof equipRequirements>
  blockers: string[]
  eligible: boolean
}

function loadoutNumbers(state: PlayerView): LoadoutNumbers {
  const formation = buildFormation(state)
  const roster = battleRoster(formation, 'preview', RULES_VERSION)
  const commander = roster[roster.length - 1]
  const { discipline, support } = getLoadout(state)
  return {
    attack: formation.commander.attack, health: formation.commander.health,
    battleAttack: commander.attack, battleHealth: commander.health,
    discipline, support, technique: formation.commander.technique, effect: formation.commander.ability,
    buds: formation.buds.map((bud, index) => ({ id: bud.id, name: bud.name, attack: roster[index].attack })),
  }
}

/** Compare an owned instance in one slot, keeping all other equipment and the formation fixed. */
export function compareEquipment(state: PlayerView, slot: GearSlot, candidateId: string | null): EquipmentComparison | { error: string } {
  const owned = (id: string, expectedSlot: GearSlot) => state.equipment.find(gear => gear.id === id && gear.slot === expectedSlot
    && Object.hasOwn(GEAR_DEFINITIONS, gear.definitionId) && GEAR_DEFINITIONS[gear.definitionId].slot === expectedSlot)
  const candidate = candidateId === null ? null : owned(candidateId, slot)
  if (candidate === undefined) return { error: 'That equipment is no longer owned or does not fit this slot. Choose another item.' }
  // A stale equipped reference is not an unequipped baseline. Do not invent stats for it.
  for (const equippedSlot of ['weapon', 'armor'] as const) {
    const id = state.loadout[equippedSlot]
    if (id && !owned(id, equippedSlot)) return { error: 'Equipped gear is unavailable. Refresh your equipment before comparing.' }
  }
  const currentId = state.loadout[slot]
  const current = currentId ? owned(currentId, slot)! : null
  const loadout = { ...state.loadout }
  if (candidate === null) delete loadout[slot]
  else loadout[slot] = candidate.id
  const requirements = candidate ? equipRequirements(state, candidate) : []
  const blockers = requirements.filter(requirement => !requirement.met).map(requirement => requirement.message)
  const patrol = state.activities[TENDER_ID]
  if (patrol?.order.kind === 'battle' && activityAssigned(patrol)) blockers.unshift(BATTLE_IDLE_MESSAGE)
  if (candidate === null && current && !canReceiveGear(state)) blockers.push(UNEQUIP_STORAGE_MESSAGE)
  return {
    current, candidate, before: loadoutNumbers(state), after: loadoutNumbers({ ...state, loadout }),
    requirements, blockers, eligible: blockers.length === 0,
  }
}
