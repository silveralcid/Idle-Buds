import { getBud, orderSkill, queueActivity, startActivity } from './activities.ts'
import { MAX_PRODUCTION_SETUPS, MAX_SETUP_WORKERS, PRODUCTION_INTENT_SNAPSHOT_MAX, PRODUCTION_PLAN_NAME_MAX, requireRule, RuleError, TENDER_ID } from './limits.ts'
import { assertProductionApplicationUnchanged, assertProductionIntentUnchanged, captureProductionPlan, productionIntentSnapshot, validateAuthoredProductionPlan, validateProductionPlan } from './production-plans.ts'
import { assertSavedDeletionUnchanged, savedDeletionSnapshot } from './saved-deletion.ts'
import type { Activity, GameState, PlayerView, ProductionSetup } from './types.ts'

const identifier = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)

function slotIndex(slot: number): number {
  requireRule(Number.isInteger(slot) && slot >= 0 && slot < MAX_PRODUCTION_SETUPS, 'Choose a production setup slot from 1 to 3.')
  return slot
}

function setupName(name: string): string {
  const trimmed = name.trim()
  requireRule(trimmed.length >= 1 && trimmed.length <= PRODUCTION_PLAN_NAME_MAX && !/[\p{Cc}\p{Cf}]/u.test(trimmed),
    `Production setup names are 1 to ${PRODUCTION_PLAN_NAME_MAX} printable characters.`)
  return trimmed
}

function mapping(state: PlayerView, workerIds: readonly string[], expected?: number): void {
  requireRule(Array.isArray(workerIds) && workerIds.length >= 1 && workerIds.length <= MAX_SETUP_WORKERS
    && Array.from(workerIds).every(identifier), 'Choose 1 to 4 workers for this setup.')
  requireRule(expected === undefined || workerIds.length === expected, 'Choose one worker for every saved setup entry.')
  requireRule(new Set(workerIds).size === workerIds.length, 'Each setup entry needs a different worker.')
  for (const workerId of workerIds) if (workerId !== TENDER_ID) getBud(state, workerId)
}

/** Validate stored intent even after content or ownership changed. Current ownership is checked on the explicit mapping. */
function validateSetup(value: unknown): asserts value is ProductionSetup {
  requireRule(value && typeof value === 'object' && !Array.isArray(value), 'Invalid saved production setup.')
  const setup = value as Record<string, unknown>
  requireRule(Reflect.ownKeys(setup).every(key => key === 'name' || key === 'workers') && typeof setup.name === 'string', 'Invalid saved production setup.')
  setupName(setup.name)
  requireRule(Array.isArray(setup.workers) && setup.workers.length >= 1 && setup.workers.length <= MAX_SETUP_WORKERS, 'A production setup needs 1 to 4 workers.')
  const ids = new Set<string>()
  for (const entry of setup.workers) {
    requireRule(entry && typeof entry === 'object' && !Array.isArray(entry)
      && Reflect.ownKeys(entry).every(key => key === 'workerId' || key === 'orders')
      && identifier(entry.workerId) && !ids.has(entry.workerId), 'Invalid saved production setup worker.')
    ids.add(entry.workerId)
    validateProductionPlan({ name: setup.name, orders: entry.orders })
  }
}

function saved(state: PlayerView, slot: number): ProductionSetup {
  const setup = state.productionSetups?.[slotIndex(slot)]
  requireRule(setup, 'This production setup slot is empty.')
  validateSetup(setup)
  return setup
}

/** Safe inspection for older or retired saved references; deletion and replacement remain available. */
export function inspectProductionSetup(state: PlayerView, slot: number): { setup?: ProductionSetup; error?: string } {
  try { return { setup: saved(state, slot) } }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

function capture(state: PlayerView, name: string, workerIds: readonly string[]): ProductionSetup {
  mapping(state, workerIds)
  const trimmed = setupName(name)
  return { name: trimmed, workers: workerIds.map((workerId, index) => {
    try { return { workerId, orders: captureProductionPlan(state, workerId, trimmed).orders } }
    catch (error) {
      if (!(error instanceof RuleError)) throw error
      throw new RuleError(`Worker ${index + 1}: ${error.message}`)
    }
  }) }
}

function store(state: GameState, slot: number, setup: ProductionSetup | null): void {
  const setups = state.productionSetups ?? []
  while (setups.length < MAX_PRODUCTION_SETUPS) setups.push(null)
  setups[slot] = setup
  while (setups.length && setups.at(-1) === null) setups.pop()
  if (setups.length) state.productionSetups = setups
  else delete state.productionSetups
}

export function saveProductionSetup(state: GameState, slot: number, name: string, workerIds: string[]): string {
  slotIndex(slot)
  const setup = capture(state, name, workerIds)
  store(state, slot, setup)
  return `Production setup ${setup.name} saved.`
}

function validateAuthoredSetup(state: PlayerView, setup: ProductionSetup): void {
  validateSetup(setup)
  mapping(state, setup.workers.map(entry => entry.workerId))
  for (const entry of setup.workers) validateAuthoredProductionPlan({ name: setup.name, orders: entry.orders })
}

export function authorProductionSetupReason(state: PlayerView, setup: ProductionSetup): string | undefined {
  try { validateAuthoredSetup(state, setup); return undefined }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return error.message
  }
}

export function authorProductionSetup(state: GameState, slot: number, setup: ProductionSetup, expected: string): string {
  slotIndex(slot)
  validateAuthoredSetup(state, setup)
  assertProductionIntentUnchanged(state.productionSetups?.[slot], expected)
  const next = structuredClone(setup)
  next.name = setupName(next.name)
  store(state, slot, next)
  return `Production setup ${next.name} saved. Live work continues unchanged.`
}

export function renameProductionSetup(state: GameState, slot: number, name: string): string {
  const setup = saved(state, slot)
  setup.name = setupName(name)
  return `Production setup renamed to ${setup.name}.`
}

export function productionSetupDeletionSnapshot(state: PlayerView, slot: number): string {
  return savedDeletionSnapshot('clearProductionSetup', slotIndex(slot), state.productionSetups?.[slot])
}

export function clearProductionSetup(state: GameState, slot: number, expected?: string): string {
  // A malformed or retired setup must remain deletable without affecting live work.
  const setup = state.productionSetups?.[slotIndex(slot)]
  assertSavedDeletionUnchanged('clearProductionSetup', slot, setup, expected)
  requireRule(setup, 'This production setup slot is empty.')
  store(state, slot, null)
  return 'Production setup deleted.'
}

interface PreparedSetup { activities: Record<string, Activity>; zoneId: PlayerView['zoneId'] }

/** Rehearse all manual assignments on one private copy. Only selected workers can be replaced. */
function prepare(state: PlayerView, setup: ProductionSetup, workerIds: string[], at: number): PreparedSetup {
  validateSetup(setup)
  mapping(state, workerIds, setup.workers.length)
  const skills = new Set<string>()
  for (const [index, workerId] of workerIds.entries()) {
    if (workerId === TENDER_ID) continue
    const skill = orderSkill(setup.workers[index].orders[0])!
    requireRule(!skills.has(skill), 'Choose only one Bud per production skill in a setup.')
    skills.add(skill)
  }
  const candidate = structuredClone(state)
  // Free only selected assignments on the copy, allowing explicit skill swaps independent of entry order.
  for (const workerId of workerIds) delete candidate.activities[workerId]
  const untouched = Object.keys(candidate.activities)
  for (const [index, workerId] of workerIds.entries()) {
    const [first, ...queue] = structuredClone(setup.workers[index].orders)
    try {
      startActivity(candidate, workerId, first, at)
      requireRule(untouched.every(id => Object.hasOwn(candidate.activities, id)),
        'Another Bud outside this setup is assigned to this skill. Stop that assignment or include its worker explicitly.')
      for (const order of queue) queueActivity(candidate, workerId, order)
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      throw new RuleError(`Worker ${index + 1}: ${error.message}`)
    }
  }
  requireRule(workerIds.every(id => Object.hasOwn(candidate.activities, id)), 'A setup worker conflicts with another assignment.')
  return { activities: Object.fromEntries(workerIds.map(id => [id, candidate.activities[id]])), zoneId: candidate.zoneId }
}

export function productionSetupPreview(state: PlayerView, slot: number, workerIds: string[]): { activities?: Record<string, Activity>; error?: string } {
  try { return { activities: prepare(state, saved(state, slot), workerIds, state.lastAt).activities } }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

export function draftProductionSetupPreview(state: PlayerView, setup: ProductionSetup, workerIds: string[]): { activities?: Record<string, Activity>; error?: string } {
  try {
    validateAuthoredSetup(state, setup)
    return { activities: prepare(state, setup, workerIds, state.lastAt).activities }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { error: error.message }
  }
}

export function productionSetupSaveReason(state: PlayerView, workerIds: string[]): string | undefined {
  try { capture(state, 'Setup', workerIds); return undefined }
  catch (error) {
    if (!(error instanceof RuleError)) throw error
    return error.message
  }
}

/** Bind every explicit mapping and configured prefix, never ordinary elapsed cycle progress. */
export function productionSetupQueueSnapshot(state: PlayerView, slot: number, workerIds: readonly string[]): string {
  return productionIntentSnapshot({ slot, workerIds, setup: state.productionSetups?.[slot] ?? null,
    work: workerIds.map(workerId => {
      const activity = state.activities[workerId]
      return activity ? { order: activity.order, queue: activity.queue } : null
    }) })
}

/** Preserve source-entry order and explicit mapping while ignoring ordinary progress and holds. */
export function productionSetupApplySnapshot(state: PlayerView, slot: number, workerIds: readonly string[]): string {
  return productionIntentSnapshot({ type: 'applyProductionSetup', slot, workerIds, setup: state.productionSetups?.[slot] ?? null,
    work: workerIds.map(workerId => {
      const activity = state.activities[workerId]
      return activity ? { order: activity.order, queue: activity.queue } : null
    }) })
}

/** Source and mapping are already validated. Rehearse all additions before exposing any result. */
function prepareQueuedSetup(state: PlayerView, setup: ProductionSetup, workerIds: readonly string[]): Record<string, Activity> {
  const candidate = structuredClone(state)
  for (const [index, workerId] of workerIds.entries()) {
    try {
      for (const order of structuredClone(setup.workers[index].orders)) queueActivity(candidate, workerId, order)
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      throw new RuleError(`Worker ${index + 1}: ${error.message}`)
    }
  }
  return Object.fromEntries(workerIds.map(workerId => [workerId, candidate.activities[workerId]]))
}

export function productionSetupQueuePreview(state: PlayerView, slot: number, workerIds: readonly string[]): {
  setup?: ProductionSetup; activities?: Record<string, Activity>; expected?: string; error?: string
} {
  let setup: ProductionSetup | undefined
  try {
    setup = structuredClone(saved(state, slot))
    mapping(state, workerIds, setup.workers.length)
    return { setup, activities: prepareQueuedSetup(state, setup, workerIds), expected: productionSetupQueueSnapshot(state, slot, workerIds) }
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    return { ...(setup && { setup }), error: error.message }
  }
}

/** Reconciliation precedes this command; only selected queue arrays change after whole-setup admission. */
export function queueProductionSetup(state: GameState, slot: number, workerIds: readonly string[], expected: string): string {
  const setup = saved(state, slot)
  mapping(state, workerIds, setup.workers.length)
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= PRODUCTION_INTENT_SNAPSHOT_MAX,
    'Invalid saved setup queue confirmation.')
  let snapshot: string
  try { snapshot = productionIntentSnapshot(JSON.parse(expected)) }
  catch { throw new RuleError('Invalid saved setup queue confirmation.') }
  requireRule(snapshot === productionSetupQueueSnapshot(state, slot, workerIds),
    'This saved setup or configured work changed. Refresh the queue preview and confirm again.')
  const next = prepareQueuedSetup(state, setup, workerIds)
  for (const workerId of workerIds) state.activities[workerId].queue = next[workerId].queue
  return `Production setup ${setup.name} queued for ${workerIds.length} ${workerIds.length === 1 ? 'worker' : 'workers'}. Current work and existing queued orders are kept.`
}

/** No live assignments, inventory or pending output change until the entire configuration passes. */
export function applyProductionSetup(state: GameState, slot: number, workerIds: string[], at: number, expected?: string): string {
  assertProductionApplicationUnchanged(productionSetupApplySnapshot(state, slot, workerIds), expected, 'setup')
  const setup = saved(state, slot)
  const next = prepare(state, setup, workerIds, at)
  Object.assign(state.activities, next.activities)
  state.zoneId = next.zoneId
  const waiting = Object.values(next.activities).filter(activity => activity.status === 'blocked').length
  return `Production setup ${setup.name} applied.${waiting ? ` ${waiting} ${waiting === 1 ? 'worker is' : 'workers are'} waiting for inputs or space.` : ''}`
}
