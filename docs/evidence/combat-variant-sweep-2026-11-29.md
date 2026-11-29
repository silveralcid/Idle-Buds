# Combat-rule variant sweep (2026-11-29)

**Status:** local simulation evidence for the owner's WP1 decision. This is not human evidence, and it does not authorize a rules change. Source: `main` at `1b2fd88`. Environment: Node 22.23.5 (see the [longevity probe](content-longevity-probe-2026-11-29.md) for the environment note). Conclusions are owned by the [gameplay roadmap](../plans/active/gameplay-roadmap.md) WP1.

## Question

Which smallest rule changes make combat a *choice*? The goals: Bud investment, team width and affinity should matter, outcomes should not be fully decided by matchmaking, and draws should be rare.

## Method

The probe uses a parametrized clone of `resolveBattle` (effects on). With all options off, it **matched the shipped resolver on 300/300 random battles**. It generates 4,000 random team pairs:
- 1–5 Buds of random species, with IVs 0–10, Bud level 1–40 and optional techniques;
- a Tender with level 1–40, weapon/armor bonus 0–5 and optional Strike.

Only pairs inside the shipped ranked band (strength ratio ≥ 0.65, `server/pvp.ts`) are kept: 2,482 pairs. Strength is `Σ 2·attack + health`. These are random, not acquisition-cost-balanced, teams.

Metrics:

| Metric | Meaning |
| --- | --- |
| seed-varies | Share of pairs whose winner changes across 5 seeds |
| draw | Share of battles ending in a draw |
| upset | Weaker team wins |
| close-upset | Weaker team wins, among pairs within 10% strength |
| fewer-Buds | Smaller formation wins at strength within 10% (50 = width-neutral) |
| Bud-heavy | Team with >60% of strength in Buds beats a Tender-heavy team at strength within 10% |
| lead-affinity | Win rate when the lead Bud has the cycle advantage (Core>Surge>Bloom>Echo>Core) |

## Results (%)

| Variant | seed-varies | draw | upset | close-upset | fewer-Buds | Bud-heavy | lead-affinity |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Shipped baseline** | **0** | **21.0** | 7.1 | 26.1 | **84.2** | **9.6** | 48.8 |
| Damage variance ±1 | 34.6 | 21.6 | 7.4 | 27.1 | 82.7 | 14.5 | 47.5 |
| Damage variance ±2 | 47.0 | 20.7 | 9.0 | 28.8 | 80.2 | 16.4 | 46.2 |
| Affinity +2 flat | 0 | 21.1 | 7.4 | 26.8 | 81.9 | 13.9 | 53.2 |
| Affinity ×1.5 | 0 | 21.4 | 7.9 | 27.7 | 81.1 | 14.4 | 55.9 |
| First strike (a unit KO'd by the first hit does not counter) | 42.2 | 0 | 26.7 | 38.4 | 78.7 | 19.4 | 47.6 |
| First strike + affinity ×1.5 | 42.5 | 0 | 27.2 | 37.8 | 75.6 | 20.0 | 53.0 |
| Tender commands (does not fight; +25% of its attack to every Bud) | 0 | 12.0 | 6.8 | 26.1 | 32.2 | 81.0 | 49.5 |
| Tender commands (+15%) | 0 | 9.2 | 7.8 | 27.0 | 34.7 | 86.0 | 50.6 |
| **First strike + Tender commands (+15%) + affinity ×1.5** | **31.5** | **0** | **18.6** | 36.5 | **48.2** | **64.4** | **58.5** |

Raising the round cap to 60 changed nothing; no battle hit the cap of 30.

## Findings

1. **Shipped outcomes are a pure function of the two teams.** The per-round coin flip (`random.quick()` in `battle.ts`) only reorders events, because both frontliners always deal damage before defeats are checked. Seed-varies is 0%. Replays and "watching" can never surprise.
2. **21% of in-band battles are draws** caused by simultaneous knockouts, which is an unsatisfying ranked result.
3. **Concentration beats width.** At equal strength, the smaller formation wins 84%, and a Tender-heavy team beats a Bud-heavy one about 90% of the time. Fielding and leveling more Buds is *anti-rewarded* in combat. The linear strength proxy overrates wide teams. This is the mechanism behind the "Tender-led sweeps" baseline.
4. Variance and affinity alone are weak levers: they move the affinity win rate to about 56% but leave concentration intact.
5. The combined package gives:
   - no draws;
   - about 19% upsets inside the band, so the favourite still usually wins;
   - width-neutral formations;
   - Bud investment rewarded (64%, not 100%);
   - a noticeable but non-dominant affinity edge (58.5%);
   - seeds mattering in about a third of matchups, which gives playback real suspense.

   Three small, separable rule changes produce this.

## Constraints discovered

- **Wild PvE units are bare species base stats** (`wildUnit` in `encounters.ts`). Each zone has 1 unit in Earth and 2 in higher tiers. PvE difficulty never scales with the player, which explains the lab's 7,200/7,200 battler wins. A WP1 change must keep the first, Bud-less battle winnable. *Tender commands* should therefore apply only when the formation has at least one Bud; with no Buds, the Tender fights as today.
- `RULES_VERSION` must bump, and stored ranked defenses are keyed by rules version (`pvp_defenses.rules_version`). Old replays keep their version.
- The ranked strength proxy stays about as predictive under the package. Linear vs `Σ attack×health` accuracy is 81% vs 82%, so no matchmaking change is needed.

## Early PvE risk check

A second scratch probe (`pve-check.mjs`) reuses this clone. It runs 1,000 battles per cell against the real zone encounter pools, with wild units at bare base stats as shipped, and formations of 0–3 level-1 or level-10 starter Buds. The question was whether "Tender commands" weakens a new player when the first Bud joins the formation.

| Zone / Tender | Formation | Shipped | WP1 package | WP1 with Tender still fighting last |
| --- | --- | --- | --- | --- |
| Earth, level 1, no gear | 0–3 Buds | 100% | 100% | 100% |
| Earth, level 10, +3/+4 gear | 0–3 Buds | 100% | 100% | 100% |
| Glassreach, level 1, no gear | 0 Buds | 3.6% | 50.8% | 50.8% |
| Glassreach, level 1, no gear | 1 Bud | 99.1% | **82.9%** | 98.7% |
| Glassreach, level 1, no gear | 2–3 Buds | 100% | 99.5–100% | 100% |
| Glassreach, level 10, +3/+4 gear | 0–3 Buds | 100% | 100% | 100% |

**Conclusion:**
- The WP1 package creates no onboarding risk, because Earth stays at 100%.
- Its only early dip is an ungeared level-1 Tender taking a single Bud into Glassreach.
- With the WP2 respread, Glassreach needs level 10 or 40 wins, so that case is rare.
- Every variant confirms G9: once lightly geared, PvE cannot be lost.

## Limits

These are random teams, not real acquisition paths. There is one formation generator, PvE is not covered, and no human has judged readability or fun. Re-measure with the shipped `npm run experiments` combat suite after implementation.

## Reproduction

`node combat-sweep.mjs <repoRoot> [pairs]` (script saved outside the repository).

```js
// Scratch probe: compare candidate combat-rule variants on random legal-ish teams.
// Usage: node combat-sweep.mjs <repoRoot> [pairs]
const root = process.argv[2]
const PAIRS = Number(process.argv[3] ?? 2000)
const { resolveBattle } = await import(`${root}/src/game/battle.ts`)
const { SPECIES } = await import(`${root}/src/data/catalog.ts`)
const { sourceFor } = await import(`${root}/src/game/random.ts`)

const BEATS = { Core: 'Surge', Surge: 'Bloom', Bloom: 'Echo', Echo: 'Core' }
const strength = (t) => [...t.buds, t.commander].reduce((s, u) => s + u.attack * 2 + u.health, 0)

// Parametrized clone of src/game/battle.ts resolveBattle (effects on). Baseline must match exactly.
function resolve(left, right, seed, v) {
  const random = sourceFor(seed, 'battle', 1)
  const vr = sourceFor(seed, 'variance', 1)
  const mk = (team, side) => [...team.buds, ...(v.tenderFights === false ? [] : [team.commander])].map((u) => {
    const tags = [u.ability, u.technique]
    return { ...u, id: `${side}:${u.id}`, hp: u.health, entered: false,
      shield: tags.filter((t) => t === 'Guard').length, strike: tags.filter((t) => t === 'Strike').length, mend: tags.filter((t) => t === 'Mend').length }
  })
  const teams = [mk(left, 'l'), mk(right, 'r')]
  const commanders = teams.map((t, i) => v.tenderFights === false ? { mend: 0, id: `c${i}` } : t[t.length - 1])
  // Option: commander aura adds attack to every Bud instead of fighting.
  if (v.tenderFights === false && v.aura) for (const [i, team] of [left, right].entries()) for (const f of teams[i]) f.attack += Math.floor(team.commander.attack * v.aura)
  let rounds = 0
  for (let round = 1; round <= (v.cap ?? 30); round++) {
    if (!teams[0].length || !teams[1].length) break
    rounds = round
    const actors = [teams[0][0], teams[1][0]]
    for (const a of actors) { if (!a.entered) a.entered = true }
    const first = random.quick() < 0.5 ? 0 : 1
    for (const i of [first, 1 - first]) {
      const a = actors[i], t = actors[1 - i]
      if (v.firstStrike && a.hp <= 0) continue
      let dmg = a.attack + a.strike
      if (v.affinity && a.affinity && t.affinity && BEATS[a.affinity] === t.affinity) dmg = v.affinityMode === 'mult' ? Math.round(dmg * v.affinity) : dmg + v.affinity
      if (v.variance) dmg += Math.floor(vr() * (2 * v.variance + 1)) - v.variance
      dmg = Math.max(0, dmg - t.shield)
      a.strike = 0; t.shield = 0; t.hp -= dmg
    }
    for (const i of [first, 1 - first]) {
      const a = actors[i]
      if (a.hp <= 0) { teams[i].shift(); continue }
      const c = commanders[i]
      const healer = a.mend > 0 ? a : c
      const same = a.affinity !== undefined && teams[i][1]?.affinity === a.affinity
      const heal = Math.min(a.health - a.hp, healer.mend * (same ? 3 : 2))
      if (heal > 0) { a.hp += heal; healer.mend = 0 }
    }
  }
  const rem = teams.map((t) => t.reduce((s, u) => s + u.hp, 0))
  if (v.trace) v.trace.capHit = rounds === (v.cap ?? 30) && teams[0].length && teams[1].length
  return rem[0] === rem[1] || (rem[0] > 0 && rem[1] > 0) ? 'draw' : rem[0] > rem[1] ? 'left' : 'right'
}

const ids = Object.keys(SPECIES)
function team(r, tag, budScale) {
  const n = 1 + Math.floor(r() * 5)
  const buds = Array.from({ length: n }, (_, k) => {
    const s = SPECIES[ids[Math.floor(r() * ids.length)]]
    const ivA = Math.floor(r() * 11), ivH = Math.floor(r() * 11), level = 1 + Math.floor(r() * 40)
    const sc = budScale ?? { a: 10, h: 5 }
    return { id: `${tag}${k}`, name: s.name, speciesId: s.id, affinity: s.affinity,
      attack: Math.min(100, s.attack + Math.floor(ivA / 5) + Math.floor(level / sc.a)), health: Math.min(100, s.health + Math.floor(ivH / 3) + Math.floor(level / sc.h)),
      ability: s.ability, technique: r() < 0.5 ? s.techniques[Math.floor(r() * s.techniques.length)] : undefined }
  })
  const lvl = 1 + Math.floor(r() * 40), vit = 1 + Math.floor(r() * 40)
  const commander = { id: 'tender', name: 'T', attack: 4 + Math.floor(r() * 6) + Math.floor(lvl / 4), health: 16 + Math.floor(r() * 6) + Math.floor(vit / 2), technique: r() < 0.5 ? 'Strike' : undefined }
  return { buds, commander }
}

const variants = {
  baseline: {},
  'variance±1': { variance: 1 },
  'variance±2': { variance: 2 },
  'affinity+2': { affinity: 2 },
  'affinity×1.5': { affinity: 1.5, affinityMode: 'mult' },
  'affinity×1.5+var±1': { affinity: 1.5, affinityMode: 'mult', variance: 1 },
  'tenderCommands(aura .25)': { tenderFights: false, aura: 0.25 },
  'firstStrike': { firstStrike: true },
  'firstStrike+aff×1.5': { firstStrike: true, affinity: 1.5, affinityMode: 'mult' },
  'firstStrike+tenderCommands(.15)+aff×1.5': { firstStrike: true, tenderFights: false, aura: 0.15, affinity: 1.5, affinityMode: 'mult' },
  'tenderCommands(aura .15)': { tenderFights: false, aura: 0.15 },
  'tenderCommands(aura .15)+aff×1.5+cap60': { tenderFights: false, aura: 0.15, affinity: 1.5, affinityMode: 'mult', cap: 60 },
  'tenderCommands+aff×1.5+var±1': { tenderFights: false, aura: 0.25, affinity: 1.5, affinityMode: 'mult', variance: 1 },
}

// Sanity: clone reproduces shipped resolver on baseline.
{
  const r = sourceFor('sweep', 'teams', 0); let mismatch = 0
  for (let i = 0; i < 300; i++) {
    const a = team(r, 'a'), b = team(r, 'b')
    if (resolve(a, b, `s${i}`, {}) !== resolveBattle(a, b, `s${i}`).winner) mismatch++
  }
  console.log('clone mismatches vs shipped (300):', mismatch)
}

const out = {}
for (const [name, v] of Object.entries(variants)) {
  const r = sourceFor('sweep', 'teams', 1)
  let seedVaries = 0, capHits = 0, fewerN = 0, fewerWins = 0, proxyRight = 0, proxyN = 0, linRight = 0, banded = 0, upsets = 0, close = 0, closeUpsets = 0, draws = 0, advPairs = 0, advWins = 0, budHeavyWins = 0, budHeavyN = 0
  for (let i = 0; i < PAIRS; i++) {
    const a = team(r, 'a'), b = team(r, 'b')
    const sa = strength(a), sb = strength(b)
    if (Math.min(sa, sb) / Math.max(sa, sb) < 0.65) continue
    banded++
    { const ws = new Set([0,1,2,3,4].map((k) => resolve(a, b, `q${i}-${k}`, v))); if (ws.size > 1) seedVaries++ }
    const tr = {}; const w = resolve(a, b, `p${i}`, { ...v, trace: tr }); if (tr.capHit) capHits++
    if (w !== 'draw' && sa !== sb) { const units = (t) => t.buds.length; const ab = (t) => [...t.buds, ...(v.tenderFights === false ? [] : [t.commander])].reduce((x, u) => x + u.attack * u.health, 0)
      proxyN++; if ((w === 'left') === (ab(a) > ab(b))) proxyRight++; if ((w === 'left') === (sa > sb)) linRight++
      if (Math.abs(sa - sb) / Math.max(sa, sb) < 0.1 && units(a) !== units(b)) { fewerN++; if ((w === 'left') === (units(a) < units(b))) fewerWins++ } }
    if (w === 'draw') { draws++; continue }
    const weakerWon = (w === 'left') === (sa < sb) && sa !== sb
    if (weakerWon) upsets++
    if (Math.min(sa, sb) / Math.max(sa, sb) >= 0.9) { close++; if (weakerWon) closeUpsets++ }
    // Affinity: does the lead Bud having advantage over the enemy lead matter?
    const la = a.buds[0].affinity, lb = b.buds[0].affinity
    if (BEATS[la] === lb && BEATS[lb] !== la) { advPairs++; if (w === 'left') advWins++ }
    // Bud relevance: share of team strength in Buds above 60% => "Bud-heavy" vs Tender-heavy
    const share = (t) => 1 - (t.commander.attack * 2 + t.commander.health) / strength(t)
    if ((share(a) > 0.6) !== (share(b) > 0.6) && Math.abs(sa - sb) / Math.max(sa, sb) < 0.1) {
      budHeavyN++; if ((w === 'left') === (share(a) > 0.6)) budHeavyWins++
    }
  }
  const pct = (x, n) => n ? +(100 * x / n).toFixed(1) : null
  out[name] = { seedVariesPct: pct(seedVaries, banded), fewerBudsWinPct: pct(fewerWins, fewerN), linearProxyAccPct: pct(linRight, proxyN), atkXhpProxyAccPct: pct(proxyRight, proxyN), banded, drawPct: pct(draws, banded), upsetPct: pct(upsets, banded), closeUpsetPct: pct(closeUpsets, close), leadAffinityAdvWinPct: pct(advWins, advPairs), budHeavyWinPctAtEqualStrength: pct(budHeavyWins, budHeavyN), budHeavyN }
}
console.table(out)
```
