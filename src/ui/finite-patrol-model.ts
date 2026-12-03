import { queueActivity, startActivity } from '../game/activities.ts'
import { requireRule, RuleError, TENDER_ID } from '../game/limits.ts'
import { assertGameCommand } from '../game/validate.ts'
import type { Activity, ActivityOrder, PlayerView } from '../game/types.ts'

export type FinitePatrolOrder = Extract<ActivityOrder, { kind: 'battle' }> & { count: number }

/** Rehearse the ordinary Tender command without reconciling time or changing live work. */
export function finitePatrolPreview(state: PlayerView, order: FinitePatrolOrder, placement: 'replace' | 'queue'): {
  current?: Activity; activity?: Activity; error?: string; waiting?: string
} {
  const current = state.activities[TENDER_ID]
  try {
    assertGameCommand({ type: 'startActivity', workerId: TENDER_ID, order })
    requireRule(order.kind === 'battle' && order.count !== undefined, 'Choose a finite patrol encounter count.')
    requireRule(placement === 'replace' || placement === 'queue', 'Choose how to place this patrol.')
    const candidate = structuredClone(state)
    if (placement === 'queue') queueActivity(candidate, TENDER_ID, structuredClone(order))
    else startActivity(candidate, TENDER_ID, structuredClone(order), state.lastAt)
    const activity = candidate.activities[TENDER_ID]
    return { current, activity, ...(placement === 'replace' && activity.status === 'blocked' ? { waiting: activity.stopReason } : {}) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { current, error: error.message }
  }
}
