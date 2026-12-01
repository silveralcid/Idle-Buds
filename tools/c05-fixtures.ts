import assert from 'node:assert/strict'
import { COMBAT_SKILLS, GEAR_DEFINITIONS, PRODUCTION_SKILLS, RECIPES, UPGRADES, ZONES } from '../src/data/catalog.ts'
import { addBud } from '../src/game/breeding.ts'
import { applyCommand, budCombatStats, buildFormation } from '../src/game/index.ts'
import { levelForXp } from '../src/game/progression.ts'
import { xpForLevel } from '../src/game/xp-curve.ts'
import type { BattleTeam, Bud, GameState, Gear, ZoneId } from '../src/game/types.ts'
import { budMinutes, gearMinutes, medianBonus } from './acquisition-cost.ts'
import { progressedFixture } from './fixtures.ts'

// Budget-matched combat style fixtures (docs/evidence/tests/gear-balance-c05-2026-12-01.md).
export const TIERS = {
  T1: { zoneId: 'earth', zones: ['earth'], combat: 10, crafting: 10, bud: 10, discoveries: [] },
  T2: { zoneId: 'glassreach', zones: ['earth', 'glassreach'], combat: 22, crafting: 22, bud: 20, discoveries: [] },
  T3: { zoneId: 'hollowtide', zones: ['earth', 'glassreach', 'hollowtide'], combat: 35, crafting: 30, bud: 30, discoveries: ['tide-resonator'] },
} as const satisfies Record<string, { zoneId: ZoneId; zones: readonly ZoneId[]; combat: number; crafting: number; bud: number; discoveries: readonly string[] }>
export type TierId = keyof typeof TIERS

/** One neutral genetics for every Bud: all IVs 5, trait Diligent (no stat effect), Female. */
export const NEUTRAL_GENETICS = { sex: 'Female', trait: 'Diligent', ivs: { attack: 5, health: 5, gather: 5, craft: 5 } } as const
/** Harness-only candidates (C05): g1 counts each commander gear bonus twice, g2 counts it 1.5 times rounded down. c0 is the current rules. */
export type Candidate = 'c0' | 'g1' | 'g2'
let candidate: Candidate = 'c0'
export const setCandidate = (next: Candidate) => { candidate = next }
const extraBonus = (bonus: number) => candidate === 'g1' ? bonus : candidate === 'g2' ? Math.floor(1.5 * bonus) - bonus : 0
export const BUD_MAX = { 'Bud-led': 5, Hybrid: 3, 'Tender-led': 1 } as const

/** The tier's Tender: every production skill at the Crafting level, every combat skill at the combat level, no Buds or gear. */
export function tierState(tier: TierId): GameState {
  const spec = TIERS[tier]
  const state = progressedFixture(`c05-${tier}`, 0)
  for (const skill of PRODUCTION_SKILLS) state.xp[skill] = xpForLevel(spec.crafting, 'tender')
  for (const skill of COMBAT_SKILLS) state.xp[skill] = xpForLevel(spec.combat, 'tender')
  state.unlockedZones = [...spec.zones]
  state.discoveries = [...spec.discoveries]
  state.upgrades = { ...state.upgrades, tool: UPGRADES.tool.levels.filter((level) => level <= spec.crafting).length }
  state.buds = []
  state.formation = []
  state.equipment = []
  state.loadout = {}
  state.activities = {}
  return state
}

export interface GearAsset { definitionId: string; slot: 'weapon' | 'armor'; bonus: number; technique: string; minutes: number; recipeLevel: number }
export interface BudAsset { speciesId: string; minutes: number; attack: number; health: number; value: number; patrolMinutes: number; itemMinutes: number }

const neutralBud = (speciesId: string, tier: TierId): Bud => ({ id: 'probe', speciesId, ...NEUTRAL_GENETICS, ivs: { ...NEUTRAL_GENETICS.ivs }, xp: xpForLevel(TIERS[tier].bud, 'bud'), protected: false, bond: 0 })

/** The best craftable gear of a slot: highest median bonus, then lowest cost. Needs recipe, discovery, inputs and equip level. */
export function bestGear(tier: TierId, slot: 'weapon' | 'armor', state = tierState(tier)): GearAsset {
  const { crafting } = TIERS[tier]
  const options = Object.entries(GEAR_DEFINITIONS).filter(([id, definition]) => definition.slot === slot && id in RECIPES
    && levelForXp(state.xp[definition.skill ?? 'Vitality']) >= definition.level).map(([id, definition]) => {
    const bonus = medianBonus(id, crafting)
    const preferred = slot === 'weapon' ? 'Strike' : 'Guard'
    const technique = definition.techniques.includes(preferred) ? preferred : definition.techniques[0]
    return { definitionId: id, slot, bonus, technique, minutes: gearMinutes(id, bonus, crafting, state), recipeLevel: RECIPES[id].level }
  }).filter((option) => Number.isFinite(option.minutes))
  options.sort((a, b) => b.bonus - a.bonus || a.minutes - b.minutes)
  assert.ok(options.length, `No craftable ${slot} at ${tier}`)
  return options[0]
}

/** Every catchable species of the tier's zone, valued by (2 * attack + health) per acquisition minute. */
export function budOptions(tier: TierId, state = tierState(tier)): BudAsset[] {
  const zoneId = TIERS[tier].zoneId
  return Object.keys(ZONES[zoneId].encounters).map((speciesId) => {
    const cost = budMinutes(speciesId, zoneId, state)
    const unit = budCombatStats(neutralBud(speciesId, tier))
    return { speciesId, minutes: cost.minutes, attack: unit.attack, health: unit.health, value: 2 * unit.attack + unit.health, patrolMinutes: cost.patrolMinutes, itemMinutes: cost.itemMinutes }
  }).filter((option) => Number.isFinite(option.minutes)).sort((a, b) => b.value / b.minutes - a.value / a.minutes || a.speciesId.localeCompare(b.speciesId))
}

/** Greedy: repeatedly the best value-per-minute species that still fits; duplicates allowed; up to `max` Buds. */
export function buyBuds(options: BudAsset[], budget: number, max: number): BudAsset[] {
  const bought: BudAsset[] = []
  let remaining = budget + 1e-9
  while (bought.length < max) {
    const next = options.find((option) => option.minutes <= remaining)
    if (!next) break
    bought.push(next)
    remaining -= next.minutes
  }
  return bought
}

export interface StyleFixture {
  style: string; gear: GearAsset[]; buds: BudAsset[]; spentMinutes: number; budgetMinutes: number
  tender: { attack: number; health: number }; formation: { speciesId: string; attack: number; health: number }[]; team: BattleTeam
}

function realize(tier: TierId, style: string, gear: GearAsset[], buds: BudAsset[], budgetMinutes: number): StyleFixture {
  let state = tierState(tier)
  const equipment: Gear[] = gear.map((asset, index) => ({ id: `gear-c05-${index}`, definitionId: asset.definitionId, slot: asset.slot, bonus: asset.bonus, technique: asset.technique as Gear['technique'] }))
  state.equipment = equipment
  for (const piece of equipment) state = applyCommand(state, { type: 'equip', slot: piece.slot, gearId: piece.id }, 0).state
  const ordered = [...buds].sort((a, b) => b.health - a.health)
  for (const asset of ordered) {
    addBud(state, asset.speciesId, { ...NEUTRAL_GENETICS, ivs: { ...NEUTRAL_GENETICS.ivs } })
    state.buds[state.buds.length - 1].xp = xpForLevel(TIERS[tier].bud, 'bud')
  }
  state = applyCommand(state, { type: 'setFormation', budIds: state.buds.map(({ id }) => id) }, 0).state
  const team = buildFormation(state)
  // Candidate scaling, applied to the raw commander before battleRoster halves a reserve Tender; bonuses come from the equipped gear.
  const equipped = (slot: 'weapon' | 'armor') => state.equipment.find((entry) => entry.id === state.loadout[slot])?.bonus ?? 0
  team.commander.attack += extraBonus(equipped('weapon'))
  team.commander.health += extraBonus(equipped('armor'))
  const spentMinutes = gear.reduce((sum, asset) => sum + asset.minutes, 0) + buds.reduce((sum, asset) => sum + asset.minutes, 0)
  assert.ok(spentMinutes <= budgetMinutes + 1e-9, `${style} exceeds its budget`)
  return {
    style, gear, buds: ordered, spentMinutes, budgetMinutes, tender: { attack: team.commander.attack, health: team.commander.health },
    formation: team.buds.map((unit) => ({ speciesId: unit.speciesId!, attack: unit.attack, health: unit.health })), team,
  }
}

/** All styles of a tier. Tender-led has two variants: solo, and with one Bud if the remainder buys any. */
export function tierFixtures(tier: TierId) {
  const state = tierState(tier)
  const weapon = bestGear(tier, 'weapon', state)
  const armor = bestGear(tier, 'armor', state)
  const budget = weapon.minutes + armor.minutes
  const options = budOptions(tier, state)
  const tenderRemainder = budget - weapon.minutes - armor.minutes
  const extra = buyBuds(options, tenderRemainder, BUD_MAX['Tender-led'])
  return {
    tier, spec: TIERS[tier], budgetMinutes: budget, weapon, armor, budOptions: options, tenderRemainder,
    styles: {
      'Tender-led': realize(tier, 'Tender-led', [weapon, armor], [], budget),
      'Tender-led+Bud': extra.length ? realize(tier, 'Tender-led+Bud', [weapon, armor], extra, budget) : null,
      'Bud-led': realize(tier, 'Bud-led', [], buyBuds(options, budget, BUD_MAX['Bud-led']), budget),
      Hybrid: realize(tier, 'Hybrid', [weapon], buyBuds(options, budget - weapon.minutes, BUD_MAX.Hybrid), budget),
    },
  }
}

/** One bonus step up for a piece if the total stays within `limit`; otherwise unchanged. */
function raiseOne(piece: GearAsset, limit: number, spent: number, state: GameState, crafting: number) {
  if (piece.bonus >= GEAR_DEFINITIONS[piece.definitionId].maxBonus) return { piece, spent }
  const minutes = gearMinutes(piece.definitionId, piece.bonus + 1, crafting, state)
  if (spent - piece.minutes + minutes > limit + 1e-9) return { piece, spent }
  return { piece: { ...piece, bonus: piece.bonus + 1, minutes }, spent: spent - piece.minutes + minutes }
}

/**
 * Method M2. B_T = median-bonus weapon and armor plus the greedy five-Bud team. Every Tender wears the median set.
 * Bud-led: five Buds. Hybrid (2 or 3 Buds) raises its weapon to the limit, then its armor. Tender-led (0 or 1 Bud)
 * alternates one step on weapon then armor. The caller picks the Hybrid and Tender-led counts on baseline seeds.
 */
export function tierFixturesM2(tier: TierId) {
  const state = tierState(tier)
  const { crafting } = TIERS[tier]
  const weapon = bestGear(tier, 'weapon', state)
  const armor = bestGear(tier, 'armor', state)
  const options = budOptions(tier, state)
  const team = buyBuds(options, Infinity, 5)
  const budget = weapon.minutes + armor.minutes + team.reduce((sum, bud) => sum + bud.minutes, 0)
  const build = (name: string, count: number, order: 'weaponFirst' | 'alternate') => {
    const buds = buyBuds(options, Infinity, count)
    let spent = weapon.minutes + armor.minutes + buds.reduce((sum, bud) => sum + bud.minutes, 0)
    const pieces = [weapon, armor]
    const step = (index: number) => {
      const next = raiseOne(pieces[index], budget, spent, state, crafting)
      const changed = next.piece !== pieces[index]
      pieces[index] = next.piece
      spent = next.spent
      return changed
    }
    if (order === 'weaponFirst') for (const index of [0, 1]) while (step(index));
    else for (let progressed = true; progressed;) progressed = [0, 1].map(step).some(Boolean)
    return { count, unspendableMinutes: budget - spent, fixture: realize(tier, name, pieces, buds, budget) }
  }
  return {
    tier, spec: TIERS[tier], budgetMinutes: budget, weapon, armor, budOptions: options,
    budLed: realize(tier, 'Bud-led', [weapon, armor], team, budget),
    hybrid: [2, 3].map((count) => build(`Hybrid+${count}`, count, 'weaponFirst')),
    tenderLed: [0, 1].map((count) => build(`Tender-led+${count}`, count, 'alternate')),
  }
}
