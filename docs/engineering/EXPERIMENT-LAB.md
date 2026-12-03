# Experiment lab: CLI, API and MCP

**Owner:** local experiment entrypoints, replay evidence and agent access. [Game testing](../game/testing.md) owns which evidence supports a gameplay claim; [experiment policy](../experiments/README.md) owns hypotheses and adoption decisions.

The lab reuses `src/game/` and the existing authenticated player API. It runs synthetic fixtures without resetting normal accounts or exposing HTTP fixture/time controls. It needs the repository's pinned Node runtime and `npm ci`. MCP uses the official TypeScript SDK; no model subscription, API key, hosted service or paid model call is needed to run the CLI or qualify the protocol.

## Quick start

From the repository root:

```bash
npm run lab -- list
npm run lab -- smoke
npm run lab -- run production-recovery --seeds baseline --variant daily
npm run lab -- run production-recovery --seeds baseline --variant frequent
npm run lab -- report <run-id>
npm run lab -- compare <daily-run-id> <frequent-run-id>
npm run lab -- replay <run-id>
npm run lab -- content
```

`list` prints actual registered scenarios, variants, limits and seed sets. Use `smoke` for a small qualification. `baseline` and `holdout` are separate fixed seed sets. Changing policies can change the number/order of RNG draws, so common starting seeds do not guarantee corresponding random events.

Run output is concise JSON with artifact references. The default root is `.repo-local/lab/runs/`; `IDLE_BUDS_LAB_ARTIFACT_ROOT` changes the local destination. Each run is retained separately with its inputs, observations and outcomes. These files contain private synthetic starting states and RNG information; they are researcher evidence, not player observations. Keep raw files ignored by Git and record short findings under `docs/evidence/`.

Run limits can only be tightened:

```bash
npm run lab -- run action-sequences --max-actions 10
```

A stopped or incomplete run is not a pass. CLI exit codes are `0` for a passed run or matched replay, `1` for failed/incomplete results or a comparison with incompatible inputs, and `2` for an invalid invocation. Comparison displays evidence and does not automatically adopt a variant. `npm run lab -- help` documents the complete CLI.

## Scenarios

| Scenario | Question |
|---|---|
| `production-recovery` | Do independent Bud production chains recover from input blocks without management, and do explicit pause, production reserve boundaries and earned cycle time remain correct? |
| `inventory-recovery` | Does completed pending output retain its identity and arrive exactly once when capacity returns? |
| `activity-replacement` | Do valid and invalid replacements preserve the accepted activity and reward contracts? |
| `offline-return` | Does an absent player's allowance remain bounded, including background reconciliation and passive observations? |
| `first-bud-working` | Can normal resource acquisition, crafting and combat lead to an independently working first Bud? |
| `policy-progression` | What do casual, generalist, producer and battler policies accomplish under explicit schedules and budgets? |
| `action-sequences` | Do bounded seeded combinations preserve core activity and ownership invariants? |
| `queued-batch` | Do finite crafting orders complete in the arranged order with exact input conservation under single or frequent returns? |
| `meal-plan` | Does optional stocked meal renewal consume the planned meals, preserve the reserve and stop its bonus when supplies run out? |
| `fresh-journey` | From `createPlayer`, does a public-view player earn the first kit, Bud, worker, zones, gear, breeding and hatch with `frequent` (4 h) or `daily` returns? |
| `advancement-parity` | Do one-shot and partitioned background advancement agree under, over and with a renewing foreground return of the 24 h cap? |

`production-recovery/reserve-boundary` is a short synthetic correctness variant. It inspects the canonical three-Portal-Compound → one-Portal-Tuner queue when the intermediate floor is two, then exercises a finite Bud craft through a mid-cycle floor edit, earned hold, explicit pause, exact consumption boundary and zero-floor recovery. It compares complete states under one-shot and partitioned advancement, alongside independent expected inputs, output and XP. The inspected chain is not applied. The fixture's held materials and Crafting level eight are declared capabilities, not fresh-player progress or balance evidence. Scenario, fixture and policy versions are 2; the existing `daily`, `frequent` and `paused` behavior is unchanged.

```bash
npm run lab -- run production-recovery --seeds baseline --variant reserve-boundary
npm run lab -- replay <reserve-run-id>
```

The ordinary four-scenario `lab:smoke` command still uses default variants and does not exercise production floors. Report its baseline regression results separately from this explicit reserve run, PostgreSQL/browser acceptance and standalone accounting probes. Registered variants are also exercised by `tests/unit/lab-scenarios.test.ts`.

Tuning, selection and holdout: `baseline` is the declared tuning set; `holdout` is untouched until a candidate is selected.

```bash
npm run lab -- run fresh-journey --seeds baseline --variant daily   # tune on baseline
npm run lab -- select <baseline-run-id>   # records scenario, variant, versions, limits, source
npm run lab -- run fresh-journey --seeds holdout --variant daily    # refused without a matching selection; report separately
```

`fresh-journey` checks in every 30 s for 45 min, then makes 5-check-in visits every 4 h or 24 h up to 24 h. Milestones are observed at check-in granularity. Any source, version, variant or limit change needs a new selection.

Prepared fixtures are synthetic capabilities, not proof that a fresh player can afford the same roster or upgrades. Policies receive public state only. Scenario assertions can inspect the full synthetic state. Reported simulation time excludes human navigation, reading and decision time.

The initial production/policy horizon is bounded. Use observed runtime and a concrete remaining question before extending to long simulated periods. A higher raw output count does not establish a better experience, economy or balance.

## Local MCP setup

An MCP client should launch this command with the repository root as its working directory:

```bash
node --env-file-if-exists=.env tools/mcp.ts
```

Use `node` directly in the client configuration. An npm wrapper may print banners to stdout, which must contain only MCP protocol messages. Diagnostic output goes to stderr. The server uses local stdio; this does not publish an endpoint a remote chat service can reach.

Restart a persistent MCP process after changing runtime source or installing different dependencies. The runner records the source loaded at startup and refuses to attribute cached old modules to changed files. Journey scenarios currently allow 300 seconds of wall time; configure the host above that cap plus startup/report overhead, for example 330 seconds. This is a host safety bound, not a pacing target. Cancellation is cooperative between synchronous cases; wall-time checks also occur between engine steps.

The MCP wall-time parameter ceiling derives from the registered scenarios, currently 300,000 ms. Omitting the override or explicitly requesting 300,000 uses the same journey bound. The runner still rejects any override larger than the selected scenario's own cap: for example, `activity-replacement` remains limited to 60,000 ms. Protocol tests exercise both boundaries with a one-action journey budget; they do not claim that an exhausted run passed.

| Environment variable | Purpose |
|---|---|
| `IDLE_BUDS_MCP_PROFILE` | `all` (default), `lab`, or `player` |
| `IDLE_BUDS_API_URL` | Explicit existing game origin, for example `http://127.0.0.1:3000` |
| `IDLE_BUDS_USERNAME` / `IDLE_BUDS_PASSWORD` | Normal account credentials used by player tools |
| `IDLE_BUDS_SESSION` | Existing session credential as an alternative to username/password |
| `IDLE_BUDS_LAB_ARTIFACT_ROOT` | Optional local report directory |

Keep credentials in the ignored `.env` file or the MCP client's private environment settings. An unconfigured player connection is reported as unavailable; it does not prevent local lab operations. Point the client at an existing test world with a test account. `npm run playtest` provides the documented synthetic accounts in the isolated playtest database; normal `play`/`play:lan` preserve your persistent world.

Use the `player` profile for an agent being evaluated as a player. Use `lab` or `all` for a researcher. Profiles determine exposed tools and are not an operating-system sandbox for an agent that independently has shell access.

| Tool | Contract |
|---|---|
| `player_observe` | Normal public player/world observations. Reading player state is an actual foreground check-in. |
| `player_act` | Existing typed commands through the authoritative HTTP API, with a stable command UUID. |
| `lab_run` | Registered synthetic scenario, registered seed set, optional supported variant and stricter limits. |
| `lab_report` | Structured summary, metrics, failures or manifest for a retained run. |
| `lab_replay` | Reproduce a retained run and identify divergence or incompatible source. |

The catalog resource advertises actual scenarios. There is no arbitrary URL, SQL, shell or player-state editor tool. Player commands continue through the normal origin/authentication/validation/transaction path. The MCP transport request ID is not the command UUID: retry the same command UUID and payload when completion is uncertain. A fresh UUID means a new action.

## Timing, comparison and replay

Passive lab inspection reads a cloned snapshot. It must not call `/api/state`, grant progress or renew an offline allowance. Scheduled player check-ins and explicit actions are separate from background reconciliation. This matches the distinction in `server/db.ts` between foreground activity and remote settlement.

Only the game clock is simulated. SQL session expiry, rate limits and network clocks retain their own behavior in integration checks. The lab does not make authentication randomness deterministic. Real database and HTTP tests qualify those boundaries separately.

Reports record source/content identity, fixture/policy/scenario versions, initial state, seed, ordered actions and clock changes. Replay checks compatible source and reports divergence rather than presenting changed rules as an identical reproduction. Incidental run IDs and wall-clock duration do not belong to normalized gameplay comparisons.

Material-graph validation checks references, numeric definitions, obtainable ingredients and prerequisite chains. Its scope explicitly excludes combat feasibility, actual progression costs, inventory management, fun and economic equilibrium. Cycles with an obtainable external input are valid. The retired Remote Relay remains excluded from active upgrade validation.

## Evidence and next experiments

### What journey results establish

Historical scenario version 2 `fresh-journey` assertions were one exact fresh-start check plus eight non-null milestone checks per seed. Five seeds therefore produced 45 **fresh-start and milestone-reachability assertions**. A historical 45/45 pass does not assert all numerical G01 pacing ranges. Dated reports retain their original wording and measured tables; interpret any shorthand such as "pacing assertions" using this contract.

Scenario version 3 preserves those nine checks and adds eight separately named `pacing-g01-*` checks per seed: first kit, catch, worker, Glassreach, Hollowtide, equipped gear, breeding start, and highest Tender level at exactly 24 hours. These use G01's declared inclusive ranges and distinct frequent/daily Hollowtide bounds; missing or nonfinite observations fail. There is no invented numeric hatch target. `pacing.g01.targetsMet` reports the numeric group separately from reachability's `goalReached`. A smoke seed proves only that seed, and adding assertions does not requalify an old report or authorize tuning.

The existing final visit ends at 24 hours and 2 minutes. `final.observedAtMs` identifies that time, while `at24h.maxTenderLevel` samples the existing 24-hour observation before the visit's actions. Existing `level.*` endpoint metrics remain unchanged. G01's separate 3–8-week eligible-time estimate is analytic and assumption-dependent, not a journey assertion: base gathering and winning-patrol XP rates exclude supply acquisition, failed combat and player decisions. It must not be described as a measured fastest complete strategy.

| Evidence | Required interpretation |
| --- | --- |
| Milestone reached | A non-null first observation by the scenario horizon. It can be late relative to a separate pacing target. |
| Numerical pacing acceptance | Name metric/unit, return variant, seed population, threshold, missing-value handling and aggregation. [G01's declared targets](../evidence/tests/pacing-g01-2026-11-30.md#declared-targets) require every seed, not an average. Missing observations cannot pass as zero. |
| Behavioral correctness | Independent expected effects, ordering and ownership checks in rules, database or browser tests; reachability alone is insufficient. |
| Policy performance | The particular public-view policy, source, seeds and schedule. Changing the instrument can change results without changing rules. |
| Human experience | Requires observed players; neither simulation throughput nor a successful journey proves comprehension, enjoyment or retention. |

`milestone.*Ms` is first observation time at a scripted check-in, not an exact event timestamp. `fishingBudXp` totals XP of Buds observed fishing, not XP earned solely from Fishing; `fishingBudCheckIns` counts assignment observations, not duration. `gear.craftedTier2plus` is a current-holdings estimate adjusted for selected rewards, not a lifetime craft counter. Current ownership, permanent discovery, sampled activity and durable history must remain distinct when building new objectives.

Keep consumed holdouts identified with the measured policy. A future selected experiment must declare a new unconsumed seed set before tuning and use that same identifier for selection, run and report. Existing `holdout-4` results are historical F18 evidence, not a fresh holdout for a new candidate. The December 2 foundation program does not authorize another balance sweep.

The legacy `npm run experiments` and `npm run experiments:world` entrypoints remain available. Their reports describe their specific synthetic policies. The world experiment uses real Fastify injection and PostgreSQL with prescribed trades; it is not a live network or endogenous market-demand model.

Use the lab for one question at a time: baseline, one meaningful alternative, declared measures and a stop condition. Keep per-seed failures and incomplete milestones visible. A successful automated run establishes the checked mechanics, not human enjoyment or retention.

Human phone/controller tasks and combat-comprehension sessions run alongside automation. Use the actual interface, give a goal without coaching, record assistance and accidental actions, and retain the most consequential examples. Narrow viewport and synthetic gamepad checks do not qualify physical hardware.

There is no automatic balance change, model-driven merge, scheduled run or remote deployment. Deterministic regressions can gate changes; policy comparisons and AI interpretations provide evidence for a decision.
