# Saved application confirmation, December 4, 2026

## Outcome and source

[#182](https://github.com/silveralcid/Idle-Buds/issues/182) corrects stale application of saved production plans, production setups and formation presets. New Apply requests carry the exact source reviewed by the player. Production also confirms the explicit worker mapping and configured work being replaced. The authority compares that intent after normal reconciliation, before any application mutation. The production review remains captured across polling and requires explicit refresh after configuration changes.

| Identity | Value |
| --- | --- |
| Starting main | `2a1a3d5620b2668cdf31d75fee98a21d8a639af1` |
| Development commit | `7448f24bb30dd357481a3b0b6f1cd413411233f6` |
| Full automated and initial browser source | `4b38558ddb91783d5956a64c07b267eb262991be` |
| Initial candidate tree | `a5470c7930b41ae452d0c7baf17bad05f8e5fe86` |
| Final corrected fixture candidate | `c30b1ccb6cc37c07e529fe609f0ffb6632b25bd8` |
| Final candidate tree | `67024e061306906d0c758686738937625aaeb910` |
| Branch | `fix/saved-application-confirmation` |

Between the two qualified sources, exactly one preset-browser fixture node changes from Mining to its worker’s canonical Farming assignment. Runtime, all automated test/tool inputs and every other browser file are identical. Final evidence/continuation updates are documentation only. Issue #182 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final reviewed, published and merged identities, fetched complete-tree equality and normal merge-parent verification.

## Reproduction and selected correction

On unchanged starting main, root prepared each old Apply payload, legitimately edited its saved slot with the existing author command, then executed the original Apply. Plan and setup requests reviewed Scrap ×2 but applied the newly saved Fiber ×5. Preset Apply reviewed one exact Bud and instead installed the newly saved different Bud. This was actual pure authoritative command execution, not a browser or PostgreSQL reproduction. The raw result is retained in `verification/saved-application-baseline.log`.

The fix adapts existing canonical saved-intent and queue-confirmation helpers, size bounds, application preflight and immutable receipt machinery. It adds no generic revision system. The new public envelopes are:

- Plan: `{ type, slot, workerId, plan, work }`.
- Setup: `{ type, slot, workerIds, setup, work }`, preserving source-entry order and the explicit ordered mapping.
- Preset: `{ type, slot, preset }`, including name, ordered Bud IDs and actual weapon/armor instance IDs.

Production work is only configured `{ order, queue }` or null. Ordinary elapsed progress, remaining quantities, pause/holds, physical stock and pending output are excluded. Source names/edits/deletion, maker choices, order sequencing, explicit mappings and current/queued configuration remain significant. Presets intentionally exclude unrelated current formation, equipment and stock; existing current eligibility remains authoritative. Preset eligibility runs before source comparison to preserve established refusal reasons, and both precede assignment.

Production Apply uses a stable review rather than substituting a new saved source during polling. Refresh and Cancel are local. Setup choices remain attached to stored source-worker identity through reordering; new or replaced source entries require explicit mapping. Each mapping change requires fresh review. A visible Cancel remains available after an unconfirmed response to reach the existing Retry action with the original UUID and immutable payload.

HTTP/MCP decoding accepts omitted confirmation for historical receipt compatibility. New execution requires it. The unchanged server order remains decode/fingerprint, account lock, receipt lookup, reconciliation and execution. Thus an old exact-payload same-ID success or refusal can replay before the new guard. A new ID with the old shape refuses. PostgreSQL acceptance inserts explicitly synthetic historical receipts with independent canonical fingerprints; it does not inspect production accounts or claim observation of their historical receipts. Identical reconstructed configuration remains intentionally indistinguishable.

Scope owners are [Current Release](../../project/CURRENT-RELEASE.md#conditional-continuation-saved-application-safety), [production controls](../../design/bible/production-controls.md#confirm-saved-production-application-182), [combat](../../design/bible/08-combat.md#confirm-the-displayed-preset-on-application-182) and the [completed plan](../../plans/completed/saved-application-confirmation-2026-12-04.md).

## Retained development failures and review corrections

The first affected unit run passed 80 of 81 cases. Its sole failure came from the existing preset-test adapter generating a snapshot for an intentionally invalid slot before entering the original refusal assertion. The correction only avoids snapshot capture for invalid test slots, leaving the original command/schema rejection and gameplay assertions intact. Runtime behavior did not change.

Independent review corrected two acceptance fixtures before qualification. The queue-promotion browser case now opens its review while work is paused and only then resumes; otherwise a short cycle could promote before the test captured its intended old configuration. The synthetic historical setup-success payload now contains both actual saved worker IDs and the corresponding literal fingerprint, matching the existing two-entry setup. Historical UUID account-isolation assertions were added. These were source-review findings, not failed executable runs.

The first affected browser selection passed 108 cases and failed 18, nine preset cases per viewport. Every failure occurred in the new fixture before browser gameplay: it assigned Kelpkeeper to Mining, although its canonical aptitudes are Farming, Fishing and Cooking. The one-value test-only correction assigns the same unrelated worker to `earth-greens` Farming, keeping its count, pause and all reviewed/replacement Bud identities. On clean `c30b1cc`, all 18 corrected preset cases passed. The failed selection and its 18 contexts/traces remain retained; no automatic retry or second whole-selection pass is claimed.

The documentation budget check initially rejected the growing Current Release file. Its repetitive qualification narration was shortened while scope, owner links and detailed evidence remain. The budget limit was not increased.

## Verification

Root serialized database, browser and Lab/fixed-port wrappers with `VITEST_MAX_WORKERS=1`. Environment: Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. `npm ci` installed the existing locked dependencies. The system Chromium launcher lacked its binary, so the previously documented task-local `@sparticuz/chromium@158.0.0` package fallback was verified against its SHA-512 integrity and unpacked locally. The binary SHA-256 is `1f698044a68e18c1ce0cce74be25413f176806f19f15a44de5bb02cd578996af`. A real click smoke check passed with normal Playwright launch and no additional browser arguments. No tracked dependency or test configuration changed.

Initial lint/typecheck/build receipt `20261204T102629Z-7662122a` binds clean `4b38558` before and after execution. Final five-slot receipt `20261204T103839Z-f0d5c9a3` binds clean identical `c30b1cc` source before and after execution. Remote/PR fields remain NOT_VERIFIED in generic receipts; root separately verifies live GitHub and fetched Git identities.

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit tests/integration
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/tools
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser production-application-confirmation.spec.ts \
  preset-application-confirmation.spec.ts production-plans.spec.ts \
  production-setups.spec.ts production-authoring.spec.ts preset-authoring.spec.ts \
  production-plan-reuse.spec.ts production-replenishment-plans.spec.ts \
  queued-production-plans.spec.ts queued-production-setups.spec.ts \
  worker-comparison.spec.ts combat-playback.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser preset-application-confirmation.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck \
  --name build --name lab --name content --execute
python3 tools/repo.py check --tests
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

| Check | Tested source | Observed result |
| --- | --- | --- |
| All unit and real PostgreSQL suites | `4b38558` | **1,057 passed, 99 files**, 415.14s |
| All tooling suites, including MCP and launcher lifecycle | `4b38558` | **10 passed, three files**, 11.95s |
| Initial affected browser selection | `4b38558` | **108 passed, 18 fixture failures**, 54/9 per viewport; desktop 4.3m, narrow 3.9m |
| New production browser cases, a subset of that selection | `4b38558` | **24 passed**, 12 per viewport |
| Existing affected browser cases, the other passing subset | `4b38558` | **84 passed**, 42 per viewport |
| Corrected preset browser suite | `c30b1cc` | **18 passed**, nine per viewport; desktop 23.5s, narrow 21.4s |
| Final registered lint/typecheck/build | `c30b1cc` | **PASS**, 0.576s / 2.098s / 2.689s |
| Final registered Lab | `c30b1cc` | **PASS**, four cases / 34 assertions, 5.102s |
| Final registered content | `c30b1cc` | **PASS**, zero errors/warnings, 0.365s |
| Repository helper/static checks | `4b38558` | **79 passed**, 5.451s; helper source unchanged afterward |
| Final docs, strict budget and whitespace | Documentation-complete tree | **PASS** |

The two automated selections are disjoint and together cover 1,067 tests across 102 files. Browser subsets are not added again to their containing selection. The initial browser selection remains failed; the corrected preset-only run resolves its fixture failures separately. No cases were skipped or automatically retried. The ordinary build chunk-size and environment color warnings remain nonblocking.

The new pure suite has 11 cases and the new PostgreSQL suite has 12. Their expectations use literal snapshot shapes and independently derived state/manual operations, including raw mutator atomicity. New browser suites contain 12 production and nine preset cases per viewport. They exercise source retention, actual in-flight source/configuration races and fresh success, setup reordering/remapping, natural progress and promotion, explicit exact IDs, current ownership refusal, malformed/missing confirmation, and committed-response loss followed by exact original UUID/payload recovery. Preset source editing includes an actual second browser tab. Ordinary app responses supply polling observations; no added state-polling loop is used. Other synthetic fixture setup and forced response loss remain explicitly test-controlled.

Independent visual review inspected 11 production screenshots across desktop/narrow. Saved and replacement orders were distinct and readable; the narrow remapping view showed complete Confirm, Refresh review and Cancel controls. Several stale/lost-response captures show only the modal’s current scroll position and crop its footer. Those images alone do not prove visible recovery controls or completed retry; the real browser clicks/assertions establish that behavior. Independent review also inspected three corrected preset frames: desktop successful application, narrow changed source and narrow unconfirmed request. Their source labels and disabled controls are readable, but the narrow refusal notice and Retry control lie outside those crops. The actual browser/API assertions establish rejection, exact internal IDs and retry behavior. These are automated artifact observations, not physical-device or human acceptance.

No new full `npm test`/LAN gate or cold-restore result is claimed. Save schema 4, battle rules 2, migration files, dependencies, scheduler, content and balance are unchanged. Existing historical full-suite and restore receipts retain their original source boundaries. Rollback needs no save migration.

## Limits and next action

A fresh genuine `node:os.networkInterfaces()` probe still fails at `uv_interface_addresses` with ERR_SYSTEM_ERROR before a private IPv4 address can be enumerated. No redundant LAN wrapper, fabricated interface, skip flag or weakened timeout/assertion was introduced. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open. On an independently authorized capable host, fetch current main and run `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts` for both viewports, then the separate physical-play packet. Actual phone/controller/home-network and human gameplay acceptance remain unexecuted.

The broader adaptive targets #135 and orchestration #136 remain open beyond their completed bounded slices. C05 #45 remains deferred. No F57, deployment, paid infrastructure or GitHub Actions is selected.

## Retained evidence bindings

Raw logs, failure contexts/traces and screenshots stay ignored. These hashes bind the reviewed artifacts; scratch availability is not a durable artifact-hosting promise. Both first-run viewport directories retain nine preset failure contexts, traces and PNGs each. Independent audit checked native receipt hashes, exact counts, source equivalence and 14 inspected screenshots. Paths are relative to `.repo-local/`.

| Artifact | SHA-256 |
| --- | --- |
| `verification/saved-application-baseline.log` | `5ad9c6dc04566e954c04659924e57b042cfe9723eb662bc9aca64df07664e071` |
| `verification/saved-apply-unit-first.log` | `4c5724ed47444bcedda3580d7e35d8abf69af72dd0bebb4d0cbecc4e99bee2e4` |
| `verification/saved-apply-automated-first.log` | `fe3b4e76ab7012a92a5c0bded4dc8eb5680b8960e48dcd75865f40ac865a9219` |
| `verification/saved-apply-tools.log` | `5b77f17159672fe3c5f2715b01094a144dfa03bc7f67a01b2636e16f95e0e2c7` |
| `verification/saved-apply-browser-first.log` | `d3a2c41c88a8621913e55f9b19364ac563bb359bc0fd857bc275cd8322aa9fac` |
| `verification/saved-apply-preset-browser-corrected.log` | `a94e3bd0773f1d90db4a4b494f9f824d52e2ed4f21a37bf8d9937b77444eef4a` |
| `verification/saved-apply-helpers.log` | `44e9ce6e364b3010afbf02f83f36629c426815f0e256421bd196c75c0c081687` |
| `verification/runtime-versions.json` | `829ba4d19459cff0e27b07f0043ccb33bce475db8910f45d4cbab1a2a7f75541` |
| `verification/browser-qualification.log` | `6c926b3ca81fd606306af87f2f20022c9bcc5445bb0948c066b32574d90aaf1c` |
| `verification/database-qualification.log` | `128845f709dc8e8655e15ae795a628f6ddd8dbbbe3feab05b9fe4924f7e921b9` |
| `verification/lan-interface-preflight.log` | `4f8369a44c9cbfd27b8e8a83638d7a85971e9140b416b9480c17a6ab7f029dc0` |
| `runs/20261204T102629Z-7662122a/receipt.json` | `1ba59db11b39ae0c104339e8aee840aa27e07faba31188efc32abe7e7a531239` |
| `runs/20261204T102629Z-7662122a/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `runs/20261204T102629Z-7662122a/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `runs/20261204T102629Z-7662122a/03.log` | `e741fae976764e91d0f2e8c8da2cbd9946f58177a614b23987793953e050370d` |
| `runs/20261204T103839Z-f0d5c9a3/receipt.json` | `7530b8344980c219fe2a9ddaeef144e4ec3a8433804b121184a174e3059a67eb` |
| `runs/20261204T103839Z-f0d5c9a3/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `runs/20261204T103839Z-f0d5c9a3/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `runs/20261204T103839Z-f0d5c9a3/03.log` | `159325b59fd34e29fbf5308285b0417d85829637cb0df3fac22f89d9f4fac7c6` |
| `runs/20261204T103839Z-f0d5c9a3/04.log` | `51f07adc3c18606a949cc41e15fbf80f06ad10a1701ff9fa86a885ab9936c9ff` |
| `runs/20261204T103839Z-f0d5c9a3/05.log` | `71dcba8800782fe215545434ef404434c627c1893dbfc4bfd4b583b0063770a3` |
| `verification/browser-first-artifacts/desktop/production-application-con-48471-cal-refresh-or-cancellation-desktop/plan-stale-application-review.png` | `a98d2bc93feb379ff1587fb980dddb469ef61ff49b75c9ddc19156aae68f71ee` |
| `verification/browser-first-artifacts/desktop/production-application-con-65c03-cal-refresh-or-cancellation-desktop/setup-stale-application-review.png` | `257966fd666bb2c5e4328523819675f1a0687dbed4d4e99d37262509abe82761` |
| `verification/browser-first-artifacts/desktop/production-application-con-a6ab2-er-the-saved-source-changes-desktop/plan-committed-response-lost.png` | `e0ba0f07c45d19974decfb8f91223faa1878f7c630879dcf7d9805da407d1adc` |
| `verification/browser-first-artifacts/desktop/production-application-con-0f10d-er-the-saved-source-changes-desktop/setup-committed-response-lost.png` | `6c4690e00b153296a8c4213e5028228ace6d3d6cfb60623249e462a7cd82392e` |
| `verification/browser-first-artifacts/narrow/production-application-con-48471-cal-refresh-or-cancellation-narrow/plan-stale-application-review.png` | `219816a9aa3fdc0f720b2694ea56379ff89b80525ab23be9537e65cb1f40f006` |
| `verification/browser-first-artifacts/narrow/production-application-con-65c03-cal-refresh-or-cancellation-narrow/setup-stale-application-review.png` | `a0e414a7c775de37cf3fc1114ef9f3f8e9c8bfc13ee3aad7059348b4ee1bae44` |
| `verification/browser-first-artifacts/narrow/production-application-con-63d72-resh-review-before-applying-narrow/setup-remapped-reviewed-order.png` | `4108c3569063073087ad1e61efb0db889b3004fd737a68e7ffe8740fd8a85e46` |
| `verification/browser-first-artifacts/narrow/production-application-con-a6ab2-er-the-saved-source-changes-narrow/plan-committed-response-lost.png` | `27cade44fdde092ff56272f68be12082b17a29e27b222e7415687f9786d642a3` |
| `verification/browser-first-artifacts/narrow/production-application-con-0f10d-er-the-saved-source-changes-narrow/setup-committed-response-lost.png` | `7f0c4a768e547f3cf2651782030fb958b40909e7295e5847a7143ff60274bad6` |
| `verification/browser-first-artifacts/narrow/production-application-con-67c86-pts-a-refreshed-application-narrow/plan-saved-source-recovered.png` | `2202bc3314ee406f1b559beed58e200a0d58231d0dee8308d56743224229ebf2` |
| `verification/browser-first-artifacts/narrow/production-application-con-60a91-pts-a-refreshed-application-narrow/setup-saved-source-recovered.png` | `c2ee046841e18063380e34dac01ecd05014045f508fdc9f838ee6fc7f69167e0` |
| `playwright-results/desktop/preset-application-confirm-c1497-rtial-work-and-saved-intent-desktop/preset-reviewed-application.png` | `32312bf46699c817db1d0a85eb92159acd7a560c1cb41e8c5485e57fcfd3714f` |
| `playwright-results/narrow/preset-application-confirm-40d8d-ly-reviewed-lineup-and-gear-narrow/preset-source-change-refused.png` | `12872cfba68912a0d85455451398555a8643fffe39628d0029ae479da970eb74` |
| `playwright-results/narrow/preset-application-confirm-ac33a-ewer-saved-and-live-changes-narrow/preset-unconfirmed-original-request.png` | `885e9412e5d41356a48a966d822235e1cdaed611781aac7f0b9408d9e11d581c` |
