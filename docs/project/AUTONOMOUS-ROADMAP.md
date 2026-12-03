# Autonomous gameplay roadmap

## Outcome and ownership

Build Idle Buds into a coherent, self-tested local/private game with interconnected idle production and progression, useful creature individuality, readable team strategy and asynchronous cooperation/competition. The owner's November 30 direction values delivered gameplay and minimal supervision. [Current scope](CURRENT-RELEASE.md) bounds this iteration; [authority](../design/AUTHORITY.md) records authorization. [Master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) owns live status, claims and checkpoints. This document owns sequence and rationale; linked issues own detailed acceptance.

The existing game is the starting point. Do not restart the architecture, UI, database, lab or research. The [reconciliation audit](../evidence/audits/reconciliation-2026-11-30.md) identifies adopted PRs and corrections. The [November 29 roadmap](../plans/active/gameplay-roadmap.md) remains historical exploratory evidence with known fixture, Node-version, migration and human-observation limits.

## What the references mean for this game

| Reference goal | Idle Buds delivery | Keep distinct |
| --- | --- | --- |
| Melvor-style interconnected production and preparation | Useful skill unlocks, item source/use navigation, queues, optional stocked consumables, crafting mastery and gear/challenge loops | Existing seven production skills, permanent Bud workforce, three tiers/zones and original materials |
| Super Auto Pets-style readable composition decisions | Small triggered effect vocabulary, positional synergies, team presets, explained battle playback and asynchronous competition | Persistent caught/bred Buds, owned gear, no shop-draft replacement and no imported opponent/content catalog |
| Reusable idle/clicker foundation | Legal deterministic journeys, save migration, offline parity, content checks and one small alternate fixture after integration | A working game before generic abstractions; no editor/platform project |

Functional depth is the objective. This bounded queue does not promise either reference game's content volume, tuning history or commercial outcomes. The primary publisher descriptions are [Melvor Idle](https://store.steampowered.com/app/1267910/Melvor_Idle/) and [Super Auto Pets](https://store.steampowered.com/app/1714040/Super_Auto_Pets/); the attributed research snapshot supplies additional historical study, not implementation assets or current requirements.

## Completed foundation sequence (December 2)

The earlier gameplay queue and F1–F19 were integrated at baseline `d8027d6`; F20–F25 and F27 are now integrated through `067889211e7f8bdb1abcce51f83f843236d75827`. F26 completes the sequence through [PR #118](https://github.com/silveralcid/Idle-Buds/pull/118) and the [program receipt](../evidence/tests/foundation-expansion-f26-2026-12-02.md). Their receipt distinguishes the tested runtime from final documentation checks; inspect live status before selecting more work. C05's selected direction is stances over the same owned assets; its candidate failed and remains unintegrated. Do not restart that experiment or the retired acquisition-budget question.

| Packet | Delivered outcome | Integration checkpoint |
| --- | --- | --- |
| [F20 #100](https://github.com/silveralcid/Idle-Buds/issues/100) | Current-owner reconciliation and portable helper fixture | Merged [PR #107](https://github.com/silveralcid/Idle-Buds/pull/107) |
| [F21 #101](https://github.com/silveralcid/Idle-Buds/issues/101) | Complete existing content-authoring validation | Merged [PR #108](https://github.com/silveralcid/Idle-Buds/pull/108) |
| [F22 #102](https://github.com/silveralcid/Idle-Buds/issues/102) | Canonical item sources/uses with accurate reward and availability labels | Merged [PR #110](https://github.com/silveralcid/Idle-Buds/pull/110) |
| [F23 #103](https://github.com/silveralcid/Idle-Buds/issues/103) | Challenge/collection goals and distinct ownership/discovery semantics | Merged [PR #111](https://github.com/silveralcid/Idle-Buds/pull/111) |
| [F24 #104](https://github.com/silveralcid/Idle-Buds/issues/104) | Saved per-worker production plans using existing orders and receipts | Merged [PR #109](https://github.com/silveralcid/Idle-Buds/pull/109) |
| [F25 #105](https://github.com/silveralcid/Idle-Buds/issues/105) | Derived collection/challenge milestones with fixed v1 criteria | Merged [PR #113](https://github.com/silveralcid/Idle-Buds/pull/113) |
| [F26 #106](https://github.com/silveralcid/Idle-Buds/issues/106) | Lab contracts, numerical pacing assertions, capability assessment and final receipt | Completed through [PR #118](https://github.com/silveralcid/Idle-Buds/pull/118); exact source/results in the program receipt |
| [F27 #112](https://github.com/silveralcid/Idle-Buds/issues/112) | Owned-roster aptitude and commitment filters | Merged [PR #119](https://github.com/silveralcid/Idle-Buds/pull/119) |

Inspect each issue and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) before writing; reopen delivered work only for a reproduced defect or specifically recorded remaining acceptance. The [completed plan](../plans/completed/foundation-expansion-2026-12-02.md) retains the original dependency sequence, and the [continuation](../prompts/foundation-expansion-continuation.md) owns the next exact action. The [current scope](CURRENT-RELEASE.md#december-2-selected-foundations) still excludes balance retuning, extra content and general refactoring. Required browser acceptance must pass before any affected change is merged.

## Completed connected gameplay sequence (December 2)

The later owner instruction selected F28–F31 and the dependency-ready connected wave. F28–F37 are integrated through gameplay main `a94bf8f9b8ce732308d0abbde39373b22477196e`; the [program receipt](../evidence/tests/gameplay-expansion-2026-12-02.md) separates exact automated outcomes, final documentation integration and outstanding LAN/human acceptance. The [completed plan](../plans/completed/gameplay-expansion-2026-12-02.md) preserves dependency order; [Current Release](CURRENT-RELEASE.md#connected-gameplay-expansion) owns bounds.

| Connected outcome | Delivered packets / PRs |
| --- | --- |
| Choose a personal goal and follow earned progress | F30 pins [#124](https://github.com/silveralcid/Idle-Buds/pull/124), F37 fixed mastery [#138](https://github.com/silveralcid/Idle-Buds/pull/138) |
| Understand requirements, sources and finite materials | F28 [#125](https://github.com/silveralcid/Idle-Buds/pull/125), F36 Encyclopedia/unlock exploration [#139](https://github.com/silveralcid/Idle-Buds/pull/139) |
| Compare actual workers, owned gear and breeding partners | F29 [#128](https://github.com/silveralcid/Idle-Buds/pull/128), F31 [#122](https://github.com/silveralcid/Idle-Buds/pull/122), F33 [#131](https://github.com/silveralcid/Idle-Buds/pull/131) |
| Apply reusable work and recover current shortages | F32 atomic setups [#132](https://github.com/silveralcid/Idle-Buds/pull/132), F35 Active work [#137](https://github.com/silveralcid/Idle-Buds/pull/137) |
| Track equipment acquisition and inspect current shown offers | F34 wishes/watchlists [#133](https://github.com/silveralcid/Idle-Buds/pull/133) |
| Prepare an existing challenge with exact authored facts | F36 shared scouting [#139](https://github.com/silveralcid/Idle-Buds/pull/139), no battle or balance change |

B3/C3 share F34; B5/C2 share F36; C1/C5 reuse F30 through F37. Existing clan displays already expose reliable progress/completion/contribution/tax facts, so C4 did not justify a duplicate panel. The [updated capability assessment](FOUNDATION-EXPANSION-OPPORTUNITIES.md) covers remaining opportunities and all requested qualification dimensions. Highest-value new mechanics are decision-ready [F38 reserve floors #134](https://github.com/silveralcid/Idle-Buds/issues/134), [F39 one-shot targets #135](https://github.com/silveralcid/Idle-Buds/issues/135), and [F40 finite chains #136](https://github.com/silveralcid/Idle-Buds/issues/136). Their consumption, stopping and arbitration semantics remain unresolved; they are not a queue of already-authorized defaults. New expeditions, roles, content and rewards retain their design/scope/human gates. The [continuation](../prompts/foundation-expansion-continuation.md) owns the next exact action.

## Newly selected production continuation (December 2)

The later owner instruction selects [F41 saved authoring #141](https://github.com/silveralcid/Idle-Buds/issues/141) first, followed by F39A fixed replenishment batches within #135, F40A bounded single-worker crafting chains within #136, then F38 ordinary-craft reserve floors within #134. This supersedes the earlier unresolved-policy checkpoint only for the explicit scopes in [Current Release](CURRENT-RELEASE.md#production-capabilities-continuation). Adaptive targets, multi-worker/gathering chains and other unselected semantics remain open. The [completed plan](../plans/completed/production-capabilities-2026-12-02.md) records the completed lanes and sole integration writer. These were newly selected continuation decisions. All four bounded packets subsequently integrated through PRs #142–#145; the [production receipt](../evidence/tests/production-capabilities-2026-12-02.md) records exact delivery and the still-blocked LAN gate. No broader proposal is marked complete by those slices.

The subsequent `CONTINUE` adds one qualified conditional connection: [F42 #147](https://github.com/silveralcid/Idle-Buds/issues/147), copying a reviewed individual plan into one setup draft entry. Its [scope](CURRENT-RELEASE.md#conditional-continuation-f42-plan-reuse) reuses existing authoring and application without changing execution. The [F42 receipt](../evidence/tests/production-plan-reuse-f42-2026-12-02.md) records 58 affected unit/database and 26 desktop/narrow browser passes; the issue owns live integration. No broader automation family is selected.

The December 3 implementation continuation selects [F43 #150](https://github.com/silveralcid/Idle-Buds/issues/150), saving a reviewed replenishment batch directly as a finite plan while live work continues. Its [scope](CURRENT-RELEASE.md#conditional-continuation-f43-save-replenishment-batches) connects existing arithmetic and authoring, then reuses F42 for later setup composition. The separate fixed save review avoids confusing a stale application confirmation with the newly saved count. It adds no target maintenance or production rule. The [F43 receipt](../evidence/tests/production-batch-plans-f43-2026-12-03.md) records 65 affected unit/database and 44 browser passes; #150 owns publication and merge status.

F43 subsequently merged through [#151](https://github.com/silveralcid/Idle-Buds/pull/151) at `4ac1354390510fa798c8348413c9b7505e9fed67`. Continued implementation selects [F44 #152](https://github.com/silveralcid/Idle-Buds/issues/152), atomically appending a saved finite plan using existing queue rules while preserving current partial work. Its [scope](CURRENT-RELEASE.md#conditional-continuation-f44-queue-saved-plans) retains five waiting slots, explicit worker/source confirmation and whole-addition rejection. This is a new bounded connection, not broader scheduling or adaptive execution. The [F44 receipt](../evidence/tests/queued-production-plans-f44-2026-12-03.md) records 52 focused automated and 12 new browser passes, the 843-test broader checkpoint, its 213 ordinary browser passes and three failures, and the corrected six-case pin follow-up. #152 owns actual integration; the registered overall remains FAIL_OR_BLOCKED. The next separately selected connection, [F45 #153](https://github.com/silveralcid/Idle-Buds/issues/153), appends a saved setup to explicitly mapped workers with independent execution and whole-command refusal. It depends on F44 integration and its own source-matched acceptance.

## Prior gameplay delivery queue (November 30)

This table preserves the original dependency order and rationale. Do not treat it as a fresh to-do list. An issue already satisfied on current main should be verified and closed with evidence, not reimplemented. GitHub issue state is authoritative for completion; never infer completion from this static list.

| Key | Priority | Delivery | Dependencies |
| --- | --- | --- | --- |
| [A01 #13](https://github.com/silveralcid/Idle-Buds/issues/13) | P0 | Qualify Cloud verification and resumable delivery | None |
| [A02 #14](https://github.com/silveralcid/Idle-Buds/issues/14) | P0 | Add legal fresh-account progression and holdout probes | [A01 #13](https://github.com/silveralcid/Idle-Buds/issues/13) |
| [G01 #15](https://github.com/silveralcid/Idle-Buds/issues/15) | P1 | Give progression a meaningful pace without losing earned levels | [A02 #14](https://github.com/silveralcid/Idle-Buds/issues/14) |
| [G02 #16](https://github.com/silveralcid/Idle-Buds/issues/16) | P1 | Show useful next goals and item sources and uses | [G01 #15](https://github.com/silveralcid/Idle-Buds/issues/15) |
| [G03 #17](https://github.com/silveralcid/Idle-Buds/issues/17) | P1 | Complete production queue controls and recovery | [A01 #13](https://github.com/silveralcid/Idle-Buds/issues/13) |
| [G04 #18](https://github.com/silveralcid/Idle-Buds/issues/18) | P1 | Deepen crafting mastery and the three-tier equipment arc | [G01 #15](https://github.com/silveralcid/Idle-Buds/issues/15), [G03 #17](https://github.com/silveralcid/Idle-Buds/issues/17) |
| [G05 #19](https://github.com/silveralcid/Idle-Buds/issues/19) | P1 | Make optional stocked consumables support unattended work | [G04 #18](https://github.com/silveralcid/Idle-Buds/issues/18) |
| [C01 #20](https://github.com/silveralcid/Idle-Buds/issues/20) | P1 | Integrate a qualified Tender and Bud balance candidate | [A02 #14](https://github.com/silveralcid/Idle-Buds/issues/14) |
| [C02 #21](https://github.com/silveralcid/Idle-Buds/issues/21) | P1 | Give the roster six original triggered ability behaviors | [C01 #20](https://github.com/silveralcid/Idle-Buds/issues/20) |
| [C03 #22](https://github.com/silveralcid/Idle-Buds/issues/22) | P1 | Add formation presets and explain battle outcomes | [C02 #21](https://github.com/silveralcid/Idle-Buds/issues/21) |
| [C04 #23](https://github.com/silveralcid/Idle-Buds/issues/23) | P1 | Build a three-zone PvE challenge ladder | [C02 #21](https://github.com/silveralcid/Idle-Buds/issues/21), [C03 #22](https://github.com/silveralcid/Idle-Buds/issues/22), [G04 #18](https://github.com/silveralcid/Idle-Buds/issues/18) |
| [E01 #24](https://github.com/silveralcid/Idle-Buds/issues/24) | P1 | Give the existing economy recurring useful demand | [G04 #18](https://github.com/silveralcid/Idle-Buds/issues/18), [G05 #19](https://github.com/silveralcid/Idle-Buds/issues/19) |
| [B01 #25](https://github.com/silveralcid/Idle-Buds/issues/25) | P1 | Validate and repair legal breeding and genetics enhancement | [A02 #14](https://github.com/silveralcid/Idle-Buds/issues/14), [G01 #15](https://github.com/silveralcid/Idle-Buds/issues/15) |
| [B02 #26](https://github.com/silveralcid/Idle-Buds/issues/26) | P1 | Preserve species discoveries and compare Bud usefulness | [B01 #25](https://github.com/silveralcid/Idle-Buds/issues/25), [C02 #21](https://github.com/silveralcid/Idle-Buds/issues/21), [G02 #16](https://github.com/silveralcid/Idle-Buds/issues/16) |
| [M01 #27](https://github.com/silveralcid/Idle-Buds/issues/27) | P2 | Qualify blind asynchronous ranked play for a small population | [C03 #22](https://github.com/silveralcid/Idle-Buds/issues/22), [C04 #23](https://github.com/silveralcid/Idle-Buds/issues/23) |
| [M02 #28](https://github.com/silveralcid/Idle-Buds/issues/28) | P2 | Add evergreen recurring clan contribution goals | [E01 #24](https://github.com/silveralcid/Idle-Buds/issues/24) |
| [Q01 #29](https://github.com/silveralcid/Idle-Buds/issues/29) | P1 | Integrate and qualify the complete gameplay candidate | [G02 #16](https://github.com/silveralcid/Idle-Buds/issues/16), [G03 #17](https://github.com/silveralcid/Idle-Buds/issues/17), [G04 #18](https://github.com/silveralcid/Idle-Buds/issues/18), [G05 #19](https://github.com/silveralcid/Idle-Buds/issues/19), [C01 #20](https://github.com/silveralcid/Idle-Buds/issues/20), [C02 #21](https://github.com/silveralcid/Idle-Buds/issues/21), [C03 #22](https://github.com/silveralcid/Idle-Buds/issues/22), [C04 #23](https://github.com/silveralcid/Idle-Buds/issues/23), [E01 #24](https://github.com/silveralcid/Idle-Buds/issues/24), [B01 #25](https://github.com/silveralcid/Idle-Buds/issues/25), [B02 #26](https://github.com/silveralcid/Idle-Buds/issues/26), [M01 #27](https://github.com/silveralcid/Idle-Buds/issues/27), [M02 #28](https://github.com/silveralcid/Idle-Buds/issues/28) |
| [T01 #30](https://github.com/silveralcid/Idle-Buds/issues/30) | P2 | Prove reusable content boundaries with one tiny alternate fixture | [Q01 #29](https://github.com/silveralcid/Idle-Buds/issues/29) |

This is a dependency graph, not permission for eighteen concurrent writers. One integrator owns shared rules/contracts. Delegate bounded read-only review or disjoint edits only when it reduces total work; check recent branch/PR activity before claiming a row. Supporting defects may become small linked subissues within scope. New independent game systems do not silently join the queue.

## Value and stopping rules

Every gameplay PR states the player decision or convenience delivered and demonstrates it through a real interaction. Enabling work identifies which accepted feature it unblocks. Use the existing Lab, catalog validator, deterministic rules tests, PostgreSQL integration and Playwright journeys. A01/A02 should fill concrete gaps, not become a new testing platform. Test quantity is not a success metric.

For balance questions, declare target ranges, compare a baseline and at most two candidates, choose on the tuning set and run a separate holdout. Preserve legal acquisition versus synthetic comparison distinctions. Limit repeated repair to evidence-producing attempts; after two failed attempts without new information, record the blocker and continue an independent issue. Do not weaken a genuine integrity gate. Human enjoyment, retention and physical-device compatibility remain separately observed claims.

Useful completion measures are: next-goal comprehension, work that continues unattended, useful recipes/gear and Bud choices, reproducible preparation advantages, preserved progress, successful trade/cooperation, and low owner intervention. AI lines written, test counts, documents and allowance consumed are not the goal.

## Cloud operation and weekly allowance

Use the [full Cloud execution prompt](../prompts/cloud-autonomous-build.md). Start from live main and issue #6. Complete one coherent outcome at a time, run relevant checks on the delivered head, review, push, open a PR and integrate scoped passing work. Update the issue and checkpoint, then continue the next dependency-ready row while actual capacity permits. Maintain the disabled GitHub Actions policy; continuous verification runs in the authorized Cloud/local environment using existing commands.

Use Sonnet by default for ordinary implementation and focused tests if the subscribed product exposes it; reserve stronger reasoning/Opus for difficult save migrations, coupled rule design or a concrete failed approach. One focused independent review is useful for these changes; a standing multi-agent swarm wastes the shared allowance. Model availability and limits must be checked in the actual Claude session.

For Claude subscription runs, the budget target is 50 percentage points of weekly allowance, provisionally 45 for implementation and five for finishing/checkpointing. Usage is shared with other Claude work and there is no assumed native per-project cap. Record observed deltas and reset boundaries; missing telemetry is unknown, never zero. A dollar-cost estimate or turn count cannot certify the percentage. The prompt defines conservative bounded operation for that environment. The December 2 Chat Mode program continues authorized independent packets within actual session capacity and its scope/verification stop conditions.

## End of this iteration

Q01/T01 and the delivered foundations through F37 are completed engineering work, not the next queue. No mandatory foundation implementation remains; the program receipt separates blocked [automated LAN acceptance #120](https://github.com/silveralcid/Idle-Buds/issues/120) from remaining human/device observations. The [opportunity assessment](FOUNDATION-EXPANSION-OPPORTUNITIES.md) ranks future packets; select one only after establishing its concrete fit to current authorization. Keep human/physical-device observations separate from automated qualification, and close tracker work only when its actual acceptance and integration are satisfied. Public hosting, spending and commercial release remain separate decisions.
