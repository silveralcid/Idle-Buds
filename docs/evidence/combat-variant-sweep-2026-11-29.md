# Combat-rule variant sweep (2026-11-29)

**Status:** historical local simulation evidence for the WP1 proposal. This evidence did not authorize a rules change. Source: `main` at `1b2fd88`. Environment: Node 22.23.5 (see the [longevity probe](content-longevity-probe-2026-11-29.md) for the environment note), not supported-runtime Node-24 qualification. Historical interpretation is in [gameplay roadmap](../plans/active/gameplay-roadmap.md) WP1; current scope and execution are routed by [Next milestone](../project/NEXT-MILESTONE.md) and [authority](../design/AUTHORITY.md).

**Reconciliation (2026-11-30):** retain the reported measurements, corrected PvE history and scratch diff. The bounds below were clarified without rerunning the sweeps. Historical recommended/HOLD language records the November 29 proposal, not a competing current approval gate or completed implementation.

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
| First strike + affinity ×1.5 + aura 15%, Tender fights last at full stats | 41.5 | 0 | 26.6 | 37.7 | 70.7 | 22.5 | 54.2 |
| **First strike + affinity ×1.5 + aura 15%, Tender fights last at ½ stats (recommended)** | **35.7** | **0** | **18.0** | 34.7 | **56.1** | **51.3** | **57.6** |
| First strike + Tender commands (+15%) + affinity ×1.5 |  **31.5** | **0** | **18.6** | 36.5 | **48.2** | **64.4** | **58.5** |

Raising the round cap to 60 changed nothing; no battle hit the cap of 30.

## Findings

1. **Shipped outcomes are a pure function of the two teams.** The per-round coin flip (`random.quick()` in `battle.ts`) only reorders events, because both frontliners always deal damage before defeats are checked. Seed-varies is 0% in the measured sample. This establishes seed-independent outcomes for those teams; it does not show that deterministic combat has no strategic choices or that a player cannot find a replay informative.
2. **21% of sampled in-band battles are draws** caused by simultaneous knockouts. Whether that draw rate is unsatisfying requires play evidence; it is a concrete candidate for comparison.
3. **Concentration beats width in this sample.** At strength within 10%, the smaller formation wins 84%, and a Tender-heavy team beats a Bud-heavy one about 90% of the time. This suggests the linear strength proxy overrates wide teams in the generator and helps explain the fixed "Tender-led sweeps" baseline. It does not establish the marginal effect of adding or leveling a Bud along a legal player acquisition path.
4. Variance and affinity alone are weak levers: they move the affinity win rate to about 56% but leave concentration intact.
5. The full "Tender commands" package gives the numbers below, but it fails the early-PvE check that follows. The **recommended** variant keeps the Tender in the line at half stats; it gives 0 draws, 18% upsets, near-neutral width (56%), balanced Bud-heavy vs Tender-heavy (51%) and an affinity edge of 57.6%. The full package gives:
   - no draws;
   - about 19% upsets inside the band, so the favourite still usually wins;
   - width-neutral formations;
   - Bud investment rewarded (64%, not 100%);
   - a noticeable but non-dominant affinity edge (58.5%);
   - seeds mattering in about a third of sampled matchups. Increased suspense or fun is a hypothesis, not a simulation result.

   Three small, separable rule changes produce this.

## Constraints discovered

- **Wild PvE units are bare species base stats** (`wildUnit` in `encounters.ts`). Each zone has 1 unit in Earth and 2 in higher tiers. PvE difficulty never scales with the player, which explains the lab's 7,200/7,200 battler wins. A WP1 change must keep the first, Bud-less battle winnable. *Tender commands* should therefore apply only when the formation has at least one Bud; with no Buds, the Tender fights as today.
- `RULES_VERSION` must bump, and stored ranked defenses are keyed by rules version (`pvp_defenses.rules_version`). Old replays keep their version.
- The ranked strength proxy stays about as predictive under the package. Linear vs `Σ attack×health` accuracy is 81% vs 82%, so no matchmaking change is needed.

## Early PvE risk check (corrected)

A second scratch probe (`pve-check.mjs`) reuses the clone. It runs 1,000 battles per cell against the real zone encounter pools, with wild units at bare base stats as shipped, and starter Buds. *Correction:* the first version of this check also applied "Tender commands" to the wild side. Wild encounters reuse the `commander` slot for the target creature, so that version reported misleadingly safe numbers. The clone now applies commanding and the aura only to teams led by the Tender (`commander.id === 'tender'` with at least one Bud); the random-pair sweep above is unaffected because it reproduced identically.

Win % for formations of 1–2 Buds; 0 Buds is the solo Tender, unchanged in all variants:

| Zone / Tender | Buds | Shipped | Full "Tender commands" package | Tender fights last, full stats | **Tender fights last, ½ stats (recommended)** |
| --- | --- | --- | --- | --- | --- |
| Earth, level 1, no gear | 1 | 100 | **79.9** | 100 | **100** |
| Earth, level 1, no gear | 2 | 100 | 100 | 100 | **100** |
| Earth, level 10, +3/+4 gear | 1–2 | 100 | 100 | 100 | **100** |
| Glassreach, level 1, no gear | 1 | 99.1 | **22.7** | 98.7 | **46.1** |
| Glassreach, level 1, no gear | 2 | 100 | 82.0 | 100 | **92.2** |
| Glassreach, level 10, +3/+4 gear | 1 | 100 | **79.4** | 100 | **99.6** |
| Glassreach, level 10, +3/+4 gear | 2 | 100 | 99.8 | 100 | **100** |

**Conclusion:**
- Fully removing the Tender makes "add my first Bud" *weaker*: one Bud loses 20% of Earth patrols, so that package is **rejected**.
- Keeping the Tender in the line at half stats keeps Earth at 100%, and a geared Glassreach Tender at 99.6–100%.
- That variant still rewards Bud investment and width in the random-pair sweep (Bud-heavy 51%, width 56%).
- Its only weak case is an *ungeared level-1* Tender taking one Bud into Glassreach (46%). That state is rare under WP2, where Glassreach requires level 10 or 40 wins.
- The tested geared Earth and Glassreach cells have near-total success. This supports the static-PvE concern but does not prove all geared teams are invulnerable in every zone; Hollowtide is not covered by this table.

## WP1 prototype in the real resolver

The recommended variant (first strike, Tender in the line at ½ stats with a 15% aura when Buds are fielded, affinity ×1.5) was implemented in a separate scratch worktree: 18 lines in `src/game/battle.ts`, plus `RULES_VERSION` 1 → 2.
- **Parity:** the prototype's `resolveBattle` matched the clone's recommended variant on **3,000/3,000** random pairs, once the clone used the same rules-version random stream. This supports agreement on the sampled winners for the recorded scratch implementation. It is not exhaustive equivalence, acquisition-path balance, or production qualification.
- **Shipped experiments** (`node tools/experiments.ts`):
  - Onboarding is identical: 29 s / 58 s / 87 s, 100/100.
  - Ranked coverage is 50 / 49 / **0 draws**, against 39 / 41 / 19 shipped; minimum strength ratio is unchanged at 0.652.
- **The style fixtures stay one-sided.** With effects on, Tender-led beats Bud-led 100/0 and Hybrid 100/0, and Bud-led loses 0/100 to Hybrid. Lowering the reserve scale to 0.35 or 0.25 only moves Tender-led vs Bud-led to 93/7 and 84/16.
  - These fixtures pit three level-1, low-IV Buds against a Tender with a +5 weapon at "equal" linear strength. The weapon roughly doubles early Tender damage but counts only +10 toward the proxy.
  - The November retest also left them at 100/0 with the weapon capped at +3.
  - Treat these fixtures as a **gear-vs-fresh-Buds check, not a style-balance verdict**. Whether a geared veteran *should* beat three fresh Buds is a design question for the owner session.
- **Recorded test impact on Node 22:** integration 20/20 pass, and browser 20/22 pass (two LAN cases fail with the documented environment limitation). **Four unit tests** fail assertions for the replaced semantics and require behavior review with an approved change. These partial results are not a green full suite or Node-24 qualification:
  - `tests/unit/battle.test.ts` › "…handles shared defeat" — first strike removes simultaneous defeats;
  - `tests/unit/battle.test.ts` › "protects the commander behind its Buds…" — reserve stats are halved;
  - `tests/unit/battle.test.ts` › "terminates stalled fights…" — the expected draw is now decided;
  - `tests/unit/combat-playback.test.ts` › "…preserving shared attacks".

```diff
diff --git a/src/game/battle.ts b/src/game/battle.ts
index cb9efd4..1acaeb1 100644
--- a/src/game/battle.ts
+++ b/src/game/battle.ts
@@ -6,6 +6,11 @@ import type { BattleEvent, BattleResult, BattleTeam, BattleUnit, Bud, CombatSkil

 export const MAX_BATTLE_ROUNDS = 30
 const MAX_UNIT_STAT = 100
+/** Provisional WP1 tuning: the Tender fights last at reduced strength and supports Buds when any are fielded. */
+const RESERVE_SCALE = 0.5
+const COMMAND_AURA = 0.15
+const AFFINITY_MULTIPLIER = 1.5
+const STRONG_AGAINST: Readonly<Record<string, string>> = { Core: 'Surge', Surge: 'Bloom', Bloom: 'Echo', Echo: 'Core' }

 export function getLoadout(state: PlayerView): { weapon?: Gear; armor?: Gear; discipline: CombatSkill; support: boolean } {
   const weapon = state.equipment.find((gear) => gear.id === state.loadout.weapon)
@@ -73,8 +78,14 @@ export function resolveBattle(
         'Invalid battle stats.',
       )
       const tags = effects ? [unit.ability, unit.technique] : []
+      // Only a Tender-led team with Buds uses the reserve/aura rule. Wild teams reuse the commander slot for the target creature.
+      const led = team.commander.id === 'tender' && team.buds.length > 0
+      const reserve = led && unit === team.commander
+      const attack = reserve ? Math.max(1, Math.floor(unit.attack * RESERVE_SCALE))
+        : led ? Math.min(MAX_UNIT_STAT, unit.attack + Math.floor(team.commander.attack * COMMAND_AURA)) : unit.attack
+      const health = reserve ? Math.max(1, Math.floor(unit.health * RESERVE_SCALE)) : unit.health
       return {
-        ...unit, id: `${side}:${unit.id}`, hp: unit.health, entered: false,
+        ...unit, attack, health, id: `${side}:${unit.id}`, hp: health, entered: false,
         shield: tags.filter((tag) => tag === 'Guard').length,
         strike: tags.filter((tag) => tag === 'Strike').length,
         mend: tags.filter((tag) => tag === 'Mend').length,
@@ -96,12 +107,15 @@ export function resolveBattle(
       if (actor.shield) events.push({ type: 'ability', round, actor: actor.id, effect: 'Guard', amount: actor.shield, text: `${actor.name} braces for the first hit.` })
     }

-    // Both frontliners attack using their pre-hit stats, including on a shared defeat.
     const first = random.quick() < 0.5 ? 0 : 1
     for (const index of [first, 1 - first]) {
       const actor = actors[index]
       const target = actors[1 - index]
-      const damage = Math.max(0, actor.attack + actor.strike - target.shield)
+      // First strike: a frontliner defeated by the earlier hit this round does not counter.
+      if (actor.hp <= 0) continue
+      const advantaged = actor.affinity !== undefined && STRONG_AGAINST[actor.affinity] === target.affinity
+      const raw = actor.attack + actor.strike
+      const damage = Math.max(0, (advantaged ? Math.round(raw * AFFINITY_MULTIPLIER) : raw) - target.shield)
       if (actor.strike) events.push({ type: 'ability', round, actor: actor.id, effect: 'Strike', amount: actor.strike, text: `${actor.name} uses Strike.` })
       actor.strike = 0
       target.shield = 0
diff --git a/src/game/limits.ts b/src/game/limits.ts
index 77faa8d..1734e85 100644
--- a/src/game/limits.ts
+++ b/src/game/limits.ts
@@ -1,4 +1,4 @@
-export const RULES_VERSION = 1
+export const RULES_VERSION = 2
 export const SAVE_VERSION = 2
 export const MAX_COINS = 1_000_000_000
 export const MAX_BUDS = 100
```

## Limits

The main sweep uses one random-team generator rather than legal acquisition paths. The separate corrected PvE table covers the specified Earth and Glassreach cells, not comprehensive PvE. No human readability or enjoyment judgment is recorded for this candidate. The existing owner playtest that led to the Experience MVP is separate historical evidence. Before delivery, rerun the approved candidate on supported Node 24 with the shipped `npm run experiments` suite, targeted legal progression fixtures, relevant browser/replay checks and explicit reporting of unrun device coverage. Do not tune solely to these generator percentages or count environment-blocked cases as passes.

## Reproduction

`node combat-sweep.mjs <repoRoot> [pairs]` and `node pve-check.mjs <repoRoot>` (both saved outside the repository, in the same directory).

```js
// combat-sweep.mjs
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
  const commands = (team) => v.tenderFights === false && team.commander.id === 'tender' && team.buds.length > 0
  const mk = (team, side) => [...team.buds, ...(commands(team) ? [] : [team.commander])].map((u0) => { let u = u0
    const tags = [u.ability, u.technique]
    if (v.tenderScale && u.id === 'tender' && team.buds.length) u = { ...u, attack: Math.max(1, Math.floor(u.attack * v.tenderScale)), health: Math.max(1, Math.floor(u.health * v.tenderScale)) }
    return { ...u, id: `${side}:${u.id}`, hp: u.health, entered: false,
      shield: tags.filter((t) => t === 'Guard').length, strike: tags.filter((t) => t === 'Strike').length, mend: tags.filter((t) => t === 'Mend').length }
  })
  const teams = [mk(left, 'l'), mk(right, 'r')]
  const commanders = teams.map((t, i) => commands([left, right][i]) ? { mend: 0, id: `c${i}` } : t[t.length - 1])
  // Option: commander aura adds attack to every Bud instead of fighting.
  if (v.aura) for (const [i, team] of [left, right].entries()) if (team.commander.id === 'tender' && team.buds.length) for (const f of teams[i]) if (f.id !== `${i ? 'r' : 'l'}:tender`) f.attack += Math.floor(team.commander.attack * v.aura)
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
  'firstStrike+aura.15+aff×1.5 (Tender fights last)': { firstStrike: true, aura: 0.15, affinity: 1.5, affinityMode: 'mult' },
  'firstStrike+aura.15+aff×1.5+Tender½ last': { firstStrike: true, aura: 0.15, affinity: 1.5, affinityMode: 'mult', tenderScale: 0.5 },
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

```js
// pve-check.mjs
// Scratch: early PvE win rate by formation size, shipped vs WP1 variants (uses combat-sweep clone).
const root = process.argv[2]
const src = (await import('node:fs')).readFileSync(new URL('./combat-sweep.mjs', import.meta.url), 'utf8')
const resolveSrc = src.slice(src.indexOf('const BEATS'), src.indexOf('const ids ='))
const { SPECIES, ZONES } = await import(`${root}/src/data/catalog.ts`)
const { sourceFor } = await import(`${root}/src/game/random.ts`)
const resolve = new Function('sourceFor', resolveSrc + '; return resolve')(sourceFor)
const wild = (id, tag) => { const s = SPECIES[id]; return { id: tag, name: s.name, speciesId: id, attack: s.attack, health: s.health, affinity: s.affinity, ability: s.ability } }
const pick = (r, zone) => { const e = Object.entries(ZONES[zone].encounters); let x = r() * e.reduce((a, [, w]) => a + w, 0); for (const [id, w] of e) { if ((x -= w) < 0) return id } return e[0][0] }
const variants = { shipped: {}, 'WP1 package': { firstStrike: true, tenderFights: false, aura: 0.15, affinity: 1.5, affinityMode: 'mult' }, 'WP1, Tender also fights last': { firstStrike: true, aura: 0.15, affinity: 1.5, affinityMode: 'mult' }, 'WP1, Tender ½ fights last': { firstStrike: true, aura: 0.15, affinity: 1.5, affinityMode: 'mult', tenderScale: 0.5 } }
const zones = { earth: ['pebbleback', 'coilbit', 'spriglet'], glassreach: ['shardram', 'sparkshrew', 'latticelark'] }
for (const [zone, roster] of Object.entries(zones)) for (const tLevel of [1, 10]) {
  const row = {}
  for (const n of [0, 1, 2, 3]) for (const [vn, v] of Object.entries(variants)) {
    const r = sourceFor('pve', `${zone}${n}${tLevel}`, 1); let wins = 0
    for (let i = 0; i < 1000; i++) {
      const buds = roster.slice(0, n).map((id, k) => { const s = SPECIES[id]; const iv = Math.floor(r() * 11); const lv = tLevel === 1 ? 1 : 10
        return { id: `b${k}`, name: s.name, speciesId: id, affinity: s.affinity, attack: s.attack + Math.floor(iv / 5) + Math.floor(lv / 10), health: s.health + Math.floor(iv / 3) + Math.floor(lv / 5), ability: s.ability } })
      const commander = { id: 'tender', name: 'T', attack: 4 + (tLevel === 1 ? 0 : 3) + Math.floor(tLevel / 4), health: 16 + (tLevel === 1 ? 0 : 4) + Math.floor(tLevel / 2) }
      const enemy = { buds: ZONES[zone].tier > 1 ? [wild(pick(r, zone), 'escort')] : [], commander: wild(pick(r, zone), 'wild') }
      const vv = n === 0 ? { ...v, tenderFights: true } : v
      if (resolve({ buds, commander }, enemy, `pve${i}`, vv) === 'left') wins++
    }
    row[`${n} Buds | ${vn}`] = +(wins / 10).toFixed(1)
  }
  console.log(`\n${zone}, Tender level ${tLevel}${tLevel > 1 ? ' (+3 weapon, +4 armor)' : ' (no gear)'}:`); console.table(row)
}
```
