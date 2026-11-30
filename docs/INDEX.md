# Documentation ownership index

One **canonical owner per topic**. This is a pointer table, not a duplicate specification. Research, experiment notes, evidence, archives and generated indexes never become approved requirements by themselves.

| Topic | Canonical owner |
|---|---|
| Governance and current scoped authorization | [Constitution](project/CONSTITUTION.md), [authority](design/AUTHORITY.md) |
| Approved game design and remaining questions | [Game Design Bible](design/design-bible.md) |
| Captured ideas, qualification and promotions | [Idea Incubator](design/idea-incubator.md) |
| Historical design decisions and research | [Design history](research/design-history.md) |
| Nonfunctional art-direction boards | [Art reference](reference/art/README.md) |
| Source coverage and migration provenance | [Drive migration](migration/google-drive.md), [universal standards](migration/universal-standards.md), [game standards](migration/game-standards.md), [research migration](migration/research.md) |
| Imported game and engineering research | [Source snapshot and qualifications](research/upstream/README.md) |
| Project purpose, scope, audience, success criteria | [Project brief](project/BRIEF.md) |
| Authorized release scope | [Current release](project/CURRENT-RELEASE.md), [authority](design/AUTHORITY.md) |
| Current autonomous execution and backlog | [Autonomous roadmap](project/AUTONOMOUS-ROADMAP.md), [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) |
| Claude Cloud continuation prompt | [Cloud autonomous build](prompts/cloud-autonomous-build.md) |
| Historical MVP implementation and handoff | [Implementation report](evidence/mvp-implementation-2026-11-26.md), [Miyu handoff](project/MIYU-HANDOFF.md) |
| Architectural boundaries and interface owners | [Architecture overview](architecture/OVERVIEW.md) |
| Shared Codex and Claude operating rules | [AGENTS.md](../AGENTS.md) |
| Core build philosophies and reuse-first default | [AGENTS.md](../AGENTS.md#core-build-philosophies) |
| Codex-specific native configuration | [Codex setup](../.codex/README.md) |
| Claude Code-specific native configuration | [Claude setup](../.claude/README.md) |
| Reusable cross-provider agent workflows | [Skills index](../.agents/README.md) |
| Agent area routing | [Area router](agents/README.md) |
| Documentation creation, change and archival | [Documentation policy](agents/documentation.md) |
| Research maturity, experiment and evidence handling | [Research/evidence policy](agents/research-and-evidence.md) |
| Research topic library and buckets | [Research index](research/README.md) |
| Experiment lifecycle | [Experiments index](experiments/README.md) |
| Dated observations and test result categories | [Evidence index](evidence/README.md) |
| Task continuation record storage | [Handoff index](handoffs/README.md) |
| Branches, PRs, approvals and delivery | [Delivery](agents/delivery.md) |
| Continuing a paused task | [Handoffs](agents/handoff.md) |
| Risk-based test design, integration and AI application evaluations | [Testing SOP](engineering/TESTING.md) |
| Maintainable implementation and proportional engineering standards | [Code quality](engineering/CODE-QUALITY.md) |
| Verification execution and evidence interpretation | [Verification](engineering/VERIFICATION.md) |
| Security, privacy, secrets and rights | [Security](engineering/SECURITY.md) |
| Technical design decisions | [Architecture decision records](adr/README.md) |
| Business/product design decisions | [Decision log](decisions/README.md) |
| Runbooks for operational procedures | [Runbooks](runbooks/README.md) |
| Archive and supersession policy | [Archive](archive/README.md) |
| Local raw/generated run artifacts (ignored) | [Artifact policy](../artifacts/README.md) |
| Machine context routes | [Context router](context/README.md) |
| Approved domain-specific requirements | [Project area specifications](areas/README.md) |
| Reusable task prompt library | [Task prompt index](prompts/README.md) |
| UI appearance and optional theme | [UI standard](design/ui-standard.md) |
| UX interaction patterns | [UX standard](design/ux-standard.md) |
| Numbers, dates, and data presentation | [Data display](design/data-display.md) |
| Background runs and agent UX | [Agent surfaces](design/agent-surfaces.md) |
| UI implementation and review workflow | [UX SOP](design/ux-sop.md) |
| Optional Markdown presentation guidance | [Markdown guidelines](design/markdown-standard.md) |

## Add an owner

Introduce a new row only when new functionality genuinely needs a new canonical home. Add area guides and path-scoped rules when concrete code or content paths exist. Do not create competing authority because an agent wants a shorter explanation.

## Additional workflow owners

| Topic | Canonical owner |
|---|---|
| Long-horizon task plans and milestones | [Execution plans](../PLANS.md) |
| Parallel agents, worktree isolation, conflicts and dependencies | [Coordination](agents/coordination.md) |
| Untrusted inputs, prompt injection, agent tool security | [Trust boundaries](agents/trust-boundaries.md) |
| Codex/Claude setup and live validation | [Agent setup validation](agents/agent-setup-validation.md) |
| Agent harness evaluation rubric | [Agent evaluation](agents/agent-evaluation.md) |
| Codex vs Claude feature parity and loader matrix | [Provider matrix](agents/provider-matrix.md) |
| Optional cross-domain research navigation | [Research index](research/INDEX.md) |
| Raw evidence manifests and retention | [Artifact handling](evidence/ARTIFACTS.md) |
| Consequential failures and postmortems | [Incident records](incidents/README.md) |

## Additional operational owners

| Topic | Owner |
|---|---|

| First-session bootstrap and build transition | [Startup](agents/startup.md) |
| Completion and integration claims | [Definition of done](agents/definition-of-done.md) |
| Registered commands and scoped execution | [Command registration](agents/commands.md) |
| Knowledge search and consumed-context hashes | [Knowledge navigation](agents/knowledge-navigation.md) |
| Safe template adoption and upgrades | [Adoption](agents/adoption-and-upgrades.md) |
| Model-agnostic delegation, cost and context choices | [Operating cost](agents/operating-cost.md) |
| Configured entrypoint/area/route token estimates | [Context budget configuration](../.repo/context-budgets.json) |
| Optional local task contracts | [Task packets](tasks/README.md) |
| Cross-subsystem and unresolved contracts | [Contracts](contracts/README.md) |
| Native provider source references | [Provider references](reference/PROVIDER-SOURCES.md) |

## Registered project areas

Generated rows point to canonical specifications and never duplicate their contents.

| Area | Canonical owner |
|---|---|
<!-- AUTO-REGISTERED-AREAS:START -->
<!-- AUTO-REGISTERED-AREAS:END -->

## Game development

| Topic | Owner |
|---|---|
| Bounded game work and playtests | [Development lifecycle](game/development-lifecycle.md) |
| Game-specific tests and performance evidence | [Game testing](game/testing.md) |
| Local experiments, replay and agent tools | [Experiment lab](engineering/EXPERIMENT-LAB.md) |
| Asset provenance and save safety | [Assets and saves](game/assets-and-saves.md) |
| Release preparation | [Game release](game/release.md) |
