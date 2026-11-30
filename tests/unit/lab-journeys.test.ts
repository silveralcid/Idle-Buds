import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { advance, applyCommand, assertGameCommand, createPlayer, OFFLINE_CAP_MS, publicState, RuleError } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { journeyActions } from '../../tools/lab/journey-policy.ts'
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
