# Finite material planning, F28

December 2, 2026. [Issue #114](https://github.com/silveralcid/Idle-Buds/issues/114), master [#6](https://github.com/silveralcid/Idle-Buds/issues/6). Local runtime candidate `de58b573fec8b51e950286aa2b6c46b09c583ad0`, based on `a38febe97f8c1374bb5311c998e8f04bac108a05`. The published PR records the exact remote head and tree equivalence; Git transport lacks push credentials, so the authorized connector publishes reviewed Git objects.

## Delivered behavior

Finite selected crafting orders and each order in a saved production plan expose direct ingredients, current stock, missing and upstream materials, whole-cycle rounding, shared surplus, explicit recipe alternatives, prerequisites and canonical source links. Locked recipes remain inspectable while production stays disabled. Continuous orders explicitly have no finite total. Gathering previews do not invent ingredient costs or guaranteed output. Existing output stock does not reduce a request for additional configured production cycles.

The pure model allocates stock once in authored input order. Each preview stands alone and never reserves, starts, buys or consumes anything. A cycle, unavailable recipe/reference, unresolved alternative or bounded traversal/unsafe quantity is explained. Conditional/one-time sources remain labeled through F22 and are never included as stock. A small optional catalog argument reuses `workRequirements` for independent alternate-catalog fixtures; default production behavior is unchanged.

## Fresh acceptance

Linux x64, Node 24.22.3, npm 11.19.1, Vitest 5.1.2, disposable real PostgreSQL 18.7, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Database/combined invocations use `VITEST_MAX_WORKERS=1`.

| Check | Actual result |
|---|---|
| Material, item-relationship, goals and production-plan units | **75/75 passed**, four files |
| `node tools/test.mjs browser material-plan.spec.ts production-plans.spec.ts item-relationships.spec.ts` | **12/12 passed**, six desktop/six narrow, including four new cases |
| Lint, typecheck and browser production build | Passed |
| Documentation links, strict budget, whitespace | Passed |
| Independent review | No blocking correctness findings; actual accounting, cycle/alternative behavior and both consumers reviewed |
| Narrow screenshot | Inspected; source links and controls wrap within viewport; overflow asserted in both projects |

Independent accounting: two Brood Tonics need two compounds and four Greens; one owned compound leaves one to craft, requiring a fifth Green. With two Greens owned, three remain to acquire. A synthetic two-output compound recipe supplies two independent branches with one batch. Other assertions cover changing stock, root output rounding, explicit alternatives, cycles, missing/prototype IDs, locked skill/blueprint paths, unsafe quantities and absence of speculative rewards. Source navigation, saved/continuous views and live inventory polling exercise real browser consumers while asserting zero gameplay commands and preserved inventory/activities/plans.

The first unit run passed 18 tests but TypeScript rejected an alternate-catalog test assigning through a readonly record; the fixture was changed to create a replacement recipes object. The subsequent 75-test/type/lint runs passed. No production rule or assertion was weakened.

## Limits and continuation

No save migration, content, balance, scheduler or rule-version change. Material accounting is a selected recipe plan, not a guaranteed executable schedule, global inventory reservation or completion forecast. Other workers can change stock after observation. Existing LAN interface enumeration remains blocked in #120; physical phone/controller/home-LAN and human usefulness are not claimed. The lane did not run the full application suite, restore or Lab; those belong to the combined program checkpoint. Continue F29 using the existing actual-order preflight and duration helpers after reconciling live main.
