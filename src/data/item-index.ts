import { CATALOG } from './catalog.ts'
import type { ContentCatalog, Recipe } from './catalog.ts'
import type { ProductionSkill, Upgrade, ZoneId } from '../game/types.ts'

export type ItemSource =
  | { kind: 'node'; nodeId: string; skill: ProductionSkill; level: number; zoneId: ZoneId }
  | { kind: 'recipe'; recipeId: string; skill: Recipe['skill']; level: number; quantity: number; discovery?: string }
  | { kind: 'gatherBonus'; chance: number; quantity: number }
  | { kind: 'patrolWin'; quantityPerTier: number }
export type ItemUse =
  | { kind: 'recipe'; recipeId: string; skill: Recipe['skill']; level: number; amount: number }
  | { kind: 'upgrade'; upgrade: Upgrade; amount: number }
  | { kind: 'capture'; bonus: number } | { kind: 'food'; durationMs: number } | { kind: 'breeding' }

/** A slower duplicate source of the same item that is no more demanding: geography does not make it a distinct choice. */
export function isRedundantNode(nodeId: string, catalog: ContentCatalog = CATALOG): boolean {
  const node = catalog.nodes[nodeId]
  return Object.entries(catalog.nodes).some(([id, other]) => id !== nodeId && other.itemId === node.itemId
    && other.durationMs < node.durationMs && other.level <= node.level)
}

/** Where an item (or gear definition id) comes from. Derived from the catalog only. */
export function itemSources(itemId: string, catalog: ContentCatalog = CATALOG): ItemSource[] {
  const sources: ItemSource[] = []
  for (const [nodeId, node] of Object.entries(catalog.nodes)) {
    if (node.itemId === itemId && !isRedundantNode(nodeId, catalog)) sources.push({ kind: 'node', nodeId, skill: node.skill, level: node.level, zoneId: node.zoneId })
  }
  for (const [recipeId, recipe] of Object.entries(catalog.recipes)) {
    const { output } = recipe
    if ('gearId' in output ? output.gearId === itemId : output.itemId === itemId) {
      sources.push({ kind: 'recipe', recipeId, skill: recipe.skill, level: recipe.level, quantity: 'quantity' in output ? output.quantity : 1, ...recipe.discovery && { discovery: recipe.discovery } })
    }
  }
  if (catalog.gatherBonus.itemId === itemId) sources.push({ kind: 'gatherBonus', chance: catalog.gatherBonus.chance, quantity: catalog.gatherBonus.quantity })
  if (catalog.patrolWin.itemId === itemId) sources.push({ kind: 'patrolWin', quantityPerTier: catalog.patrolWin.quantityPerTier })
  return sources
}

/** What an item is consumed by. The retired 'remote' upgrade is excluded. */
export function itemUses(itemId: string, catalog: ContentCatalog = CATALOG): ItemUse[] {
  const uses: ItemUse[] = []
  for (const [recipeId, recipe] of Object.entries(catalog.recipes)) {
    if (Object.hasOwn(recipe.inputs, itemId)) uses.push({ kind: 'recipe', recipeId, skill: recipe.skill, level: recipe.level, amount: recipe.inputs[itemId] })
  }
  for (const [id, upgrade] of Object.entries(catalog.upgrades)) {
    if (id !== 'remote' && Object.hasOwn(upgrade.items, itemId)) uses.push({ kind: 'upgrade', upgrade: id as Upgrade, amount: upgrade.items[itemId] })
  }
  if (Object.hasOwn(catalog.captureItems, itemId)) uses.push({ kind: 'capture', bonus: catalog.captureItems[itemId] })
  if (Object.hasOwn(catalog.food, itemId)) uses.push({ kind: 'food', durationMs: catalog.food[itemId] })
  if (itemId === 'brood-tonic') uses.push({ kind: 'breeding' })
  return uses
}

/** repeat: consumed by play and wanted again; permanent: unique gear kept once made; input: a material or compound feeding recipes and upgrades. */
export type ItemRole = 'repeat' | 'permanent' | 'input'
const REPEAT_ITEMS = ['capture-kit', 'prism-kit', 'tide-kit', 'trail-stew', 'mirror-stew', 'tide-stew', 'brood-tonic']
export const ITEM_ROLE: Readonly<Record<string, ItemRole>> = {
  ...Object.fromEntries(Object.keys(CATALOG.items).map((id) => [id, REPEAT_ITEMS.includes(id) ? 'repeat' : 'input'])),
  ...Object.fromEntries(Object.keys(CATALOG.gear).map((id) => [id, 'permanent'])),
}
