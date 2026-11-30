import { describe, expect, it } from 'vitest'
import { advance, applyCommand, battleRoster, buildFormation, COMMAND_AURA, createPlayer, MAX_BATTLE_ROUNDS, resolveBattle, RULES_VERSION, SUPPORT_VOLLEY } from '../../src/game/index.ts'
import { SPECIES, ZONES } from '../../src/data/catalog.ts'
import { addBud } from '../../src/game/breeding.ts'
import type { BattleTeam, BattleUnit, GameState } from '../../src/game/types.ts'

function unit(id: string, attack: number, health: number): BattleUnit {
  return { id, name: id, attack, health }
}

function duel(id: string, attack: number, health: number): BattleTeam {
  return { buds: [], commander: unit(id, attack, health) }
}

function battle(state: GameState, at = 0) {
  return applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, at).state
}

describe('the shared battle engine', () => {
  it('produces the same ordered replay without mutating snapshots', () => {
    const left = { buds: [unit('bud', 3, 6)], commander: unit('tender', 8, 20) }
    const right = duel('wild', 4, 9)
    const snapshot = structuredClone({ left, right })
    const result = resolveBattle(left, right, 'golden')
    expect(result).toEqual(resolveBattle(left, right, 'golden'))
    expect({ left, right }).toEqual(snapshot)
    expect(result.initial).toEqual(snapshot)
    expect(result.version).toBe(RULES_VERSION)
  })

  it('never ends in a mutual knockout and a defeated unit never strikes back, for both initiative outcomes', () => {
    const seen = new Set<string>()
    for (let index = 0; index < 40; index += 1) {
      const result = resolveBattle(duel('A', 2, 2), duel('B', 2, 2), `ko-${index}`)
      const firstHit = result.events.find((event) => event.type === 'hit')!
      seen.add(firstHit.actor!)
      // The first striker defeats the other immediately: one hit, one defeat, no second hit.
      expect(result.events.map((event) => event.type)).toEqual(['enter', 'enter', 'hit', 'defeat', 'end'])
      expect(result.rounds).toBe(1)
      expect(result.winner).toBe(firstHit.actor === 'left:A' ? 'left' : 'right')
    }
    expect([...seen].sort()).toEqual(['left:A', 'right:B'])
  })

  it('makes the Tender a reserve fighter at half stats when it leads a Bud, with Strike added after halving', () => {
    expect(battleRoster({ buds: [unit('bud', 3, 6)], commander: unit('tender', 9, 21) }, 'left', 2).map((entry) => [entry.id, entry.attack, entry.health]))
      .toEqual([['left:bud', 4, 6], ['left:tender', 4, 10]])
    const solo = duel('tender', 9, 21)
    expect(battleRoster(solo, 'left', 2)).toEqual([{ ...solo.commander, id: 'left:tender' }])
    // The floor is one; version-1 stats are untouched.
    expect(battleRoster({ buds: [unit('bud', 1, 1)], commander: unit('tender', 0, 1) }, 'left', 2)[1]).toMatchObject({ attack: 1, health: 1 })
    expect(battleRoster({ buds: [unit('bud', 3, 6)], commander: unit('tender', 9, 21) }, 'left', 1).map((entry) => [entry.attack, entry.health]))
      .toEqual([[3, 6], [9, 21]])
    // Wild and other non-Tender commanders are never halved and give no aura.
    for (const id of ['wild', 'escort', 'captain']) {
      expect(battleRoster({ buds: [unit('bud', 3, 6)], commander: unit(id, 9, 21) }, 'right', 2).map((entry) => [entry.attack, entry.health]))
        .toEqual([[3, 6], [9, 21]])
    }

    const left = { buds: [unit('bud', 0, 1)], commander: { ...unit('tender', 8, 20), technique: 'Strike' as const } }
    const result = resolveBattle(left, duel('wild', 3, 100), 'strike-after-halving')
    const tenderHits = result.events.filter((event) => event.type === 'hit' && event.actor === 'left:tender')
    expect(tenderHits.slice(0, 2).map((event) => event.amount)).toEqual([5, 4])
    expect(result.events.find((event) => event.target === 'left:tender')).toMatchObject({ health: 7 })
  })

  it('emits one Command ability per Bud of a Tender, capped at the stat limit, from a single exported rate', () => {
    expect(COMMAND_AURA).toBe(0.15)
    const left = { buds: [unit('a', 4, 9), unit('b', 98, 9)], commander: unit('tender', 20, 30) }
    const right = { buds: [unit('w', 5, 9)], commander: unit('wild', 5, 9) }
    const result = resolveBattle(left, right, 'aura')
    const commands = result.events.filter((event) => event.effect === 'Command')
    expect(commands.map((event) => [event.actor, event.target, event.amount, event.round])).toEqual([
      ['left:tender', 'left:a', 3, 1], ['left:tender', 'left:b', 2, 1],
    ])
    expect(result.events.findIndex((event) => event.effect === 'Command')).toBe(0)
    expect(result.initial?.left.buds[0].attack).toBe(4)
    const stronger = resolveBattle(left, right, 'aura', { aura: 0.25 })
    expect(stronger.events.filter((event) => event.effect === 'Command').map((event) => event.amount)).toEqual([5, 2])
    // Only a Tender-led team gets the aura.
    const captain = resolveBattle({ buds: left.buds, commander: unit('captain', 20, 30) }, right, 'aura')
    expect(captain.events.some((event) => event.effect === 'Command')).toBe(false)
    expect(resolveBattle(duel('tender', 20, 30), right, 'aura').events.some((event) => event.effect === 'Command')).toBe(false)
    expect(() => resolveBattle(left, right, 'aura', { aura: -1 })).toThrow('Invalid command aura.')
  })

  it('validates raw input stats before reserve or aura adjustments', () => {
    expect(() => resolveBattle({ buds: [unit('a', 101, 9)], commander: unit('tender', 4, 16) }, duel('wild', 1, 1), 'x')).toThrow('Invalid battle stats.')
    expect(() => resolveBattle({ buds: [unit('a', 1, 9)], commander: unit('tender', 4, 0) }, duel('wild', 1, 1), 'x')).toThrow('Invalid battle stats.')
  })

  it('ends the battle when the Tender is defeated, and a defeated unit never acts again', () => {
    const left = { buds: [unit('guard', 1, 2)], commander: unit('tender', 2, 4) }
    const result = resolveBattle(left, duel('wild', 5, 100), 'lifetime')
    expect(result.winner).toBe('right')
    const defeats = result.events.filter((event) => event.type === 'defeat')
    expect(defeats.map((event) => event.actor)).toEqual(['left:guard', 'left:tender'])
    expect(result.events.at(-2)).toMatchObject({ type: 'defeat', actor: 'left:tender' })
    expect(result.events.at(-1)?.type).toBe('end')
    for (const defeat of defeats) {
      const at = result.events.indexOf(defeat)
      expect(result.events.slice(at + 1).some((event) => event.actor === defeat.actor)).toBe(false)
    }
  })

  it('protects the commander behind its Buds, supports once, and then enters the frontline', () => {
    const left = { buds: [unit('guard', 1, 5)], commander: { ...unit('commander', 6, 10), ability: 'Mend' as const } }
    const result = resolveBattle(left, duel('rival', 3, 20), 'commander')
    const support = result.events.find((event) => event.actor === 'left:commander' && event.type === 'ability')
    const firstHit = result.events.find((event) => event.type === 'hit' && event.target === 'left:commander')
    const budDefeat = result.events.find((event) => event.type === 'defeat' && event.actor === 'left:guard')
    const entry = result.events.find((event) => event.type === 'enter' && event.actor === 'left:commander')
    expect(support).toMatchObject({ round: 1, target: 'left:guard', amount: 2 })
    expect(entry?.round).toBe((budDefeat?.round ?? 0) + 1)
    expect(firstHit?.round).toBe(entry?.round)
    expect(result.winner).toBe('left')
  })

  it('applies first strike in order and loses the Strike of a unit defeated before it acts', () => {
    const left = { buds: [], commander: { ...unit('striker', 1, 3), technique: 'Strike' as const } }
    const right = duel('brute', 3, 3)
    const orders = new Set<string>()
    for (let index = 0; index < 40; index += 1) {
      const result = resolveBattle(left, right, `strike-${index}`)
      const first = result.events.find((event) => event.type === 'hit')!
      orders.add(first.actor!)
      const strikes = result.events.filter((event) => event.effect === 'Strike')
      if (first.actor === 'right:brute') {
        // Defeated before acting: its Strike is lost and it never hits.
        expect(strikes).toHaveLength(0)
        expect(result.events.filter((event) => event.type === 'hit')).toHaveLength(1)
        expect(result.rounds).toBe(1)
      } else {
        expect(strikes).toHaveLength(1)
        expect(result.events.indexOf(strikes[0])).toBe(result.events.indexOf(first) - 1)
        expect(first.amount).toBe(2)
      }
      expect(result.winner).toBe('right')
    }
    expect(orders.size).toBe(2)
  })

  it('lets an unarmed solo Tender beat every Earth species under both initiative outcomes', () => {
    const tender = duel('tender', 4, 16)
    for (const speciesId of Object.keys(ZONES.earth.encounters)) {
      const species = SPECIES[speciesId]
      const wild = { buds: [], commander: { id: 'wild', name: species.name, speciesId, attack: species.attack, health: species.health, affinity: species.affinity, ability: species.ability } }
      const first = new Set<string>()
      for (let index = 0; index < 30; index += 1) {
        const result = resolveBattle(tender, wild, `earth-${index}`)
        first.add(result.events.find((event) => event.type === 'hit')!.actor!)
        expect(result.winner, `${speciesId} ${index}`).toBe('left')
      }
      expect(first.size).toBe(2)
    }
  })

  it('has no side bias for identical teams over 2,000 seeds (within 4 sigma)', () => {
    const team = { buds: [unit('bud', 3, 8)], commander: unit('tender', 8, 20) }
    let leftWins = 0
    let decided = 0
    for (let index = 0; index < 2_000; index += 1) {
      const result = resolveBattle(team, structuredClone(team), `mirror-${index}`)
      if (result.winner !== 'draw') decided += 1
      leftWins += Number(result.winner === 'left')
    }
    expect(decided).toBeGreaterThan(1_900)
    expect(Math.abs(leftWins - decided / 2)).toBeLessThanOrEqual(4 * Math.sqrt(decided) / 2)
  })

  it('terminates within the round cap, including a zero-attack stall', () => {
    const stalled = resolveBattle(duel('zero', 0, 2), duel('zero', 0, 2), 'stalled')
    expect(stalled).toMatchObject({ winner: 'draw', rounds: MAX_BATTLE_ROUNDS })
    expect(stalled.events.at(-1)).toMatchObject({ type: 'end', round: MAX_BATTLE_ROUNDS })
    const armyOfZero = { buds: [unit('b', 0, 5), unit('c', 0, 5)], commander: unit('captain', 0, 5) }
    // A zero-attack army is no longer a stall: each supporting Bud still volleys for at least one.
    expect(resolveBattle(armyOfZero, structuredClone(armyOfZero), 'stalled-army').rounds).toBeLessThanOrEqual(MAX_BATTLE_ROUNDS)
    for (let index = 0; index < 100; index += 1) {
      const team = { buds: [unit('b', 1, 100)], commander: unit('tender', 1, 100) }
      expect(resolveBattle(team, structuredClone(team), `cap-${index}`).rounds).toBeLessThanOrEqual(MAX_BATTLE_ROUNDS)
    }
  })

  it('allows effects to change deterministic outcomes', () => {
    const left = { buds: [], commander: { ...unit('farmer', 1, 2), technique: 'Strike' as const } }
    const right = duel('rival', 1, 2)
    let withEffects = 0
    let without = 0
    for (let index = 0; index < 60; index += 1) {
      withEffects += Number(resolveBattle(left, right, `fx-${index}`).winner === 'left')
      const plain = resolveBattle(left, right, `fx-${index}`, { effects: false })
      expect(plain.events.some((event) => event.effect === 'Strike')).toBe(false)
      without += Number(plain.winner === 'left')
    }
    expect(withEffects).toBeGreaterThan(without)
  })

  it('gives participation XP to all assigned Buds and freezes changes through a running order', () => {
    let state = createPlayer('Tender', 0, 'participants')
    addBud(state, 'pebbleback', { trait: 'Stalwart', sex: 'Female', ivs: { attack: 6, health: 10, gather: 0, craft: 0 } })
    addBud(state, 'spriglet', { trait: 'Diligent', sex: 'Male', ivs: { attack: 0, health: 1, gather: 0, craft: 0 } })
    state = applyCommand(state, { type: 'setFormation', budIds: state.buds.map((bud) => bud.id) }, 0).state
    const startingTeam = buildFormation(state)
    state = battle(state)
    expect(buildFormation(state).buds.map((bud) => bud.id)).toEqual(state.formation)
    expect(() => applyCommand(state, { type: 'setFormation', budIds: [] }, 1)).toThrow('Stop the current battle order')
    const after = advance(state, 12_000).state
    expect(after.buds.map((bud) => bud.xp)).toEqual([12, 12])
    expect(after.xp.Melee).toBe(12)
    expect(after.xp.Vitality).toBe(6)
    expect(after.lastEncounter?.battle.initial?.left).toEqual(startingTeam)
    expect(after.lastEncounter).toMatchObject({ id: 'encounter-1', completedAt: 12_000 })
  })
})

describe('the support volley', () => {
  const captain = (attack = 0, health = 50) => unit('captain', attack, health)
  const volleys = (result: ReturnType<typeof resolveBattle>) => result.events.filter((event) => event.effect === 'Volley')

  it('is a single exported rate and rejects invalid overrides', () => {
    expect(SUPPORT_VOLLEY).toBe(0.25)
    const team = { buds: [unit('a', 1, 1), unit('b', 1, 1)], commander: captain() }
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => resolveBattle(team, duel('w', 1, 1), 'v', { volley: bad })).toThrow('Invalid support volley.')
    }
  })

  it('deals max(1, floor(attack x rate)) from each supporting Bud, before the frontline exchange, with authoritative health', () => {
    const left = { buds: [unit('front', 0, 50), unit('big', 9, 5), unit('small', 2, 5)], commander: captain() }
    const right = duel('wild', 0, 100)
    const result = resolveBattle(left, right, 'damage')
    const round1 = result.events.filter((event) => event.round === 1)
    const hits = round1.filter((event) => event.effect === 'Volley')
    expect(hits.map((event) => [event.type, event.actor, event.target, event.amount, event.health])).toEqual([
      ['hit', 'left:big', 'right:wild', 2, 98], ['hit', 'left:small', 'right:wild', 1, 97],
    ])
    expect(hits[0].text).toBe('big volleys 2 damage at wild.')
    const exchange = round1.findIndex((event) => event.type === 'hit' && event.effect === undefined)
    expect(round1.findLastIndex((event) => event.effect === 'Volley')).toBeLessThan(exchange)
    expect(round1.slice(0, 2).every((event) => event.type === 'enter')).toBe(true)
    // The rate is overridable per call only.
    expect(volleys(resolveBattle(left, right, 'damage', { volley: 0.5 })).slice(0, 2).map((event) => event.amount)).toEqual([4, 1])
    expect(volleys(resolveBattle(left, right, 'damage', { volley: 0 })).slice(0, 2).map((event) => event.amount)).toEqual([1, 1])
  })

  it('never lets the frontliner or the commander volley, identifying the commander by id', () => {
    const solo = { buds: [unit('front', 9, 50)], commander: captain(9) }
    expect(volleys(resolveBattle(solo, duel('wild', 1, 100), 'none'))).toHaveLength(0)
    const left = { buds: [unit('front', 1, 1), unit('back', 8, 40)], commander: unit('tender', 20, 40) }
    const result = resolveBattle(left, duel('wild', 3, 100), 'tender')
    expect(volleys(result).length).toBeGreaterThan(0)
    expect(volleys(result).every((event) => event.actor === 'left:back')).toBe(true)
  })

  it('ignores Guard and Strike without consuming them', () => {
    const left = { buds: [{ ...unit('front', 5, 50), technique: 'Strike' as const }, { ...unit('back', 9, 5), technique: 'Strike' as const }], commander: captain() }
    const right = { buds: [], commander: { ...unit('wild', 0, 100), technique: 'Guard' as const } }
    for (const seed of ['g1', 'g2', 'g3', 'g4']) {
      const result = resolveBattle(left, right, seed)
      const round1 = result.events.filter((event) => event.round === 1)
      expect(volleys(result).slice(0, 1)).toMatchObject([{ amount: 2, health: 98 }])
      // Neither the volleying Bud's Strike nor the target's Guard is touched: the front still strikes (5 + 1 - 1 Guard) afterwards.
      expect(round1.findIndex((event) => event.effect === 'Strike')).toBeGreaterThan(round1.findIndex((event) => event.effect === 'Volley'))
      expect(round1.filter((event) => event.effect === 'Strike' && event.actor === 'left:back')).toHaveLength(0)
      expect(round1.find((event) => event.type === 'hit' && event.actor === 'left:front')).toMatchObject({ amount: 5, health: 93 })
    }
  })

  it('defeats the enemy frontliner at once, stops that side volley and skips the pair exchange', () => {
    const left = { buds: [unit('front', 5, 50), unit('a', 9, 5), unit('b', 9, 5)], commander: captain() }
    const right = { buds: [unit('r1', 30, 2)], commander: unit('wild', 1, 50) }
    for (const seed of ['k1', 'k2', 'k3']) {
      const result = resolveBattle(left, right, seed)
      const round1 = result.events.filter((event) => event.round === 1)
      expect(round1.map((event) => [event.type, event.actor, event.effect])).toEqual([
        ['enter', 'left:front', undefined], ['enter', 'right:r1', undefined],
        ['hit', 'left:a', 'Volley'], ['defeat', 'right:r1', undefined],
      ])
      expect(round1[2]).toMatchObject({ amount: 2, health: 0 })
      expect(result.events.some((event) => event.target === 'left:front' && event.round === 1)).toBe(false)
      expect(result.events.find((event) => event.round === 2)).toMatchObject({ type: 'enter', actor: 'right:wild' })
    }
  })

  it('still lets the other side volley unless its own frontliner was just defeated', () => {
    const left = { buds: [unit('lf', 0, 50), unit('ls', 9, 5)], commander: captain() }
    const right = { buds: [unit('rf', 0, 2), unit('rs', 9, 5)], commander: captain() }
    const orders = new Set<string>()
    for (let index = 0; index < 40; index += 1) {
      const round1 = resolveBattle(left, right, `both-${index}`).events.filter((event) => event.round === 1 && event.effect === 'Volley')
      orders.add(round1.map((event) => event.actor).join())
    }
    // Left kills right's 2-health frontliner: right volleys first only if it acts before that kill, otherwise its frontliner is gone.
    expect([...orders].sort()).toEqual(['left:ls', 'right:rs,left:ls'])
  })

  it('never volleys for wild PvE teams (one escort in front of the wild commander) and leaves a solo Tender unchanged', () => {
    const tender = { buds: [], commander: unit('tender', 4, 16) }
    const wild = { buds: [unit('escort', 6, 8)], commander: unit('wild', 6, 14) }
    for (const seed of ['w1', 'w2', 'w3']) {
      expect(volleys(resolveBattle(tender, wild, seed))).toHaveLength(0)
      expect(volleys(resolveBattle(wild, tender, seed))).toHaveLength(0)
      expect(resolveBattle(tender, wild, seed)).toEqual(resolveBattle(tender, wild, seed, { volley: 2 }))
      expect(resolveBattle(tender, duel('w', 3, 9), seed)).toEqual(resolveBattle(tender, duel('w', 3, 9), seed, { volley: 5 }))
    }
  })

  it('is deterministic, adds no random draw and terminates within the round cap', () => {
    const team: BattleTeam = { buds: [unit('a', 3, 9), unit('b', 4, 9), unit('c', 2, 9)], commander: unit('tender', 8, 20) }
    for (let index = 0; index < 100; index += 1) {
      const seed = `vt-${index}`
      const first = resolveBattle(team, structuredClone(team), seed)
      expect(resolveBattle(team, structuredClone(team), seed)).toEqual(first)
      expect(first.rounds).toBeLessThanOrEqual(MAX_BATTLE_ROUNDS)
    }
    // Initiative is the only draw: the first-striker sequence is identical whatever the volley rate.
    const strikers = (volley: number) => resolveBattle(duel('a', 1, 100), duel('b', 1, 100), 'draws', { volley }).events.filter((event) => event.type === 'hit').map((event) => event.actor)
    expect(strikers(0)).toEqual(strikers(5))
  })

  it('has no side bias for identical three-Bud teams over 2,000 seeds (within 4 sigma)', () => {
    const team: BattleTeam = { buds: [unit('a', 3, 8), unit('b', 5, 6), unit('c', 4, 7)], commander: unit('tender', 8, 20) }
    let leftWins = 0
    let decided = 0
    for (let index = 0; index < 2_000; index += 1) {
      const result = resolveBattle(team, structuredClone(team), `vmirror-${index}`)
      if (result.winner !== 'draw') decided += 1
      leftWins += Number(result.winner === 'left')
    }
    expect(decided).toBeGreaterThan(1_900)
    expect(Math.abs(leftWins - decided / 2)).toBeLessThanOrEqual(4 * Math.sqrt(decided) / 2)
  })
})

describe('capture filters and cost', () => {
  it('uses the first match, reports unavailable supplies, and skips without using items', () => {
    let state = createPlayer('Tender', 0, 'priority')
    state.inventory['capture-kit'] = 2
    state = applyCommand(state, {
      type: 'setCaptureFilters', filters: [{ condition: 'any', itemId: 'skip' }, { condition: 'new', itemId: 'capture-kit' }],
    }, 0).state
    state = advance(battle(state), 12_000).state
    expect(state.lastEncounter?.capture.outcome).toBe('skipped')
    expect(state.inventory['capture-kit']).toBe(2)

    state = applyCommand(state, {
      type: 'setCaptureFilters', filters: [{ condition: 'new', itemId: 'prism-kit' }, { condition: 'any', itemId: 'capture-kit' }],
    }, 12_000).state
    state = advance(battle(state, 12_000), 24_000).state
    expect(state.lastEncounter?.capture.outcome).toBe('unavailable')
    expect(state.inventory['capture-kit']).toBe(2)
    expect(state.buds).toHaveLength(0)
  })

  it('uses no item or reward on a loss against a stronger late-zone wild team', () => {
    let state = createPlayer('Tender', 0, 'loser')
    state.unlockedZones.push('glassreach', 'hollowtide')
    state.zoneId = 'hollowtide'
    state.inventory['capture-kit'] = 1
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'hollowtide' } }, 0).state
    state = advance(state, 20_000).state
    expect(state.lastEncounter?.battle.winner).toBe('right')
    expect(state.lastEncounter?.capture.outcome).toBe('skipped')
    expect(state.inventory).toEqual({ 'capture-kit': 1 })
    expect(state.coins).toBe(0)
  })
})
