# Evidence — actual observed outcomes only

Keep lightweight, sanitized, dated reports of things people or agents **actually did**. These records do not set requirements or guarantee later behavior. Place artifacts by purpose:

Current implementation route: [Q01 integrated candidate](tests/candidate-q01-2026-12-01.md), followed by the foundation records below. Current execution and new receipts belong to the [autonomous roadmap](../project/AUTONOMOUS-ROADMAP.md) and [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6). Prior checks apply only to their stated source/environment, not automatically to today's main.

| Later foundation evidence | Scope |
| --- | --- |
| [F18 policy 9](tests/lab-policy-f18-2026-12-01.md) | Bud Fishing coverage, fresh holdout-4 and limits of the scripted policy |
| [F19 merged PR #98](https://github.com/silveralcid/Idle-Buds/pull/98) | Startup preflight through the normal save load path |
| [F16 restore correction](tests/restore-hang-f16-2026-12-01.md) | Bounded database cleanup and restored-save checks |
| [F15 contrast audit](tests/contrast-f15-2026-12-01.md) | Automated interface contrast coverage and its bounds |
| [F5 account self-service](tests/account-f5-2026-12-01.md), [F4 journal](tests/journal-f4-2026-12-01.md), [F3 statistics](tests/statistics-f3-2026-12-01.md) | Implemented account/progress capabilities; the journal is bounded, not lifetime event history |

Historical environment qualification: [Claude Cloud, November 30](tests/cloud-qualification-2026-11-30.md) recorded its LAN browser gate as blocked. Later Q01 and foundation results used other qualified hosts. Inspect the current environment rather than inheriting either result.

Progression evidence: [G01 pacing and migration](tests/pacing-g01-2026-11-30.md) and subsequent Q01/F18 observations supersede the earlier [fresh-account baseline](tests/fresh-journeys-2026-11-30.md), which reached level 99 within a day before G01. The [Lab evidence contract](../engineering/EXPERIMENT-LAB.md#what-journey-results-establish) distinguishes 45 reachability/fresh-start assertions from numerical pacing acceptance.

Earlier reconciliation: [November 30 repository and evidence reconciliation](audits/reconciliation-2026-11-30.md) records that source's cleanup, imported findings and checks; it does not imply a new gameplay test run.

Recorded game implementation: [Experience MVP, November 26](experience-mvp-2026-11-26.md), building on the [original MVP baseline](mvp-implementation-2026-11-26.md). Results apply to their stated sources and environments.

Recorded experiment tooling: [API/MCP lab, November 26](experiment-lab-2026-11-26.md), including production comparisons, protocol/HTTP qualification and replay limits for that source.

Historical pacing exploration: [November 29 content-longevity probe](content-longevity-probe-2026-11-29.md). Its Node-22 runs, fixture/attribution, migration and breeding limits remain recorded there; this is not supported-runtime qualification or human retention evidence.

Historical combat exploration: [November 29 variant sweep](combat-variant-sweep-2026-11-29.md). Prepared-team outcomes do not establish legal acquisition, comprehensive PvE or human acceptance. Current approval and execution are owned elsewhere.

Earlier repository assessment: [High-ROI audit, November 26](audits/high-roi-audit-2026-11-26.md), including the store storage correction, source-specific verification and explicitly deferred work.

- [`tests/`](tests/): unit, integration, end-to-end, regression, and test-suite runs.
- [`benchmarks/`](benchmarks/): performance measurements with pinned baseline, workload and environment.
- [`manual-qa/`](manual-qa/): human observations, UI/UX checklists and visual inspection.
- [`reproductions/`](reproductions/): bug reproductions, negative cases and diagnostic traces summarized in text.
- [`audits/`](audits/): bounded security, architecture, content or release audits with sources.
- [`agent-evals/`](agent-evals/): Codex/Claude agent workflow or skill evaluations, false positives and token/cost observations.

Required truth contract: actual source ref/commit, timestamp, command/procedure, environment, inputs, results, failures, skipped checks, limitations, and artifacts. Use `PASS`, `FAIL`, `NOT RUN`, `BLOCKED` or `INCONCLUSIVE`; do not turn an expected outcome into a tested fact.

Raw or private files go in ignored [`artifacts/`](../../artifacts/README.md) or restricted storage. Summary template: [`docs/templates/evidence-record.md`](../templates/evidence-record.md), or use `python tools/repo.py new evidence --slug <slug> --bucket tests`. See [policy](../agents/research-and-evidence.md).

Store only concise, reproducible summaries here. For raw output retention, hashes and restricted storage pointers use [artifact handling](ARTIFACTS.md). For recurring or high-impact failures, use an [incident record](../incidents/README.md).
