import type * as Catalog from '../../src/data/catalog.ts'

/**
 * Test-only ORIGINAL catalog proving the idler foundations (scheduler, command validation, inventory,
 * progression, save/replay) run unchanged on different content. It is not a second game.
 *
 * Game-specific on purpose: the ZoneId keys (earth/glassreach/hollowtide are a typed union, so zones
 * are only renamed), skills, upgrade keys, combat/breeding rules and the 'brood-tonic' item id.
 */
type Content = Pick<typeof Catalog,
  'ITEM_DEFINITIONS' | 'CAPTURE_ITEMS' | 'NODES' | 'RECIPES' | 'GEAR_DEFINITIONS' | 'SPECIES' | 'ZONES' | 'UPGRADES'
  | 'FOOD_DURATION' | 'GATHER_BONUS_DROP' | 'PATROL_WIN_DROP' | 'DISCOVERIES' | 'CHALLENGES' | 'STARTING' | 'itemLabel'>

const ZONES: Content['ZONES'] = {
  earth: { name: 'Saltmarsh', tier: 1, description: 'Reed flats at low tide.', durationMs: 12_000, encounters: { 'marsh-heron': 1 } },
  glassreach: {
    name: 'Cinder Dunes', tier: 2, description: 'Wind-cut dunes.', durationMs: 16_000, encounters: { 'marsh-heron': 1 },
    access: { previous: 'earth', wins: 40, productionLevel: 10 },
  },
  hollowtide: {
    name: 'Deep Shelf', tier: 3, description: 'A drowned shelf beyond the dunes.', durationMs: 20_000, encounters: { 'marsh-heron': 1 },
    access: { previous: 'glassreach', wins: 250, productionLevel: 22 },
  },
}

export const ALTERNATE_CATALOG: Content = {
  ITEM_DEFINITIONS: {
    reed: { name: 'Marsh Reed', tier: 1, description: 'Pliable stalks for weaving.' },
    salt: { name: 'Grey Salt', tier: 1, description: 'Coarse salt raked from the flats.' },
    pearl: { name: 'Mud Pearl', tier: 1, description: 'A dull pearl from the creek bed.' },
    snare: { name: 'Reed Snare', tier: 1, description: 'A single-use woven trap.' },
    'brood-tonic': { name: 'Marsh Tonic', tier: 1, description: 'A salty tonic for breeding.' },
  },
  CAPTURE_ITEMS: { snare: 0 },
  NODES: {
    'marsh-reed': { name: 'Reed Beds', zoneId: 'earth', skill: 'Woodcutting', itemId: 'reed', level: 1, durationMs: 3_000, xp: 8 },
    'marsh-salt': { name: 'Salt Pans', zoneId: 'earth', skill: 'Mining', itemId: 'salt', level: 1, durationMs: 4_000, xp: 8 },
    'marsh-pearl': { name: 'Creek Bed', zoneId: 'earth', skill: 'Fishing', itemId: 'pearl', level: 1, durationMs: 5_000, xp: 8 },
  },
  RECIPES: {
    snare: { name: 'Reed Snare', skill: 'Crafting', level: 1, durationMs: 4_000, xp: 12, inputs: { reed: 2, salt: 1 }, output: { itemId: 'snare', quantity: 1 } },
    'brood-tonic': { name: 'Marsh Tonic', skill: 'Synthesis', level: 1, durationMs: 5_000, xp: 12, inputs: { pearl: 1, salt: 1 }, output: { itemId: 'brood-tonic', quantity: 1 } },
    'reed-vest': { name: 'Reed Vest', skill: 'Crafting', level: 2, durationMs: 6_000, xp: 14, inputs: { reed: 3, pearl: 1 }, output: { gearId: 'reed-vest' } },
  },
  GEAR_DEFINITIONS: {
    'reed-vest': { name: 'Reed Vest', slot: 'armor', level: 1, minBonus: 1, maxBonus: 3, techniques: ['Guard'] },
  },
  SPECIES: {
    'marsh-heron': {
      id: 'marsh-heron', name: 'Marsh Heron', affinity: 'Core', tier: 1, rarity: 'Common', attack: 2, health: 8,
      aptitudes: ['Woodcutting', 'Fishing'], ability: 'Guard', signature: 'bulwark', techniques: ['Strike', 'Mend'],
      breedingGroup: 'Marsh', capturePenalty: 2,
    },
  },
  ZONES,
  UPGRADES: {
    tool: { name: 'Rakes', description: 'More per gather.', maxLevel: 2, coins: 15, items: { reed: 4, salt: 2 }, skill: 'Mining', levels: [2, 12] },
    worker: { name: 'Hired Hands', description: 'More Bud slots.', maxLevel: 2, coins: 25, items: { reed: 5, snare: 1 }, skill: 'Crafting', levels: [3, 14] },
    storage: { name: 'Drying Racks', description: 'More inventory slots.', maxLevel: 3, coins: 20, items: { reed: 5, salt: 3 }, skill: 'Woodcutting', levels: [2, 8, 16] },
    remote: { name: 'Retired Relay', description: 'Retired.', maxLevel: 1, coins: 45, items: { pearl: 2 }, skill: 'Crafting', levels: [3] },
  },
  FOOD_DURATION: {},
  GATHER_BONUS_DROP: { itemId: 'pearl', chance: 0.075, quantity: 1 },
  PATROL_WIN_DROP: { itemId: 'pearl', quantityPerTier: 1 },
  DISCOVERIES: {},
  CHALLENGES: {},
  STARTING: { zoneId: 'earth', captureItemId: 'snare' },
  itemLabel: (id) => ALTERNATE_CATALOG.ITEM_DEFINITIONS[id]?.name ?? id,
}
