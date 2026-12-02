# F27 owned-roster filtering acceptance

**Observed:** December 2, 2026. [Issue #112](https://github.com/silveralcid/Idle-Buds/issues/112) selects this bounded additional foundation. [Creature identity](../../design/bible/05-creature-identity.md) owns the behavior; this report records verification, not new scope.

## Source and scope

- Integration base: `c7ed09e48d677f4aa9f194c185f3766ff2a4c824` (merged F23).
- Runtime implementation: `f0cd6dbc25035513ac8908a8d1e281125b8aaed0`.
- Final browser/test source: `cb4e4e2bfcb395c944adfe7891ef8008e4387505`; the second commit adds screenshot capture only.
- Branch: `fnd/f27-roster-filters`. This report is a subsequent documentation-only commit; the PR/integration writer records the final published head and base.
- Changes: `src/game/compare.ts`, `src/ui/collection.tsx`, existing collection unit tests, new `tests/e2e/roster-filters.spec.ts` and the owning Bible note.

My Buds now combines affinity, production aptitude and status. The existing `isBudCommitted` and `activityAssigned` rules own status: paused/blocked assignments and queued work are committed, while completed work without a queue is available. Protection can overlap any commitment status. Clearing filters keeps comparison selection; hiding an owned Bud keeps it selected, and releasing it removes it. Empty filtered results and an empty account have different guidance. No new commands, persisted fields, catalog definitions, rules versions or balance values were added.

## Fresh results

Environment: Linux x64, Node `24.22.3`, real isolated PostgreSQL `18.7`, Chromium `158.0.8127.0`. Browser executable was the permitted existing alternative binary selected with `PLAYWRIGHT_EXECUTABLE_PATH`; no browser download or hosted GitHub Actions was used.

| Command/check | Observed result | What it establishes |
|---|---|---|
| `node node_modules/vitest/vitest.mjs run tests/unit/collection.test.ts tests/unit/discovery-guidance.test.ts` | 23 passed, including 4 new roster cases | Independent explicit roster IDs for combined aptitude/affinity/status, paused/blocked/running/completed/queued distinctions, protection overlap, ownership changes, stable order and no state mutation |
| `node tools/test.mjs integration discovery-guidance.test.ts` | 2 passed against real disposable PostgreSQL | Existing collection/discovery transactional regression coverage remains passing |
| `PLAYWRIGHT_EXECUTABLE_PATH=<existing Chromium> node tools/test.mjs browser roster-filters.spec.ts collection.spec.ts discovery-guidance.spec.ts` | 10 passed: 5 desktop, 5 narrow | Four new browser cases plus existing comparison, discovery, capture-preference and challenge-guidance cases; real client/server/database |
| `npm run lint` | Passed on final test source | Registered lint checks |
| `npm run typecheck` | Passed; browser wrapper also builds TypeScript and the test browser bundle | Type consistency and actual bundle creation |
| `python3 tools/repo.py docs check` | Passed | Common local links, documentation routes and configuration structure |
| `python3 tools/repo.py docs budget --strict` | Within configured limits, no warnings | Configured context-size estimates |
| `git diff --check` | Passed | Diff whitespace |

The first browser run at `f0cd6db` also passed 10/10. It was rerun at `cb4e4e2` solely to preserve targeted visual evidence, not to hide a failure. No failed or skipped application checks occurred in this packet.

The new browser journey selects combined filters, inspects an empty result, opens a comparison whose selected Buds are hidden, clears filters and sees a protected Bud under Available. It asserts that these operations send no commands and leave Buds, inventory, work, formation, species history and journal unchanged. An actual Stop command removes the paused worker from Working and makes it Available. Releasing a selected free Bud removes only that owned selection while its permanent discovery remains visible in the unchanged species catalog. A fresh account still receives first-catch guidance when filters produce no rows.

## Visual evidence and limits

Desktop `1280 × 800` and narrow `390 × 844` screenshots were captured after scrolling the filter control into view. Inspected `roster-filtered.png` for both sizes and narrow `roster-no-matches.png`: controls wrap, the result/empty explanation and comparison controls remain usable, and automated checks report no horizontal overflow. Seeded discovery notifications can appear over the lower roster card; they do not obscure the filter controls.

Task-local artifacts are under `.repo-local/playwright-results/{desktop,narrow}/roster-filters-combined-ro-a196e-w-actual-commitment-changes-{desktop,narrow}/`, with `roster-filtered.png` and `roster-no-matches.png`. They are ignored runtime artifacts; this report and the tests are the durable repository record.

These checks do not establish human preference, physical phone/controller behavior or LAN deployment acceptance. No new scheduler, persistence or reward engine was exercised because this packet adds presentation-only filtering. Root remains the integration writer; merge status is owned by GitHub and the master tracker.
