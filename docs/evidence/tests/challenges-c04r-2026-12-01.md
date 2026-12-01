# Evidence — Challenge difficulty recalibrated against lab journeys (C04R) — 2026-12-01

**Status:** DECLARED (targets, method and candidate procedure committed before any measurement). **Kind:** TEST. **Executor:** Claude desktop session (Opus integration owner; Sonnet implementer). **Issue:** [C04R #58](https://github.com/silveralcid/Idle-Buds/issues/58). **Base:** `main` `9862383` (lab policy 6).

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
