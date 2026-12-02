import { advance, createPlayer, levelForXp, OFFLINE_CAP_MS, publicState, TENDER_ID } from '../../src/game/index.ts'
import { activityAssigned } from '../../src/game/breeding.ts'
import { CHALLENGES, GEAR_DEFINITIONS, itemLabel, NODES, RECIPES, SKILLS } from '../../src/data/catalog.ts'
import { itemSources } from '../../src/data/item-index.ts'
import { sourceShortfall, unmet, workRequirements } from '../../src/game/requirements.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { chooseDiscipline, DECISION_CATEGORIES, journeyActions } from './journey-policy.ts'
import type { Decision } from './journey-policy.ts'
import { digest } from './provenance.ts'
import type { AssertionResult } from './report.ts'
import type { ScenarioContext, ScenarioDefinition } from './types.ts'

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const CHECK_IN_MS = 30 * SECOND
/** Identical first active session for every variant: a check-in every 30 simulated seconds for 45 minutes. */
const SESSION_MS = 45 * MINUTE
/** Later returns are short visits: this many check-ins, 30 s apart, then the player leaves again. */
const VISIT_CHECK_INS = 5
/** Returns at multiples of the interval, measured from journey start, until this bounded horizon. */
const HORIZON_MS = 24 * HOUR
const RETURN_MS: Readonly<Record<string, number>> = { frequent: 4 * HOUR, daily: 24 * HOUR }
const PLAYER_NAME = 'Lab Tender'

type Milestone = 'firstKit' | 'firstCatch' | 'firstAssignedWorker' | 'glassreachUnlocked' | 'hollowtideUnlocked'
  | 'firstGearEquipped' | 'firstBreedingStarted' | 'firstHatch'
const REACHED: Readonly<Record<Milestone, (view: PlayerView) => boolean>> = {
  firstKit: view => ['capture-kit', 'prism-kit', 'tide-kit'].some(item => (view.inventory[item] ?? 0) > 0)
    || view.lastEncounter?.capture.itemId !== undefined,
  firstCatch: view => view.stats.catches > 0,
  firstAssignedWorker: view => Object.values(view.activities).some(activity => activity.workerId !== 'tender' && activityAssigned(activity)),
  glassreachUnlocked: view => view.unlockedZones.includes('glassreach'),
  hollowtideUnlocked: view => view.unlockedZones.includes('hollowtide'),
  firstGearEquipped: view => Object.keys(view.loadout).length > 0,
  firstBreedingStarted: view => view.breeding !== null || view.eggs.some(egg => egg.source === 'bred') || view.stats.hatched > 0,
  firstHatch: view => view.stats.hatched > 0,
}
const MILESTONES = Object.keys(REACHED) as Milestone[]

/** G01's declared numeric targets, separate from milestone reachability and evaluated for each seed. */
export function g01PacingChecks(reached: Readonly<Partial<Record<Milestone, number | null>>>, variant: string, maxTenderLevelAt24h: number | null): AssertionResult[] {
  if (variant !== 'frequent' && variant !== 'daily') throw new Error('Unknown journey return variant.')
  const check = (id: string, actual: number | null | undefined, minimum: number, maximum: number, unit: string): AssertionResult => ({
    id: `pacing-g01-${id}`,
    passed: typeof actual === 'number' && Number.isFinite(actual) && actual >= minimum && actual <= maximum,
    detail: `G01 target ${minimum}–${maximum} ${unit}, inclusive; observed ${actual ?? 'missing'} ${unit}.`,
  })
  return [
    check('first-kit', reached.firstKit, 0, 3 * MINUTE, 'ms'),
    check('first-catch', reached.firstCatch, 0, 6 * MINUTE, 'ms'),
    check('first-worker', reached.firstAssignedWorker, 0, 8 * MINUTE, 'ms'),
    check('glassreach', reached.glassreachUnlocked, 10 * MINUTE, 45 * MINUTE, 'ms'),
    check('hollowtide', reached.hollowtideUnlocked, variant === 'frequent' ? 90 * MINUTE : 0, variant === 'frequent' ? 12 * HOUR : 24 * HOUR, 'ms'),
    check('first-gear', reached.firstGearEquipped, 0, 20 * MINUTE, 'ms'),
    check('first-breeding', reached.firstBreedingStarted, 0, 60 * MINUTE, 'ms'),
    check('top-level-24h', maxTenderLevelAt24h, 1, 60, 'level'),
  ]
}

/** G04 gear recipes whose acquisition path is observed (never acted on): when the level is met and when every input has a non-market source. */
const GEAR_PROBE = ['mirror-sling', 'prism-cleaver', 'glass-carapace', 'tide-recurve', 'basalt-maul', 'tide-shell'] as const
type GearProbe = { levelMs: number | null; inputsMs: number | null }

/** The first thing between the player and crafting this recipe: its work requirements, then an input with no available source. */
function gearBottleneck(view: PlayerView, recipeId: string): string {
  const missing = unmet(workRequirements(view, { kind: 'craft', recipeId }))
  if (missing) return missing.label
  for (const [itemId, amount] of Object.entries(RECIPES[recipeId].inputs)) {
    if ((view.inventory[itemId] ?? 0) >= amount) continue
    // These production-readiness probes do not assume a challenge victory or a remaining one-time grant.
    const shortfalls = itemSources(itemId).filter(source => source.kind !== 'challenge').map(source => sourceShortfall(view, source))
    if (!shortfalls.some(missing => !missing)) return `${itemLabel(itemId)} via ${shortfalls[0]?.label ?? 'no source'}`
  }
  return 'none'
}

function observeGear(view: PlayerView, probe: Record<string, GearProbe>) {
  for (const id of GEAR_PROBE) {
    const record = probe[id]
    if (record.levelMs === null && levelForXp(view.xp.Crafting) >= RECIPES[id].level) record.levelMs = view.lastAt
    if (record.inputsMs === null && Object.entries(RECIPES[id].inputs).every(([itemId, amount]) => (view.inventory[itemId] ?? 0) >= amount
      || itemSources(itemId).filter(source => source.kind !== 'challenge').some(source => !sourceShortfall(view, source)))) record.inputsMs = view.lastAt
  }
}

function slug(text: string): string {
  return text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '').slice(0, 48)
}

/** Check-in times: the first session, then a short visit at each scheduled return. The last check-in of each is a departure. */
function schedule(interval: number): { at: number; departing: boolean }[] {
  const times: { at: number; departing: boolean }[] = []
  for (let at = 0; at <= SESSION_MS; at += CHECK_IN_MS) times.push({ at, departing: at + CHECK_IN_MS > SESSION_MS })
  for (let at = interval; at <= HORIZON_MS; at += interval) {
    for (let visit = 0; visit < VISIT_CHECK_INS; visit += 1) times.push({ at: at + visit * CHECK_IN_MS, departing: visit === VISIT_CHECK_INS - 1 })
  }
  return times
}

/**
 * Read-only observer for the C04R calibration harness: called around each accepted-or-not attemptChallenge the policy issues,
 * with a copy of the full state taken before the command applies. It never changes the run; unset, the scenario is untouched.
 */
export interface ChallengeAttempt { challengeId: string; before: GameState; accepted: boolean; won: boolean | null }
let attemptObserver: ((attempt: ChallengeAttempt) => void) | undefined
export function observeChallengeAttempts(observer: ((attempt: ChallengeAttempt) => void) | undefined) { attemptObserver = observer }

/** One policy check-in: observe, decide from the public view, act through normal commands. */
function playCheckIn(context: ScenarioContext, rejections: Map<string, number>, decisionLog: Decision[], departing = false) {
  const plan = journeyActions(context.observe(), {}, { departing })
  let accepted = 0
  let rejected = 0
  for (const command of plan.commands) {
    const before = attemptObserver && command.type === 'attemptChallenge' ? context.inspect() : undefined
    const result = context.act(command)
    if (attemptObserver && before && command.type === 'attemptChallenge') {
      attemptObserver({ challengeId: command.challengeId, before, accepted: result.accepted, won: context.inspect().challenges?.[command.challengeId]?.last.won ?? null })
    }
    if (result.accepted) accepted += 1
    else {
      rejected += 1
      const key = `${command.type}: ${result.message}`
      rejections.set(key, (rejections.get(key) ?? 0) + 1)
    }
  }
  decisionLog.push(...plan.decisions)
  return { accepted, rejected, decisions: plan.decisions }
}

/** Plays the fresh policy from `createPlayer` until `until` simulated ms, returning check-in count. */
function playSession(context: ScenarioContext, until: number): number {
  const rejections = new Map<string, number>()
  let checkIns = 0
  for (let at = 0; at <= until; at += CHECK_IN_MS) {
    if (at > 0) context.advanceTo(at)
    playCheckIn(context, rejections, [])
    checkIns += 1
  }
  return checkIns
}

// Five seeds took 39-49 s on the Cloud host but 95-125 s on a loaded shared desktop (policies 7 and 8). The wall cap is a host-dependent safety bound, not a result; the event and action caps still bound the simulation.
const journeyLimits = { maxActions: 1_500, maxEvents: 400_000, maxSimulatedMs: HORIZON_MS + HOUR, maxWallMs: 300_000 }

const freshJourney: ScenarioDefinition = {
  id: 'fresh-journey', version: 3, fixtureVersion: 1, policyVersion: 9,
  description: 'A new Tender earns every kit, Bud, zone, gear piece and egg through normal commands and elapsed time, with no prepared fixture.',
  question: 'Does a legal public-view player reach the first kit, catch, worker, zones, gear, breeding and hatch, under frequent or daily returns?',
  variants: ['frequent', 'daily'], limits: journeyLimits,
  create: seed => createPlayer(PLAYER_NAME, 0, seed),
  run(context) {
    const fresh = digest(createPlayer(PLAYER_NAME, 0, context.seed))
    context.check('initial-state-is-fresh-createPlayer', digest(context.inspect()) === fresh, 'No inventory, Buds, XP, gear, unlocks or upgrades before the first command.')
    const reached = Object.fromEntries(MILESTONES.map(id => [id, null])) as Record<Milestone, number | null>
    const rejections = new Map<string, number>()
    const gearProbe: Record<string, GearProbe> = Object.fromEntries(GEAR_PROBE.map(id => [id, { levelMs: null, inputsMs: null }]))
    const decisionLog: Decision[] = []
    const decisionCounts: Record<string, number> = Object.fromEntries(DECISION_CATEGORIES.map(category => [category, 0]))
    const reasons = new Map<string, number>()
    let actions = 0
    let rejectedActions = 0
    let checkIns = 0
    let blockedObservations = 0
    let inputShortageObservations = 0
    let stoppedWork = 0
    let fishingBudCheckIns = 0
    let maxTenderLevelAt24h: number | null = null
    const fishingBuds = new Set<string>()
    const observe = () => {
      const view = context.observe()
      for (const id of MILESTONES) if (reached[id] === null && REACHED[id](view)) reached[id] = view.lastAt
      observeGear(view, gearProbe)
      return view
    }

    for (const { at, departing } of schedule(RETURN_MS[context.variant])) {
      if (at > 0 && at > context.observe().lastAt) context.advanceTo(at)
      checkIns += 1
      const observed = observe()
      // The final visit continues to 24 h + 2 min; sample this target before its first policy action.
      if (at === HORIZON_MS && observed.lastAt === HORIZON_MS) maxTenderLevelAt24h = Math.max(...SKILLS.map(skill => levelForXp(observed.xp[skill])))
      for (const activity of Object.values(observed.activities)) {
        if (activity.workerId !== TENDER_ID && activityAssigned(activity) && activity.order.kind === 'gather' && NODES[activity.order.nodeId].skill === 'Fishing') { fishingBudCheckIns += 1; fishingBuds.add(activity.workerId) }
        if (activity.status === 'blocked') {
          blockedObservations += 1
          const reason = activity.stopReason ?? 'Blocked.'
          reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
          if (/missing required inputs/i.test(reason)) inputShortageObservations += 1
        } else if (activity.status === 'complete' || activity.status === 'paused') stoppedWork += 1
      }
      const result = playCheckIn(context, rejections, decisionLog, departing)
      actions += result.accepted + result.rejected
      rejectedActions += result.rejected
      for (const decision of result.decisions) decisionCounts[decision.category] += 1
      observe()
    }

    const view = observe()
    for (const id of MILESTONES) {
      const value = reached[id]
      context.metric(`milestone.${id}Ms`, value)
      context.check(`milestone-${id}-reached`, value !== null, value === null ? `Not reached by ${HORIZON_MS / HOUR} h.` : `Observed at ${(value / MINUTE).toFixed(1)} min.`)
    }
    const pacing = g01PacingChecks(reached, context.variant, maxTenderLevelAt24h)
    for (const check of pacing) context.check(check.id, check.passed, check.detail)
    context.metric('pacing.g01.targetsMet', pacing.every(check => check.passed))
    context.metric('at24h.maxTenderLevel', maxTenderLevelAt24h)
    context.metric('final.observedAtMs', view.lastAt)
    context.metric('actions', actions)
    context.metric('rejectedActions', rejectedActions)
    context.metric('checkIns', checkIns)
    context.metric('blockedObservations', blockedObservations)
    context.metric('inputShortageObservations', inputShortageObservations)
    context.metric('stoppedWork', stoppedWork)
    context.metric('decisions.total', decisionLog.length)
    for (const category of DECISION_CATEGORIES) context.metric(`decisions.${category}`, decisionCounts[category])
    for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8)) context.metric(`blockedReason.${slug(reason)}`, count)
    context.metric('final.catches', view.stats.catches)
    context.metric('final.species', new Set(view.buds.map(bud => bud.speciesId)).size)
    context.metric('final.buds', view.buds.length)
    context.metric('final.zonesUnlocked', view.unlockedZones.length)
    context.metric('final.hatched', view.stats.hatched)
    context.metric('final.workerUpgrades', view.upgrades.worker)
    for (const skill of SKILLS) context.metric(`level.${skill}`, levelForXp(view.xp[skill]))
    context.metric('goalReached', MILESTONES.every(id => reached[id] !== null))
    context.metric('discipline', chooseDiscipline(view))
    context.metric('fishingBudCheckIns', fishingBudCheckIns)
    context.metric('xp.Fishing', view.xp.Fishing)
    context.metric('fishingBudXp', view.buds.filter(bud => fishingBuds.has(bud.id)).reduce((sum, bud) => sum + bud.xp, 0))
    // Gear tier by recipe level: below 10 is tier 1, 10 to 21 tier 2, 22 and up tier 3. Challenge first-clear gear is not crafted, so one copy per cleared reward is excluded.
    const tierOf = (definitionId: string) => RECIPES[definitionId].level >= 22 ? 3 : RECIPES[definitionId].level >= 10 ? 2 : 1
    const rewardGear = Object.entries(CHALLENGES).filter(([id]) => (view.challenges?.[id]?.clears ?? 0) > 0).map(([, challenge]) => challenge.firstClear.gearId)
    const tier2Owned = view.equipment.filter(gear => tierOf(gear.definitionId) >= 2).map(gear => gear.definitionId)
    for (const reward of rewardGear) { const index = tier2Owned.indexOf(reward ?? ''); if (index >= 0) tier2Owned.splice(index, 1) }
    context.metric('gear.craftedTier2plus', tier2Owned.length)
    context.metric('gear.wornTier2plus', Object.values(view.loadout).filter(id => { const gear = view.equipment.find(item => item.id === id); return gear !== undefined && tierOf(gear.definitionId) >= 2 && !rewardGear.includes(gear.definitionId) }).length)
    context.metric('fishingAssignments', decisionLog.filter(decision => decision.category === 'assignment' && decision.detail.includes(' to Fishing: ')).length)
    for (const slot of ['weapon', 'armor'] as const) {
      const worn = view.equipment.find(gear => gear.id === view.loadout[slot])
      context.metric(`worn.${slot}`, worn ? `${GEAR_DEFINITIONS[worn.definitionId].name} +${worn.bonus}` : null)
    }
    for (const id of Object.keys(CHALLENGES)) {
      const record = view.challenges?.[id]
      context.metric(`challenge.${id}.attempts`, record?.attempts ?? 0)
      context.metric(`challenge.${id}.clears`, record?.clears ?? 0)
      context.metric(`challenge.${id}.firstClearMs`, record?.firstClearAt ?? null)
    }
    for (const id of GEAR_PROBE) {
      context.metric(`gear.${id}.levelMs`, gearProbe[id].levelMs)
      context.metric(`gear.${id}.inputsMs`, gearProbe[id].inputsMs)
      context.metric(`gear.${id}.bottleneck`, gearBottleneck(view, id))
    }
    context.note(`Schedule: a check-in every 30 s for ${SESSION_MS / MINUTE} min, then a ${VISIT_CHECK_INS}-check-in visit every ${RETURN_MS[context.variant] / HOUR} h until ${HORIZON_MS / HOUR} h. Milestone times are observed at check-in granularity (30 s inside visits), not exact event times.`)
    context.note('The nine fresh-start/reachability checks and eight pacing-g01 numerical checks are separate. G01 targets: docs/evidence/tests/pacing-g01-2026-11-30.md. Final level.* metrics include the complete 24 h + 2 min visit; at24h.maxTenderLevel is sampled at exactly 24 h before policy actions. The analytic 3–8-week mastery estimate is not a journey assertion.')
    context.note(`Decisions: ${JSON.stringify(decisionLog.slice(0, 20))}`)
    context.note(`Rejected commands (kept in the trace): ${JSON.stringify([...rejections])}`)
    context.note(`Blocked reasons: ${JSON.stringify([...reasons])}`)
  },
}

// Parity compares pure engine advancement on private clones. Only the policy session uses the runner clock.
const PARITY_SESSION_MS = 15 * MINUTE
export const PARTITION_MS = 17 * MINUTE + 13 * SECOND
const PARITY_SCHEDULES: Readonly<Record<string, readonly number[]>> = {
  'under-cap': [6 * HOUR],
  'over-cap': [30 * HOUR],
  renewed: [20 * HOUR, 44 * HOUR],
}

export interface Advancement { state: GameState; simulatedMs: number; discardedMs: number; cycles: number }

/** Mirrors runner/server accounting: only a foreground return renews the offline allowance. */
export function advanceAbsence(start: GameState, foreground: readonly number[], partitioned: boolean): Advancement {
  let state = structuredClone(start)
  let foregroundAt = state.lastAt
  const totals = { simulatedMs: 0, discardedMs: 0, cycles: 0 }
  const step = (now: number) => {
    const budget = OFFLINE_CAP_MS - Math.min(OFFLINE_CAP_MS, state.lastAt - foregroundAt)
    const result = advance(state, now, budget)
    state = result.state
    totals.simulatedMs += result.summary.simulatedMs
    totals.discardedMs += result.summary.discardedMs
    totals.cycles += result.summary.cycles
  }
  for (const target of foreground) {
    if (partitioned) for (let at = state.lastAt + PARTITION_MS; at < target; at += PARTITION_MS) step(at)
    step(target)
    foregroundAt = state.lastAt
  }
  return { state, ...totals }
}

const parityLimits = { ...journeyLimits, maxActions: 400, maxSimulatedMs: 3 * OFFLINE_CAP_MS }

const parity: ScenarioDefinition = {
  id: 'advancement-parity', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'One-shot and fixed-interval background advancement of the same earned mid-game state and foreground schedule.',
  question: 'Does partitioned background advancement equal one-shot advancement, including at the 24-hour cap, while foreground returns still renew the allowance?',
  variants: ['under-cap', 'over-cap', 'renewed'], limits: parityLimits,
  create: seed => createPlayer(PLAYER_NAME, 0, seed),
  run(context) {
    playSession(context, PARITY_SESSION_MS)
    const start = context.inspect()
    const before = publicState(start)
    context.check('midgame-earned-by-commands', start.stats.catches > 0 && Object.values(before.activities).some(activity => activity.workerId !== 'tender' && activityAssigned(activity))
      && before.activities.tender !== undefined, 'The state under test has a caught Bud, a working Bud and a working Tender.')
    const schedule = PARITY_SCHEDULES[context.variant].map(offset => start.lastAt + offset)
    const oneShot = advanceAbsence(start, schedule, false)
    const partitioned = advanceAbsence(start, schedule, true)
    const oneDigest = digest(oneShot.state)
    const partitionDigest = digest(partitioned.state)
    const absent = schedule.at(-1)! - start.lastAt
    const eligible = context.variant === 'under-cap' ? 6 * HOUR : context.variant === 'over-cap' ? OFFLINE_CAP_MS : 44 * HOUR
    context.check('state-advanced', digest(start) !== oneDigest && oneShot.cycles > 0, `${oneShot.cycles} cycles resolved.`)
    context.check('parity-complete-state-identical', oneDigest === partitionDigest, `one-shot ${oneDigest}; partitioned ${partitionDigest}.`)
    context.check('parity-eligible-ms-equal', oneShot.simulatedMs === partitioned.simulatedMs, `${oneShot.simulatedMs} vs ${partitioned.simulatedMs}.`)
    context.check('parity-discarded-ms-equal', oneShot.discardedMs === partitioned.discardedMs, `${oneShot.discardedMs} vs ${partitioned.discardedMs}.`)
    context.check('parity-cycles-equal', oneShot.cycles === partitioned.cycles, `${oneShot.cycles} vs ${partitioned.cycles}.`)
    context.check('eligible-time-is-expected', oneShot.simulatedMs === eligible && oneShot.discardedMs === absent - eligible,
      `${context.variant}: ${absent / HOUR} h away; expected ${eligible / HOUR} h eligible and ${(absent - eligible) / HOUR} h discarded.`)
    context.check('events-bounded', oneShot.cycles <= parityLimits.maxEvents, `${oneShot.cycles} cycles of ${parityLimits.maxEvents}.`)
    if (context.variant === 'renewed') {
      const without = advanceAbsence(start, [schedule.at(-1)!], false)
      const withoutPartitioned = advanceAbsence(start, [schedule.at(-1)!], true)
      context.check('renewal-adds-eligible-time', oneShot.simulatedMs > without.simulatedMs,
        `with the ${schedule[0] - start.lastAt === 20 * HOUR ? '20 h' : 'intermediate'} return: ${oneShot.simulatedMs} ms eligible; without: ${without.simulatedMs} ms eligible, ${without.discardedMs} ms discarded.`)
      context.check('no-renewal-parity-complete-state', digest(without.state) === digest(withoutPartitioned.state)
        && without.simulatedMs === withoutPartitioned.simulatedMs && without.discardedMs === withoutPartitioned.discardedMs,
      `one-shot ${digest(without.state)}; partitioned ${digest(withoutPartitioned.state)}.`)
      context.metric('noRenewalEligibleMs', without.simulatedMs)
      context.metric('noRenewalDiscardedMs', without.discardedMs)
    }
    context.metric('absentMs', absent)
    context.metric('eligibleMs', oneShot.simulatedMs)
    context.metric('discardedMs', oneShot.discardedMs)
    context.metric('cycles', oneShot.cycles)
    context.metric('oneShotDigest', oneDigest)
    context.metric('partitionedDigest', partitionDigest)
    context.metric('goalReached', oneDigest === partitionDigest && oneShot.simulatedMs === partitioned.simulatedMs && oneShot.discardedMs === partitioned.discardedMs)
    context.note(`Mid-game state: fresh policy session of ${PARITY_SESSION_MS / MINUTE} min from createPlayer. No commands are issued during absences; both paths use the same foreground schedule ${JSON.stringify(PARITY_SCHEDULES[context.variant].map(offset => offset / HOUR))} h after it, and the partitioned path uses background steps of ${PARTITION_MS} ms that avoid engine deadlines.`)
  },
}

export const JOURNEY_SCENARIOS: readonly ScenarioDefinition[] = [freshJourney, parity]
