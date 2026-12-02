import { CAPTURE_ITEMS, CHALLENGES, GEAR_DEFINITIONS, NODES, RECIPES, SPECIES, UPGRADES, ZONES } from '../../src/data/catalog.ts'
import { activityAssigned } from '../../src/game/breeding.ts'
import { levelForXp, MAX_EGGS, MAX_ORDER_COUNT, TENDER_ID, upgradeRequirement, workerCapacity, xpForLevel } from '../../src/game/index.ts'
import { budCombatStats } from '../../src/game/battle.ts'
import { challengeRequirements } from '../../src/game/challenges.ts'
import { unmet } from '../../src/game/requirements.ts'
import type { ActivityOrder, Bud, GameCommand, GearSlot, PlayerView, ProductionSkill, Skill, Upgrade, ZoneId } from '../../src/game/types.ts'

export const DECISION_CATEGORIES = ['zoneTarget', 'captureFilter', 'recipe', 'assignment', 'gear', 'formation', 'upgrade', 'breeding', 'hatch', 'challenge'] as const
export type DecisionCategory = typeof DECISION_CATEGORIES[number]
export interface Decision { category: DecisionCategory; detail: string }
export interface JourneyPlan { commands: GameCommand[]; decisions: Decision[] }
/** Reserved for caller-held notes. The policy is stateless: everything it needs is in the public view. */
export type JourneyMemory = Record<string, never>
/** `departing`: the player is about to leave, so every order issued now is left continuous, as a player sets work before going. */
export interface JourneyOptions { departing?: boolean }

const ZONE_ORDER: readonly ZoneId[] = ['earth', 'glassreach', 'hollowtide']
/** Policy 9a: Fishing comes right after the staples the gear chain needs (Mining, Crafting, Woodcutting), ahead of Farming and Synthesis, so a free slot reaches it. */
const WORKER_SKILLS: readonly ProductionSkill[] = ['Mining', 'Crafting', 'Woodcutting', 'Fishing', 'Farming', 'Synthesis']
/** Worn until the discipline's own first weapon exists, so no account fights unarmed. */
const STARTER_WEAPON = 'scrap-blade'
/** Policy 8: a staple at this stock needs no worker; a Bud on it may be reassigned. */
const AMPLE = 100
/** Policy 7: strongest effective combat value first (level, IVs and trait via budCombatStats), ties by id. */
export function formationOrder(buds: readonly Bud[]): string[] {
  const value = (bud: Bud) => { const stats = budCombatStats(bud); return 2 * stats.attack + stats.health }
  return [...buds].sort((a, b) => value(b) - value(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(bud => bud.id)
}
export const DISCIPLINES = ['Melee', 'Ranged', 'Resonance'] as const
export type Discipline = typeof DISCIPLINES[number]

/**
 * The account's weapon discipline, fixed by a stable hash of its first Bud's id (the account name is the same for every
 * lab account). The id is in the public view and never changes, so the choice never changes. Melee until a first Bud exists.
 */
export function chooseDiscipline(view: PlayerView): Discipline {
  const key = `${view.name}:${view.buds[0]?.id ?? ''}`
  let hash = 0x811c9dc5
  for (let index = 0; index < key.length; index += 1) hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193) >>> 0
  return view.buds.length ? DISCIPLINES[hash % DISCIPLINES.length] : 'Melee'
}

interface Rung { recipeId: string; gearId: string }
/**
 * Craftable gear for a slot and discipline from the existing recipes, ordered by Crafting level. Armor with no skill suits
 * everyone; weapons and skilled armor only the chosen discipline. A rung that is no bonus improvement over an easier one is dropped.
 */
function gearLadder(slot: GearSlot, discipline: Discipline): Rung[] {
  const rungs = Object.entries(RECIPES).flatMap(([recipeId, recipe]) => 'gearId' in recipe.output ? [{ recipeId, gearId: recipe.output.gearId }] : [])
    .filter(({ gearId }) => {
      const definition = GEAR_DEFINITIONS[gearId]
      return definition.slot === slot && (definition.skill === discipline || (slot === 'armor' && definition.skill === undefined))
    })
    .sort((a, b) => RECIPES[a.recipeId].level - RECIPES[b.recipeId].level)
  let best = 0
  return rungs.filter(({ gearId }) => {
    if (GEAR_DEFINITIONS[gearId].maxBonus <= best) return false
    best = GEAR_DEFINITIONS[gearId].maxBonus
    return true
  })
}
const PRODUCER: Record<string, string> = Object.fromEntries(Object.entries(RECIPES).flatMap(([id, recipe]) =>
  'itemId' in recipe.output ? [[recipe.output.itemId, id]] : []))

type Step = ActivityOrder | 'done' | null

function target(order: ActivityOrder): string {
  return order.kind === 'gather' ? order.nodeId : order.kind === 'craft' ? order.recipeId : order.zoneId
}

/**
 * Deterministic "careful collector" player. It reads only the public player view, exactly what the UI shows:
 * no game state, seed, RNG counter, id counter or hidden egg genetics. Rejections are returned to the caller's
 * trace rather than hidden, and the same view always yields the same plan.
 */
export function journeyActions(view: PlayerView, _memory: JourneyMemory = {}, options: JourneyOptions = {}): JourneyPlan {
  const commands: GameCommand[] = []
  const decisions: Decision[] = []
  const decide = (category: DecisionCategory, detail: string) => decisions.push({ category, detail })
  const inventory: Record<string, number> = { ...view.inventory }
  const upgrades = { ...view.upgrades }
  let coins = view.coins
  const have = (item: string) => inventory[item] ?? 0
  const discipline = chooseDiscipline(view)
  const level = (skill: Skill) => levelForXp(view.xp[skill])

  // 1. Target the lowest unlocked zone that still has an uncollected species.
  const owned = new Set(view.buds.map(bud => bud.speciesId))
  const unlocked = ZONE_ORDER.filter(zone => view.unlockedZones.includes(zone))
  const unfinished = unlocked.find(candidate => Object.keys(ZONES[candidate].encounters).some(id => !owned.has(id)))
  const zone: ZoneId = unfinished ?? unlocked.at(-1) ?? 'earth'
  /** The target zone still has a species this account does not own. */
  const uncaught = unfinished !== undefined
  const kit = Object.keys(CAPTURE_ITEMS)[ZONES[zone].tier - 1]
  const filters = [{ condition: 'new' as const, itemId: kit }, { condition: 'any' as const, itemId: 'skip' }]
  const filterChanged = JSON.stringify(filters) !== JSON.stringify(view.captureFilters)

  // 2. Resolve the next Tender order for an item: gather, craft, battle for Portal Dust, or train a gated skill.
  function train(skill: Skill, depth: number): Step {
    const nodes = Object.entries(NODES).filter(([, node]) => node.skill === skill && view.unlockedZones.includes(node.zoneId) && level(skill) >= node.level)
      .sort((a, b) => b[1].level - a[1].level)
    if (nodes.length) return { kind: 'gather', nodeId: nodes[0][0], count: 6 }
    const base = Object.values(RECIPES).find(recipe => recipe.skill === skill && recipe.level === 1 && 'itemId' in recipe.output)
    return base && 'itemId' in base.output ? obtain(base.output.itemId, have(base.output.itemId) + 3, depth + 1) : null
  }
  function craftStep(recipeId: string, times: number, depth: number): Step {
    const recipe = RECIPES[recipeId]
    for (const [item, quantity] of Object.entries(recipe.inputs)) {
      const step = obtain(item, quantity * times, depth + 1)
      if (step !== 'done') return step
    }
    if (level(recipe.skill) < recipe.level) return train(recipe.skill, depth + 1)
    return { kind: 'craft', recipeId, count: times }
  }
  function obtain(item: string, quantity: number, depth = 0): Step {
    const missing = quantity - have(item)
    if (missing <= 0) return 'done'
    if (depth > 8) return null
    if (item === 'portal-dust') return { kind: 'battle', zoneId: zone, count: missing }
    if (PRODUCER[item]) return craftStep(PRODUCER[item], missing, depth)
    const nodes = Object.entries(NODES).filter(([, node]) => node.itemId === item && view.unlockedZones.includes(node.zoneId))
    const ready = nodes.filter(([, node]) => level(node.skill) >= node.level).sort((a, b) => a[1].durationMs - b[1].durationMs)
    if (ready.length) return { kind: 'gather', nodeId: ready[0][0], count: Math.min(missing, 40) }
    return nodes.length ? train(nodes[0][1].skill, depth + 1) : null
  }

  // 3b. Bud work (after breeding): one Bud per production skill within worker capacity, matched to aptitude.
  const working = new Map(Object.values(view.activities).filter(activity => activity.workerId !== TENDER_ID && activityAssigned(activity))
    .map(activity => [activity.workerId, activity]))
  const workingSkills = new Set([...working.values()].map(activity => activity.order.kind === 'gather' ? NODES[activity.order.nodeId].skill
    : activity.order.kind === 'craft' ? RECIPES[activity.order.recipeId].skill : null))
  const breeding = new Set(view.breeding ? [view.breeding.primaryId, view.breeding.secondaryId] : [])
  let pool: Bud[] = view.buds.filter(bud => !working.has(bud.id) && !breeding.has(bud.id))
  // 3. Breeding comes before work (policy v3): a compatible same-group pair of idle Buds, only a few eggs in total.
  const breedCommands: GameCommand[] = []
  if (!view.breeding && view.stats.hatched + view.eggs.length < 2 && view.eggs.length < MAX_EGGS) {
    outer: for (const [index, primary] of pool.entries()) {
      for (const secondary of pool.slice(index + 1)) {
        const a = SPECIES[primary.speciesId]
        const b = SPECIES[secondary.speciesId]
        if (a.breedingGroup !== b.breedingGroup || (primary.sex === secondary.sex && primary.sex !== 'Asexual')) continue
        breedCommands.push({ type: 'breed', primaryId: primary.id, secondaryId: secondary.id })
        decide('breeding', `${a.name} with ${b.name}`)
        pool = pool.filter(candidate => candidate.id !== primary.id && candidate.id !== secondary.id)
        break outer
      }
    }
  }
  const assignments: GameCommand[] = []
  // Recipes a Bud is crafting, or would craft, whose inputs are not on hand: the Tender supplies them instead of leaving the Bud blocked.
  const shortRecipes = new Set<string>()
  const inputsOnHand = (recipeId: string) => Object.entries(RECIPES[recipeId].inputs).every(([item, quantity]) => have(item) >= quantity)
  for (const activity of working.values()) {
    if (activity.order.kind === 'craft' && !inputsOnHand(activity.order.recipeId)) shortRecipes.add(activity.order.recipeId)
  }
  let slots = workerCapacity(view) - working.size
  // Policy 8. Fishing: a Bud fishes a fish node a wanted gear recipe needs, once the Tender's Fishing level allows that node. It comes
  // before gathering a staple, and a Bud on an ample staple makes room for it. (Bud work earns Bud XP only, so it cannot train Crafting.)
  const wantedRungs = (['weapon', 'armor'] as const).flatMap(slot => view.stats.catches > 0 ? gearTarget(slot) ?? [] : [])
  const fishNode = wantedRungs.flatMap(({ rung }) => Object.entries(RECIPES[rung.recipeId].inputs))
    .flatMap(([item, quantity]) => Object.entries(NODES).filter(([, node]) => node.skill === 'Fishing' && node.itemId === item && have(item) < quantity
      && view.unlockedZones.includes(node.zoneId)).filter(([, node]) => level('Fishing') >= node.level).map(([nodeId]) => nodeId))
  const fishWanted = fishNode[0]
  const STAPLE: Readonly<Record<string, string>> = { 'earth-scrap': 'scrap', 'earth-fiber': 'fiber', 'earth-greens': 'greens' }
  const priority: readonly ProductionSkill[] = fishWanted ? ['Fishing'] : []
  const stops: GameCommand[] = []
  for (const skill of priority) {
    const free = slots > 0 || [...working.values()].some(activity => activity.order.kind === 'gather' && STAPLE[activity.order.nodeId] && have(STAPLE[activity.order.nodeId]) >= AMPLE)
    if (workingSkills.has(skill) || !free || !pool.some(bud => SPECIES[bud.speciesId].aptitudes.includes(skill))) continue
    if (slots <= 0) {
      const [workerId, activity] = [...working].find(([, entry]) => entry.order.kind === 'gather' && STAPLE[entry.order.nodeId] && have(STAPLE[entry.order.nodeId]) >= AMPLE)!
      stops.push({ type: 'stopActivity', workerId })
      decide('assignment', `stop ${workerId} (${target(activity.order)} stock is ample) for ${skill}`)
      working.delete(workerId)
      pool = [...pool, ...view.buds.filter(bud => bud.id === workerId)]
      slots += 1
    }
    break
  }
  const skillOrder = [...priority, ...WORKER_SKILLS.filter(skill => !priority.includes(skill))]
  for (const skill of skillOrder) {
    if (slots <= 0) break
    if (workingSkills.has(skill)) continue
    const bud = pool.find(candidate => SPECIES[candidate.speciesId].aptitudes.includes(skill))
    if (!bud) continue
    const order: ActivityOrder | null = skill === 'Mining' ? (have('scrap') < AMPLE ? { kind: 'gather', nodeId: 'earth-scrap' } : null)
      : skill === 'Woodcutting' ? (have('fiber') < AMPLE ? { kind: 'gather', nodeId: 'earth-fiber' } : null)
        : skill === 'Farming' ? (have('greens') < AMPLE ? { kind: 'gather', nodeId: 'earth-greens' } : null)
          : skill === 'Crafting' ? (have('capture-kit') < 10 || options.departing ? { kind: 'craft', recipeId: 'capture-kit', count: options.departing ? null : 10 } : null)
            : skill === 'Synthesis' ? (view.stats.wins > 0 ? { kind: 'craft', recipeId: 'portal-compound', count: options.departing ? null : 5 } : null)
              : { kind: 'gather', nodeId: fishWanted ?? 'earth-minnow' }
    if (!order) continue
    if (order.kind === 'craft' && !inputsOnHand(order.recipeId)) { shortRecipes.add(order.recipeId); continue }
    assignments.push({ type: 'startActivity', workerId: bud.id, order })
    decide('assignment', `${SPECIES[bud.speciesId].name} to ${skill}: ${target(order)}`)
    pool = pool.filter(candidate => candidate.id !== bud.id)
    slots -= 1
  }

  const hatchCommands: GameCommand[] = view.eggs.filter(egg => egg.readyAt <= view.lastAt).map(egg => {
    decide('hatch', `${SPECIES[egg.speciesId].name} egg`)
    return { type: 'hatch', eggId: egg.id } as const
  })

  // 5. Remaining Buds fight beside the Tender; the best owned gear is worn.
  const formation = formationOrder(pool).slice(0, 5)
  const formationChanged = JSON.stringify(formation) !== JSON.stringify(view.formation)
  const equips: GameCommand[] = []
  for (const slot of ['weapon', 'armor'] as const) {
    const best = view.equipment.filter(gear => {
      if (gear.slot !== slot) return false
      const definition = GEAR_DEFINITIONS[gear.definitionId]
      if (slot === 'weapon' && definition.skill !== discipline && gear.definitionId !== STARTER_WEAPON) return false
      return level(definition.skill ?? 'Vitality') >= definition.level
    }).sort((a, b) => Number(GEAR_DEFINITIONS[b.definitionId].skill === discipline) - Number(GEAR_DEFINITIONS[a.definitionId].skill === discipline)
      || b.bonus - a.bonus)[0]
    if (best && view.loadout[slot] !== best.id) {
      equips.push({ type: 'equip', slot, gearId: best.id })
      decide('gear', `equip ${GEAR_DEFINITIONS[best.definitionId].name} +${best.bonus}`)
    }
  }
  const tender = view.activities[TENDER_ID]
  const fighting = tender?.order.kind === 'battle' && activityAssigned(tender)
  // 5b. Challenges: the lowest uncleared one that can be attempted now (the patrol is stopped for it and restarted after),
  // otherwise the lowest one that can be repeated. Requirements are read as they will stand after this plan's formation change.
  const afterPlan: PlayerView = { ...view, formation, activities: Object.fromEntries(Object.entries(view.activities).filter(([workerId]) => workerId !== TENDER_ID)) }
  const attemptable = Object.keys(CHALLENGES).filter(id => !unmet(challengeRequirements(afterPlan, id)))
  const challengeId = attemptable.find(id => !view.challenges?.[id]?.clears) ?? attemptable[0]
  const stopTender = fighting && (formationChanged || equips.length > 0 || challengeId !== undefined)

  // 6. Upgrades whose requirements are met now. Worker slots first; tools and storage once those are full.
  const purchases: GameCommand[] = []
  for (const upgrade of ['worker', 'tool', 'storage'] as const satisfies readonly Upgrade[]) {
    if (upgrade !== 'worker' && upgrades.worker < UPGRADES.worker.maxLevel) continue
    const definition = UPGRADES[upgrade]
    const current = upgrades[upgrade]
    if (current >= definition.maxLevel || (upgrade === 'worker' && view.stats.catches === 0)) continue
    const times = current + 1
    const need = upgradeRequirement(definition, current)
    const items = Object.entries(need.items)
    if (level(definition.skill) < need.level || coins < need.coins || items.some(([item, quantity]) => have(item) < quantity)) continue
    purchases.push({ type: 'buyUpgrade', upgrade })
    decide('upgrade', `${definition.name} level ${times}`)
    coins -= need.coins
    for (const [item, quantity] of items) inventory[item] -= quantity
    upgrades[upgrade] = times
  }

  // 7. The Tender's next order: kit stock, then missing gear, then the next worker slot, otherwise battle for catches.
  function workerUpgradeStep(): Step {
    const current = upgrades.worker
    const definition = UPGRADES.worker
    if (view.stats.catches === 0 || current >= definition.maxLevel || coins < definition.coins * (current + 1)) return 'done'
    const need = upgradeRequirement(definition, current)
    for (const [item, quantity] of Object.entries(need.items)) {
      const step = obtain(item, quantity)
      if (step !== 'done') return step
    }
    return level(definition.skill) < need.level ? train(definition.skill, 1) : 'done'
  }
  // Gear (policy 8): the next rung of the discipline's ladder above the best owned one, when it is discovered and wearable. A Crafting
  // level shortfall no longer stops the rung: craftStep gathers the inputs, and a departing Tender trains Crafting toward it.
  function gearTarget(slot: GearSlot): { rung: Rung; owned: number } | null {
    const ladder = gearLadder(slot, discipline)
    const owned = ladder.findLastIndex(rung => view.equipment.some(gear => gear.definitionId === rung.gearId))
    const rung = ladder[owned + 1]
    if (!rung) return null
    const definition = GEAR_DEFINITIONS[rung.gearId]
    const discovery = RECIPES[rung.recipeId].discovery
    const discovered = discovery === undefined || view.discoveries.includes(discovery)
    return owned + 1 === 0 || (discovered && level(definition.skill ?? 'Vitality') >= definition.level) ? { rung, owned } : null
  }
  function gearStep(slot: GearSlot): Step {
    if (view.stats.catches === 0) return 'done'
    const ladder = gearLadder(slot, discipline)
    const wanted = gearTarget(slot)
    if (slot === 'weapon' && (wanted?.owned ?? 0) < 0 && level('Crafting') < RECIPES[ladder[0].recipeId].level && !view.equipment.some(gear => gear.definitionId === STARTER_WEAPON)) {
      return craftStep(STARTER_WEAPON, 1, 0)
    }
    return wanted ? craftStep(wanted.rung.recipeId, 1, 0) : 'done'
  }
  // A slot whose first rung needs Crafting training waits behind the other slot, so cheap gear is never held up by a grind.
  const waits = (slot: GearSlot) => Number(level('Crafting') < RECIPES[gearLadder(slot, discipline)[0].recipeId].level)
  const gearSlots = (['weapon', 'armor'] as const).toSorted((a, b) => waits(a) - waits(b))
  function supplyStep(): Step {
    for (const recipeId of shortRecipes) {
      for (const [item, quantity] of Object.entries(RECIPES[recipeId].inputs)) {
        if (have(item) >= quantity) continue
        const step = obtain(item, quantity * 5)
        if (step && step !== 'done') return step
      }
    }
    return 'done'
  }
  // Policy 8: only holding no kit at all is urgent. A higher-tier kit chain (Tide needs Crafting 22 and Synthesis 22) is otherwise
  // one need among the rest, behind gear, so a long chain cannot take every visit.
  const kitNeed = () => have(kit) < 1 ? obtain(kit, view.stats.catches === 0 ? 1 : kit === 'capture-kit' ? 3 : 1) : 'done'
  const noKitAtAll = !Object.keys(CAPTURE_ITEMS).some(item => have(item) > 0)
  const needs: readonly (() => Step)[] = [
    () => noKitAtAll ? kitNeed() : 'done',
    supplyStep,
    ...gearSlots.map(slot => () => gearStep(slot)),
    kitNeed,
    workerUpgradeStep,
  ]
  let wanted: ActivityOrder = { kind: 'battle', zoneId: zone }
  // While the target zone has uncaught species the Tender alternates: after any order that was not a battle it battles for a check-in,
  // so a supply or training chain can never take every check-in. The kit need (nothing to capture with otherwise) is exempt.
  const lastWasBattle = tender?.order.kind === 'battle'
  const kitStep = needs[0]()
  if (kitStep && kitStep !== 'done') wanted = kitStep
  else if (!uncaught || lastWasBattle) {
    for (const need of needs.slice(1)) {
      const step = need()
      if (step && step !== 'done') { wanted = step; break }
    }
  }
  // Leaving: keep a gather going, otherwise keep battling the target zone, so the Tender is never idle while away.
  if (options.departing && uncaught && !(kitStep && kitStep !== 'done')) wanted = { kind: 'battle', zoneId: zone }
  else if (options.departing && wanted.kind === 'gather') wanted = { kind: 'gather', nodeId: wanted.nodeId }
  else if (options.departing && wanted.count !== undefined) wanted = { kind: 'battle', zoneId: zone }
  // Policy 8: leaving with every zone open and a wanted gear rung above the Crafting level, the Tender crafts capture kits (from scrap on
  // hand, so the order cannot block) until the rung's level is reached, then battles on. Bud work never trains the Tender's Crafting.
  let afterTraining: ActivityOrder | undefined
  const shortRungs = wantedRungs.filter(({ rung }) => level('Crafting') < RECIPES[rung.recipeId].level).map(({ rung }) => RECIPES[rung.recipeId].level)
  if (options.departing && unlocked.length === ZONE_ORDER.length && shortRungs.length) {
    const deficit = xpForLevel(Math.min(...shortRungs), 'tender') - view.xp.Crafting
    const batch = Math.min(Math.ceil(deficit / RECIPES['capture-kit'].xp), Math.floor(have('scrap') / 3), MAX_ORDER_COUNT)
    if (batch >= 1) {
      afterTraining = { kind: 'battle', zoneId: zone, count: MAX_ORDER_COUNT }
      wanted = { kind: 'craft', recipeId: 'capture-kit', count: batch }
    }
  }
  const restart = stopTender || !tender || tender.status === 'complete'
    || tender.order.kind !== wanted.kind || target(tender.order) !== target(wanted)

  // Emit in rule order: stop battle, free Buds from the formation, then assign, breed, hatch, equip, buy, start.
  if (filterChanged) {
    commands.push({ type: 'setCaptureFilters', filters })
    decide('captureFilter', `not currently owned species with ${kit}`)
  }
  if (stopTender) commands.push({ type: 'stopActivity' })
  commands.push(...stops)
  if (formationChanged) {
    commands.push({ type: 'setFormation', budIds: formation })
    decide('formation', `${formation.length} Bud${formation.length === 1 ? '' : 's'} beside the Tender`)
  }
  commands.push(...equips, ...assignments, ...hatchCommands, ...breedCommands, ...purchases)
  if (challengeId !== undefined) {
    commands.push({ type: 'attemptChallenge', challengeId })
    decide('challenge', `${CHALLENGES[challengeId].name}${view.challenges?.[challengeId]?.clears ? ' (repeat)' : ' (first clear)'}`)
  }
  if (restart) {
    commands.push({ type: 'startActivity', order: wanted })
    if (afterTraining) commands.push({ type: 'queueActivity', order: afterTraining })
    if (wanted.kind === 'battle') decide('zoneTarget', `battle ${ZONES[wanted.zoneId].name} with ${kit}`)
    else decide('recipe', `${wanted.kind} ${target(wanted)} x${wanted.count ?? 1}`)
  }
  return { commands, decisions }
}
