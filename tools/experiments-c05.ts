import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { TRAITS, ZONES } from '../src/data/catalog.ts'
import { IV_KEYS, MAX_IV } from '../src/game/breeding.ts'
import { COMMAND_AURA, MAX_BATTLE_ROUNDS, resolveBattle } from '../src/game/index.ts'
import { pick, sourceFor } from '../src/game/random.ts'
import type { BattleResult, BattleTeam, EggGenetics } from '../src/game/types.ts'
import { m4Builder, NEUTRAL_GENETICS, setCandidate, tierFixtures, tierFixturesM2, tierFixturesM3, TIERS, type StyleFixture, type TierId } from './c05-fixtures.ts'

// C05 phase 1: measure the current rules (C0) on budget-matched style fixtures. Default battle options only.
const mode = process.argv[process.argv.indexOf('--seeds') + 1]
const arg = (name: string, fallback: string) => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback
const method = arg('--method', 'm2')
// M3 now runs its style templates under the current Champion rule (design D3); its share-design results come from branch c05/tender-stance at 6a3cf1a.
assert.ok(method === 'm1' || method === 'm2' || method === 'm3' || method === 'm4', 'Usage: --method m1|m2|m3|m4 (default m2)')
assert.ok(mode === 'baseline' || mode === 'holdout' || (mode === 'dev' && (method === 'm3' || method === 'm4')), 'Usage: node tools/experiments-c05.ts --seeds baseline|holdout (m3, m4 also: dev)')
// Passed to every battle through the resolver options; the defaults are the current rules.
const aura = Number(arg('--aura', String(COMMAND_AURA)))
assert.ok(Number.isFinite(aura) && aura >= 0, '--aura must be a non-negative number')
const battleOptions = { aura }
const share = 'd3' // M4 and M5 evaluate the current Champion rule (design D3); the share design D1 is retired.
const candidate = arg('--candidate', 'c0')
assert.ok(candidate === 'c0' || candidate === 'g1' || candidate === 'g2', 'Usage: --candidate c0|g1|g2 (default c0)')
setCandidate(candidate)
const PAIR_SEEDS = 200
const MIRROR_SEEDS = method === 'm1' || mode === 'dev' ? 2_000 : 20_000
const prefix = (kind: 'dev' | 'baseline' | 'holdout') => kind === 'dev' ? 'c05-dev' : kind === 'baseline' ? 'c05-base' : 'c05-hold'
// M3 holdout: fresh Bud genetics per seed index (IVs uniform 0..MAX_IV, random trait), drawn from c05-hold-genetics-<i>.
const freshGenetics = method === 'm3' && mode === 'holdout'
function geneticsFor(index: number, domain: string): (position: number) => EggGenetics {
  const random = sourceFor(`c05-hold-genetics-${index}`, domain)
  const draws = Array.from({ length: 5 }, (): EggGenetics => {
    const ivs = Object.fromEntries(IV_KEYS.map((key) => [key, Math.floor(random() * (MAX_IV + 1))])) as EggGenetics['ivs']
    return { sex: NEUTRAL_GENETICS.sex, trait: pick(random, TRAITS), ivs }
  })
  return (position) => draws[position]
}
/** Rebuilds a style's team for a seed index when holdout genetics apply; otherwise undefined keeps the fixed team. */
type Rebuild = ((index: number) => BattleTeam) | undefined
const rebuildFor = (fixture: StyleFixture, role: string): Rebuild => freshGenetics ? (index) => fixture.rebuild(geneticsFor(index, role)) : undefined

function battle(left: BattleTeam, right: BattleTeam, seed: string): BattleResult {
  const result = resolveBattle(left, right, seed, battleOptions)
  assert.ok(result.rounds <= MAX_BATTLE_ROUNDS)
  assert.deepEqual(resolveBattle(left, right, seed, battleOptions), result)
  return result
}

/** Paired-seed share of `first` against `second`, both side orders. */
function pairedShare(first: BattleTeam, second: BattleTeam, tag: string, rebuild: [Rebuild, Rebuild] = [undefined, undefined]) {
  let firstWins = 0, secondWins = 0, draws = 0, nonTerminating = 0
  for (let seed = 0; seed < PAIR_SEEDS; seed += 1) {
    // Independent genetics for the two teams of this seed; both side orders use the same draws.
    const a = rebuild[0]?.(seed) ?? first, b = rebuild[1]?.(seed) ?? second
    for (const swap of [false, true]) {
      const result = swap ? battle(b, a, `${tag}-${seed}`) : battle(a, b, `${tag}-${seed}`)
      nonTerminating += Number(result.rounds >= MAX_BATTLE_ROUNDS && result.winner === 'draw')
      if (result.winner === 'draw') draws += 1
      else if ((result.winner === 'left') !== swap) firstWins += 1
      else secondWins += 1
    }
  }
  const battles = PAIR_SEEDS * 2
  return { battles, firstWins, secondWins, draws, firstWinShare: firstWins / battles, secondWinShare: secondWins / battles, drawShare: draws / battles, nonTerminating }
}

function mirror(fixed: BattleTeam, tag: string, rebuild: Rebuild = undefined) {
  let left = 0, right = 0, draws = 0, nonTerminating = 0
  for (let seed = 0; seed < MIRROR_SEEDS; seed += 1) {
    // One genetics draw per seed, used on both sides.
    const team = rebuild?.(seed) ?? fixed
    const result = battle(team, structuredClone(team), `${tag}-${seed}`)
    nonTerminating += Number(result.rounds >= MAX_BATTLE_ROUNDS && result.winner === 'draw')
    if (result.winner === 'left') left += 1
    else if (result.winner === 'right') right += 1
    else draws += 1
  }
  return {
    seeds: MIRROR_SEEDS, leftWinShare: left / MIRROR_SEEDS, rightWinShare: right / MIRROR_SEEDS, drawShare: draws / MIRROR_SEEDS, nonTerminating,
    // M1: left's deviation from an even split, (left - right) / (2 * seeds). M2: (left - right) / battles, with its standard error.
    sideBiasPp: 100 * (left - right) / (method === 'm1' ? 2 : 1) / MIRROR_SEEDS,
    sideBiasStdErrPp: 100 * Math.sqrt(((left + right) / MIRROR_SEEDS - ((left - right) / MIRROR_SEEDS) ** 2) / MIRROR_SEEDS) / (method === 'm1' ? 2 : 1),
  }
}

const round = (value: number, digits = 3) => Number(value.toFixed(digits))
const tiers = Object.keys(TIERS) as TierId[]
const out: Record<string, unknown> = {
  rules: candidate, method, seeds: mode, pairSeeds: PAIR_SEEDS, mirrorSeeds: MIRROR_SEEDS,
  ...(method === 'm3' ? { share, aura, freshGenetics } : {}), tiers: {},
}
const summary: string[] = []

for (const tier of method === 'm4' ? [] : tiers) {
  const wins = (variant: StyleFixture, others: StyleFixture[]) => others.reduce((sum, other) => sum + pairedShare(variant.team, other.team, prefix('baseline')).firstWins, 0)
  // Counts are chosen on baseline seeds only, in order: Tender-led against Bud-led and the first Hybrid, then Hybrid against Bud-led and the chosen Tender-led. Ties keep the first listed.
  const pickBest = (variants: StyleFixture[], others: StyleFixture[]) => {
    const tally = variants.map((variant) => ({ variant: variant.style, wins: wins(variant, others) }))
    return { tally, chosen: tally.reduce((best, entry) => entry.wins > best.wins ? entry : best, tally[0]).variant }
  }
  let fixtures: { spec: (typeof TIERS)[TierId]; budgetMinutes: number; weapon: unknown; armor: unknown; budOptions: { speciesId: string; minutes: number; value: number }[] }
  let tender: StyleFixture, hybrid: StyleFixture, budLed: StyleFixture
  let choice: Record<string, unknown>
  let unspendable: Record<string, number> = {}
  if (method === 'm1') {
    const m1 = tierFixtures(tier)
    fixtures = m1
    budLed = m1.styles['Bud-led']; hybrid = m1.styles.Hybrid
    const variants = [m1.styles['Tender-led'], m1.styles['Tender-led+Bud']].filter((entry): entry is StyleFixture => entry !== null)
    const picked = pickBest(variants, [budLed, hybrid])
    tender = variants.find((variant) => variant.style === picked.chosen)!
    choice = { tender: picked }
  } else if (method === 'm3') {
    const m3 = tierFixturesM3(tier)
    fixtures = m3
    budLed = m3.budLed; hybrid = m3.hybrid; tender = m3.tenderLed
    choice = { used: { tender: tender.style, hybrid: hybrid.style, budLed: budLed.style }, share, aura }
    unspendable = { 'Tender-led': round(m3.unspendableMinutes) }
  } else {
    const m2 = tierFixturesM2(tier)
    fixtures = m2
    budLed = m2.budLed
    const tenderPick = pickBest(m2.tenderLed.map((entry) => entry.fixture), [budLed, m2.hybrid[1].fixture])
    // Candidates keep C0's declared fixtures (Tender-led +0, Hybrid +3); the picks above are informational only.
    const chosenTender = candidate === 'c0' ? m2.tenderLed.find((entry) => entry.fixture.style === tenderPick.chosen)! : m2.tenderLed[0]
    const hybridPick = pickBest(m2.hybrid.map((entry) => entry.fixture), [budLed, chosenTender.fixture])
    const chosenHybrid = candidate === 'c0' ? m2.hybrid.find((entry) => entry.fixture.style === hybridPick.chosen)! : m2.hybrid[1]
    tender = chosenTender.fixture; hybrid = chosenHybrid.fixture
    choice = { used: { tender: chosenTender.fixture.style, hybrid: chosenHybrid.fixture.style }, informationalPicks: { tender: tenderPick, hybrid: hybridPick } }
    unspendable = { 'Tender-led': round(chosenTender.unspendableMinutes), Hybrid: round(chosenHybrid.unspendableMinutes) }
  }
  const styles = { 'Tender-led': tender, 'Bud-led': budLed, Hybrid: hybrid }
  const names = Object.keys(styles) as (keyof typeof styles)[]
  const tag = prefix(mode)

  const pairs: (ReturnType<typeof pairedShare> & { first: keyof typeof styles; second: keyof typeof styles })[] = []
  for (const [index, first] of names.entries()) {
    for (const second of names.slice(index + 1)) pairs.push({ first, second, ...pairedShare(styles[first].team, styles[second].team, tag, [rebuildFor(styles[first], first), rebuildFor(styles[second], second)]) })
  }
  const mirrors = Object.fromEntries(names.map((name) => [name, mirror(styles[name].team, tag, rebuildFor(styles[name], `mirror:${name}`))]))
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
    style: fixture.style, ...(method === 'm3' ? { stance: fixture.team.commander.stance ?? 'command' } : {}), spentMinutes: round(fixture.spentMinutes), budgetMinutes: round(fixture.budgetMinutes), tender: fixture.tender,
    gear: fixture.gear.map((g) => ({ ...g, minutes: round(g.minutes) })),
    buds: fixture.buds.map((b) => ({ ...b, minutes: round(b.minutes), patrolMinutes: round(b.patrolMinutes), itemMinutes: round(b.itemMinutes) })),
    formation: fixture.formation,
  })
  ;(out.tiers as Record<string, unknown>)[tier] = {
    levels: fixtures.spec, budgetMinutes: round(fixtures.budgetMinutes), weapon: fixtures.weapon, armor: fixtures.armor,
    budOptions: fixtures.budOptions.map((b) => ({ ...b, minutes: round(b.minutes), valuePerMinute: round(b.value / b.minutes) })),
    choice, unspendableMinutes: unspendable,
    fixtures: names.map((name) => describe(styles[name])), pairs, mirrors, nonTerminating, targets,
  }
  summary.push(`\n== ${tier} (${fixtures.spec.zoneId}) budget ${round(fixtures.budgetMinutes)} min; ${tender.style}, ${hybrid.style}`)
  for (const name of names) {
    const f = styles[name]
    summary.push(`  ${name}: spent ${round(f.spentMinutes)} | Tender ${f.tender.attack}/${f.tender.health} | gear ${f.gear.map((g) => `${g.definitionId}+${g.bonus}`).join(',') || '-'} | buds ${f.formation.map((b) => `${b.speciesId} ${b.attack}/${b.health}`).join(', ') || '-'}`)
  }
  for (const row of pairs) summary.push(`  ${row.first} vs ${row.second}: ${round(row.firstWinShare)} / ${round(row.secondWinShare)} / draws ${round(row.drawShare)}`)
  for (const name of names) summary.push(`  mirror ${name}: ±${round(mirrors[name].sideBiasStdErrPp, 2)}se L ${round(mirrors[name].leftWinShare)} R ${round(mirrors[name].rightWinShare)} D ${round(mirrors[name].drawShare)} bias ${round(mirrors[name].sideBiasPp, 2)}pp`)
  summary.push(`  non-terminating: ${nonTerminating}`)
  for (const [label, target] of Object.entries(targets)) summary.push(`  [${target.pass ? 'PASS' : 'FAIL'}] ${label}`)
}

/** Method M4: stance as a composition choice. Declared in docs/evidence/tests/gear-balance-c05-2026-12-01.md. */
async function runM4() {
  const COMPOSITIONS = 40, TEAM_SIZE = 5, SEEDS = 10
  const set = mode === 'dev' ? 'dev' : mode === 'baseline' ? 'base' : 'hold'
  const stances = ['command', 'champion'] as const
  type Stance = (typeof stances)[number]
  const result: Record<string, unknown> = { method: 'm4', seeds: mode, share, aura: COMMAND_AURA, compositions: COMPOSITIONS, battleSeeds: SEEDS, freshGenetics: mode === 'holdout', tiers: {} }
  const lines: string[] = [`M4 seeds=${mode} share=${share}`]
  for (const tier of tiers) {
    const builder = m4Builder(tier)
    const species = [...new Set(TIERS[tier].zones.flatMap((zone) => Object.keys(ZONES[zone].encounters)))]
    const random = sourceFor(`c05-m4-${set}`, tier)
    const lists = Array.from({ length: COMPOSITIONS }, () => Array.from({ length: TEAM_SIZE }, () => pick(random, species)))
    const teams = lists.map((list, index) => builder.build(list, mode === 'holdout' ? geneticsFor(index, `m4:${tier}`) : undefined))
    const pool = Object.fromEntries(stances.map((stance) => [stance, teams.map((team): BattleTeam => ({ ...team, commander: { ...team.commander, stance } }))])) as Record<Stance, BattleTeam[]>
    let battles = 0, draws = 0
    // Win share of composition `c` in stance `x` against every other composition of pool `p`, both side orders, paired seeds.
    const winShare = (c: number, x: Stance, p: Stance) => {
      let wins = 0, total = 0
      for (let o = 0; o < COMPOSITIONS; o += 1) {
        if (o === c) continue
        for (let i = 0; i < SEEDS; i += 1) {
          for (const swap of [false, true]) {
            const self = pool[x][c], other = pool[p][o], seed = `c05-m4-${set}-${i}`
            const outcome = swap ? resolveBattle(other, self, seed, battleOptions) : resolveBattle(self, other, seed, battleOptions)
            assert.ok(outcome.rounds <= MAX_BATTLE_ROUNDS)
            total += 1
            if (outcome.winner === 'draw') draws += 1
            else if ((outcome.winner === 'left') !== swap) wins += 1
          }
        }
      }
      battles += total
      return wins / total
    }
    const rows = lists.map((list, c) => ({
      species: list,
      formation: teams[c].buds.map((unit) => ({ speciesId: unit.speciesId, attack: unit.attack, health: unit.health })),
      pools: Object.fromEntries(stances.map((p) => {
        const command = winShare(c, 'command', p), champion = winShare(c, 'champion', p)
        return [p, { command: round(command, 4), champion: round(champion, 4), g: round(champion - command, 4) }]
      })) as Record<Stance, { command: number; champion: number; g: number }>,
    }))
    const drawShare = draws / battles
    const drawsPass = drawShare <= 0.05
    const poolResults = Object.fromEntries(stances.map((p) => {
      const gains = rows.map((row) => row.pools[p].g)
      const positive = gains.filter((g) => g > 0).length / COMPOSITIONS
      const meanAbs = gains.reduce((sum, g) => sum + Math.abs(g), 0) / COMPOSITIONS
      const mean = gains.reduce((sum, g) => sum + g, 0) / COMPOSITIONS
      return [p, { shareChampionBetter: round(positive), meanAbsG: round(meanAbs, 4), meanG: round(mean, 4), target1: positive >= 0.2 && positive <= 0.8, target2: meanAbs >= 0.05 }]
    }))
    ;(result.tiers as Record<string, unknown>)[tier] = {
      levels: TIERS[tier], weapon: builder.gear[0], armor: builder.gear[1], species, compositions: rows, pools: poolResults,
      battles, draws, drawShare: round(drawShare, 4), target3: drawsPass,
    }
    lines.push(`\n== ${tier}: ${species.length} species, Tender ${teams[0].commander.attack}/${teams[0].commander.health}, ${battles} battles`)
    for (const p of stances) {
      const r = poolResults[p] as { shareChampionBetter: number; meanAbsG: number; meanG: number; target1: boolean; target2: boolean }
      const flag = (pass: boolean) => pass ? 'PASS' : 'FAIL'
      lines.push(`  ${p} pool: g>0 ${r.shareChampionBetter} | mean|g| ${r.meanAbsG} | mean g ${r.meanG} | draws ${round(drawShare, 4)} | T1 ${flag(r.target1)} T2 ${flag(r.target2)} T3 ${flag(drawsPass)}`)
    }
  }
  await mkdir('.repo-local', { recursive: true })
  await writeFile(`.repo-local/c05-${mode}-m4-s${share}.json`, JSON.stringify(result, null, 2) + '\n')
  console.log(lines.join('\n'))
}

if (method === 'm4') {
  await runM4()
  process.exit(0)
}
await mkdir('.repo-local', { recursive: true })
await writeFile(method === 'm3' ? `.repo-local/c05-${mode}-m3-s${share}-a${aura}.json` : `.repo-local/c05-${mode}${method === 'm1' ? '-m1' : ''}${candidate === 'c0' ? '' : `-${candidate}`}.json`, JSON.stringify(out, null, 2) + '\n')
console.log(summary.join('\n'))
