# Gameplay roadmap audit (2026-11-29)

Status: **historical measured planning input from PR #12, reconciled November 30, 2026.** No gameplay code changed in the audit. For current work, follow [Next milestone](../../project/NEXT-MILESTONE.md), [authority](../../design/AUTHORITY.md) and the [Current Release Specification](../../project/CURRENT-RELEASE.md). This document is evidence and proposal history, not the current execution queue.

The original recommendation was WP0, then WP2+WP2b → WP6 → WP1 → WP4. Historical **HOLD**, **owner decision**, ordering and approval language below records the November 29 proposal; current owner authorization and the current execution plan govern whether and how that work proceeds. This reconciliation corrects evidence limits and arithmetic without promoting proposals or rerunning experiments.

Original scope: identify the largest gameplay risks within the then-current private MVP, using existing content. Numeric retunes and combat-rule candidates below remain historical hypotheses with explicit validation needs, not automatically safe production patches.

Prior work consulted first (do not repeat it): the [high-ROI technical audit](../../evidence/audits/high-roi-audit-2026-11-26.md), which found no P0 issue in the reviewed paths and exercised tests and recommended no broad refactor. Its bounded observations are not comprehensive security or integrity certification. Also consulted: the [MVP implementation report](../../evidence/mvp-implementation-2026-11-26.md) (balance baselines), the [experience report](../../evidence/experience-mvp-2026-11-26.md) and the [Miyu handoff](../../project/MIYU-HANDOFF.md). This audit is **gameplay-design**; it does not re-audit engineering.

## Where Idle Buds stands (one paragraph)

The local/private MVP candidate has implemented systems and recorded verification with stated limits: 11 skills, 15 species, 3 zones, crafting, catching, breeding, market, social and async ranked. The owner played the earlier candidate before authorizing the Experience MVP, as recorded in [authority](../../design/AUTHORITY.md). A structured acceptance session for the latest candidate, physical-device qualification and the proposed cohort are **not established by this audit**. The earlier claim that nobody had played the game was incorrect. The rules are small and readable: `src/game/` is about 1,500 lines and `src/data/catalog.ts` about 200. Tuning is therefore cheap. The biggest risks to fun are **design and tuning, not code**. The measured problems:
- The scripted zone-and-species collection journey completes in about 1.5–1.7 simulated active hours (G8).
- One idle day maxes a skill (G13).
- The sampled combat outcomes are seed-independent and favor concentrated strength over formation width (G1, G3).
- PvE never scales (G9).
- Coins have nothing to buy (G11).
- Clans are a one-shot (G12).
- Guidance ends after onboarding (G10).

Many candidates involve small **data and constant changes**, and measured scratch prototypes exist for WP1, WP2, WP2b and WP3. Small diffs do not establish low regression risk: the level-preserving migration was not prototyped, combined variants were not fully isolated, and the Node-22 runs include failed assertions and blocked LAN coverage. Reuse these findings for bounded supported-runtime experiments and implementation under the current plan. A longer timer or more randomness is not itself evidence of a better game.

## Verified findings (repository evidence)

**G1. Sampled combat outcomes are seed-independent, with simultaneous-knockout draws.** [`battle.ts`](../../../src/game/battle.ts) resolves a frontline-vs-frontline duel. The damage formula is `attack + strike − target.shield`. The only randomness is which side hits first in a round, and that is **cosmetic**. Both frontliners always deal damage before defeats are checked, so the winner is a pure function of the two teams; the [combat sweep](../../evidence/combat-variant-sweep-2026-11-29.md) measured 0% seed-dependence and 21% simultaneous-KO draws inside the ranked band. The recorded baselines show the effect. Style pairings go 100/0/0 on every seed. A Bud-led team **one strength point** below its opponent loses 100/100 seeds. All 3,300 retest battles had zero side-dependent winners ([implementation report, bounded retest](../../evidence/mvp-implementation-2026-11-26.md)). The sample raises a combat-choice concern, but deterministic outcomes alone do not prove absent counterplay or suspense. Formation order and techniques may affect the teams being compared. The fixed style fixtures are one-sided; the later sweep shows that those fixtures also compare geared Tenders with fresh Buds, so they are not a comprehensive verdict on three styles along real acquisition paths.

**G2. Affinity has almost no combat meaning.** Affinity only adds +1 to Mend when the next unit in line shares the affinity (`sameAffinity` in `battle.ts`). There are no matchups. The design bible approves four "portal affinities", yet affinity currently changes nothing a player would notice. It is mostly a capture-filter tag.

**G3. Sampled equal-strength matchups favor Tender concentration over Bud-heavy teams.** Tender attack is `4 + weapon(≤5) + floor(level/4)`, which reaches about 33 at level 99. Health is `16 + armor + floor(Vitality/2)`. Bud attack is `species(2–5) + IV/5 + level/10 + trait`, which tops out around 17, and Bud health tops out around 40 (`budCombatStats`). The Tender always fights last (`[...buds, commander]`), so the Tender's stats dominate the outcome. The measured mechanism is **concentration**. At equal ranked strength, the smaller formation wins 84% and a Tender-heavy team beats a Bud-heavy team about 90% of the time ([combat sweep](../../evidence/combat-variant-sweep-2026-11-29.md)). These are generated pairs matched by a linear strength proxy, not controlled tests of adding a Bud to the same player or equal acquisition effort. The finding motivates testing whether creature investment pays off along legal progression paths; it does not establish universal Bud irrelevance or a measured worsening trend over real play.

**G4. Progression gates run out within minutes; levels 6–99 unlock nothing.** All node, recipe and zone requirements are at level ≤5 ([`catalog.ts`](../../../src/data/catalog.ts)). The XP thresholds are `8·(L−1)·L` for the Tender and `10·(L−1)·L` for Buds. Level 5 takes 160 XP, or 20 base Earth gathers at 5 s each, approximately 100 s. Hollowtide requires 10 wins **or** production level 5 once its previous zone is available. After roughly the first hour, a level up gives no new action, recipe, node or decision. Tender combat skills add +1 attack per 4 levels. Production levels add no speed or yield, and Bud level stops helping production at level 20 (U1). The bible approves level-99 tracks with "earlier content retains situational value", but there is currently nothing to pace *toward*.

**G5. Capture has almost no tension.** `captureChance = 90 − penalty + kitBonus + mastery(≤12)`, clamped to 5–98. Earth species land around 82–96% with a basic kit. Tide kits (+40) push nearly everything to the 98% cap. Higher kit tiers are mostly busywork, and rare species such as Beaconorb or Roothalo are not hard to keep once found. Rarity is only an encounter weight of 4%. This is fine for the five-minute first catch, but there is no mid- or late-game catching challenge.

**G6. Meaningful choices are few once the setup is done.** Storage is 24 slots plus 8 per upgrade, with unlimited stacks. The later casual-policy run used only 4 of 24 slots; historical quantity-limit observations must not be treated as current slot saturation. Three purchasable upgrades have maximum levels 2/2/3 and lifetime coin cost 240; the fourth catalog entry, Remote Relay, is retired and rejected by `buyUpgrade`. The idle loop amounts to "assign a Bud per skill and come back". Missing are:
- a goal ladder (what to want next),
- sinks that convert idle output into progress,
- trade-offs between Bud assignments.

The market works, but there is little reason to trade, because every material is self-gatherable and the NPC store loses 5 credits per round trip.

**G8. The zone-and-species journey completes in about 1.5–1.7 simulated active hours (measured).** A naive scripted player using the shipped rules, with no gear, formation, breeding or market, behaves as follows ([probe evidence](../../evidence/content-longevity-probe-2026-11-29.md)):
- first catch at 2:00;
- Glassreach unlocked at 2:30;
- Hollowtide unlocked at about 20 min;
- all 15 species caught in 1:30–1:42, across 3 seeds.

Zone access is an OR of "any production skill at level 3/5" or "N wins" (`unlockEligibleZones`), so mining alone opens every portal within minutes. The measured portal journey is short, and all node, recipe and zone gates have been passed at collection completion. Gear, breeding, market, social and ranked goals were not measured by this policy. This is a strong pacing concern, not proof that every game activity is exhausted or that extending the same journey will improve enjoyment.

**G9. PvE difficulty never scales.** Wild units are bare species base stats, with 1 unit in Earth and 2 in higher tiers (`wildUnit`/`completeEncounter` in `encounters.ts`). The Earth battler fixture won 7,200/7,200 battles, and the tested geared Earth/Glassreach cells were near-total wins. Those observations do not establish that every geared team is invulnerable in every zone. WP1 and WP2 together give PvE a reason to need a formation: optionally add zone-tier IVs/levels to wild units as a small numeric step after WP1.

**G10. Onboarding is guided, then guidance vanishes (browser-observed).** I drove a real Chromium session against the local `npm run playtest` server: the `fresh` and `alpha` fixture accounts at 1280×800.
- A fresh account lands on the Outpost with a clear four-step "First expedition" card (Gather Scrap → Craft a Capture Kit → Earn a Bud → Assign your Bud) and a single call-to-action button.
- Once the four steps are done, the card returns `null` (`src/ui/outpost.tsx:38`). The Outpost then shows only coins, Buds and zone access. Nothing tells the player what to want next.
- The data for goals already exists:
  - production screens show locked work with its requirement (`requirement: 'Mining Lv 10'` in `src/ui/production-model.ts:29`);
  - Collection shows "6/15 species owned" with a species catalog;
  - zone access has win and level requirements.
- These progress signals are scattered across screens, and with today's level-≤5 gates almost nothing is ever shown as locked.

**G11. Coins are a dead currency, so the market has little to price against.**

Faucets:
- **1 coin per Tender gather cycle** (`activities.ts:186`). At a 5 s cycle that is exactly the casual lab's 17,280 coins/day.
- 7×tier per PvE win (`encounters.ts:83`): the battler earned 50,400 in about a day.
- NPC buyback at 1–2 coins per unit, capped by stock.

Sinks, all of them:

| Sink | Size |
| --- | --- |
| Upgrades | **240 coins lifetime** (tool 15+30, worker 25+50, storage 20+40+60; remote relay retired) |
| NPC store | Only Scrap, Fiber and Copperfin, at 6–8 coins, restocking 1 unit per 5 min; every player can gather these themselves |
| Market | 5% sale tax |
| Clan goals | 40 units of one item per clan (`CLAN_GOAL`) |

Breeding, hatching, zone access and capture are free.

At the base 1-coin-per-5-second gathering rate, 240 coins takes 20 minutes, not the previously stated four minutes; actually purchasing upgrades also requires their materials and skill gates. The large daily faucet relative to finite upgrade costs motivates demand and sink experiments. It does not establish actual player market prices or the absence of all trading motives.

**G12. Cooperation is a one-shot.** The whole clan loop is a single shared goal of **40 Fiber** (`CLAN_GOAL`/`CLAN_ITEM` in `server/social.ts`), which takes about 200 s at the base 1-Fiber-per-5-second rate, before upgrades or additional workers. Completing it permanently lowers market tax from 5% to 3%. After that, clans have no shared objective. Ranked offers Elo rating plus a top-30 leaderboard, which matches the approved "prestige" direction. The approved design ("shared clan progression/bonuses; shared contribution goals") is met only in its minimum form, so multiplayer gives little reason to return together.

**G13. One offline day maxes a skill: the XP curve is too flat for an idle game (measured).** The shipped curve needs `8·(L−1)·L` XP, so level 99 is only **77,616 XP**. The lab's casual player, gathering Fiber while away, earned **138,240 Tender XP in one 24 h offline window** (8 XP per 5 s, about 1.6 XP/s), which is enough for level 99 after about 13.5 idle hours. Buds are similar: 97,020 XP for level 99, while casual Buds earned 331,948 in total.

This undercuts WP2 for idle players. Even level-22 gates fall within about 35 minutes of offline time. **The active journey is governed by gates (WP2); the idle journey is governed by this curve.** Both need fixing for the long tail. The bible approves a "hybrid XP curve", level-99 caps and independent pacing.

**G14. Brood Tonic slows the idealized greedy search for perfect IVs (measured genetics, not legal gameplay time).** A scratch probe ran the shipped `rollGenetics`, always selecting the two highest-IV-sum Spriglets, 200 runs each.

| Goal | Plain breeding | With Brood Tonic (`enhanced`) |
| --- | --- | --- |
| IV sum ≥ 36 of 40 | 34 eggs median (p90 76) | 60 eggs (p90 117) |
| Attack and Health both 10 | 72 eggs (p90 193) | 133 eggs (p90 384) |
| All four IVs 10 | 148 eggs (p90 330) | **230 eggs (p90 522)** |

The probe bypasses male/female eligibility, parent availability, inventory/egg limits, commands and incubation. Runtime breeding takes 90 s and incubation another 120 s, but the legal selection path and overlap were not modeled. The earlier conversion to a perfect Bud in 3.7 active hours is therefore unsupported.
- The Tonic raises inheritance from 40% to 45% per parent, reducing random rolls from 20% to 10%. This slows discovery of missing high IVs under the measured policy but can preserve already-good parental values. Its description is accurate; whether the gameplay tradeoff should change requires a legal breeding comparison.
- Current IV contributions are bounded: up to +2 attack, +3 health and a 200-per-mille work-efficiency term (`budCombatStats`, `efficiency`). Their actual value depends on combat and production breakpoints; the genetics probe does not measure the complete breeding loop's duration or payoff.

The reproducible probe is in the [longevity evidence](../../evidence/content-longevity-probe-2026-11-29.md#breeding-probe).

**G7. Strengths to preserve.**
- The first catch is fast: 29 s median simulated, inside the 5-minute target.
- Offline/online parity is exact.
- Battles replay deterministically.
- Data-driven content makes retuning a one-file change.
- The experiment lab (`npm run lab`, `npm run experiments`) can measure each change below without new infrastructure.

Do not rebuild any of these.

## Prioritized work packages

The following packages preserve the November 29 proposal and acceptance ideas. They have dependencies, especially progression/migration before dependent fixtures and combat before later PvE tuning. Current sequencing, approvals and exit criteria belong to the current execution plan. Reuse the existing lab and preserve versioned save/replay compatibility; do not treat a historical prototype table as a completed delivery gate.

### P0 — blocks meaningful playability evidence

**WP0. Proposed structured acceptance session for the latest candidate.** The earlier owner session already informed the Experience MVP. The historical audit proposed another fresh/progressed/two-account observation; this is a human-evidence recommendation, not a blanket block on current authorized autonomous work. Play fresh → progressed → two-account using `npm run play:lan` / `npm run playtest`. Log confusing, tedious and fun moments separately from defects in `docs/evidence/manual-qa/`. Spend 30–60 min. **Acceptance:** a dated session log that answers "when did it stop being interesting?" and "did combat or formation feel like a choice?" This gives a human verdict on G1–G6 and lets the agent drop any work package the owner does not feel. *Current authorization determines which reversible experiments and implementations may proceed without waiting for that session. A code revert alone does not reverse changed persistent XP or economy state; preservation needs explicit validation.*

### P1 — materially improves the core experience

The recommended order is WP2 + WP2b → WP6 → WP1 → WP4.

**WP2 (highest-value P1). Give levels 6–30 something to unlock (retune existing content only).** This addresses G4 and G8. Also tighten zone access: require the zone's *own-tier* production level, or raise the thresholds, so that a portal is a real milestone.
- *Proposal (recorded scratch prototype, not a qualified production patch):* use the level table and `git apply`-able diff in the [longevity probe evidence](../../evidence/content-longevity-probe-2026-11-29.md#wp2-prototype-requirement-respread-data-only). Tier-2 content moves to level 10 and tier-3 to 22. Gear is staggered at 2/3/8/12/25. Access becomes production 10 / 40 wins and production 22 / 250 wins. The OR rule and all items stay as they are.
  - Measured on that prototype: first catch 2 min (onboarding experiment unchanged), Glassreach about 12 min, Hollowtide about 125 min, all 15 species 11.2–11.7 h.
  - Follow-up step: respread levels 30–99, for example by adding the existing per-level speed term (U1) so later levels still pay off.
- *Benefit:* a visible goal ladder, and the content journey grows about 7× without new content.
- *Complexity:* small. The data diff is 22 lines. On the combined WP2+WP2b+WP3 prototype, **exactly 6 tests** encode old thresholds: 5 unit and 1 integration, [listed in the evidence](../../evidence/content-longevity-probe-2026-11-29.md#test-impact-of-the-combined-prototype-wp2--wp3--wp2b). The recorded Node-22 results are 79/84 unit/tool, 19/20 integration and 20/22 browser cases; the two LAN cases failed with the documented environment limitation. This is not a green full suite or Node-24 qualification. *Risk:* fixtures assuming the old gates, and migrated v1 saves whose zones derive from XP. Keep access permanent per the bible.
- *Acceptance:*
  - The content-longevity probe shows all 15 species at ≥ 10 active hours and Hollowtide at ≥ 2 active hours. The prototype meets both; the owner confirms the targets.
  - Onboarding experiment first-catch p90 ≤ 5 min.
  - Existing saves keep unlocked zones.
  - Applicable checks pass on supported Node 24; report any environment-blocked LAN cases separately as unverified, not passing.
- *Validation:* the lab production scenarios at 1/7/30 days, plus the owner session.

**WP2b (P1, ships with or right after WP2). Hybrid XP curve (numeric; owner confirms target).** This addresses G13.
- Keep `8·(L−1)·L` up to level 10, so onboarding and the WP2 early gates are unchanged. Multiply by `g^(L−10)` above level 10.
- Hours at the observed idle Tender rate of about 1.6 XP/s:

  | Curve | L22 | L30 | L50 | L75 | L99 |
  | --- | --- | --- | --- | --- | --- |
  | Shipped | 0.6 h | 1.2 h | 3.4 h | 7.7 h | **13.5 h** |
  | g=1.05 | 1.2 h | 3.2 h | 24 h | 184 h | **~43 days** (5.97M XP) |
  | g=1.06 | 1.3 h | 3.9 h | 35 h | 340 h | ~100 days (13.9M XP) |
  | g=1.07 | 1.4 h | 4.7 h | 51 h | 627 h | ~231 days (32M XP) |

  Higher-tier nodes earn up to about 2.75 XP/s, so real times are shorter.
- **Recommend g=1.05 as the provisional baseline.** It gives about a day per 50 levels early and a multi-week tail per skill, across 11 skills. Use the same `g` for the Bud track (`factor 10`).
- *Files:*
  - `levelForTrack` in `src/game/progression.ts`, the single source; the UI uses `levelForXp`, with no duplicated formula found.
  - `MAX_XP` (currently 1,000,000, which clamps XP in `earnXp`, `activities.ts:174` and `encounters.ts:75`): raise it to at least the level-99 threshold. Keep safe integers.
  - The Bud production efficiency term `min(180, budLevel×9)` (`activities.ts:68`): rescale so it keeps rising past level 20 (U1), e.g. `min(300, level×3)`.
- *Risk — existing saves:* a steeper curve **lowers the displayed level** of accounts above level 10. The level-preserving migration was **not prototyped or tested** in this audit. Per the release spec ("retain existing accounts and earned upgrades"), add a save migration that raises each skill's XP to the new threshold of its current level, so no one loses levels. Zone access is already stored permanently.
- *Acceptance:*
  - Onboarding is unchanged.
  - The lab casual policy reaches about level 45–55 (not 99) after one day.
  - Migrated fixture accounts keep every displayed level.
  - The WP2 active probe still reaches Glassreach within 30 min.
- *Measured prototype:* in the [combined prototype](../../evidence/content-longevity-probe-2026-11-29.md#combined-prototype-wp2--wp3-penalties--wp2b-hybrid-curve-g--105), the casual day-1 level is 50 (was 99) with onboarding identical. Its active all-species journey is 20.9 h on two seeds, with **WP3 capture penalties also included**. WP2+WP2b alone was not measured at that exact value.
- *Validation:* `npm run lab -- run policy-progression` (all four policies, 24 h), the greedy probe and the migration tests.

**WP6 (P1, pairs with WP2). Evergreen "Next goals" card on the Outpost (UI only).** This addresses G10. When the First expedition completes, replace it with a card listing 3–4 nearest goals computed from existing data:
- the next portal: `wins x/40` or `best production level y/10` (from `ZONES[].access`);
- the closest locked node or recipe per skill, e.g. "Quartz — Mining Lv 10 (you: 7)";
- species owned per unlocked zone ("Glassreach 4/6");
- the next affordable upgrade.

Each entry gets one "Go to …" button, reusing the expedition card's markup and `href` pattern.
- *Files:* `src/ui/outpost.tsx` (plus a small pure selector, unit-tested). No server or rules change.
- *Benefit:* the player always has a next goal, and WP2's added levels become visible motivation rather than hidden numbers.
- *Complexity:* small (about half a day plus a browser test). *Risk:* minimal.
- *Acceptance:*
  - A progressed fixture account sees at least 2 goals.
  - Completing one goal replaces it with the next.
  - A browser test covers desktop and narrow viewports.
  - The fresh-account flow is unchanged.
- *Validation:* the existing e2e onboarding flow, plus the owner session question "did you always know what to do next?"

**WP1. Make combat a choice: three small resolver changes (owner decision).** This addresses G1, G2, G3 and G9. The [combat variant sweep](../../evidence/combat-variant-sweep-2026-11-29.md) measured each option against a clone that reproduces the shipped resolver on 300/300 battles.
- *Recommended package (revised after the corrected early-PvE check):*
  1. **First strike.** A frontliner knocked out by the first hit of a round does not counter. The existing coin flip becomes meaningful; this is a one-line change.
  2. **Tender as reserve.** When the formation has at least one Bud, the Tender still fights last but at **half attack and health**. The Tender also adds `floor(0.15 × Tender attack)` to every Bud. With an empty formation, the Tender fights at full stats as today, so the first catch is unchanged.
  3. **Affinity cycle ×1.5 damage** against the weak affinity. The order is Core > Surge > Bloom > Echo > Core, subject to owner choice. Apply it only to Bud and wild units.

  Measured in-band result:

  | Measure | Baseline | Package |
  | --- | --- | --- |
  | Draws | 21% | 0% |
  | Upsets | 7% | 18% (favourite still usually wins) |
  | Smaller formation wins at equal strength | 84% | 56% (near width-neutral) |
  | Bud-heavy beats Tender-heavy at equal strength | 10% | 51% (balanced) |
  | Lead affinity advantage | 49% | 57.6% |
  | Seed changes the winner | 0% | 36% of matchups |

  The reported corrected cells show Earth at 100% with 1–2 Buds and the geared Glassreach cells at 99.6–100%; the solo Tender is unchanged. This is sampled early-PvE evidence, not exhaustive safety or human acceptance.
- *Rejected:* fully removing the Tender from the line ("Tender commands"). It scored best on width (48%), but adding the first Bud then lost 20% of Earth patrols, which would teach players that Buds make them weaker. See the [corrected PvE check](../../evidence/combat-variant-sweep-2026-11-29.md#early-pve-risk-check-corrected).
- *Files:* `src/game/battle.ts` (about 25 lines), the `RULES_VERSION` bump in `limits.ts` (ranked defenses are stored per rules version), the `tools/experiments.ts` combat expectations and the battle tests. Battle playback UI may need a "commander aura" event line.
- *Intended benefit:* make formation width and creature investment more useful. The sample shows changed outcomes; increased strategy, readable choices and suspense remain hypotheses for actual progression paths and play feedback.
- *Complexity:* small (1–2 days with tests). *Risk:* replay compatibility needs the version gate. Wild PvE uses the same resolver, and wild teams reuse the `commander` slot for the target creature. Apply the reserve and aura rules only to Tender-led teams; the prototype checks `team.commander.id === 'tender'`, which `buildFormation` sets and wild teams do not. Re-run the onboarding experiment and the battler lab policy after implementing.
- *Recorded scratch prototype:* an 18-line `battle.ts` diff plus the `RULES_VERSION` bump is in the [evidence](../../evidence/combat-variant-sweep-2026-11-29.md#wp1-prototype-in-the-real-resolver). It has 3,000/3,000 parity with the measured clone. Onboarding is identical, and ranked coverage draws fall from 19 to 0. The recorded Node-22 run passed integration and non-LAN browser cases, while **4 unit tests failed** assertions for replaced shared-defeat/commander semantics and 2 LAN cases failed with the environment limitation. Behavior review, appropriate assertion updates, supported-runtime qualification and compatibility checks remain outstanding.
- *Acceptance (revised):*
  - The random-pair sweep metrics on the implementation match the evidence table: in-band draws 0%, upsets 15–22%, Bud-heavy 45–60%, affinity edge 55–60%.
  - Onboarding is unchanged.
  - Old match replays still load, since they are stored results.
  - Ranked defenses republish under the new rules version.
  - The shipped fixed style fixtures stay one-sided (a +5 geared Tender vs three level-1 Buds). Do **not** tune to them; ask the owner whether a geared veteran should beat fresh Buds.
- *Validation:* the experiments above, then a short owner session watching 5 battles: "could I predict and influence this?"
- *Not recommended:* a strength-proxy change. The current linear proxy stays about as predictive under the package (81% vs 82% for `Σ atk×hp`).

**WP4 (P1, promoted by G11). Give coins a purpose: cut the gather faucet, scale existing sinks (owner decision on option mix).** This addresses G6 and G11. Smallest measurable package, using existing systems only:
1. **Faucet candidate:** compare reductions to the 1-coin-per-Tender-gather payout (`activities.ts:186`) while preserving idle-only access to useful upgrades. Existing alternatives include PvE wins, NPC buyback and player sales; removing the gather payout was not validated.
2. **Sinks:** make upgrade costs geometric rather than linear (`coins × 3^level` instead of `× (level+1)` in `commands.ts` `buyUpgrade`). Optionally add a per-tier breeding fee for *enhanced* breeding only, which keeps the bible's "time-only baseline".
3. **Measure before applying the package:** run the lab `economy` and `policy-progression` scenarios (all four policies) and compare day-1/day-7 coin balances, achievable upgrades and repeat demand.

**Arithmetic correction (2026-11-30):** geometric `base × 3^current` prices increase lifetime upgrade sinks only from 240 to **420 coins** (tools 60, worker 100, storage 260). The suggested 1 coin per 10 Tender cycles still yields **1,728 coins/day** at five-second cycles. Even with every upgrade unpurchased, this exceeds the proposed `2 × remaining upgrade cost` target of at most 840. That pair of changes does not meet its own target and is not a validated fix. Higher finite prices and lower income alone do not establish enduring demand or useful trade.

Changing upgrade *max levels* or adding store lines is a separate owner decision; prefer data-only steps first.
- *Intended benefit:* connect income to worthwhile purchases and trade. This must be measured; neither artificial scarcity nor the proposed arithmetic alone proves a useful economy.
- *Complexity:* small (constants plus test updates). *Risk:* the integrity tests in `tests/integration` that assume coin amounts; the onboarding upgrade flow (the worker upgrade needs 25 coins early). Keep it reachable within the first session by having PvE wins pay enough.
- *Acceptance:*
  - In the lab, casual-policy day-1 coins are ≤ 2× the remaining purchasable upgrade cost.
  - The battler is not more than 3× the casual policy's coins.
  - The first worker upgrade is still affordable within 15 active minutes.
  - All economy ledgers still reconcile (`npm run experiments:world`).
- *Caution:* the lab `casual` policy never battles, so removing the gather payout entirely would give it **0 coins**. Prefer a reduction (e.g. 1 coin per 10 Tender cycles) or a modest coin component on NPC buyback, so that idle-only players can still afford upgrades.
- *Validation:* the lab economy scenario, plus the two-account session question "did I ever want to trade?"

### P2 — worthwhile after P0/P1 evidence

**WP3 (demoted to P2 by measurement). Capture tension in the mid/late game (numeric).** This addresses G5.
- A scratch prototype on top of the WP2 respread raised only tier-2/3 and Rare `capturePenalty`. The changes were Shardram 18→30, Sparkshrew 20→32, Latticelark 24→36, Mirrorgill 25→38, Beaconorb/Roothalo 35/50→62, Breakwater 34→46, Voltrail 38→50, Kelpkeeper 36→48 and Chantfin 42→54. Earth was unchanged.
- At full mastery (+12), a Rare is 40% with a basic kit, 62% with prism and 80% with tide.
- The measured species journey barely moved: 11.2–11.8 h, against 11.2–11.7 h for WP2 alone, over 3 seeds. Kits are cheap to craft, and the binding constraint is the 4% Rare encounter weight, not capture odds. First catch is unchanged.
- **Conclusion:** WP3 adds moment-to-moment uncertainty and kit consumption (a small item sink that pairs with WP4), but it does not extend content. Apply it only if the owner session says catching feels flat.
- *Files:* `catalog.ts` penalties only. *Complexity:* tiny.

**WP5. Bud specialization depth.** After WP1, check whether aptitude plus IV gather/craft produce visible differences in the production UI ("this Bud is 30% faster"). If they don't, surface the existing efficiency number. This is UI only.

**WP7 (P2). Repeating clan goals (data plus a small server change).** This addresses G12.
- Make the clan goal repeat with escalating tiers, rotating through existing catalog items (tier-1 → tier-2 → tier-3 materials).
- Size each goal by member count (e.g. 40 × members × tier).
- Keep the existing tax bonus while the latest goal is complete within its period, or stack small existing-style bonuses.
- This doubles as a bulk-item sink for WP4. No new items, currencies or live features.
- *Files:* `server/social.ts`, the clan columns via a new forward migration if a goal index is needed, the community UI, and the integration tests.
- *Owner decision:* the bonus shape and the period (weekly vs continuous).
- *Acceptance:*
  - Two-account fixture clans complete goal 1 and see goal 2 with a different item.
  - Contributions stay atomic.
  - The existing tax discount behaviour is unchanged for completed clans.

**WP8 (P2). Wild PvE scaling, after WP1.** This addresses G9. Give wild units zone-tier stats using the existing Bud stat formula (e.g. level 10/25/45 and IV 5 for Earth, Glassreach and Hollowtide), and optionally a third unit in Hollowtide. Patrol choice and formation building then matter in PvE, not just in ranked.
- *Acceptance:* with the WP1 package, an appropriately leveled formation wins 80–95% in its tier zone and under 50% one tier up.
- *Files:* `wildUnit`/`completeEncounter` in `encounters.ts`, plus a `RULES_VERSION` bump if done separately from WP1.
- *Owner decision:* whether PvE should be able to fail at all in an idle game. Failure currently only costs time.

**WP9 (P2). Make breeding a long, rewarding project (owner decision).** This addresses G14.
- Smallest fix: change the Tonic from "more parent inheritance" to a **better random roll**, e.g. random IVs roll twice and keep the higher. A Tonic then accelerates improvement instead of slowing it.
- With WP1 in place, IVs matter more in combat. Consider widening the IV contribution so that a perfect Bud is a meaningful trophy, e.g. `attack + IV/4`, `health + IV/2`.
- *Files:* `rollGenetics`/`randomIv` in `breeding.ts`, the item description in `catalog.ts`, and the inheritance experiment in `tools/experiments.ts`.
- *Acceptance:* with the Tonic, median eggs to all-10 IVs is lower than without it, measured with the probe in G14. The inheritance experiment still shows parent-valued IVs as the majority.

### P3 — deliberately deferred (no evidence yet)

- New species, zones, tiers or skills. These are excluded by the release spec, and are not a cure for tuning problems.
- Live PvP, raids, wars, a content editor or a generic engine.
- Performance or receipt-retention work (see the technical audit's triggers).
- Any combat-system rewrite beyond WP1's ~30-line change.
- Monetization.

## Open questions (owner)

1. Should a geared veteran Tender with one Bud beat three fresh level-1 Buds? The shipped style fixtures assume no, and the measured rules (shipped and WP1) say yes. This decides whether gear bonuses need rescaling.
2. Affinity cycle order and magnitude (WP1). The prototype keeps the Tender affinity-neutral.
3. Does the Tender-as-reserve feel right (fights last at ½ stats, plus a 15% aura)? Fully removing the Tender was measured and rejected, because it weakens a player's first Bud formation.
4. Target pacing: active hours to see all species (prototype: about 11 h for WP2, about 21 h with WP2b), and idle days per skill to 99 (g=1.05: about 43 days).
5. Coins: should idle-only play earn coins? (WP4 caution.)

## Unfinished investigations

- **U1 (resolved):** the Tender's production level does **not** change cycle speed or yield. It only gates content and gives a ≤20% craft bonus roll (`activities.ts:199`). Bud speed is `ivs×20 + min(180, budLevel×9) + trait 100 + bond×40` per mille (`activities.ts:68`), so **Bud level stops helping production at level 20**. Levels 21–99 matter to neither production nor any unlock, which strengthens G4. WP2 should add a per-level speed/yield term, or raise the 180 cap, alongside the requirement respread.
- **U2 (partially resolved):** the lab *does* run on Node 22 in this container (`npm ci --engine-strict=false`; local evidence only). `node tools/experiments.ts` reproduced the onboarding baseline exactly: 29 s median, 58 s p90, 87 s max, 100/100 succeed. `npm run lab -- run policy-progression --seeds smoke` (casual policy: 3 actions, 2 daily check-ins) ended with:

  | Measure | Casual result |
  | --- | --- |
  | Crafted capture kits | 9,232 |
  | Gathered | 44,933 |
  | Coins earned | 17,280 |
  | Tender XP | 138,240 |
  | Bud XP | 331,948 |
  | Inventory slots used | 4 of 24 |
  | Catches / wins | 0 / 0 |

  For scale, all upgrades cost 15–45 coins, and level 99 needs 77,616 Tender XP or 97,020 Bud XP. **Idle output exceeds every sink by roughly three orders of magnitude within the first simulated days.** That is direct measured support for G4 and G6. A `battler` run (same command with `--variant battler`: 3 actions, 5 check-ins) had **7,200 battles with 7,200 wins (0 losses)**. At Earth's 12 s battle duration that implies about 24 simulated hours. The same run recorded 97 catches against the 100-Bud collection cap (`MAX_BUDS`), 50,400 coins and 9,130 spare kits. So in one idle day, PvE never fails and the collection fills; combat offers no challenge and catching has no scarcity. WP1–WP3 should use these two runs as the before baseline. Each policy's horizon is 24 h (casual: 2 daily check-ins; others: 5 check-ins at 6 h; `tools/lab/policies.ts`). The `generalist` and `producer` variants were not run; they gather only Earth resources and would add little.
- **U3 (partially resolved → G14):** the idealized genetics policy reaches perfect IVs after a median 148 generated offspring, or 230 with Tonic. Legal breeding time, eligibility and actual player payoff were not measured.
- **U4 (resolved):** ranked strength is `Σ(2·attack + health)` over the Buds plus the commander (`server/pvp.ts:23`). Matches come from a ±35% band (ratio 0.65; `pvp.ts:76`). Given G1, the stronger side in a pairing almost always wins, so ranked outcome is mostly decided at matchmaking. Strength ignores affinity and techniques. That is acceptable after WP1, because affinity then becomes the counterplay inside a band. WP1 does not need to change the proxy, but its acceptance test should check that an affinity-advantaged team inside the band can beat a ~10% stronger opponent.

## Environment notes for the next agent

The full local game runs in a root-only Linux container on Node 22 as follows:
1. `npm ci --engine-strict=false`. If scripts were skipped, run `npm rebuild @embedded-postgres/linux-x64` to create the native symlinks.
2. `useradd -m player`, then `chown -R player .repo-local`.
3. `su player -c 'node tools/play.mjs --fixtures'` (after `npm run build`).

Embedded PostgreSQL refuses root. Pure experiments and `npm run lab` run directly with `node`. Record such runs as Node-22 local evidence, not Node-24 qualification.

## Best immediate starting point

This was the November 29 recommendation; follow the current execution plan linked from [Next milestone](../../project/NEXT-MILESTONE.md) for work selection. Reuse the progression and goals evidence, implement a tested level-preserving migration, qualify on supported Node 24 and separate measured gameplay behavior from human enjoyment. Then evaluate the authorized combat and economy candidates with their stated limitations. Do not apply all scratch diffs as a prequalified bundle, treat old HOLD labels as fresh approvals, or restart the broad audit. Record exact source, variants, actual checks and remaining limits with each delivered increment.

## Checkpoint log

The commit history of PR #12 holds the detailed trail.
- C0–C4: initial source audit (G1–G7), lab baselines and the ranked band.
- C5–C7: content-longevity probe (G8) and the WP2 prototype.
- C8: browser walkthrough (G10, WP6).
- C9–C11: economy (G11, WP4), the WP3 negative result and clans (G12, WP7).
- C12–C15: idle XP curve (G13, WP2b), the combined prototype and its full test impact.
- C16–C17: corrected PvE check; WP1 revised and prototyped in the real resolver.
- C18: breeding (G14, WP9).
