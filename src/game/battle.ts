import { ABILITIES, GEAR_DEFINITIONS, SPECIES } from '../data/catalog.ts'
import { requireRule, RULES_VERSION, TENDER_ID } from './limits.ts'
import { budLevelForXp, levelForXp } from './progression.ts'
import { sourceFor } from './random.ts'
import type { BattleEvent, BattleResult, BattleTeam, BattleUnit, Bud, CombatSkill, Gear, PlayerView } from './types.ts'

export const MAX_BATTLE_ROUNDS = 30
const MAX_UNIT_STAT = 100
/** Command aura rate for battle rules version 2 (candidate C1). Only the experiments harness overrides it, per call. */
export const COMMAND_AURA = 0.15
/** Share of attack and health a reserve Tender in champion stance keeps. Only the experiments harness overrides it, per call. */
export const CHAMPION_SHARE = 1
/** Ability amount multiplier: candidate K2 (doubled), accepted by the owner on December 1, 2026. */
export const ABILITY_SCALE = 2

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
    signature: definition.signature,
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
export function battleRoster(
  team: BattleTeam, side: string, version: number, aura = COMMAND_AURA, championShare = CHAMPION_SHARE,
): BattleUnit[] {
  const reserve = version >= 2 && team.commander.id === TENDER_ID && team.buds.length > 0
  const champion = reserve && team.commander.stance === 'champion'
  const bonus = reserve && !champion ? Math.floor(team.commander.attack * aura) : 0
  const keep = (stat: number) => Math.max(1, Math.floor(champion ? stat * championShare : stat / 2))
  const buds = team.buds.map((unit) => ({
    ...unit, id: `${side}:${unit.id}`, attack: reserve && !champion ? Math.min(MAX_UNIT_STAT, unit.attack + bonus) : unit.attack,
  }))
  const commander = {
    ...team.commander, id: `${side}:${team.commander.id}`,
    attack: reserve ? keep(team.commander.attack) : team.commander.attack,
    health: reserve ? keep(team.commander.health) : team.commander.health,
  }
  return [...buds, commander]
}

interface Fighter extends BattleUnit {
  hp: number
  shield: number
  entered: boolean
  strike: number
  mend: number
  /** Uses of the signature ability so far; each ability has a limit in the catalog. */
  used: number
}

export function resolveBattle(
  left: BattleTeam, right: BattleTeam, seed: string, options: { effects?: boolean; aura?: number; championShare?: number; abilityScale?: number } = {},
): BattleResult {
  const random = sourceFor(seed, 'battle', RULES_VERSION)
  const events: BattleEvent[] = []
  const effects = options.effects !== false
  const aura = options.aura ?? COMMAND_AURA
  requireRule(Number.isFinite(aura) && aura >= 0, 'Invalid command aura.')
  // Harness only: the share a champion-stance reserve Tender keeps.
  const championShare = options.championShare ?? CHAMPION_SHARE
  requireRule(Number.isFinite(championShare) && championShare > 0 && championShare <= 1, 'Invalid champion share.')
  // Harness only: scale 1 is candidate K1, 2 is K2. Pierce has no amount and is unaffected.
  const scale = options.abilityScale ?? ABILITY_SCALE
  requireRule(Number.isSafeInteger(scale) && scale >= 1, 'Invalid ability scale.')
  const amountOf = (id: keyof typeof ABILITIES) => ABILITIES[id].amount * scale
  function fighters(team: BattleTeam, side: string): Fighter[] {
    const units = [...team.buds, team.commander]
    requireRule(team.buds.length <= 5 && new Set(units.map((unit) => unit.id)).size === units.length, 'Invalid battle formation.')
    for (const unit of units) {
      requireRule(unit.signature === undefined || Object.hasOwn(ABILITIES, unit.signature), 'Invalid battle ability.')
      requireRule(
        Number.isSafeInteger(unit.attack) && unit.attack >= 0 && unit.attack <= MAX_UNIT_STAT
        && Number.isSafeInteger(unit.health) && unit.health >= 1 && unit.health <= MAX_UNIT_STAT,
        'Invalid battle stats.',
      )
    }
    return battleRoster(team, side, RULES_VERSION, aura, championShare).map((unit) => {
      const tags = effects ? [unit.ability, unit.technique] : []
      return {
        ...unit, hp: unit.health, entered: false, used: 0, signature: effects ? unit.signature : undefined,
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
  // Battle-start triggers: left team then right, front to back, before the first round.
  for (const team of teams) {
    for (const unit of team) {
      if (unit.signature !== 'rally' || unit.used >= ABILITIES.rally.limit) continue
      unit.used += 1
      const amount = amountOf('rally')
      for (const ally of team) {
        if (ally === unit || ally.affinity === undefined || ally.affinity !== unit.affinity) continue
        ally.attack += amount
        events.push({ type: 'ability', round: 1, actor: unit.id, target: ally.id, amount, effect: 'Rally', text: `${unit.name} rallies ${ally.name}: +${amount} attack.` })
      }
    }
  }

  // Defeat triggers, immediately after the defeat event: Avenge on surviving allies in team order, then the fallen unit's Last Gift.
  function onDefeat(side: number, fallen: Fighter, round: number) {
    for (const ally of teams[side]) {
      if (ally.signature !== 'avenge' || ally.used >= ABILITIES.avenge.limit) continue
      ally.used += 1
      const amount = amountOf('avenge')
      ally.attack += amount
      events.push({ type: 'ability', round, actor: ally.id, target: ally.id, amount, effect: 'Avenge', text: `${ally.name} avenges ${fallen.name}: +${amount} attack.` })
    }
    const next = teams[side][0]
    if (fallen.signature === 'last-gift' && fallen.used < ABILITIES['last-gift'].limit && next) {
      fallen.used += 1
      const amount = amountOf('last-gift')
      next.health += amount
      next.hp += amount
      events.push({ type: 'ability', round, actor: fallen.id, target: next.id, amount, effect: 'Last Gift', health: next.hp, text: `${fallen.name} gives ${next.name} a last gift: +${amount} health.` })
    }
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
      if (actor.signature === 'bulwark' && actor.used < ABILITIES.bulwark.limit) {
        actor.used += 1
        const amount = amountOf('bulwark')
        actor.shield += amount
        events.push({ type: 'ability', round, actor: actor.id, target: actor.id, amount, effect: 'Bulwark', text: `${actor.name} sets a Bulwark: +${amount} Guard.` })
      }
    }

    // One seeded, side-agnostic initiative draw per round. A unit defeated by the first strike never strikes back.
    const first = random.quick() < 0.5 ? 0 : 1
    const order = [first, 1 - first]
    for (const index of order) {
      const actor = actors[index]
      const target = actors[1 - index]
      // Pierce: the first attack ignores the enemy Guard, which is not consumed. The use is spent on that attack either way.
      const pierce = actor.signature === 'pierce' && actor.used < ABILITIES.pierce.limit
      if (pierce) actor.used += 1
      const pierced = pierce && target.shield > 0
      const damage = Math.max(0, actor.attack + actor.strike - (pierced ? 0 : target.shield))
      if (actor.strike) events.push({ type: 'ability', round, actor: actor.id, effect: 'Strike', amount: actor.strike, text: `${actor.name} uses Strike.` })
      if (pierced) events.push({ type: 'ability', round, actor: actor.id, target: target.id, amount: target.shield, effect: 'Pierce', text: `${actor.name} pierces ${target.name}'s Guard.` })
      actor.strike = 0
      if (!pierced) target.shield = 0
      target.hp -= damage
      events.push({ type: 'hit', round, actor: actor.id, target: target.id, amount: damage, health: Math.max(0, target.hp), text: `${actor.name} deals ${damage} damage to ${target.name}.` })
      if (target.hp <= 0) {
        teams[1 - index].shift()
        events.push({ type: 'defeat', round, actor: target.id, text: `${target.name} is defeated.` })
        onDefeat(1 - index, target, round)
        break
      }
      if (target.signature === 'second-wind' && target.used < ABILITIES['second-wind'].limit && target.hp * 2 <= target.health) {
        target.used += 1
        const amount = Math.min(target.health - target.hp, amountOf('second-wind'))
        target.hp += amount
        events.push({ type: 'ability', round, actor: target.id, target: target.id, amount, effect: 'Second Wind', health: target.hp, text: `${target.name} catches a second wind: +${amount} health.` })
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
