import { GEAR_DEFINITIONS, SPECIES } from '../data/catalog.ts'
import { requireRule, RULES_VERSION, TENDER_ID } from './limits.ts'
import { budLevelForXp, levelForXp } from './progression.ts'
import { sourceFor } from './random.ts'
import type { BattleEvent, BattleResult, BattleTeam, BattleUnit, Bud, CombatSkill, Gear, PlayerView } from './types.ts'

export const MAX_BATTLE_ROUNDS = 30
const MAX_UNIT_STAT = 100
/** Command aura rate for battle rules version 2 (candidate C1). Only the experiments harness overrides it, per call. */
export const COMMAND_AURA = 0.15
/** Support volley rate for battle rules version 2 (candidate S1). Only the experiments harness overrides it, per call. */
export const SUPPORT_VOLLEY = 0.25

export function getLoadout(state: PlayerView): { weapon?: Gear; armor?: Gear; discipline: CombatSkill; support: boolean } {
  const weapon = state.equipment.find((gear) => gear.id === state.loadout.weapon)
  const armor = state.equipment.find((gear) => gear.id === state.loadout.armor)
  const discipline = weapon ? GEAR_DEFINITIONS[weapon.definitionId].skill ?? 'Melee' : 'Melee'
  const support = armor !== undefined && GEAR_DEFINITIONS[armor.definitionId].skill === 'Resonance'
  return { weapon, armor, discipline, support }
}

export function budCombatStats(bud: Bud): BattleUnit {
  const definition = SPECIES[bud.speciesId]
  const level = budLevelForXp(bud.xp)
  return {
    id: bud.id,
    name: definition.name,
    speciesId: definition.id,
    affinity: definition.affinity,
    attack: definition.attack + Math.floor(bud.ivs.attack / 5) + Math.floor(level / 10) + Number(bud.trait === 'Keen'),
    health: definition.health + Math.floor(bud.ivs.health / 3) + Math.floor(level / 5) + 2 * Number(bud.trait === 'Stalwart'),
    ability: definition.ability,
    technique: bud.technique,
  }
}

export function buildFormation(state: PlayerView): BattleTeam {
  const { weapon, armor, discipline, support } = getLoadout(state)
  return {
    buds: state.formation.map((id) => {
      const bud = state.buds.find((entry) => entry.id === id)
      requireRule(bud, 'A formation member is missing.')
      return budCombatStats(bud)
    }),
    commander: {
      id: TENDER_ID,
      name: state.name,
      attack: 4 + (weapon?.bonus ?? 0) + Math.floor(levelForXp(state.xp[discipline]) / 4),
      health: 16 + (armor?.bonus ?? 0) + Math.floor(levelForXp(state.xp.Vitality) / 2),
      ability: armor?.technique ?? (support ? 'Mend' : undefined),
      technique: weapon?.technique,
    },
  }
}

/**
 * The effective fighting roster of one team (Buds in order, commander last) with side-prefixed ids.
 * Version 1 uses recorded stats as they are. Version 2 halves a Tender who leads at least one Bud
 * (reserve Tender) and grants each of that Tender's Buds the Command aura from the raw Tender attack.
 * Shared by the resolver and by playback so both always agree on the stats a result was fought with.
 */
export function battleRoster(team: BattleTeam, side: string, version: number, aura = COMMAND_AURA): BattleUnit[] {
  const reserve = version >= 2 && team.commander.id === TENDER_ID && team.buds.length > 0
  const bonus = reserve ? Math.floor(team.commander.attack * aura) : 0
  const buds = team.buds.map((unit) => ({
    ...unit, id: `${side}:${unit.id}`, attack: reserve ? Math.min(MAX_UNIT_STAT, unit.attack + bonus) : unit.attack,
  }))
  const commander = {
    ...team.commander, id: `${side}:${team.commander.id}`,
    attack: reserve ? Math.max(1, Math.floor(team.commander.attack / 2)) : team.commander.attack,
    health: reserve ? Math.max(1, Math.floor(team.commander.health / 2)) : team.commander.health,
  }
  return [...buds, commander]
}

interface Fighter extends BattleUnit {
  hp: number
  shield: number
  entered: boolean
  strike: number
  mend: number
}

export function resolveBattle(
  left: BattleTeam, right: BattleTeam, seed: string, options: { effects?: boolean; aura?: number; volley?: number } = {},
): BattleResult {
  const random = sourceFor(seed, 'battle', RULES_VERSION)
  const events: BattleEvent[] = []
  const effects = options.effects !== false
  const aura = options.aura ?? COMMAND_AURA
  requireRule(Number.isFinite(aura) && aura >= 0, 'Invalid command aura.')
  const volley = options.volley ?? SUPPORT_VOLLEY
  requireRule(Number.isFinite(volley) && volley >= 0, 'Invalid support volley.')
  function fighters(team: BattleTeam, side: string): Fighter[] {
    const units = [...team.buds, team.commander]
    requireRule(team.buds.length <= 5 && new Set(units.map((unit) => unit.id)).size === units.length, 'Invalid battle formation.')
    for (const unit of units) {
      requireRule(
        Number.isSafeInteger(unit.attack) && unit.attack >= 0 && unit.attack <= MAX_UNIT_STAT
        && Number.isSafeInteger(unit.health) && unit.health >= 1 && unit.health <= MAX_UNIT_STAT,
        'Invalid battle stats.',
      )
    }
    return battleRoster(team, side, RULES_VERSION, aura).map((unit) => {
      const tags = effects ? [unit.ability, unit.technique] : []
      return {
        ...unit, hp: unit.health, entered: false,
        shield: tags.filter((tag) => tag === 'Guard').length,
        strike: tags.filter((tag) => tag === 'Strike').length,
        mend: tags.filter((tag) => tag === 'Mend').length,
      }
    })
  }

  const teams = [fighters(left, 'left'), fighters(right, 'right')]
  const commanders = teams.map((team) => team[team.length - 1])
  for (const [index, team] of [left, right].entries()) {
    if (team.commander.id !== TENDER_ID) continue
    teams[index].slice(0, -1).forEach((bud, position) => {
      const amount = bud.attack - team.buds[position].attack
      // Only a real gain is shown: a low-attack Tender's aura rounds to nothing and has no effect.
      if (amount > 0) events.push({
        type: 'ability', round: 1, actor: commanders[index].id, target: bud.id, amount, effect: 'Command',
        text: `${commanders[index].name} commands ${bud.name}: +${amount} attack.`,
      })
    })
  }
  let rounds = 0
  for (let round = 1; round <= MAX_BATTLE_ROUNDS; round += 1) {
    if (!teams[0].length || !teams[1].length) break
    rounds = round
    const actors = [teams[0][0], teams[1][0]]
    for (const actor of actors) {
      if (actor.entered) continue
      actor.entered = true
      events.push({ type: 'enter', round, actor: actor.id, text: `${actor.name} enters the frontline.` })
      if (actor.shield) events.push({ type: 'ability', round, actor: actor.id, effect: 'Guard', amount: actor.shield, text: `${actor.name} braces for the first hit.` })
    }

    // One seeded, side-agnostic initiative draw per round. A unit defeated by the first strike never strikes back.
    const first = random.quick() < 0.5 ? 0 : 1
    const order = [first, 1 - first]

    // Support volley: Buds behind the frontline (never the commander) hit the enemy frontliner before the exchange.
    // It ignores and keeps Guard and Strike and draws no random number. A kill ends that side's volley and the pair's exchange.
    let volleyKill = false
    for (const index of order) {
      const target = actors[1 - index]
      if (actors[index].hp <= 0 || target.hp <= 0) continue
      for (const supporter of teams[index]) {
        if (supporter === actors[index] || supporter.id === commanders[index].id || supporter.hp <= 0) continue
        const damage = Math.max(1, Math.floor(supporter.attack * volley))
        target.hp -= damage
        events.push({ type: 'hit', round, actor: supporter.id, target: target.id, amount: damage, health: Math.max(0, target.hp), effect: 'Volley', text: `${supporter.name} volleys ${damage} damage at ${target.name}.` })
        if (target.hp <= 0) {
          teams[1 - index].shift()
          events.push({ type: 'defeat', round, actor: target.id, text: `${target.name} is defeated.` })
          volleyKill = true
          break
        }
      }
    }

    for (const index of volleyKill ? [] : order) {
      const actor = actors[index]
      const target = actors[1 - index]
      const damage = Math.max(0, actor.attack + actor.strike - target.shield)
      if (actor.strike) events.push({ type: 'ability', round, actor: actor.id, effect: 'Strike', amount: actor.strike, text: `${actor.name} uses Strike.` })
      actor.strike = 0
      target.shield = 0
      target.hp -= damage
      events.push({ type: 'hit', round, actor: actor.id, target: target.id, amount: damage, health: Math.max(0, target.hp), text: `${actor.name} deals ${damage} damage to ${target.name}.` })
      if (target.hp <= 0) {
        teams[1 - index].shift()
        events.push({ type: 'defeat', round, actor: target.id, text: `${target.name} is defeated.` })
        break
      }
    }

    for (const index of order) {
      const actor = actors[index]
      if (actor.hp <= 0) continue
      const commander = commanders[index]
      const healer = actor.mend > 0 ? actor : commander
      const sameAffinity = actor.affinity !== undefined && teams[index][1]?.affinity === actor.affinity
      const healing = Math.min(actor.health - actor.hp, healer.mend * (sameAffinity ? 3 : 2))
      if (healing > 0) {
        actor.hp += healing
        healer.mend = 0
        events.push({ type: 'ability', round, actor: healer.id, target: actor.id, amount: healing, effect: 'Mend', health: actor.hp, text: `${healer.name} restores ${healing} health to ${actor.name}.` })
      }
    }
  }

  // Mutual knockout cannot happen. A side with no units loses; both sides standing after the round cap is a draw.
  const winner = !teams[0].length ? 'right' : !teams[1].length ? 'left' : 'draw'
  events.push({ type: 'end', round: rounds, text: winner === 'draw' ? 'The battle is a draw.' : `${winner === 'left' ? 'Left' : 'Right'} team wins.` })
  return { version: RULES_VERSION, winner, rounds, events, initial: structuredClone({ left, right }) }
}
