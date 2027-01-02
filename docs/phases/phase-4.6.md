# Phase 4.6: Modular Symbol Pack Importer (ARASAAC + Local Folder), Placeholder & `conceptKey` Removal, and B-Scale Performance (Completed)

> ← [Implementation Plan Overview](../../implementation_plan.md) | Previous: [Phase 4.5](phase-4.5.md) | Next: [Phase 4.9](phase-4.9.md)

**Goal:** Replace the hardcoded 137 placeholder SVGs (`lib-builtin`) with a modular, adapter-based symbol pack importer (`arasaac` first as a **development/prototype placeholder**, `local-folder` ready for licensed production sets such as METACOM / TEACCH / custom sets), remove `conceptKey` deduplication so multi-variant libraries never hide valid cards, and upgrade SQLite, API, `SymbolPickerModal`, and `LibrariesSetupPage` for B-scale performance (10,000+ symbols).

## Locked-In Design Decisions
- **Modular Adapter Architecture:** `SymbolPackAdapter` + shared `packEngine` (`server/src/scripts/symbolPacks/`), invocable via `ddev exec npm run symbols:import`.
- **Complete Removal of Built-in Placeholder Library:** Deleted `server/src/assets/builtinSymbols.ts`, removed `GET /media/builtin/:file`, removed `lib-builtin` seeding, and added idempotent DB migration `remove_builtin_lib_v1`.
- **Removal of `conceptKey` (Decision 2A):** Removed `conceptKey` from schemas, deduplication, projection, template resolution, UI, and tests. Portable templates resolve symbols by ID → case-insensitive label → synonym/`de` translation fallback (highest-priority enabled library wins), with the Template Import/Resolution Modal handling any mismatches. Legacy `.plan-e-lib.zip` manifests containing `conceptKey` remain importable (Zod strips the unused field cleanly).
- **Native Imported Categories & Multi-Category Tree (Decision 3B+):** Preserves each pack's full hierarchical category tree (`categoryPaths: string[][]`, arbitrary depth, multi-category membership). The ARASAAC adapter fetches `https://privateapi.arasaac.org/api/categories/de` (14 German roots, 611 nodes, max depth 8), resolves **all** categories of each pictogram into full German paths, and prunes redundant strict ancestors. `SymbolPickerModal` navigates any depth via interactive breadcrumbs and drill-down chips with unique subtree counts; `LibrariesSetupPage` displays full primary paths + `+N` multi-category badges and lets admins edit all paths.
- **Image Format & Style (Decision 4):** `500px` **WebP** (`sharp` offline transcode from colorful `500px` PNG at import time, quality 88). Colorful style. **Zero content exclusions** (`sex` and `violence` flags are kept).
- **Import Mechanism (Decision 5):** CLI script supporting both `--direct` (atomic idempotent upsert preserving existing `symbol.id` via `customProps.externalId`) and `--zip <path>` (portable `.plan-e-lib.zip`, ZIP store level 0 for pre-compressed raster images).
- **Attribution (Decision 6):** Stored directly in `SymbolLibrary.description` (e.g., `"ARASAAC Piktogramme — Urheber: Sergio Palao, Herkunft: ARASAAC (http://www.arasaac.org), Lizenz: CC BY-NC-SA 4.0"`).

## Implemented Scope
- **@plan-e/shared**:
  - Removed `conceptKey` from `SymbolItemSchema`, `UpdateSymbolInputSchema`, and `LibraryZipManifestSchema` (`shared/src/schemas.ts`).
  - Updated `TEMPLATE_V2_JSON_SCHEMA` descriptions (`shared/src/templateJsonSchema.ts`) and starter templates (`data/templates/basis-tagesplan.json`, `data/templates/wochenende.json`) to German symbol labels.
  - Updated `buildRandomizedDailyPlan` (`shared/src/randomPlan.ts`) to match both legacy category keys and native German/ARASAAC categories (plus slot/duty `pickerCategory` preferences) so the dev random plan generator works cleanly with imported packs.
- **@plan-e/server**:
  - Deleted `server/src/assets/builtinSymbols.ts`; removed `/media/builtin/:file` route and raised multipart upload limit to `250 MB` (`server/src/app.ts`).
  - Removed `conceptKey` deduplication in `listEnabledSymbols` (`repository.ts`) and cross-library swapping in `projectionService.ts`.
  - Updated `resolveSymbolRef` & `symbolIdToPortableRef` (`templateFileStore.ts`) to label-first matching (`id` → `label` → `synonyms`/`translations.de`).
  - Added idempotent migration `remove_builtin_lib_v1` in `bootstrap.ts` and defaulted starter meal slots' `pickerCategory` to `null` (library-agnostic start on `⭐ Häufig hier`).
  - Refactored `seedPeople.ts` (`seedSymbolUsageFrequencies`) to be library-agnostic (label-matching heuristics + deterministic spread across active symbols).
  - Added SQLite indexes on `symbols(library_id, category)`, `symbols(category)`, and `symbols(label)` (`db/schema.ts`, `db/index.ts`).
  - Added in-memory `SymbolIndexCache` (`server/src/services/symbolIndexCache.ts`, keyed per `AppDb` via `WeakMap` + `forDate` + `PRAGMA data_version` and explicit invalidation on library/symbol mutations) providing O(1) `resolveRef()` and pre-normalized search entries. Eliminated N+1 full-table symbol scans in `TemplateFileStore.resolveSymbolRef()` and stopped `TemplateFileStore.listViews()` from re-resolving slots.
  - Added `?symbols=referenced` support on `GET /api/bootstrap` (returning only symbols referenced by templates, duties, recurring appointments, `todayPlan`, and `symbolUsage`, plus ephemeral `validForDate` symbols and compact `symbolCategories` counts — dropping the response from ~9.3 MB to ~30–60 KB). Kept full symbol array as the default when `symbols` is omitted for backward compatibility.
  - Added paginated server-side search endpoint `GET /api/symbols/search?q=&category=&subcategory=&libraryId=&limit=&offset=&lang=` plus cached picker endpoints `GET /api/symbols/picker/overview`, `GET /api/symbols/picker/branch`, and `GET /api/symbols/picker/search?q=&lang=`. Translation matching in both endpoints and shared ranking helpers (`searchAllSymbolsGlobal`, `rankSymbolsForPicker`, `getTranslationValuesForLanguage`) is scoped strictly to the active admin interface language (`lang`, defaulting to `de`) so foreign-language translations (e.g., Polish `"Szerokość"` matching `"zero"` under German) never cause false-positive matches.
  - Built modular importer under `server/src/scripts/symbolPacks/`:
    - `types.ts`: `SymbolPackAdapter`, `NormalizedSymbol`, `NormalizedSymbolPack`.
    - `imageProcessor.ts`: `sharp`-powered `500px` WebP transcoding (with `--format png|svg|webp`).
    - `packEngine.ts`: `writePlanELibZip` + idempotent `importPackDirect`.
    - `adapters/arasaac.ts`: **dev/prototype placeholder adapter** — fetches & caches 7-language ARASAAC catalogs (`de`, `en`, `tr`, `uk`, `ru`, `pl`, `fr`) into gitignored `data/cache/arasaac/`, supports `--scope curated` (default) and `--scope full` (~13,947 pictograms), keeps `sex`/`violence`, translates native categories to German (intended to be swapped for licensed production libraries such as METACOM/TEACCH via `localFolder.ts` or new adapters).
    - `adapters/localFolder.ts`: imports `<Category>/<Subcategory>/<Label>.(png|jpg|webp|svg)` + optional `metadata.json` for METACOM / TEACCH / custom packs.
    - `cli.ts`: wired as `npm run symbols:import` inside root & server `package.json`.
  - Added `server/src/testHelpers.ts` (`seedTestSymbolLibrary`) and `server/src/symbolPacks.test.ts` (ARASAAC transform, local folder 500px WebP + ZIP + idempotent upsert, paginated `/api/symbols/search`, 10k-symbol benchmark).
- **@plan-e/client**:
  - Removed `conceptKey` inputs/badges and `/media/builtin/` guards across `api.ts`, `LibrariesSetupPage.tsx`, and `TemplatesSetupPage.tsx`.
  - `client/src/lib/api.ts`: switched `fetchBootstrap` default to `?symbols=referenced` with in-flight request deduplication (eliminating duplicate React StrictMode fetches) and added `fetchEnabledSymbols`, `fetchPickerOverview`, `fetchPickerBranch`, and `fetchPickerSearch`.
  - `SymbolPickerModal.tsx`: migrated category overview, arbitrary-depth branch browsing, and global umlaut-folding search to the cached server endpoints (`AbortController` cancellation, `120ms` debounced search, `72`-tile server pagination via `IntersectionObserver`, `loading="lazy" decoding="async"`, explicit `width`/`height` dimensions).
  - Updated `PlanningWizardPage.tsx`, `TemplatesSetupPage.tsx`, `DutiesSetupPage.tsx`, and `PersonManagementView.tsx` to upsert newly selected symbols into local `symbols` state and read `boot.symbolCategories` for `pickerCategory` dropdowns; updated `AdminDashboard.tsx` dev random-plan button to lazily fetch `/api/symbols` on click.
  - `LibrariesSetupPage.tsx`: added search box, category filter dropdown, `60`/page pagination, `loading="lazy" decoding="async"`, and explicit `width`/`height` dimensions.

## CLI Usage
```bash
# Curated ARASAAC pack directly into local SQLite + data/uploads/
ddev exec npm run symbols:import -- --adapter arasaac --direct

# Portable .plan-e-lib.zip export
ddev exec npm run symbols:import -- --adapter arasaac --zip data/exports/arasaac-curated.plan-e-lib.zip

# Full ARASAAC catalog (~13,947 pictograms)
ddev exec npm run symbols:import -- --adapter arasaac --scope full --direct

# Future METACOM / TEACCH / local folder pack
ddev exec npm run symbols:import -- --adapter local-folder --input /path/to/pack --name "METACOM" --description "..." --direct
```
