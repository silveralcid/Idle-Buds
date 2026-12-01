import assert from 'node:assert/strict'
import { ABILITIES, SPECIES } from '../src/data/catalog.ts'
import { ABILITY_SCALE, battleRoster, budCombatStats, MAX_BATTLE_ROUNDS, resolveBattle } from '../src/game/battle.ts'
import { RULES_VERSION, TENDER_ID } from '../src/game/limits.ts'
import { sourceFor } from '../src/game/random.ts'
import type { BattleTeam, BattleUnit, Bud } from '../src/game/types.ts'

// Mirror side-bias investigation (docs/evidence/tests/side-bias-2026-12-01.md). Tools only; src/ is not edited.
// Usage: node tools/side-bias.ts [--seeds 20000] [--families 40] [--matchups 10000]
const arg = (name: string, fallback: number) => process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback
const SEEDS = arg('--seeds', 20_000)
const FAMILIES = arg('--families', 4)
const MATCHUPS = arg('--matchups', 10_000)

// Local copy of resolveBattle (same logic, no event log) whose initiative draw comes from an injected source.
// `draw()` is called once per round, exactly where the real resolver calls random.quick().
type Draw = () => number
function resolveLocal(left: BattleTeam, right: BattleTeam, draw: Draw): { winner: 'left' | 'right' | 'draw'; rounds: number } {
  const amountOf = (id: keyof typeof ABILITIES) => ABILITIES[id].amount * ABILITY_SCALE
  type F = BattleUnit & { hp: number; shield: number; entered: boolean; strike: number; mend: number; used: number }
  const build = (team: BattleTeam, side: string): F[] => battleRoster(team, side, RULES_VERSION).map((unit) => {
    const tags = [unit.ability, unit.technique]
    return { ...unit, hp: unit.health, entered: false, used: 0, shield: tags.filter((t) => t === 'Guard').length, strike: tags.filter((t) => t === 'Strike').length, mend: tags.filter((t) => t === 'Mend').length }
  })
  const teams = [build(left, 'left'), build(right, 'right')]
  const commanders = teams.map((team) => team[team.length - 1])
  for (const team of teams) for (const unit of team) {
    if (unit.signature !== 'rally' || unit.used >= ABILITIES.rally.limit) continue
    unit.used += 1
    for (const ally of team) if (ally !== unit && ally.affinity !== undefined && ally.affinity === unit.affinity) ally.attack += amountOf('rally')
  }
  const onDefeat = (side: number, fallen: F) => {
    for (const ally of teams[side]) {
      if (ally.signature !== 'avenge' || ally.used >= ABILITIES.avenge.limit) continue
      ally.used += 1
      ally.attack += amountOf('avenge')
    }
    const next = teams[side][0]
    if (fallen.signature === 'last-gift' && fallen.used < ABILITIES['last-gift'].limit && next) {
      fallen.used += 1
      next.health += amountOf('last-gift'); next.hp += amountOf('last-gift')
    }
  }
  let rounds = 0
  for (let round = 1; round <= MAX_BATTLE_ROUNDS; round += 1) {
    if (!teams[0].length || !teams[1].length) break
    rounds = round
    const actors = [teams[0][0], teams[1][0]]
    for (const actor of actors) {
      if (actor.entered) continue
      actor.entered = true
      if (actor.signature === 'bulwark' && actor.used < ABILITIES.bulwark.limit) { actor.used += 1; actor.shield += amountOf('bulwark') }
    }
    const first = draw() < 0.5 ? 0 : 1
    const order = [first, 1 - first]
    for (const index of order) {
      const actor = actors[index]
      const target = actors[1 - index]
      const pierce = actor.signature === 'pierce' && actor.used < ABILITIES.pierce.limit
      if (pierce) actor.used += 1
      const pierced = pierce && target.shield > 0
      const damage = Math.max(0, actor.attack + actor.strike - (pierced ? 0 : target.shield))
      actor.strike = 0
      if (!pierced) target.shield = 0
      target.hp -= damage
      if (target.hp <= 0) { teams[1 - index].shift(); onDefeat(1 - index, target); break }
      if (target.signature === 'second-wind' && target.used < ABILITIES['second-wind'].limit && target.hp * 2 <= target.health) {
        target.used += 1
        target.hp += Math.min(target.health - target.hp, amountOf('second-wind'))
      }
    }
    for (const index of order) {
      const actor = actors[index]
      if (actor.hp <= 0) continue
      const healer = actor.mend > 0 ? actor : commanders[index]
      const sameAffinity = actor.affinity !== undefined && teams[index][1]?.affinity === actor.affinity
      const healing = Math.min(actor.health - actor.hp, healer.mend * (sameAffinity ? 3 : 2))
      if (healing > 0) { actor.hp += healing; healer.mend = 0 }
    }
  }
  return { winner: !teams[0].length ? 'right' : !teams[1].length ? 'left' : 'draw', rounds }
}

// Draw sources. `real` is production; `complement` flips every draw; `mulberry` is an unrelated PRNG.
const realDraw = (seed: string): Draw => { const random = sourceFor(seed, 'battle', RULES_VERSION); return () => random.quick() }
const complementDraw = (seed: string): Draw => { const d = realDraw(seed); return () => 1 - d() }
function mulberry(seed: number): Draw {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// Legal teams.
const bud = (speciesId: string, extraAttack = 0, extraHealth = 0): BattleUnit => {
  const unit = budCombatStats({ id: `bud-${speciesId}`, speciesId, xp: 0, ivs: { attack: 0, health: 0 }, technique: undefined } as unknown as Bud)
  return { ...unit, attack: unit.attack + extraAttack, health: unit.health + extraHealth }
}
const tender: BattleUnit = { id: TENDER_ID, name: 'Tender', attack: 6, health: 20 }
const team = (names: string[], commander: BattleUnit = tender): BattleTeam => ({ buds: names.map((name, i) => ({ ...bud(name), id: `bud-${name}-${i}` })), commander })
const NAMED: Record<string, BattleTeam> = {
  'lone Tender (not reserve)': team([]),
  'lone Tender + Strike': team([], { ...tender, technique: 'Strike' }),
  'one Bud': team(['pebbleback']),
  'five Buds': team(['pebbleback', 'coilbit', 'spriglet', 'whispermoth', 'tinwhisker']),
  'Rally': team(['kelpkeeper', 'chantfin', 'tinwhisker']),
  'Bulwark': team(['breakwater', 'pebbleback']),
  'Pierce': team(['voltrail', 'coilbit']),
  'Second Wind': team(['roothalo', 'latticelark']),
  'Last Gift': team(['whispermoth', 'mirrorgill']),
  'Avenge': team(['tinwhisker', 'chantfin', 'pebbleback']),
  'one Bud, Mend Tender': team(['pebbleback'], { ...tender, ability: 'Mend' }),
}
for (const [name, entry] of Object.entries(NAMED)) for (const unit of [...entry.buds, entry.commander]) assert.ok(unit.attack <= 100 && unit.health >= 1, name)

const pp = (value: number, digits = 2) => value.toFixed(digits)
function stats(left: number, right: number, n: number) {
  const bias = (left - right) / n
  return { bias: 100 * bias, se: 100 * Math.sqrt(((left + right) / n - bias ** 2) / n) }
}
type Mode = 'real' | 'local-real' | 'complement' | 'mulberry'
function mirrorRun(t: BattleTeam, families: string[], mode: Mode) {
  let left = 0, right = 0, n = 0, draws = 0
  for (const [familyIndex, family] of families.entries()) for (let seed = 0; seed < SEEDS; seed += 1) {
    const id = `${family}-${seed}`
    const winner = mode === 'real' ? resolveBattle(t, structuredClone(t), id).winner
      : resolveLocal(t, structuredClone(t), mode === 'local-real' ? realDraw(id) : mode === 'complement' ? complementDraw(id) : mulberry(familyIndex * 1_000_003 + seed + 1)).winner
    if (winner === 'left') left += 1; else if (winner === 'right') right += 1; else draws += 1
    n += 1
  }
  return { left, right, draws, n }
}

const families = Array.from({ length: FAMILIES }, (_, i) => i === 0 ? 'c05-base' : `fam${i}`)
console.log(`seeds per family ${SEEDS}, families ${FAMILIES}\n`)

console.log('== 1. Reproduce: production resolver, mirror bias = (left wins - right wins) / battles, in pp')
for (const [name, t] of Object.entries(NAMED)) {
  const one = mirrorRun(t, ['c05-base'], 'real')
  const first = stats(one.left, one.right, one.n)
  const perFamily: number[] = []
  let L = 0, R = 0, N = 0
  for (const family of families) { const r = mirrorRun(t, [family], 'real'); perFamily.push(stats(r.left, r.right, r.n).bias); L += r.left; R += r.right; N += r.n }
  const pooled = stats(L, R, N)
  const mean = perFamily.reduce((a, b) => a + b, 0) / perFamily.length
  const sd = Math.sqrt(perFamily.reduce((a, b) => a + (b - mean) ** 2, 0) / (perFamily.length - 1))
  console.log(`${name.padEnd(24)} c05-base ${pp(first.bias).padStart(6)} (se ${pp(first.se)}) | pooled ${pp(pooled.bias).padStart(6)} (se ${pp(pooled.se)}, n=${N}) | across-family sd ${pp(sd)}, negative in ${perFamily.filter((b) => b < 0).length}/${perFamily.length}`)
}

console.log('\n== 2. Teams on the SAME seeds share their sampling noise (correlation of per-family bias)')
{
  const sample = ['one Bud', 'five Buds', 'Bulwark', 'Last Gift']
  const rows = families.map((family) => sample.map((name) => { const r = mirrorRun(NAMED[name], [family], 'real'); return stats(r.left, r.right, r.n).bias }))
  const corr = (a: number, b: number) => { const x = rows.map((r) => r[a]), y = rows.map((r) => r[b]); const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length; return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / Math.sqrt(x.reduce((s, v) => s + (v - mx) ** 2, 0) * y.reduce((s, v) => s + (v - my) ** 2, 0)) }
  for (let a = 0; a < sample.length; a += 1) for (let b = a + 1; b < sample.length; b += 1) console.log(`corr(${sample[a]}, ${sample[b]}) = ${pp(corr(a, b))}`)
}

console.log('\n== 3. Ablation: local copy with a swappable draw source, pooled over all families')
for (const name of ['one Bud', 'five Buds', 'Last Gift', 'Second Wind']) {
  const t = NAMED[name]
  const real = mirrorRun(t, families, 'real'), local = mirrorRun(t, families, 'local-real'), comp = mirrorRun(t, families, 'complement'), alt = mirrorRun(t, families, 'mulberry')
  const f = (r: typeof real) => { const s = stats(r.left, r.right, r.n); return `${pp(s.bias).padStart(6)} (se ${pp(s.se)})` }
  console.log(`${name.padEnd(12)} production ${f(real)} | local copy ${f(local)} | draws COMPLEMENTED ${f(comp)} | unrelated PRNG ${f(alt)}`)
  assert.equal(local.left, real.left); assert.equal(local.right, real.right) // the local copy is faithful
  assert.equal(local.left, comp.right); assert.equal(local.right, comp.left) // complementing every draw swaps the sides exactly
}

console.log('\n== 4. Exact symmetry on random legal matchups, and the cost of changing the draw stream')
const species = Object.keys(SPECIES)
let state = 12345
const rnd = (max: number) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return (state >>> 8) % max }
const techniques = [undefined, 'Guard', 'Strike', 'Mend'] as const
const randomTeam = (): BattleTeam => {
  const count = rnd(6)
  const commander: BattleUnit = { id: TENDER_ID, name: 'Tender', attack: 4 + rnd(11), health: 16 + rnd(15), ability: techniques[rnd(4)], technique: techniques[rnd(4)] }
  return { buds: Array.from({ length: count }, (_, i) => ({ ...bud(species[rnd(species.length)], rnd(6), rnd(10)), id: `bud-${i}` })), commander }
}
let swapViolations = 0, changed = 0, drawCap = 0
for (let i = 0; i < MATCHUPS; i += 1) {
  const a = randomTeam(), b = randomTeam(), seed = `m-${i}`
  const direct = resolveLocal(a, b, realDraw(seed))
  const flipped = resolveLocal(b, a, complementDraw(seed))
  const expected = direct.winner === 'draw' ? 'draw' : direct.winner === 'left' ? 'right' : 'left'
  if (flipped.winner !== expected || flipped.rounds !== direct.rounds) swapViolations += 1
  drawCap += Number(direct.winner === 'draw')
  changed += Number(resolveLocal(a, b, mulberry(i + 1)).winner !== direct.winner)
  assert.equal(resolveBattle(a, b, seed).winner, direct.winner)
}
console.log(`swap sides + complement draws mirrors the result: ${MATCHUPS - swapViolations}/${MATCHUPS} (round-cap draws: ${drawCap})`)
console.log(`winner changes if the draw stream were replaced by another fair stream: ${changed}/${MATCHUPS} (${pp(changed / MATCHUPS * 100, 1)}%)`)
