# F30: pinned goals and milestones

December 2, 2026. Issue [#116](https://github.com/silveralcid/Idle-Buds/issues/116), master [#6](https://github.com/silveralcid/Idle-Buds/issues/6). Base `a38febe97f8c1374bb5311c998e8f04bac108a05`; implementation candidate `716a7353af966f5db22c8223914f25edad14433e`, branch `fnd/f30-pinned-objectives`. Integration and any subsequent verification head are recorded by the PR/master, not inferred from this lane receipt.

## Delivered behavior

Players pin up to three existing goals or milestones from Outpost suggestions and Statistics, inspect their current progress in the Outpost, follow existing action links, and unpin. Account/browser preferences persist only stable identifiers. The three-pin limit follows the existing three-goal shortlist and three saved-configuration slots. Duplicate IDs and malformed fields are bounded; unknown or retired IDs remain removable and never become completed by inference. The same account's pins survive reload and do not appear when another account signs in to that browser.

Existing goal builders now optionally resolve a selected level, upgrade rank, zone, blueprint, challenge or species target, so a changed shortlist does not replace the chosen goal. Completion derives from earned levels/ranks, unlocked zones, discoveries and first-clear records. Existing milestone IDs/conditions remain unchanged. Level targets do not promise that other zone/blueprint conditions are met. Transient technique and breeding suggestions are not pinnable because existing saves cannot reliably reconstruct their historical completion; no new counters or historical dates are invented.

The implementation reuses the existing account preference hook, goal requirements, objective model, Outpost cards, Statistics and action routes. No game command, save migration, reward, scheduler, balance value or content definition changed. Authoritative progress, equipment and journal state are untouched by pin/view/navigation actions.

## Fresh verification

Environment: Linux x64, Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7 and Chromium 158.0.8127.0. Existing wrapper and task-local browser binary were used. Browser projects owned independent database clusters and servers; no owner accounts or databases were accessed.

| Check | Result | Coverage |
|---|---|---|
| `VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/pins-model.test.ts tests/unit/objectives-model.test.ts tests/unit/goals.test.ts tests/unit/journal-notify.test.ts` | **69/69 passed**, 4 files | Independent pin limit/normalization, fixed target retention, exact material shortfall, real upgrade-command completion, level/zone/blueprint progression, known discovery and first-clear facts, unknown/prototype/transient IDs, existing goals/objectives/preferences regressions |
| `node tools/test.mjs browser pinned-objectives.spec.ts objectives.spec.ts` with `PLAYWRIGHT_EXECUTABLE_PATH` | **8/8 passed**, 4 desktop and 4 narrow | Three new scenarios plus existing milestone scenario per viewport; actual pin/unpin, limit, reload, navigation, real hatch, real upgrade purchase, same-browser account switching, malformed/duplicate/retired preferences, no unintended gameplay-command POSTs, economic/journal invariance and no horizontal overflow |
| Lint and TypeScript | **PASS** | Changed UI, helpers and tests; browser wrapper also typechecked the exact candidate |
| Vite production test build | **PASS** | Exact candidate built by the browser wrapper |
| Documentation links, strict budget, whitespace | **PASS** | Source candidate owning documentation; budget reported no warnings |
| Visual inspection | **Observed** | Desktop and narrow full-page screenshots: legible cards, usable controls and no clipping/overflow; existing journal toasts were visible |

The browser command ran on the committed implementation candidate above and exited zero. Raw local log: `.repo-local/f30-browser.log`; screenshots under `.repo-local/playwright-results/{desktop,narrow}/`. The evidence-file addition changes documentation only after that runtime verification. An initial shell redirection failed before running the wrapper because its local log directory did not yet exist; creating the ignored directory resolved it. An accidental unit invocation selecting all units was canceled before results and is not counted; the named focused command above was run successfully instead.

## Limits and continuation

No new real-database integration test is required for a preference-only feature; the browser acceptance used real authenticated state and database persistence, and existing command rules own gameplay mutation safety. The full application suite, LAN browser cases, physical phone/controller checks and human usefulness were not executed in this lane. Existing LAN issue [#120](https://github.com/silveralcid/Idle-Buds/issues/120) remains independent. Pins are local to this browser/account and reset with interface preferences; they are not synchronized between devices.

Next: independent diff review, verify the published PR head against live main, integrate through the sole coordinator after applicable acceptance, then update issue #116 and master #6. Stable milestone consumers such as reliable mastery levels can reuse these controls in separately selected work without another tracking system.
