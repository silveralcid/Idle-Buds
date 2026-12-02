# F21 canonical content validation

**Issue:** [#101](https://github.com/silveralcid/Idle-Buds/issues/101). **Baseline:** `d8027d6`. **Implementation:** `690b16e`, merged forward with F20 before publication. Exact published-head verification is recorded in the PR.

The existing validator accepted each independently malformed baseline fixture: missing Pebbleback signature, unknown Pebbleback signature, and negative Trail Stew duration. All now fail with definition-specific findings. The valid catalog remains unchanged.

`CATALOG` now references existing abilities, challenges, clan goals, affinities and skill registries directly. `tools/lab/content.ts` checks required text, IDs, supported references and techniques/signatures, durations, quantities, gear requirements, encounters, rewards, upgrades, clan targets and reliably detectable static reachability. Malformed nested definitions produce findings rather than traversal exceptions. No additional schema representation, runtime dependency, save version, rule version or balance value was introduced.

Independent malformed fixtures preserve literal expected error codes and affected paths. Challenge grants revealed that an older negative recipe-cycle fixture had a real external source; removing that source from the fixture restores its intended closed-cycle premise without weakening its expectation. A separate positive example proves that a one-time grant can break a static material cycle.

## Executed implementation checks

- Focused content/alternate-catalog tests: **63/63 PASS**.
- `npm run lint`, `npm run typecheck`, `python3 tools/repo.py docs check`, `git diff --check`: **PASS**.
- `npm run lab:content`: **PASS**, zero findings, covering 23 items, 14 nodes, 22 recipes, 15 species, six signatures, three challenges and three clan goals.
- `npm run lab:smoke`: **4/4 scenarios, 34/34 assertions PASS**.

Root reviewed the validator, all changed registry references and negative fixtures before publishing. Broader exact-head checks are in the PR receipt. This packet changes authoring checks and exposes unchanged definitions; it does not change live game rules. Database/browser runs are not claimed for this packet.

## Limits

Static graphs do not establish feasible challenge victories, enough quantities, repeatable supply, numerical pacing or enjoyment. Declared duplicate IDs/array entries are detectable; JavaScript object keys overwritten before validation cannot be recovered and remain a source-level TypeScript concern. The alternate catalog qualifies its shared production fixture, not its deliberately omitted game-specific challenges/clans.
