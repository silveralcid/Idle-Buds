# Evidence — actual observed outcomes only

Keep lightweight, sanitized, dated reports of things people or agents **actually did**. These records do not set requirements or guarantee later behavior. Place artifacts by purpose:

Latest reconciliation: [November 30 repository and evidence reconciliation](audits/reconciliation-2026-11-30.md). This records cleanup, imported findings, corrections and actual checks; it does not imply a new gameplay test run. Current execution belongs to the [autonomous roadmap](../project/AUTONOMOUS-ROADMAP.md) and [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6).

Execution environment: [Claude Cloud verification qualification, November 30](tests/cloud-qualification-2026-11-30.md) — every registered check passes there except LAN browser verification, which stays an explicit `BLOCKED` rig gate.

Progression measurement: [fresh-account journeys, parity and holdout, November 30](tests/fresh-journeys-2026-11-30.md) — legal play from `createPlayer` reaches every milestone within 1.5–24 simulated minutes, and Melee hits level 99 within a day; this is G01's tuning baseline.

Recorded game implementation: [Experience MVP, November 26](experience-mvp-2026-11-26.md), building on the [original MVP baseline](mvp-implementation-2026-11-26.md). Results apply to their stated sources and environments.

Recorded experiment tooling: [API/MCP lab, November 26](experiment-lab-2026-11-26.md), including production comparisons, protocol/HTTP qualification and replay limits for that source.

Historical exploratory pacing evidence: [content-longevity probe, November 29](content-longevity-probe-2026-11-29.md). One scripted policy reached all three zones and 15 species in about 1.5–1.7 simulated hours across three seeds. Node-22 runs, combined-variant attribution, incomplete migration work and breeding-model limits are explicit; they are not supported-runtime qualification or human retention evidence.

Historical exploratory combat evidence: [combat variant sweep, November 29](combat-variant-sweep-2026-11-29.md). Generated teams showed seed-independent baseline outcomes and a concentration advantage; acquisition paths, comprehensive PvE, supported-runtime checks and human acceptance remain distinct. Current approval and execution are owned elsewhere.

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
