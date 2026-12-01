import { describe, expect, it } from 'vitest'
import { CHALLENGE_COOLDOWN_MS, CHALLENGES, PRODUCTION_SKILLS } from '../../src/data/catalog.ts'
import { applyCommand, buildFormation, publicState, RuleError } from '../../src/game/index.ts'
import { challengeRequirements } from '../../src/game/challenges.ts'
import { unmet } from '../../src/game/requirements.ts'
import type { BattleResult, GameState } from '../../src/game/types.ts'
import { assertGameCommand } from '../../src/game/validate.ts'
import { commandSchema } from '../../tools/mcp-schemas.ts'
import { preparedFixture, progressedFixture } from '../../tools/fixtures.ts'

const attempt = (state: GameState, challengeId: string, at = state.lastAt) =>
  applyCommand(state, { type: 'attemptChallenge', challengeId }, at).state

function refusal(state: GameState, challengeId: string, at = state.lastAt): string | null {
  try { attempt(structuredClone(state), challengeId, at); return null } catch (failure) {
    if (failure instanceof RuleError) return failure.message
    throw failure
  }
}

/** Win rate over `samples` independent seeded saves, each fielding the same formation and level. */
function winRate(challengeId: string, species: string[], level: number, samples = 100): number {
  let wins = 0
  for (let index = 0; index < samples; index += 1) {
    wins += Number(attempt(preparedFixture(`rate-${index}`, 0, species, level), challengeId).challenges![challengeId].last.won)
  }
  return Math.round(100 * wins / samples)
}

// Five strong Buds at a high level clear any challenge on essentially every seed.
const STRONG = ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram']
const strong = (name: string) => preparedFixture(name, 0, STRONG, 40)

describe('challenge requirements', () => {
  it('agree with the command, in order: zone, idle battle, formation, cooldown', () => {
    // Zones open on their own once earned, so a locked state must also have no wins and no production levels.
    const closed = (state: GameState) => {
      state.unlockedZones = ['earth']
      state.stats.zoneWins = { earth: 0, glassreach: 0, hollowtide: 0 }
      for (const skill of PRODUCTION_SKILLS) state.xp[skill] = 0
      return state
    }
    const locked = closed(preparedFixture('Locked', 0, STRONG, 40))
    const patrolling = applyCommand(strong('Patrol'), { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, 0).state
    const empty = strong('Empty')
    empty.formation = []
    const recovering = attempt(strong('Recovering'), 'bramble-warden')
    const cases: [string, GameState, string, number][] = [
      ['zone', locked, 'prism-swarm', 0], ['patrol', patrolling, 'bramble-warden', 0], ['formation', empty, 'bramble-warden', 0],
      ['cooldown', recovering, 'bramble-warden', 60_000], ['ready', strong('Ready'), 'tide-leviathan', 0],
      ['zone before patrol', closed(structuredClone(patrolling)), 'tide-leviathan', 0],
    ]
    for (const [label, state, id, at] of cases) {
      const view = publicState(state)
      const missing = unmet(challengeRequirements(view, id, at))
      expect(refusal(state, id, at), label).toBe(missing?.message ?? null)
    }
    expect(refusal(locked, 'prism-swarm')).toBe('Meet this portal’s combat or production requirement first.')
    expect(refusal(patrolling, 'bramble-warden')).toBe('Stop the current battle order before changing your formation or gear.')
    expect(refusal(empty, 'bramble-warden')).toBe('Add at least one Bud to your formation before a challenge.')
    expect(unmet(challengeRequirements(publicState(recovering), 'bramble-warden', 60_000))?.label).toBe('Ready in 29m 0s')
    expect(refusal(recovering, 'bramble-warden', 60_000)).toBe('Bramble Warden is recovering. Try again in 29m 0s.')
  })

  it('only the attempted challenge cools down, for exactly thirty minutes of game time', () => {
    const after = attempt(strong('Cooldown'), 'bramble-warden', 1_000)
    expect(refusal(after, 'bramble-warden', 1_000 + CHALLENGE_COOLDOWN_MS - 1)).toContain('recovering')
    expect(refusal(after, 'bramble-warden', 1_000 + CHALLENGE_COOLDOWN_MS)).toBeNull()
    expect(refusal(after, 'prism-swarm', 1_000)).toBeNull()
  })

  it('is validated as a command and in the MCP schema', () => {
    const command = { type: 'attemptChallenge', challengeId: 'tide-leviathan' }
    expect(() => assertGameCommand(command)).not.toThrow()
    expect(commandSchema.safeParse(command).success).toBe(true)
    for (const bad of [{ type: 'attemptChallenge' }, { type: 'attemptChallenge', challengeId: 'toString' }, { ...command, extra: 1 }]) {
      expect(() => assertGameCommand(bad)).toThrow(RuleError)
      expect(commandSchema.safeParse(bad).success).toBe(false)
    }
  })
})

describe('challenge rewards', () => {
  it('grants the first-clear reward once, then only the repeat reward, and never coins', () => {
    const start = strong('Rewards')
    const first = attempt(start, 'bramble-warden', 0)
    expect(first.challenges!['bramble-warden']).toMatchObject({ attempts: 1, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: true } })
    expect(first.inventory['portal-compound']).toBe(start.inventory['portal-compound'] + 6)
    const second = attempt(first, 'bramble-warden', CHALLENGE_COOLDOWN_MS)
    expect(second.challenges!['bramble-warden']).toMatchObject({ attempts: 2, clears: 2, firstClearAt: 0, lastAt: CHALLENGE_COOLDOWN_MS })
    expect(second.inventory['portal-compound']).toBe(first.inventory['portal-compound'])
    expect(second.inventory['portal-dust']).toBe(first.inventory['portal-dust'] + 2)
    expect(second.coins).toBe(start.coins)
    expect(second.stats.coinsEarned).toBe(start.stats.coinsEarned)
  })

  it('grants one max-bonus Tide Shell on the first Leviathan clear only', () => {
    const first = attempt(strong('Shell'), 'tide-leviathan', 0)
    const shells = (state: GameState) => state.equipment.filter((gear) => gear.definitionId === 'tide-shell')
    expect(shells(first)).toHaveLength(1)
    expect(shells(first)[0]).toMatchObject({ bonus: 6, slot: 'armor' })
    const again = attempt(first, 'tide-leviathan', CHALLENGE_COOLDOWN_MS)
    expect(shells(again)).toHaveLength(1)
    expect(again.inventory['tide-kelp']).toBe(first.inventory['tide-kelp'] + 2)
  })

  it('grants the Prism Compound first-clear reward only after both waves are won', () => {
    const start = strong('Prism')
    const won = attempt(start, 'prism-swarm', 0)
    expect(won.challenges!['prism-swarm'].last.waves).toHaveLength(2)
    expect(won.inventory['prism-compound']).toBe(start.inventory['prism-compound'] + 8)
  })

  it('grants nothing for a loss and keeps the first clear available', () => {
    const weak = preparedFixture('Weak', 0, ['spriglet'], 1)
    const lost = attempt(weak, 'tide-leviathan', 0)
    const record = lost.challenges!['tide-leviathan']
    expect(record).toMatchObject({ attempts: 1, clears: 0, lastAt: 0, last: { won: false } })
    expect(record.firstClearAt).toBeUndefined()
    expect(record.last.waves).toHaveLength(1)
    expect({ ...lost, challenges: undefined, rngCounter: 0, lastAt: 0 }).toEqual({ ...weak, rngCounter: 0 })
    // A loss still starts the cooldown, and a later win is still a first clear.
    expect(refusal(lost, 'tide-leviathan', 60_000)).toContain('recovering')
    const stronger = { ...structuredClone(strong('Weak')), challenges: lost.challenges }
    const cleared = attempt(stronger, 'tide-leviathan', CHALLENGE_COOLDOWN_MS)
    expect(cleared.challenges!['tide-leviathan']).toMatchObject({ attempts: 2, clears: 1, firstClearAt: CHALLENGE_COOLDOWN_MS })
    expect(cleared.equipment.some((gear) => gear.definitionId === 'tide-shell')).toBe(true)
  })

  it('is deterministic for a given state', () => {
    const state = preparedFixture('Same', 0, ['coilbit', 'pebbleback', 'tinwhisker', 'spriglet'], 10)
    expect(attempt(structuredClone(state), 'bramble-warden')).toEqual(attempt(structuredClone(state), 'bramble-warden'))
  })
})

/** Remaining health of each surviving left-side unit after a battle, read independently from its events. */
function survivors(result: BattleResult): Record<string, number> {
  const left = [...result.initial!.left.buds, result.initial!.left.commander]
  const health: Record<string, number> = {}
  // The reserve Tender is halved by the roster; Buds are fought as recorded.
  for (const unit of left) health[unit.id] = unit.id === 'tender' && result.initial!.left.buds.length > 0 ? Math.floor(unit.health / 2) : unit.health
  const fallen = new Set<string>()
  for (const event of result.events) {
    if (event.target && event.health !== undefined && event.target.startsWith('left:')) health[event.target.slice(5)] = event.health
    if (event.type === 'defeat' && event.actor?.startsWith('left:')) fallen.add(event.actor.slice(5))
  }
  return Object.fromEntries(Object.entries(health).filter(([id]) => !fallen.has(id)))
}

describe('Prism Swarm waves', () => {
  it('carries remaining health between waves, keeps defeated Buds out and fields fresh foes', () => {
    let checked = 0
    let sawDamage = false
    let sawFallen = false
    for (let index = 0; index < 60 && checked < 8; index += 1) {
      const state = preparedFixture(`carry-${index}`, 0, ['shardram', 'pebbleback', 'latticelark', 'spriglet'], 12)
      const [first, second] = attempt(state, 'prism-swarm').challenges!['prism-swarm'].last.waves
      if (first.winner !== 'left' || !second) continue
      checked += 1
      const left = survivors(first)
      const next = second.initial!
      const reserve = Object.keys(left).includes('tender') && next.left.buds.length > 0
      expect(next.left.buds.map((unit) => unit.id)).toEqual(Object.keys(left).filter((id) => id !== 'tender'))
      for (const unit of next.left.buds) expect(unit.health).toBe(left[unit.id])
      expect(next.left.commander.health).toBe(reserve ? left.tender * 2 : left.tender)
      expect(next.left.buds.length).toBeLessThanOrEqual(first.initial!.left.buds.length)
      sawDamage ||= next.left.buds.some((unit) => unit.health < first.initial!.left.buds.find((entry) => entry.id === unit.id)!.health)
      sawFallen ||= next.left.buds.length < first.initial!.left.buds.length
      // Foes are fresh every wave: the same scaled stats as the first wave's species, at full health.
      expect(first.initial!.right.commander.health).toBe(second.initial!.right.commander.health)
      expect(second.initial!.right.buds[1].speciesId).toBe('latticelark')
    }
    expect(checked).toBeGreaterThan(0)
    expect(sawDamage).toBe(true)
    expect(sawFallen).toBe(true)
  })

  it('ends the attempt after a lost wave', () => {
    const lost = attempt(preparedFixture('Fragile', 0, ['spriglet'], 1), 'prism-swarm').challenges!['prism-swarm']
    expect(lost.last.won).toBe(false)
    expect(lost.last.waves).toHaveLength(1)
  })
})

describe('preparation changes the outcome', () => {
  it('Bramble Warden: a Pierce front beats the same-size team without Pierce by at least 30 points', () => {
    const pierce = winRate('bramble-warden', ['coilbit', 'pebbleback', 'tinwhisker', 'spriglet'], 10)
    const plain = winRate('bramble-warden', ['tinwhisker', 'pebbleback', 'spriglet', 'whispermoth'], 10)
    expect(pierce - plain).toBeGreaterThanOrEqual(30)
    expect(pierce).toBeGreaterThanOrEqual(50)
  })

  it('Prism Swarm: Bulwark and Second Wind beat the same-size team without them by at least 30 points', () => {
    const prepared = winRate('prism-swarm', ['shardram', 'pebbleback', 'latticelark', 'spriglet'], 12)
    const plain = winRate('prism-swarm', ['coilbit', 'tinwhisker', 'mirrorgill', 'whispermoth'], 12)
    expect(prepared - plain).toBeGreaterThanOrEqual(30)
    expect(prepared).toBeGreaterThanOrEqual(50)
  })

  it('Tide Leviathan: a full prepared lineup clears most attempts and a short one rarely does', () => {
    expect(winRate('tide-leviathan', ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram'], 15)).toBeGreaterThanOrEqual(70)
    expect(winRate('tide-leviathan', ['breakwater', 'mirrorgill', 'whispermoth'], 15)).toBeLessThanOrEqual(10)
  })

  it('an unprepared progressed fixture mostly cannot clear any challenge', () => {
    for (const id of Object.keys(CHALLENGES)) {
      let wins = 0
      for (let index = 0; index < 30; index += 1) {
        const state = progressedFixture(`raw-${index}`, 0)
        expect(buildFormation(state).buds).toHaveLength(2)
        wins += Number(attempt(state, id).challenges![id].last.won)
      }
      expect(wins, id).toBeLessThanOrEqual(6)
    }
  })
})
