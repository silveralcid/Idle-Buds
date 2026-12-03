# Local development and verification

## Start a fresh game

Use the pinned Node.js 24/npm runtime and a nonroot account (a root caller needs an existing unprivileged `postgres` account; see [Claude Cloud setup](#claude-cloud-verification-environment)). Python 3.11+ is needed only for repository checks. Review package scripts, then:

```sh
npm ci
npm run play
```

Open `http://127.0.0.1:3000`. Register a username and a password of 12+ characters (at most 72 UTF-8 bytes). The launcher builds the app, starts a project-local **real PostgreSQL** instance, applies versioned migrations and runs Fastify serving the app. Default saves remain under ignored `.repo-local/postgres/`. Stop with Ctrl+C, then use the same command to resume saved accounts. No Docker or cloud service is required. Optional package platform support follows the locked embedded-postgres distribution; the current verification host is Linux x64. Windows/macOS are not automatically qualified by that fact.

The PostgreSQL distribution needs local library symlinks; the reviewed package recreates them through `autoRehydrateSymlinks` on startup. No global database package, OS user or service is installed. The local database listens only on loopback and uses SCRAM authentication with a random local password. A launcher-owned helper keeps the package's global interrupt hooks separate: Ctrl+C closes HTTP first, then the owned database, and reports shutdown completion. A supplied `DATABASE_URL` remains externally owned. Do not copy database files while the database is running.

## Trusted home LAN playtesting

```powershell
npm run play:lan
```

Run this from the checkout on the host. It builds the app, uses the same development database and migrations as `npm run play`, then prints localhost and detected private IPv4 HTTP URLs. Connect your phone, laptop or Steam Deck to the same home network; open the printed URL corresponding to your host's Wi-Fi/Ethernet adapter (on Windows, compare with `ipconfig`). Register a username/password without an invite, or sign in with an existing account. Different accounts can use separate devices/browser profiles. Ctrl+C stops the server and any database it started; restart to resume the same saves.

LAN mode explicitly ignores `HOST`, `ALLOWED_ORIGIN` and `IDLE_BUDS_INVITE` and uses detected exact HTTP origins plus localhost; `PORT` still applies. If using an existing PostgreSQL service, use the same loopback `DATABASE_URL` as normal play and set PostgreSQL `listen_addresses` to loopback only. The embedded database already binds to loopback. LAN mode refuses the disposable fixture database and cannot combine with fixture/reset flags.

If another device cannot connect, verify the host URL works and both devices are on the same trusted network (not an isolated guest Wi-Fi). On Windows, confirm the network profile is Private. If the firewall blocks the default port, run PowerShell as administrator:

```powershell
New-NetFirewallRule -DisplayName "Idle Buds LAN playtest" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet
```

Use the configured port if different. Remove the rule when no longer needed with `Remove-NetFirewallRule -DisplayName "Idle Buds LAN playtest"`. Do not disable the firewall, forward router ports or open PostgreSQL. Guest Wi-Fi/client isolation can prevent peer access even on the same SSID; switch both devices to the trusted home network.

This mode uses unencrypted HTTP on the private network and retains password hashing, sessions and server authority. The seeded fixture commands remain loopback-only. Remote/public deployment retains the existing HTTPS/invite safeguards and is not authorized by LAN mode. Physical Windows/phone compatibility requires testing on those devices. If embedded PostgreSQL cannot initialize on your host, use an existing loopback PostgreSQL development database as described below; do not reset saves to work around a startup error.

## Seeded multiplayer playtest

```sh
npm run playtest
```

This uses a **separate** local `idle_buds_test` database on port 55434. Accounts `alpha` and `beta` have midgame inventories, compatible parents, unlocked zones and formations; `fresh` starts empty. All use the clearly test-only password `Local-playtest-only-2026`. Use separate browser profiles/private windows for simultaneous accounts. The shared server performs real trades, clan changes and ranked battles. Existing fixture progress is preserved on relaunch.

```sh
npm run playtest:reset
```

The reset command explicitly clears only the loopback `idle_buds_test` database, then recreates those fixtures. It refuses other database names or remote hosts. Never use these public fixture credentials for a deployed service. No browser/API endpoint can seed players or skip time.

## Existing PostgreSQL and hot reload

Copy `.env.example` to ignored `.env` only when configuration is needed. Set `DATABASE_URL` to the intended development database. `npm run db:migrate` applies migrations; `npm start` runs the server against an existing migrated database. `npm run play` can also launch with an existing `DATABASE_URL` and will not start a second database. No scripts erase an external database automatically.

For UI hot reload use two terminals: `npm run dev:server` and `npm run dev`. The Vite origin is `http://127.0.0.1:5173`, proxied to Fastify on port 3000. Set `ALLOWED_ORIGIN` to the actual browser origin if customizing it. Default local origins include both standard ports. Every `VITE_*` variable is public: secrets belong only in server environment configuration. Outside the explicit trusted LAN launcher, nonloopback binding requires a private invite and HTTPS origin; this does not itself authorize deployment.

## Backup and restore

Local worlds live in `.repo-local/postgres`. These commands copy that directory cold, so the server must be stopped (Ctrl+C, wait for "Shutdown complete."). They refuse to run while its PostgreSQL process is alive.

```sh
npm run backup            # copy to .repo-local/backups/<UTC timestamp>/ with manifest.json (size + SHA-256 per file)
npm run backup:list       # id, time, size and checksum verification status
npm run restore -- <id>   # verify, move current data to .repo-local/backups/pre-restore-<timestamp>/, copy the backup in
```

The newest 10 regular backups are kept. Restore never deletes: the previous data is moved to a `pre-restore-*` folder that is never pruned (delete it yourself once satisfied). A backup that fails checksum verification is rejected before anything moves. `npm run play` takes an automatic backup first when the migration set changed since the newest backup or that backup is over 24 hours old; if it cannot (for example the database is still running) it prints a warning and starts anyway. `playtest`, tests and an external `DATABASE_URL` are not backed up.

## World status (owner)

`npm run world:status` prints a compact, read-only report of the world; add `-- --json` for the machine form. It uses `DATABASE_URL`, or with none set starts the local development cluster and stops it afterwards, like `npm run feedback:export`. A cold `npm run backup` still needs the server stopped; this command does not.

It reports: accounts (total, active, deleted); players active in the last hour and 24 hours; open (unrevoked, unexpired) sessions; save versions in use; applied migrations against `migrations/` with any pending listed; feedback counts by kind plus the newest 5 (kind, category, time and the first 60 characters of the message on one line, control characters removed); the newest backup, its age and the backup count; and the data-directory size (`.repo-local/postgres`, "not found" with an external database).

"Active" means the save's `lastAt`, which the server advances to server time on every save and progression. It is the best recorded signal (there is no login or last-seen column), so it undercounts a player who is only idle-offline and counts one whose client just synchronised. The report never contains password hashes, session tokens, full report bodies, report context or IP addresses, and runs in a single `READ ONLY` transaction. The core is `tools/world-status-core.ts`; it is tested by `tests/integration/world-status.test.ts`.

## Save integrity check (owner)

`npm run world:check` proves that every stored save loads under the current code, without changing anything; add `-- --json` for the machine form. Run it before and after a playtest, upgrade or restore. It uses `DATABASE_URL`, or with none set starts the local development cluster and stops it afterwards, like `world:status`.

It reads every `players` row in one `READ ONLY` transaction and runs each through `reconcilePlayer` in `server/db.ts`, the pure path the server uses when a player connects (version check, migration, validation, offline catch-up), at the current time. Each save is caught separately, so one bad save never stops the run. It reports counts by save version, how many load cleanly and, per failure, the account id and the error message (control characters removed, 200 characters at most); never state bodies, password hashes, session tokens or IPs. It exits 1 when any save fails or the check cannot run. The core is `tools/world-check-core.ts`; it is tested by `tests/integration/world-check.test.ts`.

`npm run play` runs the same check after migration, for the owned or `DATABASE_URL` world only (not `--fixtures`), and prints `World check: N of N saves load.`. If any save fails, or the check cannot run, it prints the report, points at the automatic backup in `.repo-local/backups` and exits 1 without serving; the owned database still stops cleanly. `npm run play -- --skip-world-check` starts anyway. The decision is `playPreflight` in `tools/world-check-core.ts`, covered by `tests/unit/play-preflight.test.ts`.

## Moderation (owner)

`npm run moderation -- <command>` reviews and acts on chat reports. It uses `DATABASE_URL`, or with none set starts the local development cluster and stops it afterwards, like `world:status`.

```sh
npm run moderation -- list [--status pending|resolved|all] [--json]   # pending by default
npm run moderation -- show <reportId> [--json]
npm run moderation -- hide <messageId> --note "why"
npm run moderation -- restore <messageId> --note "why"
npm run moderation -- resolve <reportId> --note "why"
```

`list` shows report id, time, reporter, target, reason and an 80-character single-line excerpt (control characters removed); deleted accounts appear as "Deleted Tender". `show` adds the full message, other reports on it, the ban state and the action log. `hide` and `restore` use the same rule as `server/moderation.ts` and do not resolve a report; `resolve` marks one report handled. Every write needs a note, runs in one transaction and appends who (the OS user), when and the note to `moderation_log` (migration `008`, which also gives reports an id and resolution fields). Nothing is deleted. Output holds no password hashes, session tokens or IP addresses. Core: `tools/moderation-core.ts`; test: `tests/integration/moderation-cli.test.ts`.

## Verification

```sh
npm run lint
npm run typecheck
npm run setup:browser
npm test
npm run test:restore
npm run experiments
npm run experiments:world
python3 tools/repo.py check --tests
python3 tools/repo.py docs budget --strict
python3 tools/validate_migration.py
npm audit --audit-level=high
```

`npm test` creates a disposable real PostgreSQL cluster, applies migrations, runs Vitest rule/database tests, builds production output and drives that output through Fastify with Playwright at desktop and narrow mobile viewports. It closes/removes its owned database afterward. To use an existing test service, explicitly provide a loopback `DATABASE_URL` named exactly `idle_buds_test`; its test data is disposable. `npm run test:unit`, `npm run test:integration` and `npm run test:browser` select narrower checks. The browser install uses ignored `.repo-local/browsers`; `PLAYWRIGHT_EXECUTABLE_PATH` may select an existing compatible Chromium. Record that environment in test evidence. On a host with no private IPv4 interface, `IDLE_BUDS_LAN_BROWSER_BLOCKED=<reason>` explicitly reports the LAN browser case as blocked instead of failing; run it on a LAN-capable host before relying on LAN behavior.

`test:restore` creates a fresh disposable cluster, seeds three accounts and exercises the shipped backup tool on it: refusal while running, backup, a data change, corruption detection, restore (current data kept aside) and comparison of usernames and complete player states. It then requires the post-restore migration command to succeed and migration records to be present, runs `worldCheck` on the restored cluster and requires all 3 saves to load. It is bounded at 180 s (`RESTORE_CHECK_LIMIT_MS`) and fails naming the stage it was in; `RESTORE_CHECK_TRACE=1` prints stage timings. Clusters are stopped gracefully (`pg_ctl`), because the embedded package's hard kill orphans `io_worker` processes that break the next start (see the [F16 note](../evidence/tests/restore-hang-f16-2026-12-01.md)). This proves the local cold-restore procedure, not production online backups or cross-host failover. Unit tests for manifests, retention, pid liveness and the automatic trigger are in `tests/unit/backup.test.ts`.

`experiments` runs fixed-budget seeded onboarding, equal-strength paired combat styles, offline boundaries, inheritance, current 24-hour independent-Bud production scenarios and 100 synthetic ranked formations using the same rules as the server. The production section uses the shared lab’s five-seed daily/frequent/paused variants, with unlimited item stacks and automatic blocked-work recovery. Full aggregate outcomes go to ignored `.repo-local/experiments.json`; production runs also retain their individual lab artifacts. The fixed aggregate filename is retained for compatibility.

`experiments:world` creates its own disposable real PostgreSQL database and exercises Fastify commands with an injected gameplay clock. Empty, low-volume and active-market cohorts record daily wallet/resource/escrow conservation, tax, NPC stock and 7/30-day source/sink flows in ignored `.repo-local/world-experiments.json`. Fixed fixtures and scripted prices measure accounting and behavior, not live equilibrium. Neither experiment command proves human retention.

For the API-first lab, use `npm run lab -- list`, `npm run lab -- smoke`, and `npm run lab -- run <scenario>`. Per-run reports, comparisons, replay, content validation and local stdio MCP setup are documented in [Experiment Lab](EXPERIMENT-LAB.md). Configure an MCP client to launch `node --env-file-if-exists=.env tools/mcp.ts` directly from the repository root; npm banners must not enter its protocol stream.

## Claude Cloud verification environment

Qualified November 30, 2026 on a clean Cloud checkout ([evidence](../evidence/tests/cloud-qualification-2026-11-30.md)). The image runs as root with Node 22 first on `PATH` (`engine-strict` refuses that install) and points Playwright at its own browser directory. In the shell that runs setup and checks:

```sh
export PATH=/opt/node24/bin:$PATH  # preinstalled Node 24.22.3 / npm 11.19.1
export PLAYWRIGHT_EXECUTABLE_PATH=/opt/pw-browsers/chromium  # preinstalled Chrome for Testing
export IDLE_BUDS_LAN_BROWSER_BLOCKED="no private IPv4 interface in Claude Cloud"
npm ci
python3 tools/repo.py verify run --name lint --name typecheck --name build --name test --name lab --name content --execute
```

- Receipts record the source tree, Node/npm probes, privilege and presence of these variables; `npm test` prints the Node, browser path/version and any LAN block. The image's browser can trail the pinned Playwright revision by a major version; record it with the result.
- As root, the local PostgreSQL helper runs the server as the image's existing unprivileged `postgres` account and hands it only the owned cluster directory, whose parents must be traversable. No OS account is created.
- LAN browser verification needs a real private IPv4 interface; the Cloud container has none. With the explicit flag the LAN case reports as skipped with its `BLOCKED` reason; it still runs on any host that has such an interface. **Rig fallback:** run `npm run test:browser` without the flag on the owner's authorized rig for changes to LAN serving, launcher, origins or authentication, and before integrated acceptance. Physical devices, Windows hosts and human play are likewise rig/owner evidence.
- Resume from the [issue #6 checkpoint](https://github.com/silveralcid/Idle-Buds/issues/6): fetch, check out the named branch, compare its head with the checkpoint and rerun receipts on the actual head before relying on earlier results. Test clusters are per-run and migrations are versioned; never reset `.repo-local/postgres` saves to resume.

## Build, rights and recovery

`npm run build` produces the browser `dist/`; server source executes through Node 24's native erasable TypeScript support. Publish neither repository root nor private `.repo-local` contents. Locked package licenses and original content provenance are recorded in the implementation report. `publicDir` stays disabled; reference boards and donor code do not enter runtime. Source version `0.1.0-dev.1` denotes an unreleased candidate.

Keep future save changes behind explicit migrations and content/rules versions. Upgrade with the server stopped: the launcher applies database migrations before serving, save version 3 converts market-escrowed Buds once at that step, and save version 4 adds the species discovery log (migration 005 widens the saved-version check; each save seeds a zero-count record per owned species on its next load, and history before the upgrade, including Buds listed on the market, is unknown), so an older server must not keep writing to the same database. `npm run play` backs up the local world automatically before pending migrations and at least daily (see [Backup and restore](#backup-and-restore)). Never reset real accounts to resolve a migration problem. The [experience report](../evidence/experience-mvp-2026-11-26.md) owns the latest verification and unfinished acceptance; the [original implementation report](../evidence/mvp-implementation-2026-11-26.md) retains the baseline and the [Miyu handoff](../project/MIYU-HANDOFF.md) owns next actions.
