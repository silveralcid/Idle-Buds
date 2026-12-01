# F16: `test:restore` hang, cause and fix (2026-12-01)

Issue #92. Local run on Windows 11, Node 24.22.3, embedded PostgreSQL 18.7. Evidence applies to this source and machine only; no CI.

## Reproduction

- Idle machine, 3 sequential runs of the unmodified test: all passed in 18-19 s. It does not hang when idle.
- Four concurrent runs (the load F2/F14 saw): one finished in 28 s, **three hung** with no output after the seed message. `Get-CimInstance Win32_Process` showed the three test `node` processes alive, no live postmaster, and orphaned `postgres.exe --forkchild="io_worker"` processes whose parent PIDs no longer existed.
- With per-stage tracing and a watchdog, the hung runs were stuck in the `cleanup` stage after the stage `restart and change data` (or `restart restored cluster`) had thrown.
- Once the restart error text was surfaced, the postmaster log said: `FATAL: pre-existing shared memory block is still in use`. This reproduced in 3 of 5 and 3 of 5 concurrent runs.

## Cause

Two defects, in the interaction with `embedded-postgres` 18.x on Windows:

1. `EmbeddedPostgres.stop()` on Windows runs `taskkill /pid <postmaster> /f /t`: a hard kill with no shutdown. The postmaster's `io_worker` children survive as orphans and keep the shared memory block, so the next `start()` (the test restarts the same cluster three times) fails with the FATAL above. Under load the orphans outlive the restart; idle they usually exit in time. This is the "orphaned io_worker" observation.
2. When that start fails the postmaster has exited. The `finally` block then called `stop()`, which awaits an `exit` event on a process that already exited, which never fires again. The test therefore hung forever and hid the real error. (`start()` also rejects with `undefined`, so no message survived.)

## Fix

- `tools/db-local.mjs`: `shutdown`/`stop` no longer use `pg.stop()`. They stop gracefully (`pg_ctl stop -m fast -w` on Windows, SIGINT elsewhere), wait for the process `exit` with a 60 s bound, skip the wait for an already-dead process, and fall back to killing the process tree with an error. A graceful stop shuts the workers down with the postmaster, so no orphans and no shared memory conflict. `restart()` now throws the postmaster log on failure. New `kill()` for last-resort cleanup; the temporary directory is removed even if stopping failed.
- `tools/restore-check.mjs`: 180 s wall-clock watchdog (`RESTORE_CHECK_LIMIT_MS` overrides) that prints `FAIL ... in stage "<stage>"`, active handles, kills the cluster and exits 1; named stages (`RESTORE_CHECK_TRACE=1` prints them with timings); cleanup always attempts to end the pool, stop (else kill) the cluster and remove the backups. After the restore it runs F14 `worldCheck` and asserts total 3, loaded 3, failures 0.

## Results

- Four/five-way concurrent runs of the fixed test, 3 rounds x 5 (15 runs): 15 passed, 30-32 s each; 0 `postgres.exe` processes afterwards.
- `npm run test:restore`, 5 consecutive runs on the idle machine: exit 0 each, 18, 17, 19, 17, 17 s. PASS line now ends "world check loaded 3 of 3 restored saves with 0 failures". After the runs there were 0 `postgres.exe` processes (`Get-CimInstance`) and no `pg-test-*`/`backups-test-*` directories left.
- `npm run lint`, `npm run typecheck`, `npx vitest run tests/unit/backup.test.ts` (22 tests): pass. The full gate was not run here.

Not covered: the original >8 min no-output F14 run was not observed directly; the same signature (dead postmaster, orphan io_workers, test blocked in cleanup) was. Other tools that call `localDatabase().stop()` use the same fixed path.

## Independent review

A read-only data-safety review checked the `npm run play` shutdown order, embedded-postgres's internal state, and Linux SIGINT behaviour. It found no blocking issue.

Three findings were fixed before merge:
- `test:restore` now exits non-zero when the cluster cannot be stopped. Before, a regression of this hang could still end as a pass.
- The start-up failure path in `localDatabase` now uses the bounded stop instead of embedded-postgres's hard kill.
- A failure to remove the temporary directory no longer masks the stop error.

Known limit: if the watchdog fires while the cluster is still starting, it cannot kill a postmaster that is not yet tracked.
