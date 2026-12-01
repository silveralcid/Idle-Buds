# Evidence — Gear balance at equal acquisition budget (C05) — 2026-12-01

**Status:** EVALUATED. Methods M1–M5 were each declared before measuring, and none met its targets, so the current rules stay. M4/M5 follow the owner-delegated direction: stances over the same owned assets. Their code stays on branch `c05/stance-choice`. The method sections below were each committed before their measurement. **Kind:** TEST. **Executor:** Claude desktop session (Opus integration owner; Sonnet implementer). **Issue:** [C05 #45](https://github.com/silveralcid/Idle-Buds/issues/45). **Base:** `main` `42e6477` (battle rules v2, K2 abilities).

**References:**
- Melvor Idle: equipment is tiered, costs materials and levels, and is weighed against what the same time could otherwise buy.
- Super Auto Pets: team strength comes from creature composition, order and ability triggers. No avatar stat stick.

## Why the method changes

In C01 and C02, the proxy *Tender-led* fixture beat every Bud style under every rule tried. The proxy was a Tender with +5 weapon and +5 armor plus one tier-three Breakwater, against three tier-one Buds. Those fixtures equalize summed strength, not what each asset costs to obtain.

C05 builds each style from the same acquisition budget instead, measured in expected Tender-minutes of legal play.

## Fixture method (declared)

**1. Acquisition cost model.** It lives in `tools/acquisition-cost.ts`, a tools-only module. It reads `src/data` and the game's own helpers, so there is a single source.

| Asset | Cost in expected Tender-minutes |
| --- | --- |
| Raw item | The cheapest node's `durationMs` per unit. |
| Crafted item | Inputs plus recipe duration, divided by the output quantity. |
| Gear at bonus ≥ *b* | The recipe cost times the expected number of crafts to roll ≥ *b*, using `gearBonusOdds` at that tier's Crafting level. |
| Bud of a species | Expected patrol minutes to meet and catch it: the zone's patrol duration divided by (encounter share × `captureChance` with the tier's capture item). Plus the capture items used per catch. |

**2. Tiers.** Levels are the same across styles at each tier, because equal patrol time trains the Tender and the formation's Buds equally (both earn the same participation XP).

| Tier | Zones | Tender combat and Vitality | Crafting | Bud level |
| --- | --- | --- | --- | --- |
| T1 | Earth | 10 | 10 | 10 |
| T2 | Glassreach | 22 | 22 | 20 |
| T3 | Hollowtide | 35 | 30 | 30 |

**3. Budget per tier.** *B*<sub>T</sub> is the cost of the best weapon plus the best armor craftable at that tier, at their median bonus at the tier's Crafting level. Every style gets the same *B*<sub>T</sub>.

**4. Style templates.** Each style uses only assets available at its tier and spends at most *B*<sub>T</sub>.

| Style | What it buys | Formation |
| --- | --- | --- |
| Tender-led | Its best weapon and armor first. Any remainder buys at most one Bud. | Whichever of *solo* or *with that Bud* wins more baseline paired seeds against the other two styles. The choice is recorded. |
| Bud-led | No gear. Up to five Buds, bought greedily from the tier's encounter tables by (2·attack + health) per minute. | Highest health at the front. |
| Hybrid | The best affordable weapon, then up to three Buds bought greedily. | Same order rule as Bud-led. |

Each fixture is fully seeded and recorded: species, levels, gear and bonuses, and cost per asset.

**5. Seeds.**
- *Baseline:* `c05-base-<i>`, 200 seeds per matchup, in both side orders.
- *Holdout:* `c05-hold-<i>`, 200 seeds. It is run **once**, after selection, and nothing is re-tuned on it.

## Targets

These are evaluated at each tier, on baseline and then holdout.

1. **Every style can win.** Each of Tender-led, Bud-led and Hybrid wins at least 40 % of paired seeds in at least one matchup.
2. **No style dominates.** No style wins more than 80 % against every other style.
3. **Few draws.** Draws are 5 % or fewer.
4. **No side bias.** In mirror matchups, side bias stays within ± 3 percentage points.
5. **Pacing holds.** Lab pacing milestones are no more than 10 % later. This applies only if a candidate changes runtime rules, and uses `baseline`, then `select`, then holdout once.
6. **Owned gear keeps its value.** Owned gear is never rerolled, and no candidate lowers the value of gear a player already owns.

## Candidates

**C0, the current rules,** is measured first with this method. If C0 meets targets 1–4 on baseline and again on holdout, the decision is to keep C0, and only the measurement method changes.

If C0 fails, at most two candidates will be declared in this file and committed before they are evaluated. They may adjust only:
- Tender gear scaling for battles that are not yet fought, or
- the reserve or Command values.

They may not touch the six abilities. The rule will be: take the first candidate that meets every target on baseline, then confirm it on holdout once.

## Method M1 result: degenerate (baseline only; holdout not run)

Under the method above, a gear craft costs 0.4–0.7 expected Tender-minutes. The cheapest Bud costs much more:

| Tier | Cheapest Bud | Budget *B*<sub>T</sub> |
| --- | --- | --- |
| T1 | Coilbit or Pebbleback, 1.0 min | 0.85 min |
| T2 | Shardram, 2.3 min | 1.0 min |
| T3 | Kelpkeeper, 4.2 min | 1.3 min |

So no style could afford any Bud, and every fixture was a lone Tender with more or less gear. Equipped Tenders won 100 % at every tier. Targets 1, 2 and 4 fail, and that measures the gear count of lone Tenders, not styles.

The same numbers expose a flaw in the C01/C02 proxy: it denied the Bud-led fixture gear that any player at the tier can trivially afford. Run: `node tools/experiments-c05.ts --seeds baseline`, local output `.repo-local/c05-baseline.json`.

Target 4 also had too few seeds. Identical mirror teams give the same battle in both side orders, so 2,000 seeds give a standard error of about 2.2 pp. A fair resolver would then miss ±3 pp often by chance.

## Method M2 (declared before measuring; replaces M1's budget and templates)

**Budget.** *B*<sub>T</sub> = the tier's median-bonus weapon and armor set, plus the greedy five-Bud team at that tier. Cost model, tiers, levels, genetics and seed names are unchanged.

**Templates.** Every style starts from the median-bonus gear set, which costs under 1.5 Tender-minutes at every tier:

| Style | Buds | Spending |
| --- | --- | --- |
| Bud-led | Five greedy Buds, highest health in front | Exactly *B*<sub>T</sub> |
| Hybrid | Two or three greedy Buds, whichever count wins more baseline paired seeds against the other two styles | The remainder raises the weapon, then the armor, toward its maximum bonus, priced as expected crafts |
| Tender-led | None or one greedy Bud, chosen the same way | The remainder raises both pieces toward their maximum bonus; anything left is unspendable and reported |

**Mirror bias.** 20,000 seeds per style per tier, giving a standard error of about 0.7 pp. Targets 1–4 are otherwise unchanged.

**Candidates.** The candidate rule is unchanged. C0 is measured under M2 on baseline. If it fails, at most two candidates are declared here before they are evaluated, and the holdout is run once.

## C0 under M2 (baseline; holdout not run)

200 paired seeds per matchup, in both side orders. Draws 0 and non-terminating battles 0 everywhere. Win shares are first style / second style.

| Matchup | T1 | T2 | T3 |
| --- | --- | --- | --- |
| Tender-led vs Bud-led | 0.670 / 0.330 | 0 / 1 | 0 / 1 |
| Tender-led vs Hybrid | 0.948 / 0.052 | 0.075 / 0.925 | 0.058 / 0.943 |
| Bud-led vs Hybrid | 0.970 / 0.030 | 1 / 0 | 0.978 / 0.022 |

**Fixtures.**
- *Tender-led:* solo, which was chosen over adding one Bud at every tier. It leaves 4.4 / 11.2 / 20.8 Tender-minutes of budget it cannot spend, because gear reaches its maximum bonus.
- *Hybrid:* three Buds, chosen over two.
- *Bud-led:* five Buds of the best value-per-minute species: Coilbit, Shardram or Kelpkeeper.

**Mirror bias** (20,000 seeds; standard error 0.71 pp) runs from −0.33 to −1.77 pp. All are within ± 3 pp, but every value leans the same way. This is recorded for M01's paired-side follow-up. *Later finding:* it is shared-seed noise, because every team uses the same seeds; the resolver is symmetric ([side-bias note](side-bias-2026-12-01.md)).

**Targets.**
- 1 fails at every tier.
- 2 fails at T2 and T3.
- 3 and 4 pass.

**Reading.** At equal budget, gear is cheap and soon capped, so a lone Tender has nowhere to spend its budget. Bud count then decides T2 and T3. At T1 the solo geared Tender still beats Bud teams.

## Candidates (declared before evaluation)

Both use the allowed knob, *Tender gear scaling for battles not yet fought*. Gear stays as owned (no reroll), and each change only raises the value of a piece. The gear bonus grows with tier (+2 / +4 at T1 up to +7 / +7 at T3), so scaling it adds more Tender power at higher tiers, where the Tender falls behind.

- **G1:** the Tender's weapon bonus counts twice toward attack, and its armor bonus twice toward health.
- **G2:** both bonuses count 1.5 times, rounded down.

**How they are evaluated:**
- In the harness, by adjusting the commander's stats after `buildFormation`.
- Same fixtures, M2 templates and tier choices as C0, on baseline seeds.

**Rule:**
1. Take G2 if it meets targets 1–4 at every tier. Otherwise take G1 if it does.
2. Confirm the chosen candidate on holdout once.
3. Then implement it in `buildFormation` and check pacing (target 5) on lab `baseline`, `select`, then holdout once.

If neither candidate meets targets 1–4, C0 stays. Both results are recorded, and #45 stays open with the evidence.

## Candidate results (baseline; holdout not run)

`node tools/experiments-c05.ts --seeds baseline --candidate g1|g2` writes `.repo-local/c05-baseline-<candidate>.json`. The integrator re-ran G1, and its output was byte-identical to the implementer's.

Fixtures and count choices are C0's. The choice procedure would also pick C0's counts under both candidates.

**Tender stats (attack / health):**

| Style | T1 | T2 | T3 |
| --- | --- | --- | --- |
| Tender-led, G1 | 12/31 | 19/41 | 26/47 |
| Tender-led, G2 | 10/28 | 16/37 | 22/43 |
| Bud-led | one armor step lower than the others | | |

**Tender-led vs Bud-led** (first-side win share):

| Candidate | T1 | T2 | T3 |
| --- | --- | --- | --- |
| C0 | 0.670 | 0 | 0 |
| G1 | 0.670 | 0 | 0.338 |
| G2 | 0.670 | 0 | 0.338 |

**Tender-led vs Hybrid** (first-side win share):

| Candidate | T1 | T2 | T3 |
| --- | --- | --- | --- |
| C0 | 0.948 | 0.075 | 0.058 |
| G1 | 0.948 | 0.075 | 0.938 |
| G2 | 0.948 | 0.075 | 0.892 |

Bud-led beats Hybrid by at least 0.95 at every tier under every candidate. Draws are 0. Mirror bias stays within ± 3 pp.

**Targets:**

| Candidate | Target 1 (every style can win) | Target 2 (no style dominates) | Targets 3 and 4 |
| --- | --- | --- | --- |
| G1 | Fails at every tier | Fails at T2 | Pass |
| G2 | Fails at every tier | Fails at T2 | Pass |

## Decision

**C0 stays.** Neither candidate meets targets 1 and 2, so no runtime rule changes. The method (M1, M2) and the harness are kept as tools-only measurement. #45 stays open with this evidence.

**What was learned:**
- **The C01/C02 failure was the proxy, not Tender dominance.** At equal acquisition budget, gear costs under a Tender-minute and is soon capped, so every style can afford it.
- **Gear is a complement, not an alternative to Buds.** With gear on every Tender, Bud count decides T2 and T3: five Buds win. At T1 a geared lone Tender beats Bud teams.
- **Gear scaling alone cannot fix this.**
  - Scaling the Tender's gear changes T3 (Tender-led beats Hybrid and takes a third of games against Bud-led).
  - It leaves T1 and T2 essentially unchanged.
  - The three-Bud Hybrid loses to the five-Bud team at every tier.
  - Gear scaling and the reserve or Command values cannot make "fewer Buds plus the same gear" competitive with "more Buds plus the same gear".

**Recommendation for a later attempt.** This is outside the knobs C05 allowed.
- Give Tender-led play a real budget sink. Melvor ties player power to tiered, level-gated equipment, so higher gear tiers or levels would fit that model.
- Or define the styles as formations of the same owned assets, with composition-aware templates, instead of how many Buds were bought.
- Either option needs its own declared targets.

## Redesign: Tender stance and method M3 (declared before measuring)

**Base:** `main` `dd328fc`. **Why a design change:** the Bible (08) intends two build directions. In a *trainer-focused* team, Buds, gear and other choices make the Tender the main threat. In a *Bud-focused* team, the Tender's skills and gear make the Buds the main threat. Hybrids are valid. Rules v2 express only the second: any Tender leading even one Bud fights from reserve at half strength and lends 15 % of its attack to its Buds. A trainer-focused team therefore cannot exist with Buds in it, and "Tender-led" could only mean "fewer Buds", which M2 showed is simply a smaller team.

**References:**
- Melvor Idle gives the player a combat-style selector: one choice that changes how the same gear and skills are used, with no new resource.
- Super Auto Pets decides matchups by composition and order, not by owning fewer units.

**Design D1, Tender stance.** It is one choice per formation, saved with formation presets. The Protected Commander rule is unchanged: the Tender stays in the rear and enters when its Buds are gone. A Tender with no Buds fights at full strength, as now.

| Stance | Tender in reserve | Buds |
| --- | --- | --- |
| **Command** (default; exactly rules v2) | Half attack and health | Each gains the Command aura, 15 % of the Tender's attack |
| **Champion** (new) | Keeps the share *s* of its attack and health | No aura |

Command stays the default, so existing teams, ranked defenses, challenges and lab journeys fight exactly as before unless a player picks Champion.

**Method M3: styles at equal budget.** Each style spends the M2 budget *B*<sub>T</sub>: the median-bonus weapon and armor plus the greedy five-Bud team. Cost model, tiers, levels and the M2 greedy value order are unchanged.

| Style | Stance | Spending | Buds | Order |
| --- | --- | --- | --- | --- |
| Bud-led | Command | M2's Bud-led fixture: median gear, five Buds | Greedy by (2·attack + health) per minute | Highest health in front |
| Hybrid | Champion | The same assets as Bud-led | The same Buds | The same order |
| Tender-led | Champion | Raise weapon and armor alternately to their maximum bonus, priced as expected crafts, then buy Buds with the remainder | Up to five, greedy by health per minute (screens for the Tender) | Highest health in front |

Hybrid and Bud-led own identical assets, so that matchup isolates the stance choice.

**Targets.** Targets 1–6 are unchanged. Target 5 (pacing) is checked as declared, but Command is the default and the lab policy never selects Champion, so lab journeys must come out identical.

**Seeds.**
- *Exploration:* `c05-dev-<i>`, 200 paired seeds and 2,000 mirror seeds. Any values of *s* and of the Command aura may be tried here. Every configuration tried is recorded in this file.
- *Baseline:* `c05-base-<i>`, as in M2.
- *Holdout:* `c05-hold-<i>`, run once. Unlike M2, every holdout battle also gives each Bud seeded random genetics (IVs uniform 0–10 and a random trait, from `c05-hold-genetics-<i>`), so the holdout tests the selected rule on Buds it was not tuned on, not just on new initiative draws.

**Candidates.** After exploration, at most two candidates are declared in this file and committed before the baseline run. Each is a pair (*s*, Command aura). A candidate that keeps the Command aura at 0.15 is preferred, because it leaves every existing team unchanged.

**Rule.**
1. Take the first declared candidate that meets targets 1–4 at every tier on baseline.
2. Confirm it on holdout once.
3. Implement it.
4. Check targets 5 and 6.

If neither candidate passes, C0 stays, stance is not implemented, and #45 stays open with the results.

## M3 exploration result (dev seeds; no candidates declared; baseline and holdout not run)

**Command:** `node tools/experiments-c05.ts --method m3 --seeds dev --share <s> --aura <a>`.
- The harness and the stance hook live on the unmerged branch `c05/tender-stance` (commit `6a3cf1a`). The hook adds a harness-only champion share to `resolveBattle`.
- Command stance is unchanged: in unit tests, its results and events equal those of a team with no stance.

**Fixtures** are identical in every configuration:

| Tier | Budget *B*<sub>T</sub> | Bud-led and Hybrid (same assets) | Tender-led |
| --- | --- | --- | --- |
| T1 | 5.9 min | Tender 8/25; five Coilbit 5/9 | Tender 9/26; four Pebbleback 4/11 |
| T2 | 12.4 min | Tender 14/33; five Shardram 6/16 | Tender 14/34; four Shardram |
| T3 | 22.1 min | Tender 19/40; five Kelpkeeper 8/20 | Tender 19/40; four Breakwater 8/21 |

Raising gear first leaves Tender-led short of a fifth Bud at every tier. At T3 its gear is already at maximum, and Breakwater costs slightly more than Kelpkeeper, so 4.3 minutes stay unspent.

**All 25 configurations tried.** Each cell gives the first style's win share in Tender-led vs Bud-led / Tender-led vs Hybrid / Bud-led vs Hybrid, over 200 paired seeds in both side orders. Draws were 0 and every battle ended.

| *s* | Aura | T1 | T2 | T3 | Failed targets (T1; T2; T3) |
| --- | --- | --- | --- | --- | --- |
| 0.7 | 0 | 0.66 / 0.44 / 0.27 | 0.40 / 0.05 / 0.04 | 0.00 / 0.00 / 0.29 | 1; 1,2; 1 |
| 0.8 | 0 | 0.89 / 0.44 / 0.12 | 0.90 / 0.05 / 0.03 | 0.01 / 0.00 / 0.29 | 1; 1,2; 1 |
| 1 | 0 | 1.00 / 0.64 / 0.01 | 1.00 / 0.12 / 0.00 | 0.03 / 0.00 / 0.11 | 1; 1,2; 1,2 |
| 0.7 | 0.05 | 0.66 / 0.44 / 0.27 | 0.40 / 0.05 / 0.04 | 0.00 / 0.00 / 0.29 | 1; 1,2; 1 |
| 0.8 | 0.05 | 0.89 / 0.44 / 0.12 | 0.90 / 0.05 / 0.03 | 0.01 / 0.00 / 0.29 | 1; 1,2; 1 |
| 1 | 0.05 | 1.00 / 0.64 / 0.01 | 1.00 / 0.12 / 0.00 | 0.03 / 0.00 / 0.11 | 1; 1,2; 1,2 |
| 0.7 | 0.1 | 0.66 / 0.44 / 0.27 | 0.02 / 0.05 / 0.85 | 0.00 / 0.00 / 0.29 | 1; 1,2; 1 |
| 0.8 | 0.1 | 0.89 / 0.44 / 0.12 | 0.12 / 0.05 / 0.59 | 0.01 / 0.00 / 0.29 | 1; 1; 1 |
| 1 | 0.1 | 1.00 / 0.64 / 0.01 | 0.46 / 0.12 / 0.19 | 0.03 / 0.00 / 0.11 | 1; 2; 1,2 |
| 0.5 | 0.15 | 0.10 / 0.14 / 0.50 | 0.00 / 0.01 / 1.00 | 0.00 / 0.00 / 0.50 | 1; 1,2; 1 |
| 0.6 | 0.15 | 0.32 / 0.14 / 0.45 | 0.00 / 0.05 / 0.99 | 0.00 / 0.00 / 0.39 | 1; 1,2; 1 |
| 0.65 | 0.15 | 0.36 / 0.14 / 0.27 | 0.00 / 0.05 / 0.96 | 0.00 / 0.00 / 0.39 | 1; 1,2; 1 |
| 0.7 | 0.15 | 0.36 / 0.44 / 0.27 | 0.00 / 0.05 / 0.93 | 0.00 / 0.00 / 0.29 | none; 1,2; 1 |
| 0.75 | 0.15 | 0.50 / 0.14 / 0.27 | 0.02 / 0.05 / 0.83 | 0.01 / 0.00 / 0.29 | none; 1,2; 1 |
| 0.8 | 0.15 | 0.64 / 0.44 / 0.17 | 0.12 / 0.05 / 0.59 | 0.01 / 0.00 / 0.29 | 1; 1; 1 |
| 0.9 | 0.15 | 0.85 / 0.55 / 0.06 | 0.12 / 0.05 / 0.59 | 0.01 / 0.00 / 0.29 | 1; 1; 1 |
| 1 | 0.15 | 1.00 / 0.64 / 0.02 | 0.46 / 0.12 / 0.19 | 0.03 / 0.00 / 0.11 | 1; 2; 1,2 |
| 0.5 | 0.25 | 0.10 / 0.14 / 0.50 | 0.00 / 0.01 / 1.00 | 0.00 / 0.00 / 1.00 | 1; 1,2; 1,2,4 |
| 0.6 | 0.25 | 0.19 / 0.14 / 0.45 | 0.00 / 0.05 / 0.99 | 0.00 / 0.00 / 1.00 | 1; 1,2; 1,2,4 |
| 0.65 | 0.25 | 0.32 / 0.14 / 0.29 | 0.00 / 0.05 / 0.96 | 0.00 / 0.00 / 1.00 | 1; 1,2; 1,2,4 |
| 0.7 | 0.25 | 0.36 / 0.44 / 0.27 | 0.00 / 0.05 / 0.96 | 0.00 / 0.00 / 1.00 | none; 1,2; 1,2,4 |
| 0.75 | 0.25 | 0.36 / 0.14 / 0.27 | 0.00 / 0.05 / 0.91 | 0.01 / 0.00 / 0.99 | 1; 1,2; 1,2,4 |
| 0.8 | 0.25 | 0.64 / 0.44 / 0.18 | 0.12 / 0.05 / 0.59 | 0.01 / 0.00 / 0.99 | 1; 1; 1,2,4 |
| 0.9 | 0.25 | 0.69 / 0.55 / 0.10 | 0.12 / 0.05 / 0.59 | 0.01 / 0.00 / 0.99 | 1; 1; 1,2,4 |
| 1 | 0.25 | 1.00 / 0.64 / 0.04 | 0.31 / 0.12 / 0.29 | 0.03 / 0.00 / 0.97 | 1; 1; 1,2,4 |

Target 4 failed only with aura 0.25 at T3. That run used 2,000 mirror seeds, so its standard error was about 2.2 pp.

**Reading:**
- **Tender-led loses at T3 under every configuration** (≤ 0.03 against both other styles). Its four Buds lose to five. Champion strength cannot change that, because Hybrid also fights in Champion stance with five Buds. Lowering the Command aura cannot change it either: floor(19 × aura) is at most 2 for aura ≤ 0.15.
- **The stance itself is a real choice.** Between Bud-led and Hybrid, which own identical assets, the better stance depends on the tier. At *s* 0.8 with aura 0.15, Champion wins 83 % at T1 and 71 % at T3, and Command wins 59 % at T2. No single stance dominates there.
- **Targets 1 and 2 cannot both pass** at T2 and T3 with the M3 templates, because the fifth Bud decides those matchups.

## Decision (M3)

No (*s*, aura) pair met targets 1–4 at every tier on dev seeds. So no candidate was declared, and baseline and holdout were not run.

**C0 stays.** The stance is not implemented. The harness and the stance hook are kept on the unmerged branch `c05/tender-stance` (`6a3cf1a`), so no player-unreachable rule code enters `main`.

**What C05 has now shown with three methods:**
- At equal acquisition budget in this ruleset, gear is cheap and soon capped.
- The number of Buds decides fights from T2 onward.
- Any "Tender-led" style that spends budget away from Buds is a smaller team.
- The issue's acceptance, "each of Tender-led, Bud-led and hybrid wins at least 40 % in some matchup at equal budget", therefore needs one of these:
  - **Owner choice 1: make Bud count matter less.** For example, a per-team limit on total Bud level, or diminishing returns per additional Bud. Either is a change to the owner-approved five-slot formation baseline.
  - **Owner choice 2: a real Tender budget sink.** This means more gear progression than the existing tiers allow, and the release envelope forbids extra tiers.
  - **Owner choice 3: redefine the target.** Make it "Tender-focused and Bud-focused stances over the same owned assets", as in the Bible's two directions. The Champion-stance data above would be the starting point. It would need new targets declared before measuring.

  Each of these is outside what C05 was authorized to decide. #45 stays open, recorded as needing an owner decision. Per the release specification, that question does not block independent work.

## Owner decision and method M4: stance as a composition choice (declared before measuring)

**Decision.** On December 1, 2026, the owner delegated the C05 direction to the integrator: "best / highest ROI". The integrator chose **option 3: Tender-focused and Bud-focused play as stances over the same owned assets.** The reasons:
- It is the only option that gives players a new strategic decision without changing what they own.
- It stays inside the release envelope: no new tier, no change to formation capacity.
- It keeps every existing team, ranked defense, challenge and lab journey fighting exactly as before, because Command stays the default.

Options 1 (make Bud count matter less) and 2 (a Tender budget sink beyond current tiers) are not pursued. The acquisition-budget style targets of M1–M3 are retired.

**Redefined outcome.** The Bible (08) asks for two viable directions: trainer-focused and Bud-focused teams. The question becomes: *does the Tender's stance give players a real choice for the team they already own?* In Super Auto Pets, the right lineup depends on the team. Here, the right stance should depend on the team too: neither always better, and the right pick worth something.

**Design D1** is unchanged from M3:
- **Command** (default; exactly rules v2): the reserve Tender fights at half attack and health, and each Bud gains 15 % of the Tender's attack.
- **Champion:** the reserve Tender keeps the share *s* of its attack and health, and its Buds get no aura.

The Command aura stays at **0.15**. It is not a knob in M4, so existing teams cannot change.

**Method M4.** Run at each tier (T1, T2, T3: the C05 tier levels, and the tier's best median-bonus weapon and armor on every Tender).
- **Compositions:** 40 five-Bud teams per tier. Each Bud's species is drawn uniformly, with replacement, from every species catchable in the tier's unlocked zones. Bud level is the tier's. Highest health is in front.
- **Opponent pools.** Each composition is fought against every other composition in two pools:
  - the **Command pool**, which is today's population;
  - the **Champion pool**, which tests the opposite stance.
- **Battles:** 10 paired seeds per opponent, in both side orders.
- **Per-composition measures:** *W*(*c*, stance) is the win share against a pool, and the gain is *g*(*c*) = *W*(*c*, Champion) − *W*(*c*, Command).

**Targets.** Each is checked per tier, and each of targets 1 and 2 against **both** pools.

| Target | Requirement |
| --- | --- |
| 1. Neither stance dominates | Champion is better (*g* > 0) for 20–80 % of compositions. |
| 2. The choice matters | Mean \|*g*\| ≥ 5 percentage points. |
| 3. Few draws | Draws ≤ 5 % of all battles. |
| 4. Existing teams unchanged | Command stance gives results and events identical to rules v2, by unit test. Existing ranked defenses, challenges and lab journeys are therefore unchanged. Lab `fresh-journey` must pass with outputs identical to `main`. |
| 5. Owned gear keeps its value | No gear is rerolled or weakened. Champion only raises how much of the Tender's gear counts. |

**Seeds and compositions.**
- *Exploration:* compositions from `c05-m4-dev`, battle seeds `c05-m4-dev-<i>`. Any *s* may be tried, and every *s* tried is recorded.
- *Baseline:* compositions from `c05-m4-base`, battle seeds `c05-m4-base-<i>`.
- *Holdout:* run **once**, after selection.
  - Compositions are drawn from `c05-m4-hold`.
  - Every Bud gets seeded random genetics: IVs uniform 0–10 and a random trait.
  - Battle seeds are `c05-m4-hold-<i>`.
  - None of these is used before the holdout.

**Candidates.** After exploration, at most two values of *s* are declared here and committed before the baseline run.

**Rule.**
1. Take the first declared *s* that meets targets 1–3 at every tier against both pools on baseline.
2. Confirm it on holdout once.
3. Implement the stance as a player choice, saved with formation presets.
4. Check targets 4–5.

If nothing passes, the stance is not implemented and C05 records the result.

## M4 exploration (dev compositions and seeds only)

**Share design D1.** `node tools/experiments-c05.ts --method m4 --seeds dev --share <s>` (commit `a2b9d84`). Each cell gives the share of compositions for which Champion is better, then the mean \|*g*\|. Target 1 needs a share of 0.2–0.8, and target 2 a mean of at least 0.05. Draws were 0 everywhere.

| *s* | T1 Command pool | T1 Champion pool | T2 Command pool | T2 Champion pool | T3 Command pool | T3 Champion pool |
| --- | --- | --- | --- | --- | --- | --- |
| 0.5 | 0.00 / 0.216 | 0.00 / 0.216 | 0.00 / 0.324 | 0.00 / 0.324 | 0.00 / 0.301 | 0.00 / 0.301 |
| 0.55 | 0.00 / 0.186 | 0.00 / 0.186 | 0.00 / 0.323 | 0.00 / 0.323 | 0.00 / 0.255 | 0.00 / 0.255 |
| 0.6 | 0.00 / 0.186 | 0.00 / 0.186 | 0.00 / 0.294 | 0.00 / 0.294 | 0.07 / 0.160 | 0.05 / 0.152 |
| 0.65 | 0.15 / 0.105 | 0.17 / 0.108 | 0.00 / 0.216 | 0.03 / 0.217 | 0.10 / 0.133 | 0.10 / 0.126 |
| 0.7 | 0.15 / 0.102 | 0.17 / 0.105 | 0.00 / 0.163 | 0.03 / 0.163 | 0.50 / 0.061 | 0.50 / 0.098 |
| 0.75 | 0.17 / 0.090 | 0.30 / 0.092 | 0.17 / 0.102 | 0.20 / 0.104 | 1.00 / 0.165 | 0.93 / 0.171 |
| 0.8 | 0.35 / 0.048 | 0.38 / 0.064 | 0.75 / 0.085 | 0.68 / 0.127 | 1.00 / 0.276 | 1.00 / 0.276 |
| 0.85 | 0.55 / 0.041 | 0.60 / 0.053 | 0.78 / 0.091 | 0.65 / 0.108 | 1.00 / 0.317 | 1.00 / 0.317 |
| 0.9 | 1.00 / 0.123 | 0.97 / 0.123 | 1.00 / 0.241 | 1.00 / 0.241 | 1.00 / 0.374 | 1.00 / 0.374 |
| 1 | 1.00 / 0.208 | 1.00 / 0.208 | 1.00 / 0.374 | 1.00 / 0.374 | 1.00 / 0.447 | 1.00 / 0.447 |

**No share passes at every tier.** The balance point drifts from about 0.8 at T1 to about 0.7 at T3. The Command aura rounds down: floor(attack × 0.15) is +1 per Bud at T1 (attack 8), +2 at T2 (14) and +2 at T3 (19). A share applied to the Tender's whole strength does not follow those steps, so the better stance depends on the tier rather than on the team.

**Other Champion designs explored on dev.** Each was a temporary in-process switch that was never committed, and each was run at `--share 1`. In every design, Champion's Buds get no aura. The cells give Command pool / Champion pool shares, as above.

| Design | Reserve Tender in Champion | T1 share | T2 share | T3 share | Result |
| --- | --- | --- | --- | --- | --- |
| concentrate | Half attack and health, plus the Command amount once per Bud | 0.83 / 0.68 | 1.00 / 0.85 | 0.75 / 0.65 | Champion too strong at T1–T2 |
| concentrate-hp | As above, plus the same rate on health | 1.00 / 1.00 | 1.00 / 1.00 | 1.00 / 1.00 | Dominant |
| lend | Half strength, plus 30 % of its Buds' attack and 15 % of their health | 1.00 / 0.90 | 0.90 / 0.73 | 1.00 / 1.00 | Dominant |
| concentrate-1 | Half strength, plus the Command amount for each Bud but one | 0.18 / 0.23 | 0.48 / 0.38 | 0.63 / 0.55 | Close; T1 Command pool short |
| **full-attack** | **Full attack, half health** | **0.18 / 0.23** | **0.48 / 0.38** | **0.75 / 0.65** | **Closest and simplest; T1 Command pool one composition short (7 of 40)** |

For *full-attack* the mean \|*g*\| is 0.059–0.084 in every tier and pool, and the mean *g* is −0.059 (T1), −0.032 (T2) and +0.041 (T3). Command is slightly better early and Champion slightly better late, and the team decides within each tier.

## Method M5 (declared before baseline; final attempt for C05 in this run)

**Design D3, Tender stance:**
- **Command** (default; exactly rules v2): the reserve Tender fights at half attack and health, and each Bud gains the Command aura, 15 % of the Tender's attack.
- **Champion:** the reserve Tender keeps its **full attack** and fights at half health. Its Buds get no aura.

D3 has no free parameter. Champion only changes where the Tender's attack goes: spread over the Buds (Command), or kept on the Tender (Champion).

**Disclosure:** D3 was chosen after the M4 exploration above, on the dev compositions and seeds only. The baseline (`c05-m4-base`) and holdout (`c05-m4-hold`) compositions and seeds have not been used.

**Method and targets:** M4's, unchanged. Targets 1–3 apply at every tier against both pools; targets 4–5 apply at implementation.

**Candidate:** D3 only.

**Rule:**
1. Run baseline. If D3 meets targets 1–3 everywhere, run the holdout once with fresh compositions, random genetics and fresh seeds.
2. If both pass, implement Champion stance as a player choice saved with formation presets, and check targets 4–5.
3. Otherwise the stance is not implemented, and the record stands.

## M5 result: baseline failed; holdout not run; stance not implemented

**Command:** `node tools/experiments-c05.ts --method m4 --seeds baseline` with design D3 (commit `347b8b9`). The share of compositions for which Champion is better, with mean \|*g*\| and mean *g*. Draws were 0.

| Tier | Command pool | Champion pool | Mean *g* | Targets |
| --- | --- | --- | --- | --- |
| T1 | 0.30 / 0.041 | 0.375 / 0.046 | −0.027 | **2 fails** (\|*g*\| below 0.05) |
| T2 | 0.325 / 0.078 | 0.225 / 0.084 | −0.057 | pass |
| T3 | 0.85 / 0.074 | 0.825 / 0.065 | +0.058 | **1 fails** (above 0.8) |

## Decision (M5, final for this run)

**C0 stays.** D3 failed baseline, so the holdout was not run and the stance is not implemented. As declared, M5 was the last attempt in this run. The code (design D3, the M4 harness and the stance tests) stays on the unmerged branch `c05/stance-choice` (`347b8b9`), so no unreachable rule code enters `main`.

**What M4 and M5 established:**
- **A second Tender stance is a real but tier-shaped choice.**
  - Under D3, Command is the better stance for most teams early: the stance changes outcomes by only about 4 points at T1, and Command wins for 62–78 % of T2 teams.
  - Champion is better for 82–85 % of teams at Hollowtide levels.
  - The team decides within a tier only at T2.
- **No single fixed rule found here is balanced at every tier.** The Command aura rounds down per Bud, so its value steps with the Tender's attack (+1 at 8, +2 at 14 and 19). Any Champion rule that scales with the Tender's own stats drifts across tiers.
- **What could work next** (each needs its own declaration; none is planned in this run):
  - a Champion rule that rounds in the same steps as the Command aura;
  - accepting a tier-shaped choice, with Command early and Champion late, as the intended design and declaring targets for that.

#45 stays open with this record.
