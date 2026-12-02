# Assets, data and save integrity

**Owner:** game-specific handling of production assets, content and durable player state. This is engineering guidance, not approval of a save format, asset style, retention policy or gameplay system. See [source adaptation](../migration/game-standards.md) and [general security](../engineering/SECURITY.md).

## Asset and content ownership

Keep approved production assets separate from research, reverse-engineered material and historical prototypes. The application build must consume only intended runtime files. A copied research file, public repository or possessed archive is not evidence of distribution rights.

Before introducing an asset into a shipping path, record its source, creator when known, license/permission, required notice, modifications and production-use status in the existing asset inventory. Preserve applicable notices with the distributed package. For generated work, retain sufficient generation/source information to review rights and avoid misrepresenting provenance. Unknown rights mean reference-only until resolved; do not copy reference-game art or code into runtime to fill a placeholder.

Use stable content IDs and simple project-relative asset paths. Keep editable source material distinguishable from optimized runtime exports when both exist. Validate missing references and load failures in the real packaged application. Measure bundle impact before adding compression, atlases or a more elaborate loading pipeline. No external asset service or generator is required merely to establish these conventions.

### Current runtime asset inventory

| Asset | Source and creator | Rights and shipped notices | Production use |
| --- | --- | --- | --- |
| Archivo Variable 5.3.0 | `@fontsource-variable/archivo`; Archivo Project Authors | Unmodified Fontsource package, SIL OFL 1.1; full notice in [`src/assets/font-licenses.txt`](../../src/assets/font-licenses.txt), bundled and linked from Settings | Body/interface typography; self-hosted font files |
| Dela Gothic One 5.3.0 | `@fontsource/dela-gothic-one`; Dela Gothic Project Authors | Unmodified Fontsource package, SIL OFL 1.1; same bundled notice | Display typography; self-hosted Latin font |
| Item and Bud interface drawings | Original source-authored SVG in [`production-elements.tsx`](../../src/ui/production-elements.tsx) and [`battle-replay.tsx`](../../src/ui/battle-replay.tsx), authored for the Experience MVP | Project source; no extracted or copied reference-game artwork | Functional provisional resource, equipment, Tender and Bud visuals |

The preserved H / Neon Frontier board supplies the selected palette and typography direction. Reference-game screenshots supply functional layout guidance. Their original art, logos, renderer and code remain outside the runtime build. Final species artwork and audio remain separate follow-up work.

## Current save boundaries

The owning contract is `src/game/types.ts`, with save version 4 and independent battle rules version 2 in `src/game/limits.ts`. `src/game/migrate.ts` preserves v1 assets through v2 shared storage/refunds, v3 earned progression/access and v4 collection discovery. V4 seeds only knowable currently owned species; already removed specimens do not acquire invented history. PostgreSQL validates and commits the migrated copy transactionally. Continue using stable IDs and data-only payloads; validate shape, supported versions, identifiers, finite values and relevant bounds before changing live state.

Version migrations deliberately. Test supported older saves and explicit handling of future/unsupported versions. Preserve recoverable data during migration; do not overwrite a user's only copy before a new payload is validated and persistence succeeds. Where transactions or atomic replacement are available, use them proportionally. Keep corrupt-save recovery and reset scope clear to the player.

Browser storage may fail, be denied or reach its quota. Expose the actual persistence result and a useful recovery path. Never report a save as successful because serialization alone succeeded. Whether session-only continuation, export/import, cloud sync or multiple save slots exist is an approved product decision, not a requirement created here.

## Local world backup

The owner's local world (`.repo-local/postgres`) is protected by cold, checksummed backups: `npm run backup`, `npm run backup:list` and `npm run restore -- <id>`, plus an automatic backup from `npm run play` before pending migrations and at least daily. Restore verifies checksums first and moves existing data aside rather than deleting it. Usage and limits are in [DEVELOPMENT](../engineering/DEVELOPMENT.md#backup-and-restore). This is a local-copy safeguard, not an online or off-machine backup.

## Time, lifecycle and deterministic data

When implementing approved idle/offline behavior, define how saved timestamps, elapsed time, pause, visibility changes and repeated resumes interact. Guard against invalid/future timestamps and applying the same interval twice. Preserve intended progress on refresh and after failures. Offline earnings limits and progression formulas belong in approved design.

Keep generator/content versioning explicit where a seed is intended to recreate content. A seed alone cannot reproduce an earlier algorithm or changed content table. Record enough version information for the promised compatibility, without creating an unused migration framework. Use the [game testing guidance](testing.md) for meaningful success, boundary and failure cases.
