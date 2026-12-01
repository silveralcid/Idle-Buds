# F7 accessibility audit evidence (2026-12-01)

Issue #71. Source: branch `fnd/f7-accessibility`. Results are local runs; hosted CI is disabled and was not run.

## What is checked

`tests/e2e/a11y-audit.ts` is a dependency-free in-page audit: accessible names on interactive elements, form-field labels, duplicate ids, heading level skips inside `main`, content images/icons without text, and focusable elements inside `aria-hidden`. Colour contrast is not checked. `tests/e2e/a11y.spec.ts` runs it on a prepared account (three Buds, gear) across all 10 navigation destinations, all production skills, and the Active work, Menu, Settings, Report a bug and Submit feedback dialogs, once per Playwright project (desktop 1280 and narrow 390). It first seeds known-bad markup to prove the audit detects each rule. A second test tabs from page start to the navigation (opening the narrow toggle by keyboard), activates a destination with Enter, opens the Menu with Enter, confirms focus moves into the dialog, closes it with Escape and confirms focus returns to the Menu button.

## Violations found and fixes

| Panel | Rule | Result |
| --- | --- | --- |
| All destinations and dialogs | name, label, duplicate-id, heading-skip, image-name, hidden-focusable | 0 violations on first run, desktop and narrow. No markup change was needed. |
| Modal (Menu, Settings, Active work, feedback) | focus restore | FOUND by the keyboard test: after Escape the dialog unmounts and focus fell to the document instead of the Menu button. FIXED in `src/ui/shared.tsx`: `Modal` remembers the opener at mount and refocuses it on unmount. |

Native `<dialog>.showModal()` already supplies the focus trap and Escape handling.

## Accepted exceptions

None. Not covered: colour contrast, screen-reader announcement order, and live-region behaviour.

## Results (local)

- `tsc -b`: clean. `npm run lint`: clean.
- `node tools/test.mjs browser a11y.spec.ts`: 4 passed (desktop and narrow, 2 tests each).
- `node tools/test.mjs browser shell-controls.spec.ts`: 10 passed.
