import { UPGRADES } from '../data/catalog.ts'
import { orderSkill } from './activities.ts'
import { seedSpeciesLog } from './collection.ts'
import { MAX_COINS, SAVE_VERSION, TENDER_ID, requireRule } from './limits.ts'
import { convertXp, levelOnCurve, TRACK_FACTOR, XP_CURVE_V1, XP_CURVE_V2 } from './xp-curve.ts'
import type { Activity, GameState, ProductionSkill, Skill, Upgrade, ZoneId } from './types.ts'

/**
 * Save v2 -> v3 content requirements, frozen as literals so later catalog tuning cannot change this
 * step. Each pair is [requirement in v2, requirement in v3]. A later retune needs a new migration step.
 */
export const V3_NODE_AND_RECIPE_ACCESS: Readonly<Record<ProductionSkill, Readonly<Record<string, readonly [number, number]>>>> = Object.freeze({
  Mining: { 'glass-quartz': [3, 10], 'tide-basalt': [5, 22] },
  Woodcutting: { 'glass-resin': [3, 10], 'tide-wood': [5, 22] },
  Fishing: { 'glass-skater': [3, 10], 'tide-eel': [5, 22] },
  Farming: { 'glass-bloom': [3, 10], 'tide-kelp': [5, 22] },
  Cooking: { 'mirror-stew': [3, 10], 'tide-stew': [5, 22] },
  Crafting: {
    'prism-kit': [3, 10], 'tide-kit': [5, 22], 'fiber-vest': [1, 2], 'bolt-slinger': [1, 3],
    'portal-tuner': [2, 8], 'prism-vest': [3, 12], 'tide-resonator': [5, 25],
  },
  Synthesis: { 'prism-compound': [3, 10], 'tide-compound': [5, 22], 'brood-tonic': [2, 6] },
})

/** v2 recipes that also needed a discovery: their access is preserved only if it was found. */
const V3_DISCOVERY_GATED: Readonly<Record<string, string>> = Object.freeze({ 'tide-resonator': 'tide-resonator' })

/** Per-rank skill levels as [v2, v3]. Only the next purchasable rank needs its access preserved. */
export const V3_UPGRADE_ACCESS: Readonly<Record<Exclude<Upgrade, 'remote'>, { skill: ProductionSkill; ranks: readonly (readonly [number, number])[] }>> = Object.freeze({
  tool: { skill: 'Mining', ranks: [[2, 2], [3, 12]] },
  worker: { skill: 'Crafting', ranks: [[2, 3], [3, 14]] },
  storage: { skill: 'Woodcutting', ranks: [[2, 2], [3, 8], [4, 16]] },
})

/** v2 zone access [zone, previous, wins, productionLevel], applied once so zones earned under v2 stay unlocked. */
const V2_ZONE_ACCESS: readonly (readonly [ZoneId, ZoneId, number, number])[] = [
  ['glassreach', 'earth', 5, 3], ['hollowtide', 'glassreach', 10, 5],
]
const PRODUCTION = Object.keys(V3_NODE_AND_RECIPE_ACCESS) as ProductionSkill[]

/** Lowest v3 level that keeps everything the v2 level (and the next upgrade rank) granted. */
function accessMinimum(state: GameState, skill: ProductionSkill, oldLevel: number): number {
  let minimum = 1
  for (const [id, [before, after]] of Object.entries(V3_NODE_AND_RECIPE_ACCESS[skill])) {
    const discovery = V3_DISCOVERY_GATED[id]
    // Level-1 content needed no progress, so it is not earned access worth raising a skill for.
    if (before > 1 && oldLevel >= before && (!discovery || state.discoveries.includes(discovery))) minimum = Math.max(minimum, after)
  }
  for (const [id, access] of Object.entries(V3_UPGRADE_ACCESS) as [keyof typeof V3_UPGRADE_ACCESS, typeof V3_UPGRADE_ACCESS[keyof typeof V3_UPGRADE_ACCESS]][]) {
    const rank = access.ranks[state.upgrades[id]]
    if (access.skill === skill && rank && oldLevel >= rank[0]) minimum = Math.max(minimum, rank[1])
  }
  return minimum
}

function migrateV2ToV3(state: GameState): void {
  const oldLevel = (skill: Skill) => levelOnCurve(state.xp[skill], TRACK_FACTOR.tender, XP_CURVE_V1)
  for (const [zone, previous, wins, productionLevel] of V2_ZONE_ACCESS) {
    if (!state.unlockedZones.includes(zone) && state.unlockedZones.includes(previous)
      && (state.stats.zoneWins[previous] >= wins || PRODUCTION.some((skill) => oldLevel(skill) >= productionLevel))) {
      state.unlockedZones.push(zone)
    }
  }
  const production = new Set<Skill>(PRODUCTION)
  for (const skill of Object.keys(state.xp) as Skill[]) {
    const minimum = production.has(skill) ? accessMinimum(state, skill as ProductionSkill, oldLevel(skill)) : 1
    state.xp[skill] = convertXp(state.xp[skill], TRACK_FACTOR.tender, XP_CURVE_V1, XP_CURVE_V2, minimum)
  }
  for (const bud of state.buds) bud.xp = convertXp(bud.xp, TRACK_FACTOR.bud, XP_CURVE_V1, XP_CURVE_V2)
  state.version = 3
}

function migrateV3ToV4(state: GameState): void {
  seedSpeciesLog(state)
  state.version = 4
}

/** Versions 1 and 2 remain recoverable in PostgreSQL until the transaction commits this copy. */
export function migrateState(previous: GameState): GameState {
  requireRule(previous.version === 1 || previous.version === 2 || previous.version === 3 || previous.version === SAVE_VERSION, 'Unsupported game state version.')
  const state = structuredClone(previous)
  if (state.version === 1) migrateV1ToV2(state)
  if (state.version === 2) migrateV2ToV3(state)
  if (state.version === 3) migrateV3ToV4(state)
  return state
}

function migrateV1ToV2(state: GameState): void {
  state.pendingRewards = {}
  state.storageReservations ??= {}
  const usedSkills = new Set<string>()
  for (const workerId of Object.keys(state.activities).sort()) {
    const activity = state.activities[workerId]
    const skill = orderSkill(activity.order)
    if (workerId !== TENDER_ID && skill && activity.remainingCount !== 0) {
      if (usedSkills.has(skill)) {
        // Previously several nodes in one skill could each have a Bud. Keep one assignment.
        delete state.activities[workerId]
        continue
      }
      usedSkills.add(skill)
    }
    if (workerId !== TENDER_ID) {
      // V1 queued Bud work could change skills. Keep its current skill reservation
      // for the whole queue so a later order cannot add a second Bud to another skill.
      activity.queue = activity.queue.filter((order) => orderSkill(order) === skill)
    }
    activity.status = legacyStatus(activity)
  }
  for (const [id, count] of Object.entries(state.inventory)) {
    requireRule(Number.isSafeInteger(count) && count >= 0, 'Invalid saved item quantity.')
    if (count === 0) delete state.inventory[id]
  }
  // The removed relay no longer provides a benefit. Refund its exact paid costs once.
  for (let rank = 1; rank <= state.upgrades.remote; rank += 1) {
    const cost = UPGRADES.remote.coins * rank
    const refund = Math.min(cost, Math.max(0, MAX_COINS - state.coins))
    state.coins += refund
    if (refund < cost) state.pendingRefundCoins = (state.pendingRefundCoins ?? 0) + cost - refund
    for (const [item, amount] of Object.entries(UPGRADES.remote.items)) {
      state.inventory[item] = (state.inventory[item] ?? 0) + amount * rank
    }
  }
  state.upgrades.remote = 0
  state.version = 2
}

function legacyStatus(activity: Activity): Activity['status'] {
  if (activity.nextAt !== null) return 'running'
  if (activity.remainingCount === 0 && activity.queue.length === 0) return 'complete'
  return activity.stopReason === 'Paused.' ? 'paused' : 'blocked'
}
