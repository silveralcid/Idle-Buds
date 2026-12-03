# F54 compared-equipment action and combined qualification, December 3, 2026

## Outcome and exact source

[F54 #173](https://github.com/silveralcid/Idle-Buds/issues/173) lets the player apply the exact equipment instance currently being compared, or explicitly unequip that slot, through the existing authoritative equip command. Inspection remains local, current selectors remain available, and ownership loss never substitutes another piece. The full combined source includes F53's progress-preserving limit on continuous production.

| Identity | Exact source |
| --- | --- |
| This continuation's starting main | `cde4e0974c0d8fc3649b625f3e5b6bef4c49eb81` |
| Actual F53 integration base | `a0cebde50ecf52495c27af77051494fac6a5e3e6` |
| F54 development | `59645695e130f45e73eb551f5bf40175d2acf9bc` |
| Normal reconciliation to actual F53 main | `1deb4548ac4aacf3e85f183784add915bcb08bee` |
| Clean combined qualified candidate | `cbcb1eba355dac53e698a37f59db7371119d9569` |
| Qualified candidate tree | `79eae9b412fee005d8ebc556d5e7450b34f20c95` |
| Branch | `feat/apply-compared-equipment` |
| Full registered run | `20261203T202643Z-dd9f8a6d` |

F53 merged through [PR #174](https://github.com/silveralcid/Idle-Buds/pull/174), published head `4917dddc0e31fbd1331035cd80189b9b438f46f1`, reviewed local `3548522e2f36449cd56d982551381035487d8026`, with equal reviewed/published/merged tree `339fef3629f014f779a81705b15e0f4286e8365f`. Its [receipt](continuous-limit-f53-2026-12-03.md) retains scoped qualification and controlled-fault sensitivity. F54 normally reconciled the actual integrated base without conflicts before qualification; the four-file feature delta and unchanged F53 contents received independent review.

The initial ten browser cases ran on the original base with uncommitted F54 source. A later test-only screenshot-framing improvement preceded development commit `59645695`; no application behavior, fixture or assertion changed. Focused 40-case automated and 14-case browser acceptance then ran on clean reconciliation `1deb4548`. The next commit changed only routing/checkpoint documentation. The full registered gate, repository helpers and separate cold restore exercised unchanged clean `cbcb1eba`. This receipt, completed plan and final continuation updates are subsequent documentation changes; application, tests, tools, dependencies and verification configuration remain identical to the qualified candidate. #173 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final reviewed/published/merged identities and normal integration confirmation.

The registered run began `2026-12-03T20:26:43+00:00` and finished `2026-12-03T20:48:38+00:00`. Source before and after is clean and identical. Generic remote-freshness and PR-state fields remain `NOT_VERIFIED`; fresh GitHub reconciliation is separate. After the full run, main was fetched again and remained the actual base above, with no open PR or competing writer observed.

## Reuse and behavior

The small application change is in `src/ui/equipment-comparison.tsx`, with the existing `run`/disabled props passed from `src/ui/combat.tsx`. The selected comparison result supplies the exact instance ID, or explicit null for Unequipped. Existing comparison calculations, equip requirements, authenticated command handling, transaction receipts, storage recovery and API retry behavior remain authoritative. F54 adds no command or persistence field.

Missing/escrowed selections cannot apply, currently equipped choices disable redundant action, and current skill, patrol and unequip-storage restrictions remain visible. A same-slot swap works at full storage under existing rules; unequipping needs free capacity. A patrol or ownership change after the click receives normal authoritative refusal. An unconfirmed response retains the original command ID and primitive gear ID for Retry, even when the player inspects another local candidate.

The action leaves saved presets, published ranked defense, gear rolls, formation, production intent and pause/progress unchanged apart from normal elapsed-time reconciliation and existing recovery when capacity is freed. Comparison remains a statement of current equipment effects rather than a combat-outcome guarantee. [Combat](../../design/bible/08-combat.md#apply-an-exact-compared-equipment-instance-f54), [Current Release](../../project/CURRENT-RELEASE.md) and the [completed plan](../../plans/completed/production-limit-equipment-action-2026-12-03.md) own the selected behavior.

## Executed checks

Root serialized all database/browser/Lab and fixed-port wrappers. Runtime: Node 24.22.3, npm 11.19.1, PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. The qualified browser was `/workspace/scratch/f2898f87c0c6/idle-buds/.repo-local/browser-package/extracted/chromium`. The registered environment records no external DATABASE_URL and no IDLE_BUDS_LAN_BROWSER_BLOCKED flag.

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser compared-equipment-action.spec.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/equipment-model.test.ts tests/integration/server.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser compared-equipment-action.spec.ts equipment-comparison.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck --name test \
  --name build --name lab --name content --execute
VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore
python3 tools/repo.py check --tests
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

| Check | Observed result |
| --- | --- |
| Initial original-base browser | **PASS: 10/10**, five per viewport; separate from actual-base qualification |
| Affected automated on actual base | **PASS: 40/40 across two files**, 30.80s, using existing equipment-model and real PostgreSQL server acceptance |
| Affected desktop/narrow on actual base | **PASS: 14/14**, seven per viewport; desktop 43.1s, narrow 42.0s |
| Independent source and expectation review | No concrete remaining defect; exact-ID expectations, authority/races, storage and retry reviewed |
| Full automated phase | **PASS: 1,007/1,007 across 96 files**, 380.99s, including real PostgreSQL and tool/MCP suites |
| Full ordinary browser phase | **PASS: 336/336**, 168 per viewport, including all six F53 and five F54 flows per viewport |
| Full genuine LAN cases | **FAIL: 2/2**, one per viewport, before gameplay at genuine interface enumeration |
| Registered test slot | **FAIL**, exit 1 after 1302.987s, within the unchanged 1500s budget |
| Other registered slots | **PASS:** lint 0.365s, typecheck 2.386s, build 3.230s, Lab 5.613s, content 0.371s |
| Lab/content detail | Four cases/34 assertions passed; zero incomplete or failed assertions; catalog zero errors/warnings |
| Registered overall | **FAIL_OR_BLOCKED**, retaining both LAN failures |
| Separate real cold restore | **PASS**; cleanup phase entered at trace +4.4s |
| Repository helpers/static | **PASS: 79/79**, 5.120s, plus template static checks |
| Final documentation/source checks | Docs, strict budget and whitespace pass; qualified runtime/tests/tools/configuration unchanged |

Focused counts overlap the full totals and are not added to them. No acceptance case was skipped or retried. No timeout, test expectation, interface requirement or project was weakened. No application or behavioral-test correction was needed during F54 qualification. Build output retains the existing minified-chunk advisory over 500 kB; npm's http-proxy and browser NO_COLOR/FORCE_COLOR notices remain nonblocking.

The separate restore refused backup and restore while the disposable server was running, detected corruption, retained a pre-restore copy, restored identical usernames and complete player states for three accounts, reran migrations successfully with migration records present, and loaded 3/3 restored saves with zero failures. +4.4s is the trace's cleanup marker, not a separately measured wall-clock duration. These assertions do not establish equality of every account column or the entire migration-history table.

## Acceptance and artifact inspection

The new five browser flows use literal IDs for similar rolled gear and independent expected loadouts, with ordinary `advance` used only for elapsed-time reconciliation. They cover weapon/armor application, explicit unequip, local inspection and polling, reload, untouched saved intent/paused production/formation/published defense, full-storage swaps and blocked unequip, skill/patrol restrictions, real post-click patrol and market-ownership races, and a committed lost response followed by the same original request ID and exact gear after another local preview. Existing model/server checks and the complete suite supply broader rule, transaction and account-isolation coverage.

Initial narrow element captures placed the real fixed header through a comparison taller than the viewport. The helper now centers the actual action and captures the viewport for tall comparisons; fitting comparisons retain element capture. This is evidence framing only: no CSS, fixtures, assertions or application behavior changed. Root inspected the reconciled desktop exact-instance view and narrow full-storage/unconfirmed-action views. They show the expected action and eligibility state. This is agent inspection of automated browser artifacts, not physical-device or human gameplay acceptance.

Both full LAN failures are `SystemError: uv_interface_addresses returned Unknown system error 1` in `server/lan.ts:15`, called by the unchanged `tests/e2e/lan.spec.ts` before LAN server launch/gameplay assertions. Root inspected both actual error contexts. Ordinary cases continued afterward and completed. The earlier F52 failure and fresh start-of-turn interface probe remain separate source-bound history; this full run supplies new failures on the combined candidate. [#120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open.

## Compatibility, limits and next action

Save schema 4, battle rules 2, eight migrations, dependencies, content/balance and release envelope stay unchanged. Normal code rollback needs no save migration. Full automated/browser and cold-restore evidence establish the exercised local boundaries; public deployment, physical phones/controllers/home-network behavior and human enjoyment have not been accepted. Dependency audit and archived-source migration validation were not selected because those scopes did not change. GitHub Actions remains disabled.

The selected F53/F54 implementation and qualification are complete. Final exact-tree publication/integration is recorded in #173/#6. After confirming that live delivery, the next acceptance is targeted LAN on an independently authorized host with genuine private IPv4 enumeration, followed by separate human/device observations. Do not repeat completed packets or fabricate an interface. Broader adaptive targets #135 and multi-worker/gathering/adaptive chains #136 remain open, C05 #45 stays deferred, and no F55 is selected. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) owns the resumable next action.

## Retained artifact hashes

Raw focused/restore/helper logs and inspected screenshots remain under ignored `.repo-local/verification`. Registered logs/receipt are under `.repo-local/runs/20261203T202643Z-dd9f8a6d`. Full feature screenshots and both LAN failure contexts/traces were preserved under `f54-full-artifacts`; the inspected actual-base images are preserved under `f54-reconciled`.

| Artifact | SHA-256 |
| --- | --- |
| `verification/f54-browser-initial.log` | `9f2621b36048df07d2f37c3fbdfd32a8d35252d1e0c376cd9dbd9bc5edc6ae2b` |
| `verification/f54-affected-automated.log` | `5dcbe6116143ec41726b3166acc68d6997d919adc8dc4fda45655d63d698f715` |
| `verification/f54-affected-browser.log` | `82acec5f200fafbf940d944ab2a68d44cd02a5884b6bcd284b6743f19fc63a3f` |
| `runs/20261203T202643Z-dd9f8a6d/receipt.json` | `6257babc62ad366db914ac3a83c2a7c22f1e3f98839aa247f8918671141d737d` |
| `runs/20261203T202643Z-dd9f8a6d/03.log` | `0bfd4940e207afcef3dd8a58ea3b5c2549521c68c83d2553753361861f1f93ce` |
| `verification/f54-restore.log` | `97335bc16c6810e9c6aa89b8e82be7e051ee5852c0f003682c52fcb4f5d3eec6` |
| `verification/f54-helpers.log` | `e4c32d9cb02dda03fa5a2b9a0d28c1d90b0dffa2d55f83a414607cc1baf1efe1` |
| `verification/f54-reconciled/desktop/compared-equipment-action--2e572-ction-and-published-defense-desktop/compared-exact-instance.png` | `b2d6655bf0541e18dd3dcb558922aa1a0ba424b8e71abf7b03b9f5cff5b1a6af` |
| `verification/f54-reconciled/narrow/compared-equipment-action--914db-ning-awarded-pending-output-narrow/compared-full-storage.png` | `10b6306c880351e50027e54dbb4825aa820df00307fcdbc0b3b2acdc99d17365` |
| `verification/f54-reconciled/narrow/compared-equipment-action--efc1e-r-a-different-local-preview-narrow/compared-unconfirmed-action.png` | `16dd768793538d05f464492529af783373170e0fcead0ed25d09ee35d3d93870` |
| `verification/f54-full-artifacts/desktop/lan-explicit-LAN-launcher--379ca-ersistent-development-saves-desktop/error-context.md` | `baf0f7d198daad1b3b0cb98b12b7451985a796baa6576b2d06df8e2c6f8bb563` |
| `verification/f54-full-artifacts/narrow/lan-explicit-LAN-launcher--379ca-ersistent-development-saves-narrow/error-context.md` | `baf0f7d198daad1b3b0cb98b12b7451985a796baa6576b2d06df8e2c6f8bb563` |
