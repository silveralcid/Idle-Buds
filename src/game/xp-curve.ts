/**
 * Frozen, versioned XP curves. Thresholds are computed once with exact BigInt rational
 * arithmetic so every platform produces identical integer tables (no floating-point drift).
 */
export const MAX_LEVEL = 99
export const MAX_XP = 10_000_000

export type Track = 'tender' | 'bud'
export const TRACK_FACTOR: Readonly<Record<Track, number>> = Object.freeze({ tender: 8, bud: 10 })

export interface XpCurve {
  readonly id: 1 | 2
  /** Levels above the knee grow by `growth`; null means pure quadratic. */
  readonly knee: number | null
  readonly growth: Readonly<{ numerator: bigint; denominator: bigint }>
}

/** Shipped save-version 1 and 2 curve. */
export const XP_CURVE_V1: XpCurve = Object.freeze({ id: 1, knee: null, growth: Object.freeze({ numerator: 1n, denominator: 1n }) })
/** Save-version 3 curve: quadratic to level 10, then compounding by 1.05 per level. */
export const XP_CURVE_V2: XpCurve = Object.freeze({ id: 2, knee: 10, growth: Object.freeze({ numerator: 105n, denominator: 100n }) })

/** Experience needed to reach each level, indexed by level (index 0 is unused; level 1 is 0). */
function buildTable(curve: XpCurve, factor: number): readonly number[] {
  const table = [0, 0]
  for (let level = 2; level <= MAX_LEVEL; level += 1) {
    const base = BigInt(factor * (level - 1) * level)
    if (curve.knee === null || level <= curve.knee) {
      table.push(Number(base))
      continue
    }
    const steps = BigInt(level - curve.knee)
    table.push(Number(base * curve.growth.numerator ** steps / curve.growth.denominator ** steps))
  }
  return Object.freeze(table)
}

const TABLES = new Map<string, readonly number[]>()
for (const curve of [XP_CURVE_V1, XP_CURVE_V2]) {
  for (const factor of Object.values(TRACK_FACTOR)) TABLES.set(`${curve.id}:${factor}`, buildTable(curve, factor))
}

function tableFor(curve: XpCurve, factor: number): readonly number[] {
  const table = TABLES.get(`${curve.id}:${factor}`)
  if (!table) throw new RangeError('Unknown XP curve or track factor.')
  return table
}

export function xpForLevel(level: number, track: Track, curve: XpCurve = XP_CURVE_V2): number {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) throw new RangeError('Level must be an integer from 1 to 99.')
  return tableFor(curve, TRACK_FACTOR[track])[level]
}

export function levelOnCurve(xp: number, factor: number, curve: XpCurve): number {
  const table = tableFor(curve, factor)
  let low = 1
  let high = MAX_LEVEL
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (xp >= table[middle]) low = middle
    else high = middle - 1
  }
  return low
}

export const levelForXp = (xp: number): number => levelOnCurve(xp, TRACK_FACTOR.tender, XP_CURVE_V2)
export const budLevelForXp = (xp: number): number => levelOnCurve(xp, TRACK_FACTOR.bud, XP_CURVE_V2)

/**
 * Re-expresses experience from one curve on another, keeping the level and its fractional
 * progress. A skill raised to `minLevel` starts that level with no partial progress.
 * Never lowers the level; monotonic non-decreasing in `xp`.
 */
export function convertXp(xp: number, factor: number, from: XpCurve, to: XpCurve, minLevel = 1): number {
  const source = tableFor(from, factor)
  const target = tableFor(to, factor)
  const safe = Number.isFinite(xp) ? Math.max(0, Math.trunc(xp)) : 0
  const level = levelOnCurve(safe, factor, from)
  if (level >= MAX_LEVEL) return Math.min(MAX_XP, target[MAX_LEVEL])
  const raised = Math.max(level, minLevel)
  let result: number
  if (raised === level) {
    const sourceRange = BigInt(source[level + 1] - source[level])
    const targetRange = BigInt(target[level + 1] - target[level])
    result = target[level] + Number(BigInt(safe - source[level]) * targetRange / sourceRange)
  } else {
    result = target[Math.min(raised, MAX_LEVEL)]
  }
  return Math.max(0, Math.min(MAX_XP, result))
}
