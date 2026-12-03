import { SPECIES } from '../data/catalog.ts'
import { captureChance, filterMatches } from '../game/encounters.ts'
import { MAX_BUDS } from '../game/limits.ts'
import { budSlotsUsed, itemCount } from '../game/progression.ts'
import type { CaptureFilter, PlayerView } from '../game/types.ts'

export interface CapturePreview {
  status: 'unknown-species' | 'no-match' | 'skip' | 'full' | 'out-of-stock' | 'ready'
  ruleIndex: number | null
  rule: CaptureFilter | null
  stock: number | null
  /** Current conditional capture chance in percent, without predicting a victory. */
  chance: number | null
  slotsUsed: number
  capacity: number
}

/** Inspect the first matching rule using current state; no encounter or capture is executed. */
export function capturePreview(state: PlayerView, filters: readonly CaptureFilter[], speciesId: string): CapturePreview {
  const empty = { ruleIndex: null, rule: null, stock: null, chance: null, slotsUsed: budSlotsUsed(state), capacity: MAX_BUDS }
  if (!Object.hasOwn(SPECIES, speciesId)) return { ...empty, status: 'unknown-species' }

  const species = SPECIES[speciesId]
  const ruleIndex = filters.findIndex(filter => filterMatches(state, filter, species))
  if (ruleIndex < 0 || !filters[ruleIndex].itemId) return { ...empty, status: 'no-match' }

  const rule = { ...filters[ruleIndex] }
  if (rule.itemId === 'skip') return { ...empty, status: 'skip', ruleIndex, rule }

  const stock = itemCount(state, rule.itemId)
  const chance = captureChance(state, speciesId, rule.itemId)
  const status = empty.slotsUsed >= MAX_BUDS ? 'full' : !stock ? 'out-of-stock' : 'ready'
  return { ...empty, status, ruleIndex, rule, stock, chance }
}
