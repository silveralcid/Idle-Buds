# F37: fixed earned-skill mastery milestones

**Date:** 2026-12-02. **Issue:** [#130](https://github.com/silveralcid/Idle-Buds/issues/130).
**Branch:** `fnd/f37-mastery-milestones`. **Base:**
`5ddf21d7cfc1562dad18d0253ddc31aae75ab5df`.
**Initial acceptance candidate:** `eb37b3433fcbba27bd4cf9ce488a44b81c499d5a`.
**Combined acceptance candidate:** `3b678515a7d5adb3c04dc26be7049a61f9f2b876`,
including integrated main `75b93efb711128285227f41820f8afc5585d048c`.
F37 runtime source is unchanged from `d92fc8f9618a9fe5a3cac0460e446d7a437c163e`;
the initial follow-up corrects browser selectors only. Both history-preserving
integration merges leave the F37 model, Statistics component and tests intact.
Integration remains the root writer's responsibility; local verification does
not imply deployment or release.

## Fixed contract and reuse

The existing objective model adds 14 optional v1 milestones:

| IDs | Fixed criteria | Progress |
|---|---|---|
| `mastery:production:25:v1` | Mining, Woodcutting, Fishing, Farming, Crafting, Cooking and Synthesis each at level 25 | Skills meeting the target, of 7 |
| `mastery:combat:22:v1` | Melee, Ranged, Resonance and Vitality each at level 22 | Skills meeting the target, of 4 |
| `mastery:crafting:41:v1` | Crafting level 41 | Current level, capped at 41 |
| `mastery:skill:<Skill>:99:v1` | Each of those 11 named skills individually at level 99 | Current level, capped at 99 |

The numbers and skill IDs are literals for these versions. Production 25 and
combat 22 follow current higher-tier content requirements; Crafting 41 matches
the present gear-roll mastery cap (`1 + 0.4 / 0.01`). These are recognition goals,
not new gates or bonuses. Future skills, content requirements and mastery-rule
changes cannot silently raise v1 completion criteria. Changed criteria require
a new objective ID/version.

`src/ui/objectives-model.ts` reads earned Tender levels using the existing
`levelForXp`. It preserves the existing eight collection/challenge objectives
and the `objectiveMilestones(state): Milestone[]` API. Optional `masteryGroup`
metadata supports a bounded Statistics presentation. Missing targets name the
current level and required level, with existing production/combat navigation.
No completion date is reconstructed. Bud levels, equipment, inventory,
aggregate lifetime totals and journal messages cannot complete these goals.

`src/ui/statistics.tsx` adds one collapsed mastery section, with progression,
production level-99 and combat level-99 groups plus completion-status filtering.
At most seven mastery cards appear in a selected group. Existing cards remain
visible. The same card and existing `PinButton` connect the new stable IDs to
the existing three account/browser pins and Outpost resolver.

No new reward, claim, save field, preference field, command, database migration,
dependency, XP curve, balance value or release content was added. Save version
4 and battle rules version 2 remain unchanged. Reuse was preferred over a new
achievement or tracking subsystem.

## Fresh checks

| Check | Result |
|---|---|
| `npm run lint` | PASS on combined candidate `3b67851` |
| `npm run typecheck` | PASS on combined candidate `3b67851` |
| `npm run build` | PASS on combined candidate `3b67851`; the browser wrapper also rebuilt the production client |
| `VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/mastery-milestones.test.ts tests/unit/objectives-model.test.ts tests/unit/pins-model.test.ts tests/unit/statistics-model.test.ts` | PASS: 33 tests, 4 files on combined candidate `3b67851` |
| `node node_modules/@playwright/test/cli.js test --list mastery-milestones.spec.ts objectives.spec.ts pinned-objectives.spec.ts statistics.spec.ts` | Discovery: exactly 14 tests in 4 files, 7 per viewport; not acceptance |
| `PLAYWRIGHT_EXECUTABLE_PATH=<qualified Chromium> VITEST_MAX_WORKERS=1 node tools/test.mjs browser mastery-milestones.spec.ts objectives.spec.ts pinned-objectives.spec.ts statistics.spec.ts` | PASS: 14/14 on exact combined `3b67851`; 7 desktop and 7 narrow. Initial corrected `eb37b34` also passed 14/14 |
| `git diff --check` | PASS |
| `python3 tools/repo.py docs check` and `python3 tools/repo.py docs budget --strict` | PASS |

Ten new unit cases include independent boundary fixtures immediately below, at
and above 22, 25, 41 and 99. The exact Tender XP thresholds are respectively
6,637; 9,978; 59,539; and 5,967,588, independently calculated with rational
arithmetic from `floor(8 × (L − 1) × L × (21/20)^(L − 10))`. The tests use those
literals rather than calling the production threshold helper to predict itself.

Other assertions cover mixed qualifying/missing skills, clamping at 99,
versions 1–4 through existing level-preserving migrations, JSON reload, no
mutation or invented completion dates, fixed results under synthetic future
skill/content/mastery changes, pin resolution/duplicate prevention/limit, and
safe handling of unknown future versions. Synthetic catalog edits are confined
to a test fixture and restored in `finally`; no alternate catalog ships.

### Real browser/database boundary

The corrected and final combined runs used Node 24.22.3, Chromium 158.0.8127.0 and PostgreSQL 18.7
through the repository wrapper. Desktop 1280×800 and narrow 390×844 ran against
separate disposable databases and real authenticated Fastify servers. The
qualified executable was
`/workspace/scratch/124b994164cf/idle-buds/.repo-local/browser-package/extracted/chromium`.
No browser cases were skipped. The initial corrected project durations were
35.0 and 32.1 seconds; final combined durations were 36.5 and 33.4 seconds.

Four new browser cases cover the collapsed section, exact current/missing level
labels, three bounded card groups, complete/in-progress filters including the
empty result, pin limits, reload, unpinning, account isolation and existing
gameplay navigation. Reads, filters, pins and navigation issue zero gameplay
POSTs and preserve authoritative state except normal `lastAt` reconciliation.

One deliberate ordinary Capture Kit crafting command produces the independently
expected 12 XP: 59,538 becomes 59,550, crossing level 41 at 59,539. Without
reloading first, the Outpost pin changes from 40/41 in progress to 41/41 complete.
Reload retains completion; no extra command, reward or claim is issued by
tracking. Ten existing objective, pin and Statistics browser regressions also
pass, including real hatching, challenge records and stable upgrade targets.

Four screenshots from each passing run were inspected: the new mastery card and its completed
Outpost pin at both viewports. Text and controls wrap within the narrow layout.
All new browser cases assert no horizontal overflow. Successful images are in
`.repo-local/playwright-results/`; the initial corrected log is
`.repo-local/f37-browser-corrected.log` and the final combined log is
`.repo-local/f37-browser-main-75b93ef.log`.

The root integration writer independently reviewed the model and Statistics
source at `d92fc8f` and found no blocker in fixed criteria, clamped earned levels
or preservation of the existing objectives. That runtime source is unchanged
in the accepted browser candidate.

## Failed attempts and correction

The first logging redirection failed because this new worktree did not yet have
`.repo-local`; no check ran in that invocation. Creating the ignored log
directory resolved that setup omission.

Two typecheck invocations during test authoring reported TS2542 at the synthetic
future-node fixture because the catalog export has a readonly index signature.
The test now explicitly obtains a mutable fixture view and removes the added
node in `finally`, matching the existing future-content test pattern. Runtime
code and expectations were unchanged. The failed logs remain in
`.repo-local/f37-types-tests.log` and `.repo-local/f37-types-browser.log`.
Unit execution and build only started after typecheck passed.

The first browser run on `d92fc8f` passed all ten existing objective/pin/Statistics
cases. Four new mastery cases failed before changing filters: exact `getByLabel`
queries included the implicit label's option text and did not resolve. Captured
accessibility trees showed the correct `combobox` names, `Mastery group` and
`Mastery status`. Commit `eb37b34` changes those nine selector uses to exact named
combobox roles. All assertions and runtime source remain unchanged. The original
log is `.repo-local/f37-browser-first.log`; screenshots and traces were preserved
under `.repo-local/playwright-first-failed/` before the corrected run.

## Reconciliation with integrated F32/F33 main

At the root integration writer's request, the lane merged `origin/main` at
`573ec5d0c2496dcede4e87e955eb3d73aba96335` (F32 integrated, including preceding
F33) with a normal history-preserving merge:
`7918a12062808a554fff57f030033e191e6072e9`. Its other parent is the accepted
F37 lane checkpoint `a666b2fff4b01825d7602b682338e4b753ca90eb`.

The merge had no conflicts. Inspection confirmed that F37's model, Statistics
component and tests were unchanged by the incoming work; the difference from
the integration base contains only the F37-owned files. The fixed mastery
contract was added to `docs/design/bible/06-progression-and-production.md`.

On this merged source, the same four-file focused unit command passed **33/33**.
Fresh lint, typecheck, documentation checks, strict documentation budget and
`git diff --check` all passed. Logs use `.repo-local/f37-*-main-573ec5d.log`.
No new failure occurred. Browser tests were deliberately **NOT RUN** after this
merge because another lane held the coordinated browser lock. The earlier
14/14 browser receipt remains identified with `eb37b34`; the final combined
acceptance after F34/F35 integration is recorded below.

## Final reconciliation and acceptance after F34/F35

The lane merged main `75b93efb711128285227f41820f8afc5585d048c` after F34 and
F35 integrated. Normal merge `3b678515a7d5adb3c04dc26be7049a61f9f2b876` has
parents `f897a57f27ecf987f5540701e086c398b49e3d98` and that main checkpoint.
The only conflict was adjacent appended sections in
`docs/design/bible/06-progression-and-production.md`. Resolution retains both
complete contracts, ordered F35 production recovery followed by F37 mastery.
There were no runtime conflicts; diff inspection confirmed the F37 model,
Statistics component and tests were unchanged.

The root writer granted the browser lock for this exact combined source.
Focused units passed **33/33** in four files; actual browser acceptance passed
**14/14**, seven desktop and seven narrow, against disposable PostgreSQL and
authenticated servers. No new failure occurred. The lock was released as soon
as the browser run completed. Fresh lint, typecheck and production build also
passed. Documentation validation, strict budget and whitespace checks passed
after this receipt update. Logs use `.repo-local/f37-*-main-75b93ef.log`.
The following receipt commit changes documentation only; it does not change
the accepted implementation or tests.

## Limits and handoff

This lane does not claim standalone PostgreSQL integration-suite, Lab, pacing,
restore, LAN, physical controller/phone or human enjoyment acceptance. The
feature is a read model using unchanged persistence and commands; root owns
the broader combined gate and canonical contract/tracker updates. Raw task
logs belong in ignored `.repo-local/f37-*.log`.

Next action: the sole root integration writer verifies the published candidate
and integration base, integrates this lane and updates the master tracker.
The final combined browser gate is satisfied at `3b67851`; any newer runtime
changes require proportional review. Browser ports have been released to the
next coordinated feature.
