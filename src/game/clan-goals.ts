/** Evergreen clan goals: one shared item goal at a time, cycling forever with constant targets. */
export const CLAN_GOALS = [
  { id: 'bramble-bundle', name: 'Bramble Bundle', itemId: 'fiber', target: 40 },
  { id: 'field-rations', name: 'Field Rations', itemId: 'trail-stew', target: 10 },
  { id: 'capture-cache', name: 'Capture Cache', itemId: 'capture-kit', target: 10 },
] as const

/** The goal for a clan that has completed `stage` goals. */
export const clanGoal = (stage: number) => CLAN_GOALS[stage % CLAN_GOALS.length]

/** The lower market tax is earned once the first goal is complete and never stacks further. */
export const TAX_BENEFIT_STAGE = 1

/** The largest goal target; bounds a single contribution. */
export const CLAN_GOAL_MAX = Math.max(...CLAN_GOALS.map((goal) => goal.target))
