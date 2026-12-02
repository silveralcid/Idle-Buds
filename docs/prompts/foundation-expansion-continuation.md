# Continue the Idle Buds foundation expansion

**Completed-program handoff, not a new authority.** Later sessions inspect live GitHub rather than assuming these dates, commits or open tasks remain current. [AGENTS.md](../../AGENTS.md), [Current Release](../project/CURRENT-RELEASE.md), [authority](../design/AUTHORITY.md), [roadmap](../project/AUTONOMOUS-ROADMAP.md), [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) and [decision tracker #45](https://github.com/silveralcid/Idle-Buds/issues/45) retain control. The general [Cloud autonomous build prompt](cloud-autonomous-build.md) remains reusable.

## Integration writer receipt

- Repository: `https://github.com/silveralcid/Idle-Buds`; integration branch: `main`.
- Program starting audit baseline: `d8027d6ef81e2ddf9c937e260c6ad49b0c651a4e`. This is historical, not a command to check out or overwrite live `main`.
- Integrated gameplay checkpoint: `067889211e7f8bdb1abcce51f83f843236d75827`. F26 completion is the merge commit of [PR #118](https://github.com/silveralcid/Idle-Buds/pull/118); [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) records the final full SHA after merge. Resolve the live ref with `git fetch origin main` and `git rev-parse origin/main`; do not substitute this earlier gameplay checkpoint for current `main`.
- Merged delivery: F20 [#107](https://github.com/silveralcid/Idle-Buds/pull/107), F21 [#108](https://github.com/silveralcid/Idle-Buds/pull/108), F22 [#110](https://github.com/silveralcid/Idle-Buds/pull/110), F23 [#111](https://github.com/silveralcid/Idle-Buds/pull/111), F24 [#109](https://github.com/silveralcid/Idle-Buds/pull/109), F25 [#113](https://github.com/silveralcid/Idle-Buds/pull/113), F27 [#119](https://github.com/silveralcid/Idle-Buds/pull/119). F26 [#118](https://github.com/silveralcid/Idle-Buds/pull/118) integrates this final handoff. Issues #100–#106 and #112 own these completed packets.
- Unmerged implementation after F26 integration: none. Automated LAN acceptance remains blocked in [QA #120](https://github.com/silveralcid/Idle-Buds/issues/120). Retained historical and staging branches are not unfinished work. F28 [#114](https://github.com/silveralcid/Idle-Buds/issues/114), F29 [#115](https://github.com/silveralcid/Idle-Buds/issues/115), F30 [#116](https://github.com/silveralcid/Idle-Buds/issues/116) and F31 [#117](https://github.com/silveralcid/Idle-Buds/issues/117) are next-wave proposals, not claims of implemented features.
- Canonical evidence: [program receipt](../evidence/tests/foundation-expansion-f26-2026-12-02.md), [completed execution plan](../plans/completed/foundation-expansion-2026-12-02.md), [capability matrix and ranked proposals](../project/FOUNDATION-EXPANSION-OPPORTUNITIES.md). These link each packet's source and acceptance.
- Qualification source: published combined candidate `73c212d1ee35ab99a9a0814716f75740f916eb93`. The program receipt records the complete registered gate, real database/browser counts, backup/restore, helper tests and any correction; final handoff edits change documentation only. Read that receipt before quoting results.
- Environment correction: use `VITEST_MAX_WORKERS=1` for the combined gate on this installed Vitest. A value of 2 overrides the serial project's one-worker limit and permits shared-database fixture races. Pure unit-only runs can use two workers. Do not modify production or weaken assertions to hide that harness error.
- Remaining automated acceptance: the two existing LAN browser cases failed before gameplay because this host cannot enumerate interfaces (`uv_interface_addresses`, system error 1). The overall combined gate is not fully passing. Run `node tools/test.mjs browser lan.spec.ts` on a host with a real enumerable private IPv4 interface and record the exact source in QA #120.
- Remaining human acceptance: the existing physical-play packet on the owner's actual phone/controller/LAN and observed comprehension, pacing and enjoyment. Automated browser runs and synthetic journeys are separate evidence; no owner saves or physical devices were accessed.
- Remaining decisions: no mandatory foundation design decision remains. C05 remains a separate failed, unintegrated stance investigation over the same owned assets. New rewards, multi-worker replacement semantics, expanded content and new persistent history need their own decisions.
- Next exact action: reconcile live #6 and PR #118, then complete QA #120 on an authorized LAN-capable host and execute the existing [physical-play packet](../evidence/manual-qa/physical-play-packet-2026-12-01.md) in an authorized device session. For further engineering, the recommended next packet is F28 #114, one finite target's material dependency preview. Reuse that issue, confirm selection and current conditional scope, and retain its independent stock-accounting/cycle/one-time-source/browser acceptance. This prompt does not silently select all four proposals.

## Prompt to paste into the next authorized session

Act as Idle Buds' implementation and integration collaborator. Continue from the completed owner-authorized December 2 foundation program and the next currently selected task in live repository state. This is implementation work, not a request to repeat an audit or stop at recommendations. Complete independent authorized work without unnecessary confirmation, within the current release envelope and actual available capabilities.

### 1. Reconcile the checkpoint without restarting completed work

Inspect live `main`, open issues/PRs, recently merged PRs and active relevant branches. Read `AGENTS.md`, `START-HERE.md`, `docs/INDEX.md`, the current authority/release/roadmap owners and the final receipt above. Read `docs/plans/completed/foundation-expansion-2026-12-02.md` and the current evidence/handoff; the former active path is an archival redirect. If `Idle-Buds-Full-Audit-2026-12-02.md` is available, use it only as dated historical findings and reconcile them against current source.

Use the repository's applicable implementation, review, documentation and delivery skills. Inspect nested instructions for the affected subtree. Check that the selected issue is still open and incomplete; do not create a duplicate issue or resurrect a rejected branch. Keep GitHub canonical, one integration writer at a time, isolated worktrees and no force push/history rewrite. Do not dispatch or enable GitHub Actions.

Verify current save and battle versions from source. At the program baseline they were save version 4 and battle rules version 2; this prompt is not authority to retain stale references if a subsequent authorized migration changed them. Read the actual current definitions before touching IDs or persistence.

### 2. Preserve the implemented foundations

Check whether each packet below is integrated, pending acceptance or superseded. Resume only its outstanding work.

| Packet | Issue | Existing implementation to reuse |
|---|---|---|
| F20 | [#100](https://github.com/silveralcid/Idle-Buds/issues/100) | Current-state/authority reconciliation and the narrow Linux path-fixture correction |
| F21 | [#101](https://github.com/silveralcid/Idle-Buds/issues/101) | Existing catalog validator, direct catalog references to definitions, independent malformed-content fixtures |
| F22 | [#102](https://github.com/silveralcid/Idle-Buds/issues/102) | Item sources/uses, first-clear versus repeat rewards, optional clan contributions, truthful purchase availability |
| F23 | [#103](https://github.com/silveralcid/Idle-Buds/issues/103) | Ownership versus permanent discovery, preserved saved capture filter meaning, Field Guide filters, challenge/collection guidance |
| F24 | [#104](https://github.com/silveralcid/Idle-Buds/issues/104) | Named per-worker production plans, existing order/queue contracts, authoritative preflight and command receipts |
| F25 | [#105](https://github.com/silveralcid/Idle-Buds/issues/105) | Derived collection/challenge milestones in Statistics, stable versioned IDs with fixed v1 target sets, no rewards/history reconstruction |
| F26 | [#106](https://github.com/silveralcid/Idle-Buds/issues/106) | Lab/MCP execution-limit reconciliation, numerical assertions, opportunity assessment and continuation receipt |
| F27 | [#112](https://github.com/silveralcid/Idle-Buds/issues/112) | Owned-roster filters combining affinity, aptitude and live commitments; preserved comparison selection |

Do not conflate ownership with lifetime discovery. Species removed before permanent tracking may have unknown history; current inventory and the bounded journal cannot reconstruct it. Do not add reward claims or counters merely to display facts already available from species/first-clear records. F24 plans store configured intent, not remaining live progress or worker ownership. Invalid application preserves existing work; retries use the existing transaction/receipt contract.

Preserve C05's owner-delegated direction: evaluate stances over the same owned assets. Keep failed candidate findings and the fact that the candidate was not integrated. Retired acquisition-budget targets are not the current experiment. No general balancing, repetitive sweeps or game-rule changes to improve synthetic scores.

### 3. Work within the authorized scope

Prefer additive changes through React, TypeScript, Vite, Fastify, PostgreSQL, shared deterministic rules, current authenticated commands, Experiment Lab/MCP, Vitest and Playwright. No general refactor, new framework/service, scheduler replacement, event-sourcing platform or speculative abstraction.

Preserve all accounts, Buds, equipment, inventory, XP, earned access, permanent records, escrow, pending output, active work, presets and historical replays. Use additive migration only when actually required. Leave existing balance values and the authorized content envelope unchanged: 15 species, 3 zones, 4 affinities, 3 resource tiers, 7 production skills, 4 combat skills and level cap 99, unless a later explicit owner decision changed the current release owner.

The [opportunity assessment](../project/FOUNDATION-EXPANSION-OPPORTUNITIES.md) ranks future bounded features and identifies capabilities already delivered. It does not authorize its proposed next issues. Finish outstanding mandatory work first. For a proposed extra feature, establish an immediate consumer, current scope authorization, no duplication/refactoring/balance expansion, save compatibility and executable acceptance. If a consequential decision or broader scope is required, prepare the exact issue/decision packet and continue other independent authorized work.

No public deployment, commercial release, paid infrastructure, unrelated game project or claim that BEAT BAES has released is authorized by this continuation.

### 4. Verify the actual environment and source

Inspect `package.json`, `.repo/project.json`, `docs/engineering/VERIFICATION.md` and the affected tests before choosing commands. Check the supported Node runtime. The December 2 environment successfully ran real disposable PostgreSQL tests and Chromium browser tests using an available alternative binary after standard browser downloads were blocked. Reuse an available permitted binary if present; do not repeatedly retry the same failed installer. Use the existing test wrapper and `PLAYWRIGHT_EXECUTABLE_PATH` when appropriate, not a new harness or assumed owner session.

Run the narrowest meaningful tests during editing, then affected integration/repository gates on the exact PR head and relevant integration base. Relevant registered commands can include lint, typecheck, build, unit, real integration, browser, restore, Lab smoke/content, helper tests, strict docs budget and migration validation. Inspect their current definitions. Coordinate shared browser test ports with other agents; do not test another worktree's server accidentally.

Keep separate: static inspection, deterministic synthetic checks, numerical pacing assertions, milestone reachability, real PostgreSQL transactions, actual browser interactions, historical receipts and human/device acceptance. The historical G01 45 assertions established fresh-start conditions and milestone reachability; they did not prove every numeric pacing target. A passing process is not proof of adequate assertions. Blocked/skipped tests are not passing tests.

If required browser acceptance cannot be executed, preserve the affected packet as a documented branch/draft PR and continue executable independent work. Do not merge that packet by weakening acceptance. Physical phone/controller/LAN and human pacing observations require their own evidence; do not infer them from desktop browser automation.

### 5. Deliver and leave a durable continuation

For each packet: reconcile the live base and issue, set bounded acceptance, implement, run focused tests, review the real diff, update the canonical owner and concise evidence, commit/push, open a PR, verify the exact current head/base, merge only verified in-scope work under current authorization, then update the issue/master tracker. Respect protections and preserve incomplete work.

Record meaningful checkpoints in existing plans/evidence/handoff locations with exact commit, branch, issue/PR, executed tests, remaining acceptance, failures, unknowns and next action. Do not keep the only copy of completed work in chat or create another project-management system. Stop an individual packet at a concrete safety/scope/verification blocker and continue independent work. Stop the overall program when authorized executable work is exhausted or remaining work needs human observation or an owner decision.

Return a practical report of starting/ending commits, integrated and unmerged PRs, changed player capabilities, exact fresh verification, remaining limitations and the next repository-grounded action. Update this receipt or its successor so the next session does not repeat completed work.
