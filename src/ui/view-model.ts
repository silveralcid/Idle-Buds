import { GEAR_DEFINITIONS, itemLabel, RECIPES, NODES, PRODUCTION_SKILLS, SPECIES, ZONES } from '../data/index.ts'
import { TENDER_ID } from '../game/limits.ts'
import { budLevelForXp } from '../game/progression.ts'
import type { ActivityOrder, Bud, PlayerView, ProductionSkill } from '../game/types.ts'

const numbers = new Intl.NumberFormat('en-US')
export const number = (value: number) => numbers.format(value)
export const itemName = (id: string) => Object.hasOwn(GEAR_DEFINITIONS, id) ? GEAR_DEFINITIONS[id].name : itemLabel(id)
export const speciesName = (id: string) => SPECIES[id]?.name ?? id
export const budName = (state: PlayerView, id: string) => id === TENDER_ID ? 'Tender' : speciesName(state.buds.find((bud) => bud.id === id)?.speciesId ?? id)
export const budOptionLabel = (state: PlayerView, bud: Bud) => `${speciesName(bud.speciesId)} · Lv ${budLevelForXp(bud.xp)}${state.buds.filter((entry) => entry.speciesId === bud.speciesId).length > 1 ? ` · #${bud.id.slice(-4)}` : ''}`

export function duration(ms: number) {
  const seconds = Math.ceil(Math.max(0, ms) / 1_000)
  const hours = Math.floor(seconds / 3_600)
  const minutes = Math.floor(seconds % 3_600 / 60)
  if (hours) return `${hours}h ${minutes}m`
  if (minutes) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
}

export function activityName(order: ActivityOrder) {
  switch (order.kind) {
    case 'gather': return NODES[order.nodeId] ? itemName(NODES[order.nodeId].itemId) : order.nodeId
    case 'craft': return RECIPES[order.recipeId]?.name ?? order.recipeId
    case 'battle': return `Patrol · ${ZONES[order.zoneId].name}`
  }
}

export const destinations = [
  ['overview', 'Outpost', '⌂'], ['combat', 'Combat', '✦'], ['buds', 'Collection', '⬢'],
  ['formation', 'Formation', '▦'], ['nursery', 'Nursery', '◇'], ['inventory', 'Inventory', '▣'],
  ['journal', 'Journal', '✎'], ['market', 'Market', '⇄'], ['community', 'Community', '◎'], ['ranked', 'Ranked', '△'], ['statistics', 'Statistics', '≣'],
  ['encyclopedia', 'Encyclopedia', '▤'],
] as const

export type Destination = typeof destinations[number][0] | ProductionSkill

/** The hash is `#destination` or `#destination/focus`; focus names an item, recipe or section within it. */
export function readDestination(): Destination {
  const path = window.location.hash.slice(1).split('/')[0]
  return PRODUCTION_SKILLS.find((skill) => skill.toLowerCase() === path)
    ?? destinations.find(([key]) => key === path)?.[0]
    ?? 'overview'
}

export function readFocus(): string | null {
  const [, ...focus] = window.location.hash.slice(1).split('/')
  return focus.length ? focus.join('/') : null
}
