# Evidence — Claude Cloud verification qualification (A01) — 2026-11-30

**Status:** PASS with one BLOCKED gate (LAN browser verification; moved to the owner's rig)
**Kind:** TEST
**Executor:** Claude Cloud session (integration owner), November 30, 2026
**Environment, timestamp:** Claude Cloud container, Linux 6.18.44 x86_64, glibc 2.39, 4 CPUs, running as root; Node v24.22.3 / npm 11.19.1 from `/opt/node24/bin`; Python 3.13.18; embedded PostgreSQL 18.7; Google Chrome for Testing 158.0.8127.36 (`/opt/pw-browsers/chromium`) driven by the pinned `@playwright/test` 1.65.1. 2026-11-30 15:24–15:45 UTC.
**Git source revision / commit / tested SHA:** base `07417e4dc33bc2e02ce465cd517017b9c388642d` (tree `5f6a835c84e20db297ee4b67a417d7409f38599d`) plus the A01 working-tree changes delivered in the linked PR; the delivered head is re-verified in that PR.

## Claim under verification, acceptance or regression target

[A01 #13](https://github.com/silveralcid/Idle-Buds/issues/13): a clean Cloud checkout installs, starts disposable real PostgreSQL, runs every registered check with real underlying work and a source/environment-identifying receipt, drives a real browser with persisted-state assertions, and keeps environment-blocked checks visibly blocked.

## Commands or manual procedure actually executed

Environment as documented in [development setup](../../engineering/DEVELOPMENT.md#claude-cloud-verification-environment): `PATH=/opt/node24/bin:$PATH`, `PLAYWRIGHT_EXECUTABLE_PATH=/opt/pw-browsers/chromium`, and for the final gate `IDLE_BUDS_LAN_BROWSER_BLOCKED` set.

1. `npm ci` (Node 24) — clean install, 3 known moderate advisories (node-pg-migrate's glob/minimatch).
2. Default-image runtime probe in a scratch copy: Node v22.23.5/npm 10.9.9 `npm ci` → `EBADENGINE` refusal (existing `engine-strict=true`).
3. `python3 tools/repo.py verify run --name lint --name typecheck --name build --name content --name lab --name migration --name security --execute` on base `07417e4`.
4. `npm test` on base (no fixes) → failed at PostgreSQL `initdb`.
5. Same after each narrow repair (below), then `npm run test:browser`, `npm run test:restore`, `npm run experiments:world`.
6. Final registered gate: `python3 tools/repo.py verify run --name test --execute` with the Cloud environment.

## Inputs, fixtures, baseline and conditions

Disposable per-run PostgreSQL clusters under ignored `.repo-local/`; seeded `alpha`/`beta`/`fresh` fixtures only inside those clusters; lab smoke seed set `smoke`; world experiments' fixed cohorts. No existing saves, accounts or external services were touched.

## Observed results

| Check | Result on this host |
| --- | --- |
| lint, typecheck, build (59 modules), content (23 items/14 nodes/16 recipes/15 species, 0 errors), lab smoke (8/8 assertions), migration integrity, `npm audit --audit-level=high` | PASS (receipt `20261130T152449Z-b25257da`) |
| `npm test` on unmodified base | FAIL — `initdb: could not access directory …/pg-test-*/data: Permission denied` |
| Vitest rules/database/tool suites, real PostgreSQL 18.7 | PASS 14/14 files, 104/104 tests (after repairs) |
| Browser journeys, desktop 1280×800 and narrow 390×844 | PASS 20/22 before the explicit flag; the 2 LAN cases FAIL `A private IPv4 interface is required` |
| Registered `test` gate with LAN flag, pre-commit tree | PASS (receipt `20261130T153516Z-c66becbc`, 228 s): Vitest 104/104; browser 20 passed, 2 LAN cases skipped as `BLOCKED` |
| `npm run test:restore` (cold backup/restore, root caller) | PASS — 3 accounts, full player states and migration history preserved |
| `npm run experiments:world` | PASS (exit 0; ledger in ignored `.repo-local/world-experiments.json`) |

Browser coverage that passed includes a fresh Tender gathering, crafting, catching and returning to independent offline Bud work; two Tenders breeding/hatching, trading, cooperating and playing blind ranked; acknowledged saves and persisted preferences; keyboard and gamepad controls; recorded battle playback; and full-inventory store behavior.

## Failures found and repairs

1. **Wrong runtime first on PATH.** The image's default Node 22 is refused by `engine-strict`; the pinned Node 24 is preinstalled at `/opt/node24`. Remedy: documented environment; receipts now record `node`/`npm` probes.
2. **PostgreSQL as root.** embedded-postgres runs `initdb` as the image's existing `postgres` account, which could not enter the root-owned 0700 cluster directory. Remedy: for a root caller only, `tools/db-local.mjs` hands that existing account the owned cluster directory at initialisation and before restart, with an actionable error when a parent is not traversable. Non-root behavior is unchanged; no OS user is created. The lifecycle test sandbox now has a normal checkout's traversable mode.
3. **Browser path.** The image sets `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` (revision 1243) while the pinned Playwright expects 1255; launches failed with `Executable doesn't exist`. Remedy: the existing `PLAYWRIGHT_EXECUTABLE_PATH` hook with the identified executable; `npm test` now prints Node and browser path/version.
4. **Receipts lacked tree and environment.** Remedy: receipts record `source_before/after.head_tree` (the committed tree; it identifies tested source only when `working_tree` is `CLEAN`) and an `environment` block (platform, Python, privilege, configured Node/npm probes and presence-only flags for `PLAYWRIGHT_EXECUTABLE_PATH`, `DATABASE_URL`, `IDLE_BUDS_LAN_BROWSER_BLOCKED`; never values). Tool tests 78/78.
5. **Independent review.** A read-only review found that a root session could reassign a cluster created by another developer's uid. Remedy: as root, the helper takes over only paths owned by root or the `postgres` account and otherwise refuses before writing anything; checked by hand against a cluster owned by uid 65534, which kept its owner and save files. Version probes now run the resolved executable, so Windows `.cmd` shims are not misreported as missing.

## Failures, missing checks and uncertainty

- **BLOCKED: LAN browser verification.** The container's only external interface is `192.0.2.2/24` (RFC 5737 TEST-NET-1). With the explicit flag the case reports skipped with a `BLOCKED` reason and the receipt records the flag; without it, it fails. It runs on any host with a private interface. Rig fallback is recorded in the development setup.
- Chrome for Testing 158 is one major behind the browser revision Playwright 1.65.1 pins (159). All non-LAN journeys passed with it; this is not qualification of the pinned revision.
- Delivered head `ce8c0ef` (tree `4fa4e46`, clean): all eight registered checks PASS in receipt `20261130T154010Z-51434637` (Vitest 104/104; browser 20 passed, 2 LAN `BLOCKED`); `npm run test:restore`, `npm run experiments:world` and `npm run experiments` also exit 0 there. `npm run play`'s persistent launcher was exercised only through the lifecycle tests that start, stop, restart and preserve saves via the real launcher.
- Physical phones/controllers, Windows hosts and human enjoyment are not covered. GitHub Actions remains disabled; no hosted CI was run.

## Raw artifacts (ignored/restricted) and durable links

Receipts and logs in ignored `.repo-local/runs/` (`20261130T152449Z-b25257da`, `20261130T153516Z-c66becbc`; the delivered-head run is identified in the PR); Playwright failure screenshots in ignored `.repo-local/playwright-results/`. Not published.

## Conclusion and follow-up owner

The Cloud environment can verify and integrate implementation slices with source-specific receipts. LAN browser behavior stays a rig gate before integrated acceptance (Q01). Next: [A02 #14](https://github.com/silveralcid/Idle-Buds/issues/14), legal fresh-account journeys and holdouts, under the [Cloud prompt](../../prompts/cloud-autonomous-build.md) budget rules.
