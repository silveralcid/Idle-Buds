import { CRAFT_MASTERY, GEAR_DEFINITIONS } from '../data/catalog.ts'

/** Added to the uniform gear draw: each Crafting level past 1 is worth `perLevel`, up to `cap`. */
export const masteryShift = (craftingLevel: number): number => Math.min(CRAFT_MASTERY.cap, (craftingLevel - 1) * CRAFT_MASTERY.perLevel)

const HUNDREDTHS = 100
const capSteps = Math.round(CRAFT_MASTERY.cap * HUNDREDTHS)

/** Exact roll odds. The shift is k hundredths, so every boundary of the draw is an integer in 1/(100·range) units. */
export function gearBonusOdds(definitionId: string, craftingLevel: number): { bonus: number; chance: number; percent: string }[] {
  const { minBonus, maxBonus } = GEAR_DEFINITIONS[definitionId]
  const range = maxBonus - minBonus + 1
  const steps = Math.min(capSteps, Math.max(0, craftingLevel - 1))
  const total = HUNDREDTHS * range
  const edge = (value: number) => Math.min(total, Math.max(0, value * HUNDREDTHS - steps * range))
  return Array.from({ length: range }, (_, index) => {
    const count = (index === range - 1 ? total : edge(index + 1)) - edge(index)
    return { bonus: minBonus + index, chance: count / total, percent: (Math.round(count * 1_000 / total) / 10).toFixed(1), count }
  }).filter((entry) => entry.count > 0).map(({ bonus, chance, percent }) => ({ bonus, chance, percent }))
}

/** The Crafting level at which each non-top bonus first becomes impossible; values that never do within the cap are omitted. */
export function masteryBreakpoints(definitionId: string): { level: number; bonus: number }[] {
  const { minBonus, maxBonus } = GEAR_DEFINITIONS[definitionId]
  const range = maxBonus - minBonus + 1
  return Array.from({ length: range - 1 }, (_, index) => ({ level: Math.ceil(HUNDREDTHS * (index + 1) / range) + 1, bonus: minBonus + index }))
    .filter((entry) => entry.level - 1 <= capSteps)
}
