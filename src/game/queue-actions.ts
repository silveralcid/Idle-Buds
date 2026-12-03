import { MAX_QUEUE, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError } from './limits.ts'
import { productionIntentSnapshot } from './production-plans.ts'
import type { PlayerView } from './types.ts'

export type QueueAction = { type: 'removeQueued'; index: number }
  | { type: 'moveQueued'; index: number; to: number }

/** Bind positional actions to reviewed intent, including patrols, without binding ordinary progress. */
export function queueActionSnapshot(state: PlayerView, workerId: string, action: QueueAction): string {
  const activity = state.activities[workerId]
  return productionIntentSnapshot({
    workerId, type: action.type, index: action.index, ...(action.type === 'moveQueued' ? { to: action.to } : {}),
    work: activity ? { order: activity.order, queue: activity.queue } : null,
  })
}

/** Omission is decoded only so historical command receipts can replay; new actions always require review. */
export function assertQueueActionUnchanged(state: PlayerView, workerId: string, action: QueueAction, expected: string | undefined): void {
  requireRule(typeof workerId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(workerId)
    && !Object.hasOwn(Object.prototype, workerId), 'Choose a worker explicitly.')
  requireRule(action && (action.type === 'removeQueued' || action.type === 'moveQueued')
    && Number.isSafeInteger(action.index) && action.index >= 0 && action.index < MAX_QUEUE
    && (action.type !== 'moveQueued' || Number.isSafeInteger(action.to) && action.to >= 0 && action.to < MAX_QUEUE),
    'Invalid queue action.')
  requireRule(expected !== undefined, 'Refresh current work before changing its queue.')
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid queue action confirmation.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid queue action confirmation.') }
  requireRule(snapshot === queueActionSnapshot(state, workerId, action),
    'This configured work changed. Review the current queue before trying again.')
}
