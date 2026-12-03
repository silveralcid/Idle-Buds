import { NODES, RECIPES, SPECIES } from '../data/index.ts'
import { activityDuration, queueActivity, startActivity } from '../game/activities.ts'
import { activityAssigned } from '../game/breeding.ts'
import { RuleError, TENDER_ID } from '../game/limits.ts'
import { draftProductionPlanPreview } from '../game/production-plans.ts'
import { draftProductionSetupPreview } from '../game/production-setups.ts'
import { workRequirements } from '../game/requirements.ts'
import { assertGameCommand } from '../game/validate.ts'
import type { PlayerView, ProductionOrder, ProductionSetup, ProductionSkill } from '../game/types.ts'

export interface WorkerOrderView {
  order: ProductionOrder
  skill: ProductionSkill
  aptitude: boolean
  durationMs?: number
  missing: string[]
}
export interface WorkerOrderComparison {
  workerId: string
  orders: WorkerOrderView[]
  commitments: string[]
  replacing?: PlayerView['activities'][string]
  keeping?: PlayerView['activities'][string]
  displaced: string[]
  error?: string
  waiting?: string
}

/** Actual selected intent only. Rehearse existing commands on a private copy; never move a worker. */
export function compareProductionWorker(state: PlayerView, workerId: string, orders: ProductionOrder[], mode: 'order' | 'plan' | 'queue'): WorkerOrderComparison {
  const result: WorkerOrderComparison = { workerId, orders: [], commitments: [], displaced: [] }
  const bud = workerId === TENDER_ID ? undefined : state.buds.find(entry => entry.id === workerId)
  if (workerId !== TENDER_ID && !bud) return { ...result, error: 'This Bud is unavailable.' }
  if (state.formation.includes(workerId)) result.commitments.push('Battle formation')
  if (state.breeding?.primaryId === workerId || state.breeding?.secondaryId === workerId) result.commitments.push('Breeding')
  const current = state.activities[workerId]
  if (current && activityAssigned(current)) result.commitments.push(`Current work: ${current.status}`)
  if (current) {
    if (mode === 'queue') result.keeping = current
    else result.replacing = current
  }
  try {
    if (!orders.length || mode === 'order' && orders.length !== 1) throw new RuleError('Choose a production order to compare.')
    for (const order of orders) {
      assertGameCommand({ type: 'startActivity', workerId, order })
      if (!['gather', 'craft'].includes(order.kind)) throw new RuleError('Production plans contain gathering or crafting only.')
      const definition = order.kind === 'gather' ? NODES[order.nodeId] : RECIPES[order.recipeId]
      const aptitude = !bud || SPECIES[bud.speciesId].aptitudes.includes(definition.skill)
      result.orders.push({ order, skill: definition.skill, aptitude,
        ...aptitude && { durationMs: activityDuration(state, workerId, order) },
        missing: workRequirements(state, order).filter(requirement => !requirement.met).map(requirement => requirement.label) })
    }
    if (mode === 'plan') {
      // The actual F24 preflight owns all-order and no-displacement safeguards.
      const preview = draftProductionPlanPreview(state, { name: 'Comparison', orders }, workerId)
      result.error = preview.error
      if (preview.activity?.status === 'blocked') result.waiting = preview.activity.stopReason
    } else if (mode === 'queue') {
      const candidate = structuredClone(state)
      for (const order of structuredClone(orders)) queueActivity(candidate, workerId, order)
    } else {
      const candidate = structuredClone(state)
      startActivity(candidate, workerId, structuredClone(orders[0]), state.lastAt)
      result.displaced = Object.keys(state.activities).filter(id => !Object.hasOwn(candidate.activities, id))
      if (candidate.activities[workerId].status === 'blocked') result.waiting = candidate.activities[workerId].stopReason
    }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    result.error = error.message
  }
  return result
}

/** A mapped worker is eligible as part of the entire setup, including explicit skill swaps. */
export function compareProductionSetupWorker(state: PlayerView, setup: ProductionSetup, entry: number, workerId: string): WorkerOrderComparison {
  const row = compareProductionWorker(state, workerId, setup.workers[entry].orders, 'plan')
  const next = { ...setup, workers: setup.workers.map((worker, index) => index === entry ? { ...worker, workerId } : worker) }
  const preview = draftProductionSetupPreview(state, next, next.workers.map(worker => worker.workerId))
  row.error = preview.error
  row.waiting = preview.activities?.[workerId].status === 'blocked' ? preview.activities[workerId].stopReason : undefined
  return row
}
