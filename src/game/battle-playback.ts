import { battleRoster } from './battle.ts'
import type { BattleEvent, BattleResult, BattleTeam, BattleUnit } from './types.ts'

export interface PlaybackUnit extends BattleUnit {
  hp: number
  shield: number
  defeated: boolean
  commander: boolean
}

export interface PlaybackFrame {
  left: PlaybackUnit[]
  right: PlaybackUnit[]
  event: BattleEvent | null
  finished: boolean
}

/** Projects a recorded result only. It never resolves combat or grants rewards. */
export function battleFrame(result: BattleResult, eventCount: number): PlaybackFrame | null {
  if (!result.initial) return null
  const units = (team: BattleTeam, side: string): PlaybackUnit[] => battleRoster(team, side, result.version).map((unit, index, roster) => ({
    ...unit, hp: unit.health, shield: 0, defeated: false, commander: index === roster.length - 1,
  }))
  const left = units(result.initial.left, 'left')
  const right = units(result.initial.right, 'right')
  const byId = new Map([...left, ...right].map((unit) => [unit.id, unit]))
  const count = Math.max(0, Math.min(result.events.length, Math.floor(eventCount)))
  // A Pierce event is followed by the attack that ignores Guard, which stays up.
  let pierced: string | undefined
  for (const event of result.events.slice(0, count)) {
    const actor = event.actor ? byId.get(event.actor) : undefined
    const target = event.target ? byId.get(event.target) : undefined
    if (event.type === 'hit' && target) {
      target.hp = event.health ?? Math.max(0, target.hp - (event.amount ?? 0))
      if (pierced !== target.id) target.shield = 0
      pierced = undefined
    } else if (event.type === 'ability' && (event.effect === 'Mend' || event.effect === 'Second Wind') && target) {
      target.hp = event.health ?? Math.min(target.health, target.hp + (event.amount ?? 0))
    } else if (event.type === 'ability' && event.effect === 'Pierce') {
      pierced = event.target
    } else if (event.type === 'ability' && (event.effect === 'Rally' || event.effect === 'Avenge') && target) {
      target.attack += event.amount ?? 0
    } else if (event.type === 'ability' && event.effect === 'Bulwark' && actor) {
      actor.shield += event.amount ?? 0
    } else if (event.type === 'ability' && event.effect === 'Last Gift' && target) {
      target.health += event.amount ?? 0
      target.hp = event.health ?? target.hp + (event.amount ?? 0)
    } else if (event.type === 'ability' && event.effect === 'Guard' && actor) {
      actor.shield = event.amount ?? 0
    } else if (event.type === 'defeat' && actor) {
      actor.hp = 0
      actor.defeated = true
    }
  }
  return { left, right, event: result.events[count - 1] ?? null, finished: count === result.events.length }
}

export interface KeyMoment {
  /** Index of the recorded event this moment describes. */
  index: number
  text: string
}

/** "Source → Target: Effect amount (HP n)" for every ability and defeat, projected from recorded events only. */
export function keyMoments(result: BattleResult): KeyMoment[] {
  const moments: KeyMoment[] = []
  result.events.forEach((event, index) => {
    if (event.type !== 'ability' && event.type !== 'defeat') return
    const frame = battleFrame(result, index + 1)
    if (!frame) return
    const units = [...frame.left, ...frame.right]
    const name = (id?: string) => units.find((unit) => unit.id === id)?.name ?? 'Unknown'
    const targetId = event.type === 'defeat' ? event.actor : event.target ?? event.actor
    // A defeat records only the fallen unit; its source is the attacker of the hit that dropped it.
    const sourceId = event.type === 'defeat'
      ? result.events.slice(0, index).findLast((entry) => entry.type === 'hit' && entry.target === event.actor)?.actor : event.actor
    const effect = event.type === 'defeat' ? 'Defeat' : event.effect ?? 'Ability'
    const amount = event.type === 'ability' && event.amount !== undefined ? ` ${event.amount}` : ''
    moments.push({ index, text: `${name(sourceId)} → ${name(targetId)}: ${effect}${amount} (HP ${units.find((unit) => unit.id === targetId)?.hp ?? 0})` })
  })
  return moments
}
