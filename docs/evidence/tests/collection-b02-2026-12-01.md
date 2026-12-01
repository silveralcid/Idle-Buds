# Evidence — Persistent species log and Bud comparison (B02) — 2026-12-01

**Status:** IMPLEMENTED and verified locally on the owner's Windows desktop. **Kind:** TEST. **Executor:** Claude desktop session (Opus integration owner; one Sonnet implementer in an isolated worktree; one independent review). **Issue:** [B02 #26](https://github.com/silveralcid/Idle-Buds/issues/26). **Base:** main after C04 (`6bae894`).

**References:**
- Melvor Idle's completion log: what you found stays found after you sell it.
- Pokédex conventions: eggs register when they hatch.
- Super Auto Pets' readable side-by-side unit stats.

## Player outcome and acceptance

Selling or releasing the last Bud of a species no longer erases the discovery. Players can also compare any two of their Buds side by side.

| Acceptance | Evidence |
| --- | --- |
| Catching and hatching update their categories exactly once | `tests/unit/collection.test.ts`:<br>- A wild capture adds exactly one `caught`. A found egg records nothing.<br>- Hatching adds exactly one `hatched`, for wild and bred eggs alike.<br>- Records are created once and only ever incremented.<br>- Recording happens after every random draw, so outcomes and offline determinism are unchanged.<br>- The independent review confirmed retries return stored receipts and failed commands roll back. |
| Trading or releasing the final specimen keeps the discovery | Unit: release keeps the record while the owned count drops. Integration on real PostgreSQL:<br>- After the seller's only Breakwater is sold, the seller's record stays.<br>- The buyer gets `received: 1`, and a retried fill command does not count it again.<br>- In the 100-buyer concurrent fill, at most one buyer gets a record. |
| Existing accounts migrate idempotently, keeping ownership and progress | Save v4: `migrateV3ToV4` seeds one zero-count `migrated` record per owned species and invents no other history. Database migration `005_species_log_v4` widens the saved-version check. Unit tests: everything except the log and version stays equal, re-running changes nothing, and v1 and v2 saves chain through. Integration: a v3 save stored in the database migrates on load. |
| Combat comparison uses the shared formulas; work comparison respects species aptitude and Tender access | `compareBuds` (`src/game/compare.ts`) reads `budCombatStats`, the species technique and the Bud's learned technique, and the signature ability. For a chosen skill it uses the best order with no unmet `workRequirements` and `activityDuration` per Bud. If nothing is open, it shows the first unmet requirement. The unit test checks each value against a direct call to the owning helper. |
| Blocked Buds are identified | The comparison shows each Bud's status: in formation, working (with the order), breeding, protected or free. The header counts Buds reserved in market listings and points to Market. |
| Breeding comparison shows known parents and odds without hidden egg outcomes | The comparison shows `breedingPreview`'s verdict verbatim, plus sex, trait and breeding group. Inheritance odds come from constants exported from `breeding.ts`, now used by `rollGenetics` too, so there is one source. For example: 40 % from each parent and 20 % random 0–10, or 45/45/10 with a Brood Tonic. `eggGenetics` is never read, and the public view still excludes it. |
| Desktop and narrow browser flow | `tests/e2e/collection.spec.ts` covers:<br>- An undiscovered species in the catalog, and the migrated-history note.<br>- Comparing two Buds in a dialog.<br>- Listing the only Breakwater on the market, then reloading: the species reads *Discovered · none owned*.<br>- No horizontal scroll and no page errors. |

## What changed

- `src/game/collection.ts`: `recordSpecies`, `noteOwnedSpecies` and `seedSpeciesLog`.
- `src/game/compare.ts`: `compareBuds` and `defaultCompareSkill`.
- Recording calls:
  - capture → `caught`;
  - `hatchEgg` → `hatched`;
  - market buyer fill → `received`;
  - the seller's own Bud returning on cancel → only notes an existing species, with no count.
- `SAVE_VERSION` 4. Migration `005_species_log_v4.cjs`.
- `tools/fixtures.ts`: fixture Buds are recorded as caught.
- Collection UI: a Compare action, a comparison dialog with a skill selector, and catalog states.
  - Catalog states are *Owned ×n*, *Discovered · none owned* and *Undiscovered*, with non-zero counts.
  - The header shows "X/15 species discovered · Y owned".

## Verification

Same desktop environment as [G02](goals-g02-2026-11-30.md). Results on the worktree after merging `main` and applying the review fixes:
- Unit: 294/294.
- Integration: 40/40, on real PostgreSQL 18.7.

The registered gate on the delivered head and the post-merge receipt are recorded in the pull request and the issue #6 checkpoint.

## Limits

- **Pre-upgrade history is unknown.** That includes Buds sold or released before save v4, and eggs.
- **Pre-upgrade listings:**
  - If a Bud listed before the upgrade is cancelled, its species is noted when the Bud returns.
  - If such a listing sells, the seller gets no record.
- **The "New species" capture filter** still means "not currently owned", not "undiscovered".
- **Owned count is derived, not stored.** It comes from `state.buds`, so the log never stores ownership.
