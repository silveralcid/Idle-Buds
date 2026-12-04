import { AFFINITIES, CAPTURE_ITEMS, CHALLENGES, FOOD_DURATION, ITEM_DEFINITIONS, NODES, RECIPES, SPECIES, UPGRADES, ZONES } from '../data/catalog.ts'
import { MAX_CAPTURE_RULES, MAX_ORDER_COUNT, MAX_PRESETS, MAX_PRODUCTION_PLANS, MAX_PRODUCTION_SETUPS, MAX_SETUP_WORKERS, MAX_QUEUE, PRESET_NAME_MAX, PRESET_INTENT_SNAPSHOT_MAX, PRODUCTION_PLAN_NAME_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule } from './limits.ts'
import type { GameCommand } from './types.ts'

const TECHNIQUES = ['Guard', 'Strike', 'Mend']
const RARITIES = ['Common', 'Uncommon', 'Rare']

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function keys(value: Record<string, unknown>, names: readonly string[]): boolean {
  return Reflect.ownKeys(value).every((key) => typeof key === 'string' && names.includes(key))
}

function id(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
}

function definedId(definitions: object, value: unknown): boolean {
  return id(value) && Object.hasOwn(definitions, value)
}

function optionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean'
}

function order(value: unknown): boolean {
  if (!record(value)) return false
  const { count } = value
  if (count !== undefined && !(count === null && value.kind === 'craft') && !(typeof count === 'number' && Number.isSafeInteger(count) && count >= 1 && count <= MAX_ORDER_COUNT)) return false
  switch (value.kind) {
    case 'gather': return keys(value, ['kind', 'count', 'nodeId']) && definedId(NODES, value.nodeId)
    case 'craft':
      return keys(value, ['kind', 'count', 'recipeId', 'markMaker']) && definedId(RECIPES, value.recipeId) && optionalBoolean(value.markMaker)
    case 'battle': return keys(value, ['kind', 'count', 'zoneId']) && definedId(ZONES, value.zoneId)
    default: return false
  }
}

function position(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < MAX_QUEUE
}

function presetSlot(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < MAX_PRESETS
}

function formationPreset(value: unknown): boolean {
  return record(value) && keys(value, ['name', 'budIds', 'weapon', 'armor'])
    && typeof value.name === 'string' && value.name.length >= 1 && value.name.length <= PRESET_NAME_MAX
    && arrayOf(value.budIds, 5, id) && (value.weapon === null || id(value.weapon)) && (value.armor === null || id(value.armor))
}

function productionPlanSlot(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < MAX_PRODUCTION_PLANS
}

function productionSetupSlot(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < MAX_PRODUCTION_SETUPS
}

function setupWorkers(value: unknown): boolean {
  return arrayOf(value, MAX_SETUP_WORKERS, id) && (value as unknown[]).length > 0
}

function intentSnapshot(value: unknown): boolean {
  return typeof value === 'string' && value.length >= 1 && value.length <= PRODUCTION_INTENT_SNAPSHOT_MAX
}

function replenishmentCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_ORDER_COUNT
}

function productionName(value: unknown): boolean {
  return typeof value === 'string' && value.length >= 1 && value.length <= PRODUCTION_PLAN_NAME_MAX
}

function productionOrders(value: unknown): boolean {
  return arrayOf(value, MAX_QUEUE + 1, entry => record(entry) && entry.kind !== 'battle' && order(entry))
    && (value as unknown[]).length > 0
}

function productionPlan(value: unknown): boolean {
  return record(value) && keys(value, ['name', 'orders']) && productionName(value.name) && productionOrders(value.orders)
}

function productionSetup(value: unknown): boolean {
  return record(value) && keys(value, ['name', 'workers']) && productionName(value.name)
    && arrayOf(value.workers, MAX_SETUP_WORKERS, entry => record(entry) && keys(entry, ['workerId', 'orders'])
      && id(entry.workerId) && productionOrders(entry.orders)) && (value.workers as unknown[]).length > 0
}

function chainChoices(value: unknown): boolean {
  return record(value) && Reflect.ownKeys(value).every(itemId => {
    if (typeof itemId !== 'string' || !definedId(ITEM_DEFINITIONS, itemId)) return false
    const recipeId = value[itemId]
    if (recipeId === null) return true
    if (!definedId(RECIPES, recipeId)) return false
    const output = RECIPES[recipeId as string].output
    return 'itemId' in output && output.itemId === itemId
  })
}

function captureFilter(value: unknown): boolean {
  if (!record(value) || !keys(value, ['condition', 'itemId', 'value'])) return false
  if (value.itemId !== 'skip' && !definedId(CAPTURE_ITEMS, value.itemId)) return false
  switch (value.condition) {
    case 'new':
    case 'undiscovered':
    case 'any': return value.value === undefined
    case 'rarity': return RARITIES.some((rarity) => rarity === value.value)
    case 'affinity': return AFFINITIES.some((affinity) => affinity === value.value)
    case 'species': return definedId(SPECIES, value.value)
    default: return false
  }
}

function arrayOf(value: unknown, limit: number, validate: (entry: unknown) => boolean): boolean {
  return Array.isArray(value) && value.length <= limit && Array.from(value).every(validate)
}

function command(value: Record<string, unknown>): boolean {
  const matches = (...fields: string[]) => keys(value, ['type', ...fields])
  const worker = value.workerId === undefined || id(value.workerId)
  switch (value.type) {
    case 'queueReplenishment':
    case 'replenishProduction': return matches('recipeId', 'workerId', 'desiredStock', 'expectedCycles', 'expectedWork')
      && definedId(RECIPES, value.recipeId) && id(value.workerId) && replenishmentCount(value.desiredStock)
      && replenishmentCount(value.expectedCycles) && intentSnapshot(value.expectedWork)
    case 'startActivity':
    case 'queueActivity': return matches('order', 'workerId') && worker && order(value.order)
    // Legacy payloads must reach receipt lookup; execution requires a bounded matching confirmation.
    case 'removeQueued': return matches('workerId', 'index', 'expected') && worker && position(value.index)
      && (value.expected === undefined || intentSnapshot(value.expected))
    case 'moveQueued': return matches('workerId', 'index', 'to', 'expected') && worker && position(value.index) && position(value.to)
      && (value.expected === undefined || intentSnapshot(value.expected))
    case 'editQueuedProductionCount': return matches('workerId', 'index', 'count', 'expected') && id(value.workerId) && position(value.index)
      && typeof value.count === 'number' && Number.isSafeInteger(value.count) && value.count >= 1 && value.count <= MAX_ORDER_COUNT && intentSnapshot(value.expected)
    case 'limitContinuousProduction': return matches('workerId', 'count', 'expected') && id(value.workerId)
      && typeof value.count === 'number' && Number.isSafeInteger(value.count) && value.count >= 1 && value.count <= MAX_ORDER_COUNT && intentSnapshot(value.expected)
    case 'extendFiniteProduction': return matches('workerId', 'additionalCount', 'expected') && id(value.workerId)
      && !Object.hasOwn(Object.prototype, value.workerId) && typeof value.additionalCount === 'number'
      && Number.isSafeInteger(value.additionalCount) && value.additionalCount >= 1 && value.additionalCount <= MAX_ORDER_COUNT && intentSnapshot(value.expected)
    case 'pauseActivity':
    case 'resumeActivity':
    case 'stopActivity': return matches('workerId') && worker
    case 'travel':
    case 'unlockZone': return matches('zoneId') && definedId(ZONES, value.zoneId)
    case 'buyUpgrade': return matches('upgrade') && definedId(UPGRADES, value.upgrade)
    case 'setFormation': return matches('budIds') && arrayOf(value.budIds, 5, id)
    case 'equip':
      return matches('slot', 'gearId') && (value.slot === 'weapon' || value.slot === 'armor') && (value.gearId === null || id(value.gearId))
    case 'setCaptureFilters': return matches('filters') && arrayOf(value.filters, MAX_CAPTURE_RULES, captureFilter)
    case 'protectBud': return matches('budId', 'protected') && id(value.budId) && typeof value.protected === 'boolean'
    case 'releaseBud': return matches('budId', 'confirm') && id(value.budId) && value.confirm === true
    case 'condenseBud': return matches('budId', 'donorId', 'confirm') && id(value.budId) && id(value.donorId) && value.confirm === true
    case 'teachBud':
      return matches('budId', 'technique') && id(value.budId) && TECHNIQUES.some((technique) => technique === value.technique)
    case 'breed': return matches('primaryId', 'secondaryId', 'enhanced') && id(value.primaryId) && id(value.secondaryId) && optionalBoolean(value.enhanced)
    case 'hatch': return matches('eggId') && id(value.eggId)
    case 'setMealPlan':
      return matches('itemId', 'reserve') && (value.itemId === null || definedId(FOOD_DURATION, value.itemId))
        && (value.reserve === undefined || (typeof value.reserve === 'number' && Number.isSafeInteger(value.reserve) && value.reserve >= 0 && value.reserve <= 10_000))
    case 'eat': return matches('itemId') && definedId(FOOD_DURATION, value.itemId)
    case 'savePreset':
    case 'renamePreset': return matches('slot', 'name') && presetSlot(value.slot) && typeof value.name === 'string' && value.name.length >= 1 && value.name.length <= PRESET_NAME_MAX
    case 'authorPreset': return matches('slot', 'preset', 'expected') && presetSlot(value.slot) && formationPreset(value.preset)
      && typeof value.expected === 'string' && value.expected.length >= 1 && value.expected.length <= PRESET_INTENT_SNAPSHOT_MAX
    case 'attemptChallenge': return matches('challengeId') && definedId(CHALLENGES, value.challengeId)
    // Preserve legacy decoding for receipt lookup; every new execution requires confirmation.
    case 'applyPreset': return matches('slot', 'expected') && presetSlot(value.slot)
      && (value.expected === undefined || (typeof value.expected === 'string' && value.expected.length >= 1 && value.expected.length <= PRESET_INTENT_SNAPSHOT_MAX))
    case 'clearPreset': return matches('slot', 'expected') && presetSlot(value.slot)
      && (value.expected === undefined || (typeof value.expected === 'string' && value.expected.length >= 1 && value.expected.length <= PRESET_INTENT_SNAPSHOT_MAX))
    case 'saveProductionPlan': return matches('slot', 'name', 'workerId') && worker && productionPlanSlot(value.slot)
      && typeof value.name === 'string' && value.name.length >= 1 && value.name.length <= PRODUCTION_PLAN_NAME_MAX
    case 'authorProductionPlan': return matches('slot', 'plan', 'expected') && productionPlanSlot(value.slot)
      && productionPlan(value.plan) && intentSnapshot(value.expected)
    case 'renameProductionPlan': return matches('slot', 'name') && productionPlanSlot(value.slot)
      && typeof value.name === 'string' && value.name.length >= 1 && value.name.length <= PRODUCTION_PLAN_NAME_MAX
    case 'applyProductionPlan': return matches('slot', 'workerId', 'expected') && worker && productionPlanSlot(value.slot)
      && (value.expected === undefined || intentSnapshot(value.expected))
    case 'queueProductionPlan': return matches('slot', 'workerId', 'expected') && productionPlanSlot(value.slot)
      && id(value.workerId) && intentSnapshot(value.expected)
    case 'queueProductionChain':
    case 'applyProductionChain': return matches('workerId', 'root', 'choices', 'expected') && id(value.workerId)
      && record(value.root) && value.root.kind === 'craft' && typeof value.root.count === 'number' && order(value.root)
      && chainChoices(value.choices) && intentSnapshot(value.expected)
    case 'clearProductionPlan': return matches('slot', 'expected') && productionPlanSlot(value.slot)
      && (value.expected === undefined || intentSnapshot(value.expected))
    case 'setProductionReserve': return matches('itemId', 'floor') && id(value.itemId)
      && typeof value.floor === 'number' && Number.isSafeInteger(value.floor) && value.floor >= 0 && value.floor <= 10_000
    case 'saveProductionSetup': return matches('slot', 'name', 'workerIds') && setupWorkers(value.workerIds) && productionSetupSlot(value.slot)
      && typeof value.name === 'string' && value.name.length >= 1 && value.name.length <= PRODUCTION_PLAN_NAME_MAX
    case 'authorProductionSetup': return matches('slot', 'setup', 'expected') && productionSetupSlot(value.slot)
      && productionSetup(value.setup) && intentSnapshot(value.expected)
    case 'renameProductionSetup': return matches('slot', 'name') && productionSetupSlot(value.slot)
      && typeof value.name === 'string' && value.name.length >= 1 && value.name.length <= PRODUCTION_PLAN_NAME_MAX
    case 'applyProductionSetup': return matches('slot', 'workerIds', 'expected') && setupWorkers(value.workerIds) && productionSetupSlot(value.slot)
      && (value.expected === undefined || intentSnapshot(value.expected))
    case 'queueProductionSetup': return matches('slot', 'workerIds', 'expected') && setupWorkers(value.workerIds)
      && productionSetupSlot(value.slot) && intentSnapshot(value.expected)
    case 'clearProductionSetup': return matches('slot', 'expected') && productionSetupSlot(value.slot)
      && (value.expected === undefined || intentSnapshot(value.expected))
    default: return false
  }
}

export function assertGameCommand(value: unknown): asserts value is GameCommand {
  requireRule(record(value) && command(value), 'Invalid game command.')
}
