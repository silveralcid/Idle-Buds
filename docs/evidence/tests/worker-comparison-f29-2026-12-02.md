# F29 actual-order worker comparison acceptance

Owner authorization: connected gameplay program, December 2, 2026. Issue [#115](https://github.com/silveralcid/Idle-Buds/issues/115), master [#6](https://github.com/silveralcid/Idle-Buds/issues/6).

## Source and outcome

Runtime and browser-tested integration candidate `37dc413` on `fnd/f29-worker-comparison`, based on integrated main `3969d2f235acab288cb0b386b4464520f2a1a0cb` (F28/F30/F31). This evidence and the Bible description are subsequent documentation-only additions. The PR records the published head and exact tree correspondence.

`src/ui/worker-model.ts` rehearses existing start/plan preflight on copies; `worker-comparison.tsx` shows each actual order's aptitude, millisecond-derived duration, commitments, replacements and unmet requirements. Existing production and saved-plan pickers select explicitly and retain stale selections safely. No gameplay rule, version, balance or authoritative persistence changed.

## Fresh verification

- `VITEST_MAX_WORKERS=1 npx vitest run tests/unit/worker-model.test.ts tests/unit/production-plans.test.ts tests/unit/material-plan.test.ts`: **28 passed in 3 files** on combined source. Earlier worker+plan run: 19 passed.
- Worker model fixtures independently establish 5,000 ms Tender versus 4,955 ms level-one/no-craft-IV Bud, and 6,937 ms for another actual recipe; reject wrong aptitude, foreign ownership, formation/breeding commitments, malformed orders and later locked queue entries. Single-order displacement differs correctly from saved-plan refusal. Original state, pending output, queues and plans are preserved.
- `PLAYWRIGHT_EXECUTABLE_PATH=<task-local Chromium> VITEST_MAX_WORKERS=1 node tools/test.mjs browser worker-comparison.spec.ts production-plans.spec.ts material-plan.spec.ts`: **14 passed**, 7 desktop and 7 narrow. Real disposable PostgreSQL18.7 and Chromium158/Playwright1.65.1.
- Browser cases prove inspection/selection sends no gameplay POST, then explicit Make uses the selected Bud; changing workers keeps a nondefault Quartz order; a new commitment cannot substitute another worker; a removed selected worker disables both Make and Apply without fallback; later plan requirements refresh from the server. Existing F24/F28 flows pass. Both viewports assert no horizontal overflow; narrow comparison screenshot inspected.
- Typecheck/lint passed before integration; final static/documentation checks are recorded in the PR.

## Review and corrections

Independent source review found stale-selection fallbacks, compared-order drift and unsafe malformed battle input. All were corrected before browser acceptance; reviewer rereview at `37dc413` found no remaining blocker. New browser regressions reproduce the relevant state transitions. An initial unit assertion expected an explicitly present undefined error property; the model correctly omitted it, so the assertion now checks the error value separately. No runtime rule or acceptance guarantee was weakened.

## Limits

Cycle duration is theoretical, not total completion ETA. No dedicated database rule change needed; browser acceptance used the real authenticated PostgreSQL API and retained command safeguards. This is not full-suite, LAN, physical device or human enjoyment acceptance. LAN #120 remains independently blocked. Save schema4 and battle rules2 remain unchanged.
