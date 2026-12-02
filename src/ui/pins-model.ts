import type { PlayerView } from '../game/types.ts'
import { trackedGoal, type Goal } from './goals-model.ts'
import { objectiveMilestones, type Milestone } from './objectives-model.ts'

// Matches the existing three-card goal shortlist and three saved-configuration slots.
export const MAX_PINS = 3

/** Store only bounded identifiers. Unknown versions remain removable, never completed by inference. */
export function parsePins(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id): id is string => typeof id === 'string'
    && /^(goal|objective):[a-zA-Z0-9:-]{1,100}$/.test(id)))].slice(0, MAX_PINS)
}

export function togglePin(pins: readonly string[], id: string): string[] {
  const current = parsePins(pins)
  if (current.includes(id)) return current.filter((entry) => entry !== id)
  return parsePins([...current, id])
}

export type PinnedTarget =
  | { id: string; kind: 'goal'; goal: Goal; complete: boolean }
  | { id: string; kind: 'objective'; objective: Milestone }
  | { id: string; kind: 'unavailable' }

export function pinnedTargets(state: PlayerView, pins: readonly string[]): PinnedTarget[] {
  const milestones = objectiveMilestones(state)
  return parsePins(pins).map((id): PinnedTarget => {
    if (id.startsWith('objective:')) {
      const objective = milestones.find((entry) => entry.id === id.slice('objective:'.length))
      if (objective) return { id, kind: 'objective', objective }
    } else if (id.startsWith('goal:')) {
      const target = trackedGoal(state, id.slice('goal:'.length))
      if (target) return { id, kind: 'goal', ...target }
    }
    return { id, kind: 'unavailable' }
  })
}
