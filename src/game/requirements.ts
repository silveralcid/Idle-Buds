import { CATALOG, GEAR_DEFINITIONS, itemLabel, NODES, PRODUCTION_SKILLS, RECIPES, UPGRADES, ZONES } from '../data/catalog.ts'
import type { ContentCatalog } from '../data/catalog.ts'
import { note } from './journal.ts'
import { LEARN_MIN_LEVEL, MAX_QUEUE, requireRule, TENDER_ID } from './limits.ts'
import { budLevelForXp, inventoryCapacity, inventorySlotsUsed, itemCount, levelForXp, upgradeRequirement } from './progression.ts'
import { activityAssigned, isBudCommitted } from './breeding.ts'
import type { ItemSource } from '../data/item-index.ts'
import type { ActivityOrder, Bud, FormationPreset, GameState, Gear, PlayerView, Skill, Upgrade, ZoneId } from './types.ts'

/** The single owner of every "can the player do this" rule. Commands throw `message`; the UI shows `label` plus progress. */
export interface Requirement {
  kind: 'level' | 'items' | 'coins' | 'catch' | 'zone' | 'wins' | 'discovery' | 'budLevel' | 'anyOf' | 'limit' | 'queue' | 'preset' | 'challenge'
  met: boolean
  /** Short target text without progress, e.g. 'Mining Lv 10' or 'Scrap ×5'. */
  label: string
  /** The exact RuleError text a command throws when this is the first unmet requirement. */
  message: string
  skill?: Skill; level?: number; current?: number
  itemId?: string; amount?: number; owned?: number
  zoneId?: ZoneId; discovery?: string
  options?: Requirement[]
}

export const unmet = (requirements: readonly Requirement[]) => requirements.find((entry) => !entry.met)

/** Throws the first unmet requirement's command message. */
export function requireMet(requirements: readonly Requirement[]): void {
  const missing = unmet(requirements)
  requireRule(!missing, missing?.message ?? '')
}

const skillLevel = (state: PlayerView, skill: Skill, level: number): Requirement => {
  const current = levelForXp(state.xp[skill])
  return { kind: 'level', met: current >= level, label: `${skill} Lv ${level}`, message: `Requires ${skill} level ${level}.`, skill, level, current }
}

const itemRequirement = (state: PlayerView, itemId: string, amount: number, message: string): Requirement => {
  const owned = itemCount(state, itemId)
  return { kind: 'items', met: owned >= amount, label: `${itemLabel(itemId)} ×${amount}`, message, itemId, amount, owned }
}

export function upgradeRequirements(state: PlayerView, id: Upgrade): Requirement[] {
  const upgrade = UPGRADES[id]
  const rank = state.upgrades[id]
  if (rank >= upgrade.maxLevel) return [{ kind: 'limit', met: false, label: 'Fully upgraded', message: 'This upgrade is at its limit.' }]
  const need = upgradeRequirement(upgrade, rank)
  return [
    ...id === 'worker' ? [{ kind: 'catch' as const, met: state.stats.catches > 0, label: 'First wild catch', message: 'Earn your first capture to unlock Bud work.' }] : [],
    skillLevel(state, upgrade.skill, need.level),
    ...Object.entries(need.items).map(([item, amount]) => itemRequirement(state, item, amount, 'Missing required upgrade materials.')),
    { kind: 'coins', met: state.coins >= need.coins, label: `${need.coins} coins`, message: 'You need more coins.', amount: need.coins, owned: state.coins },
  ]
}

/** Tender eligibility for gathering or crafting, in command order: skill level first, then zone or discovery. */
export function workRequirements(state: PlayerView, order: Extract<ActivityOrder, { kind: 'gather' | 'craft' }>, catalog: ContentCatalog = CATALOG): Requirement[] {
  if (order.kind === 'gather') {
    const node = catalog.nodes[order.nodeId]
    return [skillLevel(state, node.skill, node.level), {
      kind: 'zone', met: state.unlockedZones.includes(node.zoneId), label: `${catalog.zones[node.zoneId].name} access`,
      message: 'Meet this area’s combat or production requirement first.', zoneId: node.zoneId,
    }]
  }
  const recipe = catalog.recipes[order.recipeId]
  const discovery = recipe.discovery
  return [skillLevel(state, recipe.skill, recipe.level), ...discovery ? [{
    kind: 'discovery' as const, met: state.discoveries.includes(discovery), label: catalog.discoveries[discovery]?.label ?? 'Discover this recipe',
    message: 'Discover this recipe before crafting it.', discovery,
  }] : []]
}

const workSkill = (order: ActivityOrder) => order.kind === 'battle' ? null : order.kind === 'gather' ? NODES[order.nodeId].skill : RECIPES[order.recipeId].skill

/** Queue-specific rules, in command order; eligibility of the order itself stays with workRequirements. */
export function queueRequirements(state: PlayerView, workerId: string, order: ActivityOrder): Requirement[] {
  const active = state.activities[workerId]
  const assigned = !!active && activityAssigned(active)
  const sameSkill = workerId === TENDER_ID || !assigned || workSkill(active.order) === workSkill(order)
  return [
    { kind: 'queue', met: assigned, label: 'Start an order first', message: 'Start an activity before queuing another.' },
    { kind: 'queue', met: !assigned || active.remainingCount !== null, label: 'Current order is continuous: make it finite or replace it', message: 'Choose a finite order before adding to its queue.' },
    { kind: 'queue', met: order.count !== null && (order.count !== undefined || order.kind === 'craft'), label: 'Choose a quantity to queue', message: 'Queued orders need a finite cycle count.' },
    { kind: 'queue', met: sameSkill, label: 'Same skill as the current work', message: 'A Bud’s queue stays within its assigned skill.' },
    { kind: 'queue', met: !assigned || active.queue.length < MAX_QUEUE, label: `Queue full (${MAX_QUEUE})`, message: 'This work queue is full.', current: active?.queue.length ?? 0, amount: MAX_QUEUE },
  ]
}

/** The first unmet production-source requirement. Gathering bonuses and patrol drops need no separate unlock. */
export function sourceShortfall(state: PlayerView, source: Extract<ItemSource, { kind: 'node' | 'recipe' | 'gatherBonus' | 'patrolWin' }>): Requirement | undefined {
  if (source.kind === 'gatherBonus' || source.kind === 'patrolWin') return undefined
  return unmet(workRequirements(state, source.kind === 'node' ? { kind: 'gather', nodeId: source.nodeId } : { kind: 'craft', recipeId: source.recipeId }))
}

export function recipeInputRequirements(state: PlayerView, recipeId: string): Requirement[] {
  return Object.entries(RECIPES[recipeId].inputs).map(([item, amount]) => itemRequirement(state, item, amount, 'Missing required inputs.'))
}

const ZONE_MESSAGE = 'Meet this portal’s combat or production requirement first.'

export function zoneRequirements(state: PlayerView, zoneId: ZoneId): Requirement[] {
  const access = ZONES[zoneId].access
  if (!access || state.unlockedZones.includes(zoneId)) return []
  const previous = ZONES[access.previous].name
  const best = PRODUCTION_SKILLS.reduce((top, skill) => levelForXp(state.xp[skill]) > levelForXp(state.xp[top]) ? skill : top)
  const current = levelForXp(state.xp[best])
  const wins = state.stats.zoneWins[access.previous]
  const options: Requirement[] = [
    { kind: 'level', met: current >= access.productionLevel, label: `Production Lv ${access.productionLevel}`, message: ZONE_MESSAGE, skill: best, level: access.productionLevel, current },
    { kind: 'wins', met: wins >= access.wins, label: `${access.wins} ${previous} wins`, message: ZONE_MESSAGE, zoneId: access.previous, amount: access.wins, current: wins },
  ]
  return [
    { kind: 'zone', met: state.unlockedZones.includes(access.previous), label: `${previous} access`, message: ZONE_MESSAGE, zoneId: access.previous },
    { kind: 'anyOf', met: options.some((option) => option.met), label: options.map((option) => option.label).join(' or '), message: ZONE_MESSAGE, options },
  ]
}

/** One in-order pass over the zones; a zone opens when its previous zone is open and its anyOf is met. */
export function unlockEligibleZones(state: GameState, at: number): void {
  for (const zoneId of Object.keys(ZONES) as ZoneId[]) {
    const requirements = zoneRequirements(state, zoneId)
    if (requirements.length > 0 && !unmet(requirements)) {
      state.unlockedZones.push(zoneId)
      note(state, { at, kind: 'zone', zoneId })
    }
  }
}

/** Equipping needs the gear's combat skill (Vitality for armor without one) at its level. */
export function equipRequirements(state: PlayerView, gear: Pick<Gear, 'definitionId'>): Requirement[] {
  const definition = GEAR_DEFINITIONS[gear.definitionId]
  return [skillLevel(state, definition.skill ?? 'Vitality', definition.level)]
}

/** Learning needs a Bud (the given one, else the best owned) and Vitality at the learning level. */
export function techniqueRequirements(state: PlayerView, bud?: Bud): Requirement[] {
  const message = `Requires a level ${LEARN_MIN_LEVEL} Bud and Vitality level ${LEARN_MIN_LEVEL}.`
  const current = bud ? budLevelForXp(bud.xp) : Math.max(0, ...state.buds.map((entry) => budLevelForXp(entry.xp)))
  return [
    { kind: 'budLevel', met: current >= LEARN_MIN_LEVEL, label: `Bud Lv ${LEARN_MIN_LEVEL}`, message, level: LEARN_MIN_LEVEL, current },
    { ...skillLevel(state, 'Vitality', LEARN_MIN_LEVEL), message },
  ]
}

export const BATTLE_IDLE_MESSAGE = 'Stop the current battle order before changing your formation or gear.'
export const UNEQUIP_STORAGE_MESSAGE = 'Free an inventory slot before unequipping.'

const preset = (met: boolean, label: string, message: string): Requirement => ({ kind: 'preset', met, label, message })

/**
 * Applying a preset, in command order. Everything is checked against the current state before anything
 * changes, so applyPreset is all-or-nothing. A Bud already in the current formation is not "committed".
 */
export function presetRequirements(state: PlayerView, slot: number): Requirement[] {
  const saved = state.presets?.[slot]
  if (!saved) return [preset(false, 'Save a preset in this slot first', 'This preset slot is empty.')]
  return draftPresetRequirements(state, saved)
}

/** The same application checks for a local draft, without writing to a saved slot or live formation. */
export function draftPresetRequirements(state: PlayerView, saved: FormationPreset): Requirement[] {
  const patrol = state.activities[TENDER_ID]
  const missing = saved.budIds.filter((id) => !state.buds.some((bud) => bud.id === id)).length
  const gear = (['weapon', 'armor'] as const).flatMap((gearSlot) => {
    const id = saved[gearSlot]
    const piece = id === null ? undefined : state.equipment.find((entry) => entry.id === id && entry.slot === gearSlot)
    return id === null ? [] : [{ slot: gearSlot, id, piece }]
  })
  const owned = gear.flatMap((entry) => entry.piece ? [entry.piece] : [])
  // Unequipping fits when the pieces leaving the loadout fit alongside the ones leaving storage.
  const leaving = (['weapon', 'armor'] as const).filter((gearSlot) => state.loadout[gearSlot] && state.loadout[gearSlot] !== saved[gearSlot]).length
  const entering = gear.filter((entry) => state.loadout[entry.slot] !== entry.id).length
  return [
    preset(true, 'Saved preset', 'This preset slot is empty.'),
    preset(patrol?.order.kind !== 'battle' || !activityAssigned(patrol), 'Stop the patrol first', BATTLE_IDLE_MESSAGE),
    preset(missing === 0, `${missing} saved ${missing === 1 ? 'Bud' : 'Buds'} no longer owned`, `${missing} ${missing === 1 ? 'Bud' : 'Buds'} in this preset ${missing === 1 ? 'is' : 'are'} no longer owned.`),
    preset(saved.budIds.every((id) => state.formation.includes(id) || !isBudCommitted(state, id)), 'Free the preset Buds from work or breeding', 'A preset Bud is committed to work or breeding.'),
    preset(new Set(saved.budIds).size === saved.budIds.length, 'Unique Buds', 'Preset Buds must be unique.'),
    preset(owned.length === gear.length, 'Preset gear is no longer owned', 'Preset gear is no longer owned.'),
    ...owned.flatMap((piece) => equipRequirements(state, piece)),
    preset(leaving - entering <= 0 || inventorySlotsUsed(state) + leaving - entering <= inventoryCapacity(state), 'Free an inventory slot', UNEQUIP_STORAGE_MESSAGE),
  ]
}

export const RANKED_UNLOCK_MESSAGE = 'Catch a wild Bud and win three encounters to unlock ranked play.'

/**
 * Ranked access, in command order: a capture, three encounter wins, then a Bud in the formation.
 * The first two unlock the Ranked panel; the formation requirement gates publishing and matching.
 */
export function rankedRequirements(state: PlayerView): Requirement[] {
  return [
    { kind: 'catch', met: state.stats.catches >= 1, label: 'Catch a wild Bud', message: RANKED_UNLOCK_MESSAGE, amount: 1, current: Math.min(1, state.stats.catches) },
    { kind: 'wins', met: state.stats.wins >= 3, label: 'Win 3 encounters', message: RANKED_UNLOCK_MESSAGE, amount: 3, current: Math.min(3, state.stats.wins) },
    { kind: 'limit', met: state.formation.length >= 1, label: 'Add a Bud to your formation', message: 'Add at least one Bud to your formation for ranked play.' },
  ]
}
