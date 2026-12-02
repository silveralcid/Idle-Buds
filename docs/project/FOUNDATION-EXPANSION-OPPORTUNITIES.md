# Foundation expansion opportunities

**Status:** observed source assessment and proposed next packets, December 2, 2026. This is a decision aid for [F26, issue #106](https://github.com/silveralcid/Idle-Buds/issues/106), not an approved feature specification or a second backlog. The [Current Release](CURRENT-RELEASE.md), [authority](../design/AUTHORITY.md), [Bible](../design/design-bible.md), [Idea Incubator](../design/idea-incubator.md), [autonomous roadmap](AUTONOMOUS-ROADMAP.md), [master issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) and [decision tracker #45](https://github.com/silveralcid/Idle-Buds/issues/45) retain their existing ownership.

## Source and integration checkpoint

This assessment began after F20, then was reconciled against the integrated F21–F25 and F27 source. The integrated gameplay checkpoint is `067889211e7f8bdb1abcce51f83f843236d75827`. F26 closes the Lab contract, this assessment and the program receipt in [PR #118](https://github.com/silveralcid/Idle-Buds/pull/118). The [program receipt](../evidence/tests/foundation-expansion-f26-2026-12-02.md) records exact tested source, actual results and remaining human acceptance; live GitHub owns later status.

| Packet | Integrated PR | Capability included in this assessment |
|---|---|---|
| F21 | [#108](https://github.com/silveralcid/Idle-Buds/pull/108) | Existing catalog validation extended across signatures, consumables, challenges, rewards, requirements and clan definitions |
| F22 | [#110](https://github.com/silveralcid/Idle-Buds/pull/110) | Challenge rewards, clan uses and truthful purchase/source availability |
| F23 | [#111](https://github.com/silveralcid/Idle-Buds/pull/111) | Shared ownership/discovery predicates, Field Guide filters, challenge/collection goals |
| F24 | [#109](https://github.com/silveralcid/Idle-Buds/pull/109) | Three saved per-worker production plans through existing commands/scheduler |
| F25 | [#113](https://github.com/silveralcid/Idle-Buds/pull/113) | Eight derived collection/challenge milestones with fixed v1 completion conditions |
| F27 | [#119](https://github.com/silveralcid/Idle-Buds/pull/119) | Combined roster affinity, aptitude and live commitment filters |

Source owners checked include [catalog](../../src/data/catalog.ts), [item relationships](../../src/data/item-index.ts), [activities](../../src/game/activities.ts), [requirements](../../src/game/requirements.ts), [Bud comparison](../../src/game/compare.ts), [breeding](../../src/game/breeding.ts), [collection records](../../src/game/collection.ts), [statistics](../../src/ui/statistics-model.ts), [goals](../../src/ui/goals-model.ts), [preferences](../../src/ui/preferences.ts), [market views](../../src/ui/market-model.ts), [community transactions](../../server/social.ts), [challenge rules](../../src/game/challenges.ts), and [Lab contracts](../engineering/EXPERIMENT-LAB.md). New packet paths are named in the capability matrix where they were not present in the starting checkout.

## Foundation capability matrix

| System | Existing capability | Added by this program | Feature families enabled | Current limit | Highest-value next addition |
|---|---|---|---|---|---|
| Authority and saves | Authenticated Fastify commands, PostgreSQL player/world transactions, command receipts, additive migrations | F20 reconciles current owners; F24 uses existing receipt/validation paths | Reliable saved configurations and transactional features | No permission to infer owner saves, bypass protections or deploy publicly | Extend existing commands only for a selected concrete consumer |
| Production | Same online/offline advancement; Tender and Bud work; finite/continuous orders; five waiting orders; recoverable input/storage blocks; optional meal reserves | F24: three named plans, configured gathering/crafting intent, worker preflight, explicit replacement, atomic invalid rejection. Owners: `src/game/production-plans.ts`, `src/ui/production-plans.tsx` | Repeatable setups, material previews, order-specific worker comparison | One worker per plan, six configured orders maximum; no purchasing or workflow language | Transitive material preview for one finite target |
| Collection and capture | Durable species log; Field Guide; first-match capture rules; protection, release and condensation | F23 distinguishes currently owned, previously discovered and never recorded; accessible missing-species filters and guidance. F27 adds combined aptitude/commitment filters | Optional discovery routes and useful roster organization | Removed specimens predating discovery tracking remain unknown; availability does not guarantee a catch | Compare workers for the selected order; compatible-partner shortlist |
| Breeding and Bud comparison | Primary-parent species, compatibility/commitment preview, four IVs, actual combat/work comparison, base/enhanced inheritance odds | F23 keeps first-egg guidance; F25 counts known discoveries from hatching | Compatible partner selection and deliberate specialization | Random offspring outcomes; no exhaustive individual history | Filter compatible partners in the existing Nursery if player feedback warrants it |
| Guided progression | Opening guide, shared unlock/upgrade/technique requirements, optional next goals | F23 adds actionable challenge and collection candidates | Player-selected tracking and contextual preparation | Suggestions are a bounded shortlist, not quests or guaranteed victory | Pin selected existing goals or objectives |
| Persistent objectives | Species records, challenge first-clear records, known statistics | F25: first discovery, each fixed v1 zone roster, each challenge first clear, the fixed v1 challenge ladder. Owner: `src/ui/objectives-model.ts` | A small achievement collection based on reliable facts | No reward claims, invented dates, lifetime event replay or counters for unknown history | Reuse stable objective IDs in a tracked-goals view |
| Exploration and combat | Three zones; three authored multi-wave challenges; first/repeat rewards; formation/gear presets; immutable battle snapshots; async ranked | F22 exposes reward relationships; F23 explains current access/preparation; F25 gives completion targets | Further authored encounters and preparation views | Battle rules version 2; replay compatibility; C05 candidate remains unintegrated | Explain existing formation facts before adding strength recommendations |
| Equipment and mastery | Two gear slots, rolled bonuses/techniques, mastery odds, three saved formation/loadout presets | F21 checks authoring references; F22 completes gear reward sources | Exact owned-gear comparison and material wishlists | Mastery derives from skill level; no per-recipe lifetime mastery log | Compare candidate gear with the equipped slot using existing stat helpers |
| Economy | Finite store stock; player buy/sell orders; escrow; tax; current listing and material-price comparisons | F22 separates purchase, production, one-time and player-dependent sources | Optional watchlists and truthful current demand views | Current order book does not establish historical sales, future liquidity or acquisition time | Small presentation-only watchlist after the higher-ranked planning work |
| Community | Clan directory; cyclic evergreen goals; own recent contribution history and totals; friends/chat; async participation | F21 validates clan content; F22 connects contributed materials | Cooperative recognition based on existing clan stage | No approved role hierarchy, raids or shared reward engine; history UI is bounded | Improve directory/contribution discoverability only from an observed need |
| Player experience | Reorderable navigation, first-session guide, item routes, journal mute preferences, Statistics, keyboard/browser checks | F22/F23 connect existing views; F25 adds actionable milestone details | Catalog search, focused dashboard tracking and contextual help | Browser automation does not establish physical controller, phone or LAN usability | Pin a few goals within the existing Outpost |
| Content and feature verification | One canonical catalog; Vitest; real PostgreSQL tests; Playwright; deterministic Lab/MCP | F21 rejects independently malformed definitions; F26 reconciles execution-limit and assertion terminology | Safer additive definitions and bounded feature scenarios | Static reachability is not pacing, repeatable supply or fun; document checks are not gameplay tests | Maintain focused negative fixtures for each new content contract |

## Ranking method and scope labels

Ratings below are engineering judgments from current code, not measured player demand or delivery-time estimates. Prefer immediate player benefit, strong reuse, deterministic acceptance and no economy/save change. Break ties by smaller implementation and test surface, then lower maintenance. New schedulers, new history, new rewards and unvalidated balance assumptions rank below useful views of reliable state. Nothing here grants extra release content.

Assessment columns: **V/R** = player value / existing foundation reuse; **I/T** = implementation / testing complexity; **Save** = migration footprint/risk: `0` no persisted change, `UI` low-risk account-scoped presentation preference, `A` additive game-save contract with medium risk until defaults and old saves are tested, `DB` world/database work with high ownership/concurrency risk; **Author** = ongoing content-authoring burden; **B/H** = balance dependency / human-playtest dependency; **Chat/M** = Chat Mode feasibility / maintenance burden. `L`, `M`, `H` mean low, medium, high; `Y` means feasible with the required local/browser tools, not already tested. A save rating of `0` is not a waiver of regression testing. Delivered-only rows describe the existing storage surface, not a proposed migration.

Status meanings:

- **Delivered:** baseline or F20–F27 implementation within approved scope; verify the final receipt before starting more work. Reopen only a reproduced defect or explicitly recorded remaining acceptance.
- **Ready:** a bounded next packet is specified sufficiently to request explicit scope approval; not silently selected by this document.
- **Design:** specification direction is clear, but the named product/authority decision must be settled before implementation.
- **Human:** useful next evidence is human play, not another synthetic coefficient sweep.
- **Runtime:** acceptance needs a physical device/LAN or other environment not established by this Chat Mode program.
- **Defer:** weak immediate return, material new system or unapproved content expansion.
- **Reject duplicate:** reuse the named capability rather than build it again. This does not reject a later concrete improvement.

The owner's conditional authorization for small additive foundations remains in force. A Ready label does not demand repeated permission when a concrete packet already satisfies every condition in the Current Release. Establish that fit and executable acceptance first; seek explicit scope approval only when the proposal exceeds existing authorization or requires a consequential new decision.

### Production and automation

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| Reusable multi-worker setups | H/H | H/H | A | L | L/M | Y/H | Design: extend F24 only after defining conflict/replacement behavior across all workers; no independent scheduler |
| Production chain planning and recipe dependency previews | H/H | M/M | 0 | L | L/L | Y/L | Ready, rank 1: explain one finite target through existing recipes and sources; never execute the graph |
| Resource shortage forecasting | H/H | M/H | 0 | L | M/M | Y/M | Direct queue input shortfalls are delivered. Design for forecasts over time: shared inventory, blocks, randomness and offline timing prevent unconditional completion estimates |
| Production completion conditions | M/M | H/H | A | L | M/M | Y/H | Finite counts delivered. Defer inventory targets/conditional termination until one specific condition justifies new scheduler semantics |
| Batch production controls | H/H | L/M | 0 | L | L/L | Y/L | Delivered: finite crafting, reorder/remove queue and F24 configured quantities. Reject duplicate batch engine |
| Work assignment comparison | H/H | M/M | 0 | L | L/L | Y/L | Ready, rank 2: actual selected order across owned candidates; current two-Bud comparison already covers an automatically chosen unlocked order |
| Resource reserve preferences | M/H | M/H | A | L | M/M | Y/M | Meal reserve delivered. Design for general reserves: specify which input consumers obey them and how blocked work is presented |

### Creature collection

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| Advanced roster organization and role-based filters | H/H | L/M | 0 | L | L/L | Y/L | Delivered by F27 [#112](https://github.com/silveralcid/Idle-Buds/issues/112), [PR #119](https://github.com/silveralcid/Idle-Buds/pull/119): combined aptitude, protection and canonical commitment facts; no new roster entity |
| Favorites and protected Buds | M/H | L/M | UI | L | L/L | Y/L | Protection delivered. Reject duplicate safety flag; a separate cosmetic favorite needs an explicit purpose and semantics |
| Collection milestones | H/H | L/M | 0 | L | L/L | Y/L | Delivered by F25; derive from known permanent discovery, not current ownership |
| Breeding pair planning | M/H | M/M | 0 | L | L/M | Y/L | Eligibility/species preview and genetic comparison delivered. Ready for a compatible-partner shortlist, without guaranteed offspring scores |
| Genetic comparison | H/H | L/M | 0 | L | L/L | Y/L | Delivered: four IVs, traits, inheritance odds, combat/work values. Reject a second comparison model |
| Creature-specific progression histories | M/M | H/H | A | M | L/M | Y/H | Design: choose a concrete forward-recorded event; previous individual history cannot be recovered from a bounded journal |
| Formation composition guidance | H/H | M/H | 0 | M | H/H | Y/M | Human: show current signatures/techniques and commitments first; strength recommendations require C05-consistent evidence over the same owned assets |
| Additional creature roles | M/M | H/H | A | H | H/H | Y/H | Defer until a specific activity justifies the role; do not add new skill/role frameworks |

### Progression

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| Persistent objectives and achievement collections | H/H | L/M | 0 | L | L/L | Y/L | Initial collection/challenge family delivered. Ready for another family only when its authoritative facts are reliable; rewards require a separate decision |
| Unlock trees | M/H | M/M | 0 | L | L/M | Y/M | Ready as a read-only view of current requirements; do not invent new prerequisites or another unlock store |
| Mastery milestones | M/H | L/M | 0 | L | L/M | Y/L | Quality odds/breakpoints already displayed. Ready to guide toward those existing skill thresholds; no new mastery currency |
| Long-term player goals and user-selected tracking | H/H | L/M | UI | L | L/L | Y/L | Ready, next rank 3: pin existing stable objective/goal IDs in Outpost |
| Completion tracking | H/H | L/M | 0 | L | L/L | Y/L | Delivered: Statistics and F25. Keep authored-content progress separate from level-99 completion |
| Optional prestige | L/L | H/H | A | H | H/H | Y/H | Reject for this program: the approved progression direction excludes resets; a new proposal would need an explicit owner reversal |
| Progression beyond authored requirements | H/M | H/H | A | H | H/H | Y/H | Defer: requires content scope, meaningful rewards/unlocks and human pacing evidence; higher existing levels alone are not new gameplay |

### Exploration and PvE

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| Reusable challenge definitions | H/H | L/M | 0 | M | H/H | Y/L | Delivered definition shape, validator and rewards. Further authored challenges need content approval and combat acceptance |
| Encounter progression | H/H | M/H | A | H | H/H | Y/M | Existing zone access, wins and challenge clears delivered. Design for new encounter chains/difficulty tiers |
| Discovery objectives and zone completion | H/H | L/M | 0 | L | L/L | Y/L | Delivered by F23/F25 for existing species/zone rosters; discovery is known lifetime collection, not exploration-event history |
| Challenge prerequisites | M/H | M/H | A | M | M/H | Y/M | Current zone/formation/rest restrictions delivered. Design for explicit prior-challenge requirements; protect already-earned access |
| Repeatable objectives | M/H | M/H | A | M | H/H | Y/M | Evergreen clan contributions and repeat challenge rewards already exist. Design for another concrete family; reject a generic quest/reward engine |
| Expedition concepts | M/L | H/H | A | H | H/H | Y/H | Defer: new worker commitments, recovery, reward timing and content exceed the simple initial plan/objective foundations |
| Boss encounter preparation | H/H | M/M | 0 | M | H/H | Y/M | F23 access and authored preparation questions delivered. Human evidence needed before asserting recommended lineup strength |
| Rotating/configurable encounters | M/H | H/H | A | H | H/H | Y/H | Design: configurable definitions can reuse challenges; cadence, availability and replay identity need decisions. No missed-day penalties |

### Equipment and economy

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| Gear comparison and loadouts | H/H | M/M | 0 | L | L/M | Y/L | Loadouts delivered in formation presets. Ready, next rank 4, for exact comparison of an owned candidate with the equipped slot |
| Equipment wishlists | M/H | L/M | UI | L | L/L | Y/L | Ready after rank 1: bounded saved definition IDs and existing source/material views, never automatic purchases |
| Crafting material planning | H/H | M/M | 0 | L | L/L | Y/L | Same rank-1 consumer as recipe dependency preview; one implementation, not another planner |
| Market watchlists | M/H | L/M | UI | L | L/M | Y/L | Ready as current listing snapshots; no unattended trading, guaranteed availability or price prediction |
| Player shop preferences | M/H | L/M | UI | L | L/M | Y/L | Ready for filters/sort/default presentation. Automated pricing or sale rules need separate design |
| Item demand visibility | M/H | M/M | 0 | L | M/M | Y/M | Existing best-buy/sell data supports current open-order summaries. Design before claiming sales velocity or lifetime demand; those require additional records |
| Specialization support | M/H | M/H | A | M | H/H | Y/M | Aptitudes, skills, gear and mastery already support specialization. Human evidence before new bonuses or economy roles |
| Recurring optional consumption | H/H | M/H | A | H | H/H | Y/M | Capture kits, meals, tonic and clan contributions delivered. Defer new sinks until a specific approved economy need; no mandatory upkeep |

### Community

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| Clan contribution history | M/H | L/M | DB | L | L/L | Y/L | Delivered: contribution rows, own latest 20, current-stage and clan membership totals. Reject reconstruction from the player journal |
| Shared evergreen objectives | H/H | L/M | DB | M | M/M | Y/L | Delivered: three cyclic goals, permanent first-stage tax benefit, no deadlines. Reuse `clanGoal` |
| Member roles and permissions | M/M | H/H | DB | L | M/H | Y/H | Design: owner/moderator powers, succession and abuse handling need explicit decisions and authorization tests |
| Cooperative progression concepts | H/H | H/H | DB | H | H/H | Y/H | Existing goals delivered; defer raids/shared inventories or new rewards until one bounded cooperative loop is approved |
| Asynchronous participation | H/H | L/M | DB | L | L/M | Y/M | Delivered through clans, chat and ranked defense snapshots. No synchronous multiplayer project |
| Guild achievement concepts | M/H | M/M | 0 | L | L/M | Y/M | Ready for recognition derived from known clan stages, without reward claims; define whether display follows clan or member |
| Community discovery | M/H | M/M | 0 | L | L/M | Y/L | Directory already shows up to 50 clans. Ready for search/paging only if the actual directory needs it; no parallel community service |

### Player experience

| Candidate | V/R | I/T | Save | Author | B/H | Chat/M | Status and reason |
|---|---|---|---|---|---|---|---|
| First-session guidance | H/H | L/M | 0 | L | L/H | Y/L | Delivered opening guide; Human for actual first-session comprehension before adding more steps |
| Contextual tutorials | M/H | M/M | UI | M | L/H | Y/M | Ready for a specific observed misunderstanding using current requirements/help; reject a tutorial engine without that consumer |
| Searchable game encyclopedia | H/H | M/M | UI | L | L/M | Y/M | Ready after relationships settle: search canonical item/species/challenge names and navigate to existing views; no duplicated descriptions |
| Useful dashboard customization | H/H | M/M | UI | L | L/M | Y/M | Navigation ordering delivered; rank-3 tracking supplies a bounded Outpost consumer. Defer a generic widget framework |
| Configurable notifications | M/H | L/M | UI | L | L/M | Y/L | Journal-category muting delivered. Design new production alerts around observed transitions, without replaying old events or requiring attendance |
| Expanded statistics | M/H | M/M | A | L | L/M | Y/M | Known counters and completion delivered. Design only the specific new forward counter needed; mark older unknown totals explicitly |
| User-selected tracking goals | H/H | L/M | UI | L | L/L | Y/L | Rank 3, shared with progression; one implementation |
| Accessible, consistent navigation | H/H | M/H | UI | L | L/H | Y/M | Existing routes/focus/browser suites are reusable. Runtime/Human for real touch/controller/LAN acceptance not exercised here; do not call desktop automation that evidence |

## Content expansion: authoring versus cross-layer change

The current envelope remains **15 species, 3 zones, 4 affinities, 3 resource tiers, 7 production skills, 4 combat skills and level cap 99**. Larger historical release ambitions are not permission to increase these counts. Unchanged numeric rules are part of this assignment. Every proposed addition must first establish content scope and whether it preserves historical saves/replays.

"Mostly data" means the existing shape can represent the candidate. It still requires catalog validation, independent fixture expectations, item/goal navigation checks and relevant browser acceptance. It does not mean an arbitrary definition is safe to ship.

| Content addition | Existing reuse | Work beyond authoring | Main burden and next decision |
|---|---|---|---|
| Species using existing affinities/signatures | Species definitions, encounters, breeding groups, Field Guide, F21/F23 | Update encounter/discovery relationships and explicit authored-count expectations; review objective versioned roster conditions. New species IDs are additive; never repurpose old IDs | Mostly data plus content tests/UI; H authoring and combat/capture/breeding balance. Roster increase needs scope approval |
| Signature abilities | Six existing IDs and explicit deterministic battle resolution | Reusing a signature is data; new behavior changes ability types, resolver, replay/version contract, validator and combat tests | Cross-layer rules work; H balance/human dependency. No generic ability interpreter |
| Items/resources/consumables | Item records, recipe/node/reward references and F22 index | Existing item kinds are mostly data. New consumable effect/target requires rules, command validation, UI and save semantics | L-M engineering for existing shapes, M-H economy/authoring; additional items need bounded approval |
| Recipes | Inputs/output, skill/level/discovery gates, current queue | Validate reachability, quantities, item/gear references and blueprint source; test existing mastery/output behavior | Mostly data within existing output kinds; M economy/authoring. New recipe semantics are cross-layer |
| Gathering nodes | Skill/level/zone/duration/output definitions | Validate source coverage and current eligible workers; avoid redundant nodes without a distinct player choice | Mostly data; M resource-economy burden and current tier/zone limits apply |
| Skills | Shared skill XP and requirements | Explicit unions/lists, new-save defaults, migrations for existing saves, commands/eligibility, UI navigation, worker aptitudes and Lab policies | Cross-layer H implementation/test/authoring; eighth production skill is not authorized |
| Zones | Zone definitions and alternative access paths | Closed zone IDs, unlock state, encounters, progression fixtures, navigation, saved/replay references; preserve earned access | Cross-layer M-H, H content/balance/human; fourth zone needs new scope |
| Affinities | Four-type definitions and battle interaction rules | Closed types, matchup behavior, rosters, UI filters/marks, combat/replay tests | Cross-layer H balance/human; a new label is not a complete affinity design |
| Equipment within existing slots/tiers | Gear definitions, recipes, mastery, equip requirements | Validate techniques/references; source/index and rolled quality tests; do not reroll owned gear | Mostly data; M-H economy/combat burden. Extra recipes/options need content approval |
| Equipment slots or tiers | Current weapon/armor slot contract and three-tier progression | New slots change state/defaults, equip commands, formation presets, UI, combat snapshots and replay tests. New tiers affect requirements and progression content | Cross-layer H for slots; M-H for tiers. Neither is covered by adding a record alone |
| Challenges | Existing multi-wave definition, first/repeat rewards and records | Catalog/runtime/Browser tests; immutable replay coverage; review F25 all-challenges objective version when roster changes | Mostly data for current encounter shape, H combat/reward/human burden; new rewards/prerequisites need deliberate decisions |
| Progression milestones | F25 stable objective IDs, reliable discovery/clear facts, shared requirements | Another derived family can avoid persistence. New event counters or rewards require forward history or transactional claims, migration and retry tests | L-M for display-only known facts; H when introducing new advancement/economy. Never infer old achievements from inventory/journal |

F21 static reachability answers whether known acquisition paths exist. A one-time reward can seed a path without making it indefinitely farmable. It cannot prove sufficient supply, numeric pacing, strategy quality or enjoyable progression. Content expansion requiring those claims needs separately approved quantitative questions and human play evidence.

## Bounded proposal specifications and the selected extra

GitHub owns selection and acceptance. Four next-wave proposals were created and linked to the master: [F28 #114](https://github.com/silveralcid/Idle-Buds/issues/114), [F29 #115](https://github.com/silveralcid/Idle-Buds/issues/115), [F30 #116](https://github.com/silveralcid/Idle-Buds/issues/116) and [F31 #117](https://github.com/silveralcid/Idle-Buds/issues/117). These are implementation-ready proposals, not work already selected or delivered. Reuse those issues instead of creating duplicates. The smaller roster-filter proposal became the selected conditional F27 and is integrated; its retained specification below explains that decision. Each proposal preserves current rules, prices, content counts, accounts and progress.

### Next rank 1 — F28 #114: Preview materials for one finite production target

**Player benefit:** understand the missing upstream materials before configuring or applying production. **Consumer:** one selected finite recipe order, including a crafting order inspected inside an F24 plan. The existing queue already totals its direct inputs; this adds the bounded upstream explanation.

**Reuse:** `RECIPES`, `itemSources`, current inventory and requirement helpers; add a small pure view model in the existing UI area. Do not start work, reserve stock, purchase items or generate a new scheduler. Show alternative recipes/sources explicitly instead of silently choosing a strategy. Unknown/stochastic acquisition remains conditional; continuous orders have no finite total.

**Acceptance:** independent small-chain fixtures prove output rounding and shared-stock accounting without spending one unit twice; cycles terminate with a clear explanation; locked/blueprint paths stay identified; one-time challenge grants are never listed as repeat supply. Current inventory changes refresh the preview. Browser verifies recipe/plan entry, source navigation, narrow layout and absence of commands from viewing. Catalog validation remains unchanged for valid definitions.

**Limits:** no promised completion time, market-price optimization, multi-worker execution or automatic chain expansion into queues. Implementation M, tests M, no save migration. Additional use: equipment wishlist material preview.

### Next rank 2 — F29 #115: Compare workers for the actual selected production order

**Player benefit:** select an appropriate owned worker without manually comparing every pair. **Consumer:** the current production worker picker and F24 plan application. Existing `compareBuds` chooses an unlocked order for a skill; this view answers a specific order/plan choice.

**Reuse:** `activityDuration`, work requirements, commitment/aptitude helpers and F24 preflight. Show a bounded roster list with cycle duration and exact ineligibility reason. Keep selection explicit and preserve the existing confirmation/replacement flow. Production duration is not a forecast of shortages or full-storage completion.

**Acceptance:** equal conditions match the existing duration helper; an unowned ID, wrong aptitude, locked recipe, formation/breeding commitment and another Bud's occupied skill are correctly explained; changing the selected order/state updates the rows; viewing/sorting does not move workers. Unit tests use independently stated known outcomes, and browser verifies selected worker and failed application preserving current work. Existing command/receipt tests continue to own mutation safety.

**Limits:** no automatic assignment optimizer, asset shopping or new worker stats. Implementation M, tests M, no save migration. Additional use: compare candidates for a saved plan.

### Delivered F27 #112: Filter the owned roster by aptitude and commitment

**Player benefit:** find useful, free or protected Buds among a large collection. **Consumer:** existing Collection panel; F23 Field Guide filters remain species-discovery filters.

**Reuse:** `SPECIES.aptitudes`, existing commitment status and `bud.protected`, existing affinity/sort controls. Add one production-skill filter and one status filter, with truthful empty states. Protection remains safety behavior, not a newly inferred role or eligibility condition.

**Acceptance:** combine affinity, skill and status without losing held selection; formation, active production and breeding statuses reflect live shared rules; protected/free overlap has explicit semantics; sold/released Buds leave the owned list without changing permanent discovery. Browser covers clearing filters, empty results, compare selection and narrow layout. No filters issue a gameplay command.

**Limits:** no tags database, new favorites safety flag or per-Bud history. Implementation L, tests M, no game-save migration. Additional use: a concrete shortlist before comparison or Nursery selection.

### Next rank 3 — F30 #116: Pin existing goals and milestones in Outpost

**Player benefit:** keep a personally chosen long-term target visible while ready suggestions change. **Consumer:** existing Outpost and Statistics milestone links.

**Reuse:** F23 goal model, F25 versioned objective IDs, account-scoped UI preferences. Save a small bounded list of identifiers only; recompute progress/eligibility from current authoritative state. An unavailable or retired ID is explained or safely removed from presentation, not awarded completion. Pinning does not change goal rewards or progression.

**Acceptance:** fresh/malformed/older preferences fall back safely; accounts do not share pins; reload preserves a valid pin; duplicate pins do not duplicate cards; discovery/clear and prerequisite changes update displayed progress; an old/unknown objective ID does not crash or acquire a new meaning. Browser covers pin/unpin, direct navigation, reload and completion. Explain device-local storage consistently with current preferences.

**Limits:** no new quest engine, manual progress, claim state or mandatory daily tasks. Implementation L, tests M, UI preference only. Additional use: a future known mastery target without another dashboard system.

### Next rank 4 — F31 #117: Compare owned equipment with the equipped slot

**Player benefit:** understand an existing gear choice before applying it. **Consumer:** Formation equipment selector. Formation presets already provide reusable loadouts.

**Reuse:** equip requirements, actual gear instances, current Tender battle-stat helpers, weapon/armor technique descriptions. Present exact numeric differences and changed effects; distinguish legal equip from combat effectiveness. Show each slot independently and preserve current command validation.

**Acceptance:** same instance produces zero numeric change; unequipped baseline is correct; unmet levels remain visible; missing/sold/cross-account gear cannot become selected by stale UI; the preview does not mutate equipment or presets. Independent numeric fixtures and desktop/narrow browser selection verify the display. Historical replay fixtures remain untouched because no combat rule changes.

**Limits:** no universal "best" score, C05 stance adoption, new slots, rarity system or rerolls. Implementation M, tests M, no save migration. Additional use: an eventual wishlist compares an authored range without presenting it as an owned roll.

## Recommended sequence and remaining evidence

The mandatory foundations and the selected small roster addition are complete through the program receipt. F28 or F29 offers the largest next planning/choice benefit. F30 connects two completed foundations with little persistence risk. F31 follows when equipment choice is the observed friction. These proposals need explicit selection and a confirmed fit to current authorization; a proposal within all existing conditional limits does not require asking the owner to repeat permission. Multi-worker conflict semantics, new persistent history, broader content, rewards and balance changes still require their own decisions. Encyclopedia search and compatible-partner filtering are credible next alternatives, but the existing index and comparison already answer much of their initial need.

C05 remains a separate investigation with the accepted direction **stances over the same owned assets**. Preserve failed candidate evidence and its unintegrated status. This assessment does not justify another balance sweep, revive acquisition-budget targets or change game rules to improve a simulated policy.

The December 2 Chat Mode program found a usable Chromium alternative and real disposable PostgreSQL tests. Future sessions must inspect their own environment; a prior environment's success is not a new acceptance receipt. The combined candidate passed 88 ordinary browser cases; both existing LAN cases failed at this host’s unavailable interface-enumeration prerequisite. [QA #120](https://github.com/silveralcid/Idle-Buds/issues/120) owns execution on a capable host. Physical-device usability, actual home-LAN behavior and human judgments of pacing/fun remain separate. Run proportionate registered checks on the actual diff, and preserve blocked UI work in a draft rather than merge without required browser acceptance.

The [foundation continuation prompt](../prompts/foundation-expansion-continuation.md) resumes from the final repository receipt. Promote a selected proposal through the existing issue/design owners; do not turn this assessment into another completion tracker.
