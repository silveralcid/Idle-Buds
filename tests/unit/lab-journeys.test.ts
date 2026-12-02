import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, createPlayer, levelForXp, OFFLINE_CAP_MS, publicState, RuleError } from '../../src/game/index.ts'
import { GEAR_DEFINITIONS, RECIPES } from '../../src/data/catalog.ts'
import { xpForLevel } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { addBud, breedingPreview } from '../../src/game/breeding.ts'
import { budCombatStats } from '../../src/game/battle.ts'
import { chooseDiscipline, formationOrder, journeyActions } from '../../tools/lab/journey-policy.ts'
import { advanceAbsence, PARTITION_MS } from '../../tools/lab/journeys.ts'
import { digest } from '../../tools/lab/provenance.ts'
import { executeScenario, readReport, replayRun, runScenario, selectCandidate, summarizeReport } from '../../tools/lab/runner.ts'
import type { CaseReport, RunReport } from '../../tools/lab/runner.ts'
import { getScenario } from '../../tools/lab/scenarios.ts'

const seed = 'idle-buds-lab-baseline-0'
const HOUR = 3_600_000
const scratch: string[] = []
async function artifactRoot() {
  const path = await mkdtemp(join(tmpdir(), 'idle-buds-lab-journey-'))
  scratch.push(path)
  return path
}
afterEach(async () => { await Promise.all(scratch.splice(0).map(path => rm(path, { recursive: true, force: true }))) })

/** Plays the public-view policy on the pure engine for a mid-game state. */
function earnedState(minutes: number): GameState {
  let state = createPlayer('Lab Tender', 0, seed)
  for (let at = 0; at <= minutes * 60_000; at += 30_000) {
    if (at > 0) state = advance(state, at).state
    for (const command of journeyActions(publicState(state)).commands) {
      try { state = applyCommand(state, command, at).state } catch (failure) { if (!(failure instanceof RuleError)) throw failure }
    }
  }
  return state
}

describe('fresh journey', () => {
  // One real run (smoke seed = baseline-0) serves the trace, milestone and replay assertions.
  let journey: CaseReport
  let report: RunReport
  let journeyRoot: string
  beforeAll(async () => {
    journeyRoot = await mkdtemp(join(tmpdir(), 'idle-buds-lab-journey-'))
    report = await runScenario({ scenarioId: 'fresh-journey', variant: 'daily' }, { artifactRoot: journeyRoot })
    journey = report.cases[0]
  }, 120_000)
  afterAll(async () => { await rm(journeyRoot, { recursive: true, force: true }) })

  it('starts from createPlayer and records only normal commands, time and checks', () => {
    expect(journey.status, JSON.stringify(journey.assertions.filter(check => !check.passed))).toBe('passed')
    expect(journey.initialStateHash).toBe(digest(createPlayer('Lab Tender', 0, seed)))
    expect(journey.assertions.find(check => check.id === 'initial-state-is-fresh-createPlayer')?.passed).toBe(true)
    const commands = journey.trace.filter(entry => entry.kind === 'command')
    expect(commands.length).toBeGreaterThan(20)
    expect(commands.length).toBe(journey.counts.actions)
    for (const entry of commands) expect(() => assertGameCommand(entry.command as GameCommand)).not.toThrow()
    expect(journey.trace.every(entry => ['command', 'advance', 'check'].includes(entry.kind))).toBe(true)
    expect(journey.trace.filter(entry => entry.kind === 'advance').every(entry => entry.mode === 'check-in' && entry.completed)).toBe(true)
  })

  it('reaches every milestone and records the measures, decisions and rejections', () => {
    for (const id of ['firstKit', 'firstCatch', 'firstAssignedWorker', 'glassreachUnlocked', 'hollowtideUnlocked', 'firstGearEquipped', 'firstBreedingStarted', 'firstHatch']) {
      expect(journey.metrics[`milestone.${id}Ms`], id).toEqual(expect.any(Number))
      expect(journey.assertions.find(check => check.id === `milestone-${id}-reached`)?.passed).toBe(true)
    }
    expect(journey.metrics.goalReached).toBe(true)
    for (const name of ['actions', 'rejectedActions', 'checkIns', 'blockedObservations', 'inputShortageObservations', 'stoppedWork', 'decisions.total', 'decisions.assignment', 'final.species']) {
      expect(journey.metrics, name).toHaveProperty(name)
    }
    expect(journey.metrics['milestone.firstCatchMs']).toBeGreaterThanOrEqual(journey.metrics['milestone.firstKitMs'] as number)
    expect(journey.notes.join(' ')).toContain('check-in granularity')
  })

  it('reports G01 numerical acceptance separately and samples the skill target before the final visit ends', () => {
    expect(report).toMatchObject({ scenarioVersion: 3, fixtureVersion: 1, policyVersion: 9 })
    const pacing = journey.assertions.filter(check => check.id.startsWith('pacing-g01-'))
    expect(pacing.map(check => check.id)).toEqual([
      'pacing-g01-first-kit', 'pacing-g01-first-catch', 'pacing-g01-first-worker', 'pacing-g01-glassreach',
      'pacing-g01-hollowtide', 'pacing-g01-first-gear', 'pacing-g01-first-breeding', 'pacing-g01-top-level-24h',
    ])
    expect(pacing.every(check => check.passed), JSON.stringify(pacing)).toBe(true)
    expect(journey.assertions.filter(check => !check.id.startsWith('pacing-g01-'))).toHaveLength(9)
    expect(journey.metrics['pacing.g01.targetsMet']).toBe(true)
    expect(journey.metrics['at24h.maxTenderLevel']).toBeGreaterThanOrEqual(1)
    expect(journey.metrics['at24h.maxTenderLevel']).toBeLessThanOrEqual(60)
    expect(journey.metrics['final.observedAtMs']).toBe(86_520_000)
    expect(journey.trace.filter(entry => entry.kind === 'advance').at(-1)?.target).toBe(86_520_000)
  })

  it('replays the actual trace and complete resulting state', async () => {
    expect(report.status).toBe('passed')
    expect(report.seedSetId).toBe('smoke')
    expect(await replayRun(report.runId, { artifactRoot: journeyRoot })).toMatchObject({ status: 'matched' })
  }, 120_000)

  it('records a missing milestone as a failed check rather than hiding it', () => {
    const scenario = getScenario('fresh-journey')
    const short = { ...scenario, run(context: Parameters<typeof scenario.run>[0]) {
      context.check('milestone-firstCatch-reached', context.observe().stats.catches > 0, 'Not reached.')
    } }
    expect(executeScenario(short, seed, 'daily', short.limits).status).toBe('failed')
  })
})

describe('policy privacy', () => {
  it('reads only public fields, is deterministic and never mutates the view', () => {
    const state = earnedState(20)
    const view = publicState(state)
    for (const key of ['seed', 'rngCounter', 'nextId', 'eggGenetics']) expect(Object.keys(view)).not.toContain(key)
    const forbidden = new Set(['seed', 'rngCounter', 'nextId', 'eggGenetics'])
    const guarded = new Proxy(view, {
      get(target, property, receiver) {
        if (typeof property === 'string' && forbidden.has(property)) throw new Error(`Policy read private field ${property}.`)
        return Reflect.get(target, property, receiver)
      },
    })
    const before = structuredClone(view)
    const plan = journeyActions(guarded as PlayerView)
    expect(plan).toEqual(journeyActions(structuredClone(view)))
    expect(view).toEqual(before)
    expect(state.buds.length).toBeGreaterThan(0)
    expect(plan.decisions.every(decision => decision.category && decision.detail)).toBe(true)
  })
})

describe('breeding policy (v3)', () => {
  function idlePair() {
    const state = createPlayer('Lab Tender', 0, seed)
    addBud(state, 'pebbleback', { ivs: { attack: 1, health: 1, gather: 1, craft: 1 }, sex: 'Female', trait: 'Keen' })
    addBud(state, 'spriglet', { ivs: { attack: 2, health: 2, gather: 2, craft: 2 }, sex: 'Male', trait: 'Keen' })
    state.stats.catches = 2
    return state
  }

  it('starts breeding before giving the same free Buds work (policy v3)', () => {
    const state = idlePair()
    const plain = journeyActions(publicState(state)).commands
    const breedAt = plain.findIndex(command => command.type === 'breed')
    const workAt = plain.findIndex(command => command.type === 'startActivity' && command.workerId !== undefined)
    expect(breedAt).toBeGreaterThanOrEqual(0)
    expect(workAt).toBe(-1)
    expect(plain[breedAt]).not.toHaveProperty('enhanced')
  })

  it('a fresh legal journey earns parents, crafts a Brood Tonic, breeds with it and hatches (commands only)', () => {
    // Policy-earned state from a fresh account, then ordinary commands only: no hidden state is edited.
    let state = earnedState(60)
    let at = state.lastAt
    const run = (command: GameCommand) => { state = applyCommand(state, command, at).state }
    const until = (done: () => boolean, limit = 6 * HOUR) => {
      for (const end = at + limit; !done() && at < end;) { at += 60_000; state = advance(state, at).state }
      expect(done()).toBe(true)
    }
    if (state.activities.tender) run({ type: 'stopActivity' })
    for (const bud of state.buds) if (state.activities[bud.id]) run({ type: 'stopActivity', workerId: bud.id })
    run({ type: 'setFormation', budIds: [] })
    const synthesis = () => levelForXp(state.xp.Synthesis)
    while (synthesis() < RECIPES['brood-tonic'].level) {
      run({ type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-greens', count: 12 } })
      until(() => state.activities.tender?.status === 'complete')
      run({ type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 12 } })
      until(() => state.activities.tender?.status === 'complete')
      const batch = Math.min(state.inventory['portal-dust'] ?? 0, state.inventory.greens ?? 0)
      if (batch > 0) {
        run({ type: 'startActivity', order: { kind: 'craft', recipeId: 'portal-compound', count: batch } })
        until(() => state.activities.tender?.status === 'complete' || state.activities.tender?.status === 'blocked')
      }
    }
    run({ type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-greens', count: 4 } })
    until(() => state.activities.tender?.status === 'complete')
    if (!state.inventory['portal-compound']) {
      run({ type: 'startActivity', order: { kind: 'craft', recipeId: 'portal-compound', count: 1 } })
      until(() => (state.inventory['portal-compound'] ?? 0) > 0)
    }
    run({ type: 'startActivity', order: { kind: 'craft', recipeId: 'brood-tonic', count: 1 } })
    until(() => (state.inventory['brood-tonic'] ?? 0) > 0)
    until(() => state.breeding === null, 2 * HOUR)
    const view = publicState(state)
    const pair = view.buds.flatMap(primary => view.buds.filter(secondary => secondary !== primary).map(secondary => [primary.id, secondary.id] as const))
      .find(([primaryId, secondaryId]) => breedingPreview(view, primaryId, secondaryId).reason === null)
    expect(pair, 'the journey earned a compatible idle pair').toBeDefined()
    const eggs = state.eggs.length
    run({ type: 'breed', primaryId: pair![0], secondaryId: pair![1], enhanced: true })
    expect(state.inventory['brood-tonic'] ?? 0).toBe(0)
    until(() => state.eggs.length > eggs, 2 * HOUR)
    const egg = state.eggs.at(-1)!
    expect(publicState(state)).not.toHaveProperty('eggGenetics')
    until(() => at >= egg.readyAt, 2 * HOUR)
    const buds = state.buds.length
    run({ type: 'hatch', eggId: egg.id })
    expect(state.buds.length).toBe(buds + 1)
    expect(state.stats.hatched).toBeGreaterThan(0)
  })
})

describe('formation order (policy 7)', () => {
  it('ranks a leveled Bud above a fresh catch of a stronger species by effective stats, ties by id', () => {
    const state = createPlayer('Lab Tender', 0, seed)
    const strong = { attack: 1, health: 1, gather: 1, craft: 1 }
    const veteran = { attack: 20, health: 20, gather: 1, craft: 1 }
    addBud(state, 'voltrail', { ivs: strong, sex: 'Female', trait: 'Keen' })
    addBud(state, 'pebbleback', { ivs: veteran, sex: 'Female', trait: 'Keen' })
    const [fresh, leveled] = state.buds
    leveled.xp = 1_000_000
    const value = (bud: typeof fresh) => { const stats = budCombatStats(bud); return 2 * stats.attack + stats.health }
    expect(value(leveled)).toBeGreaterThan(value(fresh))
    expect(formationOrder([fresh, leveled])).toEqual([leveled.id, fresh.id])
    const early = { ...fresh, id: 'a-early' }, late = { ...fresh, id: 'z-late' }
    expect(formationOrder([late, early])).toEqual(['a-early', 'z-late'])
  })
})

describe('departure-aware policy', () => {
  it('leaves the Tender on continuous work when the player departs, and changes nothing else', () => {
    const view = publicState(createPlayer('Lab Tender', 0, seed))
    const staying = journeyActions(view).commands.filter(command => command.type === 'startActivity')
    const leaving = journeyActions(view, {}, { departing: true }).commands.filter(command => command.type === 'startActivity')
    expect(staying).toHaveLength(1)
    expect(leaving).toHaveLength(1)
    const [stay, leave] = [staying[0], leaving[0]]
    if (stay.type !== 'startActivity' || leave.type !== 'startActivity') throw new Error('Expected activity orders.')
    expect(stay.order).toMatchObject({ kind: 'gather', count: expect.any(Number) })
    expect(leave.order).toEqual({ kind: 'gather', nodeId: stay.order.kind === 'gather' ? stay.order.nodeId : '' })
  })
})

describe('advancement parity', () => {
  for (const [variant, eligibleHours] of [['under-cap', 6], ['over-cap', 24], ['renewed', 44]] as const) {
    it(`${variant}: one-shot and partitioned advancement are identical`, () => {
      const scenario = getScenario('advancement-parity')
      const result = executeScenario(scenario, seed, variant, scenario.limits)
      expect(result.status, JSON.stringify(result.assertions.filter(check => !check.passed))).toBe('passed')
      expect(result.metrics.eligibleMs).toBe(eligibleHours * HOUR)
      expect(result.metrics.oneShotDigest).toBe(result.metrics.partitionedDigest)
      if (variant === 'over-cap') expect(result.metrics.discardedMs).toBe(6 * HOUR)
      if (variant === 'renewed') {
        expect(result.metrics.noRenewalEligibleMs).toBe(24 * HOUR)
        expect(result.metrics.eligibleMs as number).toBeGreaterThan(result.metrics.noRenewalEligibleMs as number)
      }
    })
  }

  it('would detect a divergence: wrong budget or wrongly renewed background steps', () => {
    const start = earnedState(15)
    const away = [start.lastAt + 30 * HOUR]
    const oneShot = advanceAbsence(start, away, false)
    expect(advanceAbsence(start, away, true).state).toEqual(oneShot.state)
    const shorter = advance(structuredClone(start), away[0], 12 * HOUR)
    expect(digest(shorter.state)).not.toBe(digest(oneShot.state))
    // A bug where every background step renews the allowance would simulate all 30 h instead of 24 h.
    let state = structuredClone(start)
    let simulated = 0
    for (let at = start.lastAt + PARTITION_MS; at < away[0] + PARTITION_MS; at += PARTITION_MS) {
      const result = advance(state, Math.min(at, away[0]), OFFLINE_CAP_MS - Math.min(OFFLINE_CAP_MS, 0))
      state = result.state
      simulated += result.summary.simulatedMs
    }
    expect(simulated).toBeGreaterThan(oneShot.simulatedMs)
    expect(digest(state)).not.toBe(digest(oneShot.state))
  })
})

describe('holdout after selection', () => {
  it('requires a matching baseline selection and reports holdout separately', async () => {
    const options = { artifactRoot: await artifactRoot() }
    const holdout = { scenarioId: 'production-recovery', seedSetId: 'holdout', variant: 'frequent' }
    await expect(runScenario(holdout, options)).rejects.toThrow(/select/)
    await expect(selectCandidate('does-not-exist', options)).rejects.toThrow()

    const smoke = await runScenario({ scenarioId: 'production-recovery', variant: 'frequent' }, options)
    await expect(selectCandidate(smoke.runId, options)).rejects.toThrow('baseline tuning seed set')
    const cancelled = new AbortController()
    cancelled.abort()
    const stopped = await runScenario({ scenarioId: 'production-recovery', seedSetId: 'baseline', variant: 'frequent' }, { ...options, signal: cancelled.signal })
    expect(stopped.status).toBe('cancelled')
    await expect(selectCandidate(stopped.runId, options)).rejects.toThrow('cancelled')

    const tuning = await runScenario({ scenarioId: 'production-recovery', seedSetId: 'baseline', variant: 'daily' }, options)
    const selection = await selectCandidate(tuning.runId, options)
    expect(selection).toMatchObject({ scenarioId: 'production-recovery', variant: 'daily', tuningRunId: tuning.runId, sourceDigest: tuning.provenance.sourceDigest })
    // A selection for one variant or limit set does not unlock another candidate.
    await expect(runScenario(holdout, options)).rejects.toThrow(/select/)
    await expect(runScenario({ ...holdout, variant: 'daily', limits: { maxActions: 50 } }, options)).rejects.toThrow(/select/)
    await expect(runScenario({ ...holdout, scenarioId: 'inventory-recovery', variant: 'default' }, options)).rejects.toThrow(/select/)

    const confirmed = await runScenario({ ...holdout, variant: 'daily' }, options)
    expect(confirmed.seedSetId).toBe('holdout')
    expect(confirmed.cases.map(result => result.seed)).not.toEqual(tuning.cases.map(result => result.seed))
    expect(confirmed.selection).toEqual({ id: selection.selectionId, tuningRunId: tuning.runId })
    expect(summarizeReport(confirmed).selection).toEqual(confirmed.selection)
    expect(await readReport(confirmed.runId, options)).toEqual(confirmed)
    expect(await readFile(confirmed.artifacts.markdown, 'utf8')).toContain(selection.selectionId)
    expect(await replayRun(confirmed.runId, options)).toMatchObject({ status: 'matched' })
    await expect(selectCandidate(confirmed.runId, options)).rejects.toThrow('baseline tuning seed set')
    expect(tuning.selection).toBeUndefined()
  }, 120_000)
})

describe('journey policy v4', () => {
  const ivs = { attack: 1, health: 1, gather: 1, craft: 1 }
  /** Wins earned, one Synthesis Bud idle, a free worker slot, Portal Dust in stock and no Greens: the view that looped in the holdout. */
  function synthesisWithoutGreens() {
    const state = createPlayer('Lab Tender', 0, seed)
    addBud(state, 'beaconorb', { ivs, sex: 'Asexual', trait: 'Keen' })
    state.stats.catches = 1
    state.stats.wins = 9
    state.upgrades.worker = 1
    state.inventory = { 'portal-dust': 20, scrap: 60, 'capture-kit': 12, fiber: 10 }
    return state
  }
  /** The Tender is mid-battle, so the alternation lets the next plan take a need. */
  const battling = (state: GameState) => { state.activities.tender = applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, 0).state.activities.tender }
  const starts = (commands: GameCommand[]) => commands.filter((command): command is Extract<GameCommand, { type: 'startActivity' }> => command.type === 'startActivity')

  it('never issues a craft whose inputs are missing; it gathers them first', () => {
    const state = synthesisWithoutGreens()
    battling(state)
    const plan = starts(journeyActions(publicState(state)).commands)
    expect(plan.some(command => command.order.kind === 'craft' && command.order.recipeId === 'portal-compound' && command.workerId !== undefined)).toBe(false)
    const tender = plan.find(command => command.workerId === undefined)
    expect(tender?.order).toMatchObject({ kind: 'gather', nodeId: 'earth-greens' })
    // Once the Greens are in stock the Bud is given the work.
    state.inventory.greens = 6
    const next = starts(journeyActions(publicState(state)).commands)
    expect(next.some(command => command.workerId !== undefined && command.order.kind === 'craft' && command.order.recipeId === 'portal-compound')).toBe(true)
  })

  it('does not issue a craft with missing inputs at any check-in of a played journey', () => {
    let state = createPlayer('Lab Tender', 0, 'idle-buds-lab-baseline-2')
    for (let at = 0; at <= 90 * 60_000; at += 30_000) {
      if (at > 0) state = advance(state, at).state
      const view = publicState(state)
      for (const command of starts(journeyActions(view).commands)) {
        if (command.order.kind !== 'craft') continue
        for (const [item, quantity] of Object.entries(RECIPES[command.order.recipeId].inputs)) {
          expect(view.inventory[item] ?? 0, `${command.order.recipeId} at ${at / 60_000} min`).toBeGreaterThanOrEqual(quantity * (command.order.count ?? 1) / (command.workerId === undefined ? 1 : command.order.count ?? 1))
        }
      }
      for (const command of journeyActions(view).commands) {
        try { state = applyCommand(state, command, at).state } catch (failure) { if (!(failure instanceof RuleError)) throw failure }
      }
    }
  })

  it('chooses one stable discipline per account, and all three appear across the registered seed sets', () => {
    const seen = new Set<string>()
    for (const set of ['baseline', 'holdout']) {
      const found = new Set<string>()
      for (let index = 0; index < 5; index += 1) {
        const state = createPlayer('Lab Tender', 0, `idle-buds-lab-${set}-${index}`)
        addBud(state, 'pebbleback', { ivs, sex: 'Female', trait: 'Keen' })
        const view = publicState(state)
        found.add(chooseDiscipline(view))
        expect(chooseDiscipline({ ...view, buds: [...view.buds, view.buds[0]] })).toBe(chooseDiscipline(view))
      }
      for (const discipline of found) seen.add(discipline)
    }
    expect([...seen].sort()).toEqual(['Melee', 'Ranged', 'Resonance'])
  })

  it('crafts the chosen discipline weapon, not another', () => {
    for (const [discipline, gearId] of [['Melee', 'scrap-blade'], ['Ranged', 'bolt-slinger'], ['Resonance', 'portal-tuner']] as const) {
      for (let index = 0; index < 200; index += 1) {
        const state = createPlayer('Lab Tender', 0, `discipline-${index}`)
        addBud(state, 'pebbleback', { ivs, sex: 'Female', trait: 'Keen' })
        if (chooseDiscipline(publicState(state)) !== discipline) continue
        state.stats.catches = 1
        state.xp.Crafting = 4_000
        state.inventory = { scrap: 20, fiber: 10, 'portal-compound': 2, 'capture-kit': 5 }
        state.equipment.push({ id: 'gear-armor', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 })
        battling(state)
        const order = starts(journeyActions(publicState(state)).commands).find(command => command.workerId === undefined)?.order
        expect(order, discipline).toEqual({ kind: 'craft', recipeId: gearId, count: 1 })
        break
      }
    }
  })


  it('alternates: a training chain never takes two check-ins in a row while the zone has uncaught species (holdout seed 1 shape)', () => {
    for (let index = 0; index < 200; index += 1) {
      let state = createPlayer('Lab Tender', 0, `grind-${index}`)
      addBud(state, 'spriglet', { ivs, sex: 'Female', trait: 'Keen' })
      if (chooseDiscipline(publicState(state)) !== 'Resonance') continue
      // A Resonance account, one Bud, Crafting 4: Portal Tuner needs Crafting 8 and the second rig 14. Every other input is in stock.
      state.stats.catches = 1
      state.stats.wins = 5
      state.upgrades.worker = 1
      state.coins = 80
      state.xp.Crafting = 300
      expect(levelForXp(state.xp.Crafting)).toBeLessThan(8)
      state.inventory = { 'portal-dust': 10, fiber: 20, scrap: 40, 'capture-kit': 4, 'portal-compound': 4 }
      state.equipment.push({ id: 'gear-armor', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 })
      state.loadout.armor = 'gear-armor'
      state.equipment.push({ id: 'gear-starter', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 })
      state.loadout.weapon = 'gear-starter'
      const kinds: string[] = []
      for (let at = 0; at < 12 * 30_000; at += 30_000) {
        if (at > 0) state = advance(state, at).state
        const commands = journeyActions(publicState(state)).commands
        const tenderStart = starts(commands).find(command => command.workerId === undefined)
        kinds.push(tenderStart ? tenderStart.order.kind : publicState(state).activities.tender?.order.kind ?? 'none')
        for (const command of commands) { try { state = applyCommand(state, command, at).state } catch (failure) { if (!(failure instanceof RuleError)) throw failure } }
      }
      for (let at = 1; at < kinds.length; at += 1) expect(kinds[at - 1] === 'battle' || kinds[at] === 'battle', kinds.join(',')).toBe(true)
      expect(kinds).toContain('craft')
      // Leaving: the plan battles, whatever the top need is.
      const leaving = starts(journeyActions(publicState(state), {}, { departing: true }).commands).find(command => command.workerId === undefined)
      const order = leaving?.order ?? publicState(state).activities.tender.order
      expect(order).toMatchObject({ kind: 'battle' })
      return
    }
    throw new Error('No Resonance seed found.')
  })

  it('crafts and wears the starter Scrap Blade when the discipline weapon is not craftable yet, and prefers the discipline weapon afterwards', () => {
    for (let index = 0; index < 200; index += 1) {
      const state = createPlayer('Lab Tender', 0, `starter-${index}`)
      addBud(state, 'pebbleback', { ivs, sex: 'Female', trait: 'Keen' })
      if (chooseDiscipline(publicState(state)) !== 'Resonance') continue
      state.stats.catches = 1
      state.inventory = { scrap: 20, fiber: 10, 'capture-kit': 5 }
      state.equipment.push({ id: 'gear-armor', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 })
      state.loadout.armor = 'gear-armor'
      battling(state)
      const order = starts(journeyActions(publicState(state)).commands).find(command => command.workerId === undefined)?.order
      expect(order).toEqual({ kind: 'craft', recipeId: 'scrap-blade', count: 1 })
      // With both owned, the discipline weapon wins over a better-rolled starter.
      state.equipment.push({ id: 'gear-starter', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3 }, { id: 'gear-tuner', definitionId: 'portal-tuner', slot: 'weapon', bonus: 1 })
      state.xp.Crafting = 4_000
      const equip = journeyActions(publicState(state)).commands.find(command => command.type === 'equip' && command.slot === 'weapon')
      expect(equip).toEqual({ type: 'equip', slot: 'weapon', gearId: 'gear-tuner' })
      return
    }
    throw new Error('No Resonance seed found.')
  })

  it('assigns an idle Fishing Bud to Fishing and trains Fishing for a Fishing-gated input', () => {
    const state = createPlayer('Lab Tender', 0, seed)
    addBud(state, 'mirrorgill', { ivs, sex: 'Female', trait: 'Keen' })
    state.stats.catches = 1
    state.upgrades.worker = 1
    const plan = starts(journeyActions(publicState(state)).commands)
    expect(plan.find(command => command.workerId !== undefined)?.order).toEqual({ kind: 'gather', nodeId: 'earth-minnow' })
  })

  it('attempts the lowest uncleared challenge, stopping the patrol and restarting it', () => {
    const state = createPlayer('Lab Tender', 0, seed)
    addBud(state, 'pebbleback', { ivs, sex: 'Female', trait: 'Keen' })
    addBud(state, 'pebbleback', { ivs, sex: 'Female', trait: 'Keen' })
    state.stats.catches = 1
    state.formation = [state.buds[1].id]
    state.activities.tender = { ...applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, 0).state.activities.tender }
    const commands = journeyActions(publicState(state)).commands
    const types = commands.map(command => command.type)
    expect(commands).toContainEqual({ type: 'attemptChallenge', challengeId: 'bramble-warden' })
    expect(types.indexOf('stopActivity')).toBeGreaterThanOrEqual(0)
    expect(types.indexOf('stopActivity')).toBeLessThan(types.indexOf('attemptChallenge'))
    expect(types.lastIndexOf('startActivity')).toBeGreaterThan(types.indexOf('attemptChallenge'))
    // Off cooldown only: a recent attempt is not repeated.
    state.challenges = { 'bramble-warden': { attempts: 1, clears: 0, lastAt: 0, last: { won: false, waves: [] } } }
    expect(journeyActions(publicState(state)).commands.some(command => command.type === 'attemptChallenge')).toBe(false)
  })
})

describe('gear and Fishing (policy 8)', () => {
  const ivs = { attack: 1, health: 1, gather: 1, craft: 1 }
  const give = (state: GameState, ...ids: string[]) => {
    for (const [index, definitionId] of ids.entries()) {
      const definition = GEAR_DEFINITIONS[definitionId]
      state.equipment.push({ id: `g${index}`, definitionId, slot: definition.slot, bonus: definition.minBonus, technique: definition.techniques[0] })
    }
  }
  /** A progressed account in Glassreach that owns every tier-1 piece, holds a Bud, and whose Tender just battled. */
  function progressed(name: string, craftingLevel: number) {
    const state = createPlayer(name, 0, seed)
    addBud(state, 'tinwhisker', { ivs, sex: 'Asexual', trait: 'Keen' })
    state.stats.catches = 1
    state.stats.wins = 9
    state.upgrades.worker = 1
    state.unlockedZones = ['earth', 'glassreach']
    state.xp.Crafting = xpForLevel(craftingLevel, 'tender')
    state.xp.Fishing = xpForLevel(12, 'tender')
    state.xp.Melee = state.xp.Ranged = state.xp.Resonance = xpForLevel(12, 'tender')
    state.inventory = { 'capture-kit': 12, scrap: 60, fiber: 30, quartz: 20, resin: 20, 'portal-compound': 5 }
    give(state, 'scrap-blade', 'bolt-slinger', 'portal-tuner', 'fiber-vest')
    state.activities.tender = applyCommand(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, 0).state.activities.tender
    return state
  }
  const tenderOrder = (state: GameState) => journeyActions(publicState(state)).commands
    .find((command): command is Extract<GameCommand, { type: 'startActivity' }> => command.type === 'startActivity' && command.workerId === undefined)?.order

  it('crafts a tier-2 piece once Crafting allows it and its inputs are on hand', () => {
    const order = tenderOrder(progressed('Lab Tender', 14))
    expect(order?.kind).toBe('craft')
    if (order?.kind === 'craft') expect(RECIPES[order.recipeId].level).toBeGreaterThanOrEqual(10)
  })

  it('trains Crafting toward a tier-2 piece instead of issuing a craft it cannot make', () => {
    const order = tenderOrder(progressed('Lab Tender', 1))
    expect(order).toMatchObject({ kind: 'craft', recipeId: 'capture-kit' })
  })

  it('assigns a Bud to Fishing when a wanted recipe needs a fish', () => {
    let state = progressed('Lab Tender', 12)
    for (let index = 0; chooseDiscipline(publicState(state)) !== 'Ranged'; index += 1) state = progressed(`Lab Tender ${index}`, 12)
    state.equipment = []
    give(state, 'scrap-blade', 'bolt-slinger', 'portal-tuner', 'fiber-vest')
    const assignment = journeyActions(publicState(state)).commands.find(command => command.type === 'startActivity' && command.workerId !== undefined)
    expect(assignment).toMatchObject({ order: { kind: 'gather', nodeId: 'glass-skater' } })
  })

  it('assigns a free Bud slot to Fishing at Copper Creek when no wanted recipe needs a fish (policy 9)', () => {
    const state = progressed('Lab Tender', 12)
    state.buds = []
    addBud(state, 'kelpkeeper', { ivs, sex: 'Asexual', trait: 'Keen' }) // aptitudes Farming and Fishing: Fishing must win the free slot
    state.xp.Fishing = 0
    state.equipment = []
    give(state, 'scrap-blade', 'bolt-slinger', 'portal-tuner', 'fiber-vest', 'basalt-maul', 'prism-cleaver', 'mirror-sling', 'glass-carapace', 'tide-shell')
    state.upgrades.worker = 1
    state.inventory.scrap = state.inventory.fiber = 200
    const assignment = journeyActions(publicState(state)).commands.find(command => command.type === 'startActivity' && command.workerId !== undefined)
    expect(assignment).toMatchObject({ order: { kind: 'gather', nodeId: 'earth-minnow' } })
  })
})
