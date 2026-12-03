import { recipeInputRequirements, workRequirements } from '../game/requirements.ts'
import { RuleError } from '../game/limits.ts'
import { productionOrderCount } from '../game/production-plans.ts'
import { productionInputStock } from '../game/production-reserves.ts'
import { assertGameCommand } from '../game/validate.ts'
import type { Activity, PlayerView, ProductionOrder } from '../game/types.ts'
import { activityName } from './view-model.ts'

export interface RecoveryOrder {
  position: number
  label: string
  missing: string[]
  inputs: { id: string; required: number; owned: number; missing: number; floor?: number; protected?: number; spendable?: number; floorDeficit?: number }[]
  order?: ProductionOrder
}

/** Current next-cycle shortages and each queue entry's own prerequisites, never a stock reservation. */
export function productionRecovery(state: PlayerView, activity: Activity): RecoveryOrder[] {
  return [activity.order, ...activity.queue].flatMap((order, position): RecoveryOrder[] => {
    if (order.kind === 'battle' || position === 0 && activity.remainingCount === 0) return []
    try {
      assertGameCommand({ type: 'startActivity', workerId: activity.workerId, order })
      const count = position === 0 ? activity.remainingCount : productionOrderCount(order)
      const remaining: ProductionOrder = order.kind === 'gather'
        ? { kind: 'gather', nodeId: order.nodeId, ...(count !== null && { count }) }
        : { ...order, count }
      return [{ position, label: activityName(order),
        missing: workRequirements(state, order).filter(entry => !entry.met).map(entry => entry.label),
        inputs: order.kind === 'craft' ? recipeInputRequirements(state, order.recipeId).flatMap(entry => {
          const stock = productionInputStock(state, entry.itemId!)
          const missing = Math.max(0, entry.amount! + stock.floor - stock.owned)
          return missing ? [{ id: entry.itemId!, required: entry.amount!, owned: stock.owned, missing,
            ...(stock.floor > 0 && { floor: stock.floor, protected: stock.protected, spendable: stock.spendable, floorDeficit: stock.floorDeficit }) }] : []
        }) : [],
        order: remaining,
      }]
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      return [{ position, label: 'Unavailable production order', missing: ['This order is no longer available. Review the worker’s assignment.'], inputs: [] }]
    }
  })
}
