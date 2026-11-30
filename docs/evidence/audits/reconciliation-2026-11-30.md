# Idle Buds reconciliation: November 30, 2026

## Scope and source

Documentation/research/planning reconciliation and a concrete autonomous execution backlog for `silveralcid/Idle-Buds`. Runtime gameplay is unchanged by this cleanup. Baseline main: `1b2fd8890263b6630054e870057429035b187a93`. Integration branch: `codex/idle-buds-autonomy-reconcile-20261130`. New work follows the owner's November 30 instruction in [authority](../../design/AUTHORITY.md).

## Adopted and corrected work

- [PR #12](https://github.com/silveralcid/Idle-Buds/pull/12), head `a67b8ba5bcd24b3ff7ca1103fe476ef10792079a`: adopted planning/evidence history with corrections. The first local integration commit is `97b26cf`. Preserved measured tables and code while qualifying source, runtime and inference limits.
- [PR #2](https://github.com/silveralcid/Idle-Buds/pull/2), head `46b079a7f26e02931d69b89c2ccab56c9d1aa44a`: adopted all 33 changed documentation/research paths. First local integration commit `d1ab5ec`. Research manifest covers 200 imported files and three wrappers; imported bytes and SHA256 values match. Idleon retains its reviewed status, RimWorld remains draft/unreviewed. Imports are study material only.
- Corrected obsolete foundation-only status and routed README, agent entrypoints, scope, next milestone and old handoff to the new roadmap, Cloud prompt and master issue #6. Historical instructions remain traceable but no longer masquerade as the current task.
- Repaired PR #12's interrupted source-preservation block in the Idea Incubator by moving all 24 added qualification lines unchanged after the complete original source. No validator or source manifest was weakened.
- Preserved the original Constitution and Bible intake text with explicit current-authority notices. Current scoped decisions do not claim the BEAT BAES release occurred.

## Evidence corrections that affect decisions

The November 29 probes are exploratory inputs. Their Node 22 environment differs from required Node 24; partial suite failures are not passes. The level-99 curves fit below the stated XP cap, but safe migration was not prototyped. The longer progression estimate combines multiple work packages. A genetics search omitting legal acquisition, sexes/compatibility, incubation and capacity cannot establish end-to-end breeding time. A declining geometric sink does not sustain the claimed daily material demand. Deterministic battle outcomes alone do not imply absence of strategy. Earlier owner play occurred, while current structured human acceptance remains unmeasured.

The new issues require source-specific qualification instead of adopting those claims as completed acceptance. Current code already has queue rules, a reusable Lab, receipt tooling and a complete local app; the new work extends those assets. Collection history tied to current holdings and incomplete queue controls are concrete player-facing opportunities.

## Verification

The reconciliation candidate was checked on Linux with Node 24.22.3, npm 11.19.1 and Python 3. The integration PR records its exact delivered commit; these checks apply to this documentation candidate, not later gameplay.

| Check | Observed result |
| --- | --- |
| `git diff --check 1b2fd8890263b6630054e870057429035b187a93 HEAD` | PASS across the complete reconciliation, including adopted PRs |
| `python3 tools/repo.py docs check` | PASS: local links/fragments, routes, configuration and adapters |
| `python3 tools/repo.py docs budget --strict` | PASS: no warnings, within configured limits |
| `python3 tools/repo.py check --tests` | PASS: 75/75 repository-helper tests and static checks |
| `python3 tools/validate_migration.py` | PASS: 5 sources, 19 destinations, 15 fragments, 4 ZIP members, 50 legacy tips, 8 archive refs, 200 research files and 3 wrappers |
| Independent scope/issue review | PASS after resolving the first-strike/simultaneous-exchange conflict and clarifying legal offline check-in comparisons, existing mastery and exact source paths |
| New gameplay/browser/database execution | NOT RUN: no runtime/application/config/test changes in this cleanup |

The first helper run found a removed execution-continuation phrase in `START-HERE.md`; restoring that instruction made the unchanged 75-test suite pass. The earlier source-preservation failure was repaired by moving added Incubator notes, without changing source bytes or weakening checks. Historical gameplay results remain attached to their original source and environment.

## Deliverables and limits

[Current scope](../../project/CURRENT-RELEASE.md), [autonomous roadmap](../../project/AUTONOMOUS-ROADMAP.md) and [Cloud prompt](../../prompts/cloud-autonomous-build.md) define the selected work. GitHub issue #6 remains the master rather than creating a duplicate epic. The 18 implementation issues [#13](https://github.com/silveralcid/Idle-Buds/issues/13) through [#30](https://github.com/silveralcid/Idle-Buds/issues/30) have explicit value, linked dependencies, reversible defaults, meaningful acceptance, reuse and exclusions. Their current states are read from GitHub; setup does not mark them implemented.

This reconciliation does not implement the queued gameplay, start Claude, activate a schedule, inspect the owner's actual subscription meter, enable GitHub Actions or deploy the game. The roughly 50% weekly policy requires observed usage; an unavailable per-project cap cannot be replaced by a fabricated dollar conversion.
