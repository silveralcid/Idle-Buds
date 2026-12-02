import { NODES, PRODUCTION_SKILLS, RECIPES, SPECIES } from '../data/catalog.ts'
import { activityAssigned, breedingPreview, ENHANCED_PARENT_IV_WEIGHT, isBudCommitted, IV_KEYS, MAX_IV, PARENT_IV_WEIGHT, PARENT_TRAIT_WEIGHT } from './breeding.ts'
import { activityDuration } from './activities.ts'
import { budCombatStats } from './battle.ts'
import { unmet, workRequirements } from './requirements.ts'
import type { ActivityOrder, Affinity, Bud, ProductionSkill, PlayerView, Sex, Technique, Trait, AbilityId } from './types.ts'

export type BudStatus = 'formation' | 'working' | 'breeding' | 'protected' | 'free'
export type RosterStatus = 'all' | 'available' | 'working' | 'formation' | 'breeding' | 'protected'

/** Presentation-only filters; protection is independent of work, formation and breeding commitments. */
export function filterOwnedBuds(state: PlayerView, filters: { affinity?: Affinity | ''; aptitude?: ProductionSkill | ''; status?: RosterStatus }): Bud[] {
  return state.buds.filter((bud) => {
    const species = SPECIES[bud.speciesId]
    if (filters.affinity && species.affinity !== filters.affinity) return false
    if (filters.aptitude && !species.aptitudes.includes(filters.aptitude)) return false
    switch (filters.status) {
      case 'available': return !isBudCommitted(state, bud.id)
      case 'working': return activityAssigned(state.activities[bud.id])
      case 'formation': return state.formation.includes(bud.id)
      case 'breeding': return state.breeding?.primaryId === bud.id || state.breeding?.secondaryId === bud.id
      case 'protected': return bud.protected
      default: return true
    }
  })
}

export interface BudWork {
  aptitude: boolean
  /** Cycle time for the shared order; absent when the Bud lacks the aptitude or no order is open. */
  cycleMs?: number
}

export interface BudComparisonSide {
  bud: Bud
  status: BudStatus
  /** The order a working Bud is assigned to. */
  order?: ActivityOrder
  attack: number
  health: number
  technique: Technique
  /** The Bud's learned technique, if any (separate from its species technique). */
  learned?: Technique
  signature: AbilityId
  sex: Sex
  trait: Trait
  breedingGroup: string
  work: BudWork
}

/** Chances for one inherited value, as fractions of a roll: each parent's share, then a fresh random roll. */
export interface InheritanceOdds {
  key: string
  label: string
  a: number | string
  b: number | string
  parent: number
  enhancedParent: number
  /** Chance of a fresh random roll (IVs 0..MAX_IV, or any trait), at base and tonic-enhanced odds. */
  random: number
  enhancedRandom: number
  /** Highest IV; absent for the trait line. */
  max?: number
}

export interface BudComparison {
  skill: ProductionSkill
  /** The highest-level order of the skill the Tender can start now; null when none is open. */
  order: ActivityOrder | null
  /** First unmet requirement of the easiest order when none is open. */
  workReason: string | null
  a: BudComparisonSide
  b: BudComparisonSide
  pair: { canBreed: boolean; offspringSpeciesId: string | null; reason: string | null }
  inheritance: InheritanceOdds[]
}

function status(state: PlayerView, bud: Bud): { status: BudStatus; order?: ActivityOrder } {
  if (state.formation.includes(bud.id)) return { status: 'formation' }
  const activity = state.activities[bud.id]
  if (activityAssigned(activity)) return { status: 'working', order: activity.order }
  if (state.breeding?.primaryId === bud.id || state.breeding?.secondaryId === bud.id) return { status: 'breeding' }
  return { status: bud.protected ? 'protected' : 'free' }
}

type WorkOrder = Extract<ActivityOrder, { kind: 'gather' | 'craft' }>

function skillOrders(skill: ProductionSkill): (WorkOrder & { level: number })[] {
  return [
    ...Object.entries(NODES).filter(([, node]) => node.skill === skill).map(([nodeId, node]) => ({ kind: 'gather' as const, nodeId, level: node.level })),
    ...Object.entries(RECIPES).filter(([, recipe]) => recipe.skill === skill).map(([recipeId, recipe]) => ({ kind: 'craft' as const, recipeId, level: recipe.level })),
  ]
}

function pickOrder(state: PlayerView, skill: ProductionSkill): { order: WorkOrder | null; reason: string | null } {
  const orders = skillOrders(skill).sort((x, y) => y.level - x.level)
  const open = orders.find((entry) => !unmet(workRequirements(state, entry)))
  if (open) return { order: open.kind === 'gather' ? { kind: 'gather', nodeId: open.nodeId } : { kind: 'craft', recipeId: open.recipeId }, reason: null }
  const easiest = orders.at(-1)
  return { order: null, reason: easiest ? unmet(workRequirements(state, easiest))?.message ?? null : null }
}

/** Default skill: the first production skill both species can work, else Mining. */
export function defaultCompareSkill(a: Bud, b: Bud): ProductionSkill {
  const shared = PRODUCTION_SKILLS.find((skill) => SPECIES[a.speciesId].aptitudes.includes(skill) && SPECIES[b.speciesId].aptitudes.includes(skill))
  return shared ?? 'Mining'
}

/** Read-only side-by-side of two owned Buds. Every number comes from the helper that owns it; hidden egg genetics are never read. */
export function compareBuds(state: PlayerView, aId: string, bId: string, skill?: ProductionSkill): BudComparison | null {
  const budA = state.buds.find((bud) => bud.id === aId)
  const budB = state.buds.find((bud) => bud.id === bId)
  if (!budA || !budB || aId === bId) return null
  const chosen = skill ?? defaultCompareSkill(budA, budB)
  const { order, reason } = pickOrder(state, chosen)
  const side = (bud: Bud): BudComparisonSide => {
    const species = SPECIES[bud.speciesId]
    const stats = budCombatStats(bud)
    const aptitude = species.aptitudes.includes(chosen)
    return {
      bud, ...status(state, bud), attack: stats.attack, health: stats.health, technique: species.ability, learned: bud.technique, signature: species.signature,
      sex: bud.sex, trait: bud.trait, breedingGroup: species.breedingGroup,
      work: { aptitude, cycleMs: aptitude && order ? activityDuration(state, bud.id, order) : undefined },
    }
  }
  const preview = breedingPreview(state, aId, bId)
  const odds = (key: string, label: string, a: number | string, b: number | string, parent: number, enhancedParent: number, max?: number): InheritanceOdds =>
    ({ key, label, a, b, parent, enhancedParent, random: 1 - 2 * parent, enhancedRandom: 1 - 2 * enhancedParent, max })
  return {
    skill: chosen, order, workReason: reason, a: side(budA), b: side(budB),
    pair: { canBreed: preview.speciesId !== null && preview.reason === null, offspringSpeciesId: preview.speciesId, reason: preview.reason },
    inheritance: [
      ...IV_KEYS.map((iv) => odds(iv, `${iv[0].toUpperCase()}${iv.slice(1)} IV`, budA.ivs[iv], budB.ivs[iv], PARENT_IV_WEIGHT, ENHANCED_PARENT_IV_WEIGHT, MAX_IV)),
      odds('trait', 'Trait', budA.trait, budB.trait, PARENT_TRAIT_WEIGHT, PARENT_TRAIT_WEIGHT),
    ],
  }
}
