# F20 reconciliation and verification environment

**Date:** December 2, 2026. **Issue:** [#100](https://github.com/silveralcid/Idle-Buds/issues/100). **Starting main:** `d8027d6ef81e2ddf9c937e260c6ad49b0c651a4e`.

## Reconciliation

The live base matches the December 2 audit; PR #99 is integrated, no PR was open at inspection, and only #6/#45 were open before this program created F20–F26. Existing branches are preserved. F18/F19 are complete. The C05 stance branches contain failed, unintegrated candidates; the owner already delegated the same-owned-assets direction, and the retired acquisition-budget criteria are historical. No balance work was resumed.

Current owners now name save schema 4/battle rules 2 and the supported migration chain, December 2 scope, completed milestones, current account routes, actual inheritance semantics and F18/F19. Dated evidence remains unchanged. Lab guidance distinguishes reachability assertions from numerical pacing and identifies the remaining 120-second MCP override mismatch for F26. The [active plan](../../plans/active/foundation-expansion-2026-12-02.md) owns sequencing; linked issues own acceptance.

## Linux helper regression

Baseline `python3 tools/repo.py check --tests` reproduced **78/79**, failing `test_windows_resolves_bare_command_through_pathext`. The fixture changed `os.name` to Windows but retained POSIX path parsing; the absolute Windows Python path was incorrectly routed through the mocked PATH resolver.

Only `tools/tests/test_repo_tool.py` changes: mock `ntpath` alongside the platform name. Existing expected executable paths remain independent literals. An added `which.assert_called_once_with('npm')` after the absolute-path check proves that absolute paths bypass PATH lookup. Production helper code is unchanged. Focused regression **1/1 PASS**; helper suite **79/79 PASS**, including static repository checks. Final published-head receipts are recorded in the PR.

## Fresh environment findings

- Node **24.22.3** and npm **11.19.1**, matching the lockfile's supported range. `npm ci --ignore-scripts` installed the locked dependencies; the existing PostgreSQL runtime's link rehydration was sufficient.
- Real disposable **PostgreSQL 18.7** started, migrated, returned its version and shut down gracefully. This probe is not the complete integration suite.
- `/usr/bin/chromium` is a launcher with a missing underlying binary. A task-local `npm pack @sparticuz/chromium@158.0.0` supplied Chromium **158.0.8127.0** under ignored `.repo-local/browser-package/`. Package integrity: `sha512-Rm/Jg2u7SVYAz/GTqAg4IqGoa1VDZEuqW8OPIe92T/vUa32r+Y5nIM7MnkFIXmjkBBEj/4OezoUnU+rsLxYz/g==`.
- That binary launched using the existing Playwright defaults and passed a real button-click assertion. Set `PLAYWRIGHT_EXECUTABLE_PATH` to its extracted absolute path when running application acceptance. No tracked dependency, global installation, browser configuration or security policy changed. Application browser suites are separate receipts on each feature.
- Direct CLI push lacked GitHub credentials. The authorized GitHub connector published identical Git trees through normal branch/commit APIs. The exact published head is fetched and verified before PR merge; local staging commits are retained and no history is rewritten.

## Limits

F20 changes current documentation and one test fixture, not game runtime behavior. Its relevant gates are helper/docs/budget checks and diff review. Initial browser/database probes establish capability only. Historical unit/database/browser totals in older reports are not new receipts. No hosted Actions, deployment, owner saves, physical devices, human enjoyment or live LAN qualification were exercised by this packet.
