# F25: durable collection and challenge milestones

December 2, 2026. Issue [#105](https://github.com/silveralcid/Idle-Buds/issues/105), branch `fnd/f25-objectives`. Initial implementation `a242143`, browser locator correction `95936a5`, fixed v1 criteria `679df29`; reconciled onto F23 main `c7ed09e`. The PR receipt owns exact published-head acceptance.

## Player benefit and authoritative progress

Statistics now displays eight optional milestones: first species, three initial zone collections, the three initial challenge first clears, and completion of that challenge ladder. Each card shows progress, missing targets, preparation requirements and existing Collection/Combat links. The source is the permanent species log with known owned specimens as fallback, and challenge first-clear records. Timestamp zero is valid. No journal scan, current-inventory inference, claim, reward, new counter, completion timestamp or save field is added.

Current-owned and lifetime discovery use F23's shared semantics through the existing Statistics model. Earlier removed species absent from pretracking saves remain explicitly unknown. Ordinary challenge rewards still use their existing authoritative command and retry model.

## Fixed versioned conditions

Independent review found that deriving a v1 objective's target list from a future expanded catalog could undo completion under the same ID. An independently constructed in-memory expansion reproduced 5/5 complete becoming 5/6. V1 now owns fixed species/challenge target IDs; names and preparation still come from the canonical definitions. The new negative regression failed before the fix and passes afterward. Future content can add a new objective version without changing earned v1 criteria.

## Executed lane evidence

- Final objective and Statistics units: **13/13 passed**, including deterministic read-only projection, migrated unknown history, sold/released specimens, first-clear zero, later defeats, canonical references and future catalog expansion.
- Initial implementation browser plus existing Statistics: **4/4 passed** at desktop/narrow with real disposable PostgreSQL 18.7 and Chromium 158. One initial pair of failures was an ambiguous Inspect locator; the exact accessible control fixed the test without changing runtime behavior.
- Browser flow hatches the missing Whispermoth through Nursery, observes completion, releases it through Collection, reloads, clears Bramble Warden through Combat, reloads again, and verifies preserved records with no duplicate inventory/gear/journal effects.
- Lint, typecheck, static documentation, migration snapshot and whitespace checks passed after fixed criteria. No browser rerun occurred in the hardening lane; final combined-head browser acceptance is required before merge.

The fixed release has eight milestones without economic rewards. Their explanatory cards do not promise that every patrol is currently runnable or that an encounter/capture/victory is guaranteed; F23 actionable goals own readiness. Human usefulness and physical-device acceptance remain separate from automated behavior.
