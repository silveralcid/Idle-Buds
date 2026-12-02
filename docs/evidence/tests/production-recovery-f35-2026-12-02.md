# F35: production recovery in Active work

Issue: [#127](https://github.com/silveralcid/Idle-Buds/issues/127). Branch: `fnd/f35-production-recovery`. Browser-qualified runtime/test candidate: `0cb6d9bcb6e98eae10a16f70d74dc816e2e9559e`, reconciled through main `2bf79d9355820a602dc9daf1f5fee1ee19432a60`. This receipt is a later documentation-only change. Live PR/integration identity belongs to [master #6](https://github.com/silveralcid/Idle-Buds/issues/6).

## Delivered behavior and boundaries

The existing Active work dialog now explains current and queued production prerequisites and exact missing inputs for each order's next cycle. These are independent checks against current stock, not reservations or summed claims. Existing source links and F28 material accounting show remaining current cycles and configured queued cycles. Continuous work has no finite-total claim. Unknown orders fail safely; battle orders are not treated as production.

Existing pause/resume/stop and assignment behavior is unchanged. Recovery text distinguishes explicit Resume from ordinary automatic material/storage recovery. Pending output appears even when no worker is assigned, shows current storage capacity, remains preserved, and links to inventory management. Material/source navigation closes the dialog through an optional callback on existing links; previews themselves have no command callback. No new dashboard, notifications, scheduler, authoritative fields, rewards, SQL migration or balance change was added.

## Fresh verification

Environment: Node 24.22.3, npm 11.19.1, disposable real PostgreSQL 18.7, task-local Chromium 158.0.8127.0, `VITEST_MAX_WORKERS=1`.

| Check | Observed result |
| --- | --- |
| Recovery and material-plan units on the combined candidate | 12/12 passed across two files, including three new recovery cases |
| Actual browser: recovery, material planning, shell controls | 18/18 passed; nine at 1280×800 and nine at 390×844; no skips or retries |
| Typecheck and lint | Passed |
| Browser wrapper's TypeScript and production test-bundle build | Passed |
| Documentation check, strict budget, whitespace | Passed |

Commands:

```bash
VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/production-recovery.test.ts tests/unit/material-plan.test.ts
npm run typecheck
npm run lint
PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/124b994164cf/idle-buds/.repo-local/browser-package/extracted/chromium VITEST_MAX_WORKERS=1 node tools/test.mjs browser production-recovery.spec.ts material-plan.spec.ts shell-controls.spec.ts
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

Independent fixtures distinguish a configured three-cycle order with two remaining cycles, one-cycle input requirements and upstream finite totals. Browser acceptance changes held Scrap from one to two while blocked: the next cycle requires three and misses one, while two remaining cycles require six and miss four. A queued locked Tide Resonator keeps its blueprint requirement. Source navigation, live polling, unchanged activities and zero unintended gameplay POSTs are asserted. A separate full-storage fixture has pending output with no active assignment; inspection/navigation preserves it. Existing keyboard and synthetic gamepad controls also pass; these are not physical-controller observations.

Desktop and narrow shortage screenshots and the narrow pending-output screenshot were inspected. Text wraps, there is no horizontal overflow, and the existing dialog scrolls through long material details. Ignored raw artifacts are `.repo-local/f35-browser.log` and `.repo-local/playwright-results/`.

## Review, corrections and limits

Independent review found no blocking issue. During implementation, typecheck rejected a null count on continuous gathering; the canonical omitted-count shape replaced it and a regression fixture covers that case. Lint rejected a click handler on a noninteractive disclosure; navigation callbacks now attach to the actual existing anchors without disabling lint. One initial browser invocation stopped before any tests because its log directory did not exist; after creating that ignored directory, the first executed browser suite passed all 18 cases. No assertion was weakened.

This read-only packet makes no separate standalone database integration-suite, Lab pacing, backup/restore, LAN, physical-device or human-experience claim. Real PostgreSQL-backed HTTP/browser acceptance above and the later combined program gate remain distinct evidence.
