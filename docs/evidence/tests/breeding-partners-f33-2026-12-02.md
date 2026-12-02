# F33: owned breeding partner planning

December 2, 2026. Issue [#123](https://github.com/silveralcid/Idle-Buds/issues/123), master [#6](https://github.com/silveralcid/Idle-Buds/issues/6). Base: `8cc7157150d57846a84b4210ce1a75f829a34d16`. Branch: `fnd/f33-breeding-partners`. This is implementation-lane evidence; the PR and master retain published-head/base verification and actual integration status.

## Player outcome and reuse

Nursery now keeps planning available while Buds are committed or another pair is breeding. After explicitly choosing an owned primary parent, players can inspect compatible, currently available or all owned partners. Cards show sex, breeding group, trait, each actual IV, both parents' commitments, expected offspring species and the canonical blocking reason. Available partners sort first. Eight matching cards appear initially, with a control to show the remaining matches. Compatible but unavailable partners can be selected for planning; Begin breeding remains blocked until the existing requirements are met.

`src/ui/breeding-partners-model.ts` reuses `compareBuds`, its existing `breedingPreview` result and `itemCount`. Compatibility is separate from temporary availability. `src/ui/breeding-partners.tsx` receives local selection/inspection callbacks and no gameplay-command callback. The existing Compare Buds dialog supplies both parents' IVs, traits and unchanged base/enhanced inheritance odds. No replacement genetics or comparison model is introduced.

`src/ui/collection.tsx` resolves each proposed parent against the currently owned roster on every render. Missing or escrowed parents disappear from the live selection and their comparison closes. Self-pairing is excluded. Requested enhancement stays explicit when stock is absent; the UI does not silently downgrade it to ordinary breeding. Only the existing Begin breeding action submits the authoritative command, including the requested enhancement flag. Protected Buds remain eligible under the existing rules. The primary parent determines offspring species, including existing asexual exceptions.

No authoritative command, production rule, inheritance probability, timer, catalog entry, save field, database migration or dependency changed. Save version 4 and battle rules version 2 remain unchanged. No account data was reset.

## Fresh verification

Environment: Linux x64, Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7, Playwright 1.65.1 and Chromium 158.0.8127.0. Browser invocations used `VITEST_MAX_WORKERS=1` and the qualified task-local `PLAYWRIGHT_EXECUTABLE_PATH`. The existing wrapper isolated each viewport's database/server. All accounts were disposable fixtures.

Runtime implementation is `e6d4fa3`; test corrections at `ba6cd13965ea12eb0d41c4db70df5e28a6d5b1e5` and `b3fce8ab3b6ad2fe70679734e83fb5cbc6515bfa` leave runtime unchanged.

| Check | Actual result |
|---|---|
| `VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/breeding-partners.test.ts tests/unit/collection.test.ts tests/unit/breeding-validation.test.ts` on `ba6cd139` | 37/37 pass across three files, including nine new partner-planning cases. |
| `npm run typecheck`, `npm run lint` on `ba6cd139` | Pass. |
| `node tools/test.mjs browser breeding-partners.spec.ts collection.spec.ts world.spec.ts` on `ba6cd139` | 8/10 pass. All four new planner cases, two collection regressions and two Trail Stew cases passed. Both existing world breeding cases failed on a reproduced ambiguous Partner locator. The overall invocation failed. |
| `node tools/test.mjs browser world.spec.ts` on `b3fce8a` | 4/4 pass after the test-only Partner locator correction, two per viewport. The original breeding/hatching, trading, cooperative and ranked assertions remain intact. |
| Browser wrapper TypeScript and Vite production-test build | Pass on both invocations. |
| Screenshots and width assertions | Desktop 1280px and narrow 390px planner screenshots inspected; cards and controls wrap within the viewport. Existing transient notifications are present in the captures. Both viewports pass the horizontal-overflow assertion. |
| `python3 tools/repo.py check --tests` | Static repository checks and all 79 helper regressions pass. These are separate from gameplay evidence. |
| `python3 tools/repo.py docs budget --strict`, `python3 tools/validate_migration.py`, `git diff --check` | Pass; no documentation budget warnings and migrated source integrity preserved. |

### Failures retained

The first unit run failed during setup because a continuous order cannot have a queue. Making the initial order finite exposed a second setup error: a Bud's queue cannot switch from Woodcutting to Farming. The corrected fixture uses finite Woodcutting orders, explicitly asserts the paused activity and queued order, and retains the original unavailable-while-assigned and available-after-stop expectations. No rule or expected availability result was weakened.

The original world test's `getByLabel('Partner')` resolved six elements after primary selection: the intended select, new planner region, filter and three cards. Both desktop and narrow failed at `selectOption`, before breeding. Only the two Partner queries changed to the exact combobox role and name. Original failed artifacts are retained in ignored `.repo-local/f33-first-browser-results/`; the passing world rerun is in `.repo-local/playwright-results/`. No production workaround was added for the test.

## Acceptance meaning and limits

Independent fixtures use a Female Pebbleback with IVs 2 and Stalwart, Male Spriglet with IVs 8 and Diligent, same-sex and different-group alternatives, a formation-committed partner and two asexual Orb species. Expected counts, reason strings, offspring direction and 40/40/20 versus 45/45/10 IV odds are fixed in the tests. Trait odds remain 40/40/20. Other cases cover protection, paused/queued work, changed tonic stock, occupied breeding, full egg storage, self exclusion, missing/foreign primary IDs and sold parents. The pure-model test compares the complete input state before and after preview.

Actual browser interaction filters and compares partners, checks modal focus restoration, selects a partner and enhancement without issuing any gameplay command, and confirms unchanged owned Buds/inventory plus no active breeding. Begin breeding then issues exactly one command, consumes exactly one of two tonics, persists the expected enhanced pair and survives reload. A second case keeps a requested enhancement blocked at zero stock and uses the real authenticated market command to escrow a selected partner and primary; the live pickers and comparison clear and Begin stays disabled. These are real browser/API/PostgreSQL boundaries, not mocked transport.

No new server contract required a separate PostgreSQL integration suite; the browser tests exercised the unchanged authoritative breeding and escrow commands with real PostgreSQL. Cross-account missing IDs are covered by the pure model; this packet did not add a separate second-account browser test. Existing account-keyed app mounting remains unchanged. No claim is made about inherited offspring quality, player enjoyment or retention. Physical controller, owner phone, home LAN and human experience remain separate acceptance; [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) is unchanged.

## Handoff

Coordinator read-only review of the runtime diff at `ba6cd139` found no blocking source findings and accepted the subsequent selector correction after reproduced ambiguity. The final lane commit adds evidence and the owning Bible link only. Next: coordinator verifies the final published head against live main, runs affected combined checks as required, publishes and integrates under the owner's explicit authorization. No GitHub writes or merge were performed by this implementation lane.
