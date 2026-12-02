# Foundation expansion, reconciliation and implementation

**Status:** COMPLETED IMPLEMENTATION SEQUENCE, archived December 2, 2026. F26 final qualification is tracked separately in [PR #118](https://github.com/silveralcid/Idle-Buds/pull/118). **Original integration owner:** the program’s Chat Mode root agent.
**Authority:** the owner's December 2 implementation program, scoped by [authority](../../design/AUTHORITY.md); master [#6](https://github.com/silveralcid/Idle-Buds/issues/6).
**Starting main:** `d8027d6ef81e2ddf9c937e260c6ad49b0c651a4e` (PR #99). This matches the prior audit baseline. No open PRs at initial reconciliation; open issues were #6 and #45. F1–F19 are already integrated and must not be repeated. Historical C05 stance branches are unmerged failed experiments, not implementation candidates for this program.

## Closeout routing

F20–F25 and the selected conditional F27 roster filters are integrated through `067889211e7f8bdb1abcce51f83f843236d75827` ([PR #119](https://github.com/silveralcid/Idle-Buds/pull/119)). F26 Lab contracts, numerical assertions and reporting are implemented in PR #118; its final combined gate and integration were pending when this routing checkpoint was written. The [program receipt](../../evidence/tests/foundation-expansion-f26-2026-12-02.md) owns exact final source/results, and the [continuation](../../prompts/foundation-expansion-continuation.md) owns any remaining action. Do not restart delivered packets from this historical plan. The [opportunity assessment](../../project/FOUNDATION-EXPANSION-OPPORTUNITIES.md) ranks possible next work within the unchanged scope; human and physical-device acceptance remain separate.

## Accepted outcome and boundaries

Add concrete reusable player capabilities: safer catalog authoring, complete item relationships, actionable challenge/collection guidance, distinct ownership/discovery filters, saved per-worker production plans and derived collection/challenge objectives. Reuse React/TypeScript/Vite, Fastify/PostgreSQL, deterministic rules, authenticated commands/receipts and the existing Lab.

No general refactoring, balance sweeps, new runtime dependency/service, public deployment, paid infrastructure, hosted Actions, content-limit expansion, reset or loss of legitimate player progress. C05 remains a separately deferred investigation over the same owned assets; its proposed stance was not integrated. Human enjoyment and physical/LAN qualification remain separate from automated execution.

## Packets and dependency order

The linked GitHub issues own acceptance and current delivery status. The original sequence and write ownership below are retained as history, not as outstanding work; the closeout routing above supersedes the initial checkpoint.

| Packet | Owner surfaces | Dependencies | Required evidence |
|---|---|---|---|
| F20 reconciliation / Linux fixture | Current owner docs; `tools/tests/test_repo_tool.py`; this plan | None | Reproduced fixture failure; focused/helper/docs checks; environment findings |
| F21 content validation | `tools/lab/content.ts`, catalog references, catalog fixtures/tests | None | Independent invalid fixtures, valid catalog, Lab/static checks |
| F22 item relationships | `src/data/item-index.ts`, `src/ui/item-links.tsx`, related tests | F21 references | Canonical sources/uses and browser navigation |
| F23 collection and guidance | Capture predicate/validation, collection and goals models/UI/tests | F22 where navigation reused | Saved-filter compatibility, discovery persistence, accurate goals, DB/browser |
| F24 production plans | Existing production rules/contracts, command/schema/save/UI/tests | F20; exclusive shared contract ownership | Atomic application, retries, ownership, migration/reload, manual/offline parity, real DB/browser |
| F25 durable milestones | Existing statistics/collection surfaces and tests | F23 | Derived progress and stable completion with no fabricated history; browser |
| F26 Lab and opportunity assessment | Lab/MCP contract/tests, canonical guide, roadmap and handoff | Completed or explicitly blocked packets | Parameter-boundary tests, truthful assertion semantics, capability matrix and exact continuation |

Independent read-only investigation and disjoint worktrees are allowed. Root is the only push/PR/merge integration writer. Agents do not edit overlapping contracts concurrently; dependencies are merged forward without rebasing or rewriting history. Every runtime/UI packet requires its relevant browser acceptance before merge. An unavailable browser blocks that packet's integration, not independent backend/tooling/docs work.

## Verification and checkpoint policy

Use focused Vitest tests while editing, then affected real PostgreSQL/browser tests and registered commands from `.repo/project.json`. Preserve independent expected outcomes and meaningful negative cases. Record exact source, actual executed results and unexecuted coverage separately. Reinspect live `main`, PR head and diff before merge. Never enable or dispatch GitHub Actions.

Rollback uses normal revert commits, preserving histories and save data. Production plans must validate fully before replacing work and use existing command receipts. Existing optional additive save fields are a precedent; any actual versioned migration must preserve all earlier supported versions and earned progress.

## Initial execution checkpoint (historical)

- Worktree: `fnd/f20-reconcile`, based on the starting main above; independent F21 worktree uses the same base.
- Source constants: save schema **4**, battle rules **2**; inspect again if a packet changes the save contract.
- Fresh environment: Node **24.22.3**, npm **11.19.1**; dependency lock installed successfully. Disposable PostgreSQL **18.7** starts/migrates/stops; task-local Chromium **158.0.8127.0** passes a Playwright input probe. Application suites remain feature-specific receipts.
- `/usr/bin/chromium` is incomplete; use the task-local browser identified in [F20 evidence](../../evidence/tests/foundation-reconciliation-f20-2026-12-02.md). The previous browser installation block is resolved for this host without a project dependency change.
- Audit located and read: `Idle-Buds-Full-Audit-2026-12-02.md` (dated external evidence). Its findings remain hypotheses until checked against live source; historical counts are not current receipts.
- Historical initial next actions: finish F20 owner corrections/fixture verification; finish F21 catalog-negative fixtures; implement F22 relationships while browser capability is investigated.

Source-specific outcomes now live in the issue/PR evidence and program receipt. The continuation, rather than this initial plan, records remaining acceptance, exact head, blockers and the next action.
