import { getBud, queueActivity } from './activities.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError, TENDER_ID } from './limits.ts'
import { productionIntentSnapshot, productionOrderCount } from './production-plans.ts'
import { assertGameCommand } from './validate.ts'
import type { Activity, GameState, PlayerView, ProductionOrder } from './types.ts'

/** Bind the selected position to all configured work, without binding ordinary cycle progress. */
export function queuedProductionEditSnapshot(state: PlayerView, workerId: string, index: number): string {
  const activity = state.activities[workerId]
  return productionIntentSnapshot({ workerId, index, work: activity ? { order: activity.order, queue: activity.queue } : null })
}

function editableOrder(state: PlayerView, workerId: string, index: number, count: number): ProductionOrder {
  requireRule(typeof workerId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(workerId), 'Choose a worker explicitly.')
  requireRule(Number.isSafeInteger(index) && index >= 0 && index < MAX_QUEUE, `Choose a waiting queue position from 1 to ${MAX_QUEUE}.`)
  requireRule(Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT, `Choose a whole number of cycles from 1 to ${MAX_ORDER_COUNT}.`)
  if (workerId !== TENDER_ID) getBud(state, workerId)
  const activity = state.activities[workerId]
  requireRule(activity && Array.isArray(activity.queue) && index < activity.queue.length, 'That queued production order is no longer waiting.')
  const order = activity.queue[index]
  requireRule(order && (order.kind === 'gather' || order.kind === 'craft'), 'Only finite gathering or crafting orders can be edited.')
  try { assertGameCommand({ type: 'startActivity', workerId, order }) }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    throw new RuleError('This queued production order is invalid or refers to unavailable content.')
  }
  // Omitted crafting counts mean one cycle; omitted gathering counts are continuous.
  requireRule(productionOrderCount(order) !== null, 'Only finite gathering or crafting orders can be edited.')
  return structuredClone(order)
}

function assertUnchanged(state: PlayerView, workerId: string, index: number, expected: string): void {
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid queued production edit confirmation.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid queued production edit confirmation.') }
  requireRule(snapshot === queuedProductionEditSnapshot(state, workerId, index),
    'This queued work changed. Close and reopen the quantity editor before saving.')
}

/** Rehearse replacement without losing a completed prefix's sole waiting order or exceeding capacity. */
function prepareEdit(state: PlayerView, workerId: string, index: number, order: ProductionOrder): Activity {
  const candidate = structuredClone(state)
  const activity = candidate.activities[workerId]
  const full = activity.queue.length === MAX_QUEUE
  // Below capacity, keep the original entry during admission: it may be the only remaining assignment.
  if (full) activity.queue.splice(index, 1)
  queueActivity(candidate, workerId, order)
  // Ordinary admission appends; replace the original, or restore its position in the full-queue case.
  activity.queue.splice(index, full ? 0 : 1, activity.queue.pop()!)
  return activity
}

export function queuedProductionEditPreview(state: PlayerView, workerId: string, index: number, count: number): {
  previous?: ProductionOrder; order?: ProductionOrder; activity?: Activity; expected?: string; error?: string
} {
  let previous: ProductionOrder | undefined
  let order: ProductionOrder | undefined
  try {
    previous = editableOrder(state, workerId, index, count)
    order = { ...previous, count }
    return { previous, order, activity: prepareEdit(state, workerId, index, order), expected: queuedProductionEditSnapshot(state, workerId, index) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { previous, order, error: error.message }
  }
}

/** The command transaction reconciles first; only the revised waiting tail is committed after all checks. */
export function editQueuedProductionCount(state: GameState, workerId: string, index: number, count: number, expected: string): string {
  const previous = editableOrder(state, workerId, index, count)
  assertUnchanged(state, workerId, index, expected)
  const next = prepareEdit(state, workerId, index, { ...previous, count })
  state.activities[workerId].queue = next.queue
  return 'Queued production quantity updated. Current work and queue order are kept.'
}
