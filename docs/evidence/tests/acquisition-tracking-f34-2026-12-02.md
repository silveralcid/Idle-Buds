# F34: equipment acquisition and market tracking

Issue: [#126](https://github.com/silveralcid/Idle-Buds/issues/126). Base: `3969d2f235acab288cb0b386b4464520f2a1a0cb`. Branch: `fnd/f34-acquisition-tracking`. Runtime/test candidate: `3a69d594f4af1d219eb831dac7ccbcc468b1de38`; this receipt is a later documentation-only commit. Integration and PR receipts belong to the master tracker.

## Delivered behavior

Inventory and Market share acquisition preferences: three desired equipment definitions and six watched item/equipment definitions. The limits use the existing three-slot planning convention and permit a market target plus several ingredients. Lists persist per account/browser, prevent duplicates, allow explicit removal, and handle malformed or retired IDs without catalog dereferences or fabricated availability. Reset interface preferences clears these lists, and unavailable browser storage is disclosed.

Equipment wishes keep definition identity separate from actual rolled instances. Current equip requirements, recipe skill/blueprint prerequisites, canonical source navigation and explicitly selected finite recipe cycles connect to F28 material accounting. The gear-label fallback in the shared item display helper now uses the existing definition name, correcting raw gear IDs exposed by this new planner consumer. The equip-requirements argument was narrowed to the definition ID it already reads; runtime eligibility is unchanged.

Market watches show store stock/fixed prices and positive open offers/orders from the latest loaded world snapshot, excluding own postings. Gear matches use the offered instance's definition, never its instance ID. The server bounds returned listings, so the interface explicitly says other offers may exist, reports lowest/highest **shown** prices, and distinguishes no matching shown offers from unloaded/unavailable data. Failed refreshes hide previous stock and prices. No prediction, reservation, purchase, craft, assignment, reward, new persistence schema or rolled gear is created.

## Fresh verification

Environment: Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7, task-local Chromium 158.0.8127.0. `VITEST_MAX_WORKERS=1` preserves fixture isolation.

| Check | Actual result |
| --- | --- |
| Focused Vitest: acquisition, market, pins, journal preferences, equipment comparison, material planner, goals | 94 passed across seven files, including 11 new acquisition cases |
| `npm run lint` | Passed |
| TypeScript | Passed; both final browser and production-build wrappers reran `tsc -b` on the corrected candidate |
| Browser: acquisition tracking + existing item relationships + market storage | 16/16 passed, eight per viewport; desktop 35.6 s and narrow 32.9 s, no retries or skips |
| `npm run build` | Passed on the corrected candidate |
| `python3 tools/repo.py docs budget --strict` | Within configured limits; no warnings |

Focused unit command:

```bash
VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/acquisition-model.test.ts tests/unit/market-model.test.ts tests/unit/pins-model.test.ts tests/unit/journal-notify.test.ts tests/unit/equipment-model.test.ts tests/unit/material-plan.test.ts tests/unit/goals.test.ts
```

Browser command, with the existing task-local Chromium path supplied through `PLAYWRIGHT_EXECUTABLE_PATH`:

```bash
VITEST_MAX_WORKERS=1 node tools/test.mjs browser acquisition-tracking.spec.ts item-relationships.spec.ts market-storage.spec.ts
```

Independent model expectations include two Scrap Blade cycles requiring eight Scrap and two Fiber, consuming only three Scrap and one Fiber already held; no actual gear is counted as recipe material. Other fixtures distinguish equip levels from crafting levels/blueprints, mixed gear rolls from definitions, own/filled/other-item offers, seven store units, six shown sell units, eleven funded buy units, and an older matching offer outside a 100-entry loaded snapshot.

Browser acceptance exercises actual registration, second-account login, persisted preference reloads, add/remove/duplicate/limit behavior, selected recipe and cycle input, source/production navigation, and a second authenticated player's real market listings/cancellation reflected through normal polling. Tracking and preview actions must produce zero gameplay POSTs and preserve the viewed player's inventory, equipment, loadout, presets, production plans, active orders and coins. Initial-world loading and failed refreshes are deliberately injected at the HTTP boundary; successful market state and trading fixture commands use the real server and disposable PostgreSQL.

## Reproduced failures and review

The first browser run on `4a89b4e` passed 10/16 cases. It exposed inconsistent supply labels in the new watch UI, raw gear IDs in the reused material/source presentation, and a test-only seller request missing the required Origin header. These were corrected by reusing existing supply labels, adding safe gear-definition labels to the shared presentation helper, and sending the legitimate same-origin fixture request. Quantity assertions remain unchanged. Existing source/store regressions and account isolation passed that first run.

Independent parent review also caught overbroad market wording: the world response is bounded, so absence and global minimum-price claims were unjustified. Corrected snapshot wording, a bounded-offer fixture and browser copy assertions preserve this distinction.

The corrected rerun on `3a69d594` passed all 16 browser cases. Equipment-acquisition and market-watchlist screenshots were inspected at 1280×800 and 390×844. Controls, definition labels, locked prerequisites, finite material quantities and snapshot qualifiers remain readable with no horizontal overflow; the existing journal notifications overlay part of the captured view and can be dismissed. The long upstream plan uses the existing vertically expanded material disclosure.

Ignored raw artifacts: `.repo-local/f34-browser.log`, `.repo-local/f34-browser-rerun.log`, and per-project Playwright results, including `equipment-acquisition.png` and `market-watchlist.png`. This packet changes no game/save/battle rules or server transactions. No separate database integration-suite, Lab pacing, physical device, controller, LAN or human-enjoyment claim is made from these read-only features.
