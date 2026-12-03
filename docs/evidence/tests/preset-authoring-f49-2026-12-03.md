# F49 verification: independently authored formation presets

**Scope:** [F49 #161](https://github.com/silveralcid/Idle-Buds/issues/161), a newly selected conditional connection after F48. Root is the sole integration writer. This record distinguishes source review, real automated/database/browser acceptance, the combined gate and unavailable physical/human acceptance.

## Player outcome and reused authority

Players can create or edit one of three formation presets without configuring the live formation or Tender equipment first. Draft zero to five unique explicitly owned Buds, add/remove/reorder/remap them, and choose actual owned weapon and armor instances or unequipped. The empty lineup means Tender solo. Capture-current, Rename, Clear and separate Apply remain.

Preview and Cancel are local. Drafts survive ordinary polling; missing Bud/gear references remain visible for explicit repair. A bounded selected-slot snapshot rejects silent overwrites. Saving checks structure, names, uniqueness, limits, ownership and gear slots. Temporary commitments, patrol, skill-locked owned gear and full storage can prevent application while preparation remains valid. Existing whole-preset application requirements are reused by a local draft without temporarily changing a saved slot.

The new `authorPreset` command uses existing authenticated transactions, normal elapsed-time reconciliation and account-scoped receipts. It changes only the selected saved intent after reconciliation. Live lineup/loadout, other presets, production, pending output, escrow and published ranked defense are preserved. No new saved shape, migration, dependency, scheduler, content, balance, battle rule, optimization or win prediction is introduced. Save schema 4 and battle rules 2 remain.

## Exact source and reconciliation

| Checkpoint | Identity |
| --- | --- |
| This continuation's starting main | `6ff42fc6c63dfbae7d264fdd7f2617dd63d991da` |
| F49 frozen development implementation | `04497d95b02b456aaa505aad6294b365c9604ad5`, tree `05a453eb6395b2043439966997c239e25ba15b4f` |
| Actual F48 integration base | `568ad62632f99d5d8224a85e35ad5ffa1d4ec009`, through [PR #162](https://github.com/silveralcid/Idle-Buds/pull/162) |
| Normal reconciliation commit | `ac1350909fbf0dbe558d63b071d8ee4f1adfa9b9`; no conflict or runtime/test correction |
| Clean affected and combined source | `aa0ea240962da3ba81778f41cf07d840df914c42`, tree `b409c163d784b28906ad8029731bea354b5ffd0d` |
| Final publication/integration | #161/#6 own exact reviewed/published/merged identities; final documentation changes preserve tested runtime and tests |

F49 core/UI/tests were byte-identical across the actual F48 reconciliation. F48's integrated runtime/tests were present in every F49 acceptance run. Earlier F47/F48 results are retained in their own receipts and are not substituted for this candidate's qualification.

Environment: Node 24.22.3, npm 11.19.1, real isolated PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1, task-local Chromium 158.0.8127.0. All wrappers used `VITEST_MAX_WORKERS=1`. Desktop 1280×800 and narrow 390×844 projects each used an isolated database/server and one worker; root serialized wrappers across worktrees. No LAN skip flag, mocked database, fabricated interface or substituted browser was used.

## Executed results

| Check | Actual outcome |
| --- | --- |
| Affected unit/PostgreSQL/server/MCP | **112/112 passed across 12 files**, 64.34s |
| Affected browser | **38/38 passed**, 19 per viewport, 1.9m each; no failures, skips or retries |
| Full automated suite | **918/918 passed across 87 files**, 381.97s |
| Full ordinary browser | **270/270 ordinary cases passed**, 135 per viewport; desktop 11.5m, narrow 10.2m; no skipped cases or retries |
| Full LAN cases | **Two failures**, one per viewport, before gameplay at genuine interface enumeration; unchanged tests remain enabled |
| Registered lint/typecheck/build/Lab/content | All five slots **PASS**. Lab: four cases / 34 assertions passed; content: no errors or warnings |
| Repository helpers | **79/79 passed**, 5.119s, plus repository static checks |
| Final docs/strict budget/diff/source comparison | PASS on final documentation changes; runtime and tests remain identical to the qualified source. #161/#6 record final reviewed head/tree |

Registered run `20261203T162922Z-07fa6d6b`: **FAIL_OR_BLOCKED**. The test slot exited 1 solely for the two LAN cases after 1074.778s, within its unchanged 1200s limit. All other selected slots passed; source before/after remained clean and identical. Focused and full cases overlap and must not be added together. No F49 implementation or test correction was needed. Existing nonfatal npm environment, color-environment and Vite bundle-size warnings remain; no dependency or policy was changed. Contrast-scanner element exclusions are not skipped browser cases or a complete accessibility acceptance claim.

Affected automated command:

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/preset-authoring.test.ts tests/unit/presets.test.ts \
  tests/unit/gear-arc.test.ts tests/unit/combat-playback.test.ts \
  tests/unit/finite-gathering.test.ts tests/integration/preset-authoring.test.ts \
  tests/integration/representative-saves.test.ts tests/integration/ranked.test.ts \
  tests/integration/server.test.ts tests/integration/lab-mcp.test.ts \
  tests/integration/finite-gathering.test.ts tests/tools/mcp.test.ts
```

Affected browser command:

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser preset-authoring.spec.ts finite-gathering.spec.ts \
  gear.spec.ts equipment-comparison.spec.ts combat-playback.spec.ts ranked.spec.ts
```

Combined registered command:

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python tools/repo.py verify run --name lint --name typecheck --name test \
  --name build --name lab --name content --execute
```

## What the assertions establish

Eight new unit cases use explicit intent, slot and state consequences: empty solo, five-Bud bounds, lineup order, detached input arrays, malformed/extra/duplicate/foreign/wrong-slot rejection, and selected-slot conflicts versus unrelated-slot independence. Fixed projection snapshots survive JSON key-order changes while retaining lineup order; malformed and oversized snapshots reject. Capture, Rename, Clear and another authoring save can each make an editor stale.

Independent expected application blockers cover patrol, a committed Bud, Melee level 22 gear and unequip storage space. These blockers prevent Apply, not saving structurally valid owned intent. Five seconds of ordinary advancement completes one four-second gathering cycle, awards two Scrap with the fixture's tool and leaves three seconds in the next cycle before saving. Tests preserve pending output and all unrelated state. Separate application remains equivalent to existing manual lineup/equipment commands, with atomic rejection on existing restrictions.

Four new real PostgreSQL cases exercise authenticated persistence across server restart, account isolation, same-ID concurrent requests/retries, competing selected-slot saves, durable rejection replay and normal reconciliation. Marketplace commands put real Bud/gear assets into escrow and prove authored references require current ownership; stored missing references survive until explicitly repaired. Direct SQL compares the published ranked defense before and after saving. Temporary breeding-commitment rows are synthetic fixtures, not claims of a legally acquired breeding sequence.

Six new browser flows per viewport exercise actual create/edit/add/remove/reorder/preview/cancel/save controls, ordinary GET polling, valid preparation during patrol, explicit separate Stop/Apply, a polled conflict, and a true in-flight competing rename followed by authoritative 409 rejection. Ownership changes use real authenticated marketplace commands before explicit owned remapping. Lost-response coverage forwards the real save, drops its response, then uses local Cancel and the existing Retry action; the retry has the same command ID/payload and returns the same saved intent. Browser preservation compares the whole returned state to ordinary advancement at the actual receipt timestamp, excluding the presets collection, with separate selected-slot assertions and a retained-slot assertion in the first flow.

Retained gear, existing presets/combat playback, ranked, representative-save, server and MCP cases provide affected regression coverage; the integrated finite-gathering cases also passed. Browser cases do not claim their own full-storage, pending-output or ranked-defense fixture; those are unit/PostgreSQL assertions.

## Independent and visual review

Independent actual core/UI/test review found no substantive issue. Root reviewed the complete diff and six new affected screenshots, three per viewport: ordered lineup controls, explicit unavailable Bud/gear and slot-conflict messages were readable within the existing scrolling dialog. Some images capture the middle of a dialog, so offscreen controls are established by actual interactions rather than inferred from images. The browser assertion checks document horizontal overflow. No physical-device/controller compatibility is inferred.

The final evidence and documentation-only change were independently checked against raw logs, artifact hashes and Git. #161/#6 record the exact final reviewed, published and merged identities; whole-tree publication and fetched integration comparisons are required before closing the packet.

## Evidence files and limits

Affected raw logs are under `.repo-local/verification/f49-focused-unit-database.log` and `f49-browser-affected.log`. Affected browser artifacts were preserved under `.repo-local/playwright-results-f49-affected` before the full gate. Full browser artifacts use `.repo-local/playwright-results`. Registered summary is `.repo-local/verification/f49-registered-full.log`; raw per-slot logs and receipt are under `.repo-local/runs/20261203T162922Z-07fa6d6b/`.

| Artifact | SHA-256 |
| --- | --- |
| Affected unit/PostgreSQL log | `a131c66fcc510e3e9c743df9a14c940476b32624b003923cc1aac73f6888993f` |
| Affected browser log | `f1de5f4285551368162157abdf7f769200d568e511e4a39043f0c14176f2846a` |
| Registered summary | `edf557985acd0a75a15a67d309366964e4e262615b12b458c109d085402e5dff` |
| Registered receipt | `f545fa07623c522fa8788e58b110b73d49b0deaea0195c3a6e9b21f4af494c28` |
| Full automated/browser log (03.log) | `8cdb32c3d6c6c75e9f8deaea8a5af0ade9ecfc0537cc1c503ebd92b32478bb33` |
| Lint (01.log) | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| Typecheck (02.log) | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| Build (04.log) | `53a27ec2a1592a95217041fa708514496653b3355497293a65500b51ff5fd641` |
| Lab (05.log) | `b2e0887e5049e7e8fb2d0d5193b8698fd3648a256fdb8e5da583e8ba862cd263` |
| Content (06.log) | `71dcba8800782fe215545434ef404434c627c1893dbfc4bfd4b583b0063770a3` |
| Repository helpers | `f1c466e8c8a8495212d8554bbbcbbe36f6fd91aecf705e0b1ef99fd3ae570f96` |

Both actual LAN cases threw `SystemError: uv_interface_addresses returned Unknown system error 1` from `networkInterfaces()` at `server/lan.ts:15`, before the private-interface assertion and LAN gameplay steps. The receipt confirms the LAN skip flag was absent. This reproduces the genuine prerequisite blocker in [#120](https://github.com/silveralcid/Idle-Buds/issues/120); no LAN pass is claimed. The unrelated failure does not establish a defect in the independently verified authoring feature. Scoped integration preserves the failed overall result and the unchanged LAN tests.

No security audit, source-migration integrity or cold-restore rerun is claimed for unchanged dependencies/migrations/saved shapes. Real PostgreSQL restart/persistence and representative-save coverage ran as described. Earlier production/replay/restore receipts remain historical evidence for their identified source. Physical phone/controller/home-LAN and human gameplay observations remain unexecuted in the existing manual packet.

All originally selected production packets and conditional F42–F49 are implemented; #161/#6 own final integration confirmation. Broader adaptive-target policies in #135, multi-worker/gathering/adaptive chains in #136 and C05 #45 remain unselected/deferred. No further packet is selected. Next: verify exact publication/integration in #161/#6, then qualify #120 on an independently authorized host with a genuine enumerable private IPv4 interface and complete the existing physical-play packet when available.

