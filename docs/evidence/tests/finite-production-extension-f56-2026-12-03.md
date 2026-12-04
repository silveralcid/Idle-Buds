# Finite production extension (F56), December 3, 2026

**Implementation, independent review and applicable qualification complete.** The recovered registered run remains **FAIL_OR_BLOCKED** because its two genuine LAN cases failed before gameplay; all ordinary automated/browser and selected static/Lab/content checks passed. Exact publication/integration identities belong to #180/#6.

## Source and authority

| Boundary | Exact identity |
| --- | --- |
| Starting live main and integration base | `4a79082d49b787b551eda43da12a206991247c5e` |
| Base tree | `abb3dea7f6e7fffa42e4d3a659523f80e98ecd01` |
| Clean qualification candidate | `199644e70eab67163b05bc0956d8c3a3986c467c` |
| Candidate tree | `7517bc6a395cbefa0ea9b8aee76962431d285fe4` |
| Branch | `feat/extend-finite-production` |
| Owning issue | [F56 #180](https://github.com/silveralcid/Idle-Buds/issues/180) |
| Registered combined run | `20261204T003541Z-25c93afa` |

This is a new bounded selection under the owner's renewed continuation after F55. It does not reopen prior F51/F53 acceptance. The original selection and this resumed delivery both found the base above and no open PR. Recovery located the preserved clean candidate and completed native logs; no prior runtime wrapper remained active. The continuation did not recreate or overwrite the implemented feature. Root owns GitHub, integration and runtime wrappers; core, UI/browser and independent unit/PostgreSQL authors had disjoint paths. Existing worktrees were retained.

The development automated and corrected browser runs used the runtime/test source subsequently committed in the candidate. The first browser attempt used the earlier storage-race fixture described below. The registered receipt supplies exact committed-source binding. Final documentation-only updates preserve qualified runtime, tests, dependencies, tools and verification configuration; #180 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final reviewed/published/merged identities and verified normal merge parents.

## Implemented contract

The player can add a fixed positive number of cycles to the selected worker's unfinished finite gathering or crafting assignment. Normal reconciliation happens first. For configured count C, still-unawarded count R and addition N, require integer 1 <= R <= C and positive N with C + N <= 10,000. Omitted crafting count means one; continuous gathering/crafting and patrols are outside this action.

The shared helper validates known structural work, explicit ownership, canonical current eligibility and the full configured current-order/tail confirmation before incrementing only order.count and remainingCount by N. The export of ensureEligible leaves its body and existing callers unchanged. Current cycle timing, completed-cycle difference C - R, pause, reserve-held earned time, maker choice, all five possible waiting orders, pending rewards, other workers and earlier saved intent remain unchanged after ordinary reconciliation. Added cycles execute before the retained tail. Later plan/setup capture uses the expanded configured count under existing semantics.

Zero-remaining prefixes always refuse, including a completed prefix retained by full storage, a pending award or an explicit pause. Configuration changes invalidate confirmation; ordinary progress, stock and pause/hold changes do not. Reconstructing exactly the same configuration remains indistinguishable under the existing bounded-intent convention, explicitly exercised by the PostgreSQL suite. No assignment-generation framework is claimed.

The parent-mounted editor retains its exact worker/order and typed addition across polling and promotion. It distinguishes configured quantity, the fixed addition and the latest observed remainder; it shows queue delay, pause/hold facts and addition-only material requirements. Existing work can consume that stock first; there is no forecast or reservation. Preview/cancel issue no gameplay commands. An unconfirmed response blocks fresh submission and preserves the existing original-ID Retry path.

## Development failure and correction

The initial browser wrapper passed 12 of 14 cases, six per viewport. Both failures were the final storage-race fixture. It paused a partially elapsed craft, filled storage and then expected Resume to complete that cycle. Trace inspection showed a successful Resume response saying work would resume when ready, followed by ordinary application reads with one remaining cycle and the existing full-storage block. The fixture's expected transition was impossible under normal storage admission.

Only that test fixture/orchestration changed. It now earns a reserve-held cycle, pauses it with zero milliseconds left and full storage, then uses ordinary floor removal and explicit Resume after the extension request is intercepted. New literal checks establish that removing the floor preserves the pause and Resume schedules the already-earned time at the current timestamp. The eventual one pending maker roll leaves zero remaining and the intercepted extension must refuse. All prior refusal, output, count, saved-intent and timeout assertions remain. No application code, limit, retry setting or timeout changed. The corrected wrapper passed all 14 cases. Both attempts and artifacts are retained; the failed attempt is not relabeled as a pass.

## Commands and observed results

All application wrappers used VITEST_MAX_WORKERS=1. Browser wrappers and fixed-port database/Lab consumers were serialized; each browser viewport received its own disposable PostgreSQL database/server. The independent Python repository-helper suite does not use those services. Runtime was Node 24.22.3, npm 11.19.1, real PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. No external database or deployment was used.

```bash
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/finite-production-extension.test.ts tests/integration/finite-production-extension.test.ts \
  tests/unit/continuous-production-limit.test.ts tests/integration/continuous-production-limit.test.ts \
  tests/unit/queued-production-quantities.test.ts tests/integration/queued-production-quantities.test.ts \
  tests/unit/production-reserves.test.ts tests/integration/production-reserves.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-task-local-chromium> \
  node tools/test.mjs browser finite-production-extension.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-task-local-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck --name test \
  --name build --name lab --name content --execute
python3 tools/repo.py check --tests
VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

| Check | Observed result |
| --- | --- |
| Affected development automated | PASS, 93 tests across eight unit/real PostgreSQL files, 24.10s |
| Initial development browser | FAIL, 12/14; storage fixture corrected as described above |
| Corrected development browser | PASS, 14/14; seven per viewport, 1.4m per project |
| Full clean-candidate automated | PASS, 1,044/1,044 across 100 files, including real PostgreSQL and tool tests; 396.50s |
| Full ordinary browser | PASS, 374 cases: 187 desktop and 187 narrow; all 14 F56 cases included; no skipped or retried cases |
| Full LAN cases | FAIL, one per viewport at genuine uv_interface_addresses enumeration, before LAN gameplay |
| Registered lint/typecheck/build/Lab/content | PASS, all five slots; four Lab cases/34 assertions; content has no errors or warnings |
| Registered overall and test duration | FAIL_OR_BLOCKED; test exit 1 after 1,474.521s within the unchanged 1,500s budget |
| Repository helpers | PASS, 79/79 in 4.623s; template static checks PASS |
| Separate cold restore | PASS on the same clean candidate during resumed delivery; 4.723s, three identical accounts/player states and 3/3 restored saves loaded |
| Final documentation/budget/whitespace | PASS, links/routes, strict context budgets and git diff whitespace; application evidence above remains bound to 199644e |

Focused counts overlap full-suite acceptance and must not be added together. Native source, environment, outcome and log hashes in the receipt remain distinct from GitHub freshness/integration verification. Existing nonblocking chunk-size/proxy/color advisories are retained.

## Independent acceptance and review

Thirteen unit cases and seven PostgreSQL cases independently build confirmation JSON and use literal configured/remaining totals, deadlines, input/output, XP and coin expectations. Direct helper and mutating dispatcher rejection checks avoid hiding partial writes behind applyCommand cloning. Coverage includes four-second Scrap timing, omitted craft counts, maker rolls, an exact configured ceiling distinct from remaining count, a full five-order tail including legal patrol work, saved-plan/setup capture, current eligibility, malformed state, reserve/material/storage recovery and online/offline/manual equivalence.

Real authenticated PostgreSQL commands cover isolation, persistence across restart, concurrent same-ID replay, command-ID payload collisions, competing fresh confirmations, immutable refusal receipts and command-time completion/promotion. Expected refusal state is compared with legitimate elapsed-time advancement, so a rejection cannot conceal lost or repeated awards. A zero-remaining pending prefix and an unfinished pending maker roll are exercised separately.

The seven actual browser flows per viewport cover command-free preview/cancel, polling-stable drafts, full-tail preservation, explicit Bud selection and ownership loss, configured-count/tail conflicts, additional-material preview, real completion deadlines, explicit paused reserve recovery, immutable pending gear and saved intent, true post-click completion/promotion, the exact configured cap and committed lost-response recovery with the original request ID. Other-session setup commands are not presented as actions performed through the editor.

The original cross-author review and two fresh independent resumed-delivery reviews found no concrete defect. The UI reviewer inspected representative preserved desktop/narrow captures and additional full-run narrow hold/ownership/refusal states. No horizontal clipping, unreadable text or incorrect displayed state was found in those inspected views. Tall dialogs scroll vertically; many images show only part of the form, and the refusal captures are scrolled. The suite actually reaches Save/Cancel. These are automated browser artifacts and agent review, not physical-device or human gameplay acceptance.

## Compatibility and remaining limits

Save schema 4, battle rules 2, migrations, dependencies, scheduler, release content and balance remain unchanged. Normal code rollback requires no save migration. The existing account/command/transaction/receipt boundary remains authoritative. No count reduction, finite-to-continuous conversion, patrol quantity editing, automatic restart or adaptive target execution is delivered. The new command has direct HTTP and MCP schema acceptance; the full suite also exercises existing MCP/tool behavior. No separate live-MCP F56 extension call or physical-device observation is claimed.

The broader adaptive-target portion of #135 and multi-worker/gathering/adaptive-chain portion of #136 stay open. C05 #45 remains deferred. LAN #120 and physical phone/controller/home-network or human gameplay observations remain separate. No Actions, public deployment, paid infrastructure or F57 is selected.

## Artifact binding

The resumed delivery verified all six native registered log hashes against the unchanged receipt and all 20 candidate-file hashes against the clean source. The recovered run began at 00:35:41 UTC and finished at 01:00:28 UTC on December 4 (December 3 in New York). It is a completed earlier run on this exact candidate, not a newly rerun full suite. The separate restore ran during recovery at 2026-12-04T02:01:48.883307+00:00; no owner database was used. It verified running-database refusal, corrupt-backup refusal, retained pre-restore copy, complete restored player states, successful migration invocation and normal loading of all three saves.

Both inspected LAN contexts point to `server/lan.ts:15`, where genuine `networkInterfaces()` raised `SystemError: uv_interface_addresses returned Unknown system error 1`. The registered receipt records the LAN-block/skip flag absent. A fresh resumed-host prerequisite probe reproduced the same enumerator failure. No interface, skip, timeout increase or application pass was fabricated. #120 remains open; no redundant LAN/full-suite rerun was needed.

Raw native logs, initial failed browser captures, corrected development captures and full-run captures remain in ignored local evidence. The generated `.repo-local/verification/f56-final-artifact-hashes.json` binds 28 files to candidate `199644e70eab67163b05bc0956d8c3a3986c467c`. Its SHA-256 is `077d2302bb41df22d9308b9f86460774ac202e49a8a08f685664ea36f493f223`. Selected immutable bindings follow:

| Artifact | SHA-256 |
| --- | --- |
| `.repo-local/runs/20261204T003541Z-25c93afa/receipt.json` | `162bec2b6af006d5bd2ecc08dd7ce548fd48460889feb0dcafcfb2af8ce5c702` |
| `.repo-local/runs/20261204T003541Z-25c93afa/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `.repo-local/runs/20261204T003541Z-25c93afa/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `.repo-local/runs/20261204T003541Z-25c93afa/03.log` | `95cbf49aba307b71f9c60e0597259e406520f6daa7fb3c79c2e3ec901264e4d5` |
| `.repo-local/runs/20261204T003541Z-25c93afa/04.log` | `edd75492f40bf9e76b8ad62a8d11c4f4f7340b6db30ff1407289b3ad4f3a1d0d` |
| `.repo-local/runs/20261204T003541Z-25c93afa/05.log` | `d8a0ee43cfd31a51ce1081f6f9c1638a48d10c17e8de33e50c0423b36d1bea02` |
| `.repo-local/runs/20261204T003541Z-25c93afa/06.log` | `71dcba8800782fe215545434ef404434c627c1893dbfc4bfd4b583b0063770a3` |
| `.repo-local/verification/f56-candidate-file-hashes.json` | `20f983be137eb80cb7254f63f803acb5e85b0aba0aba3d31cde3c1f48149cece` |
| `.repo-local/verification/f56-automated-development.log` | `833757125420a1f056694a8d44b1b9591b9ca46de98651e834c39dce4ed8ac59` |
| `.repo-local/verification/f56-browser-development.log` | `392ff4bf9bb6edba94b658c17331531e22885978e182fd7c0af5e15cc9a3fa8f` |
| `.repo-local/verification/f56-browser-corrected-development.log` | `78f89b2e2e3cf6e2d4d57cbb15cdaab2039b571ecf921cb2db599f67edf07a6e` |
| `.repo-local/verification/f56-helpers.log` | `61c6dfe6f52214418fb85ebfffad14892b42b53ecfe7223366b352ff58fcdfeb` |
| `.repo-local/verification/f56-restore-recovery.log` | `f203e4fe8ca0b72ef7048b37d330a697001619f19cacf9feb3f3e9cf03722c33` |
| `.repo-local/verification/f56-restore-recovery-receipt.json` | `9a1695cf54afc5da6310c80286b8881441bd3c206bd11fda645e679c0bb7ce0c` |
