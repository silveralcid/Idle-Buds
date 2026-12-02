# Connected gameplay expansion, December 2, 2026

**Status:** implementation in progress. **Owner:** Chat Mode integration coordinator, one integration writer. **Base:** `a38febe97f8c1374bb5311c998e8f04bac108a05`. **Tracker:** [#6](https://github.com/silveralcid/Idle-Buds/issues/6). The current owner instruction explicitly selects this work; [Current Release](../../project/CURRENT-RELEASE.md#connected-gameplay-expansion) owns scope.

## Goal and order

Connect chosen objectives, material requirements, worker/equipment decisions and reusable production without changing balance, content, authoritative time, existing rewards or legitimate progress. Reuse the existing catalog, requirements, plans, preferences, transactions and test wrappers. No external framework fits this finite, project-specific read-only accounting better than the existing data/helpers; no dependency is added.

| Packet | Exclusive implementation ownership | Dependency | Acceptance |
|---|---|---|---|
| F28 #114 | Coordinator: material model/UI, production entrypoints, narrow requirement catalog argument; global program docs | Existing F22/F24 | Independent stock/rounding/cycle/source fixtures; real browser, no commands |
| F29 #115 | Coordinator after F28: actual-order comparison and existing production/plan pickers | F24, sequence overlapping F28 paths | Canonical eligibility/duration, replacement/commitment explanations, browser |
| F30 #116 | `f30_pins`: preferences, goals/pin model, Outpost, Statistics, narrow App wiring | Existing F23/F25 | Stable targets, unknown IDs, progress, account isolation and reload browser tests |
| F31 #117 | `f31_equipment`: equipment model/UI, Formation, combat Bible | Existing gear/stat helpers | Independent values, eligibility, stale ownership, no mutation; browser |
| B1 | Next atomic setup packet after production lane integrates | F24/F29 | All-or-nothing real PostgreSQL, duplicate receipts, pending output, offline parity and browser |
| B2–B5, C1–C5 | Select bounded independent lanes after preceding integration; reuse issues | Concrete consumers and available verification | Risk-based tests and source-matched browser acceptance |

All delegated branches start at the recorded base in isolated worktrees. The coordinator alone updates GitHub and integrates. Browser acceptance is serialized because current wrappers share ports 4173/4174; real database suites use `VITEST_MAX_WORKERS=1`.

## Fresh capability checkpoint

Repository clone/read/write permissions and Node 24.22.3/npm 11.19.1 available. Locked installation succeeded. Task-local Chromium 158 launches through Playwright 1.65.1. Disposable PostgreSQL 18.7 initializes, migrates, queries and stops. These are environment probes, not gameplay acceptance. LAN interface enumeration freshly throws `uv_interface_addresses` error 1; [#120](https://github.com/silveralcid/Idle-Buds/issues/120) remains blocked. No interfaces or passing results are fabricated.

## Verification and durable continuation

Focused tests during edits; actual affected browser/database tests before integration; independent review; exact published head and fresh base check before merge. Run broader combined verification at the integration checkpoint. Preserve failed/unrun coverage separately, including LAN and physical/human observations. Use current issue/PR and dated evidence for exact branch/head/results. Rollback is a normal reviewed revert; no destructive saves or history rewrites. Check live GitHub before resuming, then finish the earliest unmerged selected packet with available acceptance. Stop only at the owner's concrete scope/verification/session conditions.
