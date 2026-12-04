import { ensureEligible, getBud } from './activities.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError, TENDER_ID } from './limits.ts'
import { productionIntentSnapshot, productionOrderCount } from './production-plans.ts'
import { assertGameCommand } from './validate.ts'
import type { GameState, PlayerView, ProductionOrder } from './types.ts'

/** Confirm the worker's configured work without binding ordinary progress, pause or holds. */
export function finiteProductionSnapshot(state: PlayerView, workerId: string): string {
  const activity = Object.hasOwn(state.activities, workerId) ? state.activities[workerId] : undefined
  return productionIntentSnapshot({ workerId, work: activity ? { order: activity.order, queue: activity.queue } : null })
}

function prepareExtension(state: PlayerView, workerId: string, additionalCount: number): {
  order: ProductionOrder; count: number; remainingCount: number
} {
  requireRule(typeof workerId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(workerId)
    && !Object.hasOwn(Object.prototype, workerId), 'Choose a worker explicitly.')
  requireRule(Number.isSafeInteger(additionalCount) && additionalCount >= 1 && additionalCount <= MAX_ORDER_COUNT,
    `Choose a whole number of additional cycles from 1 to ${MAX_ORDER_COUNT}.`)
  if (workerId !== TENDER_ID) getBud(state, workerId)
  const activity = Object.hasOwn(state.activities, workerId) ? state.activities[workerId] : undefined
  requireRule(activity && activity.workerId === workerId && ['running', 'paused', 'blocked'].includes(activity.status),
    'Only unfinished finite gathering or crafting can be extended.')
  requireRule(Array.isArray(activity.queue) && activity.queue.length <= MAX_QUEUE,
    'This production queue is invalid or exceeds its waiting-order limit.')
  const order = activity.order
  requireRule(order && (order.kind === 'gather' || order.kind === 'craft'),
    'Only unfinished finite gathering or crafting can be extended.')
  try { assertGameCommand({ type: 'startActivity', workerId, order }) }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    throw new RuleError('This finite production order is invalid or refers to unavailable content.')
  }
  const configuredCount = productionOrderCount(order)
  const remainingCount = activity.remainingCount
  requireRule(configuredCount !== null && Number.isSafeInteger(configuredCount) && configuredCount >= 1 && configuredCount <= MAX_ORDER_COUNT
    && typeof remainingCount === 'number' && Number.isSafeInteger(remainingCount) && remainingCount >= 1 && remainingCount <= configuredCount,
    'Only unfinished finite gathering or crafting can be extended.')
  requireRule(configuredCount + additionalCount <= MAX_ORDER_COUNT,
    `The configured total cannot exceed ${MAX_ORDER_COUNT} cycles.`)
  // Adding work rechecks ordinary eligibility, while material, reserve and storage waits stay intact.
  ensureEligible(state, workerId, order)
  return { order, count: configuredCount + additionalCount, remainingCount: remainingCount + additionalCount }
}

function assertUnchanged(state: PlayerView, workerId: string, expected: string): void {
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid finite work extension confirmation.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid finite work extension confirmation.') }
  requireRule(snapshot === finiteProductionSnapshot(state, workerId),
    'This configured work changed. Close and reopen the add cycles editor before saving.')
}

export function finiteProductionExtensionPreview(state: PlayerView, workerId: string, additionalCount: number): {
  order?: ProductionOrder; expected?: string; error?: string
} {
  try {
    const next = prepareExtension(state, workerId, additionalCount)
    return { order: { ...structuredClone(next.order), count: next.count }, expected: finiteProductionSnapshot(state, workerId) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

/** Reconciliation precedes this control; the existing cycle and queue are never rescheduled. */
export function extendFiniteProduction(state: GameState, workerId: string, additionalCount: number, expected: string): string {
  const next = prepareExtension(state, workerId, additionalCount)
  assertUnchanged(state, workerId, expected)
  const activity = state.activities[workerId]
  activity.order.count = next.count
  activity.remainingCount = next.remainingCount
  return 'Cycles added. Current progress, pause and queue are kept.'
}
