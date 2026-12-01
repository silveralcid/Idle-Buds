# Evidence — World status command (F8) — 2026-12-01

**Status:** IMPLEMENTED and verified locally. **Kind:** TEST. **Issue:** [F8 #72](https://github.com/silveralcid/Idle-Buds/issues/72). **Branch:** `fnd/f8-world-status`.

## Outcome

`npm run world:status` (`--json` for machine output) reports accounts (total, active, deleted), players active in the last hour and 24 hours, open sessions, save versions in use, applied versus pending migrations, feedback counts by kind with the newest 5 redacted previews, the newest backup with its age and the backup count, and the data-directory size. Owner guide: [DEVELOPMENT](../../engineering/DEVELOPMENT.md#world-status-owner).

Core `tools/world-status-core.ts`; CLI `tools/world-status.mjs` (database resolution identical to `feedback:export`). No new dependency.

## Decisions

- Activity source: `players.state->>'lastAt'`. The schema has no last-seen or login column; `lastAt` is advanced to server time on every save, and `foreground_at` is never later than it.
- Redaction: no password hash, token hash, report context, username or IP is selected. Report text is cut to 400 characters in SQL and 60 in code, with control characters and line breaks replaced by one space.
- Backups: listed from directory names and manifests only, without checksum verification (use `npm run backup:list` for that).
- Read-only: one `BEGIN READ ONLY` transaction; the test records every statement and also shows PostgreSQL rejecting a write in such a transaction.

## Checks (local, Windows, Node 24)

- `npm run typecheck`: pass. `npm run lint`: pass.
- `node tools/test.mjs integration world-status.test.ts` (real PostgreSQL 18.7, disposable database): 5 tests pass.
- `npm run world:status` against a fresh, unmigrated development cluster failed with a clear "no tables yet" message; it was not run against a populated world.
- The registered gate and other suites were not run. No gameplay claim.
