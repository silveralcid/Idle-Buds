# F55 compared-pair breeding and combined qualification, December 3, 2026

## Outcome and exact source

[F55 #177](https://github.com/silveralcid/Idle-Buds/issues/177) lets the player begin breeding the exact pair inspected in Collection comparison. A remains the primary parent, B remains the partner, and enhancement is an explicit optional choice defaulting off. Existing breeding requirements, command authority and transaction receipts remain authoritative. The combined candidate includes the integrated queue-action preservation correction #176.

| Identity | Exact source |
| --- | --- |
| This continuation's starting main | `e87cb580c8e74079ef838213d117a5e2db37817e` |
| Actual #176 integration base | `2494cce7043d131bab83a4f932aee4f883970214` |
| F55 development | `cf0ebc446fc0984f3a7f7800e3d1408439ba8ce6` |
| Clean actual-base reconciliation | `3c8f25eb8ffb6584426550ef667074208c1bc010` |
| Reconciled tree | `c1e0c8dd0c73bc292aa82999ec111a480aaa6760` |
| Second full-suite candidate | `23df2478854942a9e543138dfe79ee96c1f4d458` |
| Second full-suite tree | `3c794f94a18b5b61850bea7ac78fa11b80e5aa64` |
| Final affected/static qualified candidate | `64389a16c1c05201949ebf7b06391cdc8a6999e5` |
| Final candidate tree | `144577ce477bdde7b6be30216c23cdffa8a0e8cd` |
| Branch | `feat/breed-compared-pair` |
| Initial full registered run | `20261203T230313Z-f6ff299e` |
| Second full registered run | `20261203T232953Z-e860089d` |

#176 merged through [PR #178](https://github.com/silveralcid/Idle-Buds/pull/178), published `09143a122eeedcf870d6f278dc3356ffe069726f`, reviewed local `3cb9978091d8ba2f0de5df3cc2e113cf26b5f544`, with equal reviewed/published/merged tree `ed0ae3d3eb4d75c0a83e2b362f42aac14aa59eb2`. Its [receipt](queue-action-confirmation-2026-12-03.md) retains 185 affected automated and 52 affected browser passes, four reproduced baseline browser failures, the test-only market rounding correction and type-only test fixture correction. These are separate from F55 acceptance.

F55 normally merged actual #176 main into its development branch without conflict. The merge has those two exact parents; its complete delta from actual main contains only `src/ui/collection.tsx`, the new browser suite and the breeding design owner. All three files are identical to the reviewed development source; every other file matches actual integrated main. Independent review verified this boundary. Affected automated/browser checks and the initial full gate exercised clean reconciliation `3c8f25e`. The initial full gate exposed the existing queue-test read-pressure failure detailed below. Second full candidate `23df247` changes only that browser test; application, server, tools, dependencies and configuration are identical to `3c8f25e`. Its full suite passed all ordinary cases but retained LAN and lint failures. Final candidate `64389a1` moves one observer-error check outside `finally`; gameplay assertions and the successful observer path are unchanged. The exact final candidate receives affected unit/PostgreSQL/browser qualification, selected registered lint/types/build/Lab/content, helpers and cold restore, recorded separately below. The final candidate remained clean after those checks; source comparison confirms only that single cleanup relocation after the second full run. Final evidence, completed-plan and continuation updates are documentation only; runtime, tests, tools, dependencies and verification configuration remain identical to the qualified candidate. #177 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own exact final reviewed/published/merged identities.

Both full registered receipts bind identical clean source before and after. The final selected registered receipt likewise binds clean `64389a1`. Their generic remote-freshness and PR-state fields remain `NOT_VERIFIED`; root's fresh GitHub/base reconciliation is separate. Root fetched live main and inspected open PRs before final qualification: main remained `2494cce7043d131bab83a4f932aee4f883970214`, with no open PR or competing writer. Publication must independently fetch and compare the complete reviewed tree before normal integration.

## Behavior and reused foundations

`ComparePanel` in `src/ui/collection.tsx` receives the existing command/disabled props only from Collection. It displays exact A/B names and IDs, primary direction, canonical offspring species, the existing 90-second parent commitment and separate egg incubation, and physical Brood Tonic availability. Existing comparison and inheritance helpers remain the source of the displayed facts. The optional enhancement checkbox defaults off and never silently falls back to plain breeding after stock changes.

The Begin breeding action submits only the existing breed command's primitive parent IDs and enhancement boolean. It locks another submission while the request is unresolved. Success closes the comparison; an unconfirmed result retains Close and the existing original-request retry path. Ownership loss cannot substitute a similar owned parent. Canonical sex/group, work/formation, occupied-breeding and egg-capacity blockers remain authoritative, including races after the click. Protected parents retain their existing breeding eligibility. Nursery comparison remains read-only and its original breeding form remains available.

Inspection, skill selection, enhancement choice, polling and cancellation issue no gameplay command. Applying breeding preserves owned parents, unrelated partial/paused work, awarded pending output, saved plans/setups/presets and published defense except ordinary elapsed-time reconciliation. F55 adds no rule, command, persistence field, new genetics, resource cost or timer. The [breeding owner](../../design/bible/07-breeding.md#breed-an-exact-compared-pair-f55-december-3-2026), [Current Release](../../project/CURRENT-RELEASE.md#conditional-continuation-queue-safety-and-f55-compared-pair-breeding) and [completed plan](../../plans/completed/queue-safety-compared-breeding-2026-12-03.md) own scope.

## Initial combined failure and controlled correction

Initial registered `20261203T230313Z-f6ff299e` ran on clean `3c8f25e` from `2026-12-03T23:03:13+00:00` to `2026-12-03T23:26:18+00:00`. It remains **FAIL_OR_BLOCKED**: 1,024 automated tests across 98 files passed in 390.09s, and 359 ordinary browser cases passed. Desktop reported 180 passes and its LAN failure; narrow reported 179 passes, its LAN failure and a queue-completion test failure. The test slot exited 1 after 1373.986s, within the unchanged 1500s budget. Other five registered slots passed, including four Lab cases/34 assertions and content with no errors/warnings. Its receipt binds identical clean source before and after; this failed run is not rewritten by later results.

The captured narrow queue trace shows actual HTTP 429 from the existing 240/minute state-route limit. Its first recorded browser state response had only 57 reads remaining and 21 seconds to reset. The test then generated 40 successful direct reads alongside 17 successful UI reads; the failed direct response and UI response reported zero remaining, one second to reset and Retry-After 1. The JSON error body contains the expected message and no player state. The test's unchecked state helper dereferenced that absent field. The last successful response showed Scrap Blade running and the expected Fiber Vest already awarded; this trace does not show wrong queue execution or lost output.

Root reproduced the failure on unchanged starting main `e87cb580`, using an untracked copy of the original queue test. Its sole controlled setup addition issued 200 real unauthenticated state reads and asserted 40 remaining under the unchanged 240/minute limit. Both desktop and narrow then reproduced the same absent-state dereference after HTTP 429, in 14.9s and 14.5s. This deliberately constrained headroom establishes the same failure mechanism, not an exact replay of the original window timing; the controlled failures reported Retry-After 46. Application, original tracked test, server limits and wrappers were unchanged.

The independently reviewed correction changes only `tests/e2e/queue.spec.ts`. It observes the UI's own completed state responses beginning before reload, retaining every exact order, material, output, gear and count assertion and all original timeouts. Local 500ms checks no longer issue duplicate HTTP requests. Retained direct reads require HTTP 200 and a state payload. The observer permanently records and rethrows any completed HTTP error or decoding failure, so a later success cannot hide a 429; normal navigation-aborted requests are not completed responses. It removes the listener in cleanup and retains the final direct authoritative read.

On the same unchanged baseline application and identical 200-read preload, the corrected test passed both viewports: desktop 28.7s case/30.5s project and narrow 28.5s case/30.4s project. No request limit, assertion, timeout, automatic retry or gameplay behavior was relaxed. The controlled fixture was removed from the test directory and retained as ignored evidence. Root then committed only the reviewed normal test correction as `23df247` and ran the full combined gate again to verify it in the actual suite. The second full run began `2026-12-03T23:29:53+00:00` and finished `2026-12-03T23:53:10+00:00`. It passed 1,024 automated tests and all 360 ordinary browser cases, with exactly the two genuine LAN browser failures. It also caught an `oxlint` error in the observer cleanup: throwing inside `finally` could replace an earlier assertion failure. Its overall **FAIL_OR_BLOCKED** therefore retains both lint and LAN failure; it is not relabeled as a LAN-only receipt.

Final candidate `64389a1` moves the sticky observer-error throw immediately after `finally`, preserving the original failure if the try body already failed and failing on any latched observer error after a successful body. Independent review confirmed that no success assertion, observer error detection, timeout or application code changed. Exact-candidate affected tests, static checks and restore below resolve that remaining change. A third whole-suite run was not executed: the complete suite already exercised identical application code and successful queue-test behavior; the final affected browser run directly exercises the changed helper. Full-suite totals remain attributed to `23df247`, not presented as a new full run on `64389a1`.

## Executed checks and their source boundaries

Root serialized database, browser, Lab and fixed-port wrappers. Within the supported browser wrapper, desktop and narrow run concurrently against separate servers/databases; each viewport project remains serial. The pure Python repository helpers ran independently without a server. Runtime: Node 24.22.3, npm 11.19.1, disposable PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0 at `/workspace/scratch/f2898f87c0c6/idle-buds/.repo-local/browser-package/extracted/chromium`. Application suites use `VITEST_MAX_WORKERS=1`; no external DATABASE_URL or IDLE_BUDS_LAN_BROWSER_BLOCKED flag is configured.

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/collection.test.ts tests/unit/breeding-partners.test.ts \
  tests/unit/progression-breeding.test.ts tests/integration/server.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser compared-breeding-action.spec.ts collection.spec.ts \
  breeding-partners.spec.ts condensation-confirmation.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck --name test \
  --name build --name lab --name content --execute
# Final 64389a1 after the test cleanup correction:
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/collection.test.ts tests/unit/breeding-partners.test.ts \
  tests/unit/progression-breeding.test.ts tests/integration/server.test.ts \
  tests/unit/queue-action-confirmation.test.ts tests/integration/queue-action-confirmation.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser compared-breeding-action.spec.ts collection.spec.ts \
  breeding-partners.spec.ts condensation-confirmation.spec.ts queue.spec.ts \
  queue-action-confirmation.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck \
  --name build --name lab --name content --execute
VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore
python3 tools/repo.py check --tests
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

| Check | Observed result |
| --- | --- |
| Affected actual-base automated | **PASS: 65/65 across four files**, 32.77s, including real PostgreSQL server acceptance |
| Affected actual-base browser | **PASS: 32/32**, 16 per viewport, 1.5m each; six new F55 flows and ten existing shared flows per viewport |
| Independent source and expectations | No concrete remaining defect; actual-base merge and exact parent/tonic/retry expectations reviewed |
| Second full automated on `23df247` | **PASS: 1,024/1,024 across 98 files**, 384.59s, including real PostgreSQL and tool/MCP |
| Second full ordinary browser on `23df247` | **PASS: 360/360**, 180 per viewport; desktop 16.2m, narrow 16.6m |
| Genuine LAN cases on `23df247` | **FAIL: two**, before gameplay at genuine `uv_interface_addresses` |
| Second full test slot | **FAIL: exit 1**, 1386.818s within unchanged 1500s budget |
| Second full static/Lab slots | Lint **FAIL** (`no-unsafe-finally`); typecheck/build/Lab/content **PASS** |
| Final `64389a1` affected automated | **PASS: 80/80 across six files**, 39.50s, including real PostgreSQL |
| Final `64389a1` affected browser | **PASS: 48/48**, 24 per viewport; desktop 2.4m, narrow 2.3m, including the changed queue observer and exact-pair families |
| Final `64389a1` selected registered checks | **PASS**: lint/typecheck/build/Lab/content; selected run `20261204T000040Z-1dd78590`, 00:00:40–00:00:51 UTC December 4 (December 3 in America/New_York), clean source before/after |
| Lab/content detail | Final selected run: **four Lab cases/34 assertions**, no failed assertions; content **zero errors/warnings** |
| Second full registered overall | **FAIL_OR_BLOCKED**, retaining lint and LAN failures; final separate static pass resolves lint without rewriting this receipt |
| Separate real cold restore | **PASS on clean `64389a1`**, three-account cold backup/restore and 3/3 restored save loads |
| Repository helpers/static | **PASS: 79/79**, 4.734s, plus template static checks on final `64389a1`; earlier runs were 79/79 in 4.485s on `23df247` and 4.816s on `3c8f25e` |
| Final documentation/source checks | **PASS**: documentation links/routes, unchanged strict context budgets and whitespace; final delta from `64389a1` is documentation only |

Focused counts overlap the full totals and are not added together. No cases were skipped and no automatic Playwright retries were configured. Source corrections and their manually rerun checks are explicitly separated above; contrast-audit skipped text elements are not skipped browser cases. No F55 application or affected-family test correction was needed. Combined qualification required the existing queue-test observation correction and its cleanup lint correction; no gameplay or production limit changed. The initial no-execute verification invocation produced its planned command list and `NOT_EXECUTED` exit 2, as designed; it ran no application check and is not included as acceptance. The real run used the unchanged 1500-second registered test budget. Build output retains the existing minified-chunk advisory, and environment proxy/color notices remain nonblocking.

The restore procedure refused backup/restore while the disposable server was running, detected corruption before replacement, retained a pre-restore copy and returned identical usernames and complete player states for three accounts. The post-restore migration command succeeded with migration records present; the world check loaded 3/3 restored saves with zero failures. It does not assert equality of every account column or the complete migration-history table. The +3.4s cleanup marker is a phase trace, not a measured total wall time.

## Acceptance and visual inspection

The six new browser flows per viewport use literal IDs for two similar partners, exact A/B order and offspring species, independently expected one-tonic consumption and a literal 90,000ms breeding deadline. `advance` accounts only for ordinary elapsed-time reconciliation when checking unrelated state preservation. The suite exercises plain and enhanced breeding, reversed cross-species direction, protected-parent eligibility, command-free inspection/cancel/polling, full-storage pending rewards, saved intent, paused progress, published defense and reload. Blockers cover sex/group incompatibility, work/formation, existing breeding and full egg capacity. Actual post-click market races remove tonic stock or parent ownership; they refuse without fallback or substitution. A committed lost response is recovered with its original request ID and pair after a different pair is inspected, with one receipt and only one tonic consumed.

Existing Collection/Nursery/condensation browser flows and breeding/comparison/real-server tests provide affected regression acceptance. The executed browser discovery expands the condensation parameterized case, yielding 16 cases per viewport; acceptance uses those observed results rather than an earlier source-inventory estimate.

Root inspected the desktop reviewed-pair action, narrow reversed-enhancement action, narrow tonic shortage and narrow unconfirmed recovery screens. Exact identities, primary direction, offspring, cost and separate Close/Begin actions remain readable without horizontal overflow. The shortage retains the explicit enhancement choice and disables application; the unconfirmed state retains Close and directs the player to the original retry. These are automated browser artifacts inspected by an agent, not physical-phone, controller or human enjoyment acceptance.

Root inspected both retained second-full LAN error contexts: unchanged `tests/e2e/lan.spec.ts` throws `SystemError: uv_interface_addresses returned Unknown system error 1` from genuine `networkInterfaces()` at `server/lan.ts:15`, before LAN server launch and gameplay assertions. No interface was fabricated; assertions, limits and the block/skip flag remain unchanged. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) stays open. These failures establish unavailable environment prerequisites, not LAN acceptance or an independently reproduced F55 gameplay defect.

## Compatibility, limitations and next action

Save schema 4, battle rules 2, eight migrations, dependencies, release envelope, content/balance and scheduler remain unchanged. Normal code rollback needs no save migration. Existing account authority, transactions and receipts remain the application boundary. Full qualification remains recorded as FAIL_OR_BLOCKED; no new all-green full-gate claim is made. The final exact-candidate affected and static reruns resolve the test-only cleanup change, while LAN and human/device acceptance remain unsatisfied. Scoped integration preserves those distinct claims.

The selected #176/F55 implementation and qualification are complete once their exact-tree delivery is confirmed in #177/#6. Next acceptance is targeted LAN on an independently authorized host with genuine private IPv4 enumeration, then separate human/device observations. Broader adaptive targets #135 and multi-worker/gathering/adaptive chains #136 remain open; C05 #45 stays deferred. No F56 or current-finite-count extension is selected. No GitHub Actions, deployment, commercial release or paid infrastructure was enabled. [Canonical continuation](../../prompts/foundation-expansion-continuation.md) owns the exact resumable action.

## Retained artifact hashes

Raw scoped/full/restore/helper evidence and inspected captures remain in ignored `.repo-local/verification`, with second-full native logs/receipt under `.repo-local/runs/20261203T232953Z-e860089d` and the preserved first attempt under `.repo-local/runs/20261203T230313Z-f6ff299e`. Preserved artifact directories distinguish the initial full failure, second full run, initial affected flow and final affected flow. Controlled quota before/after fixtures and traces remain separate from committed tests. The final selected native receipt is `.repo-local/runs/20261204T000040Z-1dd78590/receipt.json`. The table binds principal logs, receipts, inspected captures and failure contexts; native receipts additionally retain each check log hash.

| Retained artifact | SHA-256 |
| --- | --- |
| `.repo-local/verification/f55-final-affected-unit.log` | `3440556e7461c5941a2697405b145c437f5fe4d3111a1fcde2441a3a72bc7db2` |
| `.repo-local/verification/f55-final-affected-browser.log` | `87dc5eeb1cb3783c52b7443f6d31daa8a44048976574bfcffbf89c6ea229ce64` |
| `.repo-local/verification/f55-final-helpers.log` | `0d9c4d74d3aeded34edc67fde06f83c192b37a042c749c1bf4fceac7f6d6ba22` |
| `.repo-local/verification/f55-restore.log` | `60caa498b47fc24af332422ccfb1ffb07279e890d337168ef4822c0d5c6af405` |
| `.repo-local/runs/20261203T230313Z-f6ff299e/receipt.json` | `9bd28eee0a687928a3ca4039b0c08e2c0afd30bf5dcf16424726364399ab9e6d` |
| `.repo-local/runs/20261203T230313Z-f6ff299e/03.log` | `23dd1525d8f35dc2a82e898217f28583fe987f9bc2a0a9f7f7e71770ac1472f8` |
| `.repo-local/runs/20261203T232953Z-e860089d/receipt.json` | `5ee8ded0a16563bbe5ef4237b41e962938cd562261421bad5e50fa19c4edd0f5` |
| `.repo-local/runs/20261203T232953Z-e860089d/01.log` | `695ef140b2fdf801d10abaa3d138464d8791a9c6a71c7e67f4e847c0409080e1` |
| `.repo-local/runs/20261203T232953Z-e860089d/03.log` | `05fdf31a890f20a6e46fd84b5df6ced863d9a4657c7eb9951c13c41fe844d804` |
| `.repo-local/runs/20261204T000040Z-1dd78590/receipt.json` | `a1f249e7e0e0826e7a37df0e107683f2880321acad56f668e4a9e4a21b234224` |
| `.repo-local/verification/queue-quota-baseline/queue-quota-baseline.log` | `7b05950bcc0450f83f7de47ae1747f3c5ecaab30fd6861f2a47cc7798e6a472a` |
| `.repo-local/verification/queue-quota-baseline/response-summary.json` | `6fe974e8464f659f2bd18e6109662144a5c9ac75579051bf0b5ce41d7f6eafc5` |
| `.repo-local/verification/queue-quota-observer.log` | `36922254a64f661a7513d0b13352a4f09bde3ac1c6b67c2f3a23930224312b19` |
| `.repo-local/verification/f55-affected-artifacts/desktop/compared-breeding-action-i-4831a-nrelated-progress-on-reload-desktop/compared-breeding-reviewed-pair.png` | `355cbabd62316e85f7b127dec2cc32c8a8304cc1fdadc75236ee976e35a8911f` |
| `.repo-local/verification/f55-affected-artifacts/narrow/compared-breeding-action-e-9f311-ursery-comparison-read-only-narrow/compared-breeding-enhanced-reversed.png` | `3d4244f90c77bf7dcb48d760ebe7dcf2dd3876fbb2370d89f6c870704a715d0c` |
| `.repo-local/verification/f55-affected-artifacts/narrow/compared-breeding-action-k-fd96d-ling-back-to-plain-breeding-narrow/compared-breeding-tonic-shortage.png` | `9b091f5c1a02d68773dbc4114a254a4138b5333706227ef24014573e7e4074d5` |
| `.repo-local/verification/f55-affected-artifacts/narrow/compared-breeding-action-r-25b93-ed-consuming-only-one-tonic-narrow/compared-breeding-unconfirmed.png` | `a70475508e6b9bd5d6274cb9de0469fc78b6cfdcaf7c1d503c8af37c1e030f66` |
| `.repo-local/verification/f55-second-full-artifacts/desktop/lan-explicit-LAN-launcher--379ca-ersistent-development-saves-desktop/error-context.md` | `baf0f7d198daad1b3b0cb98b12b7451985a796baa6576b2d06df8e2c6f8bb563` |
| `.repo-local/verification/f55-second-full-artifacts/narrow/lan-explicit-LAN-launcher--379ca-ersistent-development-saves-narrow/error-context.md` | `baf0f7d198daad1b3b0cb98b12b7451985a796baa6576b2d06df8e2c6f8bb563` |
