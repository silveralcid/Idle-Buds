# Evidence — Fresh-account journeys, parity and holdout (A02) — 2026-11-30

**Status:** PASS (all tuning and holdout cases, all parity cases, replay matched); pacing findings recorded for G01
**Kind:** TEST
**Executor:** Claude Cloud session (integration owner), November 30, 2026
**Environment, timestamp:** Claude Cloud, Linux x86_64, root, Node v24.22.3, npm 11.19.1. Lab runs 16:39–16:42 UTC; trade journey on embedded PostgreSQL 18.7.
**Git source revision / commit / tested SHA:** lab runs on commit `cab892f` (tree `067c8b3`); all runs share one lab source digest. The trade journey was verified on its commit `fcc3962` (`npm run test:integration`, 21/21) and again in the delivered-head gate recorded in the PR.

## Claim under verification, acceptance or regression target

[A02 #14](https://github.com/silveralcid/Idle-Buds/issues/14): fresh journeys start from `createPlayer` and progress only by legal commands, with per-seed milestones. Return policies are compared. One-shot and partitioned advancement are compared at the cap. Holdout is produced only after selection. Policies stay private-state-free and runs replay exactly. A two-account trade journey runs alongside a self-sufficient one.

## Commands or manual procedure actually executed

```sh
npm run lab -- run fresh-journey --seeds baseline --variant frequent   # and daily
npm run lab -- run advancement-parity --seeds baseline --variant <under-cap|over-cap|renewed>
npm run lab -- select <tuning-run-id>                                  # one per variant
npm run lab -- run fresh-journey --seeds holdout --variant frequent    # and daily, after selection
npm run lab -- replay <daily holdout run>
npm run test:integration                                               # includes fresh-trade-journey
```

## Inputs, fixtures, baseline and conditions

- **Seeds:** `baseline` (the declared tuning set) and `holdout`, five seeds each.
- **Starting state:** no fixtures. Each case begins as `createPlayer('Lab Tender', 0, seed)` and is digest-checked against it.
- **Policy:** a deterministic "careful collector" that reads only the public player view. It targets the lowest unlocked zone that still has uncaught species and crafts that zone's kit chain. It assigns one Bud per production skill, crafts and equips a blade and vest, sets a formation, buys upgrades, breeds a compatible pair and hatches eggs.
- **Schedule:** a check-in every 30 s for a 45-minute first session. After that, 5-check-in visits every 4 h (`frequent`) or 24 h (`daily`), up to 24 h. Times are simulated and exclude human reading time.
- **Selected candidate:** the current rules with this policy and schedule, unchanged. A02 changes no rule, so this is G01's measured baseline.

## Observed results

Milestones are simulated minutes, observed at 30 s check-in granularity. Rejected actions: 0 in every case. "Blocked/short" counts blocked activities observed at check-ins; every one was `Missing required inputs`.

**Tuning (`baseline`).** `frequent` run `20261130T163905916Z-6c2d9e4e` took 51.5 s wall; `daily` run `20261130T163957762Z-b20a4d46` took 40.7 s. Both passed 5/5. Milestone times are identical across the two variants because the first session is identical.

| Seed | Kit | Catch | Worker | Glassreach | Hollowtide | Gear | Breed | Hatch | Species frequent / daily | Blocked/short |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 1.0 | 1.5 | 1.5 | 2.0 | 14.0 | 3.5 | 7.5 | 11.0 | 15 / 14 | 16/16 |
| 1 | 1.0 | 3.0 | 3.0 | 2.0 | 14.5 | 5.0 | 5.0 | 5.0 | 15 / 14 | 9/9 |
| 2 | 1.0 | 1.5 | 1.5 | 2.0 | 16.0 | 3.5 | 8.5 | 8.5 | 15 / 14 | 0/0 |
| 3 | 1.0 | 1.5 | 1.5 | 2.0 | 5.5 | 4.0 | 13.0 | 13.0 | 15 / 14 | 29/29 |
| 4 | 1.0 | 1.5 | 1.5 | 2.0 | 15.5 | 3.5 | 6.5 | 10.0 | 15 / 14 | 0/0 |

**Holdout, reported separately.** Each run happened only after its selection. `frequent` run `20261130T164110393Z-0dddaa00` (selection `sel-20261130T164110129Z-2ca99172`) took 45.3 s; `daily` run `20261130T164156340Z-1ba0d293` (selection `sel-20261130T164156038Z-57c8b4ca`) took 41.0 s. Both passed 5/5, and the daily holdout replay **matched**.

| Seed | Kit | Catch | Worker | Glassreach | Hollowtide | Gear | Breed | Hatch | Species frequent / daily | Blocked/short |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 1.0 | 1.5 | 1.5 | 2.0 | 5.5 | 4.0 | 9.5 | 9.5 | 15 / 15 | 0/0 |
| 1 | 1.0 | 1.5 | 1.5 | 2.0 | 5.5 | 4.0 | 10.0 | 10.0 | 15 / 14 | 13/13 |
| 2 | 1.0 | 1.5 | 1.5 | 2.0 | 5.5 | 4.0 | 12.0 | 12.0 | 15 / 13 | 10/10 |
| 3 | 1.0 | 3.0 | 3.0 | 2.0 | 24.0 | 5.0 | 10.0 | 10.0 | 15 / 13 | 10/10 |
| 4 | 1.0 | 1.5 | 1.5 | 2.0 | 19.0 | 3.5 | 7.0 | 8.5 | 15 / 15 | 0/0 |

**Skill levels at 24 h (min–max across seeds).**

| Skill | Tuning, frequent | Tuning, daily | Holdout, frequent | Holdout, daily |
| --- | --- | --- | --- | --- |
| Melee | 99 | 11–99 | 59–99 | 10–99 |
| Vitality | 70–81 | 8–97 | 41–89 | 7–97 |
| Crafting | 7–8 | 7–8 | 7–8 | 7 |
| Synthesis | 7–8 | 6–7 | 7–8 | 6–7 |
| Other production skills | 1–6 | 1–6 | 1–6 | 1–6 |

**Advancement parity (`baseline`, 5/5 each).** The mid-game state comes from 15 minutes of the policy, starting from `createPlayer`. The partitioned path uses background steps of 17 min 13 s. In every case the one-shot and partitioned complete-state digests, eligible time, discarded time and cycle counts were identical.

| Variant | Run | Wall time | Absence | Eligible / discarded | Cycles |
| --- | --- | --- | --- | --- | --- |
| `under-cap` | `20261130T164038779Z-fb820ab3` | 1.8 s | 6 h | 6 h / 0 | 13,373–22,506 |
| `over-cap` | `20261130T164040914Z-e3020ef7` | 6.3 s | 30 h | 24 h / 6 h | 53,569–90,209 |
| `renewed` | `20261130T164047420Z-118290f8` | 15.5 s | Foreground returns at 20 h and 44 h | 44 h / 0 (24 h without the 20 h return) | 98,230–165,433 |

**Two-account trade journey (real HTTP and PostgreSQL).** This journey ran with three fresh registrations.
- The trader's early `market.order` was rejected until it unlocked trading by gathering.
- It found no listing, so it posted a funded order for 12 scrap at 3 coins: 36 coins reserved, 34 paid out, 2 tax. The producer filled it, and a replay of the fill was idempotent.
- The trader then crafted and caught using only traded scrap. Its first catch came at 150 s, against 90 s for the self-sufficient control.
- Server seeds are random, so these are observations, not rankings.

## Failures, missing checks and uncertainty

- No missing milestone, rejected command or parity divergence occurred.
- One policy and its schedule do not represent human play. A human reads, navigates and makes mistakes.
- Times are bounded by check-in granularity.
- The 24 h horizon keeps five seeds at about 41–52 s of wall time. The `fresh-journey` cap is 120 s.
- The lab does not model markets. Only the integration journey exercises trading.

## Raw artifacts (ignored/restricted) and durable links

Reports, traces and selection records are in ignored `.repo-local/lab/runs/`, which also holds `selections/`. They are not published.

## Conclusion and follow-up owner

The journeys are qualified for measuring legal fresh-account progression. The measured baseline gives [G01 #15](https://github.com/silveralcid/Idle-Buds/issues/15) its next implementation decision:

- **Too fast:** every milestone arrives within 1.5–24 minutes of active play. Return cadence cannot matter for unlocks.
- **Combat skills race ahead:** frequent idle battling takes Melee to its level-99 cap within one day, while production skills reach 5–8.

G01 should respread unlock requirements and rebalance the combat and production XP pacing. It should compare at most two candidates against this baseline on `baseline` seeds, then confirm on `holdout` after `select`.
