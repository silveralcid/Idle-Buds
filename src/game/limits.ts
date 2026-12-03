export const RULES_VERSION = 2
export const SAVE_VERSION = 4
export const MAX_COINS = 1_000_000_000
export const MAX_BUDS = 100
export const MAX_EGGS = 12
export const MAX_QUEUE = 5
export const MAX_CAPTURE_RULES = 8
export const MAX_PRESETS = 3
export const MAX_PRODUCTION_PLANS = 3
export const MAX_PRODUCTION_SETUPS = 3
export const MAX_PRODUCTION_RESERVES = 8
export const MAX_PRODUCTION_RESERVE = 10_000
/** Current release supports Tender plus at most three Bud workers. */
export const MAX_SETUP_WORKERS = 4
export const PRODUCTION_PLAN_NAME_MAX = 24
/** Bounded selected-slot snapshot for authoring conflict checks, not a save revision. */
export const PRODUCTION_INTENT_SNAPSHOT_MAX = 8_192
export const MAX_JOURNAL = 50
export const PRESET_NAME_MAX = 24
/** Bounded selected-preset snapshot for authoring conflicts, not a save revision. */
export const PRESET_INTENT_SNAPSHOT_MAX = 2_048
export const MAX_ORDER_COUNT = 10_000
export const LEARN_MIN_LEVEL = 2
export const OFFLINE_CAP_MS = 24 * 60 * 60 * 1_000
export const TENDER_ID = 'tender'

export class RuleError extends Error {}

export function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message)
}
