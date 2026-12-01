# Evidence — Gear balance at equal acquisition budget (C05) — 2026-12-01

**Status:** DECLARED. This file is committed before any measurement under this method. **Kind:** TEST. **Executor:** Claude desktop session (Opus integration owner; Sonnet implementer). **Issue:** [C05 #45](https://github.com/silveralcid/Idle-Buds/issues/45). **Base:** `main` `42e6477` (battle rules v2, K2 abilities).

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
