# Queue safety and compared-pair breeding, December 3, 2026

**Status:** Selected implementation and qualification complete; #176 integrated. #177/#6 own final F55 exact-tree delivery confirmation.
**Owner:** root, sole GitHub/integration and runtime-wrapper writer.
**Starting base:** `e87cb580c8e74079ef838213d117a5e2db37817e`.
**Actual F55 integration base:** `2494cce7043d131bab83a4f932aee4f883970214` after #176 PR #178.
**Issues:** [queue correction #176](https://github.com/silveralcid/Idle-Buds/issues/176), then [F55 #177](https://github.com/silveralcid/Idle-Buds/issues/177).

## Selected outcomes and limits

The renewed owner continuation first repairs a reproduced preservation defect: queue Remove/Up/Down can target a different order after command-time promotion. Require a bounded configured-work confirmation before new mutations. Preserve historical positional receipt replay without permitting new unconfirmed mutations. Keep ordinary progress, pauses, holds, pending output, limits and scheduling unchanged.

F55 then connects the exact pair inspected in Collection comparison to the existing breed command, with explicit primary direction and optional tonic intent. Nursery comparison stays read-only. No new command, genetics, timer, saved field, content, balance or broader adaptive policy. These are new decisions; completed F41–F54 remain complete. Current finite-count editing is qualified as a possible gap but is not selected.

## Exclusive lanes and integration order

| Lane | Owner and paths | Exit evidence |
| --- | --- | --- |
| #176 core | production_continuation: queue-action helper, commands/types/validation/MCP and existing caller/test migrations including Lab | Pure contract and affected callers pass; no unconfirmed new splice |
| #176 independent tests | queue_independent_tests: new unit and PostgreSQL queue-action suites | Literal expected queues, stale races, atomicity, persistence/isolation/retries and legacy receipt replay |
| #176 UI/browser | connected_continuation: ActivityQueue buttons and new browser suite | Genuine desktop/narrow race failure on baseline, then guarded actions/recovery on candidate |
| Integration/docs | root: owning docs, evidence, GitHub, branches and all wrappers | Independent review; affected actual-boundary checks; exact published tree and normal merge |
| F55 UI/browser | root owns Collection UI; connected_continuation owns six browser flows; production_continuation reviews; separate branch | Exact pair/tonic/eligibility/race/retry flows; reconcile actual #176 main before final qualification |

No agent writes another lane's files or runs a database/browser/Lab wrapper. Root serializes all fixed-port consumers with `VITEST_MAX_WORKERS=1`. Independent reviews exchange source/test authors after implementation.

## Verification and recovery

Root reproduced both wrong removal and wrong reorder through unchanged `applyCommand` at base `e87cb580`: Scrap ×1 with Fiber/Greens/Minnow waiting, submitted at 4,000ms. Fiber became current; positional removal deleted Greens and positional move swapped Greens/Minnow. Raw baseline output is ignored under `.repo-local/verification/queue-action-baseline.log`.

Use focused checks during edits, affected real PostgreSQL and actual desktop/narrow acceptance before each merge, and registered lint/types/test/build/Lab/content plus repository/docs/budget and applicable cold restore at the combined checkpoint. Preserve failures and source binding. Old positional requests need HTTP/MCP decoding for receipt replay because server decoding precedes lookup; execution must reject a new missing-confirmation request before mutation. No receipt-handler refactor is needed.

Fresh genuine interface enumeration still fails with `uv_interface_addresses`. #120 remains open; no fabricated interface or altered assertion. Human/physical observations remain separate. No Actions, deployment or spending. Rollback is a normal revert preserving saved data and historical receipts, never history rewriting.

## Qualification and final delivery

#176 integrated through [PR #178](https://github.com/silveralcid/Idle-Buds/pull/178), published `09143a122eeedcf870d6f278dc3356ffe069726f`, reaching main `2494cce7043d131bab83a4f932aee4f883970214`. Reviewed local `3cb9978091d8ba2f0de5df3cc2e113cf26b5f544`, published head and merged main have identical tree `ed0ae3d3eb4d75c0a83e2b362f42aac14aa59eb2`. Its [receipt](../../evidence/tests/queue-action-confirmation-2026-12-03.md) retains 185 affected automated/52 browser passes, selected checks, four baseline browser failures and the existing test-fixture corrections.

F55 development `cf0ebc446fc0984f3a7f7800e3d1408439ba8ce6` normally reconciled that actual main as `3c8f25eb8ffb6584426550ef667074208c1bc010`, tree `c1e0c8dd0c73bc292aa82999ec111a480aaa6760`, without conflict. Independent review verified exactly the three F55 source/test/owner changes and retained #176 contracts. This actual-base candidate passed 65 affected automated and 32 browser cases.

The initial combined gate retained a narrow queue-test read-pressure failure. Root reproduced it on unchanged starting-main application code with 200 real state reads preloaded under the unchanged 240/minute quota; the observation correction passed the same pressure in both viewports. Second full candidate `23df2478854942a9e543138dfe79ee96c1f4d458` passed 1,024 automated/360 ordinary browser cases. Its registered `20261203T232953Z-e860089d` remains FAIL_OR_BLOCKED with two genuine LAN failures and a cleanup lint failure. No gameplay, assertion, quota or timeout was weakened.

Final candidate `64389a16c1c05201949ebf7b06391cdc8a6999e5`, tree `144577ce477bdde7b6be30216c23cdffa8a0e8cd`, moves only the observer-error check outside finally and passed 80 affected automated cases. Final-source checks passed: 48 affected browser cases (24 per viewport), selected registered lint/types/build/Lab/content, 79 helpers and a separate three-account cold restore. Lab completed four cases/34 assertions; content reported no errors/warnings. The [combined F55 receipt](../../evidence/tests/compared-breeding-f55-2026-12-03.md) separates exact-source results, both failed full gates, controlled correction and final qualification. Documentation-only completion preserves qualified runtime, tests, tools and configuration.

Root is the sole final publication/integration writer. #177 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own exact reviewed/published/merged identities and normal-parent/tree equality confirmation. If delivery is still pending, resume that exact-tree step. Otherwise the next work is genuine LAN on an independently authorized capable host and separate human/device observations in the existing packet. No F56, current-finite-count extension or broader adaptive policy is selected; C05 remains deferred.
