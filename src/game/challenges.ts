import { CHALLENGE_COOLDOWN_MS, CHALLENGES, GEAR_DEFINITIONS, SPECIES, ZONES, itemLabel } from '../data/catalog.ts'
import type { Challenge, ChallengeReward } from '../data/catalog.ts'
import { activityAssigned } from './breeding.ts'
import { battleRoster, buildFormation, resolveBattle } from './battle.ts'
import { wildUnit } from './encounters.ts'
import { note } from './journal.ts'
import { requireRule, RULES_VERSION, TENDER_ID } from './limits.ts'
import { awardGear, awardItems } from './progression.ts'
import { eventRandom, instanceId } from './random.ts'
import { BATTLE_IDLE_MESSAGE, requireMet } from './requirements.ts'
import type { Requirement } from './requirements.ts'
import type { BattleResult, BattleTeam, BattleUnit, GameState, PlayerView } from './types.ts'

const ZONE_MESSAGE = 'Meet this portal’s combat or production requirement first.'
const LANE = 'challenge'

function remaining(ms: number): string {
  const seconds = Math.ceil(ms / 1_000)
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`
}

/**
 * The single owner of every "can this challenge be attempted" rule, in command order. `now` is game time
 * (the state's own clock by default), used only for the repeat cooldown.
 */
export function challengeRequirements(state: PlayerView, id: string, now = state.lastAt): Requirement[] {
  const challenge = CHALLENGES[id]
  const patrol = state.activities[TENDER_ID]
  const wait = Math.max(0, (state.challenges?.[id]?.lastAt ?? -Infinity) + CHALLENGE_COOLDOWN_MS - now)
  return [
    { kind: 'zone', met: state.unlockedZones.includes(challenge.zoneId), label: `${ZONES[challenge.zoneId].name} access`, message: ZONE_MESSAGE, zoneId: challenge.zoneId },
    { kind: 'challenge', met: patrol?.order.kind !== 'battle' || !activityAssigned(patrol), label: 'Stop the patrol first', message: BATTLE_IDLE_MESSAGE },
    { kind: 'challenge', met: state.formation.length >= 1, label: 'Add a Bud to your formation', message: 'Add at least one Bud to your formation before a challenge.' },
    {
      kind: 'challenge', met: wait === 0, label: `Ready in ${remaining(wait)}`,
      message: `${challenge.name} is recovering. Try again in ${remaining(wait)}.`,
    },
  ]
}

/** Fixed species stats, without levels or XP, scaled for this challenge; the last species is commander. Shared with scouting. */
export function challengeFoeTeam(challenge: Challenge, species: readonly string[]): BattleTeam {
  const unit = (speciesId: string, id: string): BattleUnit => {
    const base = wildUnit(SPECIES[speciesId], id)
    return {
      ...base,
      attack: Math.max(1, Math.round(base.attack * challenge.foeScale.attack)),
      health: Math.max(1, Math.round(base.health * challenge.foeScale.health)),
    }
  }
  return { buds: species.slice(0, -1).map((id, index) => unit(id, `foe-${index}`)), commander: unit(species[species.length - 1], 'foe-commander') }
}

/**
 * The player's team for the next wave: defeated units stay out and survivors keep their remaining health
 * (healed or boosted amounts included). Attack bonuses from abilities are not kept. A reserve Tender is
 * halved by the roster, so the raw health is doubled to land on the remaining health.
 */
function carryOver(team: BattleTeam, result: BattleResult): BattleTeam {
  const health = new Map(battleRoster(team, 'left', RULES_VERSION).map((unit) => [unit.id, unit.health]))
  const fallen = new Set<string>()
  for (const event of result.events) {
    if (event.target && event.health !== undefined) health.set(event.target, event.health)
    if (event.type === 'defeat' && event.actor) fallen.add(event.actor)
  }
  const left = (unit: BattleUnit) => health.get(`left:${unit.id}`) ?? unit.health
  const buds = team.buds.filter((unit) => !fallen.has(`left:${unit.id}`)).map((unit) => ({ ...unit, health: left(unit) }))
  const reserve = team.commander.id === TENDER_ID && buds.length > 0
  const commander = { ...team.commander, health: reserve ? Math.min(team.commander.health, left(team.commander) * 2) : left(team.commander) }
  return { buds, commander }
}

/**
 * Fights the waves in order against fresh foes, drawing one battle seed per wave from `nextSeed`. The team's survivors
 * and their remaining health carry from wave to wave; the first lost or drawn wave ends the fight. Shared with the C04R harness.
 */
export function fightWaves(team: BattleTeam, challenge: Challenge, nextSeed: () => string): BattleResult[] {
  const waves: BattleResult[] = []
  for (const species of challenge.waves) {
    const result = resolveBattle(team, challengeFoeTeam(challenge, species), nextSeed())
    waves.push(result)
    if (result.winner !== 'left') break
    team = carryOver(team, result)
  }
  return waves
}

function grant(state: GameState, reward: ChallengeReward): string[] {
  const names: string[] = []
  for (const [item, quantity] of Object.entries(reward.items ?? {})) {
    awardItems(state, LANE, item, quantity)
    names.push(`${itemLabel(item)} ×${quantity}`)
  }
  if (reward.gearId) {
    const definition = GEAR_DEFINITIONS[reward.gearId]
    awardGear(state, LANE, {
      id: instanceId(state, 'gear'), definitionId: reward.gearId, slot: definition.slot,
      bonus: definition.maxBonus, technique: definition.techniques[0],
    })
    names.push(`${definition.name} +${definition.maxBonus}`)
  }
  return names
}

/**
 * Fights the waves in order against fresh foes. The player's survivors and their remaining health carry from
 * wave to wave; a lost or drawn wave ends the attempt. The first clear grants its reward once, later clears
 * the repeat reward, and a loss grants nothing. Nothing here ever grants coins.
 */
export function attemptChallenge(state: GameState, id: string): string {
  requireRule(Object.hasOwn(CHALLENGES, id), 'Unknown challenge.')
  requireMet(challengeRequirements(state, id))
  const challenge = CHALLENGES[id]
  const random = eventRandom(state, 'challenge')
  const waves = fightWaves(buildFormation(state), challenge, () => random().toString())
  const won = waves.length === challenge.waves.length && waves[waves.length - 1].winner === 'left'
  const record = state.challenges?.[id]
  const first = won && record?.firstClearAt === undefined
  const rewards = won ? grant(state, first ? challenge.firstClear : challenge.repeat) : []
  state.challenges ??= {}
  state.challenges[id] = {
    attempts: (record?.attempts ?? 0) + 1,
    clears: (record?.clears ?? 0) + Number(won),
    ...(record?.firstClearAt !== undefined ? { firstClearAt: record.firstClearAt } : first ? { firstClearAt: state.lastAt } : {}),
    lastAt: state.lastAt,
    last: { won, waves },
  }
  if (first) note(state, { at: state.lastAt, kind: 'challenge', challengeId: id })
  if (!won) return `${challenge.name} defeated you in wave ${waves.length} of ${challenge.waves.length}. No rewards.`
  return `${challenge.name} cleared${first ? ` — title earned: ${challenge.title}` : ''}. Rewards: ${rewards.join(', ')}.`
}
