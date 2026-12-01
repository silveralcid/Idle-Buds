import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { CHALLENGES } from '../src/data/catalog.ts'
import type { Challenge } from '../src/data/catalog.ts'
import { budLevelForXp, buildFormation, levelForXp, xpForLevel } from '../src/game/index.ts'
import { getLoadout } from '../src/game/battle.ts'
import { fightWaves } from '../src/game/challenges.ts'
import type { GameState } from '../src/game/types.ts'
import { executeScenario, SEED_SETS } from './lab/runner.ts'
import { observeChallengeAttempts } from './lab/journeys.ts'
import { getScenario } from './lab/scenarios.ts'
import { preparedFixture } from './fixtures.ts'

// C04R: measure challenge difficulty at the levels lab fresh-journey accounts actually have at their first attempt.
const arg = (name: string, fallback: string) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback
const mode = arg('--seeds', '')
assert.ok(mode === 'baseline' || mode === 'holdout', 'Usage: node tools/experiments-c04r.ts --seeds baseline|holdout [--k <challengeId>=<k>,...]')
const kArg = arg('--k', '')
const multipliers: Record<string, number> = Object.fromEntries(Object.keys(CHALLENGES).map(id => [id, 1]))
for (const entry of kArg.split(',').filter(Boolean)) {
  const [id, value] = entry.split('=')
  assert.ok(Object.hasOwn(CHALLENGES, id) && Number(value) > 0, `Bad --k entry: ${entry}`)
  multipliers[id] = Number(value)
}
const kTag = kArg ? kArg.replaceAll(/[=,]/g, (c) => c === '=' ? '' : '_') : 'c0'
const BATTLES = 200
const prefix = mode === 'baseline' ? 'c04r-base' : 'c04r-hold'

// C04's declared teams: prepared (P) and without (N). Tide Leviathan's N is its three front Buds.
const TEAMS: Record<string, { p: string[]; n: string[] }> = {
  'bramble-warden': { p: ['coilbit', 'pebbleback', 'tinwhisker', 'spriglet'], n: ['tinwhisker', 'pebbleback', 'spriglet', 'whispermoth'] },
  'prism-swarm': { p: ['shardram', 'pebbleback', 'latticelark', 'spriglet'], n: ['coilbit', 'tinwhisker', 'mirrorgill', 'whispermoth'] },
  'tide-leviathan': { p: ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram'], n: ['breakwater', 'mirrorgill', 'whispermoth'] },
}

const round = (value: number, digits = 3) => Number(value.toFixed(digits))
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** The harness-only k: both foe scales multiplied, kept to two decimals so a chosen value can be written to the catalog. */
function scaled(id: string): Challenge {
  const base = CHALLENGES[id]
  const k = multipliers[id]
  if (k === 1) return base
  return { ...base, foeScale: { attack: round(base.foeScale.attack * k, 2), health: round(base.foeScale.health * k, 2) } }
}

/** Same resolution path as attemptChallenge: fightWaves with one seed per wave. */
function winRate(state: () => GameState, id: string, seeds: number): number {
  const challenge = scaled(id)
  let wins = 0
  for (let index = 0; index < seeds; index += 1) {
    let wave = 0
    const waves = fightWaves(buildFormation(state()), challenge, () => `${prefix}-${index}:${wave++}`)
    wins += Number(waves.length === challenge.waves.length && waves[waves.length - 1].winner === 'left')
  }
  return wins / seeds
}

interface Observed {
  seed: string; variant: string; challengeId: string; at: number; won: boolean | null; state: GameState
  budLevels: number[]; species: string[]; discipline: string; disciplineLevel: number; vitality: number; weaponBonus: number; armorBonus: number
}

// Replay fresh-journey (policy 6) in process; the observer copies the state before each first attempt of a challenge.
const definition = getScenario('fresh-journey')
const observed: Observed[] = []
for (const seed of SEED_SETS[mode]) {
  for (const variant of definition.variants) {
    const seen = new Set<string>()
    observeChallengeAttempts(attempt => {
      if (!attempt.accepted || seen.has(attempt.challengeId)) return
      seen.add(attempt.challengeId)
      const state = attempt.before
      const { weapon, armor, discipline } = getLoadout(state)
      observed.push({
        seed, variant, challengeId: attempt.challengeId, at: state.lastAt, won: attempt.won, state,
        budLevels: state.formation.map(id => budLevelForXp(state.buds.find(bud => bud.id === id)!.xp)),
        species: state.formation.map(id => state.buds.find(bud => bud.id === id)!.speciesId),
        discipline, disciplineLevel: levelForXp(state.xp[discipline]), vitality: levelForXp(state.xp.Vitality),
        weaponBonus: weapon?.bonus ?? 0, armorBonus: armor?.bonus ?? 0,
      })
    })
    const report = executeScenario(definition, seed, variant, definition.limits)
    observeChallengeAttempts(undefined)
    console.log(`journey ${seed} ${variant}: ${report.status}, first attempts ${[...seen].join(', ') || 'none'}`)
  }
}

const out: Record<string, unknown> = { seeds: mode, battles: BATTLES, k: multipliers, journeys: SEED_SETS[mode].length * definition.variants.length, challenges: {} }
const summary: string[] = []
for (const id of Object.keys(CHALLENGES)) {
  const rows = observed.filter(row => row.challengeId === id)
  const level = rows.length ? {
    budLevel: Math.round(median(rows.flatMap(row => row.budLevels))), disciplineLevel: Math.round(median(rows.map(row => row.disciplineLevel))),
    vitality: Math.round(median(rows.map(row => row.vitality))), weaponBonus: Math.round(median(rows.map(row => row.weaponBonus))),
    armorBonus: Math.round(median(rows.map(row => row.armorBonus))),
  } : null
  const unprepared = rows.map(row => ({
    seed: row.seed, variant: row.variant, atMin: round(row.at / 60_000, 1), realOutcome: row.won, species: row.species, budLevels: row.budLevels,
    discipline: row.discipline, disciplineLevel: row.disciplineLevel, vitality: row.vitality, weaponBonus: row.weaponBonus, armorBonus: row.armorBonus,
    winRate: winRate(() => row.state, id, BATTLES),
  }))
  let p: number | null = null, n: number | null = null
  if (level) {
    const team = (species: string[], tag: string, index: number) => {
      const state = preparedFixture(`${prefix}-${tag}-${index}`, 0, species, level.budLevel)
      const { weapon, armor, discipline } = getLoadout(state)
      state.xp[discipline] = xpForLevel(level.disciplineLevel, 'tender')
      state.xp.Vitality = xpForLevel(level.vitality, 'tender')
      weapon!.bonus = level.weaponBonus
      armor!.bonus = level.armorBonus
      return state
    }
    // Each of the 200 battle seeds also gets its own fixture save, as in C04, so genetics vary too.
    const rate = (species: string[], tag: string) => {
      const challenge = scaled(id)
      let wins = 0
      for (let index = 0; index < BATTLES; index += 1) {
        let wave = 0
        const waves = fightWaves(buildFormation(team(species, tag, index)), challenge, () => `${prefix}-${index}:${wave++}`)
        wins += Number(waves.length === challenge.waves.length && waves[waves.length - 1].winner === 'left')
      }
      return wins / BATTLES
    }
    p = rate(TEAMS[id].p, 'P')
    n = rate(TEAMS[id].n, 'N')
  }
  const medianU = unprepared.length ? median(unprepared.map(row => row.winRate)) : null
  const targets = {
    '1 P wins 55-90%': p !== null && p >= 0.55 && p <= 0.9,
    '2 P-N >= 30pp': p !== null && n !== null && p - n >= 0.3 - 1e-9,
    '3 median U <= 60%': medianU !== null && medianU <= 0.6,
  }
  const pass = Object.values(targets).every(Boolean)
  ;(out.challenges as Record<string, unknown>)[id] = {
    foeScale: scaled(id).foeScale, accountsObserved: rows.length, observedLevel: level, P: p, N: n, medianU, targets, passTargets1to3: pass, unprepared,
  }
  summary.push(`\n== ${id} foeScale ${JSON.stringify(scaled(id).foeScale)} accounts ${rows.length}/${SEED_SETS[mode].length * definition.variants.length}`)
  summary.push(`  observed ${JSON.stringify(level)}`)
  summary.push(`  P ${p?.toFixed(3)} N ${n?.toFixed(3)} median U ${medianU?.toFixed(3)} | U per account: ${unprepared.map(row => `${row.winRate.toFixed(2)}${row.realOutcome ? 'W' : 'L'}`).join(' ')}`)
  for (const [label, ok] of Object.entries(targets)) summary.push(`  [${ok ? 'PASS' : 'FAIL'}] ${label}`)
}
await mkdir('.repo-local', { recursive: true })
await writeFile(`.repo-local/c04r-${mode}-${kTag}.json`, JSON.stringify(out, null, 2) + '\n')
console.log(summary.join('\n'))
