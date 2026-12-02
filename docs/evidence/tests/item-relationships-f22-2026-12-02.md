# F22: item relationships and discoverability

December 2, 2026. Issue [#102](https://github.com/silveralcid/Idle-Buds/issues/102); branch `fnd/f22-item-relationships`. Initial base `d8027d6`, reconciled through F21 main `0ddd9e5`. Exact final publication and acceptance belong to the PR receipt.

## Implemented

The existing item index now includes every authored challenge item/gear grant and all three clan contribution uses. Tide Shell names Tide Leviathan's one-time first clear, Portal Compound names Bramble Warden's first clear, and Fiber names Bramble Bundle. Equipment also exposes its reusable equip requirement. Existing gathering, recipes, capture, food, breeding and upgrade links remain.

Sources distinguish repeatable gathering/production, chance/victory conditions, one-time earned rewards, repeat challenge clears and purchases. Challenge availability reuses authoritative eligibility and cooldowns; timestamp-zero first clears count. The item details receive real world data to explain actual store stock and player listing availability, including own/exhausted listings, affordability, storage and the marketplace unlock. Store purchases correctly have no marketplace unlock gate. A missing world snapshot does not promise available market supply.

The two Lab gear input probes explicitly retain their previous repeatable-production scope; one-time challenge grants are not treated as a guaranteed production input source. No gameplay values, grants, save fields or persistence behavior change.

## Verification checkpoint

- Focused relationship and existing goal tests: **53/53 passed**, repeated after independent review fixes. New fixtures independently cover six challenge grants, all three clan uses, gear requirements, changed canonical definitions, unknown/inherited IDs, first-clear zero, cooldowns, access and marketplace conditions.
- Lint and typecheck passed before the final inherited-key guards; final publication requires rerunning affected static checks.
- Initial browser run: **8/10 passed**. The two failures were the new test clicking a clan link hidden in the existing `More` disclosure. The test now opens that disclosure before asserting navigation. Runtime did not change to accommodate the test. Final browser acceptance remains pending at this checkpoint and must pass before merge.
- Independent review confirmed the live store/market contracts and identified inherited-key lookups in new gear/reward paths. Both now require `Object.hasOwn`; `__proto__` and `constructor` fixtures detect regressions.

## Remaining acceptance

Run item relationship and existing goal browser cases on the published head, inspect screenshots, rerun lint/typecheck and focused tests against the current integration base, then merge only that verified head. No human enjoyment or physical-device claim follows from these automated navigation checks.
