import { getBud } from './activities.ts'
import { MAX_ORDER_COUNT, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError, TENDER_ID } from './limits.ts'
import { productionIntentSnapshot, productionOrderCount } from './production-plans.ts'
import { assertGameCommand } from './validate.ts'
import type { GameState, PlayerView, ProductionOrder } from './types.ts'

/** Confirm configured work without binding ordinary progress, pause, holds or pending output. */
export function continuousProductionSnapshot(state: PlayerView, workerId: string): string {
  const activity = state.activities[workerId]
  return productionIntentSnapshot({ workerId, work: activity ? { order: activity.order, queue: activity.queue } : null })
}

function limitableOrder(state: PlayerView, workerId: string, count: number): ProductionOrder {
  requireRule(typeof workerId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(workerId), 'Choose a worker explicitly.')
  requireRule(Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT,
    `Choose a whole number of cycles from 1 to ${MAX_ORDER_COUNT}.`)
  if (workerId !== TENDER_ID) getBud(state, workerId)
  const activity = state.activities[workerId]
  requireRule(activity && ['running', 'paused', 'blocked'].includes(activity.status),
    'Only current continuous gathering or crafting can be limited.')
  requireRule(Array.isArray(activity.queue) && activity.queue.length === 0,
    'Continuous work must have no queued orders before setting a limit.')
  const order = activity.order
  requireRule(order && (order.kind === 'gather' || order.kind === 'craft'),
    'Only current continuous gathering or crafting can be limited.')
  try { assertGameCommand({ type: 'startActivity', workerId, order }) }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    throw new RuleError('This continuous production order is invalid or refers to unavailable content.')
  }
  requireRule(productionOrderCount(order) === null && activity.remainingCount === null,
    'Only current continuous gathering or crafting can be limited.')
  return order
}

function assertUnchanged(state: PlayerView, workerId: string, expected: string): void {
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid continuous work limit confirmation.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid continuous work limit confirmation.') }
  requireRule(snapshot === continuousProductionSnapshot(state, workerId),
    'This configured work changed. Close and reopen the limit editor before saving.')
}

export function continuousProductionLimitPreview(state: PlayerView, workerId: string, count: number): {
  order?: ProductionOrder; expected?: string; error?: string
} {
  try {
    const order = limitableOrder(state, workerId, count)
    return { order: { ...structuredClone(order), count }, expected: continuousProductionSnapshot(state, workerId) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

/** Ordinary command reconciliation precedes this control; existing execution checks stay authoritative. */
export function limitContinuousProduction(state: GameState, workerId: string, count: number, expected: string): string {
  limitableOrder(state, workerId, count)
  assertUnchanged(state, workerId, expected)
  const activity = state.activities[workerId]
  activity.order.count = count
  activity.remainingCount = count
  return 'Continuous work limited. Current progress and pause are kept.'
}
