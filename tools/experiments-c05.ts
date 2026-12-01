import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { MAX_BATTLE_ROUNDS, resolveBattle } from '../src/game/index.ts'
import type { BattleResult, BattleTeam } from '../src/game/types.ts'
import { tierFixtures, TIERS, type StyleFixture, type TierId } from './c05-fixtures.ts'

// C05 phase 1: measure the current rules (C0) on budget-matched style fixtures. Default battle options only.
const mode = process.argv[process.argv.indexOf('--seeds') + 1]
assert.ok(mode === 'baseline' || mode === 'holdout', 'Usage: node tools/experiments-c05.ts --seeds baseline|holdout')
const PAIR_SEEDS = 200
const MIRROR_SEEDS = 2_000
const prefix = (kind: 'baseline' | 'holdout') => kind === 'baseline' ? 'c05-base' : 'c05-hold'

function battle(left: BattleTeam, right: BattleTeam, seed: string): BattleResult {
  const result = resolveBattle(left, right, seed)
  assert.ok(result.rounds <= MAX_BATTLE_ROUNDS)
  assert.deepEqual(resolveBattle(left, right, seed), result)
  return result
}

/** Paired-seed share of `first` against `second`, both side orders. */
function pairedShare(first: BattleTeam, second: BattleTeam, tag: string) {
  let firstWins = 0, secondWins = 0, draws = 0, nonTerminating = 0
  for (let seed = 0; seed < PAIR_SEEDS; seed += 1) {
    for (const swap of [false, true]) {
      const result = swap ? battle(second, first, `${tag}-${seed}`) : battle(first, second, `${tag}-${seed}`)
      nonTerminating += Number(result.rounds >= MAX_BATTLE_ROUNDS && result.winner === 'draw')
      if (result.winner === 'draw') draws += 1
      else if ((result.winner === 'left') !== swap) firstWins += 1
      else secondWins += 1
    }
  }
  const battles = PAIR_SEEDS * 2
  return { battles, firstWins, secondWins, draws, firstWinShare: firstWins / battles, secondWinShare: secondWins / battles, drawShare: draws / battles, nonTerminating }
}

function mirror(team: BattleTeam, tag: string) {
  let left = 0, right = 0, draws = 0, nonTerminating = 0
  for (let seed = 0; seed < MIRROR_SEEDS; seed += 1) {
    const result = battle(team, structuredClone(team), `${tag}-${seed}`)
    nonTerminating += Number(result.rounds >= MAX_BATTLE_ROUNDS && result.winner === 'draw')
    if (result.winner === 'left') left += 1
    else if (result.winner === 'right') right += 1
    else draws += 1
  }
  return {
    seeds: MIRROR_SEEDS, leftWinShare: left / MIRROR_SEEDS, rightWinShare: right / MIRROR_SEEDS, drawShare: draws / MIRROR_SEEDS, nonTerminating,
    // Left's deviation from an even split of every battle, in percentage points: (left - right) / (2 * seeds).
    sideBiasPp: 100 * (left - right) / (2 * MIRROR_SEEDS),
  }
}

const round = (value: number, digits = 3) => Number(value.toFixed(digits))
const tiers = Object.keys(TIERS) as TierId[]
const out: Record<string, unknown> = { rules: 'C0 (current)', seeds: mode, pairSeeds: PAIR_SEEDS, mirrorSeeds: MIRROR_SEEDS, tiers: {} }
const summary: string[] = []

for (const tier of tiers) {
  const fixtures = tierFixtures(tier)
  // The Tender-led formation is chosen on baseline seeds only, against the other two styles.
  const others = [fixtures.styles['Bud-led'], fixtures.styles.Hybrid]
  const variants = [fixtures.styles['Tender-led'], fixtures.styles['Tender-led+Bud']].filter((entry): entry is StyleFixture => entry !== null)
  const tally = variants.map((variant) => ({
    variant: variant.style,
    wins: others.reduce((sum, other) => sum + pairedShare(variant.team, other.team, prefix('baseline')).firstWins, 0),
  }))
  const chosen = tally.reduce((best, entry) => entry.wins > best.wins ? entry : best, tally[0])
  const tender = variants.find((variant) => variant.style === chosen.variant)!
  const styles = { 'Tender-led': tender, 'Bud-led': fixtures.styles['Bud-led'], Hybrid: fixtures.styles.Hybrid }
  const names = Object.keys(styles) as (keyof typeof styles)[]
  const tag = prefix(mode)

  const pairs: (ReturnType<typeof pairedShare> & { first: keyof typeof styles; second: keyof typeof styles })[] = []
  for (const [index, first] of names.entries()) {
    for (const second of names.slice(index + 1)) pairs.push({ first, second, ...pairedShare(styles[first].team, styles[second].team, tag) })
  }
  const mirrors = Object.fromEntries(names.map((name) => [name, mirror(styles[name].team, tag)]))
  const mine = (style: string) => pairs.filter((row) => row.first === style || row.second === style).map((row) => row.first === style ? row.firstWinShare : row.secondWinShare)
  const target1 = names.map((name) => ({ style: name, best: Math.max(...mine(name)), pass: Math.max(...mine(name)) >= 0.4 }))
  const target2 = names.map((name) => ({ style: name, worst: Math.min(...mine(name)), dominates: Math.min(...mine(name)) > 0.8 }))
  const maxDraw = Math.max(...pairs.map((row) => row.drawShare))
  const maxBias = Math.max(...Object.values(mirrors).map((row) => Math.abs(row.sideBiasPp)))
  const nonTerminating = pairs.reduce((sum, row) => sum + row.nonTerminating, 0) + Object.values(mirrors).reduce((sum, row) => sum + row.nonTerminating, 0)
  const targets = {
    '1 every style can win (>=40% in some matchup)': { pass: target1.every((entry) => entry.pass), detail: target1 },
    '2 no style dominates (>80% vs every other)': { pass: target2.every((entry) => !entry.dominates), detail: target2 },
    '3 draws <=5% in every matchup': { pass: maxDraw <= 0.05, detail: { maxDrawShare: maxDraw } },
    '4 mirror side bias within +-3pp': { pass: maxBias <= 3, detail: { maxAbsBiasPp: maxBias } },
  }

  const describe = (fixture: StyleFixture) => ({
    style: fixture.style, spentMinutes: round(fixture.spentMinutes), budgetMinutes: round(fixture.budgetMinutes), tender: fixture.tender,
    gear: fixture.gear.map((g) => ({ ...g, minutes: round(g.minutes) })),
    buds: fixture.buds.map((b) => ({ ...b, minutes: round(b.minutes), patrolMinutes: round(b.patrolMinutes), itemMinutes: round(b.itemMinutes) })),
    formation: fixture.formation,
  })
  ;(out.tiers as Record<string, unknown>)[tier] = {
    levels: fixtures.spec, budgetMinutes: round(fixtures.budgetMinutes), weapon: fixtures.weapon, armor: fixtures.armor, tenderRemainderMinutes: round(fixtures.tenderRemainder),
    budOptions: fixtures.budOptions.map((b) => ({ ...b, minutes: round(b.minutes), valuePerMinute: round(b.value / b.minutes) })),
    tenderChoice: { rule: 'more wins vs Bud-led and Hybrid on baseline seeds; ties keep solo', tally, chosen: chosen.variant, withBudAvailable: fixtures.styles['Tender-led+Bud'] !== null },
    fixtures: names.map((name) => describe(styles[name])), pairs, mirrors, nonTerminating, targets,
  }
  summary.push(`\n== ${tier} (${fixtures.spec.zoneId}) budget ${round(fixtures.budgetMinutes)} min; Tender-led choice: ${chosen.variant}`)
  for (const name of names) {
    const f = styles[name]
    summary.push(`  ${name}: spent ${round(f.spentMinutes)} | Tender ${f.tender.attack}/${f.tender.health} | gear ${f.gear.map((g) => `${g.definitionId}+${g.bonus}`).join(',') || '-'} | buds ${f.formation.map((b) => `${b.speciesId} ${b.attack}/${b.health}`).join(', ') || '-'}`)
  }
  for (const row of pairs) summary.push(`  ${row.first} vs ${row.second}: ${round(row.firstWinShare)} / ${round(row.secondWinShare)} / draws ${round(row.drawShare)}`)
  for (const name of names) summary.push(`  mirror ${name}: L ${round(mirrors[name].leftWinShare)} R ${round(mirrors[name].rightWinShare)} D ${round(mirrors[name].drawShare)} bias ${round(mirrors[name].sideBiasPp, 2)}pp`)
  summary.push(`  non-terminating: ${nonTerminating}`)
  for (const [label, target] of Object.entries(targets)) summary.push(`  [${target.pass ? 'PASS' : 'FAIL'}] ${label}`)
}

await mkdir('.repo-local', { recursive: true })
await writeFile(`.repo-local/c05-${mode}.json`, JSON.stringify(out, null, 2) + '\n')
console.log(summary.join('\n'))
