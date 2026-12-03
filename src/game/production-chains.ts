import { CATALOG, itemLabel } from '../data/catalog.ts'
import type { ContentCatalog, Recipe } from '../data/catalog.ts'
import { MAX_ORDER_COUNT, MAX_QUEUE, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError } from './limits.ts'
import { materialPlan } from './material-plan.ts'
import type { MaterialChoices, MaterialPlan } from './material-plan.ts'
import { prepareProductionPlan, prepareProductionPlanQueue, productionIntentSnapshot } from './production-plans.ts'
import type { Activity, FiniteCraftOrder, GameState, PlayerView } from './types.ts'

export interface ProductionChain {
  materials: MaterialPlan
  orders: FiniteCraftOrder[]
  error?: string
}

const outputId = (recipe: Recipe) => 'itemId' in recipe.output ? recipe.output.itemId : recipe.output.gearId

/** One accounting owner supplies quantities. A separate dependency graph establishes execution order. */
export function compileProductionChain(state: PlayerView, root: FiniteCraftOrder, choices: MaterialChoices = {}, catalog: ContentCatalog = CATALOG): ProductionChain {
  const materials = materialPlan(state, root, choices, catalog)
  const result: ProductionChain = { materials, orders: [] }
  const fail = (error: string): ProductionChain => ({ ...result, orders: [], error })
  if (root.kind !== 'craft' || !Number.isSafeInteger(root.count) || root.count < 1 || root.count > MAX_ORDER_COUNT) return fail('Choose a finite final recipe quantity.')
  for (const [itemId, selected] of Object.entries(choices)) {
    if (!Object.hasOwn(catalog.items, itemId) || selected !== null && (!Object.hasOwn(catalog.recipes, selected)
      || !('itemId' in catalog.recipes[selected].output) || outputId(catalog.recipes[selected]) !== itemId)) return fail('A selected material recipe is unavailable or makes a different item.')
  }
  const problem = materials.problems[0] ?? materials.lines.flatMap(line => line.problems)[0]
  if (problem) return fail(problem)
  if (!materials.output || !Object.hasOwn(catalog.recipes, root.recipeId)) return fail('This final recipe is unavailable.')
  const unknownInput = materials.lines.find(line => !Object.hasOwn(catalog.items, line.itemId))
  if (unknownInput) return fail('Crafting chains require fungible recipe inputs; equipment instances cannot supply ingredients.')
  const missing = materials.lines.find(line => line.acquire > 0)
  if (missing) return fail(`Hold all required leaf materials first: missing ${missing.acquire} ${itemLabel(missing.itemId)}. This chain does not gather or purchase supplies.`)
  const requirement = [...materials.requirements, ...materials.lines.flatMap(line => line.requirements)].find(entry => !entry.met)
  if (requirement) return fail(requirement.message)

  const batches = new Map<string, number>()
  for (const line of materials.lines) {
    if (!line.cycles) continue
    if (!line.recipeId || !Object.hasOwn(catalog.recipes, line.recipeId)) return fail('An intermediate recipe is unavailable.')
    batches.set(line.recipeId, (batches.get(line.recipeId) ?? 0) + line.cycles)
  }
  if (batches.has(root.recipeId)) return fail('The final recipe depends on its own unfinished output. Choose an acyclic chain.')
  batches.set(root.recipeId, root.count)
  const producers = new Map<string, string>()
  for (const recipeId of batches.keys()) {
    const itemId = outputId(catalog.recipes[recipeId])
    if (producers.has(itemId)) return fail('The compiled chain has conflicting producers for one item. Choose one recipe per intermediate.')
    producers.set(itemId, recipeId)
  }

  // A line's first visit may spend held stock before a later branch produces more of that item.
  // Grouped batches therefore need actual producer-to-consumer edges, never line/visit ordering.
  const visited = new Set<string>(), visiting = new Set<string>()
  const sorted: string[] = []
  function visit(recipeId: string): boolean {
    if (visiting.has(recipeId)) return false
    if (visited.has(recipeId)) return true
    visiting.add(recipeId)
    for (const itemId of Object.keys(catalog.recipes[recipeId].inputs)) {
      const dependency = producers.get(itemId)
      if (dependency && !visit(dependency)) return false
    }
    visiting.delete(recipeId)
    visited.add(recipeId)
    sorted.push(recipeId)
    return true
  }
  if (!visit(root.recipeId) || visited.size !== batches.size) return fail('The selected recipes form a dependency cycle. Choose an acyclic chain.')
  for (const recipeId of sorted) {
    let remaining = batches.get(recipeId)!
    if (!Number.isSafeInteger(remaining) || remaining < 1) return fail('An intermediate quantity is too large to compile safely.')
    while (remaining > 0) {
      if (result.orders.length >= MAX_QUEUE + 1) return fail(`This chain needs more than ${MAX_QUEUE + 1} orders. Prepare intermediates separately or reduce the quantity.`)
      const count = Math.min(remaining, MAX_ORDER_COUNT)
      result.orders.push(recipeId === root.recipeId ? { ...root, count } : { kind: 'craft', recipeId, count })
      remaining -= count
    }
  }
  return result
}

/** Ordinary elapsed cycle progress is not a change to the confirmed configured work. */
export function productionChainConfirmation(state: PlayerView, workerId: string, orders: readonly FiniteCraftOrder[]): string {
  const replacing = state.activities[workerId]
  return productionIntentSnapshot({ workerId, orders, replacing: replacing ? { order: replacing.order, queue: replacing.queue } : null })
}

/** Inspection has no saved-slot or live-work mutation. The whole queue uses the same manual-rule preflight. */
function previewChain(state: PlayerView, root: FiniteCraftOrder, workerId: string, choices: MaterialChoices, placement: 'replace' | 'queue'): ProductionChain & { activity?: Activity; expected?: string } {
  const result = compileProductionChain(state, root, choices)
  if (result.error) return result
  try {
    const plan = { name: 'Crafting chain', orders: result.orders }
    const activity = placement === 'queue' ? prepareProductionPlanQueue(state, plan, workerId)
      : prepareProductionPlan(state, plan, workerId, state.lastAt).activity
    return { ...result, activity, expected: productionChainConfirmation(state, workerId, result.orders) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { ...result, error: error.message }
  }
}

export function productionChainPreview(state: PlayerView, root: FiniteCraftOrder, workerId: string, choices: MaterialChoices = {}) {
  return previewChain(state, root, workerId, choices, 'replace')
}

export function queuedProductionChainPreview(state: PlayerView, root: FiniteCraftOrder, workerId: string, choices: MaterialChoices = {}) {
  return previewChain(state, root, workerId, choices, 'queue')
}

function confirmedChain(state: PlayerView, root: FiniteCraftOrder, workerId: string, choices: MaterialChoices, expected: string): ProductionChain {
  const result = compileProductionChain(state, root, choices)
  requireRule(!result.error, result.error ?? 'This chain cannot be compiled.')
  requireRule(typeof expected === 'string' && expected.length > 0 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid crafting chain confirmation.')
  requireRule(expected === productionChainConfirmation(state, workerId, result.orders),
    'This crafting chain or the selected work changed. Refresh the preview and confirm again.')
  return result
}

export function applyProductionChain(state: GameState, root: FiniteCraftOrder, workerId: string, choices: MaterialChoices, expected: string, at: number): string {
  const result = confirmedChain(state, root, workerId, choices, expected)
  const next = prepareProductionPlan(state, { name: 'Crafting chain', orders: result.orders }, workerId, at)
  state.activities[workerId] = next.activity
  state.zoneId = next.zoneId
  return `Crafting chain applied with ${result.orders.length} fixed ${result.orders.length === 1 ? 'order' : 'orders'}. Other workers and completed output are kept.`
}

/** Compile from current physical stock, then append atomically without forecasting the existing prefix. */
export function queueProductionChain(state: GameState, root: FiniteCraftOrder, workerId: string, choices: MaterialChoices, expected: string): string {
  const result = confirmedChain(state, root, workerId, choices, expected)
  const next = prepareProductionPlanQueue(state, { name: 'Crafting chain', orders: result.orders }, workerId)
  state.activities[workerId].queue = next.queue
  return `Crafting chain queued with ${result.orders.length} fixed ${result.orders.length === 1 ? 'order' : 'orders'}. Current work and existing queued orders are kept.`
}
