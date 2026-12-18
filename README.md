# GameVerse Web

Website + Studio + Admin web UI (React/Vite, Cloudflare Pages target).
The website is for account, discovery, download, developer and wallet
only — **no web gameplay**; gameplay lives in the Android APK
(GameVerse-Android). Studio publishes games directly to the backend;
developers do not connect or update an API per publish.


> **Source of truth (cutover done):** the split `GameVerse-*` repos are
> the source for their areas; deploy sources were repointed to them
> (verified 2026-12-17). The main `Gameverse` repo holds only
> docs/games/packages/scripts (pre-split tree at tag `monorepo-final`)
> and is not the live runtime or shipping source. Local edits in this
> checkout are not uploaded or deployed until the owner approves a
> publish; production deployment always needs that explicit approval.

## Modules (use only what you need)

Each module is versioned separately (SemVer + `<module>/v<version>`
tag; `modules.json`, `docs/VERSIONING.md`).

| Module | Path | What it does |
|---|---|---|
| website | `apps/website/` | Player/developer site, `/studio` and `/admin` entries, assets |
| developer-studio | `apps/developer-studio/` | Studio editor/logic core (scene, logic, publish) |
| shared-types | `packages/shared-types/` | Shared platform types |
| game-sdk | `packages/game-sdk/` | Developer-facing TS SDK surface incl. economy |
| ui-components | `packages/ui-components/` | Shared UI components |
| ts-engine | `engine/` | TS engine modules Studio edits against (scene/core) |
| docs | `docs/` | Website/Studio architecture, API reference |

External repos: **GameVerse-Backend** (all data via the API; no server
code or secrets here), **GameVerse-Android** (APK download),
**GameVerse-SDK** (package format Studio publishes). Pre-split relative
paths are preserved so relative imports work unchanged.

## Build and test

```sh
python3 tools/check_modules.py
npm install --ignore-scripts
npm run typecheck && npm test
npm run build:website   # apps/website/dist
npm run dev:website
```

## Status / honest limits

Extracted from the GameVerse monorepo (2026-12-17); cutover is done
and this split repo is the web source (see banner above). Admin/Studio
are entries of the website build (`admin.html`, `studio.html`); the
admin *service* lives in GameVerse-Backend (`apps/admin/` there).
