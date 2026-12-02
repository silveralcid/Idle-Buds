import { ABILITIES, CHALLENGES, SPECIES } from '../data/index.ts'
import { challengeFoeTeam } from '../game/challenges.ts'
import type { AbilityId, Affinity, Technique } from '../game/types.ts'
import { abilityDescription } from './ability-view.ts'

export interface ChallengeOpponent {
  key: string
  position: number
  role: 'frontline' | 'commander'
  speciesId: string
  name: string
  attack: number
  health: number
  affinity: Affinity
  technique: Technique
  signature: { id: AbilityId; name: string; description: string }
}

export interface ChallengeScouting {
  id: string
  name: string
  waves: { number: number; opponents: ChallengeOpponent[] }[]
}

/** No player input or simulation: the resolver's authored opposing teams, before combat effects. */
export function challengeScouting(challengeId: string): ChallengeScouting | null {
  if (!Object.hasOwn(CHALLENGES, challengeId)) return null
  const challenge = CHALLENGES[challengeId]
  if (challenge.waves.length === 0 || challenge.waves.some(wave => wave.length === 0 || wave.some(id => !Object.hasOwn(SPECIES, id)))) return null
  return {
    id: challenge.id,
    name: challenge.name,
    waves: challenge.waves.map((wave, waveIndex) => {
      const team = challengeFoeTeam(challenge, wave)
      return {
        number: waveIndex + 1,
        opponents: [...team.buds, team.commander].map((unit, index) => {
          const species = SPECIES[wave[index]]
          return {
            key: `${waveIndex}:${unit.id}`,
            position: index + 1,
            role: index === team.buds.length ? 'commander' : 'frontline',
            speciesId: species.id,
            name: unit.name,
            attack: unit.attack,
            health: unit.health,
            affinity: species.affinity,
            technique: species.ability,
            signature: { id: species.signature, name: ABILITIES[species.signature].name, description: abilityDescription(species.signature) },
          }
        }),
      }
    }),
  }
}
