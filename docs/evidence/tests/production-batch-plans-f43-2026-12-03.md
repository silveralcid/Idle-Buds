# F43: save fixed replenishment batches as plans

Date: December 3, 2026, America/New_York. Raw registered receipts use UTC. Scope and acceptance: [F43 #150](https://github.com/silveralcid/Idle-Buds/issues/150), selected under the later implementation continuation and existing conditional small-capability rule. The issue and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own actual publication and merge identity.

## Source and behavior

Starting main: `fd5b994b605e16fc3198d65722a2d6ee60a2d51e`. Branch: `prod/f43-saved-replenishment`. Live main was fetched again before freezing the candidate and remained unchanged; no competing PR was open.

All application checks below ran on clean commit `4015af672a133fec52a2485ce48efc8edc9f5f82`, tree `bddbcd5008e1e535b92b42fa728f135b9a648052`. The working tree remained clean through unit/database, browser and registered static verification. Subsequent changes are documentation only. Publication must construct that reviewed local final tree, compare its SHA, fetch and compare the published branch, then verify the expected PR head/base before normal integration. #150/#6 record those resulting identities without a self-referential commit in this file.

Players can now choose **Save batch as plan** from a positive replenishment calculation before starting it. A separate review shows its captured recipe, counted inventory/pending stock, exact finite cycles and expected output. This review captures current calculation even when an older application confirmation is stale. Once open, its count and locally entered name stay fixed across polling and later stock/work changes. Back returns to current calculation and clears the older application confirmation.

The existing `authorProductionPlan` command stores only one ordinary finite craft order in an explicitly selected plan slot. Existing structural validation, three-slot limits, replacement warnings and bounded slot-conflict checks apply. Known locked recipes can be prepared without becoming eligible to apply. Already-satisfied or malformed requests cannot save zero/invalid orders. Preview, Back and Cancel send no gameplay commands. Separate ordinary plan application retains normal replacement semantics.

Runtime paths are `src/ui/production-replenishment.tsx`, `src/ui/production-chains.tsx` and the small shared `src/ui/fixed-production-plan-save.tsx`. The shared form preserves chain-save labels and behavior; both concrete consumers use it. Reuse includes F39A arithmetic, F41 authoring, `authorProductionPlanReason`, `productionIntentSnapshot`, ordinary orders, existing dialogs and material/worker previews. Saved results can use existing plan editing and F42 setup copying. No new command, persisted target/worker mapping, dependency, migration, scheduler, content or balance change.

## Fresh verification

Environment: Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7, Playwright 1.65.1 and Chromium 158.0.8127.0. Desktop 1280×800 and narrow 390×844 each use their own server/database. Root serialized database/browser/fixed-port wrappers with `VITEST_MAX_WORKERS=1`; no external player data or deployed service was involved.

| Check | Observed result | Scope |
| --- | --- | --- |
| Authoring/replenishment/chains unit and real PostgreSQL | **PASS: 65/65**, six files, 17.97 seconds | 48 unit cases and 17 PostgreSQL cases covering reused structural/application rules, numerical fixtures, persistence, isolation, retries/idempotency, atomic rejection and preservation |
| Actual affected browser acceptance | **PASS: 44/44**, 22 desktop + 22 narrow, zero skips/retries | Five new cases per viewport plus existing authoring, replenishment and chain flows, through real authenticated commands and PostgreSQL |
| Registered lint/typecheck/build | **PASS**, run `20261203T125440Z-27cca464` | Clean candidate unchanged before/after; existing Vite chunk-size advisory remains |
| Repository helpers, documentation and diff | **PASS: 79/79 helper tests**, common links/routes, strict budgets and `git diff --check` | Documentation/helper contracts, separate from application behavior |
| Screenshot inspection | No observed defect at captured positions | Desktop/narrow fixed save review and narrow competing-slot refusal; no horizontal overflow in exercised flows |

Commands:

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/production-authoring.test.ts tests/unit/production-replenishment.test.ts tests/unit/production-chains.test.ts tests/integration/production-authoring.test.ts tests/integration/production-replenishment.test.ts tests/integration/production-chains.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs browser production-replenishment-plans.spec.ts production-replenishment.spec.ts production-authoring.spec.ts production-chains.spec.ts
VITEST_MAX_WORKERS=1 python tools/repo.py verify run --name lint --name typecheck --name build --execute
```

The browser command supplied the verified task-local executable through `PLAYWRIGHT_EXECUTABLE_PATH`; no extra launch flags or LAN skip setting was used.

The new `tests/e2e/production-replenishment-plans.spec.ts` uses literal expected plans: inventory 2, desired 5 and output 1 saves 3 cycles; after another purchase, a fresh save review visibly captures 2 cycles while the old application confirmation still showed 3. Further purchases and a real second-writer queue edit leave that captured 2-cycle plan fixed. Exact persisted-plan equality excludes a target condition and worker mapping. Other cases assert command-free inspection/back/cancel, genuine paused partial cycles, unselected work, full-storage pending output, unchanged inventory/other slots, reload and separate application, real competing-slot refusal, invalid/zero refusal and locked Prism Capture Kit preparation with ordinary application still gated. Existing chain acceptance verifies its extracted save form and exact maker/order persistence. Existing PostgreSQL tests cover the reused authoritative boundary, including duplicate receipts and account isolation; no clone-only unit suite was added.

## Environment failure and review

The earlier scratch dependencies/browser were absent. `npm ci` restored the locked dependencies successfully (242 packages). The standard `npm run setup:browser` attempt failed with CDN 403 before any application acceptance. A bounded fallback fetched `@sparticuz/chromium@158.0.0` through npm; its verified integrity matched the [previously documented package](foundation-reconciliation-f20-2026-12-02.md): `sha512-Rm/Jg2u7SVYAz/GTqAg4IqGoa1VDZEuqW8OPIe92T/vUa32r+Y5nIM7MnkFIXmjkBBEj/4OezoUnU+rsLxYz/g==`. Its packaged binary/libraries were extracted into ignored task-local storage. A fresh Playwright launch and button interaction succeeded using normal Playwright arguments, followed by the actual 44-case browser run. No tracked dependency or browser security setting changed. The existing database wrapper's supported symlink hydration started actual PostgreSQL 18.7 without changing npm's script policy.

Independent read-only review inspected the actual three UI files and five browser cases against the integration base and found no substantive defect. Root also reviewed the diff and inspected screenshots. Application acceptance passed on its first run; no test expectation or runtime correction was needed. No baseline mutation experiment was performed; sensitivity follows from explicit literal state/command assertions and review of the exercised paths.

## Artifacts and limits

Ignored raw logs: `.repo-local/verification/f43-unit-database.log`, `f43-browser.log`, `f43-registered-static.log`, `f43-helpers.log`, `f43-docs.log` and `f43-budget.json`; registered static logs/receipt: `.repo-local/runs/20261203T125440Z-27cca464/`. Browser screenshots are under `.repo-local/playwright-results/`. Bootstrap logs in the primary checkout are `.repo-local/verification/continued-build-install.log` and `continued-build-browser-install.log`. These are local artifacts, not public downloadable evidence.

| Log | SHA-256 |
| --- | --- |
| Unit/database | `49183804d7dcb9932f331d372a975ddab374d8b99caaddc7ac7b230aa87cf8db` |
| Browser | `95500856ec9fdabd2f8021647ff0eaf28b96b6771ad1d4b246878cab893d9365` |

Save schema 4 and battle rules 2 are unchanged. Saving still performs ordinary elapsed-time reconciliation through the existing command path; it does not replace live work or introduce material consumption. A saved batch is fixed intent, not an adaptive target, reservation, restart condition or future stock guarantee. No full Vitest/browser sweep, full registered gate, Lab, content-validation, security audit or cold-restore rerun was performed for this UI-only connection: game/server/tool/dependency contracts are unchanged, and affected unit/PostgreSQL/browser boundaries were exercised. Prior results remain historical and source-bound.

[LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) retains the December 3 `uv_interface_addresses` prerequisite blocker; its suite was **NOT RUN** for F43, and its tests/configuration are unchanged. The historical full registered result remains **FAIL_OR_BLOCKED**. Physical-device and human gameplay acceptance remain unobserved. Broader adaptive targets [#135](https://github.com/silveralcid/Idle-Buds/issues/135), broader chains [#136](https://github.com/silveralcid/Idle-Buds/issues/136) and deferred C05 [#45](https://github.com/silveralcid/Idle-Buds/issues/45) retain their status. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) owns the next exact action.
