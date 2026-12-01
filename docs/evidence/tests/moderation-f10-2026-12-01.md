# Evidence — Owner moderation command (F10) — 2026-12-01

**Status:** IMPLEMENTED; checks below. **Kind:** TEST. **Issue:** [F10 #79](https://github.com/silveralcid/Idle-Buds/issues/79). **Branch:** `fnd/f10-moderation-cli`.

## Outcome

`npm run moderation -- list|show|hide|restore|resolve` (`--json` for `list` and `show`). Owner guide: [DEVELOPMENT](../../engineering/DEVELOPMENT.md#moderation-owner). Core `tools/moderation-core.ts`, CLI `tools/moderation.mjs`; database resolution as `world:status`. No new dependency.

## Decisions

- Migration `008_moderation_audit.cjs` was needed: `chat_reports` had no id, status or resolution, and nothing recorded who acted. It adds `chat_reports.id`, `resolved_at`, `resolution_note` and the append-only `moderation_log` (actor, time, action, message, report, note). Existing reports become pending; nothing is rewritten.
- No new policy: hide and restore call `moderate()` from `server/moderation.ts` inside the audit transaction (its parameter type was widened to `Pick<Pool, 'query'>`). Resolving does not hide, and hiding does not resolve.
- Actor is the OS user running the command. Notes are required, at most 500 characters.
- Redaction: no hash, token or IP column is selected; excerpts are 80 characters with control characters removed; deleted accounts show as "Deleted Tender".

## Checks

- `npm run typecheck`: pass. `npm run lint`: pass.
- `node tools/test.mjs integration moderation-cli.test.ts` (real PostgreSQL 18.7, disposable database): 6 tests pass (list redaction and Deleted Tender, show, hide/restore with log and no deletions, validation and rollback, resolve, and every subcommand through the CLI process).
- Not run: the registered gate, browser tests, and the command against a populated development world. No gameplay claim.
