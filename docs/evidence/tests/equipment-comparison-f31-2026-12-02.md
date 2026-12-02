# F31: owned equipment comparison

December 2, 2026. Issue [#117](https://github.com/silveralcid/Idle-Buds/issues/117), master [#6](https://github.com/silveralcid/Idle-Buds/issues/6). Base: `a38febe97f8c1374bb5311c998e8f04bac108a05`. Branch: `fnd/f31-equipment-comparison`. This is implementation-lane evidence; the PR and master retain the actual published-head/base and integration receipt.

## Player outcome and reuse

Formation now has a read-only comparison disclosure for each existing gear slot. Select an actual owned instance, including currently ineligible equipment, or an unequipped baseline. Compare its rolled bonus and maker, raw Tender stats, actual reserve stats, each formation Bud's Command-adjusted Attack, primary discipline, weapon technique, armor effect and Resonance support. The current skill requirements and patrol/unequip-storage restrictions remain visible.

`src/ui/equipment-model.ts` reuses `buildFormation`, `battleRoster`, `getLoadout`, `equipRequirements`, `activityAssigned` and `canReceiveGear`. No formula, stat score or combat prediction is introduced. `src/ui/equipment-comparison.tsx` receives no command callback. Existing `src/ui/combat.tsx` equipment controls apply the explicit player choice as before. Gear that disappears into market escrow is removed from the live picker and its stale preview is replaced by an explanation. Account changes remount the local selection.

No save fields, migration, catalog entries, effects, rewards, battle rules, dependencies or authoritative commands changed. Current saves remain version 4 and battle rules version 2. A numerical change or legal equip choice does not establish combat effectiveness.

## Fresh checks

Environment: Linux x64, Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7, Playwright 1.65.1 and Chromium 158.0.8127.0. Browser invocations used `VITEST_MAX_WORKERS=1` and the previously qualified task-local `PLAYWRIGHT_EXECUTABLE_PATH`. Each browser viewport had its own database/server through the existing wrapper. No owner accounts or databases were used.

Runtime implementation commit: `57279a380767132c01f551fb4f055afd46220d2a`. The subsequent browser locator correction at `695ade5` changes only `tests/e2e/equipment-comparison.spec.ts`; runtime is identical.

| Check | Actual result |
|---|---|
| `VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/equipment-model.test.ts tests/unit/presets.test.ts` | 27/27 pass in two files. Nine independent comparison cases and eighteen existing preset regressions. |
| `npm run typecheck`, `npm run lint` | Pass. |
| `node tools/test.mjs browser equipment-comparison.spec.ts gear.spec.ts shell-controls.spec.ts` on `57279a3` | 12 existing gear/shell/controller cases passed, six per viewport. Four new cases failed at the first preview-select locator, before comparison assertions. This invocation failed overall. |
| `node tools/test.mjs browser equipment-comparison.spec.ts` on `695ade5` | 4/4 pass, two desktop and two narrow, after correcting the test locator to the exposed combobox role. TypeScript and the production test bundle also passed. |
| Screenshot and width inspection | Desktop and 390px narrow screenshots inspected; comparison rows, choices and requirements render within the viewport. Long labels wrap on narrow. |
| `python3 tools/repo.py docs check`, `python3 tools/repo.py docs budget --strict`, `git diff --check` | Pass; strict budget has no warnings. |

An initially overbroad `npm run test:unit -- ...` invocation was stopped before reporting results; it is not counted. The focused direct Vitest invocation above was used instead. The first browser failure was a new-test exact-label query, despite the accessibility snapshot exposing the correct combobox. The corrected tests exercise the same UI and assertions; no production workaround or weakened assertion was used.

## Acceptance meaning

Independent arithmetic fixtures cover Melee 1 with a +2 weapon (6 Attack) versus Ranged 12 with a +3 weapon (10 Attack), the reserve conversion 3 to 5, and Command rounding from zero to one added Attack. Armor raises raw Health from 24 to 25 while reserve Health stays 12. Other cases cover same-instance zero differences, current and proposed unequipped baselines, the armor support-effect fallback, skill changes, full-storage unequip restrictions, patrol locks, absent/cross-account/wrong-slot/unknown-definition candidates and unchanged input state including presets.

Browser acceptance proves that preview interactions issue zero gameplay commands and preserve equipment, loadout and presets; the existing equip selector then submits exactly one explicit command and persists after reload. It also checks locked-item inspection, real authenticated market escrow invalidating a live candidate, a separate account's empty picker, and authoritative rejection of another account's gear. Existing keyboard/gamepad equip confirmation and cancellation pass unchanged. This is real browser/API/PostgreSQL interaction, not a mocked transport.

No battle balance experiment or synthetic win-rate claim was made. Historical replay data and calculations are unchanged. Physical controller, owner phone, home LAN and human comprehension/enjoyment remain separate acceptance. Existing [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) is unaffected.

## Handoff

Independent read-only review of `695ade5` reported no merge-blocking findings. Next: coordinator checks the exact final published head and live integration base, then publishes and integrates this bounded packet under the owner's explicit authorization. Preserve the failed first browser receipt as history; do not label it a passing complete gate. Subsequent changes to runtime require affected acceptance again.
