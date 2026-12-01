# Evidence — Three-zone challenge ladder (C04) — 2026-12-01

**Status:** IMPLEMENTED and verified locally on the owner's Windows desktop. **Kind:** TEST. **Executor:** Claude desktop session (Opus integration owner; one Sonnet implementer in an isolated worktree). **Issue:** [C04 #23](https://github.com/silveralcid/Idle-Buds/issues/23). **Base:** main after C03 (`1a970b8`).

**References:**
- Melvor Idle dungeons: fixed foes, health carried through the run, and a distinct first-clear reward.
- Super Auto Pets: each fight poses one team-composition question.
- Bible 08: persistent health across rounds for special multi-round PvE, approved November 25, 2026.

## Player outcome and acceptance

The Combat page has a **Challenges** section with three fixed, repeatable encounters, one per zone. Each one asks a team-building question that can be answered with existing Buds and abilities.

| Challenge | Zone | Waves (front first; last is the commander) | Foe scale (attack, health) | Question | First clear | Repeat |
| --- | --- | --- | --- | --- | --- | --- |
| Bramble Warden | Earth | pebbleback, pebbleback, whispermoth | 2.5, 3 | Guard walls: bring Pierce | 6 Portal Compound and the title *Warden Breaker* | 2 Portal Dust |
| Prism Swarm | Glassreach | 1: sparkshrew, sparkshrew, beaconorb. 2: sparkshrew, latticelark, beaconorb | 0.75, 1.5 | Many hits over two waves with no healing between them: Bulwark and Second Wind | 8 Prism Compound and *Swarm Outlaster* | 3 Quartz |
| Tide Leviathan | Hollowtide | breakwater, chantfin, kelpkeeper, roothalo | 1.2, 1.5 | Avenge and Rally snowball: order and Last Gift | One Tide Shell at its maximum bonus (+6) and *Leviathan Tamer* | 2 Tide Kelp |

| Acceptance | Evidence |
| --- | --- |
| One rule source for the command and the UI | `challengeRequirements` in `src/game/challenges.ts` lists four requirements in order: zone unlocked, battle idle, at least one Bud in the formation, and a 30-minute game-time cooldown per challenge. The unit test checks command refusals against the first unmet requirement in six states. The UI shows that requirement's label. |
| Health carries between waves; defeated Buds stay out; foes are fresh | Unit test replays both Prism Swarm waves over seeded states and compares the second wave's starting roster with the first wave's ending health read independently from the events. A reserve Tender's halving is undone before the roster halves it again. |
| First clear once, then repeat; losses grant nothing; never coins | Unit tests: Portal Compound once, then Portal Dust; one Tide Shell only; Prism Compound only after both waves; a loss grants nothing, starts the cooldown and leaves the first clear available; coins and `coinsEarned` unchanged. |
| Deterministic | The same state and command give the same result. Each attempt draws its seed from `eventRandom(state, 'challenge')`, so repeat attempts differ. |
| Preparation matters (≥ 30 pp) | 100 seeded `preparedFixture` saves per row; Bud and combat levels as stated; scrap blade +2 and fiber vest +3. Bramble Warden at level 10: Pierce front (coilbit, pebbleback, tinwhisker, spriglet) **68 %** vs the same-size team without Pierce **29 %**. Prism Swarm at level 12: Bulwark and Second Wind (shardram, pebbleback, latticelark, spriglet) **72 %** vs without (coilbit, tinwhisker, mirrorgill, whispermoth) **38 %**. Tide Leviathan at level 15: five-Bud lineup **84 %** vs its three front Buds **1 %**. |
| Unprepared accounts cannot simply walk through | An unmodified `progressedFixture` (two level-1 Buds) wins at most 6 of 30 attempts on each challenge. |
| Retry and server flow (integration, real PostgreSQL) | A progressed account clears all three through the API. Retrying the same command id returns the same receipt and grants nothing again. A new id inside the cooldown gets 409. After the cooldown, a repeat clear grants only the repeat reward. Patrol, Tender gathering and offline progress still work afterwards. |
| UI (browser, desktop and narrow) | `tests/e2e/challenges.spec.ts`: attempt Bramble Warden, see *Cleared · Warden Breaker*, see the disabled Attempt button showing *Ready in …*, open the wave replay, and confirm there is no horizontal scroll and no page error. |

## What changed

- **Data:** `CHALLENGES` and `CHALLENGE_COOLDOWN_MS` in `src/data/catalog.ts`. Challenges stay outside `CATALOG`, so item-index and lab-content inventories are unchanged.
- **Rules:** `src/game/challenges.ts`.
  - The command `attemptChallenge { challengeId }` is validated and added to the MCP schema.
  - The optional `challenges` record in the save stores attempts, clears, `firstClearAt`, `lastAt` and the last attempt's per-wave results.
  - The field is absent by default, so there is no save version, migration or database change.
  - Rewards use the existing award lanes, so a full bag spills to pending rewards.
- **Battle rules:** the shared resolver is unchanged and `RULES_VERSION` stays 2. Foe units are base species stats times the challenge's scale, and the foe commander is not a Tender.
- **Fixture:** `preparedFixture` in `tools/fixtures.ts` builds a progressed account with a chosen formation and level. It is used by unit, integration and browser tests.

## Verification

Same desktop environment as [G02](goals-g02-2026-11-30.md). The unit suite `tests/unit/challenges.test.ts` passed 14/14 on the worktree. Integration, browser, the registered gate on the delivered head and the post-merge receipt are recorded in the pull request and the issue #6 checkpoint.

## Limits

- **Mid-game level is assumed, not measured.** "Mid-game" was taken as Bud and combat levels 10–15 with tier-1 gear. It was not cross-checked against lab fresh-journey 24 h accounts, and the lab policy never attempts challenges, so pacing milestones are unaffected and unmeasured here. *Measured December 1, 2026 in [C04R](challenges-c04r-2026-12-01.md):* in lab journeys, Bramble Warden and Prism Swarm first clear at 21–240 minutes, and Tide Leviathan is usually won at first sight. A 10 % harder Tide failed its holdout, so the foe scales are unchanged.
- **Team size dominates.** A full five-Bud lineup clears Tide Leviathan at 80 % even without Last Gift. The order and Last Gift question is weaker than the other two, and balancing it is left to C05 (#45).
- **No healing or consumables between waves.** Rewards and titles are recognition and crafting inputs only. No leaderboard, timer or coin reward was added.
