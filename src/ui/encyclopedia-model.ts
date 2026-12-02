import { CATALOG } from '../data/index.ts'
import { isRedundantNode } from '../data/item-index.ts'
import { hasDiscoveredSpecies } from '../game/collection.ts'
import { challengeRequirements } from '../game/challenges.ts'
import { itemCount, levelForXp } from '../game/progression.ts'
import { equipRequirements, unmet, upgradeRequirements, workRequirements, zoneRequirements } from '../game/requirements.ts'
import type { Requirement } from '../game/requirements.ts'
import type { AbilityId, PlayerView, Skill, Upgrade, ZoneId } from '../game/types.ts'
import type { WorldView } from '../../server/world-types.ts'
import { abilityDescription } from './ability-view.ts'
import { trackedGoal } from './goals-model.ts'
import type { GoalRequirement, Link } from './goals-model.ts'
import { objectiveMilestones } from './objectives-model.ts'
import { itemName } from './view-model.ts'

export const ENCYCLOPEDIA_CATEGORIES = {
  species: 'Species', item: 'Items and resources', recipe: 'Recipes', node: 'Gathering sources',
  skill: 'Skills', zone: 'Zones', affinity: 'Affinities', ability: 'Signature abilities',
  equipment: 'Equipment', challenge: 'Challenges', upgrade: 'Upgrades', discovery: 'Blueprints',
  clan: 'Clan contributions', milestone: 'Milestones',
} as const
export type EncyclopediaCategory = keyof typeof ENCYCLOPEDIA_CATEGORIES
export type EncyclopediaStatus = 'earned' | 'available' | 'missing' | 'conditional' | 'unknown'
export const ENCYCLOPEDIA_PAGE_SIZE = 24

export interface EncyclopediaEntry {
  key: string
  category: EncyclopediaCategory
  id: string
  name: string
  summary: string
}
export interface EncyclopediaDetail extends EncyclopediaEntry {
  status: EncyclopediaStatus
  statusLabel: string
  facts: string[]
  notes: string[]
  requirements: Requirement[]
  conditions: GoalRequirement[]
  related: Link[]
  actions: Link[]
  /** Existing source/use and finite-material consumers; no new acquisition logic. */
  itemId?: string
  recipeId?: string
}

const entry = (category: EncyclopediaCategory, id: string, name: string, summary: string): EncyclopediaEntry =>
  ({ key: `${category}/${id}`, category, id, name, summary })
const link = (category: EncyclopediaCategory, id: string, label: string): Link => ({ href: `#encyclopedia/${category}/${id}`, label })
const productionLink = (skill: string, id: string): Link => ({ href: `#${skill.toLowerCase()}/${id}`, label: `Open ${skill}` })

/** A projection of current canonical definitions, never a separately authored content database. */
export function encyclopediaEntries(state: PlayerView): EncyclopediaEntry[] {
  return [
    ...Object.entries(CATALOG.species).map(([id, definition]) => entry('species', id, definition.name, `${definition.affinity} · ${definition.rarity} · ${definition.breedingGroup} · ${definition.aptitudes.join(', ')}`)),
    ...Object.entries(CATALOG.items).map(([id, definition]) => entry('item', id, definition.name, definition.description)),
    ...Object.entries(CATALOG.recipes).map(([id, definition]) => entry('recipe', id, definition.name, `${definition.skill} Lv ${definition.level} · ${Object.keys(definition.inputs).map(itemName).join(', ')}`)),
    ...Object.entries(CATALOG.nodes).filter(([id]) => !isRedundantNode(id)).map(([id, definition]) => entry('node', id, definition.name, `${definition.skill} Lv ${definition.level} · ${itemName(definition.itemId)} · ${CATALOG.zones[definition.zoneId].name}`)),
    ...CATALOG.skills.map(id => entry('skill', id, id, CATALOG.productionSkills.includes(id as typeof CATALOG.productionSkills[number]) ? 'Production skill' : 'Combat skill')),
    ...Object.entries(CATALOG.zones).map(([id, definition]) => entry('zone', id, definition.name, definition.description)),
    ...CATALOG.affinities.map(id => entry('affinity', id, id, 'Bud affinity')),
    ...Object.entries(CATALOG.abilities).map(([id, definition]) => entry('ability', id, definition.name, abilityDescription(id as AbilityId))),
    ...Object.entries(CATALOG.gear).map(([id, definition]) => entry('equipment', id, definition.name, `${definition.slot} · ${definition.skill ?? 'Vitality'} Lv ${definition.level} · ${definition.techniques.join(', ')}`)),
    ...Object.entries(CATALOG.challenges).map(([id, definition]) => entry('challenge', id, definition.name, `${definition.title} · ${definition.question}`)),
    ...Object.entries(CATALOG.upgrades).filter(([id]) => id !== 'remote').map(([id, definition]) => entry('upgrade', id, definition.name, definition.description)),
    ...Object.entries(CATALOG.discoveries).map(([id, definition]) => entry('discovery', id, `${CATALOG.recipes[id]?.name ?? id} blueprint`, definition.label)),
    ...CATALOG.clanGoals.map(definition => entry('clan', definition.id, definition.name, `${itemName(definition.itemId)} ×${definition.target}`)),
    ...objectiveMilestones(state).map(definition => entry('milestone', definition.id, definition.title, definition.detail)),
  ].sort((left, right) => left.name.localeCompare(right.name, 'en') || left.key.localeCompare(right.key, 'en'))
}

function describe(state: PlayerView, selected: EncyclopediaEntry, world?: Pick<WorldView, 'clan'> | null): EncyclopediaDetail {
  const { category, id } = selected
  const view: EncyclopediaDetail = { ...selected, status: 'conditional', statusLabel: 'Conditional', facts: [], notes: [], requirements: [], conditions: [], related: [], actions: [] }
  const requirements = (entries: Requirement[], ready: string, blocked: string) => {
    view.requirements = entries
    view.status = unmet(entries) ? 'missing' : 'available'
    view.statusLabel = unmet(entries) ? blocked : ready
  }
  switch (category) {
    case 'species': {
      const definition = CATALOG.species[id]
      const known = hasDiscoveredSpecies(state, id)
      const owned = state.buds.filter(bud => bud.speciesId === id).length
      const goal = trackedGoal(state, `collection:${id}`)?.goal
      view.status = known ? 'earned' : goal ? 'conditional' : 'unknown'
      view.statusLabel = known ? `Discovered · ${owned} owned` : goal ? 'Conditional acquisition' : 'Acquisition unknown'
      view.facts = [`${definition.breedingGroup} breeding group${definition.asexual ? ' · Asexual' : ''}`, `Base Attack ${definition.attack} · Base Health ${definition.health}`, `Technique: ${definition.ability}`]
      view.conditions = known ? [] : goal?.requirements ?? []
      view.notes = ['Patrol encounters and captures are not guaranteed. A victory, matching capture rule, device stock and collection space can be required. Breeding or receiving a Bud are separate acquisition paths.', 'Discovery is permanent; current ownership may change.']
      view.related = [link('affinity', definition.affinity, definition.affinity), link('ability', definition.signature, CATALOG.abilities[definition.signature].name),
        ...Object.entries(CATALOG.zones).filter(([, zone]) => (zone.encounters[id] ?? 0) > 0).map(([zoneId, zone]) => link('zone', zoneId, `${zone.name} encounter pool`)),
        ...definition.aptitudes.map(skill => link('skill', skill, skill))]
      view.actions = [{ href: '#buds', label: 'Open Collection' }, { href: '#combat', label: 'Review patrol and capture rules' }, { href: '#nursery', label: 'Open Nursery' }]
      break
    }
    case 'item':
      view.status = itemCount(state, id) > 0 ? 'available' : 'conditional'
      view.statusLabel = `${itemCount(state, id)} owned · sources vary`
      view.notes = ['Items have separate acquisition paths. Recipe requirements do not prevent acquiring the same item through another source. Market supply and prices must be checked live.']
      view.itemId = id
      view.actions = [{ href: `#inventory/${id}`, label: 'Inspect in Inventory' }, { href: '#market', label: 'Open Market' }]
      break
    case 'recipe': {
      const definition = CATALOG.recipes[id]
      requirements(workRequirements(state, { kind: 'craft', recipeId: id }), 'Recipe prerequisites met', 'Recipe prerequisites missing')
      const output = definition.output
      const outputId = 'itemId' in output ? output.itemId : output.gearId
      view.recipeId = id
      view.notes = ['Prerequisites make this recipe selectable. Materials, storage, worker eligibility and existing commitments still affect production. Other acquisition paths have their own requirements.']
      view.facts = [`${'quantity' in output ? output.quantity : 1} output per cycle · ${definition.durationMs / 1000}s base cycle · ${definition.xp} XP`]
      view.related = [link('skill', definition.skill, definition.skill), link('itemId' in output ? 'item' : 'equipment', outputId, `Output: ${'itemId' in output ? itemName(outputId) : CATALOG.gear[outputId].name}`),
        ...Object.keys(definition.inputs).map(itemId => link('item', itemId, itemName(itemId))),
        ...definition.discovery ? [link('discovery', definition.discovery, 'Required blueprint')] : []]
      view.actions = [productionLink(definition.skill, id)]
      break
    }
    case 'node': {
      const definition = CATALOG.nodes[id]
      requirements(workRequirements(state, { kind: 'gather', nodeId: id }), 'Gathering prerequisites met', 'Gathering prerequisites missing')
      view.facts = [`${definition.durationMs / 1000}s base cycle · ${definition.xp} XP`]
      view.notes = ['Choose a worker in the existing production screen. Base cycle duration does not include worker or active bonuses.']
      view.related = [link('item', definition.itemId, itemName(definition.itemId)), link('zone', definition.zoneId, CATALOG.zones[definition.zoneId].name), link('skill', definition.skill, definition.skill)]
      view.actions = [productionLink(definition.skill, id)]
      break
    }
    case 'skill': {
      const skill = id as Skill
      view.status = 'available'
      view.statusLabel = `Current Lv ${levelForXp(state.xp[skill])}`
      view.notes = ['Content below has its own requirements. A skill level alone does not grant every zone, blueprint or equipment instance.']
      view.related = [
        ...Object.entries(CATALOG.nodes).filter(([key, definition]) => definition.skill === skill && !isRedundantNode(key)).map(([key, definition]) => link('node', key, `${definition.name} · Lv ${definition.level}`)),
        ...Object.entries(CATALOG.recipes).filter(([, definition]) => definition.skill === skill).map(([key, definition]) => link('recipe', key, `${definition.name} · Lv ${definition.level}`)),
        ...Object.entries(CATALOG.gear).filter(([, definition]) => (definition.skill ?? 'Vitality') === skill).map(([key, definition]) => link('equipment', key, `${definition.name} · Lv ${definition.level}`)),
        ...Object.entries(CATALOG.upgrades).filter(([key, definition]) => key !== 'remote' && definition.skill === skill).map(([key, definition]) => link('upgrade', key, `${definition.name} · ranks at Lv ${definition.levels.join(', ')}`)),
      ]
      view.actions = [{ href: CATALOG.productionSkills.includes(skill as typeof CATALOG.productionSkills[number]) ? `#${skill.toLowerCase()}` : '#combat', label: `Train ${skill}` }, { href: '#statistics', label: 'View skill progress and milestones' }]
      break
    }
    case 'zone': {
      const zoneId = id as ZoneId
      requirements(zoneRequirements(state, zoneId), 'Unlock requirements met', 'Unlock requirements missing')
      if (state.unlockedZones.includes(zoneId)) { view.status = 'earned'; view.statusLabel = 'Zone unlocked' }
      view.notes = ['Already earned zone access remains unlocked. Open access permits attempts; encounters and victories remain conditional.']
      const definition = CATALOG.zones[zoneId]
      view.related = [
        ...Object.keys(definition.encounters).map(speciesId => link('species', speciesId, CATALOG.species[speciesId]?.name ?? speciesId)),
        ...Object.entries(CATALOG.nodes).filter(([key, node]) => node.zoneId === zoneId && !isRedundantNode(key)).map(([key, node]) => link('node', key, node.name)),
        ...Object.entries(CATALOG.challenges).filter(([, challenge]) => challenge.zoneId === zoneId).map(([key, challenge]) => link('challenge', key, challenge.name)),
      ]
      view.actions = [{ href: '#combat', label: 'Open Combat and zones' }]
      break
    }
    case 'affinity':
    case 'ability': {
      const species = Object.values(CATALOG.species).filter(definition => category === 'affinity' ? definition.affinity === id : definition.signature === id)
      view.statusLabel = 'Available through matching Buds'
      view.notes = ['Matching species and owned Buds determine access. There is no separate purchase or unlock action on this page.']
      view.related = species.map(definition => link('species', definition.id, definition.name))
      if (category === 'ability') {
        const definition = CATALOG.abilities[id as AbilityId]
        view.facts = [`Trigger: ${definition.trigger}`, `Target: ${definition.target}`, `Activation limit: ${definition.limit}`]
      }
      view.actions = [{ href: '#buds', label: 'Open Collection' }, { href: '#formation', label: 'Review Formation' }]
      break
    }
    case 'equipment': {
      const definition = CATALOG.gear[id]
      const recipes = Object.entries(CATALOG.recipes).filter(([, recipe]) => 'gearId' in recipe.output && recipe.output.gearId === id)
      requirements(equipRequirements(state, { definitionId: id }), 'Equip skill requirement met', 'Equip skill requirement missing')
      view.facts = [`${state.equipment.filter(gear => gear.definitionId === id).length} actual instances owned`, `Definition bonus range before Crafting mastery: ${definition.minBonus}–${definition.maxBonus}`, `${definition.slot === 'weapon' ? 'Techniques' : 'Effects'}: ${definition.techniques.join(', ')}`]
      view.notes = ['This is a definition, not a rolled item instance. Crafting mastery changes the roll distribution and can exclude lower bonuses; view the recipe in Crafting for current odds. Meeting its equip skill requirement does not grant ownership or predict combat effectiveness. Formation compares actual owned equipment and applies current assignment restrictions.']
      view.itemId = id
      view.related = [link('skill', definition.skill ?? 'Vitality', definition.skill ?? 'Vitality'), ...recipes.map(([recipeId, recipe]) => link('recipe', recipeId, `${recipe.name} recipe and materials`))]
      view.actions = [{ href: '#formation', label: 'Compare owned equipment' }, { href: `#inventory/${id}`, label: 'Inspect in Inventory' }, ...recipes.map(([recipeId, recipe]) => ({ href: `#${recipe.skill.toLowerCase()}/${recipeId}`, label: 'View current crafting odds' }))]
      break
    }
    case 'challenge': {
      const definition = CATALOG.challenges[id]
      requirements(challengeRequirements(state, id), 'Available to attempt', 'Attempt prerequisites missing')
      if (state.challenges?.[id]?.firstClearAt !== undefined) { view.status = 'earned'; view.statusLabel = 'First clear earned' }
      view.facts = [`Title: ${definition.title}`, `${definition.waves.length} ${definition.waves.length === 1 ? 'wave' : 'waves'}`]
      view.notes = ['First-clear recognition remains earned after later losses. Requirements below describe the next attempt. Being allowed to attempt does not predict victory.']
      for (const reward of ['firstClear', 'repeat'] as const) {
        const definitionReward = definition[reward]
        const label = reward === 'firstClear' ? 'First clear, one time' : 'Repeat clear'
        for (const [itemId, amount] of Object.entries(definitionReward.items ?? {})) view.related.push(link('item', itemId, `${label}: ${itemName(itemId)} ×${amount}`))
        if (definitionReward.gearId) view.related.push(link('equipment', definitionReward.gearId, `${label}: ${CATALOG.gear[definitionReward.gearId].name}`))
      }
      view.related.push(link('zone', definition.zoneId, CATALOG.zones[definition.zoneId].name))
      view.actions = [{ href: '#combat', label: 'Review challenge and preparation' }, { href: '#statistics', label: 'View challenge milestones' }]
      break
    }
    case 'upgrade': {
      const upgrade = id as Upgrade
      const definition = CATALOG.upgrades[upgrade]
      const rank = state.upgrades[upgrade]
      view.facts = [`Owned rank ${rank}/${definition.maxLevel}`]
      if (rank >= definition.maxLevel) { view.status = 'earned'; view.statusLabel = 'Fully upgraded' }
      else requirements(upgradeRequirements(state, upgrade), 'Next rank requirements met', 'Next rank requirements missing')
      view.notes = ['Owned ranks remain earned. Requirements describe only the next rank.']
      view.related = [link('skill', definition.skill, definition.skill), ...Object.keys(definition.items).map(itemId => link('item', itemId, itemName(itemId)))]
      view.actions = [{ href: '#inventory/upgrades', label: 'Open upgrades' }]
      break
    }
    case 'discovery': {
      const definition = CATALOG.discoveries[id]
      const known = state.discoveries.includes(id)
      view.status = known ? 'earned' : state.unlockedZones.includes(definition.zoneId) ? 'conditional' : 'missing'
      view.statusLabel = known ? 'Blueprint discovered' : 'Patrol victory required'
      view.requirements = known ? [] : zoneRequirements(state, definition.zoneId)
      view.notes = ['A discovered blueprint remains earned. Its recipe still has a separate skill requirement and material cost.']
      view.related = [link('zone', definition.zoneId, CATALOG.zones[definition.zoneId].name), ...Object.entries(CATALOG.recipes).filter(([, recipe]) => recipe.discovery === id).map(([recipeId, recipe]) => link('recipe', recipeId, recipe.name))]
      view.actions = [{ href: '#combat', label: 'Review discovery patrol' }, { href: '#statistics', label: 'View discoveries' }]
      break
    }
    case 'clan': {
      const definition = CATALOG.clanGoals.find(goal => goal.id === id)!
      view.status = world ? 'conditional' : 'unknown'
      view.statusLabel = world ? world.clan?.goal.id === id ? 'Current clan goal' : 'Depends on the active clan goal' : 'Current clan state unknown'
      view.facts = [`${itemName(definition.itemId)} ×${definition.target} total for this stage`, `${itemCount(state, definition.itemId)} currently owned`]
      if (world?.clan?.goal.id === id) view.facts.push(`${world.clan.progress}/${world.clan.goal.target} current clan progress`)
      view.notes = ['Contribution goals repeat in the existing clan cycle. Contribute from Community while this goal is active. This reference does not infer historical completion or reserve materials.']
      view.related = [link('item', definition.itemId, itemName(definition.itemId))]
      view.actions = [{ href: '#community', label: 'Open Community' }]
      break
    }
    case 'milestone': {
      const milestone = objectiveMilestones(state).find(value => value.id === id)!
      view.status = milestone.complete ? 'earned' : 'conditional'
      view.statusLabel = milestone.complete ? 'Milestone complete' : `${milestone.done}/${milestone.total} progress`
      view.facts = [`${milestone.done}/${milestone.total} progress`]
      view.conditions = milestone.requirements.map(label => ({ label, met: false }))
      view.notes = ['Existing milestones use durable progress and fixed versioned identifiers. No new reward or completion date is inferred.']
      view.actions = [{ href: '#statistics', label: 'View and pin milestones' }, milestone.action]
      break
    }
  }
  return view
}

/** Unknown, retired or malformed references never become an inferred unlock. */
export function encyclopediaDetail(state: PlayerView, key: string, world?: Pick<WorldView, 'clan'> | null): EncyclopediaDetail | null {
  const selected = encyclopediaEntries(state).find(value => value.key === key)
  return selected ? describe(state, selected, world) : null
}

/** Case-insensitive all-word search. Pagination always bounds rendered results to one page. */
export function searchEncyclopedia(state: PlayerView, query: string, category: EncyclopediaCategory | 'all' = 'all', status: EncyclopediaStatus | 'all' = 'all', page = 0, world?: Pick<WorldView, 'clan'> | null) {
  const words = query.slice(0, 120).normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = encyclopediaEntries(state).filter(value => (category === 'all' || value.category === category)
    && words.every(word => `${value.name} ${value.id} ${value.summary} ${ENCYCLOPEDIA_CATEGORIES[value.category]}`.normalize('NFKC').toLowerCase().includes(word)))
    .map(value => describe(state, value, world)).filter(value => status === 'all' || value.status === status)
  const pages = Math.max(1, Math.ceil(matches.length / ENCYCLOPEDIA_PAGE_SIZE))
  const current = Math.min(pages - 1, Math.max(0, Number.isSafeInteger(page) ? page : 0))
  return { total: matches.length, page: current, pages, results: matches.slice(current * ENCYCLOPEDIA_PAGE_SIZE, (current + 1) * ENCYCLOPEDIA_PAGE_SIZE) }
}
