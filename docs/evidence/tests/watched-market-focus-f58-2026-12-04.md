# Watched-definition Market focus, F58, December 4, 2026

**Issue:** [F58 #189](https://github.com/silveralcid/Idle-Buds/issues/189). **Initial base:** `a0a32f19d41c0d7dbce7ceb671bb0bcb4de06ac1`.
**Outcome:** implementation, applicable qualification and independent source/acceptance/visual/evidence review complete. #189/#6 own final exact-tree publication and normal integration identities.

## Player result and scope

Market watches previously linked only to `#market`, losing the watched definition from Inventory and sometimes remaining on Market's own Watchlist tab. View listings now carries the exact canonical target into existing Listings: `#market/item:<id>` or `#market/gear:<definition-id>`.

Positive loaded rows match exact supply identity or the offered equipment definition, preserving server order and actual roll/technique/maker details. All listings includes own postings; Sell, Buy and Mine narrow the same definition. Returning from Watchlist to the same target selects Listings and preserves Show; changing target, reloading or Clear resets to All listings. Plain `#market` keeps ordinary browsing.

Explicit empty, malformed, retired, unsupported and instance-based targets show an unavailable-definition state without unrelated fallback. Failed refreshes hide previous focused offers while retaining the target; ordinary recovery restores the current snapshot. Empty matches are described only within that loaded snapshot, which may omit other offers. Browsing, watching, filtering and clearing issue no gameplay command. Explicit trading still uses existing listing IDs, transactions, coins/storage checks, escrow, ownership, races and receipts.

Reuse stays in the existing route focus, `marketTarget`, acquisition summaries, listing cards and authoritative commands. The small shared matcher keeps own-posting exclusion confined to watch summaries. No search endpoint, new polling, pagination policy, automated trade, forecast, hypothetical equipment score or command is added. The touched tax explanation now says rounded down, agreeing with the existing `MARKET_TAX.rounding = floor`, `fillTax`, economy tests and economy owner; arithmetic is unchanged.

## Actual-base and correction boundaries

Initial F58 commit `ec7054972cfb38d4daac6a426c3ae6ac304789b0` normally merged actual #188 main **`ef71512f4c5c858740e5c19731a5176c8302b3de`**, integrated by [PR #190](https://github.com/silveralcid/Idle-Buds/pull/190). Clean merge **`54a3f4451e67f9ebd2313eac4caeebd80f6f6a6e`**, tree **`295ec2548ef97056199381977bd4bded57a0ab5e`**, has those ordered parents and no conflicts. Independent review verified all seven F58 paths identical to the initial candidate and all nine #188 paths identical to actual main, without overlapping paths.

Clean **`0b0655fb4c2b26ea3615ed6c2081a9cb26f1acfe`**, tree `e2829fa8ecebb18c383129f32c36f6ce88cb15e3`, changes only the browser test's selector and fixture identities after the retained first failure. Application, server, unit/integration tests, tools and configuration are identical to the 64-test source above.

Final runtime **`e42f8c50971c1c6174ff885b48a7e45d9fad4954`**, tree **`d3aeb0f66bbb309f48183c5cd678dd57c94fd07f`**, changes only two new status elements from `p role="status"` to semantic `output` after lint rejected the redundant role markup. Copy, matching, commands, state, tests and styles stay unchanged. Subsequent closeout edits are documentation only.

## Observed checks

Results below are separate source-bound observations, not totals to add together.

| Check | Tested source | Result |
| --- | --- | --- |
| Affected unit and real PostgreSQL tests | `54a3f44` | **64 passed / six files**, 37.73s |
| First affected browser attempt | `54a3f44` | **32 passed / six failed**, 16 passed and three failed per viewport; retained below |
| Corrected affected browser selection | `0b0655f` | **38 passed**, 19 per viewport across five files; desktop 1.6m / narrow 1.3m; no skips/retries |
| First selected registered checks | `0b0655f` | **FAIL_OR_BLOCKED**: lint failed on two status-element warnings; typecheck/build/Lab/content passed |
| Experiment Lab smoke | `0b0655f` | Four cases / **34 assertions passed**, zero failed/incomplete cases; 5.447s |
| Content validation | `0b0655f` | PASS, no errors/warnings; 0.469s |
| Final dedicated browser acceptance | `e42f8c5` | **Eight passed**, four per viewport; desktop 26.4s / narrow 20.2s; no skips/retries |
| Final registered lint/typecheck/build | `e42f8c5` | **PASS**, respectively 0.266s / 2.782s / 2.559s |
| Final docs links, strict context budgets and whitespace | Documentation-complete candidate | PASS; configured limits unchanged |

Node 24.22.3, npm 11.19.1, disposable real PostgreSQL 18.7 and previously qualified task-local Chromium 158.0.8127.0 were reused. No installation or dependency changed. Root serialized service-owning wrappers, with the existing per-viewport database/server isolation. The existing build chunk-size advisory remains visible.

```bash
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/market-focus.test.ts tests/unit/acquisition-model.test.ts \
  tests/unit/market-model.test.ts tests/unit/economy.test.ts \
  tests/integration/server.test.ts tests/integration/fresh-trade-journey.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser market-focus.spec.ts acquisition-tracking.spec.ts \
  market-storage.spec.ts world.spec.ts production-dialog-recovery.spec.ts
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run \
  --name lint --name typecheck --name build --name lab --name content --execute

VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser market-focus.spec.ts
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run \
  --name lint --name typecheck --name build --execute
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

The first registered receipt `.repo-local/runs/20261204T130704Z-f7119792/receipt.json` retains FAIL_OR_BLOCKED on clean `0b0655f`, with its actual lint failure and four passing slots. The final three-slot receipt `.repo-local/runs/20261204T130831Z-97980291/receipt.json` records clean `e42f8c5` and the same tree before/after execution. No later full registered selection, full `npm test`, full automated/browser suite, cold restore, helper suite, dependency audit or LAN pass is claimed. Unchanged rules and content retain their separately identified Lab/content results.

## Retained failures and narrow repairs

The first actual browser attempt failed three new cases in each viewport. Four failures used an exact `getByLabel('Show')` locator that did not resolve the select; all four recorded accessibility snapshots exposed the actual combobox named Show. The corrected role/name locator preserves the original filter expectations and timeouts.

The two other failures occurred while setting up the later gear test. Traces record successful earlier listings with fixture IDs `focus-low-blade` and `focus-high-blade`, then a later account's `focus-low-blade` post returning 500. The fixture reused globally open instance IDs, contrary to `market_unique_open_instance(asset_kind, instance_id)` in the unchanged initial migration. Seller-qualified IDs now flow consistently through fixtures, posts, lookups and reposts. The deliberately misleading `scrap-blade` instance ID still belongs to a Fiber Vest and is listed only in the first case. No database constraint or server behavior was weakened.

The failed run remains `.repo-local/verification/market-focus-attempt1-browser.log`, with its screenshots/traces under `market-focus-attempt1-artifacts/`. The subsequent 38-pass artifacts remain separately archived under `market-focus-qualified-0b0655f-artifacts/`. Independent review verified the test-only correction and retained failure mechanism.

The later lint failure identified exactly the two `jsx-a11y(prefer-tag-over-role)` warnings. Semantic output elements corrected them without suppressing rules or changing status behavior. The final eight browser cases and three selected static checks resolve this correction separately; the earlier failed receipt remains failed.

## Acceptance and independent review

Six pure cases use literal IDs, listing order, counts, prices and roll values. They cover all/sell/buy/mine, own and other postings, positive remaining, gear definition versus instance identity, absent versus explicit empty focus, wrong/retired/malformed catalog targets, a valid empty match, input preservation and unchanged watch-summary ownership semantics. Expected projection results do not call the matcher being tested.

The four dedicated browser cases per viewport exercise the real app and authenticated server with disposable progressed account fixtures. Trades use ordinary HTTP commands and PostgreSQL. The only simulated boundaries are a controlled failed world response and a held browser purchase while the real seller cancels its listing. The suite checks Inventory and Market Watchlist entrypoints, repeated same-target navigation, reload/back/clear, all filters, both actual gear rolls and a misleading instance ID, invalid/unavailable/empty states, live removal and normal recovery. Browsing sends zero gameplay POSTs and preserves the whole player state apart from reconciliation time.

The explicit purchase submits the selected high-roll listing UUID with quantity one and must transfer that exact gear object. The entire buyer state equals its prior state with only the 35-coin deduction and purchased gear changed. The held-click race then submits the reposted low-roll listing ID, receives the real 404 `This listing is no longer open.`, and preserves the whole buyer state without substitution. Existing acquisition, general-store capacity, multiplayer trade and all 14 #188 recovery cases passed in the broader 38-case selection.

Independent reviews found no source/expectation blocker, verified actual-base blob preservation and checked the later test correction. Independent review inspected all eight final PNGs. Focus headings, bounds copy and invalid/unavailable explanations are readable; assertions check no horizontal page overflow. Existing journal toasts obscure parts of the first watched card in both layouts. In the scrolled refusal captures, sticky chrome covers the desktop refusal banner and the narrow Clear link. The narrow unavailable explanation lies below the initial viewport in its full-page image. No PNG specifically captures the valid Quartz no-match state. These images do not prove every control unobstructed, physical touch/controller behavior or human usefulness; navigation, no-match, purchase and refusal claims come from the actual browser assertions and inputs.

## Compatibility and remaining work

Save schema 4, battle rules 2, migrations, dependencies, scheduler, trading arithmetic, content/balance and broader #135/#136 remain unchanged. Rollback is an ordinary code rollback without save migration. C05 stays deferred; no F59, deployment, spending or Actions is selected.

This continuation's genuine interface probe on starting main `a0a32f1` still failed with `ERR_SYSTEM_ERROR` / `uv_interface_addresses`, before private IPv4 enumeration. Its raw result is retained here without claiming a new probe on every candidate or a LAN suite run. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open. The next acceptance is `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts` on an independently authorized capable host against then-current main, followed by the separate [physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md).

## Artifact integrity

Raw artifacts remain ignored. Paths are relative to the F58 worktree. Independent final review recomputed all 23 listed hashes and confirmed source boundaries. The eight native logs are included within those 23 artifacts and also match their respective registered receipts.

| Artifact | SHA-256 |
| --- | --- |
| `.repo-local/verification/market-focus-affected-automated.log` | `02aa9db392e9b33827debe97cb7b3c3cade23eee362b53f34023b2f4fce26790` |
| `.repo-local/verification/market-focus-attempt1-browser.log` | `85de09a49ecc3f1dab86eb65f360dee7813e222317575c9f42b2e2948e6f5c58` |
| `.repo-local/verification/market-focus-affected-browser.log` | `989bea385fe902da33f619acc4c85783c1546657662ce299610f29d8388f4bd2` |
| `.repo-local/verification/market-focus-final-browser.log` | `50ea3db1df5f573d41e25e3ea8c6930d60aca1ba7bf097216e35111810aa7ea4` |
| `.repo-local/verification/lan-interface-preflight.log` | `8c3ecad9f35f0f3ffbc7b10418f74888c5fd52e3f50a20dc131918cda2383e18` |
| `.repo-local/runs/20261204T130704Z-f7119792/receipt.json` | `e7b24cc79393634d8c1857d00c49f6fe8db518e994a843af2ad04bbf350b75a9` |
| `.repo-local/runs/20261204T130704Z-f7119792/01.log` | `5d2cf72592c96b1bf09cd0a79753759a6a38952daa41a3f861645fc61fb0ba69` |
| `.repo-local/runs/20261204T130704Z-f7119792/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `.repo-local/runs/20261204T130704Z-f7119792/03.log` | `9d8a260cf4962863f0815365cf996d2c4acc3ce83f3b03ed3be9e11da6e022a4` |
| `.repo-local/runs/20261204T130704Z-f7119792/04.log` | `1c2968d67ee2c3230ffcca94f6f043de9d9563214f6d9c6903fe7a8438da3dc8` |
| `.repo-local/runs/20261204T130704Z-f7119792/05.log` | `71dcba8800782fe215545434ef404434c627c1893dbfc4bfd4b583b0063770a3` |
| `.repo-local/runs/20261204T130831Z-97980291/receipt.json` | `222907193e3757d5e234ca5cc8ed71b817cf51888cfd482dbd6632a743546fb9` |
| `.repo-local/runs/20261204T130831Z-97980291/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `.repo-local/runs/20261204T130831Z-97980291/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `.repo-local/runs/20261204T130831Z-97980291/03.log` | `f496c8f8d1b0ac5d3467c12627884f255be296a0605729a5641a342c4df2f590` |
| `.repo-local/playwright-results/desktop/market-focus-a-failed-worl-83c15-ry-restores-the-same-target-desktop/unavailable-market-focus.png` | `a1bf7874ab8e615274d39ec5c2e4df4095037c52ffb05d132f52ef95697e0f92` |
| `.repo-local/playwright-results/desktop/market-focus-invalid-and-e-d6c5e-empty-filter-stays-explicit-desktop/invalid-market-focus.png` | `f6b94038166037919c6a37db76ecb93c83ca944fa02f44893e662305fd4e203d` |
| `.repo-local/playwright-results/desktop/market-focus-live-cancella-94eb5--authoritative-race-refusal-desktop/market-focus-authoritative-refusal.png` | `d03dbee757fe5f677c13bacfde0dcc35da26cdbef47b686e9118a33cef46c1e8` |
| `.repo-local/playwright-results/desktop/market-focus-watched-defin-1e396-k-and-clear-without-trading-desktop/watched-gear-listings.png` | `17037b9d535d4010c107bbf8ce367ede5017ca4ce38e3323654356e528fe0299` |
| `.repo-local/playwright-results/narrow/market-focus-a-failed-worl-83c15-ry-restores-the-same-target-narrow/unavailable-market-focus.png` | `607179ff2d4ab270c3660efb241127f5114584b3b5777f0cf5166d086eca6583` |
| `.repo-local/playwright-results/narrow/market-focus-invalid-and-e-d6c5e-empty-filter-stays-explicit-narrow/invalid-market-focus.png` | `6c33beb2338871ea487de96c73d17108fef2964670d40d9d005554492bdb2760` |
| `.repo-local/playwright-results/narrow/market-focus-live-cancella-94eb5--authoritative-race-refusal-narrow/market-focus-authoritative-refusal.png` | `73e2508deb45e1c53ec55b9ed9af22b24c3f95869efc6e18e1ee8b9fe8742405` |
| `.repo-local/playwright-results/narrow/market-focus-watched-defin-1e396-k-and-clear-without-trading-narrow/watched-gear-listings.png` | `9f31c4d3ebf14d5447d84f45dae7c1a80b0c00a0febec64c2e5487d82d5359b3` |
