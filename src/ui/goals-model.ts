import { CAPTURE_ITEMS, CHALLENGES, GEAR_DEFINITIONS, ITEM_DEFINITIONS, NODES, PRODUCTION_SKILLS, RECIPES, SPECIES, UPGRADES, ZONES } from '../data/index.ts'
import { isRedundantNode, itemSources, itemUses } from '../data/item-index.ts'
import { activityAssigned, breedingPreview } from '../game/breeding.ts'
import { challengeRequirements } from '../game/challenges.ts'
import { canReceiveGear, canReceiveItems } from '../game/progression.ts'
import type { WorldView } from '../../server/world-types.ts'
import { TENDER_ID } from '../game/limits.ts'
import { itemCount, levelForXp } from '../game/progression.ts'
import { sourceShortfall, techniqueRequirements, unmet, upgradeRequirements, workRequirements, zoneRequirements } from '../game/requirements.ts'
import type { Requirement } from '../game/requirements.ts'
import type { PlayerView, ProductionSkill, Upgrade, ZoneId } from '../game/types.ts'
import { itemName } from './view-model.ts'
import { hasDiscoveredSpecies } from '../game/collection.ts'
import { filterMatches } from '../game/encounters.ts'
import { budSlotsUsed } from '../game/progression.ts'
import { MAX_BUDS } from '../game/limits.ts'

export interface Link { href: string; label: string }
export interface SourceView { label: string; href: string; available: boolean; requirement?: string; detail?: string }
export interface UseView { label: string; href: string; detail: string }
export interface GuideStep { title: string; detail: string; done: boolean; href: string; button: string }
export interface GoalRequirement { label: string; met: boolean; link?: Link }
export interface Goal { id: string; title: string; detail: string; ready: boolean; requirements: GoalRequirement[]; action: Link }

const route = (skill: string, id: string) => `#${skill.toLowerCase()}/${id}`
const COMBAT: Link = { href: '#combat', label: 'Go to Combat' }

/** Where an item comes from: obtainable sources first, then blocked ones, and the market always last. */
export function sourceViews(state: PlayerView, itemId: string, world?: Pick<WorldView, 'tradingUnlocked' | 'store' | 'listings'> | null): SourceView[] {
  const views = itemSources(itemId).map((source): SourceView => {
    if (source.kind === 'gatherBonus') return { label: `Any gathering · ${Math.round(source.chance * 1_000) / 10}% bonus`, href: '#mining', available: true, detail: `Repeatable chance drop · ×${source.quantity}` }
    if (source.kind === 'patrolWin') return { label: 'Patrol wins', href: '#combat', available: true, detail: `Repeatable victory reward · ×${source.quantityPerTier} per zone tier` }
    if (source.kind === 'challenge') {
      const first = source.reward === 'firstClear'
      const cleared = state.challenges?.[source.challengeId]?.firstClearAt !== undefined
      const missing = first && cleared ? 'First-clear reward already earned' : !first && !cleared ? 'Clear once before repeat rewards become available' : unmet(challengeRequirements(state, source.challengeId))?.label
      return {
        label: `${CHALLENGES[source.challengeId].name} · ${first ? 'First clear (one time)' : 'Repeat clears'}`,
        href: '#combat', available: !missing,
        detail: `×${source.quantity} · Victory required${first ? '' : ' · Attempt cooldown applies'}`,
        ...missing && { requirement: missing },
      }
    }
    const node = source.kind === 'node'
    const id = node ? source.nodeId : source.recipeId
    const name = node ? NODES[id].name : RECIPES[id].name
    const missing = sourceShortfall(state, source)
    return { label: `${source.skill} · ${name}`, href: route(source.skill, id), available: !missing, detail: node ? 'Repeatable gathering' : 'Repeatable production · Inputs required', ...missing && { requirement: missing.label } }
  })
  if (!Object.hasOwn(ITEM_DEFINITIONS, itemId) && !Object.hasOwn(GEAR_DEFINITIONS, itemId)) return views
  const room = Object.hasOwn(ITEM_DEFINITIONS, itemId) ? canReceiveItems(state, { [itemId]: 1 }) : canReceiveGear(state)
  const store = world?.store.find((line) => line.itemId === itemId)
  if (store) {
    const missing = store.quantity < 1 ? 'Out of stock' : state.coins < store.buyPrice ? `Need ${store.buyPrice} coins` : !room ? 'Free an inventory slot' : undefined
    views.push({ label: 'General store', href: '#market', available: !missing, detail: `Purchase · ${store.quantity} in stock · ${store.buyPrice} coins each`, ...missing && { requirement: missing } })
  }
  const listings = world?.listings.filter((listing) => listing.side === 'sell' && listing.owner !== state.name && listing.remaining > 0
    && (listing.asset.kind === 'item' ? listing.asset.itemId === itemId : listing.asset.kind === 'gear' && listing.gear?.definitionId === itemId)) ?? []
  const cheapest = Math.min(...listings.map((listing) => listing.unitPrice))
  const missing = !world ? 'Listings, stock and prices depend on other players' : !world.tradingUnlocked ? 'Gather five items or finish a recipe to unlock trading'
    : !listings.length ? 'No matching player listings' : state.coins < cheapest ? `Need ${cheapest} coins` : !room ? 'Free an inventory slot' : undefined
  return [...views.sort((left, right) => Number(right.available) - Number(left.available)), {
    label: 'Market', href: '#market', available: !missing, detail: 'Purchase · Player-dependent supply', ...missing && { requirement: missing },
  }]
}

export function useViews(_state: PlayerView, itemId: string): UseView[] {
  return itemUses(itemId).map((use): UseView => {
    switch (use.kind) {
      case 'recipe': return { label: RECIPES[use.recipeId].name, href: route(use.skill, use.recipeId), detail: `×${use.amount} · ${use.skill} Lv ${use.level}` }
      case 'upgrade': return { label: UPGRADES[use.upgrade].name, href: '#inventory/upgrades', detail: 'Permanent upgrade' }
      case 'capture': return { label: 'Capture device', href: '#combat', detail: use.bonus ? `+${use.bonus}% capture chance` : 'Basic capture' }
      case 'food': return { label: 'Meal', href: `#inventory/${itemId}`, detail: `${use.durationMs / 60_000} min gathering bonus` }
      case 'breeding': return { label: 'Enhanced breeding', href: '#nursery', detail: 'Optional' }
      case 'clan': return { label: use.name, href: '#community', detail: `Optional clan contribution · ${use.target} total when this goal is active` }
      case 'equip': return { label: `Equip ${use.slot}`, href: '#formation', detail: `Reusable equipment · ${use.skill} Lv ${use.level}` }
    }
  })
}

/** Item-specific first steps: each is done by the thing it names, or by any later step having happened. */
export function openingGuide(state: PlayerView): GuideStep[] {
  const assigned = Object.values(state.activities).some((activity) => activity.workerId !== TENDER_ID && activityAssigned(activity))
  const caught = state.stats.catches > 0 || assigned
  const kit = itemCount(state, 'capture-kit') > 0 || caught
  const need = RECIPES['capture-kit'].inputs.scrap
  const scrap = itemCount(state, 'scrap') >= need || kit
  return [
    { title: 'Gather Scrap', detail: `Collect ${need} Scrap.`, done: scrap, href: '#mining/earth-scrap', button: 'Go to Mining' },
    { title: 'Craft a Capture Kit', detail: `Make one kit with ${need} Scrap.`, done: kit, href: '#crafting/capture-kit', button: 'Go to Crafting' },
    { title: 'Earn a Bud', detail: 'Win an Earth patrol with a device in inventory. Craft another if the Bud escapes.', done: caught, href: '#combat', button: 'Go to Combat' },
    { title: 'Assign your Bud to work', detail: 'Pick a gathering node that matches your Bud’s aptitude. Your work continues while you’re away.', done: assigned, href: '#buds', button: 'Go to Collection' },
  ]
}

function unmetLink(state: PlayerView, requirement: Requirement): Link {
  switch (requirement.kind) {
    case 'items': {
      const sources = sourceViews(state, requirement.itemId!)
      const real = sources.filter((entry) => entry.href !== '#market')
      const source = real.find((entry) => entry.available) ?? real[0] ?? sources[0]
      return { href: source.href, label: source.label }
    }
    case 'level': {
      const skill = requirement.skill ?? 'Mining'
      return (PRODUCTION_SKILLS as readonly string[]).includes(skill) ? { href: `#${skill.toLowerCase()}`, label: `Go to ${skill}` } : COMBAT
    }
    case 'coins': return { href: '#market', label: 'Market' }
    default: return COMBAT
  }
}

function progress(requirement: Requirement): string {
  switch (requirement.kind) {
    case 'level': return `${requirement.label} (now ${requirement.current})`
    case 'items': return `${itemName(requirement.itemId!)} ${requirement.owned}/${requirement.amount}`
    case 'coins': return `${requirement.owned}/${requirement.amount} coins`
    case 'wins': return `${requirement.current}/${requirement.amount} ${ZONES[requirement.zoneId!].name} wins`
    case 'budLevel': return `${requirement.label} (best ${requirement.current})`
    default: return requirement.label
  }
}

/** Flattens requirements for display; an anyOf is followed by its options, each judged on its own. */
function expand(state: PlayerView, requirements: readonly Requirement[]): GoalRequirement[] {
  return requirements.flatMap((requirement): GoalRequirement[] => [
    { label: progress(requirement), met: requirement.met, ...!requirement.met && requirement.kind !== 'anyOf' && { link: unmetLink(state, requirement) } },
    ...expand(state, requirement.options ?? []),
  ])
}

const goal = (state: PlayerView, id: string, title: string, detail: string, requirements: Requirement[], action: Link): Goal =>
  ({ id, title, detail, ready: !unmet(requirements), requirements: expand(state, requirements), action })

const nodesFor = (skill: ProductionSkill) => Object.entries(NODES).filter(([id, node]) => node.skill === skill && !isRedundantNode(id))
const recipesFor = (skill: ProductionSkill) => Object.entries(RECIPES).filter(([, recipe]) => recipe.skill === skill)

/** The nearest level that opens something new, across the production skills. */
function unlockGoal(state: PlayerView, selected?: { skill: ProductionSkill; level: number }): Goal | undefined {
  let best = selected
  let gap = Infinity
  for (const skill of selected ? [] : PRODUCTION_SKILLS) {
    const current = levelForXp(state.xp[skill])
    const next = Math.min(...[...nodesFor(skill), ...recipesFor(skill)].map(([, entry]) => entry.level).filter((level) => level > current))
    if (next - current < gap) { gap = next - current; best = { skill, level: next } }
  }
  if (!best) return undefined
  const { skill, level } = best
  const nodes = nodesFor(skill).filter(([, node]) => node.level === level)
  const recipes = recipesFor(skill).filter(([, recipe]) => recipe.level === level)
  const order = nodes.length ? { kind: 'gather', nodeId: nodes[0][0] } as const : { kind: 'craft', recipeId: recipes[0][0] } as const
  const names = [...nodes.map(([, node]) => itemName(node.itemId)), ...recipes.map(([, recipe]) => recipe.name)].join(', ')
  return goal(state, `unlock:${skill}:${level}`, `${skill} Lv ${level}`, `Level unlocks include ${names}. Zone access and blueprint requirements still apply.`, workRequirements(state, order), { href: `#${skill.toLowerCase()}`, label: `Go to ${skill}` })
}

/** The upgrade closest to affordable: all requirements met, else fewest unmet; ties by catalog order. */
function upgradeGoal(state: PlayerView, selected?: { id: Upgrade; rank: number }): Goal | undefined {
  const options = (Object.keys(UPGRADES) as Upgrade[]).filter((id) => id !== 'remote' && state.upgrades[id] < UPGRADES[id].maxLevel)
    .map((id) => ({ id, requirements: upgradeRequirements(state, id), missing: upgradeRequirements(state, id).filter((entry) => !entry.met).length }))
  const best = selected ? {
    id: selected.id,
    requirements: upgradeRequirements({ ...state, upgrades: { ...state.upgrades, [selected.id]: selected.rank - 1 } }, selected.id),
  } : options.reduce<typeof options[number] | undefined>((chosen, option) => !chosen || option.missing < chosen.missing ? option : chosen, undefined)
  if (!best) return undefined
  const { name, description, maxLevel } = UPGRADES[best.id]
  const rank = selected?.rank ?? state.upgrades[best.id] + 1
  if (state.upgrades[best.id] < rank - 1) best.requirements.unshift({ kind: 'limit', met: false, label: `First reach ${name} ${rank - 1}`, message: 'Earlier upgrade ranks are still required.' })
  return goal(state, `upgrade:${best.id}:${rank}`, `${name} ${rank}/${maxLevel}`, description, best.requirements, { href: '#inventory/upgrades', label: 'Open upgrades' })
}

function zoneGoal(state: PlayerView, selected?: ZoneId): Goal | undefined {
  const next = selected ?? (Object.keys(ZONES) as ZoneId[]).find((id) => !state.unlockedZones.includes(id) && state.unlockedZones.includes(ZONES[id].access?.previous ?? id))
  return next && goal(state, `zone:${next}`, `Open ${ZONES[next].name}`, ZONES[next].description, zoneRequirements(state, next), COMBAT)
}

/** A recipe whose level is met but whose blueprint is still missing. */
function discoveryGoal(state: PlayerView, selected?: string): Goal | undefined {
  for (const [recipeId, recipe] of Object.entries(RECIPES)) {
    if (selected && recipeId !== selected) continue
    const requirements = workRequirements(state, { kind: 'craft', recipeId })
    if (recipe.discovery && (selected || requirements[0].met && !requirements[1].met)) {
      return goal(state, `discover:${recipeId}`, `Discover ${recipe.name}`, 'Unlock this recipe before you can craft it.', requirements, COMBAT)
    }
  }
}

function techniqueGoal(state: PlayerView): Goal | undefined {
  return state.buds.length > 0 && !state.buds.some((bud) => bud.technique)
    ? goal(state, 'technique', 'Teach a Bud a technique', 'Pick a technique for one of your Buds.', techniqueRequirements(state), { href: '#buds', label: 'Go to Collection' }) : undefined
}

/** Ready when some ordered pair passes the breeding rule; otherwise the most actionable reason. */
function breedingGoal(state: PlayerView): Goal | undefined {
  if (state.buds.length < 2 || state.breeding || state.eggs.length > 0 || state.stats.hatched > 0) return undefined
  const reasons = state.buds.flatMap((first) => state.buds.filter((second) => second !== first).map((second) => breedingPreview(state, first.id, second.id).reason))
  const ready = reasons.includes(null)
  const rank = (reason: string) => reason.includes('different breeding groups') ? 2 : reason.includes('male and female') ? 1 : 0
  const reason = reasons.filter((entry): entry is string => entry !== null).sort((left, right) => rank(left) - rank(right))[0]
  const requirement: GoalRequirement = ready ? { label: 'Compatible pair ready', met: true }
    : { label: reason, met: false, link: reason.startsWith('Remove') ? { href: '#buds', label: 'Go to Collection' } : COMBAT }
  return { id: 'breeding', title: 'Breed your first egg', detail: 'Pair two compatible Buds in the Nursery.', ready, requirements: [requirement], action: { href: '#nursery', label: 'Go to Nursery' } }
}

/** Current requirements decide attempt readiness; preparation advice is the authored encounter question. */
function challengeGoal(state: PlayerView, selected?: string): Goal | undefined {
  const candidates = Object.values(CHALLENGES).filter((challenge) => selected ? challenge.id === selected : state.challenges?.[challenge.id]?.firstClearAt === undefined && !state.challenges?.[challenge.id]?.clears)
    .map((challenge) => ({ challenge, requirements: challengeRequirements(state, challenge.id) }))
    .sort((left, right) => Number(!unmet(right.requirements)) - Number(!unmet(left.requirements))
      || Number(right.requirements[0].met) - Number(left.requirements[0].met))
  const next = candidates[0]
  if (!next) return undefined
  const { challenge, requirements } = next
  const result = goal(state, `challenge:${challenge.id}`, `Clear ${challenge.name}`, `${challenge.question} First clear earns the ${challenge.title} title. Ready means you can attempt it; victory depends on your lineup.`, requirements, { href: '#combat', label: `View ${challenge.name}` })
  if (!requirements[0].met) result.requirements.splice(1, 0, ...expand(state, zoneRequirements(state, challenge.zoneId)))
  const formation = result.requirements.find((entry) => entry.label === 'Add a Bud to your formation')
  if (formation && !formation.met) formation.link = { href: '#formation', label: 'Manage formation' }
  return result
}

/** One missing species in an open encounter pool, with the same first-match capture semantics as patrols. */
function collectionGoal(state: PlayerView, selected?: string): Goal | undefined {
  const discovered = Object.values(SPECIES).filter((species) => hasDiscoveredSpecies(state, species.id)).length
  const candidates = Object.values(SPECIES).filter((species) => selected ? species.id === selected : !hasDiscoveredSpecies(state, species.id)).flatMap((species) => {
    const zoneId = state.unlockedZones.find((id) => (ZONES[id].encounters[species.id] ?? 0) > 0)
      ?? (selected ? (Object.keys(ZONES) as ZoneId[]).find((id) => (ZONES[id].encounters[species.id] ?? 0) > 0) : undefined)
    if (!zoneId) return []
    const zone = ZONES[zoneId]
    const rule = state.captureFilters.find((entry) => filterMatches(state, entry, species))
    const itemId = rule && rule.itemId !== 'skip' ? rule.itemId : Object.keys(CAPTURE_ITEMS)[0]
    const canCapture = Boolean(rule && rule.itemId !== 'skip')
    const requirements: GoalRequirement[] = [
      { label: `${zone.name} patrol available`, met: state.unlockedZones.includes(zoneId) },
      ...state.unlockedZones.includes(zoneId) ? [] : expand(state, zoneRequirements(state, zoneId)),
      { label: 'Tender has no output waiting for space', met: !state.pendingRewards[TENDER_ID],
        ...state.pendingRewards[TENDER_ID] && { link: { href: '#inventory', label: 'Make room in inventory' } } },
      { label: canCapture ? 'First matching capture rule uses a device' : 'Set a capture rule that catches this species', met: canCapture, ...!canCapture && { link: COMBAT } },
      { label: `${itemName(itemId)} in inventory`, met: itemCount(state, itemId) > 0,
        ...itemCount(state, itemId) === 0 && { link: { href: `#inventory/${itemId}`, label: `Find ${itemName(itemId)}` } } },
      { label: 'A free collection space', met: budSlotsUsed(state) < MAX_BUDS,
        ...budSlotsUsed(state) >= MAX_BUDS && { link: { href: '#buds', label: 'Manage collection' } } },
    ]
    return [{ id: `collection:${species.id}`, title: `Discover ${species.name}`, detail: `${discovered}/${Object.keys(SPECIES).length} species recorded. Win a ${zone.name} patrol for a chance to encounter and catch ${species.name}; encounters and captures are not guaranteed.`, ready: requirements.every((entry) => entry.met), requirements, action: { href: '#combat', label: `View ${zone.name} patrol` } }]
  })
  return candidates.sort((left, right) => Number(right.ready) - Number(left.ready)
    || left.requirements.filter((entry) => !entry.met).length - right.requirements.filter((entry) => !entry.met).length)[0]
}

/** Resolve stable selected targets even after a different goal becomes the next suggestion. */
export function trackedGoal(state: PlayerView, id: string): { goal: Goal; complete: boolean } | undefined {
  const [kind, target, rank, extra] = id.split(':')
  if (!target || extra !== undefined) return undefined
  let selected: Goal | undefined
  let complete = false
  if (kind === 'unlock' && PRODUCTION_SKILLS.includes(target as ProductionSkill) && rank !== undefined) {
    const skill = target as ProductionSkill
    const level = Number(rank)
    if (!Number.isSafeInteger(level) || String(level) !== rank || ![...nodesFor(skill), ...recipesFor(skill)].some(([, entry]) => entry.level === level)) return undefined
    selected = unlockGoal(state, { skill, level })
    complete = levelForXp(state.xp[skill]) >= level
  } else if (kind === 'upgrade' && Object.hasOwn(UPGRADES, target) && target !== 'remote' && rank !== undefined) {
    const upgrade = target as Upgrade
    const level = Number(rank)
    if (!Number.isSafeInteger(level) || String(level) !== rank || level < 1 || level > UPGRADES[upgrade].maxLevel) return undefined
    selected = upgradeGoal(state, { id: upgrade, rank: level })
    complete = state.upgrades[upgrade] >= level
  } else if (rank !== undefined) return undefined
  else if (kind === 'zone' && Object.hasOwn(ZONES, target)) {
    selected = zoneGoal(state, target as ZoneId)
    complete = state.unlockedZones.includes(target as ZoneId)
  } else if (kind === 'discover' && Object.hasOwn(RECIPES, target) && RECIPES[target].discovery) {
    selected = discoveryGoal(state, target)
    complete = state.discoveries.includes(RECIPES[target].discovery!)
  } else if (kind === 'challenge' && Object.hasOwn(CHALLENGES, target)) {
    selected = challengeGoal(state, target)
    complete = state.challenges?.[target]?.firstClearAt !== undefined
  } else if (kind === 'collection' && Object.hasOwn(SPECIES, target)) {
    selected = collectionGoal(state, target)
    complete = hasDiscoveredSpecies(state, target)
  }
  // Transient technique/breeding suggestions have no durable learned/bred history to track.
  return selected && { goal: complete ? { ...selected, requirements: [], ready: true } : selected, complete }
}

/** At most one best candidate per kind; ready goals first, then kind order. Pure and deterministic. */
export function nextGoals(state: PlayerView, limit = 3): Goal[] {
  const goals = [unlockGoal, upgradeGoal, zoneGoal, discoveryGoal, techniqueGoal, breedingGoal, challengeGoal, collectionGoal].flatMap((build) => build(state) ?? [])
  return goals.sort((left, right) => Number(right.ready) - Number(left.ready)).slice(0, limit)
}
