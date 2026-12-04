import { FOOD_DURATION, GATHER_BONUS_DROP, GEAR_DEFINITIONS, NODES, RECIPES, SPECIES, ZONES } from '../data/catalog.ts'
import { activityAssigned } from './breeding.ts'
import { completeEncounter } from './encounters.ts'
import { requireRule, RuleError, TENDER_ID } from './limits.ts'
import {
  awardGear, awardItems, budLevelForXp, canReceiveGear, canReceiveItems, claimPendingRewards, earnBudXp, earnCoins, earnXp,
  hasItems, levelForXp, takeItems, workerCapacity,
} from './progression.ts'
import { note } from './journal.ts'
import { masteryShift } from './mastery.ts'
import { mealRenewal } from './meals.ts'
import { productionReserveReason } from './production-reserves.ts'
import { queueRequirements, requireMet, unlockEligibleZones, workRequirements } from './requirements.ts'
import { eventRandom, instanceId, pick } from './random.ts'
import type { Activity, ActivityOrder, Bud, GameState, PlayerView, ProductionSkill, ZoneId } from './types.ts'

export function getBud(state: PlayerView, workerId: string): Bud {
  const bud = state.buds.find((entry) => entry.id === workerId)
  requireRule(bud, 'This Bud is unavailable.')
  return bud
}

function workerBud(state: PlayerView, workerId: string): Bud | undefined {
  return workerId === TENDER_ID ? undefined : getBud(state, workerId)
}

export function orderSkill(order: ActivityOrder): ProductionSkill | null {
  if (order.kind === 'battle') return null
  return order.kind === 'gather' ? NODES[order.nodeId].skill : RECIPES[order.recipeId].skill
}

export function activityLane(workerId: string, order: ActivityOrder): string {
  return workerId === TENDER_ID ? TENDER_ID : orderSkill(order)!
}

export function ensureEligible(state: PlayerView, workerId: string, order: ActivityOrder): void {
  const bud = workerBud(state, workerId)
  if (bud) {
    requireRule(!state.formation.includes(bud.id), 'Remove this Bud from the battle formation first.')
    requireRule(state.breeding?.primaryId !== bud.id && state.breeding?.secondaryId !== bud.id, 'This Bud is breeding.')
  }
  if (order.kind === 'battle') {
    requireRule(!bud, 'The Tender must lead a battle.')
    requireRule(state.unlockedZones.includes(order.zoneId), 'Meet this area’s combat or production requirement first.')
    return
  }
  const work = order.kind === 'gather' ? NODES[order.nodeId] : RECIPES[order.recipeId]
  const [level, ...rest] = workRequirements(state, order)
  requireMet([level])
  if (bud) requireRule(SPECIES[bud.speciesId].aptitudes.includes(work.skill), 'This Bud lacks the required work aptitude.')
  requireMet(rest)
}

function replacingWorkers(state: PlayerView, workerId: string, order: ActivityOrder): string[] {
  if (workerId === TENDER_ID) return []
  const skill = orderSkill(order)
  return Object.values(state.activities).filter((activity) => activity.workerId !== TENDER_ID
    && activity.workerId !== workerId && activityAssigned(activity) && orderSkill(activity.order) === skill)
    .map((activity) => activity.workerId)
}

function ensureWorkerSlot(state: PlayerView, workerId: string, replacing: string[]): void {
  if (workerId === TENDER_ID) return
  const otherWorkers = Object.values(state.activities).filter((activity) => activity.workerId !== TENDER_ID
    && activity.workerId !== workerId && !replacing.includes(activity.workerId) && activityAssigned(activity)).length
  requireRule(otherWorkers < workerCapacity(state), 'All Bud work slots are assigned.')
}

function efficiency(bud: Bud, kind: 'gather' | 'craft'): number {
  const trait = kind === 'gather' ? 'Diligent' : 'Precise'
  return bud.ivs[kind] * 20 + Math.min(180, budLevelForXp(bud.xp) * 9) + Number(bud.trait === trait) * 100 + bud.bond * 40
}

export function activityDuration(state: PlayerView, workerId: string, order: ActivityOrder): number {
  if (order.kind === 'battle') return ZONES[order.zoneId].durationMs
  const work = order.kind === 'gather' ? NODES[order.nodeId] : RECIPES[order.recipeId]
  const bud = workerBud(state, workerId)
  if (!bud) return work.durationMs
  return Math.ceil(work.durationMs * (1_000 - efficiency(bud, order.kind)) / 1_000)
}

function blockedReason(state: PlayerView, workerId: string, order: ActivityOrder, earnedCycle = false, partialCycle = false): string | undefined {
  if (state.pendingRewards[activityLane(workerId, order)]) return 'Inventory full. Completed output is waiting.'
  if (order.kind === 'gather') {
    if (!canReceiveItems(state, { [NODES[order.nodeId].itemId]: 1 })) return 'Inventory full. Free a slot to continue.'
  }
  if (order.kind === 'craft') {
    const recipe = RECIPES[order.recipeId]
    const reserve = partialCycle ? undefined : productionReserveReason(state, recipe.inputs)
    if (reserve) return reserve
    if (!hasItems(state, recipe.inputs)) return 'Missing required inputs.'
    // An earned cycle may deliver pending output just like any other cycle already underway.
    if (earnedCycle) return
    // Inputs spent at completion may release the slot used by its output.
    const afterInputs = { ...state, inventory: { ...state.inventory } }
    takeItems(afterInputs, recipe.inputs)
    const room = 'gearId' in recipe.output ? canReceiveGear(afterInputs)
      : canReceiveItems(afterInputs, { [recipe.output.itemId]: recipe.output.quantity })
    if (!room) return 'Inventory full. Free a slot to continue.'
  }
}

function createActivity(state: PlayerView, workerId: string, order: ActivityOrder, at: number, queue: ActivityOrder[] = []): Activity {
  const durationMs = activityDuration(state, workerId, order)
  return {
    workerId, status: 'running', order, durationMs, nextAt: at + durationMs, remainingMs: durationMs,
    remainingCount: order.count === null ? null : order.count ?? (order.kind === 'craft' ? 1 : null), queue,
  }
}

export function startActivity(state: PlayerView, workerId: string, order: ActivityOrder, at: number): string {
  ensureEligible(state, workerId, order)
  const replacing = replacingWorkers(state, workerId, order)
  ensureWorkerSlot(state, workerId, replacing)
  // Validate before discarding any incomplete cycle or replacing a skill helper.
  const next = createActivity(state, workerId, order, at)
  for (const previous of replacing) delete state.activities[previous]
  state.activities[workerId] = next
  if (workerId === TENDER_ID && order.kind !== 'craft') {
    state.zoneId = order.kind === 'battle' ? order.zoneId : NODES[order.nodeId].zoneId
  }
  scheduleNext(state, next, at)
  return next.status === 'blocked' ? 'Activity assigned and waiting.' : 'Activity started.'
}

export function queueActivity(state: PlayerView, workerId: string, order: ActivityOrder): string {
  ensureEligible(state, workerId, order)
  requireMet(queueRequirements(state, workerId, order))
  state.activities[workerId].queue.push(order)
  return 'Activity queued.'
}

/** Reorders or drops waiting orders only; the current order, its progress and rewards are untouched. */
export function removeQueued(state: GameState, workerId: string, index: number): string {
  workerBud(state, workerId)
  const active = state.activities[workerId]
  requireRule(active && index < active.queue.length, 'That queued order is no longer waiting.')
  active.queue.splice(index, 1)
  return 'Queued order removed.'
}

export function moveQueued(state: GameState, workerId: string, index: number, to: number): string {
  workerBud(state, workerId)
  const active = state.activities[workerId]
  requireRule(active && index !== to && index < active.queue.length && to < active.queue.length, 'Choose another position in this queue.')
  active.queue.splice(to, 0, ...active.queue.splice(index, 1))
  return 'Queue reordered.'
}

export function pauseActivity(state: GameState, workerId: string, at: number): string {
  workerBud(state, workerId)
  const active = state.activities[workerId]
  requireRule(active && activityAssigned(active) && active.status !== 'paused', 'No active assignment to pause.')
  if (active.nextAt !== null) active.remainingMs = active.nextAt - at
  active.nextAt = null
  active.status = 'paused'
  active.stopReason = 'Paused.'
  return 'Activity paused.'
}

export function resumeActivity(state: GameState, workerId: string, at: number): string {
  workerBud(state, workerId)
  const active = state.activities[workerId]
  requireRule(active && active.nextAt === null && activityAssigned(active), 'No paused activity to resume.')
  // A paused final cycle may already have earned its output while its queue waits for storage.
  // Resume the ordinary completion transition; never schedule that completed order again.
  if (active.remainingCount === 0) {
    finishOrContinue(state, active, at)
    return state.activities[workerId].status === 'blocked' ? 'Activity will resume when ready.' : 'Activity resumed.'
  }
  ensureEligible(state, workerId, active.order)
  // A paused partial cycle has already begun; a later floor edit takes effect at its completion.
  const partial = !active.reserveHeld && active.remainingMs < active.durationMs
  const blocked = blockedReason(state, workerId, active.order, active.reserveHeld === true, partial)
  if (blocked) halt(active, blocked)
  else {
    active.nextAt = at + active.remainingMs
    active.status = 'running'
    delete active.stopReason
  }
  return blocked ? 'Activity will resume when ready.' : 'Activity resumed.'
}

export function stopActivity(state: GameState, workerId: string): string {
  workerBud(state, workerId)
  requireRule(state.activities[workerId], 'No activity to stop.')
  delete state.activities[workerId]
  return 'Activity stopped.'
}

/** Legacy command compatibility: geography is descriptive and does not pause work. */
export function travel(state: GameState, zoneId: ZoneId): void {
  requireRule(state.unlockedZones.includes(zoneId), 'Meet this area’s combat or production requirement first.')
  state.zoneId = zoneId
}

function awardWorkXp(state: GameState, workerId: string, skill: ProductionSkill, xp: number, at: number): void {
  const bud = workerBud(state, workerId)
  if (bud) earnBudXp(state, bud, xp, at)
  else earnXp(state, skill, xp, at)
}

function gather(state: GameState, activity: Activity, nodeId: string, at: number): void {
  const node = NODES[nodeId]
  const tender = activity.workerId === TENDER_ID
  const meal = tender ? mealRenewal(state, at) : null
  if (meal) {
    takeItems(state, { [meal]: 1 })
    state.foodUntil = at + FOOD_DURATION[meal]
  }
  const quantity = 1 + (tender ? state.upgrades.tool + Number(state.foodUntil > at) : 0)
  const lane = activityLane(activity.workerId, activity.order)
  awardItems(state, lane, node.itemId, quantity)
  state.stats.gathered += quantity
  awardWorkXp(state, activity.workerId, node.skill, node.xp, at)
  if (tender) earnCoins(state, 1)
  if (eventRandom(state, 'gather')() < GATHER_BONUS_DROP.chance) awardItems(state, lane, GATHER_BONUS_DROP.itemId, GATHER_BONUS_DROP.quantity)
}

function craft(state: GameState, activity: Activity, order: Extract<ActivityOrder, { kind: 'craft' }>, at: number): void {
  const recipe = RECIPES[order.recipeId]
  const lane = activityLane(activity.workerId, order)
  takeItems(state, recipe.inputs)
  if ('itemId' in recipe.output) awardItems(state, lane, recipe.output.itemId, recipe.output.quantity)
  else {
    const definition = GEAR_DEFINITIONS[recipe.output.gearId]
    const random = eventRandom(state, 'gear')
    const range = definition.maxBonus - definition.minBonus + 1
    const masteryRoll = masteryShift(levelForXp(state.xp.Crafting))
    const bonusRoll = Math.min(range - 1, Math.floor((random() + masteryRoll) * range))
    const bonus = definition.minBonus + bonusRoll
    const definitionId = recipe.output.gearId
    const ownsMax = [...state.equipment, ...Object.values(state.pendingRewards).flatMap((pending) => pending.gear)]
      .some((gear) => gear.definitionId === definitionId && gear.bonus === definition.maxBonus)
    awardGear(state, lane, {
      id: instanceId(state, 'gear'), definitionId: recipe.output.gearId, slot: definition.slot,
      bonus, technique: pick(random, definition.techniques),
      ...(order.markMaker ? { maker: state.name } : {}),
    })
    if (range > 1 && bonus === definition.maxBonus && !ownsMax) note(state, { at, kind: 'gear-max', gearId: recipe.output.gearId, bonus })
  }
  state.stats.crafted += 1
  awardWorkXp(state, activity.workerId, recipe.skill, recipe.xp, at)
}

function halt(activity: Activity, reason: string): void {
  activity.nextAt = null
  activity.status = 'blocked'
  activity.stopReason = reason
}

/** Resume only earned reserve-held time, through the existing event loop and worker ordering. */
function scheduleReserveCompletion(state: GameState, activity: Activity, at: number): void {
  try {
    ensureEligible(state, activity.workerId, activity.order)
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    halt(activity, error.message)
    return
  }
  const blocked = blockedReason(state, activity.workerId, activity.order, true)
  if (blocked) halt(activity, blocked)
  else {
    activity.nextAt = at
    activity.remainingMs = 0
    activity.status = 'running'
    delete activity.stopReason
  }
}

function scheduleNext(state: PlayerView, activity: Activity, at: number): void {
  const { workerId, order } = activity
  activity.durationMs = activityDuration(state, workerId, order)
  activity.remainingMs = activity.durationMs
  try {
    ensureEligible(state, workerId, order)
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    halt(activity, error.message)
    return
  }
  const blocked = blockedReason(state, workerId, order)
  if (blocked) halt(activity, blocked)
  else {
    activity.nextAt = at + activity.durationMs
    activity.status = 'running'
    delete activity.stopReason
  }
}

function finishOrContinue(state: GameState, activity: Activity, at: number): void {
  if (state.pendingRewards[activityLane(activity.workerId, activity.order)]) {
    activity.remainingMs = activity.durationMs
    halt(activity, 'Inventory full. Completed output is waiting.')
    return
  }
  if (activity.remainingCount === 0) {
    const next = activity.queue.shift()
    if (!next) {
      activity.remainingMs = 0
      activity.nextAt = null
      activity.status = 'complete'
      activity.stopReason = 'Order complete.'
      return
    }
    const replacement = createActivity(state, activity.workerId, next, at, activity.queue)
    state.activities[activity.workerId] = replacement
    scheduleNext(state, replacement, at)
  } else scheduleNext(state, activity, at)
}

/** Called at each event and command, never from a browser polling timer. */
export function refreshActivities(state: GameState, at: number): void {
  unlockEligibleZones(state, at)
  claimPendingRewards(state)
  for (const workerId of Object.keys(state.activities).sort()) {
    const activity = state.activities[workerId]
    if (activity.status === 'blocked') {
      if (activity.reserveHeld) scheduleReserveCompletion(state, activity, at)
      else finishOrContinue(state, activity, at)
    }
  }
}

export function completeActivity(state: GameState, workerId: string, at: number): boolean {
  const activity = state.activities[workerId]
  const order = activity.order
  if (order.kind === 'craft') {
    const reserve = productionReserveReason(state, RECIPES[order.recipeId].inputs)
    if (reserve) {
      activity.reserveHeld = true
      activity.remainingMs = 0
      halt(activity, reserve)
      return false
    }
  }
  // A cycle already underway earns its one immutable roll even if inventory filled meanwhile.
  if (state.pendingRewards[activityLane(workerId, order)]) {
    halt(activity, 'Inventory full. Completed output is waiting.')
    return false
  }
  if (order.kind === 'craft' && !hasItems(state, RECIPES[order.recipeId].inputs)) {
    if (!activity.reserveHeld) activity.remainingMs = activity.durationMs
    halt(activity, 'Missing required inputs.')
    return false
  }
  if (order.kind === 'gather') gather(state, activity, order.nodeId, at)
  if (order.kind === 'craft') craft(state, activity, order, at)
  if (order.kind === 'battle') completeEncounter(state, order.zoneId, at)
  delete activity.reserveHeld
  if (activity.remainingCount !== null) activity.remainingCount -= 1
  unlockEligibleZones(state, at)
  finishOrContinue(state, activity, at)
  return true
}
