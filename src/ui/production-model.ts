import { NODES, RECIPES } from '../data/index.ts'
import { isRedundantNode } from '../data/item-index.ts'
import { MAX_QUEUE } from '../game/limits.ts'
import { unmet, workRequirements, zoneRequirements } from '../game/requirements.ts'
import type { ActivityOrder, PlayerView, ProductionOrder, ProductionSkill } from '../game/types.ts'
import { itemName } from './view-model.ts'

export function newProductionOrder(): ProductionOrder {
  return { kind: 'gather', nodeId: Object.keys(NODES)[0], count: 1 }
}

/** Rendering guard only: retired references remain editable; authoritative save validation stays in game rules. */
export function editableProductionOrders(value: unknown): value is ProductionOrder[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_QUEUE + 1 && value.every(order => {
    if (!order || typeof order !== 'object' || Array.isArray(order)) return false
    const count = order.count === undefined || typeof order.count === 'number' && Number.isFinite(order.count)
    return order.kind === 'gather' && typeof order.nodeId === 'string' && count
      || order.kind === 'craft' && typeof order.recipeId === 'string' && (count || order.count === null)
  })
}

export interface ProductionOption {
  key: string
  label: string
  itemId: string
  order: ActivityOrder
  skill: ProductionSkill
  level: number
  durationMs: number
  xp: number
  inputs?: Readonly<Record<string, number>>
  quantity: number
  gear: boolean
  requirement?: string
}

/** The first unmet work requirement; a locked zone shows what opens it rather than its name. */
function shortfall(state: PlayerView, order: Extract<ActivityOrder, { kind: 'gather' | 'craft' }>): string | undefined {
  const missing = unmet(workRequirements(state, order))
  return missing?.kind === 'zone' ? unmet(zoneRequirements(state, missing.zoneId!))?.label ?? missing.label : missing?.label
}

export function productionOptions(state: PlayerView, skill: ProductionSkill): ProductionOption[] {
  // Geography no longer makes the slower duplicate sources a distinct choice.
  const nodes = Object.entries(NODES).filter(([, node]) => node.skill === skill)
    .filter(([id]) => !isRedundantNode(id))
    .map(([id, node]): ProductionOption => {
      return { key: id, label: itemName(node.itemId), itemId: node.itemId, order: { kind: 'gather', nodeId: id }, skill, level: node.level, durationMs: node.durationMs, xp: node.xp, quantity: 1, gear: false,
        requirement: shortfall(state, { kind: 'gather', nodeId: id }) }
    })
  const recipes = Object.entries(RECIPES).filter(([, recipe]) => recipe.skill === skill).map(([id, recipe]): ProductionOption => {
    const { output } = recipe
    const gear = 'gearId' in output
    return { key: id, label: recipe.name, itemId: 'gearId' in output ? output.gearId : output.itemId, order: { kind: 'craft', recipeId: id }, skill, level: recipe.level, durationMs: recipe.durationMs, xp: recipe.xp, quantity: 'quantity' in output ? output.quantity : 1, gear, inputs: recipe.inputs,
      requirement: shortfall(state, { kind: 'craft', recipeId: id }) }
  })
  return [...nodes, ...recipes]
}

export function sameOrder(left: ActivityOrder | undefined, right: ActivityOrder) {
  return left?.kind === 'gather' && right.kind === 'gather' ? left.nodeId === right.nodeId
    : left?.kind === 'craft' && right.kind === 'craft' ? left.recipeId === right.recipeId
      : left?.kind === 'battle' && right.kind === 'battle' && left.zoneId === right.zoneId
}
