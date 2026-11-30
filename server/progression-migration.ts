import { convertXp, TRACK_FACTOR, XP_CURVE_V1, XP_CURVE_V2 } from '../src/game/xp-curve.ts'

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>

/**
 * One-way, run once by migrations/003_progression_v3.cjs. Converts every escrowed Bud instance from the
 * v1 curve to the v2 curve with the same function the save migration uses, preserving level and fraction.
 */
export async function convertEscrowedBuds(query: Query): Promise<number> {
  const { rows } = await query(
    `SELECT id, (instance->>'xp')::numeric AS xp FROM market_listings
      WHERE asset_kind = 'bud' AND instance ? 'xp' FOR UPDATE`,
  )
  for (const row of rows) {
    const xp = convertXp(Number(row.xp), TRACK_FACTOR.bud, XP_CURVE_V1, XP_CURVE_V2)
    await query(`UPDATE market_listings SET instance = jsonb_set(instance, '{xp}', to_jsonb($2::bigint)) WHERE id = $1`, [row.id, xp])
  }
  return rows.length
}
