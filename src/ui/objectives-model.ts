import { CHALLENGES, SPECIES, ZONES } from '../data/index.ts'
import { challengeRequirements } from '../game/challenges.ts'
import { levelForXp } from '../game/progression.ts'
import { zoneRequirements } from '../game/requirements.ts'
import type { PlayerView, Skill, ZoneId } from '../game/types.ts'
import { discoveredSpecies } from './statistics-model.ts'

export interface ObjectiveTarget { id: string; label: string; href: string }
export interface Milestone {
  id: string
  title: string
  detail: string
  done: number
  total: number
  complete: boolean
  missing: ObjectiveTarget[]
  requirements: string[]
  action: { href: string; label: string }
  /** Present only for the bounded mastery section in Statistics. */
  masteryGroup?: 'progression' | 'production' | 'combat'
}

// V1 completion conditions stay fixed when new content is authored. Names, preparation and other
// content details still come from the canonical definitions; these lists contain only target IDs.
const COLLECTION_V1 = [
  ['earth', ['pebbleback', 'coilbit', 'spriglet', 'whispermoth', 'tinwhisker']],
  ['glassreach', ['coilbit', 'shardram', 'sparkshrew', 'latticelark', 'mirrorgill', 'beaconorb']],
  ['hollowtide', ['mirrorgill', 'breakwater', 'voltrail', 'kelpkeeper', 'chantfin', 'roothalo']],
] as const satisfies readonly (readonly [ZoneId, readonly string[]])[]
const CHALLENGE_V1 = ['bramble-warden', 'prism-swarm', 'tide-leviathan'] as const
// These are fixed earned-level targets, not moving catalog caps. Future skills or changed mastery
// rules require new objective versions; they cannot silently change the conditions of these IDs.
const PRODUCTION_V1 = ['Mining', 'Woodcutting', 'Fishing', 'Farming', 'Crafting', 'Cooking', 'Synthesis'] as const satisfies readonly Skill[]
const COMBAT_V1 = ['Melee', 'Ranged', 'Resonance', 'Vitality'] as const satisfies readonly Skill[]

function skillMilestone(state: PlayerView, id: string, title: string, detail: string, skills: readonly Skill[], level: number, masteryGroup: Milestone['masteryGroup']): Milestone {
  const current = skills.map(skill => ({ skill, level: levelForXp(state.xp[skill]) }))
  const missing = current.filter(entry => entry.level < level).map(entry => ({
    id: entry.skill, label: `${entry.skill} Lv ${entry.level} / ${level}`,
    href: (PRODUCTION_V1 as readonly Skill[]).includes(entry.skill) ? `#${entry.skill.toLowerCase()}` : '#combat',
  }))
  return {
    id, title, detail, masteryGroup,
    done: skills.length === 1 ? Math.min(current[0].level, level) : skills.length - missing.length,
    total: skills.length === 1 ? level : skills.length, complete: missing.length === 0,
    missing, requirements: [],
    action: { href: missing[0]?.href ?? '#statistics', label: missing.length ? skills.length === 1 ? `Train ${skills[0]}` : 'Train next skill' : 'View skills' },
  }
}

function masteryMilestones(state: PlayerView): Milestone[] {
  return [
    skillMilestone(state, 'mastery:production:25:v1', 'Production skills · level 25',
      'Reach level 25 in all seven production skills. Progress counts the skills that have reached this target.', PRODUCTION_V1, 25, 'progression'),
    skillMilestone(state, 'mastery:combat:22:v1', 'Combat skills · level 22',
      'Reach level 22 in Melee, Ranged, Resonance and Vitality. Progress counts the skills that have reached this target.', COMBAT_V1, 22, 'progression'),
    skillMilestone(state, 'mastery:crafting:41:v1', 'Crafting mastery · level 41',
      'Reach Crafting level 41 through earned Tender skill experience. View Crafting for current gear-roll odds.', ['Crafting'], 41, 'progression'),
    ...PRODUCTION_V1.map(skill => skillMilestone(state, `mastery:skill:${skill}:99:v1`, `${skill} · level 99`,
      `Reach ${skill} level 99 through earned Tender skill experience. Progress is your current level.`, [skill], 99, 'production')),
    ...COMBAT_V1.map(skill => skillMilestone(state, `mastery:skill:${skill}:99:v1`, `${skill} · level 99`,
      `Reach ${skill} level 99 through earned Tender skill experience. Progress is your current level.`, [skill], 99, 'combat')),
  ]
}

/**
 * Optional milestones over durable facts already kept in saves. No journal scans, claims, rewards,
 * inferred dates or extra counters. IDs version the condition; future condition changes need a new ID.
 */
export function objectiveMilestones(state: PlayerView): Milestone[] {
  const discovered = new Set(discoveredSpecies(state))
  const first = discovered.size > 0
  const milestones: Milestone[] = [{
    id: 'collection:first:v1', title: 'First species discovered',
    detail: 'Catch, hatch or receive your first Bud. Patrol captures need a capture device and a victory.',
    done: Number(first), total: 1, complete: first,
    missing: first ? [] : [{ id: 'any-species', label: 'Discover any species', href: '#combat' }],
    requirements: [], action: { href: first ? '#buds' : '#combat', label: first ? 'View collection' : 'Find a Bud' },
  }]
  for (const [zoneId, targets] of COLLECTION_V1) {
    const zone = ZONES[zoneId]
    const missing = targets.filter(id => !discovered.has(id)).map(id => ({ id, label: SPECIES[id].name, href: '#combat' }))
    const complete = missing.length === 0
    milestones.push({
      id: `collection:zone:${zoneId}:v1`, title: `${zone.name} field collection`,
      detail: `Discover the ${targets.length} species in this ${zone.name} field collection. A discovery counts wherever you obtained it.`,
      done: targets.length - missing.length, total: targets.length, complete, missing,
      requirements: complete ? [] : zoneRequirements(state, zoneId).filter(entry => !entry.met).map(entry => entry.label),
      action: { href: complete ? '#buds' : '#combat', label: complete ? 'View collection' : `View ${zone.name} encounters` },
    })
  }
  const challenges = CHALLENGE_V1.map(id => CHALLENGES[id])
  const cleared = new Set(challenges.filter(challenge => state.challenges?.[challenge.id]?.firstClearAt !== undefined).map(challenge => challenge.id))
  for (const challenge of challenges) {
    const complete = cleared.has(challenge.id)
    milestones.push({
      id: `challenge:first-clear:${challenge.id}:v1`, title: `First clear: ${challenge.name}`,
      detail: challenge.question, done: Number(complete), total: 1, complete,
      missing: complete ? [] : [{ id: challenge.id, label: challenge.name, href: '#combat' }],
      requirements: complete ? [] : challengeRequirements(state, challenge.id).filter(entry => !entry.met).map(entry => entry.label),
      action: { href: '#combat', label: complete ? 'View challenge record' : 'Review challenge and preparation' },
    })
  }
  milestones.push({
    id: 'challenge:all:v1', title: 'Challenge ladder completed',
    detail: 'Earn a first clear for every challenge in this ladder. Later losses do not remove a recorded first clear.',
    done: cleared.size, total: challenges.length, complete: cleared.size === challenges.length,
    missing: challenges.filter(challenge => !cleared.has(challenge.id)).map(challenge => ({ id: challenge.id, label: challenge.name, href: '#combat' })),
    requirements: [], action: { href: '#combat', label: 'View challenge ladder' },
  })
  return [...milestones, ...masteryMilestones(state)]
}
