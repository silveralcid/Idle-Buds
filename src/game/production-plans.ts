import { getBud, queueActivity, startActivity } from './activities.ts'
import { MAX_PRODUCTION_PLANS, MAX_QUEUE, PRODUCTION_PLAN_NAME_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError, TENDER_ID } from './limits.ts'
import { assertGameCommand } from './validate.ts'
import { assertSavedDeletionUnchanged, savedDeletionSnapshot, savedIntentSnapshot as productionIntentSnapshot } from './saved-deletion.ts'
import type { Activity, GameState, PlayerView, ProductionPlan, ProductionOrder } from './types.ts'

export { productionIntentSnapshot }

function slotIndex(slot: number): number {
  requireRule(Number.isInteger(slot) && slot >= 0 && slot < MAX_PRODUCTION_PLANS, 'Choose a production plan slot from 1 to 3.')
  return slot
}

function planName(name: string): string {
  const trimmed = name.trim()
  requireRule(trimmed.length >= 1 && trimmed.length <= PRODUCTION_PLAN_NAME_MAX && !/[\p{Cc}\p{Cf}]/u.test(trimmed),
    `Production plan names are 1 to ${PRODUCTION_PLAN_NAME_MAX} printable characters.`)
  return trimmed
}

function saved(state: PlayerView, slot: number): ProductionPlan {
  const plan = state.productionPlans?.[slotIndex(slot)]
  requireRule(plan, 'This production plan slot is empty.')
  return plan
}

/** Recheck stored references before use, including plans authored against older content. */
function validatePlan(value: unknown): asserts value is ProductionPlan {
  requireRule(value && typeof value === 'object' && !Array.isArray(value), 'Invalid saved production plan.')
  const plan = value as Record<string, unknown>
  requireRule(Reflect.ownKeys(plan).every((key) => key === 'name' || key === 'orders') && typeof plan.name === 'string', 'Invalid saved production plan.')
  planName(plan.name)
  requireRule(Array.isArray(plan.orders) && plan.orders.length >= 1 && plan.orders.length <= MAX_QUEUE + 1, 'A production plan needs 1 to 6 orders.')
  for (const [index, order] of plan.orders.entries()) {
    try { assertGameCommand({ type: 'startActivity', order }) }
    catch (error) {
      if (!(error instanceof RuleError)) throw error
      throw new RuleError(`Saved production order ${index + 1} is invalid or refers to unavailable content. Edit its orders using current content.`)
    }
    requireRule(order.kind !== 'battle', 'Production plans contain gathering or crafting only.')
  }
}

function capture(state: PlayerView, workerId: string, name: string): ProductionPlan {
  if (workerId !== TENDER_ID) getBud(state, workerId)
  const activity = state.activities[workerId]
  requireRule(activity, 'Assign gathering or crafting to this worker before saving a plan.')
  const plan = { name: planName(name), orders: structuredClone([activity.order, ...activity.queue]) }
  validatePlan(plan)
  return plan
}

function store(state: GameState, slot: number, plan: ProductionPlan | null): void {
  const plans = state.productionPlans ?? []
  while (plans.length < MAX_PRODUCTION_PLANS) plans.push(null)
  plans[slot] = plan
  while (plans.length > 0 && plans.at(-1) === null) plans.pop()
  if (plans.length === 0) delete state.productionPlans
  else state.productionPlans = plans
}

/** Saves configured counts, never remaining counts, timestamps, progress, worker ids or completed rewards. */
export function saveProductionPlan(state: GameState, slot: number, name: string, workerId: string): string {
  slotIndex(slot)
  const plan = capture(state, workerId, name)
  store(state, slot, plan)
  return `Production plan ${plan.name} saved.`
}

/** Saving future intent checks content and queue structure, never current unlocks or commitments. */
export function validateAuthoredProductionPlan(plan: ProductionPlan): void {
  validatePlan(plan)
  requireRule(plan.orders.length === 1 || plan.orders.every(order => productionOrderCount(order) !== null),
    'A continuous order must stand alone. Use finite counts for every queued order.')
}

export function authorProductionPlanReason(plan: ProductionPlan): string | undefined {
  try { validateAuthoredProductionPlan(plan); return undefined }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return error.message
  }
}

export function assertProductionIntentUnchanged(current: unknown, expected: string): void {
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid saved production snapshot.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid saved production snapshot.') }
  requireRule(productionIntentSnapshot(current) === snapshot,
    'This saved slot changed while you were editing. Close the editor and reopen it before saving.')
}

/** Missing confirmation remains decodable only for historical same-ID receipt recovery. */
export function assertProductionApplicationUnchanged(current: string, expected: string | undefined, kind: 'plan' | 'setup'): void {
  requireRule(expected !== undefined, `Refresh the saved ${kind} review before applying.`)
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    `Invalid saved ${kind} application confirmation.`)
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError(`Invalid saved ${kind} application confirmation.`) }
  requireRule(snapshot === current,
    `This saved ${kind} or configured work changed. Refresh the review and confirm again.`)
}

/** The command transaction serializes this compare-and-save with all other account commands. */
export function authorProductionPlan(state: GameState, slot: number, plan: ProductionPlan, expected: string): string {
  slotIndex(slot)
  validateAuthoredProductionPlan(plan)
  assertProductionIntentUnchanged(state.productionPlans?.[slot], expected)
  const next = structuredClone(plan)
  next.name = planName(next.name)
  store(state, slot, next)
  return `Production plan ${next.name} saved. Live work continues unchanged.`
}

export function renameProductionPlan(state: GameState, slot: number, name: string): string {
  const plan = saved(state, slot)
  plan.name = planName(name)
  return `Production plan renamed to ${plan.name}.`
}

export function productionPlanDeletionSnapshot(state: PlayerView, slot: number): string {
  return savedDeletionSnapshot('clearProductionPlan', slotIndex(slot), state.productionPlans?.[slot])
}

export function clearProductionPlan(state: GameState, slot: number, expected?: string): string {
  slotIndex(slot)
  assertSavedDeletionUnchanged('clearProductionPlan', slot, state.productionPlans?.[slot], expected)
  const plan = saved(state, slot)
  store(state, slot, null)
  return `Production plan ${plan.name} deleted.`
}

/**
 * Rehearse the existing manual commands on a private copy. This is also the UI's preflight,
 * so ownership, mastery, aptitude, commitments and queue rules cannot drift from application.
 * Shortages and pending rewards produce the scheduler's normal blocked assignment.
 */
export function prepareProductionPlan(state: PlayerView, plan: ProductionPlan, workerId: string, at: number): { activity: Activity; zoneId: PlayerView['zoneId'] } {
  validatePlan(plan)
  const candidate = structuredClone(state)
  const [first, ...queue] = structuredClone(plan.orders)
  startActivity(candidate, workerId, first, at)
  requireRule(Object.keys(state.activities).every((id) => Object.hasOwn(candidate.activities, id)),
    'Another Bud is assigned to this skill. Stop that assignment before applying this plan.')
  for (const order of queue) queueActivity(candidate, workerId, order)
  return { activity: candidate.activities[workerId], zoneId: candidate.zoneId }
}

/** Bind queue confirmation to its saved source and configured prefix, never elapsed cycle progress. */
export function productionPlanQueueSnapshot(state: PlayerView, slot: number, workerId: string): string {
  const activity = state.activities[workerId]
  return productionIntentSnapshot({ slot, workerId, plan: state.productionPlans?.[slot] ?? null,
    work: activity ? { order: activity.order, queue: activity.queue } : null })
}

/** Replacement reviews bind the exact saved source and configured work, never elapsed progress. */
export function productionPlanApplySnapshot(state: PlayerView, slot: number, workerId: string): string {
  const activity = state.activities[workerId]
  return productionIntentSnapshot({ type: 'applyProductionPlan', slot, workerId, plan: state.productionPlans?.[slot] ?? null,
    work: activity ? { order: activity.order, queue: activity.queue } : null })
}

/** The caller validates saved or compiled intent; ordinary admission checks each order on one private candidate. */
export function prepareProductionPlanQueue(state: PlayerView, plan: ProductionPlan, workerId: string): Activity {
  const candidate = structuredClone(state)
  for (const order of structuredClone(plan.orders)) queueActivity(candidate, workerId, order)
  return candidate.activities[workerId]
}

export function productionPlanQueuePreview(state: PlayerView, slot: number, workerId: string): {
  plan?: ProductionPlan; activity?: Activity; expected?: string; error?: string
} {
  let plan: ProductionPlan | undefined
  try {
    const source = saved(state, slot)
    validatePlan(source)
    plan = structuredClone(source)
    return { plan, activity: prepareProductionPlanQueue(state, plan, workerId), expected: productionPlanQueueSnapshot(state, slot, workerId) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { ...(plan && { plan }), error: error.message }
  }
}

/** After ordinary reconciliation, append atomically while retaining the authoritative current activity. */
export function queueProductionPlan(state: GameState, slot: number, workerId: string, expected: string): string {
  const plan = saved(state, slot)
  validatePlan(plan)
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid saved plan queue confirmation.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid saved plan queue confirmation.') }
  requireRule(snapshot === productionPlanQueueSnapshot(state, slot, workerId),
    'This saved plan or configured work changed. Refresh the queue preview and confirm again.')
  const next = prepareProductionPlanQueue(state, plan, workerId)
  state.activities[workerId].queue = next.queue
  return `Production plan ${plan.name} queued with ${plan.orders.length} ${plan.orders.length === 1 ? 'order' : 'orders'}. Current work and existing queued orders are kept.`
}

export function productionPlanPreview(state: PlayerView, slot: number, workerId: string): { activity?: Activity; error?: string } {
  try { return { activity: prepareProductionPlan(state, saved(state, slot), workerId, state.lastAt).activity } }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

export function draftProductionPlanPreview(state: PlayerView, plan: ProductionPlan, workerId: string): { activity?: Activity; error?: string } {
  try {
    validateAuthoredProductionPlan(plan)
    return { activity: prepareProductionPlan(state, plan, workerId, state.lastAt).activity }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

export function productionPlanSaveReason(state: PlayerView, workerId: string): string | undefined {
  try { capture(state, workerId, 'Plan'); return undefined }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return error.message
  }
}

/** Commit only after every order is accepted; no pending reward, input, ownership or unrelated activity is moved. */
export function applyProductionPlan(state: GameState, slot: number, workerId: string, at: number, expected?: string): string {
  assertProductionApplicationUnchanged(productionPlanApplySnapshot(state, slot, workerId), expected, 'plan')
  const plan = saved(state, slot)
  const next = prepareProductionPlan(state, plan, workerId, at)
  state.activities[workerId] = next.activity
  state.zoneId = next.zoneId
  return `Production plan ${plan.name} applied${next.activity.status === 'blocked' ? ' and waiting' : ''}.`
}

export function productionOrderCount(order: ProductionOrder): number | null {
  return order.count === null ? null : order.count ?? (order.kind === 'craft' ? 1 : null)
}

// Multi-worker setups capture and validate the same configured intent as individual plans.
export { capture as captureProductionPlan, validatePlan as validateProductionPlan }
