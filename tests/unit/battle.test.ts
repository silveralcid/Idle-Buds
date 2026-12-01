import { describe, expect, it } from 'vitest'
import { advance, applyCommand, battleRoster, budCombatStats, buildFormation, COMMAND_AURA, createPlayer, MAX_BATTLE_ROUNDS, resolveBattle, RULES_VERSION } from '../../src/game/index.ts'
import { ABILITY_SCALE } from '../../src/game/battle.ts'
import { ABILITIES, SPECIES, ZONES } from '../../src/data/catalog.ts'
import { addBud } from '../../src/game/breeding.ts'
import type { AbilityId, BattleResult, BattleTeam, BattleUnit, GameState } from '../../src/game/types.ts'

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
      const wild = { buds: [], commander: { id: 'wild', name: species.name, speciesId, attack: species.attack, health: species.health, affinity: species.affinity, ability: species.ability, signature: species.signature } }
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
    expect(resolveBattle(armyOfZero, structuredClone(armyOfZero), 'stalled-army')).toMatchObject({ winner: 'draw', rounds: MAX_BATTLE_ROUNDS })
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

function sig(id: string, attack: number, health: number, signature?: AbilityId, extra: Partial<BattleUnit> = {}): BattleUnit {
  return { id, name: id, attack, health, signature, ...extra }
}
const squad = (buds: BattleUnit[], commander = sig('cap', 1, 100)): BattleTeam => ({ buds, commander })
const abilityEvents = (result: BattleResult, effect: string) => result.events.filter((event) => event.effect === effect)

describe('triggered signature abilities', () => {
  it('assigns exactly one defined ability to every species per the declared assignment', () => {
    expect(Object.keys(ABILITIES).sort()).toEqual(['avenge', 'bulwark', 'last-gift', 'pierce', 'rally', 'second-wind'])
    const groups: Record<string, string[]> = {}
    for (const species of Object.values(SPECIES)) (groups[species.signature] ??= []).push(species.id)
    expect(groups).toEqual({
      bulwark: ['pebbleback', 'shardram', 'breakwater'], pierce: ['coilbit', 'voltrail'],
      'second-wind': ['spriglet', 'latticelark', 'roothalo'], 'last-gift': ['whispermoth', 'mirrorgill'],
      avenge: ['tinwhisker', 'chantfin'], rally: ['sparkshrew', 'beaconorb', 'kelpkeeper'],
    })
    const state = createPlayer('Tender', 0, 'signature')
    addBud(state, 'coilbit', { trait: 'Diligent', sex: 'Female', ivs: { attack: 0, health: 0, gather: 0, craft: 0 } })
    expect(budCombatStats(state.buds[0])).toMatchObject({ signature: 'pierce', ability: 'Strike' })
  })

  it('Rally: at battle start, +1 attack to every other same-affinity Bud on its team, left team first, before round one', () => {
    const left = squad([sig('r', 2, 9, 'rally', { affinity: 'Surge' }), sig('a', 2, 9, undefined, { affinity: 'Surge' }), sig('b', 2, 9, undefined, { affinity: 'Core' }), sig('c', 2, 9, undefined, { affinity: 'Surge' })])
    const right = squad([sig('r2', 2, 9, 'rally', { affinity: 'Bloom' }), sig('lonely', 2, 9, undefined, { affinity: 'Core' })])
    const result = resolveBattle(left, right, 'rally', { abilityScale: 1 })
    const rallies = abilityEvents(result, 'Rally')
    expect(rallies.map((event) => [event.actor, event.target, event.amount, event.round])).toEqual([['left:r', 'left:a', 1, 1], ['left:r', 'left:c', 1, 1]])
    expect(result.events.indexOf(rallies[1])).toBeLessThan(result.events.findIndex((event) => event.type === 'enter'))
    expect(abilityEvents(resolveBattle(left, right, 'rally', { abilityScale: 2 }), 'Rally').map((event) => event.amount)).toEqual([2, 2])
    const both = resolveBattle(left, squad([sig('r2', 2, 9, 'rally', { affinity: 'Bloom' }), sig('x', 2, 9, undefined, { affinity: 'Bloom' })]), 'rally')
    expect(abilityEvents(both, 'Rally').map((event) => event.actor)).toEqual(['left:r', 'left:r', 'right:r2'])
  })

  it('defaults to ability scale 2: omitting the option equals passing it, and amounts double (Pierce unchanged)', () => {
    expect(ABILITY_SCALE).toBe(2)
    const left = squad([sig('r', 2, 9, 'rally', { affinity: 'Surge' }), sig('a', 2, 9, undefined, { affinity: 'Surge' })])
    const right = squad([], sig('e', 3, 100))
    const gift = squad([sig('g', 1, 1, 'last-gift'), sig('n', 1, 5)])
    const pierce = squad([], sig('p', 3, 40, 'pierce'))
    const guarded = squad([], sig('g2', 1, 20, undefined, { technique: 'Guard' }))
    for (const [a, b, seed] of [[left, right, 'rally'], [gift, right, 'gift'], [pierce, guarded, 'pierce-default']] as const) {
      expect(resolveBattle(a, b, seed)).toEqual(resolveBattle(a, b, seed, { abilityScale: 2 }))
      const k1 = resolveBattle(a, b, seed, { abilityScale: 1 })
      if (seed === 'pierce-default') expect(resolveBattle(a, b, seed)).toEqual(k1)
      else expect(resolveBattle(a, b, seed)).not.toEqual(k1)
    }
    expect(abilityEvents(resolveBattle(left, right, 'rally'), 'Rally').map((event) => event.amount)).toEqual([2])
    expect(abilityEvents(resolveBattle(gift, right, 'gift'), 'Last Gift')[0]).toMatchObject({ amount: 6, health: 11 })
    expect(abilityEvents(resolveBattle(pierce, guarded, 'pierce-default'), 'Pierce').length).toBeGreaterThan(0)
  })

  it('Rally: nothing happens without a same-affinity ally, and the Tender is never a target', () => {
    const left = squad([sig('r', 2, 9, 'rally', { affinity: 'Surge' }), sig('o', 2, 9, undefined, { affinity: 'Echo' })], sig('tender', 4, 16))
    expect(abilityEvents(resolveBattle(left, squad([], sig('wild', 1, 5)), 'rally-none'), 'Rally')).toHaveLength(0)
  })

  it('Bulwark: +2 Guard to itself when it first enters, once, stacking with Guard, and absorbing the first hit only', () => {
    const left = squad([sig('plain', 1, 1), sig('w', 1, 20, 'bulwark', { technique: 'Guard' })])
    const right = squad([], sig('brute', 6, 100))
    const result = resolveBattle(left, right, 'bulwark', { abilityScale: 1 })
    const bulwark = abilityEvents(result, 'Bulwark')
    expect(bulwark).toHaveLength(1)
    expect(bulwark[0]).toMatchObject({ actor: 'left:w', target: 'left:w', amount: 2 })
    const entry = result.events.findIndex((event) => event.type === 'enter' && event.actor === 'left:w')
    expect(result.events[entry + 1]).toMatchObject({ effect: 'Guard', amount: 1 })
    expect(result.events[entry + 2]).toBe(bulwark[0])
    const hits = result.events.filter((event) => event.type === 'hit' && event.target === 'left:w')
    expect(hits.slice(0, 2).map((event) => event.amount)).toEqual([3, 6])
    expect(abilityEvents(resolveBattle(left, right, 'bulwark', { abilityScale: 2 }), 'Bulwark')[0].amount).toBe(4)
    // Enter triggers resolve with each unit's enter, left then right.
    const duel = resolveBattle(squad([], sig('a', 1, 9, 'bulwark')), squad([], sig('b', 1, 9, 'bulwark')), 'bulwark-both')
    expect(duel.events.slice(0, 4).map((event) => [event.type, event.actor])).toEqual([['enter', 'left:a'], ['ability', 'left:a'], ['enter', 'right:b'], ['ability', 'right:b']])
  })

  it('Pierce: only its first attack ignores Guard, which is not consumed; it is spent even without Guard', () => {
    const pierce = squad([], sig('p', 3, 40, 'pierce'))
    const shielded = squad([], sig('g', 1, 20, undefined, { technique: 'Guard' }))
    for (const seed of ['p1', 'p2', 'p3', 'p4']) {
      const result = resolveBattle(pierce, shielded, seed)
      expect(abilityEvents(result, 'Pierce')).toHaveLength(1)
      const hits = result.events.filter((event) => event.type === 'hit' && event.actor === 'left:p').map((event) => event.amount)
      // First attack ignores Guard (3). The Guard remained, so the second attack is reduced (2) and consumes it; then 3 again.
      expect(hits.slice(0, 3)).toEqual([3, 2, 3])
      const at = result.events.findIndex((event) => event.effect === 'Pierce')
      expect(result.events[at]).toMatchObject({ actor: 'left:p', target: 'right:g', amount: 1 })
      expect(result.events[at + 1]).toMatchObject({ type: 'hit', actor: 'left:p' })
    }
    expect(abilityEvents(resolveBattle(pierce, squad([], sig('g', 1, 20)), 'pierce-bare'), 'Pierce')).toHaveLength(0)
    // The first attack lands on an unguarded Bud, so a later Guard is not pierced.
    const late = resolveBattle(squad([], sig('p', 3, 40, 'pierce')), squad([sig('open', 1, 1)], sig('g2', 1, 20, undefined, { technique: 'Guard' })), 'pierce-late')
    expect(abilityEvents(late, 'Pierce')).toHaveLength(0)
    expect(abilityEvents(resolveBattle(pierce, shielded, 'p1', { effects: false }), 'Pierce')).toHaveLength(0)
  })

  it('Second Wind: heals 3 once when a hit leaves it at half health or less, capped at its health', () => {
    const wind = (health: number) => squad([], sig('s', 1, health, 'second-wind'))
    const foe = (attack: number) => squad([], sig('e', attack, 100))
    const result = resolveBattle(wind(10), foe(4), 'wind', { abilityScale: 1 })
    const heals = abilityEvents(result, 'Second Wind')
    expect(heals).toHaveLength(1)
    expect(heals[0]).toMatchObject({ actor: 'left:s', target: 'left:s', amount: 3, health: 5 })
    expect(result.events[result.events.indexOf(heals[0]) - 1]).toMatchObject({ type: 'hit', target: 'left:s', health: 2 })
    expect(abilityEvents(resolveBattle(wind(10), foe(5), 'wind', { abilityScale: 1 }), 'Second Wind')[0]).toMatchObject({ amount: 3, health: 8 })
    expect(abilityEvents(resolveBattle(wind(10), foe(2), 'wind', { abilityScale: 1 }), 'Second Wind')[0]).toMatchObject({ health: 7 })
    expect(abilityEvents(resolveBattle(wind(4), foe(3), 'wind', { abilityScale: 1 }), 'Second Wind')[0]).toMatchObject({ amount: 3, health: 4 })
    expect(abilityEvents(resolveBattle(wind(10), foe(10), 'wind', { abilityScale: 1 }), 'Second Wind')).toHaveLength(0)
    expect(abilityEvents(resolveBattle(wind(10), foe(4), 'wind', { abilityScale: 2 }), 'Second Wind')[0]).toMatchObject({ amount: 6, health: 8 })
  })

  it('Avenge: +2 attack to itself per ally Bud defeated, at most twice, while alive; enemy and own defeats do nothing', () => {
    const left = squad([sig('f', 1, 1), sig('a', 1, 2, 'avenge'), sig('f3', 1, 1), sig('a2', 1, 40, 'avenge')])
    const result = resolveBattle(left, squad([], sig('e', 3, 100)), 'avenge', { abilityScale: 1 })
    const avenges = abilityEvents(result, 'Avenge')
    expect(avenges.map((event) => [event.actor, event.amount])).toEqual([['left:a', 2], ['left:a2', 2], ['left:a2', 2]])
    const defeats = result.events.filter((event) => event.type === 'defeat')
    expect(result.events.indexOf(avenges[0])).toBe(result.events.indexOf(defeats[0]) + 1)
    expect(result.events.indexOf(avenges[1])).toBe(result.events.indexOf(defeats[0]) + 2)
    expect(result.events.indexOf(avenges[2])).toBe(result.events.indexOf(defeats[1]) + 1)
    expect(abilityEvents(resolveBattle(left, squad([], sig('e', 3, 100)), 'avenge', { abilityScale: 2 }), 'Avenge').map((event) => event.amount)).toEqual([4, 4, 4])
    // Two avenges (the limit), so every a2 attack is 1 + 2 + 2.
    const attacks = result.events.filter((event) => event.type === 'hit' && event.actor === 'left:a2').map((event) => event.amount)
    expect(attacks.length).toBeGreaterThan(3)
    expect(attacks.every((value) => value === 5)).toBe(true)
    const enemyDies = resolveBattle(squad([], sig('hero', 9, 100, 'avenge')), squad([sig('weak', 1, 1)], sig('wild', 1, 5)), 'avenge-enemy')
    expect(abilityEvents(enemyDies, 'Avenge')).toHaveLength(0)
    expect(abilityEvents(resolveBattle(squad([sig('solo', 1, 1, 'avenge')]), squad([], sig('e', 5, 50)), 'avenge-self'), 'Avenge')).toHaveLength(0)
  })

  it('Last Gift: +3 health and current health to the next unit on its team, once; nothing without a next unit', () => {
    const left = squad([sig('g', 1, 1, 'last-gift'), sig('n', 1, 5)])
    const result = resolveBattle(left, squad([], sig('e', 3, 100)), 'gift', { abilityScale: 1 })
    const gifts = abilityEvents(result, 'Last Gift')
    expect(gifts).toHaveLength(1)
    expect(gifts[0]).toMatchObject({ actor: 'left:g', target: 'left:n', amount: 3, health: 8 })
    const defeat = result.events.findIndex((event) => event.type === 'defeat' && event.actor === 'left:g')
    expect(result.events.indexOf(gifts[0])).toBe(defeat + 1)
    expect(result.events.find((event) => event.type === 'hit' && event.target === 'left:n')).toMatchObject({ health: 5 })
    expect(abilityEvents(resolveBattle(left, squad([], sig('e', 3, 100)), 'gift', { abilityScale: 2 }), 'Last Gift')[0]).toMatchObject({ amount: 6, health: 11 })
    const chain = resolveBattle(squad([sig('g1', 1, 1, 'last-gift'), sig('g2', 1, 1, 'last-gift'), sig('n', 1, 5)]), squad([], sig('e', 3, 100)), 'gift', { abilityScale: 1 })
    expect(abilityEvents(chain, 'Last Gift').map((event) => [event.actor, event.target, event.health])).toEqual([['left:g1', 'left:g2', 4], ['left:g2', 'left:n', 8]])
    expect(abilityEvents(resolveBattle(squad([], sig('g', 1, 1, 'last-gift')), squad([], sig('e', 3, 100)), 'gift', { abilityScale: 1 }), 'Last Gift')).toHaveLength(0)
    const cmd = resolveBattle(squad([sig('g', 1, 1, 'last-gift')], sig('boss', 1, 5)), squad([], sig('e', 3, 100)), 'gift', { abilityScale: 1 })
    expect(abilityEvents(cmd, 'Last Gift')[0]).toMatchObject({ target: 'left:boss', health: 8 })
  })

  it('resolves simultaneous defeat triggers as defeat, then Avenge on surviving allies, then Last Gift', () => {
    const result = resolveBattle(squad([sig('g', 1, 1, 'last-gift'), sig('a', 1, 20, 'avenge')]), squad([], sig('e', 3, 100)), 'phases', { abilityScale: 1 })
    const defeat = result.events.findIndex((event) => event.type === 'defeat' && event.actor === 'left:g')
    expect(result.events.slice(defeat, defeat + 3).map((event) => event.effect ?? event.type)).toEqual(['defeat', 'Avenge', 'Last Gift'])
    expect(result.events[defeat + 1].actor).toBe('left:a')
    expect(result.events[defeat + 2]).toMatchObject({ actor: 'left:g', target: 'left:a', health: 23 })
  })

  it('turns every ability off with effects false and validates abilities and the scale', () => {
    const left = squad([sig('r', 2, 9, 'rally', { affinity: 'Core' }), sig('a', 2, 9, 'avenge', { affinity: 'Core' }), sig('g', 2, 9, 'last-gift')])
    const right = squad([sig('b', 2, 9, 'bulwark'), sig('p', 2, 9, 'pierce')])
    expect(resolveBattle(left, right, 'off', { effects: false }).events.some((event) => event.type === 'ability')).toBe(false)
    expect(resolveBattle(left, right, 'off').events.some((event) => event.type === 'ability')).toBe(true)
    expect(() => resolveBattle(left, right, 'off', { abilityScale: 0 })).toThrow('Invalid ability scale.')
    expect(() => resolveBattle(squad([sig('x', 1, 1, 'nope' as AbilityId)]), right, 'x')).toThrow('Invalid battle ability.')
  })

  it('terminates within 30 rounds and is deterministic across random species teams and both ability scales', () => {
    const roster = Object.values(SPECIES)
    const build = (seed: number, tag: string): BattleTeam => {
      const buds = Array.from({ length: 1 + (seed % 5) }, (_, slot) => {
        const species = roster[(seed * 7 + slot * 5 + tag.length) % roster.length]
        return sig(`${tag}${slot}`, species.attack, species.health, species.signature, { affinity: species.affinity, ability: species.ability })
      })
      return squad(buds, sig(`${tag}c`, 4, 16))
    }
    for (let seed = 0; seed < 300; seed += 1) {
      for (const abilityScale of [1, 2]) {
        const result = resolveBattle(build(seed, 'L'), build(seed + 3, 'RR'), `term-${seed}`, { abilityScale })
        expect(result.rounds).toBeLessThanOrEqual(MAX_BATTLE_ROUNDS)
        expect(resolveBattle(build(seed, 'L'), build(seed + 3, 'RR'), `term-${seed}`, { abilityScale })).toEqual(result)
      }
    }
  })

  it('has no side bias for identical ability teams over 2,000 seeds (within 4 sigma)', () => {
    const team = squad([
      sig('r', 4, 8, 'rally', { affinity: 'Surge' }), sig('s', 3, 8, 'second-wind', { affinity: 'Surge' }), sig('b', 2, 9, 'bulwark'),
      sig('a', 3, 7, 'avenge'), sig('g', 3, 7, 'last-gift'),
    ], sig('tender', 4, 16))
    for (const abilityScale of [1, 2]) {
      let leftWins = 0
      let decided = 0
      for (let index = 0; index < 2_000; index += 1) {
        const result = resolveBattle(team, structuredClone(team), `mirror-${index}`, { abilityScale })
        if (result.winner !== 'draw') decided += 1
        leftWins += Number(result.winner === 'left')
      }
      expect(decided).toBeGreaterThan(1_900)
      expect(Math.abs(leftWins - decided / 2)).toBeLessThanOrEqual(4 * Math.sqrt(decided) / 2)
    }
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
