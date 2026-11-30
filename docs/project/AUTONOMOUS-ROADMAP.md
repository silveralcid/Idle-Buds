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

## Ordered delivery queue

Choose the first open dependency-ready row. P0 establishes the ability to measure and integrate; P1 delivers the core player loop; P2 extends asynchronous cooperation and demonstrates reuse. Dependency order takes precedence over priority when Q01 needs P2 gameplay. An issue already satisfied on current main should be verified and closed with evidence, not reimplemented. GitHub issue state is authoritative for completion; never infer completion from this static list.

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

The budget target is 50 percentage points of the account's weekly allowance, provisionally 45 for implementation and five for finishing/checkpointing. Usage is shared with other Claude work and there is no assumed native per-project cap. Record observed weekly usage deltas and reset boundaries when exposed; missing telemetry is unknown, never zero. A dollar-cost estimate or turn count cannot certify the percentage. Stop starting new work when the budget is reached, and retain an exact checkpoint. The prompt defines conservative bounded operation if usage cannot be read.

## End of this iteration

Q01 delivers a verified integrated candidate with source-specific evidence, exact remaining limitations and a short optional human/physical-device packet. T01 then proves only a tiny second content fixture. Close the master only after the selected issues meet their acceptance, or explicitly record which have been deferred by a new owner decision. A merged docs/backlog PR is setup completion, not completion of these gameplay features. Public hosting, spending and commercial release remain separate work.
