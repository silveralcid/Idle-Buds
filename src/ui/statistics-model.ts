import { CHALLENGES, CRAFT_MASTERY, DISCOVERIES, GEAR_DEFINITIONS, NODES, RECIPES, SKILLS, SPECIES, UPGRADES, ZONES } from '../data/index.ts'
import { levelForXp } from '../game/progression.ts'
import type { PlayerView, Skill, ZoneId } from '../game/types.ts'

/**
 * Derived read model for the Statistics page. It reads existing save fields and the catalog only; nothing here
 * is stored, so it needs no save change. It lives in `ui/` (beside the other panel models) because it is a
 * presentation roll-up, not a rule: no command or simulation reads it.
 */

export interface CompletionEntry { id: string; label: string; done: number; total: number }
export interface CompletionCategory { id: string; label: string; basis: string; done: number; total: number; percent: number; entries: CompletionEntry[] }
export interface SkillRow { skill: Skill; level: number; cap: number | null; percent: number | null }

const percentOf = (done: number, total: number) => total > 0 ? Math.floor(done / total * 100) : 0

/**
 * The highest level any catalog content asks of a skill: gathering nodes, recipes, upgrade ranks and, for
 * combat skills, gear. This is the release's real level focus, not the 99 engine ceiling. A skill nothing
 * asks for (Vitality) has no cap and is left out of the percentage.
 */
export function skillContentCap(skill: Skill): number | null {
  const levels = [
    ...Object.values(NODES).filter((node) => node.skill === skill).map((node) => node.level),
    ...Object.values(RECIPES).filter((recipe) => recipe.skill === skill).map((recipe) => recipe.level),
    ...Object.values(UPGRADES).filter((upgrade) => upgrade.skill === skill).flatMap((upgrade) => upgrade.levels),
    ...Object.values(GEAR_DEFINITIONS).filter((gear) => gear.skill === skill).map((gear) => gear.level),
  ]
  return levels.length ? Math.max(...levels) : null
}

/** Level 1 is the start, so a skill's progress toward its cap is (level - 1) of (cap - 1): a new account is at 0 %. */
export function skillRows(state: PlayerView): SkillRow[] {
  return SKILLS.map((skill) => {
    const level = levelForXp(state.xp[skill])
    const cap = skillContentCap(skill)
    const span = cap === null ? 0 : cap - 1
    return { skill, level, cap, percent: cap === null ? null : span > 0 ? percentOf(Math.min(level, cap) - 1, span) : 100 }
  })
}

/** Species discovered: a record in the log, or a Bud owned now. Counted once per catalog species. */
export function discoveredSpecies(state: PlayerView): string[] {
  const owned = new Set(state.buds.map((bud) => bud.speciesId))
  return Object.keys(SPECIES).filter((id) => Object.hasOwn(state.speciesLog, id) || owned.has(id))
}

/** Challenges with at least one clear. */
export function clearedChallenges(state: PlayerView): string[] {
  return Object.keys(CHALLENGES).filter((id) => (state.challenges?.[id]?.clears ?? 0) > 0)
}

/** Crafting mastery runs from level 1 to the level where its roll shift reaches the cap. */
export const MASTERY_CAP_LEVEL = 1 + Math.round(CRAFT_MASTERY.cap / CRAFT_MASTERY.perLevel)

function category(id: string, label: string, basis: string, entries: CompletionEntry[]): CompletionCategory {
  const done = entries.reduce((sum, entry) => sum + entry.done, 0)
  const total = entries.reduce((sum, entry) => sum + entry.total, 0)
  return { id, label, basis, done, total, percent: percentOf(done, total), entries }
}

const one = (id: string, label: string, done: boolean): CompletionEntry => ({ id, label, done: done ? 1 : 0, total: 1 })

/**
 * Completion log, one percentage per category plus an overall figure. Overall is the plain mean of the category
 * percentages, so each category weighs the same whatever its size. Every total comes from the catalog.
 */
export function completionLog(state: PlayerView): { categories: CompletionCategory[]; overall: number } {
  const discovered = new Set(discoveredSpecies(state))
  const cleared = new Set(clearedChallenges(state))
  const rows = skillRows(state).filter((row): row is SkillRow & { cap: number } => row.cap !== null)
  const craftingLevel = levelForXp(state.xp.Crafting)
  const categories = [
    category('species', 'Species discovered', 'Species with a discovery record or owned now, of every catalog species.',
      Object.values(SPECIES).map((species) => one(species.id, species.name, discovered.has(species.id)))),
    category('skills', 'Skill levels', 'Levels above 1 toward the highest level this release’s content asks of each skill.',
      rows.map((row) => ({ id: row.skill, label: row.skill, done: Math.min(row.level, row.cap) - 1, total: row.cap - 1 }))),
    category('mastery', 'Crafting mastery', `Crafting levels above 1 toward level ${MASTERY_CAP_LEVEL}, where the gear roll shift reaches its cap.`,
      [{ id: 'mastery', label: 'Crafting mastery', done: Math.min(craftingLevel, MASTERY_CAP_LEVEL) - 1, total: MASTERY_CAP_LEVEL - 1 }]),
    category('zones', 'Zones unlocked', 'Zones you can travel to, of every catalog zone.',
      (Object.keys(ZONES) as ZoneId[]).map((id) => one(id, ZONES[id].name, state.unlockedZones.includes(id)))),
    category('discoveries', 'Recipes discovered', 'Discoverable recipes found, of every catalog discovery.',
      Object.entries(DISCOVERIES).map(([id, entry]) => one(id, entry.label, state.discoveries.includes(id)))),
    category('challenges', 'Challenges cleared', 'Challenges with at least one clear.',
      Object.values(CHALLENGES).map((challenge) => one(challenge.id, challenge.name, cleared.has(challenge.id)))),
    category('titles', 'Titles earned', 'A title is earned by the first clear of its challenge.',
      Object.values(CHALLENGES).map((challenge) => one(challenge.id, challenge.title, cleared.has(challenge.id)))),
  ]
  return { categories, overall: Math.floor(categories.reduce((sum, entry) => sum + entry.percent, 0) / categories.length) }
}

export interface LifetimeTotal { label: string; value: number }

/** Lifetime counters already kept in the save. Trades and per-recipe crafting are not tracked, so they are absent. */
export function lifetimeTotals(state: PlayerView): LifetimeTotal[] {
  const { stats } = state
  return [
    { label: 'Coins earned', value: stats.coinsEarned }, { label: 'Coins spent', value: stats.coinsSpent },
    { label: 'Resources gathered', value: stats.gathered }, { label: 'Items crafted', value: stats.crafted },
    { label: 'Wild catches', value: stats.catches }, { label: 'Eggs hatched', value: stats.hatched },
    { label: 'Battles fought', value: stats.battles }, { label: 'Battles won', value: stats.wins },
    ...(Object.keys(ZONES) as ZoneId[]).map((id) => ({ label: `${ZONES[id].name} wins`, value: stats.zoneWins[id] ?? 0 })),
  ]
}

/** Plain sum of skill levels, informational only: there is no combat level or power score. */
export const totalLevel = (state: PlayerView): number => SKILLS.reduce((sum, skill) => sum + levelForXp(state.xp[skill]), 0)
