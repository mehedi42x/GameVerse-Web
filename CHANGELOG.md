# Changelog

Per-module entries; tag `<module>/v<version>` (see docs/VERSIONING.md).

## Unreleased
- README cutover status corrected (split repos are source;
  monorepo is not the shipping source). check_modules synced
  byte-identical from canonical GameVerse-Tools copy.

## v0.1.0 — 2026-12-17 (initial extraction)
- website/v0.1.0 — React/Vite site with Studio and Admin entries.
- developer-studio/v0.1.0 — editor/logic core.
- shared-types/v0.1.0, game-sdk/v0.1.0, ui-components/v0.1.0,
  ts-engine/v0.1.0 — libraries copied with monorepo-relative paths.
- CI: typecheck, tests, website build. Extracted locally; not published.
