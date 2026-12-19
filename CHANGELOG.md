# Changelog

Per-module entries; tag `<module>/v<version>` (see docs/VERSIONING.md).

## Unreleased
- Studio workspace: DataModel instance-tree editor with properties
  inspector, server/local/module script tabs, built-in asset catalog,
  UI builder with landscape preview, and a play-test panel (project
  checks + scene test preview). Project persists per game in
  localStorage with JSON export/import. Bengali docs section in
  gv.html (#studio-workspace).
- Studio project -> .gv packaging (studio-package.ts + Package /
  Deploy tab): tree/scripts/UI compile into a valid v1 .gv container
  (manifest + scene v4 + script declarations + embedded banner),
  downloadable or deployable via the audit-protected developer
  gv-upload endpoint (in_review; audit PASS + admin approval before
  live). Name/version/banner come from the file. Scripts are packaged
  declarations, not executed yet.
- Admin panel: new "Direct .gv upload" section — admin uploads a
  compiled .gv and the game goes live immediately (no audit).
- Package extension renamed `.gvpkg` → `.gv` in docs/config (Studio
  publishes `.gv`); legacy `.gvpkg` files remain readable/uploadable
  (same internal format and `GVPKG` magic).
- README cutover status corrected (split repos are source;
  monorepo is not the shipping source). check_modules synced
  byte-identical from canonical GameVerse-Tools copy.

## v0.1.0 — 2026-12-17 (initial extraction)
- website/v0.1.0 — React/Vite site with Studio and Admin entries.
- developer-studio/v0.1.0 — editor/logic core.
- shared-types/v0.1.0, game-sdk/v0.1.0, ui-components/v0.1.0,
  ts-engine/v0.1.0 — libraries copied with monorepo-relative paths.
- CI: typecheck, tests, website build. Extracted locally; not published.
