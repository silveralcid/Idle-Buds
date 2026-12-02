import { CAPTURE_ITEMS, DISCOVERIES, PATROL_WIN_DROP, SPECIES, ZONES } from '../data/catalog.ts'
import { buildFormation, getLoadout, resolveBattle } from './battle.ts'
import { addBud, addEgg, rollGenetics } from './breeding.ts'
import { hasDiscoveredSpecies, ownsSpecies, recordSpecies } from './collection.ts'
import { MAX_BUDS, MAX_EGGS } from './limits.ts'
import { awardItems, budSlotsUsed, earnBudXp, earnCoins, earnXp, itemCount, levelForXp, takeItems } from './progression.ts'
import { eventRandom } from './random.ts'
import type { Random } from './random.ts'
import type { BattleUnit, CaptureFilter, EncounterResult, GameState, PlayerView, Species, ZoneId } from './types.ts'

export function captureChance(state: PlayerView, speciesId: string, itemId: string): number {
  const species = Object.hasOwn(SPECIES, speciesId) ? SPECIES[speciesId] : undefined
  const bonus = Object.hasOwn(CAPTURE_ITEMS, itemId) ? CAPTURE_ITEMS[itemId] : undefined
  if (!species || bonus === undefined) return 0
  const { discipline } = getLoadout(state)
  const mastery = Math.min(12, levelForXp(state.xp[discipline]) + levelForXp(state.xp.Vitality) - 2)
  return Math.max(5, Math.min(98, 90 - species.capturePenalty + bonus + mastery))
}

export function filterMatches(state: PlayerView, filter: CaptureFilter, species: Species): boolean {
  switch (filter.condition) {
    case 'any': return true
    case 'new': return !ownsSpecies(state, species.id)
    case 'undiscovered': return !hasDiscoveredSpecies(state, species.id)
    case 'affinity': return filter.value === species.affinity
    case 'rarity': return filter.value === species.rarity
    case 'species': return filter.value === species.id
  }
}

function capture(state: GameState, species: Species, random: Random, at: number): EncounterResult['capture'] {
  const filter = state.captureFilters.find((entry) => filterMatches(state, entry, species))
  const itemId = filter?.itemId
  if (!itemId || itemId === 'skip') return { outcome: 'skipped', reason: itemId ? 'Matching filter skipped capture.' : 'No capture filter matched.' }
  if (budSlotsUsed(state) >= MAX_BUDS) return { outcome: 'unavailable', itemId, reason: 'Your collection is full.' }
  if (!itemCount(state, itemId)) return { outcome: 'unavailable', itemId, reason: 'The matching capture item was out of stock.' }

  const chance = captureChance(state, species.id, itemId)
  takeItems(state, { [itemId]: 1 })
  if (random() * 100 >= chance) return { outcome: 'failed', itemId, chance, reason: 'The Bud broke free.' }
  addBud(state, species.id, rollGenetics(species, random))
  state.stats.catches += 1
  recordSpecies(state, species.id, 'caught', at)
  return { outcome: 'caught', chance, itemId, reason: `${species.name} joined your collection.` }
}

function chooseSpecies(zoneId: ZoneId, random: Random): Species {
  const species = Object.entries(ZONES[zoneId].encounters)
  let roll = random() * species.reduce((sum, [, weight]) => sum + weight, 0)
  for (const [id, weight] of species) {
    if (roll < weight) return SPECIES[id]
    roll -= weight
  }
  return SPECIES[species[species.length - 1][0]]
}

export function wildUnit(species: Species, id: string): BattleUnit {
  return { id, name: species.name, speciesId: species.id, attack: species.attack, health: species.health, affinity: species.affinity, ability: species.ability, signature: species.signature }
}

export function completeEncounter(state: GameState, zoneId: ZoneId, at: number): void {
  const random = eventRandom(state, 'encounter')
  const zone = ZONES[zoneId]
  const species = chooseSpecies(zoneId, random)
  const encounter = {
    buds: zone.tier > 1 ? [wildUnit(chooseSpecies(zoneId, random), 'escort')] : [],
    commander: wildUnit(species, 'wild'),
  }
  const battle = resolveBattle(buildFormation(state), encounter, random().toString())
  const won = battle.winner === 'left'
  const reward = won ? zone.tier * 12 : zone.tier * 3
  const { discipline, support } = getLoadout(state)
  const supportXp = support && discipline !== 'Resonance' ? Math.floor(reward / 4) : 0
  earnXp(state, discipline, reward - supportXp, at)
  earnXp(state, 'Vitality', Math.ceil(reward / 2), at)
  if (supportXp) earnXp(state, 'Resonance', supportXp, at)
  for (const bud of state.buds) {
    if (state.formation.includes(bud.id)) earnBudXp(state, bud, reward, at)
  }

  state.stats.battles += 1
  let result: EncounterResult['capture'] = { outcome: 'skipped', reason: 'Capture requires a victory.' }
  if (won) {
    state.stats.wins += 1
    state.stats.zoneWins[zoneId] += 1
    earnCoins(state, 7 * zone.tier)
    awardItems(state, 'tender', PATROL_WIN_DROP.itemId, zone.tier * PATROL_WIN_DROP.quantityPerTier)
    const canFindEgg = state.stats.catches > 0
    result = capture(state, species, random, at)
    if (canFindEgg && state.eggs.length + Number(state.breeding !== null) < MAX_EGGS && random() < 0.06) {
      addEgg(state, species.id, rollGenetics(species, random), at, 'wild')
    }

    for (const [id, discovery] of Object.entries(DISCOVERIES)) {
      if (discovery.zoneId === zoneId && !state.discoveries.includes(id)) state.discoveries.push(id)
    }
  }
  state.lastEncounter = { id: `encounter-${state.stats.battles}`, completedAt: at, zoneId, speciesId: species.id, battle, capture: result }
}
