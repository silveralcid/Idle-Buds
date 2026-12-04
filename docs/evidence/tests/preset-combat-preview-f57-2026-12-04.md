# Whole-preset combat preview, F57, December 4, 2026

**Issue:** [F57 #185](https://github.com/silveralcid/Idle-Buds/issues/185). **Initial base:** `1e979803259ceeb31ada371fc4d8ae7246962972`.
**Outcome:** Implementation, actual-base qualification and independent source/evidence/visual review complete; #185/#6 own final exact-tree publication and normal integration identities.

## Player result and boundaries

The formation-preset editor previously showed selected names, gear and eligibility. Existing single-slot equipment comparison retained the live lineup. F57 fills the concrete inspection gap by projecting the entire ordered draft, with both exact owned gear instances, before applying it.

`src/ui/preset-preview-model.ts` builds a detached candidate with only draft formation/loadout replaced, then reuses `buildFormation`, `battleRoster` at current `RULES_VERSION`, and `getLoadout`. Existing authoring validation checks membership, owned references and correct slots; a fixed inspection name keeps numbers available during name editing. An explicit own-property species check refuses unknown catalog entries. `src/ui/preset-combat-preview.tsx` receives no gameplay callback and is embedded in the existing editor's Application preview.

The UI shows each exact ordered Bud's battle Attack/Health, Command bonus, affinity, techniques and signature, plus Tender raw/battle values, solo/reserve role, discipline, weapon/armor effects and Resonance support. These are pre-trigger values, without encounter simulation, RNG, team score or victory prediction. Current progress can refresh numbers while the draft stays local. Missing or invalid references refuse the entire projection without partial or live-asset substitution. Ownership-valid but currently blocked drafts remain inspectable; application requirements stay separate. Save and Apply retain their prior authority, and Cancel preserves gameplay state.

## Source boundaries

Initial clean `0d2c56dceea17a809d690c825c22297617912d79`, tree `c492a409d81970c61c2069668e7d8778ca868f4c`, passed 18 model/equipment unit tests and six dedicated browser cases before #184 integration. Those results remain initial-base evidence.

#184 then integrated through [PR #186](https://github.com/silveralcid/Idle-Buds/pull/186) at actual main `5af8a4b6e0f9a7503b69372447506e472047c09b`, tree `6f25d3da5804a1298dce74c9bc927ff4f8513f34`. The normal local merge into F57 produced clean **`3d10f6fe4b041ad84117fd19e3be924205281d10`**, tree **`bc111b6211771671278602a8bd25ed1cd01c5db5`**, with ordered parents initial F57 and actual #184 main. There were no conflicts. All five F57 runtime/test blobs remain identical to the initial candidate, while saved application/deletion implementation and contracts are inherited unchanged from actual main.

## Actual qualification

| Check | Source | Observed result |
| --- | --- | --- |
| Initial model/equipment units | `0d2c56d` | 18 passed / two files, 879 ms |
| Initial dedicated browser | `0d2c56d` | Six passed, three per viewport; desktop 12.4s / narrow 11.1s |
| Final affected unit/real PostgreSQL | `3d10f6f` | **131 passed / 11 files**, 28.60s |
| Final affected desktop/narrow browser | `3d10f6f` | **80 passed**, 40 per viewport across seven files; desktop 2.7m / narrow 2.5m; no skips or retries |
| Final selected registered lint/typecheck/build/Lab/content | `3d10f6f` | **PASS**; Lab four cases / 34 assertions; content zero errors/warnings |
| Final docs links, strict budgets and whitespace | Documentation-complete candidate | **PASS**; unchanged configured limits |

Runtime reuses Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7 and previously integrity-qualified task-local Chromium 158.0.8127.0. No dependency or browser installation changed. Root serialized service-owning wrappers; viewport projects use the existing separate-database/server arrangement.

```bash
VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run \
  tests/unit/preset-preview.test.ts tests/unit/equipment-model.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser preset-combat-preview.spec.ts

VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/preset-preview.test.ts tests/unit/equipment-model.test.ts \
  tests/unit/battle.test.ts tests/unit/combat-playback.test.ts \
  tests/unit/preset-authoring.test.ts tests/unit/presets.test.ts \
  tests/unit/saved-application-confirmation.test.ts tests/unit/saved-deletion-confirmation.test.ts \
  tests/integration/preset-authoring.test.ts tests/integration/saved-application-confirmation.test.ts \
  tests/integration/saved-deletion-confirmation.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser preset-combat-preview.spec.ts preset-authoring.spec.ts \
  equipment-comparison.spec.ts compared-equipment-action.spec.ts combat-playback.spec.ts \
  preset-application-confirmation.spec.ts saved-deletion-confirmation.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
python3 tools/repo.py verify run --name lint --name typecheck --name build --name lab --name content --execute
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

Registered receipt `.repo-local/runs/20261204T115244Z-6afdf9df/receipt.json` records clean `3d10f6f` and tree `bc111b6211771671278602a8bd25ed1cd01c5db5` before and after execution. All five selected slots passed: lint 0.367s, typecheck 2.203s, build 2.291s, Lab 5.103s and content 0.365s. Native Lab reports establish four cases/34 assertions with no failed/incomplete cases; content reports no errors or warnings. Final follow-up changes are documentation only.

## Acceptance strength and independent review

Nine dedicated model cases use literal independent arithmetic: Ranged level 12 and +3 weapon yield Tender Attack 10; Vitality level 10 and +4 armor yield Health 25; reserve values floor to 5/12 and Command adds one Attack to each Bud. Spriglet's raw 3/12 becomes 4/12; Pebbleback's raw 6/13 becomes 7/13. Further cases cover deliberate unequipping and solo values, invalid draft names, detached outputs and full input preservation, current progress, exact reordering, all major application blockers, unapplied signature triggers, missing/foreign/escrowed references, duplicates, invalid catalogs and stale live references.

The three dedicated browser cases per viewport operate the real editor and authenticated server with valid progressed fixtures. They verify exact selected IDs/order and both gear pieces, literal values, polling, zero UI commands during inspection/Cancel, complete state preservation, and reset on reopen. A blocked draft remains inspectable and saves exactly once through `authorPreset`, changing only the saved slot after ordinary reconciliation; reload retains it and Apply remains disabled. An actual confirmed `releaseBud` removes a selected Bud while the draft remains visible, suppresses all partial stats, disables Save and recovers only after explicit removal.

The final selection also exercises existing preset authoring/application, equipment comparison/actions, combat playback and all 24 saved-deletion browser cases. It adds real PostgreSQL authoring/application/deletion transaction and receipt regression coverage. It is an affected selection, not a new full automated or whole browser suite.

Independent actual-base review verified all five unchanged F57 blobs, exact merge parents and the inherited deletion/application guards, and found no concrete integration regression. Final independent evidence audit matched all 28 artifact hashes and byte counts, all five native receipt-log hashes, actual counts and clean source boundaries, and found no blocking defect. It confirmed 80 unique browser passes with no failed, skipped, flaky or retried entries and unchanged zero-retry configuration.

A separate final visual review inspected all six new F57 screenshots and found no concrete defect in visible content. Desktop whole-preview values are complete; the narrow whole preview clips its heading/introduction and lower Tender techniques/footer. Blocked-preview images clip outer content, and the narrow image omits the individual blocker list outside its scroll area. Both unavailable previews are complete. None of the images shows Save/Cancel. Their reachability, full blocker text, exact submitted IDs, polling and state/command preservation are established by actual DOM/action/state assertions, not those images.

## Evidence, retained observations and remaining acceptance

Initial artifacts were preserved before the final wrapper replaced browser output. Manifest `.repo-local/verification/f57-initial-evidence-bindings.json` binds both initial logs and six copied images; SHA-256 **`9c011536716f4e3c19909a2b5b2785cf3b4a2a80ae6e78fcde7b6052245e2231`**. All eight copied hashes matched their originals. Final manifest `.repo-local/verification/f57-evidence-bindings.json` binds **28 artifacts**: the eight preserved initial artifacts and their manifest, three final execution logs, the registered receipt and five native logs, four Lab reports and six final screenshots. Its SHA-256 is **`c1786aa7b713033e9e8f5331aa6d71181ea1ac4b63d87c1af5a61cba401f69ba`**.

| Artifact | SHA-256 |
| --- | --- |
| Final affected automated log | `9610ea6871076626844b6858d73ac2745038024721f67350e235e7b3f3479468` |
| Final browser log | `1cf8a3b3bb44e498b321850774ec06294fff2f904de6f32cae9897781baf5414` |
| Final registered receipt | `b2a96d48d54617295e8fba84d387a36c69897844d2bbf99f132b61646784aa76` |

F57's executed initial and final selections have no failed cases. Nonblocking build chunk-size, npm environment and color advisories remain in their original logs. The inherited [#184 receipt](saved-deletion-confirmation-2026-12-04.md) separately retains its TypeScript preflight failure, review corrections and corrected qualification: full 1,090/104 automated result belongs to `8b09644`, corrected 23 automated/104 browser result to `94d5c1a`. Counts across these source boundaries are not added together. Its 79 repository helper passes retain their #184 source binding; helper implementation is unchanged and no new helper run is claimed here.

Two Git fetch attempts returned HTTP 503 during #184 publication. The authorized GitHub Git-data API supplied the published commit and signed merge payload; locally reconstructed Git objects were accepted only after their SHA-1 identities matched the actual GitHub SHAs, complete trees matched the reviewed tree and ordered normal parents matched. No history was rewritten. F57 delivery identities and actual transport checks are recorded in #185/#6.

The fresh genuine Node interface probe in #184 still failed with `ERR_SYSTEM_ERROR` at `uv_interface_addresses` (log SHA-256 `5f8dd490d6252e311a2e2057607c4d8d637a5c0b117c4e10cbc5fdc0605ab913`). LAN was not rerun against that missing prerequisite. #120 remains open; the next action is targeted `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts` on an independently authorized host with genuine private IPv4 enumeration, for both viewports against current main. Actual phone/controller/home-network and human gameplay observations remain separate under the [physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md).

Save schema 4, battle rules 2, migrations, dependencies, scheduler and release content/balance remain unchanged. No new command, storage field, whole npm-test result, cold restore or deployment is claimed; rollback needs no save migration. Broader #135/#136 remain open with their bounded slices delivered, C05 stays deferred and no F58 is selected.
