# Current scope: autonomous gameplay buildout

## Authority and endpoint

Silver's November 30, 2026 instruction requests cleanup/reconciliation, a GitHub execution queue and hands-off Claude Cloud development with continuous integration and self-testing. [Authority](../design/AUTHORITY.md) records the instruction and its relationship to earlier approvals. The endpoint is a stronger, integrated local/private Idle Buds candidate with meaningful production, preparation, creature choice and repeatable challenges. Public launch is a separate decision.

The [autonomous roadmap](AUTONOMOUS-ROADMAP.md) owns ordered work and links to issue acceptance. [Issue #6](https://github.com/silveralcid/Idle-Buds/issues/6) is the live master tracker. The [Cloud prompt](../prompts/cloud-autonomous-build.md) owns execution mechanics. Historical MVP plans and the November 29 audit provide baseline/evidence, not a competing queue.

## Preserve the working game

Retain React/TypeScript/Vite, one Fastify authority, PostgreSQL and one deterministic rules path. Preserve accounts, earned progress, existing production/labor, catching, breeding, equipment, inventory, player trade/orders, clans/chat/friends and blind asynchronous ranked play. Online and offline progression must use the same rules; time and randomness remain server-owned. The normal fresh account flow must earn its first Bud rather than receive an unexplained fixture.

Keep 15 species, three zones, four affinities, three resource tiers, seven production skills, four Tender combat skills and level caps of 99. This iteration deepens the current ecosystem. It does not promise full level-99 content or either reference game's content volume.

## Selected outcomes and bounded implementation defaults

These are implementation choices for the owner's broad direction, subject to the linked issues' tests. They may be tuned reversibly with evidence inside this envelope; they are not individually owner-selected formulas or measured outcomes.

| Area | Deliverable and bound |
| --- | --- |
| Reliable autonomous delivery | Qualify existing verification commands, receipts, checkpoint and recovery in the actual execution environment. Reuse `tools/repo.py verify`, the typed Lab and current test stack. No new orchestration platform. |
| Measured progression | Add legal fresh-account and time-partition/holdout probes. Tune skill/Bud pacing and unlocks; preserve every earned level during versioned migration and remove unreachable cap behavior. First catch around five minutes and useful first loop around 10–15 minutes are targets to measure, not past passes. |
| Goals and navigation | Show the next useful unlock, requirements and item sources/uses, with navigation to actions. Derive these from existing content/rules. No parallel quest engine. |
| Idle production | Expose the existing multi-recipe queue through usable controls, pending/recovery states and offline parity. Add explicit opt-in stocked consumable renewal with a clear stop/limit. |
| Crafting and equipment | Expose/extend existing crafting mastery and an earned preparation arc within existing tiers. Initial additions are at most six recipes and six equipment options; reuse ordinary materials and existing variable equipment/maker marks. No forced durability or gear destruction. |
| Combat strategy | Qualify a provisional Tender/Bud balance and phase-order candidate, then add six original reusable triggered ability behaviors, formation presets and explained replays. Start from the November 29 reserve-Tender/first-strike/aura candidate, including provisional sequential exchange instead of the old simultaneous exchange; define initiative/ties and retain or adjust it based on legal gameplay and deterministic tests. No rule is accepted merely because a toy sweep improved. |
| PvE goals | Create a compact standard/elite/boss challenge ladder using the three existing zones/species, with readable preparation requirements and useful original rewards. No new zone, live raid or second battle engine. |
| Economy | Give existing outputs useful recurring voluntary demand through actual gameplay. Validate stock/flow and solo/new-player viability. Taxes, finite upgrades or simply slower production do not by themselves demonstrate a healthy sink. |
| Breeding and collection | Test legal parent acquisition, compatibility, time, incubation, capacity and enhancement cost. Fix misleading or ineffective enhancement behavior from those results. Persist discovery independently of current holdings; improve Bud comparison and role selection. |
| Asynchronous community | Qualify blind ranked play with small population and stable reward/replay behavior. Add evergreen repeatable clan contributions with carryover and no attendance-expiration penalty. No shop-draft replacement for owned Buds, synchronous PvP or forced daily chores. |
| Integrated acceptance | Exercise the full fresh/offline/progressed/two-account loop on the exact candidate source, inspect responsive layouts, report failures honestly and produce a short human/physical-device test packet. Human enjoyment remains unmeasured until observed. |
| Reuse proof | After integrated acceptance, exercise a tiny alternate original content fixture with the same rules/tests. Extract only demonstrated shared seams; no second game production, generic engine, plug-in platform or content editor. |

## Acceptance and continuous integration

Each issue needs a player-visible outcome (or a named feature that its enabling work unlocks), executable acceptance, relevant real database/browser tests and a concise evidence record. Inspect and reuse existing tests before adding missing behavioral coverage. Claims must identify source, environment, commands, results and coverage limits. Do not change expected values merely to make a failing test pass. A deterministic result can still have strategic depth; prove meaningful decisions through concrete team/loadout/policy comparisons.

One writer integrates at a time. Use an isolated branch and reviewable PR; merge scoped changes after relevant checks pass on the actual head and any affected integration base. Respect repository protections. GitHub Actions remains disabled; run the same appropriate commands locally, in Claude Cloud or on the authorized rig. Bounded failures get focused repair, then a visible blocker and the next independent task, not an infinite audit loop.

The previous Experience MVP behavior remains required: direct valid activity replacement, independent one-Bud-per-production-skill work, recoverable shared storage, responsive compact navigation, accurate save acknowledgement and authoritative combat playback that cannot change rewards. Versioned migrations preserve progress, pending items and ownership exactly once. Existing accounts must not be reset to make a new feature convenient.

## Boundaries and completion

The intended weekly allocation is approximately 50% of Claude's subscription allowance, with a practical 45-point work allowance and five-point finish/checkpoint reserve. These are policy targets, not a native per-project quota. Use observed account usage only when actually available; never convert an API-dollar estimate into a subscription percentage. The Cloud prompt defines conservative behavior when telemetry is unavailable.

Do not add monetization, paid services, hosted deployment, extra species/zones/tiers, live PvP, raids/wars, a native shell, microservices, Redis, ECS, a generic engine or copied reference-game code/data/art. Changes outside this selected envelope require a specific new owner decision; keep that question from blocking independent accepted work. Small supporting subissues may be captured within accepted scope.

The initial MVP and Experience MVP were authorized November 26. Evidence remains in the [original report](../evidence/mvp-implementation-2026-11-26.md), [Experience report](../evidence/experience-mvp-2026-11-26.md) and [completed execution plan](../plans/completed/experience-mvp.md). The November 30 autonomous continuation's combined candidate is qualified in the [Q01 candidate record](../evidence/tests/candidate-q01-2026-12-01.md). It covers what shipped, how it was verified, the [physical-play packet](../evidence/manual-qa/physical-play-packet-2026-12-01.md) (not yet observed) and remaining limits. Read current integration status from GitHub rather than inferring it from historical reports. A completed queue means an engineering-qualified local/private candidate, not proven retention, physical-device approval, public deployment or commercial success.
