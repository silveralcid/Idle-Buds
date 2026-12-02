import { note } from './journal.ts'
import type { GameState, PlayerView } from './types.ts'

export type SpeciesEvent = 'caught' | 'hatched' | 'received'

/** Current holdings deliberately exclude listed Buds; the permanent log retains their discovery. */
export const ownsSpecies = (state: Pick<PlayerView, 'buds'>, speciesId: string): boolean =>
  state.buds.some((bud) => bud.speciesId === speciesId)

/** Known lifetime discovery, with current holdings as an additional reliable source. */
export const hasDiscoveredSpecies = (state: Pick<PlayerView, 'buds' | 'speciesLog'>, speciesId: string): boolean =>
  Object.hasOwn(state.speciesLog, speciesId) || ownsSpecies(state, speciesId)

/** The one owner of the discovery log. Records are created once and only ever incremented. */
export function recordSpecies(state: Pick<PlayerView, 'speciesLog' | 'journal'>, speciesId: string, kind: SpeciesEvent, at: number): void {
  if (!Object.hasOwn(state.speciesLog, speciesId)) {
    state.speciesLog[speciesId] = { caught: 0, hatched: 0, received: 0, firstAt: at }
    note(state, { at, kind: 'species', speciesId })
  }
  state.speciesLog[speciesId][kind] += 1
}

/**
 * Makes sure an already-owned species is discovered without crediting any event: a zero-count record
 * marked `migrated` (earlier history unknown). An existing record is left untouched.
 */
export function noteOwnedSpecies(state: Pick<PlayerView, 'speciesLog'>, speciesId: string, at: number): void {
  if (!Object.hasOwn(state.speciesLog, speciesId)) state.speciesLog[speciesId] = { caught: 0, hatched: 0, received: 0, firstAt: at, migrated: true }
}

/**
 * Save v3 -> v4: one zero-count migrated record per owned species. Unhatched eggs and Buds escrowed in
 * market listings are not recoverable here; a listed Bud is noted when it returns on cancel. Re-running
 * changes nothing because existing records are kept and no counts are added.
 */
export function seedSpeciesLog(state: GameState): void {
  state.speciesLog ??= {}
  for (const bud of state.buds) noteOwnedSpecies(state, bud.speciesId, state.lastAt)
}
