# Collection safety and capture preview, December 3, 2026

**Status:** ACTIVE; scoped implementation and verification in progress.
**Owner:** root, sole Git/GitHub integration writer and runtime-wrapper owner.
**Issues/base:** [#168](https://github.com/silveralcid/Idle-Buds/issues/168), [F52 #169](https://github.com/silveralcid/Idle-Buds/issues/169); starting main `5e2e4662fe503b85394c7898aa7ed5c7597a3905`, tree `5cb893fd6454b4ef9022f2707ec15c0072ab810b`.
**Authority:** renewed owner continuation and the existing conditional small-capability rule. These are new December 3 continuation decisions, not unmet F51 acceptance.

## Goal and boundaries

Preserve the exact Bud pair reviewed for condensation, then let players inspect saved or unsaved capture-rule priority for an explicit species. Correct two current restore-reporting descriptions to match existing assertions. Preserve all game rules, commands, saves, release content and ordinary production. No new scheduler, capture policy, balance, dependency, deployment or Actions change. Broader #135/#136 policies remain unselected and C05 stays deferred.

Existing `Modal`, `isBudCommitted`, exact-ID command validation and command receipts own condensation behavior. The preview reuses `filterMatches`, `captureChance`, `itemCount` and `budSlotsUsed`; a small pure UI model and the existing editor are sufficient. No external package or reference implementation is needed for these direct consumers of project-specific rules.

## Milestones and exclusive ownership

| Phase | Owner and paths | Dependency | Exit evidence | Current state |
| --- | --- | --- | --- | --- |
| Reproduce #168 | Connected scout: new browser regression; root: execution | Live base reconciled | Real selected B changing to A after authenticated protection/polling | Reproduced on unchanged game source in both browser projects; no condensation sent |
| Correct confirmation | Root: collection UI and owning design | Baseline failure | Frozen pair; latched refusal; exact pair success and safe rejection/retry | Implemented; 18 affected browser passes, nine per viewport |
| Verify authority | Production scout: new PostgreSQL regression; connected scout: browser suite | Existing command semantics | Isolation, atomicity, durable accepted/rejected receipts, pending-output and other-asset preservation | 18 affected automated passes across three files, including eight new PostgreSQL cases |
| Correct restore claims | Restore reviewer: tool success message and Development paragraph | Source/assertion review | Same real cold restore succeeds with accurate reporting | PASS: three accounts/full states, successful migration with records present, all three saves load |
| Implement F52 | Restore reviewer: pure preview model; root: combat editor UI; independent test/review lanes | Issue #169 selected | Literal rule/chance fixtures, no mutation, desktop/narrow draft preview and separate save | Disjoint branch in progress |
| Integrate and qualify | Root only | #168 then F52 reconciled onto actual main | Source-matched affected and registered checks; exact reviewed/published/merged tree | Pending |

Branches: `fix/condensation-confirmation` and `feat/capture-rule-preview`, each initially isolated from starting main. All database/browser/Lab/fixed-port wrappers are serialized by root with `VITEST_MAX_WORKERS=1`; browser projects themselves use separate servers/databases. Other worktrees are preserved.

## Acceptance and rollback

#168 must retain the selected identities during protection, commitments, removal, filtering and polling; refuse a stale pair without new gameplay commands; consume only the reviewed donor once; preserve unselected assets, partial work and pending output; keep a failed response visible and make the existing same-ID retry reachable. Actual PostgreSQL covers race refusal, durable rejected/accepted receipts, account separation and restart. The two restore wording edits change no assertion or procedure and do not rewrite historical evidence.

F52 must show first match, rule/action, no match/skip/full/unavailable/ready status, physical device stock and current conditional chance. All six conditions, ownership versus discovery, market-reserved capacity, no fallback and full-before-stock precedence have literal independent expectations. UI inspection, species changes and discard stay local; separate Save uses the existing command. Explain victory-time XP and current-state limits. Preview never draws RNG or predicts victory/encounter selection.

Normal code reverts require no save migration. The real LAN interface probe still fails with `uv_interface_addresses`; retain #120/tests and report the registered gate honestly. Human and physical-device acceptance are separate. Stop any packet if it needs consequential new policy or unavailable required acceptance; continue executable independent work.

## Current checkpoint

The [#168 receipt](../../evidence/tests/condensation-confirmation-2026-12-03.md) binds the reproduced baseline failures and corrected acceptance to candidate `9a1b7435caed48cefe656116bbeb14fb4f0bc96e`. All 18 affected browser and 18 automated cases pass, including eight new PostgreSQL cases; separate cold restore, all five selected registered static/Lab/content checks and 79 repository helpers pass. Root inspected desktop/narrow screenshots; independent source/acceptance review found no defect. Final changes preserve tested runtime, tests and tools. No integration is yet claimed. Next: publish #168's exact tree, fetch/compare and normally merge, then reconcile F52 onto actual main before qualification.
