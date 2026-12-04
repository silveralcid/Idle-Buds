import { z } from 'zod'
import { AFFINITIES, CAPTURE_ITEMS, CHALLENGES, FOOD_DURATION, ITEM_DEFINITIONS, NODES, RECIPES, SPECIES, UPGRADES, ZONES } from '../src/data/catalog.ts'
import { MAX_CAPTURE_RULES, MAX_ORDER_COUNT, MAX_PRESETS, MAX_PRODUCTION_PLANS, MAX_PRODUCTION_SETUPS, MAX_SETUP_WORKERS, MAX_QUEUE, PRESET_NAME_MAX, PRESET_INTENT_SNAPSHOT_MAX, PRODUCTION_PLAN_NAME_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX } from '../src/game/limits.ts'
import { SCENARIOS } from './lab/scenarios.ts'

const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
const defined = (catalog: object) => z.enum(Object.keys(catalog) as [string, ...string[]])
const amount = (maximum: number) => z.number().int().min(1).max(maximum)
const count = amount(MAX_ORDER_COUNT).optional()
const workerId = identifier.optional()
const order = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('gather'), nodeId: defined(NODES), count }),
  z.strictObject({ kind: z.literal('craft'), recipeId: defined(RECIPES), count: amount(MAX_ORDER_COUNT).nullable().optional(), markMaker: z.boolean().optional() }),
  z.strictObject({ kind: z.literal('battle'), zoneId: defined(ZONES), count }),
])
const productionOrder = z.discriminatedUnion('kind', [order.options[0], order.options[1]])
const productionOrders = z.array(productionOrder).min(1).max(MAX_QUEUE + 1)
const productionName = z.string().min(1).max(PRODUCTION_PLAN_NAME_MAX)
const productionPlan = z.strictObject({ name: productionName, orders: productionOrders })
const productionSetup = z.strictObject({ name: productionName,
  workers: z.array(z.strictObject({ workerId: identifier, orders: productionOrders })).min(1).max(MAX_SETUP_WORKERS) })
const intentSnapshot = z.string().min(1).max(PRODUCTION_INTENT_SNAPSHOT_MAX)
const queueActionConfirmation = intentSnapshot.optional().describe(
  'Required for every new queue action: JSON snapshot of workerId, type, index, destination to when moving, and work { order, queue }. Omit only when retrying an original historical command with the same commandId and payload; new commands without confirmation are refused.',
)
const productionApplyConfirmation = intentSnapshot.optional().describe(
  'Required for every new application: JSON snapshot of type, slot, saved plan or setup, explicit workerId or ordered workerIds, and selected current work { order, queue }. Omit only to replay a historical command with the same commandId and exact payload; new commands without confirmation are refused.',
)
const presetApplyConfirmation = z.string().min(1).max(PRESET_INTENT_SNAPSHOT_MAX).optional().describe(
  'Required for every new application: JSON snapshot of type applyPreset, slot, and the reviewed preset { name, budIds, weapon, armor }. Omit only to replay a historical command with the same commandId and exact payload; new commands without confirmation are refused.',
)
const deletionConfirmation = (max: number) => z.string().min(1).max(max).optional().describe(
  'Required for every new deletion: canonical JSON snapshot { type, slot, source } with the clear command type, selected slot, and exact raw reviewed saved source. Use the saved-slot deletion snapshot from current state; source edits or replacement refuse deletion. Omit only to replay a historical command with the same commandId and exact payload.',
)
const formationPreset = z.strictObject({ name: z.string().min(1).max(PRESET_NAME_MAX), budIds: z.array(identifier).max(5),
  weapon: identifier.nullable(), armor: identifier.nullable() })
const finiteCraftOrder = z.strictObject({ kind: z.literal('craft'), recipeId: defined(RECIPES), count: amount(MAX_ORDER_COUNT), markMaker: z.boolean().optional() })
const chainChoices = z.partialRecord(defined(ITEM_DEFINITIONS), defined(RECIPES).nullable()).refine(choices => Object.entries(choices).every(([itemId, recipeId]) => {
  if (recipeId === null) return true
  if (recipeId === undefined) return false
  const output = RECIPES[recipeId].output
  return 'itemId' in output && output.itemId === itemId
}), 'A chosen recipe must produce its mapped material.')
const captureItem = z.enum(['skip', ...Object.keys(CAPTURE_ITEMS)])
const filter = z.discriminatedUnion('condition', [
  z.strictObject({ condition: z.enum(['new', 'undiscovered', 'any']).describe('new: not currently owned; undiscovered: never recorded as discovered; any: all encounters.'), itemId: captureItem }),
  z.strictObject({ condition: z.literal('rarity'), itemId: captureItem, value: z.enum(['Common', 'Uncommon', 'Rare']) }),
  z.strictObject({ condition: z.literal('affinity'), itemId: captureItem, value: z.enum(AFFINITIES) }),
  z.strictObject({ condition: z.literal('species'), itemId: captureItem, value: defined(SPECIES) }),
])
const asset = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('item'), itemId: identifier }),
  z.strictObject({ kind: z.enum(['bud', 'gear']), instanceId: identifier }),
])

/** Descriptive protocol schema; the existing decodeCommand remains the authoritative validator. */
export const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['replenishProduction', 'queueReplenishment']), recipeId: defined(RECIPES), workerId: identifier,
    desiredStock: z.number().int().min(0).max(MAX_ORDER_COUNT), expectedCycles: z.number().int().min(0).max(MAX_ORDER_COUNT), expectedWork: intentSnapshot }),
  z.strictObject({ type: z.enum(['startActivity', 'queueActivity']), order, workerId }),
  z.strictObject({ type: z.literal('removeQueued'), workerId, index: z.number().int().min(0).max(MAX_QUEUE - 1), expected: queueActionConfirmation }),
  z.strictObject({ type: z.literal('moveQueued'), workerId, index: z.number().int().min(0).max(MAX_QUEUE - 1), to: z.number().int().min(0).max(MAX_QUEUE - 1), expected: queueActionConfirmation }),
  z.strictObject({ type: z.literal('editQueuedProductionCount'), workerId: identifier, index: z.number().int().min(0).max(MAX_QUEUE - 1), count: amount(MAX_ORDER_COUNT), expected: intentSnapshot }),
  z.strictObject({ type: z.literal('limitContinuousProduction'), workerId: identifier, count: amount(MAX_ORDER_COUNT), expected: intentSnapshot }),
  z.strictObject({ type: z.literal('extendFiniteProduction'),
    workerId: identifier.refine(value => !Object.hasOwn(Object.prototype, value), 'Choose a worker explicitly.'),
    additionalCount: amount(MAX_ORDER_COUNT), expected: intentSnapshot }),
  z.strictObject({ type: z.enum(['pauseActivity', 'resumeActivity', 'stopActivity']), workerId }),
  z.strictObject({ type: z.enum(['travel', 'unlockZone']), zoneId: defined(ZONES) }),
  z.strictObject({ type: z.literal('buyUpgrade'), upgrade: defined(UPGRADES) }),
  z.strictObject({ type: z.literal('setFormation'), budIds: z.array(identifier).max(5) }),
  z.strictObject({ type: z.literal('equip'), slot: z.enum(['weapon', 'armor']), gearId: identifier.nullable() }),
  z.strictObject({ type: z.literal('setCaptureFilters'), filters: z.array(filter).max(MAX_CAPTURE_RULES) }),
  z.strictObject({ type: z.literal('protectBud'), budId: identifier, protected: z.boolean() }),
  z.strictObject({ type: z.literal('releaseBud'), budId: identifier, confirm: z.literal(true) }),
  z.strictObject({ type: z.literal('condenseBud'), budId: identifier, donorId: identifier, confirm: z.literal(true) }),
  z.strictObject({ type: z.literal('teachBud'), budId: identifier, technique: z.enum(['Guard', 'Strike', 'Mend']) }),
  z.strictObject({ type: z.literal('breed'), primaryId: identifier, secondaryId: identifier, enhanced: z.boolean().optional() }),
  z.strictObject({ type: z.literal('hatch'), eggId: identifier }),
  z.strictObject({ type: z.literal('eat'), itemId: defined(FOOD_DURATION) }),
  z.strictObject({ type: z.enum(['savePreset', 'renamePreset']), slot: z.number().int().min(0).max(MAX_PRESETS - 1), name: z.string().min(1).max(PRESET_NAME_MAX) }),
  z.strictObject({ type: z.literal('authorPreset'), slot: z.number().int().min(0).max(MAX_PRESETS - 1), preset: formationPreset,
    expected: z.string().min(1).max(PRESET_INTENT_SNAPSHOT_MAX) }),
  z.strictObject({ type: z.literal('applyPreset'), slot: z.number().int().min(0).max(MAX_PRESETS - 1), expected: presetApplyConfirmation }),
  z.strictObject({ type: z.literal('clearPreset'), slot: z.number().int().min(0).max(MAX_PRESETS - 1), expected: deletionConfirmation(PRESET_INTENT_SNAPSHOT_MAX) }),
  z.strictObject({ type: z.literal('saveProductionPlan'), slot: z.number().int().min(0).max(MAX_PRODUCTION_PLANS - 1), name: z.string().min(1).max(PRODUCTION_PLAN_NAME_MAX), workerId }),
  z.strictObject({ type: z.literal('authorProductionPlan'), slot: z.number().int().min(0).max(MAX_PRODUCTION_PLANS - 1), plan: productionPlan, expected: intentSnapshot }),
  z.strictObject({ type: z.literal('renameProductionPlan'), slot: z.number().int().min(0).max(MAX_PRODUCTION_PLANS - 1), name: z.string().min(1).max(PRODUCTION_PLAN_NAME_MAX) }),
  z.strictObject({ type: z.literal('applyProductionPlan'), slot: z.number().int().min(0).max(MAX_PRODUCTION_PLANS - 1), workerId, expected: productionApplyConfirmation }),
  z.strictObject({ type: z.literal('queueProductionPlan'), slot: z.number().int().min(0).max(MAX_PRODUCTION_PLANS - 1), workerId: identifier, expected: intentSnapshot }),
  z.strictObject({ type: z.enum(['applyProductionChain', 'queueProductionChain']), workerId: identifier, root: finiteCraftOrder, choices: chainChoices, expected: intentSnapshot }),
  z.strictObject({ type: z.literal('clearProductionPlan'), slot: z.number().int().min(0).max(MAX_PRODUCTION_PLANS - 1), expected: deletionConfirmation(PRODUCTION_INTENT_SNAPSHOT_MAX) }),
  z.strictObject({ type: z.literal('setProductionReserve'), itemId: identifier, floor: z.number().int().min(0).max(10_000) }),
  z.strictObject({ type: z.literal('saveProductionSetup'), slot: z.number().int().min(0).max(MAX_PRODUCTION_SETUPS - 1), name: z.string().min(1).max(PRODUCTION_PLAN_NAME_MAX), workerIds: z.array(identifier).min(1).max(MAX_SETUP_WORKERS) }),
  z.strictObject({ type: z.literal('authorProductionSetup'), slot: z.number().int().min(0).max(MAX_PRODUCTION_SETUPS - 1), setup: productionSetup, expected: intentSnapshot }),
  z.strictObject({ type: z.literal('renameProductionSetup'), slot: z.number().int().min(0).max(MAX_PRODUCTION_SETUPS - 1), name: z.string().min(1).max(PRODUCTION_PLAN_NAME_MAX) }),
  z.strictObject({ type: z.literal('applyProductionSetup'), slot: z.number().int().min(0).max(MAX_PRODUCTION_SETUPS - 1), workerIds: z.array(identifier).min(1).max(MAX_SETUP_WORKERS), expected: productionApplyConfirmation }),
  z.strictObject({ type: z.literal('queueProductionSetup'), slot: z.number().int().min(0).max(MAX_PRODUCTION_SETUPS - 1), workerIds: z.array(identifier).min(1).max(MAX_SETUP_WORKERS), expected: intentSnapshot }),
  z.strictObject({ type: z.literal('clearProductionSetup'), slot: z.number().int().min(0).max(MAX_PRODUCTION_SETUPS - 1), expected: deletionConfirmation(PRODUCTION_INTENT_SNAPSHOT_MAX) }),
  z.strictObject({ type: z.literal('attemptChallenge'), challengeId: defined(CHALLENGES) }),
  z.strictObject({ type: z.literal('setMealPlan'), itemId: defined(FOOD_DURATION).nullable(), reserve: z.number().int().min(0).max(10_000).optional() }),
  z.strictObject({ type: z.literal('market.list'), asset, quantity: amount(1000), unitPrice: amount(1_000_000) }),
  z.strictObject({ type: z.literal('market.order'), itemId: identifier, quantity: amount(1000), unitPrice: amount(1_000_000) }),
  z.strictObject({ type: z.literal('market.fill'), listingId: uuid, quantity: amount(1000) }),
  z.strictObject({ type: z.literal('market.cancel'), listingId: uuid }),
  z.strictObject({ type: z.enum(['store.buy', 'store.sell']), itemId: identifier, quantity: amount(1000) }),
  z.strictObject({ type: z.literal('chat.send'), text: z.string().min(1).max(240) }),
  z.strictObject({ type: z.literal('chat.report'), messageId: uuid, reason: z.string().min(1).max(120) }),
  z.strictObject({ type: z.enum(['social.friend', 'social.unfriend', 'social.block', 'social.unblock', 'social.mute', 'social.unmute']), username: z.string().min(1).max(24) }),
  z.strictObject({ type: z.enum(['clan.create', 'clan.join']), name: z.string().min(1).max(24) }),
  z.strictObject({ type: z.enum(['clan.leave', 'pvp.publish', 'pvp.match']) }),
  z.strictObject({ type: z.literal('clan.contribute'), quantity: amount(40) }),
])

export const playerObserveSchema = z.strictObject({ sections: z.array(z.enum(['player', 'world'])).min(1).max(2).optional() })
export const playerActSchema = z.strictObject({ commandId: uuid.describe('Game command UUID. Preserve this UUID and exact payload for retries; it is independent of the MCP request ID.'), command: commandSchema })
export const runSchema = z.strictObject({
  scenarioId: identifier, seedSetId: identifier.optional(), variant: identifier.optional(),
  limits: z.strictObject({ maxActions: amount(100_000).optional(), maxEvents: amount(1_000_000).optional(),
    maxSimulatedMs: amount(31 * 86_400_000).optional(),
    // The runner still enforces each selected scenario's stricter bound.
    maxWallMs: amount(Math.max(...SCENARIOS.map(scenario => scenario.limits.maxWallMs))).optional() }).optional(),
})
export const reportSchema = z.strictObject({ runId: identifier, section: z.enum(['summary', 'metrics', 'failures', 'manifest']).optional() })
export const replaySchema = z.strictObject({ runId: identifier })
export const toolOutputSchema = z.strictObject({ outcome: z.string(), data: z.record(z.string(), z.unknown()) })
