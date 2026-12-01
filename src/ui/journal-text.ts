import { CHALLENGES, GEAR_DEFINITIONS, ZONES } from '../data/index.ts'
import type { JournalEntry } from '../game/types.ts'
import { speciesName } from './view-model.ts'

export function journalText(entry: JournalEntry): string {
  switch (entry.kind) {
    case 'skill': return `${entry.skill} reached level ${entry.level}.`
    case 'bud-level': return `${speciesName(entry.speciesId)} reached level ${entry.level}.`
    case 'zone': return `${ZONES[entry.zoneId]?.name ?? entry.zoneId} unlocked.`
    case 'species': return `New species recorded: ${speciesName(entry.speciesId)}.`
    case 'hatch': return `An egg hatched: ${speciesName(entry.speciesId)}.`
    case 'challenge': return `${CHALLENGES[entry.challengeId]?.name ?? entry.challengeId} cleared for the first time.`
    case 'gear-max': return `Crafted ${GEAR_DEFINITIONS[entry.gearId]?.name ?? entry.gearId} at its maximum bonus (+${entry.bonus}).`
  }
}
