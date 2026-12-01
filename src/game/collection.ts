import type { GameState, PlayerView, SpeciesRecord } from './types.ts'

export type SpeciesEvent = 'caught' | 'hatched' | 'received'

/** The one owner of the discovery log. Records are created once and only ever incremented. */
export function recordSpecies(state: Pick<PlayerView, 'speciesLog'>, speciesId: string, kind: SpeciesEvent, at: number): void {
  const record = Object.hasOwn(state.speciesLog, speciesId)
    ? state.speciesLog[speciesId]
    : (state.speciesLog[speciesId] = { caught: 0, hatched: 0, received: 0, firstAt: at })
  record[kind] += 1
}

/**
 * Save v3 -> v4. Seeds a record for each owned species and counts known wild captures (wild eggs).
 * Other history is not recoverable. Existing records are kept, so running it again changes nothing.
 */
export function seedSpeciesLog(state: GameState): void {
  state.speciesLog ??= {}
  const seed = (speciesId: string): SpeciesRecord => Object.hasOwn(state.speciesLog, speciesId)
    ? state.speciesLog[speciesId]
    : (state.speciesLog[speciesId] = { caught: 0, hatched: 0, received: 0, firstAt: state.lastAt, migrated: true })
  for (const bud of state.buds) seed(bud.speciesId)
  for (const egg of state.eggs) if (egg.source === 'wild') seed(egg.speciesId).caught += 1
}
