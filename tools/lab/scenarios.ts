import { FOOD_DURATION, NODES, SPECIES } from '../../src/data/catalog.ts'
import { activityAssigned, addBud, rollGenetics } from '../../src/game/breeding.ts'
import { orderSkill } from '../../src/game/activities.ts'
import { advance, applyCommand, createPlayer, inventoryCapacity, inventorySlotsUsed, MAX_COINS, OFFLINE_CAP_MS, workerCapacity } from '../../src/game/index.ts'
import { sourceFor } from '../../src/game/random.ts'
import { compileProductionChain } from '../../src/game/production-chains.ts'
import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import type { ActivityOrder, GameCommand, GameState, Gear, PlayerView } from '../../src/game/types.ts'
import { JOURNEY_SCENARIOS } from './journeys.ts'
import { POLICIES, POLICY_IDS, policyActions } from './policies.ts'
import type { PolicyId } from './policies.ts'
import { digest } from './provenance.ts'
import type { ScenarioContext, ScenarioDefinition } from './types.ts'

const HOUR = 3_600_000
const DAY = OFFLINE_CAP_MS
const STEW_STOCK = 10
const STEW_RESERVE = 2
const limits = { maxActions: 200, maxEvents: 150_000, maxSimulatedMs: 2 * DAY, maxWallMs: 60_000 }

function workerFixture(seed: string, workers = 2): GameState {
  const state = createPlayer('Lab Tender', 0, seed)
  for (const [index, speciesId] of ['pebbleback', 'pebbleback', 'spriglet'].slice(0, workers).entries()) {
    addBud(state, speciesId, rollGenetics(SPECIES[speciesId], sourceFor(seed, 'lab-workers', index)))
  }
  state.stats.catches = workers
  state.upgrades.worker = Math.max(0, workers - 1)
  return state
}

function gear(id: string): Gear {
  return { id, definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Guard' }
}

function act(context: ScenarioContext, command: GameCommand, id: string): void {
  const result = context.act(command)
  context.check(id, result.accepted, result.message)
}

function finish(context: ScenarioContext, order: ActivityOrder): void {
  act(context, { type: 'startActivity', order }, 'finite-order-started')
  // This helper only executes finite orders. Continuous orders belong to explicit-horizon scenarios.
  for (let events = 0; events < 100; events += 1) {
    const activity = context.observe().activities.tender
    if (!activity || activity.nextAt === null) return
    context.advanceTo(activity.nextAt)
  }
  context.check('finite-order-completed-within-bound', false, 'A finite setup order exceeded 100 events.')
}

function finalMetrics(context: ScenarioContext, before: PlayerView): void {
  const state = context.observe()
  context.metric('gathered', state.stats.gathered - before.stats.gathered)
  context.metric('crafted', state.stats.crafted - before.stats.crafted)
  context.metric('battles', state.stats.battles - before.stats.battles)
  context.metric('wins', state.stats.wins - before.stats.wins)
  context.metric('catches', state.stats.catches - before.stats.catches)
  context.metric('captureKits', state.inventory['capture-kit'] ?? 0)
  context.metric('coinsEarned', state.stats.coinsEarned - before.stats.coinsEarned)
  context.metric('inventorySlots', inventorySlotsUsed(state))
  context.metric('inventoryCapacity', inventoryCapacity(state))
  context.metric('pendingOutputs', Object.values(state.pendingRewards).reduce((sum, pending) =>
    sum + pending.gear.length + Object.values(pending.items).reduce((a, b) => a + b, 0), 0))
  context.metric('budXp', state.buds.reduce((sum, bud) => sum + bud.xp, 0) - before.buds.reduce((sum, bud) => sum + bud.xp, 0))
  context.metric('tenderXp', Object.values(state.xp).reduce((a, b) => a + b, 0) - Object.values(before.xp).reduce((a, b) => a + b, 0))
  context.metric('blockedWorkersAtEnd', Object.values(state.activities).filter((activity) => activity.status === 'blocked').length)
  context.note('Blocked-worker counts are endpoint observations, not measured blocked-time durations. Resource totals do not establish market value or human enjoyment.')
}

/** A short correctness fixture: no progression policy, balance comparison or new scheduler. */
function reserveBoundary(context: ScenarioContext): void {
  const before = context.observe()
  const initialRng = context.inspect().rngCounter
  const crafter = before.buds[1]
  act(context, { type: 'setProductionReserve', itemId: 'portal-compound', floor: 2 }, 'intermediate-floor-set')
  const inspection = digest(context.inspect())
  const chain = compileProductionChain(context.observe(), { kind: 'craft', recipeId: 'portal-tuner', count: 1 })
  const intermediate = chain.materials.lines.find(line => line.itemId === 'portal-compound')
  const accounting = !chain.error && intermediate?.needed === 1 && intermediate.floorDeficit === 2 && intermediate.produced === 3
    && digest(chain.orders) === digest([{ kind: 'craft', recipeId: 'portal-compound', count: 3 }, { kind: 'craft', recipeId: 'portal-tuner', count: 1 }])
  context.check('reserve-intermediate-floor-counted-once', accounting, 'One consumed Portal Compound plus a floor of two requires three ordinary intermediate cycles.')
  context.check('reserve-material-inspection-read-only', digest(context.inspect()) === inspection)
  context.metric('plannedIntermediateUnits', intermediate?.produced ?? null)

  act(context, { type: 'startActivity', workerId: crafter.id, order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } }, 'reserve-finite-work-started')
  const deadline = context.observe().activities[crafter.id].nextAt
  context.check('reserve-fixture-starts-running', deadline !== null)
  if (deadline === null) return
  context.advanceTo(Math.floor(deadline / 2))
  act(context, { type: 'setProductionReserve', itemId: 'scrap', floor: 4 }, 'reserve-raised-mid-cycle')
  context.check('reserve-edit-keeps-original-deadline', context.observe().activities[crafter.id].nextAt === deadline)
  context.advanceTo(deadline)
  const held = context.inspect()
  context.check('reserve-earned-time-held', held.activities[crafter.id].reserveHeld === true && held.activities[crafter.id].remainingMs === 0
    && held.activities[crafter.id].nextAt === null && held.activities[crafter.id].remainingCount === 2)
  context.check('reserve-hold-consumes-and-awards-nothing', held.inventory.scrap === 6 && !held.inventory['capture-kit']
    && held.stats.crafted === before.stats.crafted && held.buds[1].xp === crafter.xp && held.rngCounter === initialRng)
  context.metric('heldRemainingMs', held.activities[crafter.id].remainingMs)

  act(context, { type: 'pauseActivity', workerId: crafter.id }, 'reserve-held-work-paused')
  act(context, { type: 'setProductionReserve', itemId: 'scrap', floor: 3 }, 'reserve-lowered-while-paused')
  context.advanceTo(deadline + 2_000)
  const paused = context.observe()
  context.check('reserve-explicit-pause-retained', paused.activities[crafter.id].status === 'paused' && paused.activities[crafter.id].remainingMs === 0
    && paused.inventory.scrap === 6 && !paused.inventory['capture-kit'])
  act(context, { type: 'resumeActivity', workerId: crafter.id }, 'reserve-explicit-resume-accepted')
  const released = context.inspect()
  context.check('reserve-earned-cycle-releases-now', released.activities[crafter.id].nextAt === released.lastAt
    && released.activities[crafter.id].remainingMs === 0 && released.activities[crafter.id].reserveHeld === true)

  // Compare complete game states and independently expected quantities, under the cap with no intervening commands.
  const target = released.lastAt + 10_000
  const oneShot = advance(released, target)
  let partitioned = released, partitionCycles = 0
  for (const offset of [0, 997, 4_321, 10_000]) {
    const next = advance(partitioned, released.lastAt + offset)
    partitioned = next.state
    partitionCycles += next.summary.cycles
  }
  const oneDigest = digest(oneShot.state), partitionDigest = digest(partitioned)
  const parity = oneDigest === partitionDigest && oneShot.summary.cycles === 1 && partitionCycles === 1
  context.check('reserve-partition-complete-state-parity', parity, `One-shot ${oneDigest}; partitioned ${partitionDigest}; expected one released craft.`)
  context.advanceTo(target, 'background')
  const atFloor = context.inspect()
  context.check('reserve-lab-clock-matches-direct-advancement', digest(atFloor) === oneDigest)
  context.check('reserve-exact-consumption-boundary', atFloor.inventory.scrap === 3 && atFloor.inventory['capture-kit'] === 1
    && atFloor.stats.crafted === before.stats.crafted + 1 && atFloor.buds[1].xp === crafter.xp + 12)
  context.check('reserve-next-cycle-waits-at-floor', atFloor.activities[crafter.id].status === 'blocked'
    && atFloor.activities[crafter.id].remainingCount === 1 && !atFloor.activities[crafter.id].reserveHeld
    && atFloor.activities[crafter.id].remainingMs === atFloor.activities[crafter.id].durationMs)

  act(context, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 }, 'reserve-zero-removes-floor')
  const next = context.observe().activities[crafter.id]
  context.check('reserve-new-cycle-still-owes-full-duration', next.nextAt === atFloor.lastAt + next.durationMs
    && next.remainingMs === next.durationMs && !next.reserveHeld)
  if (next.nextAt === null) return
  context.advanceTo(next.nextAt)
  const after = context.inspect()
  const exact = !after.inventory.scrap && after.inventory['capture-kit'] === 2 && after.stats.crafted === before.stats.crafted + 2
    && after.buds[1].xp === crafter.xp + 24 && after.activities[crafter.id].status === 'complete'
    && after.activities[crafter.id].remainingCount === 0 && !after.activities[crafter.id].reserveHeld && !after.productionReserves?.scrap
  context.check('reserve-two-cycles-accounted-once', exact, 'Two kits consume six Scrap and award 24 Bud XP; no reserve remains on Scrap.')
  context.advanceTo(after.lastAt, 'background')
  context.check('reserve-repeat-reconcile-does-not-duplicate', digest(context.inspect()) === digest(after))
  context.check('reserve-bud-work-keeps-tender-xp', digest(after.xp) === digest(before.xp))
  context.metric('oneShotDigest', oneDigest)
  context.metric('partitionedDigest', partitionDigest)
  context.metric('finalScrap', after.inventory.scrap ?? 0)
  context.metric('manualRestarts', 0)
  context.metric('manualResumes', 1)
  context.metric('goalReached', accounting && parity && exact)
  finalMetrics(context, before)
  context.note('Synthetic held inputs and Crafting level eight qualify canonical Portal Tuner accounting only; that inspected chain is not applied. The finite Bud craft exercises hold, explicit pause, boundary recovery and under-cap partition parity. This is not balance, fresh-journey, holdout, database or browser acceptance.')
}

const production: ScenarioDefinition = {
  id: 'production-recovery', version: 2, fixtureVersion: 2, policyVersion: 2,
  description: 'Independent Bud production recovery, explicit pause and production-reserve boundary accounting.',
  question: 'Does blocked Bud crafting recover without restarts while explicit pause, reserve boundaries and elapsed progress remain correct?',
  variants: ['daily', 'frequent', 'paused', 'reserve-boundary'], limits,
  create(seed, variant) {
    const state = workerFixture(seed)
    if (variant === 'reserve-boundary') {
      state.xp.Crafting = xpForLevel(8, 'tender')
      state.inventory = { scrap: 6, fiber: 2, 'portal-dust': 3, greens: 3 }
    }
    return state
  },
  run(context) {
    if (context.variant === 'reserve-boundary') return reserveBoundary(context)
    const before = context.observe()
    const [miner, crafter] = before.buds
    act(context, { type: 'startActivity', workerId: miner.id, order: { kind: 'gather', nodeId: 'earth-scrap' } }, 'miner-started')
    act(context, { type: 'startActivity', workerId: crafter.id, order: { kind: 'craft', recipeId: 'capture-kit', count: null } }, 'crafter-assigned')
    context.check('crafter-initially-waits-for-input', context.observe().activities[crafter.id].status === 'blocked')
    if (context.variant === 'paused') act(context, { type: 'pauseActivity', workerId: crafter.id }, 'manual-pause-accepted')
    const visits = context.variant === 'frequent' ? 4 : 1
    for (let visit = 1; visit <= visits; visit += 1) context.advanceTo(visit * DAY / visits)
    const after = context.observe()
    context.check('tender-presence-not-required', after.activities.tender === undefined)
    context.check('bud-work-does-not-train-tender', JSON.stringify(after.xp) === JSON.stringify(before.xp))
    context.check('independent-mining-continues', after.buds[0].xp > 0)
    if (context.variant === 'paused') {
      context.check('manual-pause-retained', after.activities[crafter.id].status === 'paused')
      context.check('paused-work-produces-nothing', after.stats.crafted === 0)
    } else {
      context.check('blocked-work-recovers-without-restart', after.stats.crafted > 0)
      context.check('crafted-output-accounted-for', after.inventory['capture-kit'] === after.stats.crafted)
    }
    context.metric('checkIns', visits + 1)
    context.metric('setupActions', context.variant === 'paused' ? 3 : 2)
    context.metric('manualRestarts', 0)
    context.metric('goalReached', context.variant === 'paused' ? after.stats.crafted === 0 : after.stats.crafted > 0)
    finalMetrics(context, before)
    context.note('Synthetic fixture has two captured Buds and one earned worker upgrade. Daily versus frequent changes check-in cadence only; neither policy replans the chain.')
  },
}

const inventory: ScenarioDefinition = {
  id: 'inventory-recovery', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'A completed unique craft waits in a full bag, survives replacement, then claims once.',
  question: 'Is a completed gear roll retained exactly once until a legal action frees storage?',
  variants: ['default'], limits: { ...limits, maxEvents: 100, maxSimulatedMs: HOUR },
  create(seed) {
    let state = createPlayer('Lab Tender', 0, seed)
    state.inventory = { scrap: 100, fiber: 100 }
    while (inventorySlotsUsed(state) < inventoryCapacity(state) - 1) state.equipment.push(gear(`lab-gear-${state.equipment.length}`))
    state = applyCommand(state, { type: 'startActivity', order: { kind: 'craft', recipeId: 'scrap-blade', markMaker: true } }, 0).state
    // Simulate another asset arriving after the cycle started, as exercised by existing ownership tests.
    state.equipment.push(gear('lab-arrival'))
    state = advance(state, 7_000).state
    return JSON.parse(JSON.stringify(state)) as GameState
  },
  run(context) {
    const before = context.inspect()
    const rolled = before.pendingRewards.tender?.gear[0]
    context.check('fixture-has-completed-pending-roll', Boolean(rolled) && before.stats.crafted === 1)
    if (!rolled) return
    act(context, { type: 'stopActivity' }, 'stop-accepted')
    act(context, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 'replacement-accepted')
    context.advanceTo(70_000)
    const waiting = context.inspect()
    context.check('completed-roll-not-rerolled', JSON.stringify(waiting.pendingRewards.tender?.gear[0]) === JSON.stringify(rolled))
    context.check('waiting-consumes-no-randomness', waiting.rngCounter === before.rngCounter)
    act(context, { type: 'equip', slot: 'weapon', gearId: before.equipment[0].id }, 'equip-frees-slot')
    const after = context.inspect()
    context.check('completed-output-claimed-once', after.equipment.filter(item => item.id === rolled.id).length === 1)
    context.check('claimed-roll-unchanged', JSON.stringify(after.equipment.find(item => item.id === rolled.id)) === JSON.stringify(rolled))
    context.check('pending-output-cleared', Object.keys(after.pendingRewards).length === 0)
    context.check('claim-does-not-craft-again', after.stats.crafted === 1 && after.rngCounter === before.rngCounter)
    context.check('replacement-resumes', after.activities.tender.status === 'running')
    context.advanceTo(after.lastAt)
    context.check('repeat-reconcile-does-not-duplicate', context.observe().equipment.filter(item => item.id === rolled.id).length === 1)
    context.metric('preservedGearId', rolled.id)
    context.metric('goalReached', after.equipment.some(item => item.id === rolled.id))
    finalMetrics(context, before)
    context.note('The initial fixture is a JSON round trip of a real completed craft. Live server restart, escrow return, and receipt retries remain database integration qualifications.')
  },
}

const replacement: ScenarioDefinition = {
  id: 'activity-replacement', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'Valid replacement preserves earned output; invalid replacement preserves current work.',
  question: 'Can the Tender change activity directly while independent Bud work remains intact?',
  variants: ['default'], limits: { ...limits, maxEvents: 100, maxSimulatedMs: HOUR },
  create(seed) {
    const state = createPlayer('Lab Tender', 0, seed)
    addBud(state, 'spriglet', rollGenetics(SPECIES.spriglet, sourceFor(seed, 'lab-worker')))
    state.stats.catches = 1
    return state
  },
  run(context) {
    const before = context.observe()
    const workerId = before.buds[0].id
    act(context, { type: 'startActivity', workerId, order: { kind: 'gather', nodeId: 'earth-greens' } }, 'bud-started')
    act(context, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 'tender-started')
    context.advanceTo(5_000)
    const old = context.observe()
    const rejection = context.act({ type: 'startActivity', order: { kind: 'gather', nodeId: 'glass-quartz' } })
    context.check('ineligible-replacement-rejected', !rejection.accepted)
    context.check('rejection-preserves-current-order', JSON.stringify(context.observe().activities.tender) === JSON.stringify(old.activities.tender))
    act(context, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber' } }, 'valid-replacement-accepted')
    const replaced = context.observe()
    context.check('earned-scrap-preserved', replaced.inventory.scrap === 1)
    context.check('bud-assignment-preserved', JSON.stringify(replaced.activities[workerId]) === JSON.stringify(old.activities[workerId]))
    context.advanceTo(10_000)
    const after = context.observe()
    context.check('new-gather-produced', after.inventory.fiber === 1)
    context.check('old-gather-stopped', after.inventory.scrap === 1)
    context.check('independent-bud-progressed', after.buds[0].xp > old.buds[0].xp)
    context.metric('goalReached', after.inventory.fiber === 1 && after.inventory.scrap === 1)
    finalMetrics(context, before)
  },
}

const offline: ScenarioDefinition = {
  id: 'offline-return', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'Passive research inspection does not renew an absent player’s offline budget.',
  question: 'Does one 48-hour absence retain the 24-hour cap while actual daily returns renew it?',
  variants: ['absent', 'daily'], limits,
  create: seed => createPlayer('Lab Tender', 0, seed),
  run(context) {
    const before = context.observe()
    act(context, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 'gather-started')
    if (context.variant === 'daily') {
      context.advanceTo(DAY)
      context.advanceTo(2 * DAY)
    } else {
      context.advanceTo(12 * HOUR, 'background')
      const snapshot = JSON.stringify(context.inspect())
      for (let read = 0; read < 20; read += 1) context.observe()
      context.check('passive-inspection-has-no-effects', JSON.stringify(context.inspect()) === snapshot)
      context.advanceTo(DAY, 'background')
      context.advanceTo(2 * DAY)
    }
    const after = context.observe()
    const expected = context.variant === 'daily' ? 43_200 : 21_600
    context.check('offline-cap-matches-real-checkins', after.inventory.scrap === expected, `Expected ${expected} completed four-second cycles.`)
    context.check('time-reaches-return', after.lastAt === 2 * DAY)
    context.metric('checkIns', context.variant === 'daily' ? 3 : 2)
    context.metric('eligibleHours', context.variant === 'daily' ? 48 : 24)
    context.metric('discardedHours', context.variant === 'daily' ? 0 : 24)
    context.metric('goalReached', after.inventory.scrap === expected)
    finalMetrics(context, before)
  },
}

const onboarding: ScenarioDefinition = {
  id: 'first-bud-working', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'Acquire a first Bud through ordinary gathering, crafting and combat, then assign work.',
  question: 'Does a fresh player reach a working Bud within eight capture attempts?',
  variants: ['default'], limits: { ...limits, maxEvents: 200, maxSimulatedMs: HOUR },
  create: seed => createPlayer('Lab Tender', 0, seed),
  run(context) {
    const before = context.observe()
    let attempts = 0
    while (!context.observe().buds.length && attempts < 8) {
      finish(context, { kind: 'gather', nodeId: 'earth-scrap', count: 3 })
      finish(context, { kind: 'craft', recipeId: 'capture-kit', count: 1 })
      finish(context, { kind: 'battle', zoneId: 'earth', count: 1 })
      attempts += 1
    }
    const caught = context.observe()
    const bud = caught.buds[0]
    context.metric('captureAttempts', attempts)
    context.metric('firstCatchMs', bud ? caught.lastAt : null)
    context.check('first-bud-acquired-within-attempt-bound', Boolean(bud), 'A missed goal within eight attempts is an experiment outcome, not proof of a mechanics defect.')
    if (bud) {
      const nodeId = Object.keys(NODES).find(id => NODES[id].zoneId === 'earth' && SPECIES[bud.speciesId].aptitudes.includes(NODES[id].skill))!
      act(context, { type: 'startActivity', workerId: bud.id, order: { kind: 'gather', nodeId, count: 5 } }, 'first-bud-assigned')
      context.advanceTo(caught.lastAt + 30_000)
      const working = context.observe()
      context.check('first-bud-earns-work-xp', working.buds[0].xp > 0)
      context.check('bud-work-leaves-tender-xp', JSON.stringify(working.xp) === JSON.stringify(caught.xp))
    }
    context.metric('goalReached', Boolean(bud) && context.observe().buds[0].xp > 0)
    finalMetrics(context, before)
    context.note('Times are simulated system time and omit human reading, navigation and decision time. All unsuccessful attempts remain recorded.')
  },
}

const progression: ScenarioDefinition = {
  id: 'policy-progression', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'Four public-state policies pursue distinct production or combat goals over one day.',
  question: 'What do simple daily and frequent-return policies produce, consume, and leave blocked?',
  variants: POLICY_IDS, limits,
  create(seed) {
    const state = workerFixture(seed, 3)
    state.inventory = { scrap: 30, fiber: 10, 'capture-kit': 5 }
    return state
  },
  run(context) {
    const policy = context.variant as PolicyId
    const before = context.observe()
    let actions = 0
    let rejected = 0
    let visits = 0
    for (let at = 0; at < DAY; at += POLICIES[policy].checkInMs) {
      if (at) context.advanceTo(at)
      for (const command of policyActions(policy, context.observe(), visits)) {
        const result = context.act(command)
        actions += 1
        rejected += Number(!result.accepted)
        context.check('policy-command-accepted', result.accepted, result.message)
      }
      visits += 1
    }
    context.advanceTo(DAY)
    const after = context.observe()
    context.check('policy-retains-one-bud-per-skill', uniqueWorkerSkills(after))
    context.check('policy-produces-useful-progress', policy === 'battler' ? after.stats.battles > before.stats.battles : after.stats.crafted > before.stats.crafted)
    context.metric('goalReached', policy === 'battler' ? after.stats.wins > before.stats.wins : after.stats.crafted > before.stats.crafted)
    context.metric('playerActions', actions)
    context.metric('rejectedActions', rejected)
    context.metric('checkIns', visits + 1)
    context.metric('policy', policy)
    finalMetrics(context, before)
    context.note('Policies see only public state. Initial resources and roster are identical. Goals and return schedules differ, so raw output is not a fair balance ranking. No simulated market sales or stock resets occur.')
  },
}

function uniqueWorkerSkills(state: PlayerView): boolean {
  const skills = Object.values(state.activities).filter(activity => activity.workerId !== 'tender' && activityAssigned(activity))
    .map(activity => orderSkill(activity.order))
  return new Set(skills).size === skills.length && skills.length <= workerCapacity(state)
}

const sequences: ScenarioDefinition = {
  id: 'action-sequences', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'Seeded short action sequences exercise assignment, pauses, rejection, storage and elapsed time.',
  question: 'Do ownership and activity invariants survive bounded combinations of valid and invalid player actions?',
  variants: ['default'], limits: { ...limits, maxEvents: 1_000, maxSimulatedMs: HOUR },
  create(seed) {
    const state = workerFixture(seed)
    state.inventory = { scrap: 50, fiber: 50 }
    state.equipment = [gear('lab-owned-gear')]
    return state
  },
  run(context) {
    const before = context.observe()
    const random = sourceFor(context.seed, 'lab-action-sequence')
    let rejected = 0
    let invariantsHeld = true
    function check(id: string, condition: boolean) {
      invariantsHeld = invariantsHeld && condition
      context.check(id, condition)
    }
    for (let step = 0; step < 64; step += 1) {
      const view = context.observe()
      const workerId = [undefined, ...view.buds.map(bud => bud.id)][Math.floor(random() * 3)]
      const commands: GameCommand[] = [
        { type: 'startActivity', workerId, order: { kind: 'gather', nodeId: 'earth-scrap' } },
        { type: 'startActivity', workerId, order: { kind: 'craft', recipeId: 'capture-kit', count: null } },
        { type: 'startActivity', workerId, order: { kind: 'gather', nodeId: 'tide-basalt' } },
        { type: 'pauseActivity', workerId }, { type: 'resumeActivity', workerId }, { type: 'stopActivity', workerId },
        { type: 'equip', slot: 'weapon', gearId: random() < 0.5 ? 'lab-owned-gear' : null },
      ]
      const result = context.act(commands[Math.floor(random() * commands.length)])
      rejected += Number(!result.accepted)
      const paused = Object.values(context.observe().activities).filter(activity => activity.status === 'paused').map(activity => activity.workerId)
      context.advanceTo(view.lastAt + 1 + Math.floor(random() * 4_000), 'background')
      const state = context.observe()
      check(`quantities-${step}`, Object.values(state.inventory).every(quantity => Number.isSafeInteger(quantity) && quantity >= 0))
      check(`coins-${step}`, Number.isSafeInteger(state.coins) && state.coins >= 0 && state.coins <= MAX_COINS)
      const identities = [...state.buds, ...state.eggs, ...state.equipment,
        ...Object.values(state.pendingRewards).flatMap(pending => pending.gear)].map(item => item.id)
      check(`unique-ownership-${step}`, identities.length === new Set(identities).size)
      check(`worker-skills-${step}`, uniqueWorkerSkills(state))
      check(`manual-pause-${step}`, paused.every(id => state.activities[id]?.status === 'paused'))
      check(`clock-${step}`, state.lastAt > view.lastAt)
    }
    context.metric('sequenceSteps', 64)
    context.metric('rejectedActions', rejected)
    context.metric('goalReached', invariantsHeld)
    finalMetrics(context, before)
    context.note('The scenario seed chooses an adversarial action sequence; this is a correctness probe, not a simulated human. Rejected actions are expected and remain in the trace.')
  },
}

const queuedBatch: ScenarioDefinition = {
  id: 'queued-batch', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'A Tender queues three finite crafting orders, reorders one, leaves, and returns to finished work.',
  question: 'Do queued finite orders run in the arranged order and consume exactly their inputs without restarts?',
  variants: ['single-return', 'frequent-returns'], limits: { ...limits, maxEvents: 200, maxSimulatedMs: HOUR },
  create(seed) {
    const state = createPlayer('Lab Tender', 0, seed)
    state.xp.Crafting = xpForLevel(3, 'tender')
    state.inventory = { scrap: 12, fiber: 5 }
    return state
  },
  run(context) {
    const before = context.observe()
    const craft = (recipeId: string, count?: number): ActivityOrder => ({ kind: 'craft', recipeId, ...count ? { count } : {} })
    act(context, { type: 'startActivity', order: craft('capture-kit', 2) }, 'first-order-started')
    act(context, { type: 'queueActivity', order: craft('fiber-vest') }, 'vest-queued')
    act(context, { type: 'queueActivity', order: craft('scrap-blade') }, 'blade-queued')
    act(context, { type: 'moveQueued', index: 1, to: 0,
      expected: queueActionSnapshot(context.observe(), 'tender', { type: 'moveQueued', index: 1, to: 0 }) }, 'blade-moved-first')
    context.check('queue-order-arranged', context.observe().activities.tender.queue.map(order => order.kind === 'craft' ? order.recipeId : '').join() === 'scrap-blade,fiber-vest')
    const visits = context.variant === 'frequent-returns' ? 6 : 1
    for (let visit = 1; visit <= visits; visit += 1) context.advanceTo(visit * 60_000 / visits)
    const after = context.observe()
    context.check('completion-order-follows-queue', after.equipment.map(item => item.definitionId).join() === 'scrap-blade,fiber-vest')
    context.check('four-crafts-completed', after.stats.crafted - before.stats.crafted === 4)
    context.check('inputs-conserved-exactly', after.inventory.scrap === 1 && after.inventory.fiber === 1, 'Inputs spent must equal recipe inputs times counts.')
    context.check('outputs-present', after.inventory['capture-kit'] === 2 && after.equipment.length === 2)
    context.check('order-complete-with-empty-queue', after.activities.tender.status === 'complete' && after.activities.tender.queue.length === 0)
    context.check('no-pending-rewards', Object.keys(after.pendingRewards).length === 0)
    context.metric('checkIns', visits + 1)
    context.metric('setupActions', 4)
    context.metric('manualRestarts', 0)
    context.metric('goalReached', after.stats.crafted - before.stats.crafted === 4 && after.activities.tender.status === 'complete')
    finalMetrics(context, before)
    context.note('Fixture holds exactly the inputs for the three orders plus one surplus of each. Check-in cadence changes observation points only.')
  },
}

const mealPlan: ScenarioDefinition = {
  id: 'meal-plan', version: 1, fixtureVersion: 1, policyVersion: 1,
  description: 'A Tender gathers unattended for 8 hours holding 10 trail stews, with or without a keep-fed plan that reserves 2.',
  question: 'Does keep-fed add exactly the bonus cycles of the meals it eats, respect the reserve, and end cleanly when supplies run out?',
  variants: ['prepared', 'unprepared'], limits: { ...limits, maxEvents: 10_000, maxSimulatedMs: 8 * HOUR },
  create(seed) {
    const state = createPlayer('Lab Tender', 0, seed)
    state.inventory = { 'trail-stew': STEW_STOCK }
    return state
  },
  run(context) {
    const before = context.observe()
    const prepared = context.variant === 'prepared'
    if (prepared) act(context, { type: 'setMealPlan', itemId: 'trail-stew', reserve: STEW_RESERVE }, 'plan-set')
    act(context, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } }, 'gather-started')
    context.advanceTo(8 * HOUR)
    const after = context.observe()
    const cycles = 8 * HOUR / NODES['earth-scrap'].durationMs
    const eaten = STEW_STOCK - (after.inventory['trail-stew'] ?? 0)
    const bonusCycles = after.stats.gathered - before.stats.gathered - cycles
    const expectedEaten = prepared ? STEW_STOCK - STEW_RESERVE : 0
    context.check('meals-eaten-respect-reserve', eaten === expectedEaten, `${eaten} eaten; expected ${expectedEaten}.`)
    context.check('output-gain-equals-bonus-cycles', bonusCycles === eaten * FOOD_DURATION['trail-stew'] / NODES['earth-scrap'].durationMs)
    context.check('bonus-ends-and-gathering-continues', after.activities.tender.status === 'running' && after.foodUntil <= after.lastAt)
    context.metric('mealsEaten', eaten)
    context.metric('bonusCycles', bonusCycles)
    context.metric('outputDifference', bonusCycles)
    context.metric('stockEnd', after.inventory['trail-stew'] ?? 0)
    context.metric('reserve', prepared ? STEW_RESERVE : 0)
    context.metric('goalReached', eaten === expectedEaten)
    finalMetrics(context, before)
    context.note('Same fixture and absence in both variants; the prepared plan is the only difference. Output counts items, not market value.')
  },
}

export const SCENARIOS: readonly ScenarioDefinition[] = [production, inventory, replacement, offline, onboarding, progression, sequences, queuedBatch, mealPlan, ...JOURNEY_SCENARIOS]

export function getScenario(id: string): ScenarioDefinition {
  const scenario = SCENARIOS.find(candidate => candidate.id === id)
  if (!scenario) throw new Error(`Unknown scenario: ${id}. Choose ${SCENARIOS.map(candidate => candidate.id).join(', ')}.`)
  return scenario
}
