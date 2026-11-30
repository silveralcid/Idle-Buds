# Content-longevity pacing probe (2026-11-29)

**Status:** local simulation evidence. This is not human evidence. Source: `main` at `1b2fd88` (the rules are unchanged on the audit branch). Environment: Linux container, Node 22.23.5, installed with `npm ci --ignore-scripts --engine-strict=false`. The project normally requires Node 24.22.3. The same environment reproduced the recorded onboarding baseline exactly (29 s median, 58 s p90, 87 s max), which supports comparability. Historical interpretation: the [gameplay roadmap](../plans/active/gameplay-roadmap.md). Current execution is routed through [Next milestone](../project/NEXT-MILESTONE.md). This Node-22 evidence is not qualification on the required Node-24 runtime.

**Reconciliation (2026-11-30):** the historical measurements and scratch diffs below are retained. Arithmetic, prototype scope and evidence limits are corrected explicitly; this reconciliation did not rerun the simulations or make the prototypes production-ready.

## Question

How long does this scripted active policy take to unlock three zones and collect all 15 species? This measures the zone-and-collection journey, not completion of gear, breeding, market, social or ranked play.

## Method

The scratch probe below drives the real `createPlayer` / `applyCommand` / `advance` rules. It checks in every 30 simulated seconds and never reads RNG or hidden genetics. Its policy:

1. Target the lowest unlocked zone that still has uncaught species.
2. Set the capture filter to "new species only" with that zone's kit tier.
3. Recursively craft or gather the kit chain. Battles supply Portal Dust; it trains a skill when a node or recipe is level-gated.
4. Put each caught Bud on its best gathering node, one per skill.

It never equips gear, sets a formation, breeds or uses food. It is therefore a **crude, slower-than-optimal** player. Human reading and navigation time is not modelled.

## Results (3 seeds)

| Milestone | greedy-0 | greedy-1 | greedy-2 |
| --- | --- | --- | --- |
| First catch | 2:00 | 2:00 | 2:00 |
| Glassreach unlocked | 2:30 | 2:30 | 2:30 |
| All 5 Earth species | 8:30 | 12:00 | 10:00 |
| Hollowtide unlocked | 18:30 | 19:00 | 23:00 |
| All 6 Glassreach species (incl. Rare Beaconorb) | 30:00 | 34:00 | 52:00 |
| **All 15 species** | **1:31:30** | **1:30:30** | **1:42:00** |
| Battles won / fought | 59 / 101 | 76 / 119 | 160 / 162 |
| Highest skill level at completion | Melee 15 | Melee 16 | Melee 22 |

At completion every production skill is level 5–8. All gates are passed, and the remaining 91–94 levels of each track unlock nothing. Hollowtide is the only place the ungeared, formation-less Tender lost a meaningful share of battles. That shows *some* PvE difficulty exists there, but a player who equips gear erases it (see G3 in the roadmap).

## Interpretation

- The design target of "first Bud within approximately five minutes" is met with margin.
- The entire MVP collection and zone journey takes about **1.5–1.7 hours of active play** for a naive policy. A human optimizing with gear and Bud workers is plausibly faster, while UI reading time pushes the other way. Unmeasured.
- Zone access uses OR conditions (`unlockEligibleZones`): production level 3 or 5 in *any* skill unlocks the next portal. Mining alone opens Glassreach in about one minute and Hollowtide in about 3.5 minutes (an earlier probe variant that only mined). The portal journey is not a goal, and the combat-win requirement is irrelevant.
- All node, recipe and zone gates have been passed when the collection finishes. Other activities were not exercised by this policy. The short collection journey and measured production/sink imbalance motivate investigating longer-lived goals; they do not establish that every remaining activity lacks value.

## Limits

This uses one naive policy and three seeds. There is no market, no breeding and no human time. Results bound the content *volume*; they do not measure fun. Rerun after the WP2/WP3 retunes as the before/after comparison.

## WP2 prototype: requirement respread (data only)

This is a scratch worktree only; the repository is unchanged. The probe policy was fixed first: with nothing left to catch, it now battles in the highest unlocked zone so that wins count toward the next portal. The baseline results above were unchanged by that fix (1:30–1:32 on seeds 0–1). Then the requirement levels in `src/data/catalog.ts` were respread. Items, durations, XP values and the OR access rule are unchanged.

| Content | Shipped level | Prototype level |
| --- | --- | --- |
| Glassreach nodes | 3 | 10 |
| Hollowtide nodes | 5 | 22 |
| Prism kit, Mirror Stew, Prism Compound | 3 | 10 |
| Tide kit, Tide Stew, Tide Compound | 5 | 22 |
| Fiber Vest | 1 | 2 |
| Bolt Slinger | 1 | 3 |
| Brood Tonic | 2 | 6 |
| Portal Tuner | 2 | 8 |
| Prism Vest | 3 | 12 |
| Tide Resonator | 5 | 25 |
| Glassreach access | production 3 / 5 wins | production 10 / 40 wins |
| Hollowtide access | production 5 / 10 wins | production 22 / 250 wins |

| Milestone (active, naive policy) | Shipped | Prototype greedy-0 | greedy-1 | greedy-2 |
| --- | --- | --- | --- | --- |
| First catch | 2 min | 2 min | 2 min | 2 min |
| Glassreach | 2–3 min | 13 min | 12 min | 12 min |
| Hollowtide | 18–23 min | 124 min | 124 min | 126 min |
| All 15 species | 1.5–1.7 h | **11.2 h** | **11.7 h** | **11.5 h** |
| PvE wins / battles | — | 307/307 | 340/340 | 304/304 |

The shipped onboarding experiment (`node tools/experiments.ts`) is **unchanged** on the prototype: 100/100 runs, 29 s median, 58 s p90, 87 s max.

Skill levels at completion are 18–32, so levels about 33–99 still unlock nothing. Make that the next respread step once the owner confirms the target journey length. 100% PvE wins confirms G9 (static PvE).

**Five unit tests encode the old thresholds and must be updated with the retune.** They fail against the prototype; none of them indicates a defect:
- `tests/unit/experience-rules.test.ts`:
  - "replaces unfinished work immediately…" expects `Mining level 3`;
  - "automatically unlocks qualifying areas…";
  - "lets Tender battle repeatedly…" (fixture XP too low for level 10);
  - "version one migration … preserves … progress" (the v1 fixture's zones are derived from XP; decide whether migrated saves keep access, and the bible says zone access is permanent).
- `tests/unit/progression-breeding.test.ts`: "permanently unlocks a portal through either skill mastery or victories".

The other 70 unit tests pass. The integration, e2e and lab fixtures (`tools/fixtures.ts`) were not run against the prototype; progressed fixtures may need more XP to reach the new gates.

```diff
diff --git a/src/data/catalog.ts b/src/data/catalog.ts
index c8c2a8d..ef358b1 100644
--- a/src/data/catalog.ts
+++ b/src/data/catalog.ts
@@ -62,15 +62,15 @@ export const NODES: Readonly<Record<string, NodeDefinition>> = {
   'earth-fiber': { name: 'City Brambles', zoneId: 'earth', skill: 'Woodcutting', itemId: 'fiber', level: 1, durationMs: 5_000, xp: 8 },
   'earth-minnow': { name: 'Copper Creek', zoneId: 'earth', skill: 'Fishing', itemId: 'minnow', level: 1, durationMs: 5_000, xp: 8 },
   'earth-greens': { name: 'Sun Gardens', zoneId: 'earth', skill: 'Farming', itemId: 'greens', level: 1, durationMs: 5_000, xp: 8 },
-  'glass-quartz': { name: 'Prism Ledges', zoneId: 'glassreach', skill: 'Mining', itemId: 'quartz', level: 3, durationMs: 6_000, xp: 14 },
-  'glass-resin': { name: 'Mirror Grove', zoneId: 'glassreach', skill: 'Woodcutting', itemId: 'resin', level: 3, durationMs: 6_000, xp: 14 },
-  'glass-skater': { name: 'Shallow Mirrors', zoneId: 'glassreach', skill: 'Fishing', itemId: 'skater', level: 3, durationMs: 6_000, xp: 14 },
-  'glass-bloom': { name: 'Refraction Beds', zoneId: 'glassreach', skill: 'Farming', itemId: 'mirror-bloom', level: 3, durationMs: 6_000, xp: 14 },
+  'glass-quartz': { name: 'Prism Ledges', zoneId: 'glassreach', skill: 'Mining', itemId: 'quartz', level: 10, durationMs: 6_000, xp: 14 },
+  'glass-resin': { name: 'Mirror Grove', zoneId: 'glassreach', skill: 'Woodcutting', itemId: 'resin', level: 10, durationMs: 6_000, xp: 14 },
+  'glass-skater': { name: 'Shallow Mirrors', zoneId: 'glassreach', skill: 'Fishing', itemId: 'skater', level: 10, durationMs: 6_000, xp: 14 },
+  'glass-bloom': { name: 'Refraction Beds', zoneId: 'glassreach', skill: 'Farming', itemId: 'mirror-bloom', level: 10, durationMs: 6_000, xp: 14 },
   'glass-scrap': { name: 'Broken Transit', zoneId: 'glassreach', skill: 'Mining', itemId: 'scrap', level: 1, durationMs: 5_000, xp: 8 },
-  'tide-basalt': { name: 'Storm Cliffs', zoneId: 'hollowtide', skill: 'Mining', itemId: 'basalt', level: 5, durationMs: 8_000, xp: 22 },
-  'tide-wood': { name: 'Drift Banks', zoneId: 'hollowtide', skill: 'Woodcutting', itemId: 'driftwood', level: 5, durationMs: 8_000, xp: 22 },
-  'tide-eel': { name: 'Lantern Shoal', zoneId: 'hollowtide', skill: 'Fishing', itemId: 'eel', level: 5, durationMs: 8_000, xp: 22 },
-  'tide-kelp': { name: 'Kelp Gardens', zoneId: 'hollowtide', skill: 'Farming', itemId: 'tide-kelp', level: 5, durationMs: 8_000, xp: 22 },
+  'tide-basalt': { name: 'Storm Cliffs', zoneId: 'hollowtide', skill: 'Mining', itemId: 'basalt', level: 22, durationMs: 8_000, xp: 22 },
+  'tide-wood': { name: 'Drift Banks', zoneId: 'hollowtide', skill: 'Woodcutting', itemId: 'driftwood', level: 22, durationMs: 8_000, xp: 22 },
+  'tide-eel': { name: 'Lantern Shoal', zoneId: 'hollowtide', skill: 'Fishing', itemId: 'eel', level: 22, durationMs: 8_000, xp: 22 },
+  'tide-kelp': { name: 'Kelp Gardens', zoneId: 'hollowtide', skill: 'Farming', itemId: 'tide-kelp', level: 22, durationMs: 8_000, xp: 22 },
   'tide-greens': { name: 'Ferry Planters', zoneId: 'hollowtide', skill: 'Farming', itemId: 'greens', level: 1, durationMs: 6_000, xp: 8 },
 }

@@ -87,21 +87,21 @@ export interface Recipe {

 export const RECIPES: Readonly<Record<string, Recipe>> = {
   'capture-kit': { name: 'Capture Kit', skill: 'Crafting', level: 1, durationMs: 5_000, xp: 12, inputs: { scrap: 3 }, output: { itemId: 'capture-kit', quantity: 1 } },
-  'prism-kit': { name: 'Prism Capture Kit', skill: 'Crafting', level: 3, durationMs: 6_000, xp: 17, inputs: { 'capture-kit': 1, quartz: 1, 'portal-compound': 1 }, output: { itemId: 'prism-kit', quantity: 1 } },
-  'tide-kit': { name: 'Tide Capture Kit', skill: 'Crafting', level: 5, durationMs: 8_000, xp: 26, inputs: { 'prism-kit': 1, basalt: 1, 'tide-compound': 1 }, output: { itemId: 'tide-kit', quantity: 1 } },
+  'prism-kit': { name: 'Prism Capture Kit', skill: 'Crafting', level: 10, durationMs: 6_000, xp: 17, inputs: { 'capture-kit': 1, quartz: 1, 'portal-compound': 1 }, output: { itemId: 'prism-kit', quantity: 1 } },
+  'tide-kit': { name: 'Tide Capture Kit', skill: 'Crafting', level: 22, durationMs: 8_000, xp: 26, inputs: { 'prism-kit': 1, basalt: 1, 'tide-compound': 1 }, output: { itemId: 'tide-kit', quantity: 1 } },
   'trail-stew': { name: 'Trail Stew', skill: 'Cooking', level: 1, durationMs: 5_000, xp: 12, inputs: { minnow: 1, greens: 1 }, output: { itemId: 'trail-stew', quantity: 1 } },
-  'mirror-stew': { name: 'Mirror Stew', skill: 'Cooking', level: 3, durationMs: 6_000, xp: 17, inputs: { 'trail-stew': 1, skater: 1, 'mirror-bloom': 1 }, output: { itemId: 'mirror-stew', quantity: 1 } },
-  'tide-stew': { name: 'Tide Stew', skill: 'Cooking', level: 5, durationMs: 8_000, xp: 26, inputs: { 'mirror-stew': 1, eel: 1, 'tide-kelp': 1 }, output: { itemId: 'tide-stew', quantity: 1 } },
+  'mirror-stew': { name: 'Mirror Stew', skill: 'Cooking', level: 10, durationMs: 6_000, xp: 17, inputs: { 'trail-stew': 1, skater: 1, 'mirror-bloom': 1 }, output: { itemId: 'mirror-stew', quantity: 1 } },
+  'tide-stew': { name: 'Tide Stew', skill: 'Cooking', level: 22, durationMs: 8_000, xp: 26, inputs: { 'mirror-stew': 1, eel: 1, 'tide-kelp': 1 }, output: { itemId: 'tide-stew', quantity: 1 } },
   'portal-compound': { name: 'Portal Compound', skill: 'Synthesis', level: 1, durationMs: 5_000, xp: 12, inputs: { 'portal-dust': 1, greens: 1 }, output: { itemId: 'portal-compound', quantity: 1 } },
-  'prism-compound': { name: 'Prism Compound', skill: 'Synthesis', level: 3, durationMs: 6_000, xp: 17, inputs: { 'portal-compound': 1, resin: 1, 'mirror-bloom': 1 }, output: { itemId: 'prism-compound', quantity: 1 } },
-  'tide-compound': { name: 'Tide Compound', skill: 'Synthesis', level: 5, durationMs: 8_000, xp: 26, inputs: { 'prism-compound': 1, driftwood: 1, eel: 1 }, output: { itemId: 'tide-compound', quantity: 1 } },
-  'brood-tonic': { name: 'Brood Tonic', skill: 'Synthesis', level: 2, durationMs: 7_000, xp: 15, inputs: { 'portal-compound': 1, greens: 2 }, output: { itemId: 'brood-tonic', quantity: 1 } },
+  'prism-compound': { name: 'Prism Compound', skill: 'Synthesis', level: 10, durationMs: 6_000, xp: 17, inputs: { 'portal-compound': 1, resin: 1, 'mirror-bloom': 1 }, output: { itemId: 'prism-compound', quantity: 1 } },
+  'tide-compound': { name: 'Tide Compound', skill: 'Synthesis', level: 22, durationMs: 8_000, xp: 26, inputs: { 'prism-compound': 1, driftwood: 1, eel: 1 }, output: { itemId: 'tide-compound', quantity: 1 } },
+  'brood-tonic': { name: 'Brood Tonic', skill: 'Synthesis', level: 6, durationMs: 7_000, xp: 15, inputs: { 'portal-compound': 1, greens: 2 }, output: { itemId: 'brood-tonic', quantity: 1 } },
   'scrap-blade': { name: 'Scrap Blade', skill: 'Crafting', level: 1, durationMs: 7_000, xp: 14, inputs: { scrap: 4, fiber: 1 }, output: { gearId: 'scrap-blade' } },
-  'bolt-slinger': { name: 'Bolt Slinger', skill: 'Crafting', level: 1, durationMs: 7_000, xp: 14, inputs: { scrap: 3, fiber: 2 }, output: { gearId: 'bolt-slinger' } },
-  'portal-tuner': { name: 'Portal Tuner', skill: 'Crafting', level: 2, durationMs: 7_000, xp: 15, inputs: { scrap: 2, fiber: 2, 'portal-compound': 1 }, output: { gearId: 'portal-tuner' } },
-  'fiber-vest': { name: 'Fiber Vest', skill: 'Crafting', level: 1, durationMs: 7_000, xp: 14, inputs: { fiber: 3, scrap: 1 }, output: { gearId: 'fiber-vest' } },
-  'prism-vest': { name: 'Prism Vest', skill: 'Crafting', level: 3, durationMs: 7_000, xp: 19, inputs: { quartz: 2, fiber: 3, 'portal-compound': 1 }, output: { gearId: 'prism-vest' } },
-  'tide-resonator': { name: 'Tide Resonator', skill: 'Crafting', level: 5, durationMs: 9_000, xp: 28, inputs: { basalt: 2, driftwood: 2, 'tide-compound': 1, scrap: 3 }, output: { gearId: 'tide-resonator' }, discovery: 'tide-resonator' },
+  'bolt-slinger': { name: 'Bolt Slinger', skill: 'Crafting', level: 3, durationMs: 7_000, xp: 14, inputs: { scrap: 3, fiber: 2 }, output: { gearId: 'bolt-slinger' } },
+  'portal-tuner': { name: 'Portal Tuner', skill: 'Crafting', level: 8, durationMs: 7_000, xp: 15, inputs: { scrap: 2, fiber: 2, 'portal-compound': 1 }, output: { gearId: 'portal-tuner' } },
+  'fiber-vest': { name: 'Fiber Vest', skill: 'Crafting', level: 2, durationMs: 7_000, xp: 14, inputs: { fiber: 3, scrap: 1 }, output: { gearId: 'fiber-vest' } },
+  'prism-vest': { name: 'Prism Vest', skill: 'Crafting', level: 12, durationMs: 7_000, xp: 19, inputs: { quartz: 2, fiber: 3, 'portal-compound': 1 }, output: { gearId: 'prism-vest' } },
+  'tide-resonator': { name: 'Tide Resonator', skill: 'Crafting', level: 25, durationMs: 9_000, xp: 28, inputs: { basalt: 2, driftwood: 2, 'tide-compound': 1, scrap: 3 }, output: { gearId: 'tide-resonator' }, discovery: 'tide-resonator' },
 }

 export interface GearDefinition {
@@ -168,12 +168,12 @@ export const ZONES: Readonly<Record<ZoneId, Zone>> = {
   glassreach: {
     name: 'Glassreach', tier: 2, description: 'Bright pools and crystalline forests beyond the first portal.', durationMs: 16_000,
     encounters: { coilbit: 10, shardram: 28, sparkshrew: 24, latticelark: 17, mirrorgill: 17, beaconorb: 4 },
-    access: { previous: 'earth', wins: 5, productionLevel: 3 },
+    access: { previous: 'earth', wins: 40, productionLevel: 10 },
   },
   hollowtide: {
     name: 'Hollowtide', tier: 3, description: 'Shifting coasts lit by the creatures beneath the waves.', durationMs: 20_000,
     encounters: { mirrorgill: 10, breakwater: 24, voltrail: 18, kelpkeeper: 27, chantfin: 17, roothalo: 4 },
-    access: { previous: 'glassreach', wins: 10, productionLevel: 5 },
+    access: { previous: 'glassreach', wins: 250, productionLevel: 22 },
   },
 }

```

## Combined prototype: WP2 + WP3 penalties + WP2b hybrid curve (g = 1.05)

This adds to the WP2 worktree the WP3 capture penalties listed in the roadmap and the curve change below. Everything is scratch-only. The 20.9 h result therefore belongs to **WP2 + WP3 + WP2b** on seeds 0–1, not to WP2 + WP2b alone. The separate WP3 comparison suggests a small pacing effect, but the exact two-package result was not measured. A level-preserving save migration was **not prototyped**.

| Measure | Shipped | Combined prototype |
| --- | --- | --- |
| Onboarding (`node tools/experiments.ts`) | 29 s / 58 s / 87 s, 100/100 | **identical** |
| Lab casual policy, 24 h: Tender XP → level | 138,240 → **99** | 138,240 → **50** |
| Lab casual policy, 24 h: Bud level (about 110k XP each) | 99 | **45–47** |
| Lab battler policy, 24 h | 7,200/7,200 wins, 97 catches | unchanged (Earth only; PvE still static, G9) |
| Greedy active probe: Glassreach | 2–3 min | 12–13 min |
| Greedy active probe: Hollowtide | 18–23 min | 126–128 min |
| Greedy active probe: all 15 species | 1.5–1.7 h | **20.9 h** (seeds 0–1) |

**Arithmetic correction (2026-11-30):** the earlier statement that a Bud reaches only level 95 at 10,000,000 XP was incorrect. The displayed formula gives level-99 thresholds of `floor(8 × 98 × 99 × 1.05^89) = 5,967,588` Tender XP and `floor(10 × 98 × 99 × 1.05^89) = 7,459,485` Bud XP. Both tracks reach 99 at the proposed 10,000,000 cap. These thresholds were independently recalculated; they are not a new gameplay run. The reported early onboarding result remains unchanged, but a longer numerical journey does not establish meaningful goals or human enjoyment. Current pacing targets and approval come from the current execution owners, not this historical prototype.

```diff
diff --git a/src/game/progression.ts b/src/game/progression.ts
index 765d8db..f3adc20 100644
--- a/src/game/progression.ts
+++ b/src/game/progression.ts
@@ -2,12 +2,12 @@ import { PRODUCTION_SKILLS, ZONES } from '../data/catalog.ts'
 import { MAX_COINS, requireRule } from './limits.ts'
 import type { GameState, Gear, PlayerView, Skill, ZoneId } from './types.ts'

-export const MAX_XP = 1_000_000
+export const MAX_XP = 10_000_000
 const BASE_STORAGE = 24

 function levelForTrack(xp: number, factor: number): number {
   let level = 1
-  while (level < 99 && xp >= factor * level * (level + 1)) level += 1
+  while (level < 99 && xp >= Math.floor(factor * level * (level + 1) * 1.05 ** Math.max(0, level + 1 - 10))) level += 1
   return level
 }

```

### Test impact of the combined prototype (WP2 + WP3 + WP2b)

The combined diff was applied to a separate worktree and run as a non-root user against a real disposable PostgreSQL 18.7, on Node 22. Browser runs used the container's Chromium via `PLAYWRIGHT_EXECUTABLE_PATH`.

| Suite | Result | Failures |
| --- | --- | --- |
| Unit and tools (`vitest run tests/unit tests/tools`) | 79/84 pass | The same 5 threshold tests listed above; the curve adds none |
| Integration (`node tools/test.mjs integration`) | 19/20 pass | `tests/integration/server.test.ts` › "keeps a rejected command receipt immutable after the player becomes eligible". It gathers 6 Scrap (48 XP, old Mining 3) and then expects a Glassreach node to start |
| Browser (`node tools/test.mjs browser`) | 20/22 pass | Only the two `lan.spec.ts` cases: "A private IPv4 interface is required". This is the known environment limit, unrelated to the change |

The recorded run has **6 old-threshold assertion failures**, plus **2 failed LAN browser cases** attributed to the documented environment limitation. The remaining listed cases passed on Node 22. This is a partial exploratory result, not a green suite or supported-runtime qualification. Any implementation must review the expected behavior behind those assertions, add migration coverage, and rerun the applicable checks on supported Node 24; it must not weaken tests merely to accept the prototype. LAN acceptance remains unverified by this run.

## Breeding probe

This probe measures generated offspring-to-target IVs with the shipped `rollGenetics`, using an idealized greedy selection policy over 200 runs. The historical results and interpretation are in roadmap G14. Run it with `node breed-probe.mjs <repoRoot>`.

**Gameplay limitation (clarified 2026-11-30):** it calls the genetics function directly and selects the two highest-IV-sum candidates without enforcing male/female eligibility, parent availability, collection or egg capacity, breeding commands, or incubation. Runtime breeding takes 90 s and incubation takes another 120 s; their overlap and legal parent-selection path are not simulated here. The 148-versus-230 median offspring result describes this genetics policy. Multiplying 148 by 90 s to claim a perfect playable Bud in 3.7 hours is unsupported. Greater inheritance can preserve already-good parental values even while slowing discovery of missing high values; the probe does not establish that the Tonic is universally worse.

```js
// Scratch: eggs needed for a greedy breeder to reach target IVs using the shipped rollGenetics.
const root = process.argv[2]
const { rollGenetics } = await import(`${root}/src/game/breeding.ts`)
const { SPECIES } = await import(`${root}/src/data/catalog.ts`)
const { sourceFor } = await import(`${root}/src/game/random.ts`)
const sp = SPECIES.spriglet
const sum = (b) => b.ivs.attack + b.ivs.health + b.ivs.gather + b.ivs.craft
for (const enhanced of [false, true]) {
  const res = { all10: [], sum36: [], atk10hp10: [] }
  for (let run = 0; run < 200; run++) {
    const r = sourceFor('breed', `${enhanced}-${run}`, 1)
    let pool = [rollGenetics(sp, r), rollGenetics(sp, r)]
    const hit = {}
    for (let egg = 1; egg <= 2000; egg++) {
      pool.sort((a, b) => sum(b) - sum(a)); const [p, q] = pool
      const child = rollGenetics(sp, r, { primary: { ivs: p.ivs, trait: p.trait }, secondary: { ivs: q.ivs, trait: q.trait }, enhanced })
      pool = [p, q, child]
      const c = child.ivs
      if (!hit.sum36 && sum(child) >= 36) hit.sum36 = egg
      if (!hit.atk10hp10 && c.attack === 10 && c.health === 10) hit.atk10hp10 = egg
      if (!hit.all10 && sum(child) === 40) { hit.all10 = egg; break }
    }
    for (const k of Object.keys(res)) res[k].push(hit[k] ?? 2000)
  }
  const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const p90 = (a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.9)]
  console.log(enhanced ? 'with Brood Tonic' : 'plain', Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { medianEggs: med(v), p90Eggs: p90(v) }])))
}
```

## Reproduction

Save the script outside the repository and run `node greedy.mjs <repoRoot> <seed> [horizonMs]` from any directory.

```js
// Scratch probe: a greedy "see everything" active player. Not repository code.
// Usage: node greedy.mjs <repoRoot> <seed>
const root = process.argv[2]
const seed = process.argv[3] ?? 'greedy-0'
const g = await import(`${root}/src/game/index.ts`)
const { SPECIES, ZONES, NODES, RECIPES } = await import(`${root}/src/data/catalog.ts`)
const { levelForXp } = await import(`${root}/src/game/progression.ts`)

let now = 0
let state = g.createPlayer('Greedy', now, seed)
const milestones = {}
const mark = (key) => { if (!(key in milestones)) milestones[key] = Math.round(now / 1000) }
const tryCmd = (command) => { try { state = g.applyCommand(state, command, now).state; return true } catch { return false } }
const inv = (id) => state.inventory[id] ?? 0
const zoneOrder = ['earth', 'glassreach', 'hollowtide']
const kitFor = { earth: 'capture-kit', glassreach: 'prism-kit', hollowtide: 'tide-kit' }
const STEP = 30_000
const HORIZON = Number(process.argv[4] ?? 6 * 3600_000)

while (now < HORIZON) {
  now += STEP
  state = g.advance(state, now).state
  for (const z of state.unlockedZones) mark(`unlock:${z}`)
  if (state.stats.catches > 0) mark('firstCatch')
  const owned = new Set(state.buds.map((b) => b.speciesId))
  for (const s of owned) mark(`species:${s}`)
  if (owned.size === Object.keys(SPECIES).length) { mark('allSpecies'); break }
  // Assign Buds to distinct production skills greedily (best node in their skill).
  const used = new Set()
  for (const bud of state.buds) {
    for (const skill of SPECIES[bud.speciesId].aptitudes) {
      if (used.has(skill) || !['Mining', 'Woodcutting', 'Fishing', 'Farming'].includes(skill)) continue
      const node = Object.entries(NODES).filter(([, n]) => n.skill === skill && state.unlockedZones.includes(n.zoneId) && levelForXp(state.xp[skill]) >= n.level)
        .sort((a, b) => b[1].level - a[1].level)[0]
      if (!node) continue
      const current = state.activities[bud.id]
      if (current?.order?.nodeId === node[0] && current.status === 'running') { used.add(skill); break }
      if (tryCmd({ type: 'startActivity', workerId: bud.id, order: { kind: 'gather', nodeId: node[0] } })) { used.add(skill); break }
    }
  }
  // Tender: target the highest unlocked zone with uncaught species; craft its kit chain when short.
  const zone = zoneOrder.filter((z) => state.unlockedZones.includes(z))
    .find((z) => Object.keys(ZONES[z].encounters).some((s) => !owned.has(s))) ?? 'earth'
  const kit = kitFor[zone]
  tryCmd({ type: 'setCaptureFilters', filters: [{ condition: 'new', itemId: kit }, { condition: 'any', itemId: 'skip' }] })
  const tender = state.activities.tender
  const busy = tender && tender.status === 'running'
  if (inv(kit) > 0) {
    if (!(busy && tender.order.kind === 'battle' && tender.order.zoneId === zone)) tryCmd({ type: 'startActivity', order: { kind: 'battle', zoneId: zone } })
    continue
  }
  if (busy && tender.order.kind === 'craft') continue
  const producers = Object.fromEntries(Object.entries(RECIPES).filter(([, r]) => r.output.itemId).map(([id, r]) => [r.output.itemId, id]))
  function obtain(item, qty, depth = 0) {
    if (depth > 8) return null
    const recipeId = producers[item]
    if (recipeId) {
      const r = RECIPES[recipeId]
      for (const [id, q] of Object.entries(r.inputs)) if (inv(id) < q) return obtain(id, q, depth + 1)
      if (levelForXp(state.xp[r.skill]) < r.level) {
        const lower = Object.entries(RECIPES).find(([, x]) => x.skill === r.skill && x.level === 1 && x.output.itemId)
        return lower ? obtain(lower[1].output.itemId, inv(lower[1].output.itemId) + 1, depth + 1) : null
      }
      return { kind: 'craft', recipeId, count: 1 }
    }
    if (item === 'portal-dust') return { kind: 'battle', zoneId: 'earth' }
    const node = Object.entries(NODES).find(([, n]) => n.itemId === item && state.unlockedZones.includes(n.zoneId) && levelForXp(state.xp[n.skill]) >= n.level)
    if (node) return { kind: 'gather', nodeId: node[0], count: Math.max(1, qty - inv(item)) }
    const target = Object.values(NODES).find((n) => n.itemId === item)
    const train = target && Object.entries(NODES).filter(([, n]) => n.skill === target.skill && state.unlockedZones.includes(n.zoneId) && levelForXp(state.xp[n.skill]) >= n.level)
      .sort((a, b) => b[1].level - a[1].level)[0]
    return train ? { kind: 'gather', nodeId: train[0], count: 5 } : null
  }
  const order = obtain(kit, 1)
  if (!order) continue
  if (busy && JSON.stringify(tender.order.kind === 'gather' ? { k: tender.order.nodeId } : tender.order.kind === 'battle' ? { b: tender.order.zoneId } : {}) === JSON.stringify(order.kind === 'gather' ? { k: order.nodeId } : order.kind === 'battle' ? { b: order.zoneId } : { c: 1 })) continue
  tryCmd({ type: 'startActivity', order })
}
const levels = Object.fromEntries(Object.entries(state.xp).map(([k, v]) => [k, levelForXp(v)]))
console.log(JSON.stringify({ seed, simulatedHours: +(now / 3600_000).toFixed(2), milestones, catches: state.stats.catches, battles: state.stats.battles, wins: state.stats.wins, coins: state.coins, levels }))
```
