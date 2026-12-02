import { describe, expect, it } from 'vitest'
import { CHALLENGES, SPECIES } from '../../src/data/index.ts'
import { buildFormation } from '../../src/game/battle.ts'
import { fightWaves } from '../../src/game/challenges.ts'
import { challengeScouting } from '../../src/ui/challenge-scout-model.ts'
import { preparedFixture } from '../../tools/fixtures.ts'

describe('challenge opponent scouting', () => {
  it('shows the authored order and independently calculated fixed stats, including rounded outputs', () => {
    // Species base stats multiplied by each authored challenge scale, independently calculated.
    const expected = {
      'bramble-warden': [[['pebbleback', 5, 24], ['pebbleback', 5, 24], ['whispermoth', 5, 21]]],
      'prism-swarm': [
        [['sparkshrew', 3, 12], ['sparkshrew', 3, 12], ['beaconorb', 3, 14]],
        [['sparkshrew', 3, 12], ['latticelark', 2, 15], ['beaconorb', 3, 14]],
      ],
      'tide-leviathan': [[['breakwater', 5, 21], ['chantfin', 5, 18], ['kelpkeeper', 5, 20], ['roothalo', 6, 17]]],
    }
    for (const [id, waves] of Object.entries(expected)) {
      const scout = challengeScouting(id)!
      expect(scout.waves.map(wave => wave.opponents.map(foe => [foe.speciesId, foe.attack, foe.health])), id).toEqual(waves)
      expect(scout.waves.map(wave => wave.number)).toEqual(waves.length === 2 ? [1, 2] : [1])
      for (const wave of scout.waves) {
        expect(wave.opponents.map(foe => foe.position)).toEqual(wave.opponents.length === 4 ? [1, 2, 3, 4] : [1, 2, 3])
        expect(wave.opponents.map(foe => foe.role)).toEqual(wave.opponents.length === 4 ? ['frontline', 'frontline', 'frontline', 'commander'] : ['frontline', 'frontline', 'commander'])
      }
    }
  })

  it('keeps duplicate foes distinct and shows current signature magnitudes, affinities and techniques', () => {
    const bramble = challengeScouting('bramble-warden')!
    expect(bramble.waves[0].opponents[0]).toMatchObject({
      name: 'Pebbleback', affinity: 'Core', technique: 'Guard',
      signature: { id: 'bulwark', name: 'Bulwark', description: 'When it first enters the frontline, it gains 4 Guard.' },
    })
    expect(bramble.waves[0].opponents[2]).toMatchObject({
      affinity: 'Echo', technique: 'Guard',
      signature: { id: 'last-gift', description: 'When defeated, the next unit on its team gains +6 health and heals 6.' },
    })
    const swarm = challengeScouting('prism-swarm')!
    const foes = swarm.waves.flatMap(wave => wave.opponents)
    expect(new Set(foes.map(foe => foe.key)).size).toBe(6)
    expect(foes[0].signature.description).toBe('At the start of battle, every other Bud on its team with the same affinity gains +2 attack.')
    expect(swarm.waves[1].opponents[1]).toMatchObject({ name: 'Latticelark', affinity: 'Bloom', technique: 'Mend', signature: { id: 'second-wind' } })
  })

  it('matches the exact initial foes recorded by the real challenge resolver for every wave', () => {
    const state = preparedFixture('Scout parity', 0, ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram'], 40)
    const before = structuredClone(state)
    for (const challenge of Object.values(CHALLENGES)) {
      const scout = challengeScouting(challenge.id)!
      const fought = fightWaves(buildFormation(state), challenge, () => 'scout-parity')
      expect(fought).toHaveLength(scout.waves.length)
      for (const [index, result] of fought.entries()) {
        const team = result.initial!.right
        expect(scout.waves[index].opponents.map(foe => [foe.speciesId, foe.attack, foe.health, foe.affinity, foe.technique, foe.signature.id]))
          .toEqual([...team.buds, team.commander].map(foe => [foe.speciesId, foe.attack, foe.health, foe.affinity, foe.ability, foe.signature]))
      }
    }
    expect(state).toEqual(before)
  })

  it('does not mutate canonical content or share mutable preview objects between waves or calls', () => {
    const before = structuredClone({ challenges: CHALLENGES, species: SPECIES })
    const scout = challengeScouting('prism-swarm')!
    scout.waves[0].opponents[0].health = 1
    scout.waves[0].opponents[0].signature.description = 'Changed locally'
    expect(scout.waves[1].opponents[0].health).toBe(12)
    expect(scout.waves[1].opponents[0].signature.description).toContain('+2 attack')
    expect(challengeScouting('prism-swarm')!.waves[0].opponents[0].health).toBe(12)
    expect({ challenges: CHALLENGES, species: SPECIES }).toEqual(before)
  })

  it('keeps unknown, retired and inherited object keys unavailable', () => {
    for (const id of ['', 'retired-challenge', 'toString', '__proto__', 'constructor', 'bramble-warden/extra']) {
      expect(challengeScouting(id), id).toBeNull()
    }
  })
})
