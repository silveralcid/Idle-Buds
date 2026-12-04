# Saved deletion confirmation, December 4, 2026

**Issue:** [#184](https://github.com/silveralcid/Idle-Buds/issues/184). **Base:** `1e979803259ceeb31ada371fc4d8ae7246962972`.
**Outcome:** Implementation, applicable qualification and independent source/evidence/visual review complete. Root owns exact-tree publication and normal integration; #184/#6 record final delivery identities.

## Reproduced loss and selected correction

On unchanged main, an older `clearProductionPlan`, `clearProductionSetup` or `clearPreset` payload erased a replacement authored after the original source was reviewed. The in-memory baseline used real `createPlayer` and `applyCommand`, legitimate conflict-checked authoring, and time zero. Plans/setups changed from Scrap ×2 to Fiber ×5; the preset changed its name. All three old clears succeeded and removed the replacement. This is a concrete loss of saved intent, distinct from #182's completed application correction.

Deletion now binds `{ type, slot, source }`, where source is the entire raw stored slot. The existing sorted-object-key serializer was moved unchanged to `src/game/saved-deletion.ts` and remains exported as `productionIntentSnapshot` for existing consumers. Arrays, names, mappings, IDs, quantities and raw fields matter; object-key order does not. Only the selected saved source is bound. Normal reconciliation, current work/progress, other slots, inventory, formation and loadout retain their behavior. Identical recreated source remains indistinguishable under the existing bounded-snapshot convention.

Production deletion dialogs capture their source, name and orders through polling, require explicit Refresh review after changes/refusal, and retain Cancel for original-request recovery. Preset Clear uses its displayed card's snapshot. No source is substituted on refusal. Server decoding still accepts omission to reach historical exact-ID/payload receipts; new execution refuses omission. The existing account transaction, fingerprint, receipt lookup and reconciliation order are unchanged.

Retired/unreadable source can be confirmed without validating it for execution, within 8,192 production or 2,048 preset characters. Oversized malformed source is an explicit recovery limit: snapshot construction preserves all bytes, deletion is disabled with a local explanation, and existing explicit current-work/formation capture can replace that slot before deletion. The surrounding view stays available. No truncation or hash is substituted for identity.

## Sources and actual checks

- Initial clean implementation `bc401bb737326bc2a51e4f4a8f7e188f5cf55fcf`, tree `be0fa484a9a64a03b9f27f1d8d742f00ca768a84`, passed the first focused automated selection: **107 tests / 10 files**, 33.61s. Two supplied filters (`validation.test.ts`, `mcp-protocol.test.ts`) matched no files; they are not claimed as covered by that selection. Final full automated acceptance includes the actual schema/protocol owners.
- Review corrections landed in `3e14019c5d6b40c72a6133f09af17d5abcef4ee8`, tree `dc8b3d404e88ab440f8041d0a6292868d63e947c`. Owning-docs candidate `8b0964410a8594f68db9affa18dfd25dc992b663`, tree `778fa1d594699dcee56f53bc23bed0dbe1bf433f`, has identical runtime/test/tool inputs and began the full automated run clean. The first browser attempt on documentation candidate `7811b9406df68ee1649e83fa068a5937a468da06` stopped at TypeScript preflight: a test helper returned the entire command union, making spreads of deletion fields ill-typed. No browser case ran. Corrected `94d5c1a425ac9a4c6d5c893418b4cc307a791131`, tree `de35f8604cb7de41dd844225f945eea438f615a5`, narrows only the two new helper return annotations. Application, fixtures, test bodies and assertions are unchanged. Both affected suites passed **23 tests / 2 files**, 11.44s, on that clean correction. Full-suite totals remain attributed to `8b09644`.

| Check | Source | Observed result |
| --- | --- | --- |
| Full unit/integration/tool suite | `8b09644` | **1,090 passed / 104 files**, 421.78s |
| Initial browser preflight | `7811b94` | **FAIL**, TypeScript test-helper errors; no browser cases executed |
| Corrected affected unit/real PostgreSQL | `94d5c1a` | **23 passed / 2 files**, 11.44s |
| Corrected affected desktop/narrow browser selection | `94d5c1a` | **104 passed**, 52 per viewport, including 24 new deletion cases |
| Registered lint/typecheck/build/Lab/content | `76bc981` | **PASS**; Lab four cases / 34 assertions; content zero errors/warnings |
| Repository helpers | `8b09644`, with docs-only follow-up present | **79 passed**, 4.683s |
| Documentation links and strict budgets | Final documentation candidate | **PASS**; unchanged configured limits |

Runtime reused supported Node **24.22.3**, npm **11.19.1**, disposable real PostgreSQL **18.7** and previously integrity-qualified task-local Chromium **158.0.8127.0**. No dependency or browser reinstall was needed. All service-owning wrappers were serialized with `VITEST_MAX_WORKERS=1`.

Commands, from the isolated worktree:

```bash
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/saved-deletion-confirmation.test.ts tests/integration/saved-deletion-confirmation.test.ts \
  tests/unit/production-plans.test.ts tests/unit/production-setups.test.ts \
  tests/unit/presets.test.ts tests/unit/preset-authoring.test.ts \
  tests/unit/saved-application-confirmation.test.ts tests/integration/production-setups.test.ts \
  tests/integration/preset-authoring.test.ts tests/integration/saved-application-confirmation.test.ts \
  tests/unit/validation.test.ts tests/unit/mcp-protocol.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit tests/integration tests/tools
```

The browser command below first failed at TypeScript preflight on `7811b94`; it was repeated unchanged on the corrected source. The focused correction command passed as recorded above.

```bash
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/saved-deletion-confirmation.test.ts tests/integration/saved-deletion-confirmation.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser saved-deletion-confirmation.spec.ts production-plans.spec.ts \
  production-setups.spec.ts production-authoring.spec.ts preset-authoring.spec.ts \
  production-plan-reuse.spec.ts preset-application-confirmation.spec.ts
```

Registered receipt `.repo-local/runs/20261204T113758Z-fdfa905e/receipt.json` ran clean on `76bc9815f71dbde87ee15358afe6dd51fcda2bde`, tree `69033bdffefa89a3abbe9fee9c72aac4155dfaf6`. It reports PASS for all five selected slots: lint 0.470s, typecheck 2.027s, build 1.996s, Lab 5.045s and content 0.366s. Native Lab reports establish four cases/34 assertions, zero failures or incomplete cases; content has no errors/warnings. Runtime/tests/tools match corrected `94d5c1a` exactly. Final changes are documentation only.

```bash
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
python3 tools/repo.py verify run --name lint --name typecheck --name build --name lab --name content --execute
python3 tools/repo.py check --tests
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

The browser command's filename matching also selected the existing queued-plan and queued-setup suites. Its nine actual files passed 52 cases per viewport (desktop 2.7m, narrow 2.6m), including 12 new deletion cases per viewport. No browser case was skipped or retried. The first TypeScript preflight remains failed; these are separately recorded corrected results.

## Independent acceptance and retained review corrections

Unit tests use literal envelopes and whole-state expectations, including the mutating dispatcher so functional cloning cannot hide partial mutation. Real authenticated PostgreSQL acceptance covers successful/refused receipts, simultaneous duplicate requests, serialized author/delete races, recreation after deletion, process restart, cross-account UUID use, old omission success/refusal replay and new omission refusal. Existing legitimate clear callers were adapted without weakening their assertions.

Independent review found and resolved these points before final qualification:

1. Eager oversized raw-source snapshot rejection could crash Formation or prevent a production deletion review from opening. Generation now returns exact raw JSON; transport/execution limits remain, and all three actual browser recovery flows are selected.
2. The initial pending-output fixture could claim its output during intermediate authoring, leaving that preservation claim unproven. The corrected fixture fills real storage first, then asserts earned Cooking minnow ×2 remains pending and unclaimed through deletion.
3. Synthetic historical refusal receipts initially described a populated valid slot, which old clear would have accepted. They now use an absent selected slot, exact historical empty-slot messages and the matching summary. Receipt seeding is explicitly synthetic; route authentication, PostgreSQL transaction storage, replay and isolation are real.

These were source-review corrections; the initial 107-test run remains a pass. The strict documentation budget initially failed at 10,367 estimated tokens and again at 10,050. Compressing duplicated historical narration and retaining canonical receipt links restored the unchanged 10,000-token limit. Earlier failed budget observations are retained.

The one executed acceptance failure was the retained TypeScript preflight; no browser gameplay case failed in the corrected selection. Nonblocking build chunk-size and environment color/npm advisories are retained.

## Evidence and remaining acceptance

Raw logs live in `.repo-local/verification/`; browser screenshots and any failure traces live in `.repo-local/playwright-results/`. The manifest `.repo-local/verification/evidence-bindings.json` binds 36 artifacts: ten execution/probe logs, the registered receipt and five native logs, four Lab reports and 16 new deletion screenshots. Its SHA-256 is `851d7a52a0e42245ad32cf5f5005f20166bcd29507937d48f4c8d7e5d3a94905`. Independent audit matched all 36 artifact hashes and all five native receipt-log hashes, confirmed the source boundaries and observed counts, and found no blocking evidence defect. Source/expectation review resolved the oversized-source and historical-fixture findings and confirmed the type-only correction.

A separate reviewer inspected all 16 new screenshots, eight per viewport, and found no blocking visual defect. Captured plan/setup reviews, changed-source alerts, replacement cards and original-request Retry controls were readable; narrow controls wrapped without cropping. Retry images show the explanation before clicking Retry, not the recovered state. Exact payload identity, disabled confirmation, enabled Cancel, response recovery and oversized-source recovery are established by the actual interaction assertions, not by those images. The six oversized recovery interactions have no dedicated screenshot. Unrelated lower-page toast overlap did not obscure Retry.

| Artifact | SHA-256 |
| --- | --- |
| Full automated log | `4aed53d37d525566859350224051490aa91e5a054b8944809d9734d1795ac58a` |
| Failed TypeScript preflight | `bba56cb39f1933fdcd7ed8f1e2a16f8426eee9ea7f5b854fc229d65152663d06` |
| Corrected affected automated log | `3c81be262617a45db5aaef99e4b139637287a15adb8301c726c811f1b8d5cfb6` |
| Corrected browser log | `3912d48a744030aec8584dea26404378d3e5f61cdf1435ab354b26b4be773b8d` |
| Registered receipt | `7cd2a8955d3eb43f628622740fe41b873d222f0701505f79b3c576a9d6521c34` |

Baseline log SHA-256: `718642095929c28943007d65bf30dd1af9c65cc686ee3b3cdd01ee8cc8b1a082`.
First focused log: `52e7dd6310204dfad99d577daca53d2018600140eb0f0233d6166ec74f5bf5cc`.
Fresh LAN probe: `5f8dd490d6252e311a2e2057607c4d8d637a5c0b117c4e10cbc5fdc0605ab913`.

The genuine Node network-interface probe still fails with `ERR_SYSTEM_ERROR` at `uv_interface_addresses`. LAN was not rerun against the absent prerequisite; #120 stays open. No new whole npm-test result or cold restore is claimed. Current actual phone/controller/home-network and human gameplay observations remain separate under the [physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md).

Save schema 4, battle rules 2, migrations, dependencies, scheduler, content/balance and save/rename commands remain unchanged. Rollback needs no save migration. F57 #185 is separately selected and must qualify against actual #184 main. Broader #135/#136, deferred C05, disabled Actions and deployment/spending restrictions remain unchanged.
