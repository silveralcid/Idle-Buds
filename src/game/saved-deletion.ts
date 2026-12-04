import { PRESET_INTENT_SNAPSHOT_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX, requireRule, RuleError } from './limits.ts'

type SavedDeletionType = 'clearProductionPlan' | 'clearProductionSetup' | 'clearPreset'

const deletion = {
  clearProductionPlan: { kind: 'plan', maximum: PRODUCTION_INTENT_SNAPSHOT_MAX },
  clearProductionSetup: { kind: 'setup', maximum: PRODUCTION_INTENT_SNAPSHOT_MAX },
  clearPreset: { kind: 'preset', maximum: PRESET_INTENT_SNAPSHOT_MAX },
} as const

/** JSONB may reorder object keys; arrays and every stored value remain significant. */
export function savedIntentSnapshot(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, entry: unknown) => entry && typeof entry === 'object' && !Array.isArray(entry)
    ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : entry)
}

/** Keep raw identity inspectable even when a legacy source exceeds the transport bound. */
export function savedDeletionSnapshot(type: SavedDeletionType, slot: number, source: unknown): string {
  return savedIntentSnapshot({ type, slot, source: source ?? null })
}

/** Omission remains decodable for old receipts, but every new deletion needs its reviewed source. */
export function assertSavedDeletionUnchanged(type: SavedDeletionType, slot: number, source: unknown, expected: string | undefined): void {
  const { kind, maximum } = deletion[type]
  requireRule(expected !== undefined, `Review this saved ${kind} before deleting it.`)
  const invalid = `Invalid saved ${kind} deletion confirmation.`
  requireRule(typeof expected === 'string' && expected.length >= 1 && expected.length <= maximum, invalid)
  let snapshot: string
  try {
    const parsed: unknown = JSON.parse(expected)
    requireRule(parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed), invalid)
    const entry = parsed as Record<string, unknown>
    requireRule(Object.keys(entry).length === 3 && Object.hasOwn(entry, 'type') && Object.hasOwn(entry, 'slot') && Object.hasOwn(entry, 'source'), invalid)
    snapshot = savedIntentSnapshot(entry)
  } catch { throw new RuleError(invalid) }
  requireRule(snapshot === savedDeletionSnapshot(type, slot, source), `This saved ${kind} changed. Review it before deleting.`)
}
