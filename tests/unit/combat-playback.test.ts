import { describe, expect, it } from 'vitest'
import { battleFrame } from '../../src/game/battle-playback.ts'
import { battleRoster, resolveBattle } from '../../src/game/battle.ts'
import type { BattleResult, BattleTeam, BattleUnit } from '../../src/game/types.ts'

const team = (id: string): BattleTeam => ({ buds: [], commander: { id, name: id, attack: 4, health: 10 } })

/**
 * A battle rules version 1 result recorded by the shipped version-1 resolver (simultaneous exchange)
 * before version 2 existed. Saved results and ranked history like this must replay exactly as recorded.
 */
const V1_GOLDEN: BattleResult = {
  version: 1, winner: 'left', rounds: 6,
  initial: {
    left: { buds: [{id:'b1',name:'Pebble',attack:5,health:9,ability:'Guard'}, {id:'b2',name:'Sprig',attack:3,health:6}], commander: {id:'tender',name:'Tender',attack:6,health:14,ability:'Mend',technique:'Strike'} },
    right: { buds: [{id:'w1',name:'Wolf',attack:4,health:8,technique:'Strike'}], commander: {id:'wild',name:'Wild',attack:5,health:12} },
  },
  events: [
    {type:'enter',round:1,actor:'left:b1',text:'Pebble enters the frontline.'},
    {type:'ability',round:1,actor:'left:b1',effect:'Guard',amount:1,text:'Pebble braces for the first hit.'},
    {type:'enter',round:1,actor:'right:w1',text:'Wolf enters the frontline.'},
    {type:'hit',round:1,actor:'left:b1',target:'right:w1',amount:5,health:3,text:'Pebble deals 5 damage to Wolf.'},
    {type:'ability',round:1,actor:'right:w1',effect:'Strike',amount:1,text:'Wolf uses Strike.'},
    {type:'hit',round:1,actor:'right:w1',target:'left:b1',amount:4,health:5,text:'Wolf deals 4 damage to Pebble.'},
    {type:'ability',round:1,actor:'left:tender',target:'left:b1',amount:2,effect:'Mend',health:7,text:'Tender restores 2 health to Pebble.'},
    {type:'hit',round:2,actor:'right:w1',target:'left:b1',amount:4,health:3,text:'Wolf deals 4 damage to Pebble.'},
    {type:'hit',round:2,actor:'left:b1',target:'right:w1',amount:5,health:0,text:'Pebble deals 5 damage to Wolf.'},
    {type:'defeat',round:2,actor:'right:w1',text:'Wolf is defeated.'},
    {type:'enter',round:3,actor:'right:wild',text:'Wild enters the frontline.'},
    {type:'hit',round:3,actor:'left:b1',target:'right:wild',amount:5,health:7,text:'Pebble deals 5 damage to Wild.'},
    {type:'hit',round:3,actor:'right:wild',target:'left:b1',amount:5,health:0,text:'Wild deals 5 damage to Pebble.'},
    {type:'defeat',round:3,actor:'left:b1',text:'Pebble is defeated.'},
    {type:'enter',round:4,actor:'left:b2',text:'Sprig enters the frontline.'},
    {type:'hit',round:4,actor:'right:wild',target:'left:b2',amount:5,health:1,text:'Wild deals 5 damage to Sprig.'},
    {type:'hit',round:4,actor:'left:b2',target:'right:wild',amount:3,health:4,text:'Sprig deals 3 damage to Wild.'},
    {type:'hit',round:5,actor:'right:wild',target:'left:b2',amount:5,health:0,text:'Wild deals 5 damage to Sprig.'},
    {type:'hit',round:5,actor:'left:b2',target:'right:wild',amount:3,health:1,text:'Sprig deals 3 damage to Wild.'},
    {type:'defeat',round:5,actor:'left:b2',text:'Sprig is defeated.'},
    {type:'enter',round:6,actor:'left:tender',text:'Tender enters the frontline.'},
    {type:'hit',round:6,actor:'right:wild',target:'left:tender',amount:5,health:9,text:'Wild deals 5 damage to Tender.'},
    {type:'ability',round:6,actor:'left:tender',effect:'Strike',amount:1,text:'Tender uses Strike.'},
    {type:'hit',round:6,actor:'left:tender',target:'right:wild',amount:7,health:0,text:'Tender deals 7 damage to Wild.'},
    {type:'defeat',round:6,actor:'right:wild',text:'Wild is defeated.'},
    {type:'end',round:6,text:'Left team wins.'},
  ],
}

/** The authoritative final health of each unit: the last recorded health, else the starting health. */
function authoritativeHealth(result: BattleResult, expectedStart: Map<string, number>): Map<string, number> {
  const health = new Map(expectedStart)
  for (const event of result.events) {
    if (event.target && event.health !== undefined && (event.type === 'hit' || event.effect === 'Mend' || event.effect === 'Second Wind' || event.effect === 'Last Gift')) health.set(event.target, event.health)
    if (event.type === 'defeat' && event.actor) health.set(event.actor, 0)
  }
  return health
}

function finalHealth(result: BattleResult, version: number): void {
  const frame = battleFrame(result, result.events.length)!
  const start = new Map<string, number>()
  for (const side of ['left', 'right'] as const) {
    for (const unit of battleRoster(result.initial![side], side, version)) start.set(unit.id, unit.health)
  }
  const expected = authoritativeHealth(result, start)
  expect(frame.finished).toBe(true)
  for (const unit of [...frame.left, ...frame.right]) expect(unit.hp, unit.id).toBe(expected.get(unit.id))
}

describe('recorded battle playback', () => {
  it('projects recorded damage and healing without re-resolving or mutating the result', () => {
    const result: BattleResult = {
      version: 1, winner: 'left', rounds: 2,
      initial: { left: team('tender'), right: team('wild') },
      events: [
        { type: 'enter', round: 1, actor: 'left:tender', text: 'Ready' },
        { type: 'ability', round: 1, actor: 'left:tender', effect: 'Guard', amount: 1, text: 'Shield' },
        // The recorded damage intentionally differs from Attack. Playback follows the server result.
        { type: 'hit', round: 1, actor: 'right:wild', target: 'left:tender', amount: 7, health: 3, text: 'Hit' },
        { type: 'ability', round: 1, actor: 'left:tender', target: 'left:tender', effect: 'Mend', amount: 2, health: 5, text: 'Heal' },
        { type: 'hit', round: 2, actor: 'left:tender', target: 'right:wild', amount: 20, health: 0, text: 'Hit' },
        { type: 'defeat', round: 2, actor: 'right:wild', text: 'Defeat' },
        { type: 'end', round: 2, text: 'Victory' },
      ],
    }
    const saved = structuredClone(result)
    expect(battleFrame(result, 0)?.left[0].hp).toBe(10)
    expect(battleFrame(result, 2)?.left[0].shield).toBe(1)
    expect(battleFrame(result, 3)?.left[0]).toMatchObject({ hp: 3, shield: 0 })
    expect(battleFrame(result, 4)?.left[0].hp).toBe(5)
    expect(battleFrame(result, 5)?.right[0]).toMatchObject({ hp: 0, defeated: false })
    expect(battleFrame(result, 6)?.right[0]).toMatchObject({ hp: 0, defeated: true })
    expect(battleFrame(result, 7)?.finished).toBe(true)
    expect(battleFrame(result, 3)?.left[0].hp).toBe(3)
    expect(result).toEqual(saved)
  })

  it('advances the frontline only at the recorded defeat, with no counter from the defeated unit', () => {
    const left: BattleTeam = { buds: [{ id: 'bud', name: 'Bud', attack: 10, health: 1 }], commander: team('tender').commander }
    const right: BattleTeam = { buds: [], commander: { id: 'wild', name: 'Wild', attack: 1, health: 20 } }
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const result = resolveBattle(left, right, seed)
      const hitIndex = result.events.findIndex((event) => event.type === 'hit' && event.target === 'left:bud')
      const defeatIndex = result.events.findIndex((event) => event.type === 'defeat' && event.actor === 'left:bud')
      expect(defeatIndex).toBe(hitIndex + 1)
      expect(battleFrame(result, hitIndex + 1)?.left.find((unit) => !unit.defeated)?.id).toBe('left:bud')
      expect(battleFrame(result, defeatIndex + 1)?.left.find((unit) => !unit.defeated)?.id).toBe('left:tender')
      finalHealth(result, result.version)
    }
  })

  it('replays a recorded version-1 result exactly with raw stats and ends on authoritative health', () => {
    const saved = structuredClone(V1_GOLDEN)
    const frame = battleFrame(V1_GOLDEN, 0)!
    // Version 1 never halves the Tender or applies the aura.
    expect(frame.left.map((unit) => [unit.id, unit.attack, unit.health])).toEqual([['left:b1', 5, 9], ['left:b2', 3, 6], ['left:tender', 6, 14]])
    expect(frame.right.map((unit) => [unit.id, unit.attack, unit.health])).toEqual([['right:w1', 4, 8], ['right:wild', 5, 12]])
    finalHealth(V1_GOLDEN, 1)
    expect(battleFrame(V1_GOLDEN, V1_GOLDEN.events.length)?.right.every((unit) => unit.defeated)).toBe(true)
    expect(V1_GOLDEN).toEqual(saved)
  })

  it('shows effective stats for version-2 results and ends on their authoritative health', () => {
    const tender = { id: 'tender', name: 'Tender', attack: 8, health: 21, ability: 'Mend' as const, technique: 'Strike' as const }
    const left: BattleTeam = { buds: [{ id: 'b1', name: 'B1', attack: 4, health: 9 }, { id: 'b2', name: 'B2', attack: 3, health: 7 }], commander: tender }
    const right: BattleTeam = { buds: [{ id: 'w1', name: 'W1', attack: 5, health: 10 }], commander: { id: 'wild', name: 'Wild', attack: 6, health: 12 } }
    for (const seed of ['p', 'q', 'r', 's']) {
      const result = resolveBattle(left, right, seed)
      expect(result.version).toBe(2)
      const start = battleFrame(result, 0)!
      expect(start.left.map((unit) => [unit.attack, unit.health])).toEqual([[5, 9], [4, 7], [4, 10]])
      expect(start.right.map((unit) => [unit.attack, unit.health])).toEqual([[5, 10], [6, 12]])
      finalHealth(result, result.version)
    }
  })

  it('copies starting snapshots, emits typed effects, and retains authoritative final health', () => {
    const left = team('tender')
    left.commander.ability = 'Mend'
    left.commander.technique = 'Guard'
    const result = resolveBattle(left, team('wild'), 'effects')
    expect(result.initial).toEqual({ left, right: team('wild') })
    left.commander.health = 100
    expect(result.initial?.left.commander.health).toBe(10)
    expect(result.events.find((event) => event.effect === 'Guard')).toMatchObject({ amount: 1 })
    expect(result.events.find((event) => event.effect === 'Mend')).toMatchObject({ amount: 2, health: 9 })
    expect(result.events.filter((event) => event.type === 'hit').every((event) => Number.isInteger(event.health) && event.health! >= 0)).toBe(true)
  })

  it('keeps old PvE logs readable without fabricating their initial formation', () => {
    expect(battleFrame({ version: 1, winner: 'draw', rounds: 1, events: [] }, 0)).toBeNull()
  })
})

describe('triggered ability playback', () => {
  const unit = (id: string, attack: number, health: number, extra: Partial<BattleUnit> = {}): BattleUnit => ({ id, name: id, attack, health, ...extra })
  const left: BattleTeam = {
    buds: [
      unit('rally', 2, 6, { signature: 'rally', affinity: 'Surge', technique: 'Guard' }), unit('ally', 2, 6, { affinity: 'Surge', signature: 'avenge' }),
      unit('wall', 2, 9, { signature: 'bulwark', technique: 'Guard' }), unit('wind', 2, 10, { signature: 'second-wind' }),
      unit('gift', 2, 4, { signature: 'last-gift' }),
    ],
    commander: unit('cap', 4, 30),
  }
  const right: BattleTeam = {
    buds: [unit('spear', 4, 12, { signature: 'pierce' }), unit('guard', 3, 12, { technique: 'Guard' }), unit('fodder', 2, 5)],
    commander: unit('boss', 5, 30),
  }

  it('projects every new event exactly and ends on authoritative health, attack and maximum health', () => {
    const seen = new Set<string>()
    for (let index = 0; index < 60; index += 1) {
      const result = resolveBattle(left, right, `playback-${index}`)
      for (const event of result.events) if (event.type === 'ability' && event.effect) seen.add(event.effect)
      finalHealth(result, result.version)
      const frame = battleFrame(result, result.events.length)!
      for (const side of ['left', 'right'] as const) {
        for (const [position, played] of frame[side].entries()) {
          const base = battleRoster(result.initial![side], side, result.version)[position]
          const gained = (effects: string[]) => result.events.filter((event) => event.target === played.id && effects.includes(event.effect ?? '')).reduce((sum, event) => sum + (event.amount ?? 0), 0)
          expect(played.attack, `${played.id} attack`).toBe(base.attack + gained(['Rally', 'Avenge']))
          expect(played.health, `${played.id} max health`).toBe(base.health + gained(['Last Gift']))
          expect(played.hp).toBeLessThanOrEqual(played.health)
        }
      }
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(['Avenge', 'Bulwark', 'Guard', 'Last Gift', 'Pierce', 'Rally', 'Second Wind']))
  })

  it('shows each event as it lands: Rally and Bulwark at once, Pierce keeps Guard up, Last Gift raises max health', () => {
    const result = resolveBattle(left, right, 'playback-0', { abilityScale: 1 })
    const start = battleFrame(result, 0)!
    const rally = result.events.findIndex((event) => event.effect === 'Rally')
    expect(battleFrame(result, rally)!.left[1].attack).toBe(start.left[1].attack)
    expect(battleFrame(result, rally + 1)!.left[1].attack).toBe(start.left[1].attack + 1)
    const bulwark = result.events.findIndex((event) => event.effect === 'Bulwark')
    if (bulwark >= 0) expect(battleFrame(result, bulwark + 1)!.left.find((entry) => entry.id === 'left:wall')!.shield).toBeGreaterThanOrEqual(2)
    // A Pierce attack leaves the target's Guard up.
    const guarded = resolveBattle({ buds: [], commander: unit('p', 3, 40, { signature: 'pierce' }) }, { buds: [], commander: unit('g', 1, 20, { technique: 'Guard' }) }, 'pierce-play')
    const pierce = guarded.events.findIndex((event) => event.effect === 'Pierce')
    expect(battleFrame(guarded, pierce)!.right[0].shield).toBe(1)
    expect(battleFrame(guarded, pierce + 1)!.right[0].shield).toBe(1)
    expect(battleFrame(guarded, pierce + 2)!.right[0]).toMatchObject({ shield: 1, hp: 17 })
    const next = guarded.events.findIndex((event, at) => at > pierce + 1 && event.type === 'hit' && event.actor === 'left:p')
    expect(battleFrame(guarded, next + 1)!.right[0].shield).toBe(0)
    const gift = resolveBattle({ buds: [unit('g', 1, 1, { signature: 'last-gift' }), unit('n', 1, 5)], commander: unit('cap', 1, 50) }, { buds: [], commander: unit('e', 3, 100) }, 'gift-play', { abilityScale: 1 })
    const at = gift.events.findIndex((event) => event.effect === 'Last Gift')
    expect(battleFrame(gift, at)!.left[1]).toMatchObject({ hp: 5, health: 5 })
    expect(battleFrame(gift, at + 1)!.left[1]).toMatchObject({ hp: 8, health: 8 })
  })

  it('still replays a version-1 result recorded before abilities existed', () => {
    const frame = battleFrame(V1_GOLDEN, V1_GOLDEN.events.length)!
    expect(frame.finished).toBe(true)
    expect(frame.left.map((entry) => entry.attack)).toEqual([5, 3, 6])
  })
})
