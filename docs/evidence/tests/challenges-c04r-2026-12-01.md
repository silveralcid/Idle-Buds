# Evidence — Challenge difficulty recalibrated against lab journeys (C04R) — 2026-12-01

**Status:** EVALUATED. M1 was degenerate. Under M2, baseline selected *k* 1.1 for Tide Leviathan, but the holdout failed target A, so **every challenge keeps its current foe scales**. C04R closes with this record. **Kind:** TEST. **Executor:** Claude desktop session (Opus integration owner; Sonnet implementer). **Issue:** [C04R #58](https://github.com/silveralcid/Idle-Buds/issues/58). **Base:** `main` `9862383` (lab policy 6).

**References:**
- Melvor Idle dungeons: a fixed encounter should demand preparation at the point the player first reaches it, and stay a goal for a while rather than falling at first sight.
- Super Auto Pets: one team-composition question per fight.

## Why

C04 calibrated challenge difficulty at *assumed* levels: Bud and combat levels 10–15 with tier-1 gear. Its record lists that as a limit: the lab never attempted challenges. Lab policy 6 (L01, #57) now attempts them, and the results are:
- Every baseline and holdout account clears all three challenges.
- Tide Leviathan, the boss, falls at the first attempt after Hollowtide opens on 18 of 20 runs.
- Prism Swarm falls as early as minute 21.

So at the levels players actually have when they first reach a challenge, its preparation question may not bind. C04R measures that and recalibrates only if it fails.

## Method

**1. Observed state.** For each `fresh-journey` baseline seed and variant (5 seeds × `frequent` and `daily`, policy 6), the harness replays the journey in process. It records the account at its **first attempt** of each challenge:
- the formation's Bud levels;
- the Tender's discipline and combat level, Vitality and worn gear and bonuses;
- the outcome of that real attempt.

The holdout journeys give a second, independent set of observed states, which are used only at holdout.

**2. Teams at observed levels.** For each challenge, the "observed level" is the median formation Bud level at first attempt across the 10 baseline journeys. The Tender level, Vitality and gear are the medians of what was worn. Using these, the harness rebuilds C04's two declared teams with `preparedFixture`:
- **Prepared (P):**
  - Bramble Warden: coilbit, pebbleback, tinwhisker, spriglet (Pierce front).
  - Prism Swarm: shardram, pebbleback, latticelark, spriglet (Bulwark and Second Wind).
  - Tide Leviathan: the five-Bud lineup.
- **Without (N):** C04's comparison teams at the same level.
  - Bramble Warden: the same-size team without Pierce.
  - Prism Swarm: coilbit, tinwhisker, mirrorgill, whispermoth.
  - Tide Leviathan: its three front Buds.

**3. The account's own team (U).** This is each recorded first-attempt account, re-fought against the challenge on battle seeds. It is the policy's strength-sorted formation with no deliberate preparation.

**Seeds.**
- Baseline battle seeds: `c04r-base-<i>`, 200 per row.
- Holdout battle seeds: `c04r-hold-<i>`, 200 per row, with the holdout journeys' observed states. Run **once**, after selection.

## Targets (at observed levels, per challenge)

1. **Prepared teams can win:** P wins 55–90 % of attempts. C04 measured 68–84 % at assumed levels.
2. **Preparation matters:** P − N ≥ 30 percentage points, the same bar as C04.
3. **Not a walk-through at first sight:** the median U across the recorded accounts is at most 60 %.
4. **Earned progress is safe:** existing clears, titles and first-clear rewards are kept, and attempts and cooldowns are unchanged.
5. **Pacing holds (only if foe stats change):** run lab `fresh-journey` with `baseline`, then `select`, then holdout once. All 45 assertions still pass, and no G01 milestone is more than 10 % later.

## Candidates

**C0, the current foe scales,** is measured first. If C0 meets targets 1–3 for every challenge on baseline and again on holdout, nothing changes, and only C04's limit is resolved.

If C0 fails, there is exactly one candidate procedure, **K**.
- **Grid:** for each failing challenge separately, multiply both of its foe scales by *k* from the grid 1.25, 1.5, 1.75, 2, 2.5, 3, 4. The foes' species and wave composition are unchanged.
- **Selection:** take the smallest *k* that meets targets 1–3 on baseline.
- **Fallback:** if no *k* meets them, the challenge keeps C0 and the failure is recorded.
- **Confirmation:** the chosen scales are confirmed on holdout once, then implemented and checked for targets 4 and 5.

No other knob is tried. Rewards, cooldowns, questions and the battle rules (`RULES_VERSION` 2) are unchanged.

## Method M1 result: degenerate (baseline; no selection; holdout not run)

**Harness:** `node tools/experiments-c04r.ts --seeds baseline [--k <challenge>=<k>,...]` (commit `b2ef956`). It replays the 10 baseline journeys (policy 6) and captures each account just before its first `attemptChallenge`. C04's prepared (P) and comparison (N) teams are rebuilt at the median observed levels, and each account's own team (U) is re-fought. All runs use 200 battle seeds.

**C0, the current foe scales:**

| Challenge | Observed level (Bud / Tender discipline / Vitality / weapon and armor bonus) | P | N | Median U | Targets 1 / 2 / 3 |
| --- | --- | --- | --- | --- | --- |
| Bramble Warden | 1 / 3 / 2 / +0, +0 | 0 % | 0 % | 0 % | fail / fail / pass |
| Prism Swarm | 2 / 4 / 3 / +2, +4 | 9 % | 1 % | 0 % | fail / fail / pass |
| Tide Leviathan | 1 / 39 / 33 / +2, +4 | 78 % | 4.5 % | 100 % | pass / pass / fail |

**Grid.** With *k* of 1.25 and above for every challenge, P and N are 0 % everywhere. Tide's median U falls to 47.5 % at *k* 1.25 and to 0 % from 1.5. **No *k* meets targets 1–3 for any challenge, so under the declared rule every challenge keeps C0.**

**Why M1 is degenerate:**
- **First attempts come at first eligibility.** Policy 6 attempts a challenge the moment its requirements are met. Bramble Warden is first tried with a single level-1 Bud and the Tender at discipline level 3. Prism Swarm is first tried with Buds at levels 1–5. These are not "the levels players have when they reach a challenge" in any useful sense.
- **The pooled median Bud level describes no real team.** At the first Tide attempt, frequent accounts field two or three Buds at level 27 next to two or three freshly caught level-1 Buds; daily accounts field level 46 next to level 1. The pooled median is 1, so the P and N teams were built at level 1 beside a level-39 Tender.
- **The grid can only make challenges harder.** For Bramble and Prism, M1's P targets could only be met by easier foes, which the declaration did not allow.

**What the journeys themselves show** (L01 record, policy 6):
- **Bramble Warden and Prism Swarm already work as goals.** The first attempts are lost, and first clears come at 21–35 minutes on some seeds and at the first return on the others, with mostly won repeats afterwards. They keep C0, and nothing further is planned for them.
- **Tide Leviathan falls at first sight.** At C0, the first real Tide attempt was won in 9 of 10 baseline journeys. Re-fought, the accounts' own teams win 48–100 %.

## Method M2: Tide Leviathan in real journeys (declared before measuring; final attempt)

**Scope:** Tide Leviathan only. Bramble Warden and Prism Swarm keep C0, as above.

**Disclosure:** M1's grid output, re-fought U at *k* 1.25 and above, was seen before this declaration. The holdout journeys have not been used by C04R.

**Method:**
- The harness replays `fresh-journey` (policy 6) for the baseline seeds, both variants. Tide's two foe-scale values are multiplied by *k*, overridden in-process by the harness only.
- It records, per journey:
  - the real outcome of the first Tide attempt;
  - Tide attempts before the first clear, and the first-clear time;
  - all 45 scenario assertions.

**Targets.** Frequent journeys are judged on targets A and B. Daily journeys reach Hollowtide only at their single 24-hour return, so they are reported but not judged.

| Target | Requirement |
| --- | --- |
| **A. Not a walk-through** | At least 3 of 5 frequent journeys lose their first Tide attempt. |
| **B. Still a reachable goal** | All 5 frequent journeys clear Tide within the 24-hour horizon. |
| **C. Pacing holds** | Every journey, frequent and daily, passes all 45 scenario assertions. |
| **D. Earned progress is safe** | Existing clears, titles and rewards are kept. |

**Candidates and rule:**
- *k* is 1.1, 1.25 or 1.5, tried in that order.
- Take the smallest *k* that meets A–C on baseline.
- Confirm it once on the holdout journeys, against the same targets.
- If confirmed, write the scaled values to `CHALLENGES['tide-leviathan'].foeScale`. Rounding to two decimals is used for the game value.
- If no *k* passes, or holdout fails, Tide keeps C0, the finding is recorded, and C04R closes with this record.

## M2 result: baseline selected *k* 1.1; holdout failed, so C0 stays

**Command:** `node tools/experiments-c04r.ts --method m2 --seeds baseline|holdout --tide-k <k>` (commit `3ebf32f`). Each run replays 10 journeys with policy 6. Each journey has 9 scenario assertions, so 5 seeds × 9 = 45 per variant.

**Baseline** (frequent journeys judged; daily reported):

| *k* | Tide foe scale (attack / health) | Frequent: first attempt lost | Frequent: cleared within 24 h | Journeys passing all assertions | Daily |
| --- | --- | --- | --- | --- | --- |
| 1 (C0) | 1.2 / 1.5 | 1 of 5 | 5 of 5 | 10 of 10 | 5 of 5 win their first attempt at the 24 h return |
| **1.1** | 1.32 / 1.65 | **4 of 5** | 5 of 5 (first clears at minutes 241, 720, 1200, 960, 720) | 10 of 10 | 5 of 5 win their first attempt |
| 1.25 | 1.5 / 1.88 | 5 of 5 | 5 of 5 | 10 of 10 | 5 of 5 win their first attempt |
| 1.5 | 1.8 / 2.25 | 5 of 5 | 4 of 5 | 10 of 10 | 1 of 5 clears; 4 lose their only attempt |

The declared rule takes the smallest passing *k*, which is **1.1**.

**Holdout, run once at *k* 1.1** (2 minutes; holdout journeys not previously used by C04R):

| Measure | Result | Target |
| --- | --- | --- |
| Frequent: first attempt lost | **2 of 5** (first clears at minutes 480, 240.5, 480, 240, 241) | A: FAIL |
| Frequent: cleared within 24 h | 5 of 5 | B: pass |
| Journeys passing all assertions | 10 of 10 | C: pass |
| Daily | 5 of 5 win their first attempt at the 24 h return | reported |

## Decision

**Tide Leviathan keeps C0, and so do Bramble Warden and Prism Swarm.** No foe scale changes, and C04R closes with this record. *k* 1.1 sits on the edge of target A: 4 of 5 journeys lost the first attempt on baseline, but only 2 of 5 on holdout. Under the declared rule, the holdout was not used to pick another *k*.

**What C04R established:**
- **C04's limit is now measured, not assumed.** In real journeys:
  - Bramble Warden first clears at 33–240 minutes and Prism Swarm at 21–240 minutes. Both are lost at first eligibility, and both work as early goals.
  - Tide Leviathan is usually won at first sight by frequent players (4 of 5) and always by daily players. It is a weak boss, but the line between "falls at first sight" and "a goal" is narrow. *k* 1.1 changed outcomes on some seeds and not others.
- **First eligibility is the wrong observation point.** The lab policy attempts every challenge as soon as it is allowed, and its formations mix leveled Buds with fresh level-1 catches (sorted by species strength, not level). Both make "the first attempt" a noisy measure of difficulty.

**A later attempt** would need to change one of two things:
- the policy's formation choice, to field leveled Buds first; or
- the boss's question itself, so that level alone cannot answer it.

It would also need fresh holdout seeds, because this result has now been seen. Neither change is planned here.

**Harness kept for reproducibility** (tools only, except one behavior-preserving extraction):
- `fightWaves` is exported from `src/game/challenges.ts`, and `attemptChallenge` calls it with the same seed order.
- A read-only `observeChallengeAttempts` hook in `tools/lab/journeys.ts`. It is unset in normal runs, and `lab:smoke` and the journey tests are unchanged.
- `SEED_SETS` is exported from `tools/lab/runner.ts`.
