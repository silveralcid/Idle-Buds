import { describe, expect, it } from 'vitest'
import { CHALLENGES } from '../../src/data/catalog.ts'
import { fightWaves } from '../../src/game/challenges.ts'
import { battleRoster, resolveBattle } from '../../src/game/index.ts'
import type { BattleTeam, BattleUnit } from '../../src/game/types.ts'

const unit = (id: string, attack: number, health: number): BattleUnit => ({ id, name: id, attack, health })
const team = (buds: BattleUnit[], attack: number, health: number, stance?: 'command' | 'champion'): BattleTeam => ({
  buds, commander: { ...unit('tender', attack, health), ...(stance ? { stance } : {}) },
})
const unstanced = (entry: BattleUnit) => { const { stance: _stance, ...rest } = entry as BattleUnit & { stance?: string }; return rest }
const squad = () => [unit('a', 3, 9), unit('b', 5, 6), unit('c', 2, 12)]

describe('Tender stance', () => {
  it('command stance matches a team with no stance field, in results and events', () => {
    for (const [index, buds] of [squad(), squad().slice(0, 1), []].entries()) {
      const plain = team(buds, 12, 30)
      const command = team(buds, 12, 30, 'command')
      const foe = team([unit('x', 4, 10), unit('y', 3, 8)], 9, 24)
      for (const seed of ['s1', 's2', 's3', 's4']) {
        const tag = `${seed}-${index}`
        expect(resolveBattle(command, foe, tag).events).toEqual(resolveBattle(plain, foe, tag).events)
        const a = resolveBattle(foe, command, tag), b = resolveBattle(foe, plain, tag)
        expect({ ...a, initial: undefined }).toEqual({ ...b, initial: undefined })
      }
      expect(battleRoster(command, 'left', 2).map(unstanced)).toEqual(battleRoster(plain, 'left', 2))
    }
  })

  it('command stance matches no stance through the challenge waves, for every challenge', () => {
    for (const [id, challenge] of Object.entries(CHALLENGES)) {
      for (const [attack, health] of [[12, 30], [40, 90], [150, 400]]) {
        const buds = [unit('a', Math.ceil(attack / 3), Math.ceil(health / 2)), unit('b', Math.ceil(attack / 2), Math.ceil(health / 3)), unit('c', Math.ceil(attack / 4), health)]
        for (const seed of ['w1', 'w2', 'w3']) {
          const run = (team: BattleTeam) => { let wave = 0; return fightWaves(team, challenge, () => `${id}-${seed}-${wave++}`) }
          const command = run(team(buds, attack, health, 'command')), plain = run(team(buds, attack, health))
          expect(command.length).toBeGreaterThan(0)
          // The recorded initial roster echoes the commander's stance field; everything fought must match.
          expect(command.map((wave) => ({ ...wave, initial: undefined }))).toEqual(plain.map((wave) => ({ ...wave, initial: undefined })))
        }
      }
    }
  })

  it('champion keeps full Tender stats and gives the Buds no aura', () => {
    const champion = team(squad(), 12, 30, 'champion')
    expect(battleRoster(champion, 'left', 2).map((entry) => [entry.id, entry.attack, entry.health]))
      .toEqual([['left:a', 3, 9], ['left:b', 5, 6], ['left:c', 2, 12], ['left:tender', 12, 30]])
    for (let index = 0; index < 10; index += 1) {
      const result = resolveBattle(champion, team([unit('x', 4, 10)], 9, 24), `champ-${index}`)
      expect(result.events.some((event) => event.effect === 'Command' && event.actor?.startsWith('left:'))).toBe(false)
    }
    // Command stance still emits the aura for the same team.
    expect(resolveBattle(team(squad(), 12, 30), team([], 9, 24), 'cmd').events.some((event) => event.effect === 'Command')).toBe(true)
  })

  it('applies the share override with a floor of one', () => {
    const champion = team(squad(), 12, 30, 'champion')
    expect(battleRoster(champion, 'left', 2, 0.15, 0.5).at(-1)).toMatchObject({ attack: 6, health: 15 })
    expect(battleRoster(team(squad(), 1, 1, 'champion'), 'left', 2, 0.15, 0.1).at(-1)).toMatchObject({ attack: 1, health: 1 })
    const foe = team([unit('x', 4, 10)], 9, 24)
    const full = resolveBattle(champion, foe, 'share')
    const half = resolveBattle(champion, foe, 'share', { championShare: 0.5 })
    expect(half.events).not.toEqual(full.events)
    expect(resolveBattle(champion, foe, 'share', { championShare: 1 })).toEqual(full)
  })

  it('leaves a solo Tender unchanged in either stance', () => {
    const foe = team([unit('x', 4, 10)], 9, 24)
    const solo = team([], 12, 30)
    const champion = team([], 12, 30, 'champion')
    expect(battleRoster(champion, 'left', 2).map(unstanced)).toEqual(battleRoster(solo, 'left', 2))
    expect(resolveBattle(champion, foe, 'solo', { championShare: 0.5 }).events).toEqual(resolveBattle(solo, foe, 'solo').events)
  })

  it('rejects invalid shares', () => {
    const a = team(squad(), 12, 30, 'champion')
    for (const championShare of [0, -0.5, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => resolveBattle(a, a, 'bad', { championShare })).toThrow('Invalid champion share.')
    }
  })
})
