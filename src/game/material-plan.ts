import { CATALOG } from '../data/catalog.ts'
import type { ContentCatalog, Recipe } from '../data/catalog.ts'
import { itemSources } from '../data/item-index.ts'
import { MAX_ORDER_COUNT } from './limits.ts'
import { productionOrderCount } from './production-plans.ts'
import { productionInputStock } from './production-reserves.ts'
import { workRequirements } from './requirements.ts'
import type { Requirement } from './requirements.ts'
import type { PlayerView, ProductionOrder } from './types.ts'

/** null explicitly leaves this ingredient to gathering, trade or another acquisition source. */
export type MaterialChoices = Readonly<Record<string, string | null>>
export interface MaterialLine {
  itemId: string
  needed: number
  owned: number
  floor: number
  protected: number
  spendable: number
  floorDeficit: number
  fromInventory: number
  /** Quantity still needed from outside the selected recipe expansion. */
  acquire: number
  produced: number
  cycles: number
  recipes: string[]
  recipeId?: string
  requirements: Requirement[]
  parents: string[]
  problems: string[]
}
export interface MaterialPlan {
  cycles: number | null
  output?: { itemId: string; quantity: number }
  direct: Record<string, number>
  lines: MaterialLine[]
  requirements: Requirement[]
  problems: string[]
}

const positive = (value: number) => Number.isSafeInteger(value) && value > 0
const outputId = (recipe: Recipe) => 'gearId' in recipe.output ? recipe.output.gearId : recipe.output.itemId
const outputCount = (recipe: Recipe) => 'quantity' in recipe.output ? recipe.output.quantity : 1
const known = (catalog: ContentCatalog, id: string) => Object.hasOwn(catalog.items, id) || Object.hasOwn(catalog.gear, id)

/**
 * One finite order, not a scheduler. Stock and rounded intermediate surplus are allocated once,
 * in authored input order. Multiple recipes require an explicit choice. Conditional rewards are
 * shown by the existing source view and never credited as stock or assumed repeatable supply.
 */
export function materialPlan(state: PlayerView, order: ProductionOrder, choices: MaterialChoices = {}, catalog: ContentCatalog = CATALOG): MaterialPlan {
  const cycles = productionOrderCount(order)
  const result: MaterialPlan = { cycles, direct: {}, lines: [], requirements: [], problems: [] }
  if (cycles === null) {
    result.problems.push('Continuous work has no finite total material requirement. Choose a quantity to plan materials.')
    return result
  }
  if (!positive(cycles) || cycles > MAX_ORDER_COUNT) {
    result.problems.push('Choose a valid finite cycle count.')
    return result
  }
  if (order.kind === 'gather') {
    const node = Object.hasOwn(catalog.nodes, order.nodeId) ? catalog.nodes[order.nodeId] : undefined
    if (!node || !Object.hasOwn(catalog.zones, node.zoneId)) result.problems.push('This gathering source is unavailable.')
    else result.requirements = workRequirements(state, order, catalog)
    return result
  }
  const root = Object.hasOwn(catalog.recipes, order.recipeId) ? catalog.recipes[order.recipeId] : undefined
  if (!root || !known(catalog, outputId(root)) || !positive(outputCount(root)) || !positive(cycles * outputCount(root))) {
    result.problems.push('This recipe or its output is unavailable or invalid.')
    return result
  }
  result.output = { itemId: outputId(root), quantity: cycles * outputCount(root) }
  result.requirements = workRequirements(state, order, catalog)
  const stock = new Map<string, number>()
  const surplus = new Map<string, number>()
  const floorDeficits = new Map<string, number>()
  const lines = new Map<string, MaterialLine>()
  let visits = 0

  function need(itemId: string, amount: number, parent: string, path: readonly string[]) {
    if (++visits > 512 || path.length > 64) {
      if (!result.problems.includes('Dependency preview limit reached; remaining requirements are unknown.')) result.problems.push('Dependency preview limit reached; remaining requirements are unknown.')
      return
    }
    if (!positive(amount)) {
      result.problems.push(`Invalid or oversized quantity for ${itemId}; remaining requirements are unknown.`)
      return
    }
    let line = lines.get(itemId)
    if (!line) {
      const available = productionInputStock(state, itemId, catalog)
      line = { itemId, needed: 0, ...available, fromInventory: 0, acquire: 0, produced: 0, cycles: 0,
        recipes: itemSources(itemId, catalog).filter(source => source.kind === 'recipe').map(source => source.recipeId),
        requirements: [], parents: [], problems: [] }
      lines.set(itemId, line)
      stock.set(itemId, available.spendable)
      floorDeficits.set(itemId, available.floorDeficit)
    }
    if (!positive(line.needed + amount)) {
      line.problems.push('Combined quantity exceeds the safe preview limit.')
      return
    }
    line.needed += amount
    if (!line.parents.includes(parent)) line.parents.push(parent)
    if (!known(catalog, itemId)) {
      line.acquire += amount
      line.problems.push('Unknown material reference. Requirements cannot be resolved.')
      return
    }
    const fromInventory = Math.min(stock.get(itemId) ?? 0, amount)
    stock.set(itemId, (stock.get(itemId) ?? 0) - fromInventory)
    line.fromInventory += fromInventory
    const fromSurplus = Math.min(surplus.get(itemId) ?? 0, amount - fromInventory)
    surplus.set(itemId, (surplus.get(itemId) ?? 0) - fromSurplus)
    // Establish an input's floor once across all branches; only excess above it is spendable.
    const missing = amount - fromInventory - fromSurplus + (floorDeficits.get(itemId) ?? 0)
    floorDeficits.set(itemId, 0)
    if (!missing) return
    if (!positive(missing)) {
      line.problems.push('Combined reserve and consumption exceed the safe preview limit.')
      return
    }
    const choice = Object.hasOwn(choices, itemId) ? choices[itemId] : undefined
    const selected = choice === undefined ? line.recipes.length === 1 ? line.recipes[0] : undefined : choice
    if (!selected || !line.recipes.includes(selected)) {
      line.acquire += missing
      if (choice !== null && line.recipes.length > 1 && !selected) line.problems.push('Choose a recipe or acquire this material elsewhere; upstream totals are incomplete.')
      else if (selected && !line.recipes.includes(selected)) line.problems.push('Selected recipe is unavailable. Choose a current acquisition path.')
      return
    }
    if (path.includes(itemId)) {
      line.acquire += missing
      line.problems.push(`Dependency cycle: ${[...path, itemId].join(' → ')}. Acquire this material elsewhere or choose another recipe.`)
      return
    }
    const recipe = catalog.recipes[selected]
    const count = outputCount(recipe)
    const batches = Math.ceil(missing / count)
    if (!positive(count) || !positive(batches) || !positive(batches * count) || !positive(line.produced + batches * count)) {
      line.acquire += missing
      line.problems.push('Invalid or oversized recipe output. Upstream totals are unknown.')
      return
    }
    line.recipeId = selected
    line.requirements = workRequirements(state, { kind: 'craft', recipeId: selected }, catalog)
    line.cycles += batches
    line.produced += batches * count
    // Make this surplus available only after the inputs have been visited, never to fund itself.
    for (const [input, quantity] of Object.entries(recipe.inputs)) need(input, quantity * batches, itemId, [...path, itemId])
    surplus.set(itemId, (surplus.get(itemId) ?? 0) + batches * count - missing)
  }

  for (const [itemId, quantity] of Object.entries(root.inputs)) {
    result.direct[itemId] = quantity * cycles
    need(itemId, quantity * cycles, outputId(root), [outputId(root)])
  }
  result.lines = [...lines.values()]
  return result
}
