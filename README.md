# Idle Buds

Idle Buds is an idle-first creature-collection multiplayer game built around progression at your own pace, meaningful creatures, and a shared player economy and community. This repository is the project's **single source of truth** for design, engineering, research and development.

**Current state:** an implemented local multiplayer MVP on React/TypeScript/Vite, Fastify and PostgreSQL. The [Experience MVP report](docs/evidence/experience-mvp-2026-11-26.md) and [original implementation report](docs/evidence/mvp-implementation-2026-11-26.md) record source-specific verification and remaining limits. On November 30, 2026, the owner authorized reconciliation, a GitHub backlog and hands-off Claude Cloud development and verification. Follow the [autonomous roadmap](docs/project/AUTONOMOUS-ROADMAP.md) and [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6); [authority](docs/design/AUTHORITY.md) owns the current scope. No public deployment or new runtime qualification is claimed by this documentation update.

## Start with the right authority

| Need | Read |
|---|---|
| Project governance and permitted work | [Constitution](docs/project/CONSTITUTION.md) and [authority/scope](docs/design/AUTHORITY.md) |
| Approved design, provisional choices and open questions | [Game Design Bible](docs/design/design-bible.md) |
| New ideas, qualification, holds and promotions | [Idea Incubator](docs/design/idea-incubator.md) |
| Current execution and backlog | [Autonomous roadmap](docs/project/AUTONOMOUS-ROADMAP.md), [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) |
| Claude Cloud continuation | [Cloud autonomous build prompt](docs/prompts/cloud-autonomous-build.md) |
| Imported game and engineering findings | [Research snapshot](docs/research/upstream/README.md) |
| Developer or AI agent onboarding | [START-HERE](START-HERE.md) and [AGENTS](AGENTS.md) |
| All topic owners | [Documentation index](docs/INDEX.md) |

An approved design decision is not automatically release scope or permission to implement. Research, prototypes, legacy code and art references do not become requirements through migration. The [Current Release Specification](docs/project/CURRENT-RELEASE.md) owns the currently authorized release envelope.

## Develop locally

Use Node.js 24 and npm. Python 3.11+ is required for repository validation only.

```sh
npm ci
npm run play
```

Open `http://127.0.0.1:3000`. Register a fresh Tender to gather, craft, catch and deploy your first Bud.

For trusted home-network play, run `npm run play:lan` instead. Open a printed private IPv4 HTTP URL on another device on the same network, register without an invite or sign in, and play the same persistent development world. Stop with Ctrl+C. No VPN or HTTPS is needed; do not expose this mode to the internet. [LAN setup and troubleshooting](docs/engineering/DEVELOPMENT.md#trusted-home-lan-playtesting).

 `npm run playtest` starts a separate local fixture database with progressed multiplayer accounts. [Development setup](docs/engineering/DEVELOPMENT.md) includes browser prerequisites and the full command reference.

```sh
npm run lint
npm run typecheck
npm run build
npm run setup:browser
npm test
python3 tools/repo.py check --tests
python3 tools/repo.py docs budget --strict
python3 tools/validate_migration.py
npm audit --audit-level=high
```

GitHub Actions is intentionally inactive. Run checks in the authorized Cloud environment, locally or on the owner's rig; archived workflow definitions are reference only. Keep actual check commands registered in [.repo/project.json](.repo/project.json). Test results apply to the source and environment exercised. Checks establish only the behavior actually exercised. Human enjoyment, physical-device compatibility and live economy balance need their own evidence.

For repeatable experiments, run `npm run lab -- list`, then `npm run lab -- smoke`. The [Experiment Lab guide](docs/engineering/EXPERIMENT-LAB.md) covers named scenarios, policy comparisons, replay and the five local MCP tools. Player agents use the existing authenticated API; researchers use isolated synthetic fixtures.

## Repository map

| Path | Purpose |
|---|---|
| `src/` | Browser application, shared deterministic game rules and original data |
| `public/` | Only rights-cleared production assets; no reference imports |
| `server/` | Authoritative account, game, economy, community and ranked server |
| `tests/` | Rule tests, real PostgreSQL integration and browser gameplay |
| `docs/design/`, `docs/project/` | Canonical design, governance and scope |
| `docs/game/`, `docs/engineering/` | Game and engineering standards |
| `docs/research/`, `docs/reference/` | Attributed, non-authoritative research and visual references |
| `docs/migration/`, `docs/archive/` | Source manifests, historical snapshots and recovery instructions |
| `tools/`, `.repo/` | Reused repository validation and selective context tooling |
| `.agents/`, `.codex/`, `.claude/` | Shared AI workflows and thin provider adapters |
| `.github/` | Review templates and inactive workflow archive |

[Architecture](docs/architecture/OVERVIEW.md) records one browser app, one Fastify service, one PostgreSQL database and one pure rules implementation. No Redis, microservices, ECS, native shell or paid provider is required. Local PostgreSQL starts from a development-only package when an existing database is not supplied.

## Standards and workflow

Follow [code quality](docs/engineering/CODE-QUALITY.md), [risk-based testing](docs/engineering/TESTING.md), [game development](docs/game/development-lifecycle.md), [asset/save safety](docs/game/assets-and-saves.md), and [delivery](docs/agents/delivery.md). Reuse before building, keep scope small, fix concrete failures, and update the existing owner. Use isolated branches and pull requests; respect protections and retain exact verification evidence.

Server credentials and local database state stay in ignored environment/local files. Never expose credentials through `VITE_*` variables. Reference art, third-party research and archived source stay outside runtime/build inputs. Review rights before using any material in a production game.

## Sources and recovery

The [Drive migration](docs/migration/google-drive.md) accounts for all five source files and preserves original export bytes. Google Drive remains an untouched historical backup. [Universal standards](docs/migration/universal-standards.md) and [game standards](docs/migration/game-standards.md) record adopted branches, commits and deliberate exclusions. The [research migration](docs/migration/research.md) accounts for 200 permitted files from twelve game studies and seven engineering topics, including source corrections and review limits.

The [legacy archive](docs/archive/README.md) preserves all 50 original branch tips. Main's historical implementation is available at `archive/legacy-2026-11-25`; newer combat work and divergent tips have named archive refs. History has not been rewritten.

## Continue implementation and playtesting

Use the [Cloud autonomous build prompt](docs/prompts/cloud-autonomous-build.md) with the [autonomous roadmap](docs/project/AUTONOMOUS-ROADMAP.md), live [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) and current Git state. Continue useful build/test/integration increments from the existing game, with Melvor-inspired production/progression and Super Auto Pets-inspired roster strategy adapted to Idle Buds. The roadmap owns sequencing and the eventual reusable idler-template work.

The [November 30 reconciliation](docs/evidence/audits/reconciliation-2026-11-30.md) separates imported findings, corrections and actual checks. The [Miyu handoff](docs/project/MIYU-HANDOFF.md) preserves historical setup and baseline context; its Sol routing and earlier milestone restrictions are not the current continuation instructions. Public deployment and commercial release remain separate decisions.
