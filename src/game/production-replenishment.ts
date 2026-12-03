import { CATALOG, type ContentCatalog } from '../data/catalog.ts'
import { getBud, queueActivity } from './activities.ts'
import { MAX_ORDER_COUNT, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError, TENDER_ID } from './limits.ts'
import { itemCount } from './progression.ts'
import { prepareProductionPlan, productionIntentSnapshot } from './production-plans.ts'
import type { Activity, GameCommand, GameState, PlayerView, ProductionPlan } from './types.ts'

export interface ReplenishmentBatch {
  recipeId: string
  itemId: string
  desiredStock: number
  inventoryStock: number
  pendingStock: number
  countedStock: number
  cycles: number
  expectedOutput: number
}

function boundedCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_ORDER_COUNT
}

/** Count earned stock exactly once. Escrow and promised future production are not player inventory. */
export function calculateReplenishment(state: PlayerView, recipeId: string, desiredStock: number, catalog: ContentCatalog = CATALOG): ReplenishmentBatch {
  requireRule(boundedCount(desiredStock), `Choose desired stock from 0 to ${MAX_ORDER_COUNT}.`)
  const recipe = Object.hasOwn(catalog.recipes, recipeId) ? catalog.recipes[recipeId] : undefined
  requireRule(recipe && 'itemId' in recipe.output && Object.hasOwn(catalog.items, recipe.output.itemId),
    'Replenishment needs a recipe that produces a fungible item.')
  const { itemId, quantity } = recipe.output
  requireRule(Number.isSafeInteger(quantity) && quantity > 0, 'Invalid replenishment output quantity.')
  const inventoryStock = itemCount(state, itemId)
  requireRule(Number.isSafeInteger(inventoryStock) && inventoryStock >= 0, 'Invalid replenishment inventory quantity.')
  let pendingStock = 0
  for (const rewards of Object.values(state.pendingRewards)) {
    const amount = Object.hasOwn(rewards.items, itemId) ? rewards.items[itemId] : 0
    requireRule(Number.isSafeInteger(amount) && amount >= 0 && Number.isSafeInteger(pendingStock + amount),
      'Invalid replenishment pending quantity.')
    pendingStock += amount
  }
  const countedStock = inventoryStock + pendingStock
  requireRule(Number.isSafeInteger(countedStock), 'Replenishment stock exceeds safe quantity limits.')
  const cycles = Math.ceil(Math.max(0, desiredStock - countedStock) / quantity)
  const expectedOutput = cycles * quantity
  requireRule(boundedCount(cycles) && Number.isSafeInteger(expectedOutput) && Number.isSafeInteger(countedStock + expectedOutput),
    'This replenishment batch exceeds safe quantity limits.')
  return { recipeId, itemId, desiredStock, inventoryStock, pendingStock, countedStock, cycles, expectedOutput }
}

/** Cycle progress is deliberately excluded; changed configured work needs a new confirmation. */
export function productionWorkSnapshot(state: PlayerView, workerId: string): string {
  const activity = state.activities[workerId]
  return productionIntentSnapshot(activity ? { order: activity.order, queue: activity.queue } : null)
}

function batchPlan(batch: ReplenishmentBatch): ProductionPlan {
  return { name: 'Replenishment', orders: [{ kind: 'craft', recipeId: batch.recipeId, count: batch.cycles }] }
}

function ownedWorker(state: PlayerView, workerId: string): void {
  requireRule(typeof workerId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(workerId), 'Choose a worker explicitly.')
  if (workerId !== TENDER_ID) getBud(state, workerId)
}

function prepareQueuedBatch(state: PlayerView, batch: ReplenishmentBatch, workerId: string): Activity {
  const candidate = structuredClone(state)
  queueActivity(candidate, workerId, batchPlan(batch).orders[0])
  return candidate.activities[workerId]
}

function previewBatch(state: PlayerView, recipeId: string, workerId: string, desiredStock: number, placement: 'replace' | 'queue'): {
  batch?: ReplenishmentBatch; activity?: Activity; error?: string
} {
  let batch: ReplenishmentBatch | undefined
  try {
    batch = calculateReplenishment(state, recipeId, desiredStock)
    ownedWorker(state, workerId)
    return { batch, ...(batch.cycles > 0 ? { activity: placement === 'queue' ? prepareQueuedBatch(state, batch, workerId)
      : prepareProductionPlan(state, batchPlan(batch), workerId, state.lastAt).activity } : {}) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { batch, error: error.message }
  }
}

export function replenishmentPreview(state: PlayerView, recipeId: string, workerId: string, desiredStock: number) {
  return previewBatch(state, recipeId, workerId, desiredStock, 'replace')
}

export function queuedReplenishmentPreview(state: PlayerView, recipeId: string, workerId: string, desiredStock: number) {
  return previewBatch(state, recipeId, workerId, desiredStock, 'queue')
}

function confirmedBatch(state: PlayerView, command: Extract<GameCommand, { type: 'replenishProduction' | 'queueReplenishment' }>): ReplenishmentBatch {
  const batch = calculateReplenishment(state, command.recipeId, command.desiredStock)
  ownedWorker(state, command.workerId)
  requireRule(boundedCount(command.expectedCycles), 'Invalid confirmed replenishment quantity.')
  requireRule(typeof command.expectedWork === 'string' && command.expectedWork.length >= 1 && command.expectedWork.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid confirmed work snapshot.')
  let expectedWork: string
  try { expectedWork = productionIntentSnapshot(JSON.parse(command.expectedWork)) }
  catch { throw new RuleError('Invalid confirmed work snapshot.') }
  // A target met during reconciliation safely keeps all existing work, even if an earlier preview needed a batch.
  if (batch.cycles > 0) requireRule(batch.cycles === command.expectedCycles && productionWorkSnapshot(state, command.workerId) === expectedWork,
    'Stock or configured work changed. Refresh the replenishment preview and confirm again.')
  return batch
}

/** Called after ordinary command-time reconciliation. No condition is stored in the resulting activity. */
export function replenishProduction(state: GameState, command: Extract<GameCommand, { type: 'replenishProduction' }>, at: number): string {
  const batch = confirmedBatch(state, command)
  if (batch.cycles === 0) return 'Stock already satisfies the requested quantity. Current work was kept.'
  const next = prepareProductionPlan(state, batchPlan(batch), command.workerId, at)
  state.activities[command.workerId] = next.activity
  state.zoneId = next.zoneId
  return `Fixed replenishment batch started: ${batch.cycles} cycles, ${batch.expectedOutput} output${next.activity.status === 'blocked' ? '; waiting for ordinary production requirements' : ''}.`
}

/** Append only after ordinary admission succeeds, preserving the authoritative current activity. */
export function queueReplenishment(state: GameState, command: Extract<GameCommand, { type: 'queueReplenishment' }>): string {
  const batch = confirmedBatch(state, command)
  if (batch.cycles === 0) return 'Stock already satisfies the requested quantity. Current work was kept.'
  const next = prepareQueuedBatch(state, batch, command.workerId)
  state.activities[command.workerId].queue = next.queue
  return `Fixed replenishment batch queued: ${batch.cycles} cycles, ${batch.expectedOutput} output. Current work and existing queued orders are kept.`
}
