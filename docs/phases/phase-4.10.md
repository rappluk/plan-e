# Phase 4.10: Intuitive Tagesablauf Management & Composable Display Views (Completed)

> ← [Implementation Plan Overview](../../implementation_plan.md) | Previous: [Phase 4.9](phase-4.9.md) | Next: [Phase 5](phase-5.md)
> **Interactive Reference Board:** [`docs/design/tagesablauf-composable-views-board.html`](../design/tagesablauf-composable-views-board.html)

**Goal:** Replace rigid 4-mode display views and technical template tooling with an intuitive, non-technical **Tagesablauf** editor (`/admin/templates`) and a **2-Column Magnettafel Composable View Customizer** (`/admin/displays` + client-agnostic special views in `/admin/templates` Tab 3) built from reusable layout blocks, content/slot filters, and presentation rules—while preserving all existing built-in views and templates as editable starting presets with 100% backwards compatibility.

---

## Locked-In Design Decisions

- **Clear Two-Pillar Mental Model for Care Staff:**
  - **Tagesabläufe (`/admin/templates`)** — *„Wann passiert was im Tagesverlauf?“*: Strictly DSGVO-safe and client-agnostic (zero person IDs, zero `targetClientId`).
  - **Plan-Displays (`/admin/displays`)** — *„Was zeigt dieser Bildschirm im Alltag?“*: Physical displays own their composable base view, `language`, and `targetClientId` (Model A), adapting automatically across all Tagesabläufe; `/admin/templates` Tab 3 is framed calmly as **„Optionale Sonderansichten nur für diesen Tagesablauf“**.
- **Additive, Backwards-Compatible Composable Model (`TemplateViewConfig.composition`):**
  - Preserves `ViewTypeSchema` (`group_overview`, `single_client`, `current_item_focus`, `custom_sections`) and all legacy `TemplateViewConfig` fields unchanged.
  - Adds optional `composition: ComposableViewSpecSchema.optional()`, synchronized with legacy summary fields via `syncLegacyConfigFromComposition` and `applyLegacyPatchToComposition`, and deterministically synthesized on the fly via `resolveEffectiveViewComposition` when absent.
  - Extends `TEMPLATE_V2_JSON_SCHEMA` (`shared/src/templateJsonSchema.ts` & `data/templates/plan-e-template-v2.schema.json`) with full Draft-07 nested definitions for `ComposableViewSpec` so portable `plan-e-template-v2` files remain schema-valid.
- **6 Editable Built-In Starting Presets + Copy-by-Value Facility Presets (`SavedViewPreset`):**
  - `BUILT_IN_VIEW_PRESETS` provides 6 curated starting presets (*Speisesaal-TV — Gruppenübersicht*, *Klienten-Zimmer — Einzelansicht*, *Aktivitätsraum — Fokus-Detailansicht*, *Bereichs-Tafel — Ausgewählte Punkte*, *Küchen- & Essens-Board*, and *Flur-Übersicht (ohne Namen)*) plus `createBlankViewPreset()` (*Leere Ansicht*).
  - Selecting any built-in or facility-saved preset (`saved_views`) copies its configuration by value so subsequent edits never mutate other displays or templates.
- **Server-Side Privacy Enforcement (`hide_clients` & `staffScope`):**
  - `projectionService.ts` inspects only `DATA_BEARING_BLOCK_KINDS` (`schedule_window`, `slot_cards`, `appointments_list`, `client_focus_card`; `text_note_banner` never affects privacy routing) and strips client lists (`presentClients: []`, `targetClient: null`, `clients: []`, `embeddedAppointments: []`) server-side for pure anonymous (`hide_clients`) views, isolates `display_target` views strictly to `effectiveTargetClientId`, and strips staff arrays when all content blocks set `staffScope: 'hide'`.
- **Plain-German Non-Technical UI & Universal Delete Confirmation:**
  - All composable controls use everyday German labels (*Einspaltig*, *Mit linker Seitenleiste*, *Nebeneinander (2 Spalten)*, *Übereinander (2 Bereiche)*, *Karten-Raster*; *Alle Bewohner*, *Nur Bewohner dieses Tablets*, *Bewohner ausblenden (anonym)*; *Abhaken & ausgrauen*, *Ausblenden*, *Normal lassen*; *Schmal* / *Normal* / *Breit*)—never exposing raw schema enums or percentages.
  - Raw JSON tools and `.json` file import/export are tucked into a discreet **„Datei & Experten“** dropdown in `TemplatesSetupPage`.
  - Every destructive delete (saved view presets, layout blocks, displays, templates, slots, views) requires explicit confirmation via `<ConfirmDialog>` and uses `<Trash2 />`.
- **Strict Zero-Scrollbar, Zero-Pagination & Unplanned-Day Rule:**
  - Read-only TVs and displays have no scroll or paging input, so composable display layouts **never use scrollbars or pagination**. Layouts keep inner wrappers `overflow-visible` inside `AutoFitContainer` with a deterministic `fitKey` (including serialized `effectiveComposition`, `showCardLabels`, `updatedAt`, minute bucket `nowMins`, `displayLang`, and `displayId`), prioritizing responsive layout fitting and smarter scaling; if content still gets too small, the view is overloaded and should show less content (flagged via a legibility warning in the builder).
  - When today has no published daily plan yet, only schedulable daily-plan blocks are hidden/replaced by the calm *"Tagesplan wird vorbereitet"* state; any static / non-planned blocks configured on the view remain visible.

---

## Implemented Scope

### `@plan-e/shared`
- **`shared/src/viewComposition.ts` (new, re-exported via `shared/src/schemas.ts` & `shared/src/index.ts`):**
  - Composable schemas & types: `ViewCanvasLayoutSchema` (`single_column`, `sidebar_main`, `split_horizontal`, `split_vertical`, `grid`), `ViewBlockZoneSchema` (`sidebar`, `main`, `secondary`, `footer`), `ViewBlockKindSchema` (`schedule_window`, `slot_cards`, `appointments_list`, `client_focus_card`, `text_note_banner`), `DATA_BEARING_BLOCK_KINDS`, `ViewTimeWindowSchema` (`all_today`, `current`, `next`, `current_and_next`, `upcoming_pair`, `remaining_today`, `pinned_slot`), `ViewEntryKindSchema` (`meals`, `activities`, `duties`, `infos`, `appointments`), `ViewClientScopeSchema` (`all_clients`, `display_target`, `hide_clients`), `ViewStaffScopeSchema` (`show`, `hide`), `ViewCompletedModeSchema` (`dimmed_with_check`, `hide`, `normal`), `ViewDensitySchema` (`spacious`, `balanced`, `compact`), `ViewOrientationHintSchema` (`auto`, `landscape`, `portrait`), `ViewEmptyStateModeSchema` (`calm_message`, `free_time`, `hide_block`), `ViewBlockFilterSchema` (supporting both `slotIds` and portable case-insensitive `slotTitles` + `pinnedSlotId`/`pinnedSlotTitle`), `ViewBlockPresentationSchema`, `ViewLayoutBlockSchema`, `ViewPresentationRulesSchema`, and `ComposableViewSpecSchema`.
  - Pure composition helpers: `isDataBearingBlockKind`, `BUILT_IN_VIEW_PRESETS`, `createBlankViewPreset`, `getBuiltInViewPreset`, `resolveEffectiveViewComposition`, `syncLegacyConfigFromComposition`, `applyLegacyPatchToComposition`, `remapCompositionSlotIds`, `pruneCompositionSlotIds`, `normalizeBlocksForLayout` (mapping unsupported zones cleanly into `main`), `selectBlockContent` (union `slotIds`/`slotTitles` matching, `'appointments'` stripping across `isSpecialAppointment` and `embeddedAppointments`, all 7 `ViewTimeWindow` modes including untimed slots), and `buildSamplePreviewPlan` (generating realistic in-memory preview plans with graceful `kind: 'note'` / placeholder fallbacks even with 0 symbols, people, or duties).
- **`shared/src/schemas.ts`:**
  - Added optional `composition: ComposableViewSpecSchema.optional()` to `TemplateViewConfigSchema`.
  - Added `SavedViewPresetSchema`, `CreateSavedViewInputSchema`, `UpdateSavedViewInputSchema`, `StatelessViewPreviewInputSchema`, `BootstrapPayloadSchema.savedViews`, and optional `viewType` / `viewConfig` / `targetClientId` / `language` preview overrides on `PreviewDisplayPlanInputSchema`.
- **`shared/src/templateJsonSchema.ts` & `data/templates/plan-e-template-v2.schema.json`:**
  - Added `composition` property to `TemplateViewConfig` and nested Draft-07 schema definitions for all composable view types.
- **`shared/src/viewComposition.test.ts` & `shared/src/schemas.test.ts`:**
  - Unit tests covering schemas, built-in presets, legacy synthesis & patch synchronization, slot ID remapping/pruning, zone normalization, `selectBlockContent` filtering/time windows, and `buildSamplePreviewPlan` edge cases.

### `@plan-e/server`
- **`server/src/db/schema.ts` & `server/src/db/index.ts`:**
  - Added `saved_views` SQLite table (`savedViewsTable`: `id`, `name`, `description`, `view_type`, `config_json`, `created_at`, `updated_at`) in Drizzle schema and `INIT_SQL`.
- **`server/src/routes/views.ts` (new, registered in `server/src/app.ts`):**
  - `GET /api/views/presets`: Returns `{ builtin, saved }`.
  - `POST /api/views/presets`: Creates a client-agnostic `SavedViewPreset` (`201`).
  - `PUT /api/views/presets/:id`: Updates a saved view preset (`200`, `400` on built-in IDs, `404` if missing).
  - `DELETE /api/views/presets/:id`: Deletes a saved view preset (`204`, `400` on built-in IDs, `404` if missing).
  - `POST /api/views/preview`: Stateless preview endpoint projecting `StatelessViewPreviewInputSchema` through `buildDisplayPayloadForPlan` on an ephemeral `Display`, enabling live previews in `TemplatesSetupPage` Tab 3 even with `0` registered displays.
- **`server/src/services/repository.ts` & `server/src/services/templateFileStore.ts`:**
  - Added `listSavedViews`, `getSavedViewById`, `createSavedView`, `updateSavedView`, and `deleteSavedView`; included `savedViews` in `GET /api/bootstrap` (`server/src/app.ts`).
  - Preserved `viewConfig.composition` in `mapDisplayRow` and across `TemplateFileStore` portable JSON reads/writes.
- **`server/src/routes/displays.ts` & `server/src/routes/templates.ts`:**
  - `displays.ts`: Added `reconcileDisplayViewConfig` to keep `composition` and legacy `viewConfig` fields synchronized on `POST /api/displays` and `PUT /api/displays/:displayId`; supported temporary `viewType`/`viewConfig`/`targetClientId`/`language` overrides on `POST /api/displays/:displayId/preview`; derived PWA `orientation` in `GET /api/displays/:displayId/manifest.webmanifest` from `composition.presentation.orientationHint`.
  - `templates.ts`: Extended `remapViewConfigSlotIds` and `pruneDeletedSlotIdsFromViewConfig` so template create, update, duplicate, and resolution actions remap or prune `composition.blocks[*].filter.slotIds` and `pinnedSlotId`.
- **`server/src/services/projectionService.ts`:**
  - Added composable projection branch when `selectedView.config.composition` is present (while keeping the legacy fast path unchanged when `composition` is absent):
    - **Case A (Pure Anonymous — `hide_clients`):** Strips `presentClients`, `targetClient`, `clients`, and `embeddedAppointments` across all projected slots and special appointments.
    - **Case B (Target-Client Scoped — `display_target` without `all_clients`):** Enforces `targetClientMissing`, `targetClientAbsent`, `endsDay` pruning, self-deduplication, and client-scoped `specialAppointments`, plus per-block `hide_clients` stripping.
    - **Case C (Group / Mixed — `all_clients` present):** Projects matching slots (`slotIds`, `slotTitles`, `sections`, `slotTypes`, `entryKinds`) and `specialAppointments`, while `selectBlockContent` applies block-level privacy and time-window rules.
    - **Staff Privacy Guard:** Clears `presentStaff` and `card.staff` whenever all data-bearing blocks specify `staffScope: 'hide'`.
- **`server/src/composableViews.test.ts`:**
  - Integration tests for `/api/views/presets` CRUD, stateless `/api/views/preview`, `/api/bootstrap` `savedViews`, composable privacy projection (`hide_clients`, `display_target`, `staffScope: 'hide'`), `PUT /api/displays/:displayId` reconciliation, and template slot remapping/pruning.

### `@plan-e/client`
- **`client/src/components/ViewCustomizerModal.tsx` (new):**
  - **2-Column Magnettafel Ansichten-Baukasten** (`<ModalShell size="xl" className="!max-w-[1260px]" ...>` with an internal 2-column grid):
    - **Left Pane (`L0` Dotted Canvas):** Real-time scaled `<DisplayViewRenderer isPreview />` inside a bounded aspect frame (`16:9` landscape or `9:16` portrait derived from `orientationHint`), using today's published plan or `buildSamplePreviewPlan` (*„Muster-Tag (Beispiel)“*) with simulated clock presets (`08:45`, `12:45`, `14:30`, `16:15`, `18:00`) + custom `<TimeInput>`, template selector, and inline **Anzeigesprache** (`language`) & **Zugeordneter Klient** (`targetClientId`) selectors when `!clientAgnostic`.
    - **Right Pane (`L2` Paper with 4 `<SegmentedTabs>`):**
      1. *Vorlagen:* Copy-by-value starting presets (6 built-in + *Leere Ansicht*) and facility *Eigene Ansichts-Vorlagen der Einrichtung* with inline **Umbenennen** and `<ConfirmDialog>`-guarded **Löschen** (`<Trash2 />`).
      2. *Aufbau & Blöcke:* Visual layout archetype picker (*Einspaltig*, *Mit linker Seitenleiste*, *Nebeneinander (2 Spalten)*, *Übereinander (2 Bereiche)*, *Karten-Raster*) + block list with add, reorder (`↑`/`↓`), zone selector (auto-remapping via `normalizeBlocksForLayout`), block kind, inline **Block-Überschrift** (`title`), **Größe / Gewichtung** (`Normal`/`Betont`), inline **Hinweistext** (`noteText` for `text_note_banner`), and `<ConfirmDialog>` block deletion.
      3. *Inhalte & Filter:* Per-block time window (incl. *Fester Punkt* slot selector), sections, slot types, entry kinds, specific slots multi-select (populating both `slotIds` and portable `slotTitles`), client/staff visibility, and per-block empty-state override (`emptyStateMode` + `emptyStateMessage`).
      4. *Darstellung:* Orientation hint, card density, completed items mode, header color mode, sidebar width presets (*Schmal*/*Normal*/*Breit*), grid columns (`1–4`), toggle switches (*Textbeschriftungen*, *Uhrzeiten*, *„JETZT“*, *Regen-Alternativen*, *Wochentags-Kopfzeile*, *Uhrzeit oben*), and view-level empty-state rule.
    - **Footer Actions:** **„Als wiederverwendbare Vorlage speichern“** (strips `targetClientId`, persists to `/api/views/presets`) and **„Auf Display speichern“** / **„Ansicht übernehmen“**.
- **`client/src/pages/DisplaysOverviewPage.tsx`:**
  - Displays plain-German composition summary chips on each display card (layout archetype, block count, primary time window, orientation, language, anonymous badge, hidden labels badge, active template override count).
  - Primary **„Ansicht gestalten“** button launches `ViewCustomizerModal`; secondary **„Gerät & Sonderansichten“** modal handles device name, language, and optional per-template overrides; create modal offers starting from any built-in or saved preset + **„Anlegen & gestalten“**; dedicated bottom card manages facility `savedViews` (rename + `<ConfirmDialog>` delete).
- **`client/src/pages/TemplatesSetupPage.tsx`:**
  - **Preset Starter Picker Modal (*„Neuen Tagesablauf anlegen“*):** Lets staff start from *Basis-Tagesplan*, *Wochenende*, any existing template (cloning slots & views with remapped slot IDs), or *Leerer Tagesablauf*.
  - **Dual Chronology Editor (`Zeitstrahl` | `Übersichtsliste`):** `<SegmentedTabs>` toggle switching between the 15-minute drag/resize timeline and a calm chronological card list, while keeping *„Ohne feste Uhrzeit“* slots accessible in both modes (`↑`/`↓`, Edit, `<ConfirmDialog>` Delete).
  - **Live *„So läuft ‚Heute planen‘ ab“* Preview Strip:** Computes `buildWizardSteps` live as slots or `enableSpecialAppointments` change, showing step pills and skipped fixed-slot counts.
  - **Discreet *„Datei & Experten“* Menu:** Houses `.json` export, `.json` import, *JSON-Code* inspect/edit modal, and file path readout outside the primary workflow.
  - **Tab 3 (*Optionale Sonderansichten nur für diesen Tagesablauf*):** Reuses `ViewCustomizerModal` in `clientAgnostic={true}` mode (hiding `display_target` / `targetClientId` and using stateless `POST /api/views/preview`) and prunes deleted slot IDs from `composition` via `pruneCompositionSlotIds` on slot removal.
- **`client/src/components/DisplayViewRenderer.tsx`, `client/src/components/ScaledDisplayPreview.tsx` (new), & `client/src/components/DisplayPreviewModal.tsx`:**
  - Added `renderComposableView` inside `AutoFitContainer` (`overflow-visible` inner blocks, deterministic `fitKey`, guarded with `!isComposableView` on the legacy fallback branch so composable presets never double-render or collide, centered meal/single-symbol cards and single `plan_info` cards, and zero regression for legacy views when `!payload.view.config.composition && payload.view.viewType !== 'custom_sections'`).
  - Added `ScaledDisplayPreview` to render `ViewCustomizerModal` and `DisplayPreviewModal` previews at authentic virtual resolutions (`1280×720` landscape / `720×1280` portrait) scaled uniformly inside exact `ring-[5px]` bezels so header proportions and Tailwind viewport breakpoints match real TVs and tablets 1:1.
  - Renders all 5 `ViewCanvasLayout` regions (normalizing unsupported zones into `main` and rendering `footer` across all layouts) and all 5 `ViewBlockKind` renderers—delegating `schedule_window` to the specialized TV (`selectLunchRoomWindow` + `computeTvSlotSplitLayout` + `AdaptiveGroupCollection`), Single-Client (`buildSingleClientTimeline`), and Focus (`selectFocusSlot`) TEACCH primitives.
  - Updated `DisplayPreviewModal` to infer portrait vs. landscape preview stage from `composition.presentation.orientationHint`.
- **`client/src/lib/api.ts`, `client/src/i18n/displayLocales.ts`, & `client/src/i18n/locales/{de,en}.json`:**
  - Added `fetchSavedViews`, `createSavedView`, `updateSavedView`, `deleteSavedView`, and `previewComposableView`, plus `viewConfig` / `viewType` / `targetClientId` / `language` support on `previewDisplayPlan`.
  - Added 7-language strings for `appointmentsTitle`, `appointmentsEmpty`, `clientFocusSummaryTitle`, `clientFocusNoItems`, and `calmEmptyFallback` in `displayLocales.ts`, and full German/English translations for `viewCustomizer.*`, `displaysPage.*`, and `templates.*`.

### `docs/design/tagesablauf-composable-views-board.html` (new)
- Self-contained interactive HTML design board in the „Wohnzimmer × Magnettafel“ aesthetic illustrating:
  1. Redesigned Tagesablauf Setup (Preset Starter Picker, Dual Timeline/List toggle, Live Wizard-Flow Preview, calm slot editor, tucked-away Expert/JSON menu).
  2. Plan-Displays & 2-Column Composable View Customizer (`Vorlagen`, `Aufbau & Blöcke`, `Inhalte & Filter`, `Darstellung` + live preview).
  3. Customized Read-Only Display Gallery (*Speisesaal-TV*, *Klienten-Tablet*, *Küchen- & Essens-Board*, *Flur-Übersicht anonym*).

---

## Verification Notes
- Unit and integration test suites added for this phase:
  - `shared/src/viewComposition.test.ts` (composable view schemas, preset resolution, legacy sync/patch, slot remapping/pruning, `selectBlockContent`, `buildSamplePreviewPlan`).
  - `shared/src/schemas.test.ts` (additive `TemplateViewConfigSchema.composition` & `SavedViewPresetSchema` checks).
  - `server/src/composableViews.test.ts` (`/api/views/presets` CRUD, stateless `/api/views/preview`, privacy-enforcing projection, display reconciliation, and template slot remapping/pruning).
- Canonical verification commands in DDEV: `ddev exec npm run typecheck`, `ddev exec npm test`, and `ddev exec npm run build`.

---

## Follow-Up Redesign & Stabilization (Post-Audit Updates)
Implemented `P2 / FIX-1`, `P3`, `P4 / FIX-3`, `P5 / FIX-4`, and `P6 / FIX-5` (keeping `P1` responsive `AutoFitContainer` / layout reflow shelved for now):
- **Unified 2-Entity Workflow (`FIX-1`):** Removed Tab 3 (*Ansichten*) from `TemplatesSetupPage` (starter templates clear `views: []`, legacy imports still parse). Moved **all** views exclusively into their own dedicated `/admin/views` section (`ViewsSetupPage.tsx`, linked from `/admin/system`) and removed display-bound `"Individuelle Display-Ansicht"` / `"Eigene Kopie"` states from `/admin/displays` (one-time `link_displays_to_saved_views_v1` bootstrap migration links/promotes existing displays into `saved_views`; UI disables deleting in-use views while backend `DELETE` retains detach-on-delete for API safety). Views can be edited in place with *Ansicht ausspielen* live publish without closing, broadcasting live over WebSockets to all linked displays. Starting templates (`Bewährte Startvorlagen`) are offered only when creating a new view.
- **Bug Fixes (`P3`):** Fixed P0 background polling reset loop (`DisplaysOverviewPage` pauses polling while any modal is open; `ViewCustomizerModal` initializes only on `open: false → true` and guards dirty closes); removed silent `display_view_assignments` wipe on `PUT /api/displays/:displayId`; buffered Slot Add/Edit modal state in `TemplatesSetupPage` (real Cancel, zero orphans); wired `AdminHeader` `onBack` dirty guard; fixed nested `<button>`s on Tab 2/untimed cards; hid timeline drag hint in list view; displayed only file basename in *Datei & Experten*; fixed React missing-key warnings, `disp-2` inner overflow clip, false `"Angepinnt"` badge on unpinned `renderFocusBlock` fallbacks, `client_focus_card`/`staff_roster` `isEmpty` calculation, and mixed-scope `display_target` `endsDay`/self-dedup/`Freie Zeit` handling; removed stray `data/templates/wenn-mir-der-cock-abfaellt.json`.
- **Partial-Day Slicing & Unified Filters (`FIX-3`):** Added `TemplateSlot.tags[]` (seeded on `basis-tagesplan.json` & `wochenende.json`), `time_range` & `rolling_window` time windows, `client_subset` scoping (`displays.client_subset_ids_json`, DSGVO-scrubbed on person erasure, server-enforced privacy stripping), unified `entryKinds` filter (`normalizeUnifiedBlockFilter`), and cross-template tags/slot pickers.
- **Always-On Extra Content Blocks (`FIX-4`):** Added `static_card`, `static_board`, `staff_roster`, `clock_widget`, and `image_poster` (`POST /api/views/media` resizing raster uploads to max `1600px` WebP). Added `isUnplanned` and `staticSymbols` to structured render payloads so always-on blocks remain visible 24/7 while schedulable blocks render the inline waiting card.
- **Direct-Click View Studio & Template Authoring (`FIX-5`):** Added `PREVIEW_HARDWARE_PRESETS` (`16:9 TV`, `4:3 Tablet`, `Hochformat`, `Breitbild`), `onScaleChange` readability/overload badge, *"Ungeplanten Morgen testen"* toggle, click-to-select blocks in `ScaledDisplayPreview`, contextual selected-block inspector, Timed↔All-Day toggle, slot duplication, quick duration chips, and *"Auf Display testen"* preview in `TemplatesSetupPage`.
- **Verification:** `ddev exec npm run typecheck`, `ddev exec npm test` (`22/22` files, `206/206` tests), and `ddev exec npm run build` all exited `0`.
- **`/admin/displays` Table Redesign (`OPT-3` + `ACT-2` + `DEL-2` + `DEV-2`):** Streamlined `DisplaysOverviewPage.tsx` from a 2-column card grid into a scannable 4-column device table (*Display & Status*, *Aktive Ansicht*, *Bewohner & Sprache*, *Aktionen*), removing the duplicate view-name badge, view-composition chip soup, top info banner, and per-display view-edit links (editing lives strictly in `/admin/views`). Moved display deletion into the *Gerät & Bewohner* modal footer (retaining the `ConfirmDialog` guard) and tucked the DEV-only time simulator behind a collapsible toggle in the table footer.
- **Streamlined Slot Create/Edit Modal (`TemplatesSetupPage`):** Removed the redundant editable **Art des Punktes** selector from the buffered slot modal (all slot types — type is chosen in the preceding 4-tile modal and shown read-only in the header icon/tone and subtitle). For `duty` slots, removed the duplicate **Bezeichnung** input, moved **Verknüpfter Dienst** to the top of the form, and derive `title`/`titleTranslations` directly from the assigned duty on commit (with `slotValidationDutyRequired` validation if no duty is selected).
- **Streamlined View Modification Studio (`ViewCustomizerModal`):** Labeled the left preview format selector as **Vorschau-Display** and removed the *Gut lesbar* / *Sehr voll* legibility badge; extracted a reusable `VisualDropdown` component (icon/thumbnail in both trigger and open menu) used for **Bildschirm-Aufbau** (above the `Aufbau & Block | Darstellung` tabs), **Bewohner-Anzeige**, and **Mitarbeiter-Anzeige** (also fixing the horizontal overlap with **Maximale Anzahl Einträge**); renamed **Bereich hinzufügen** → **Element hinzufügen**; converted **Bereiche & Blöcke** into **area/zone tabs** (`Seitenleiste`, `Hauptbereich`, `Zweiter Bereich`, `Fußbereich` with block count badges) directly above the selected-block inspector (showing a compact block selector strip only when a zone contains 2+ blocks, an empty-zone add CTA when empty, and reorder/delete buttons inside the inspector header); hid **Größe / Gewichtung** when `flexWeight` has no visual effect (e.g., sidebar or single-block zones); removed the redundant global **Bildschirm-Ausrichtung** dropdown and the global **Wenn auf dem Bildschirm nichts ansteht** / **Eigener Standard-Hinweistext** fields from the **Darstellung** tab; converted **Breite der Seitenleiste** into a matching dropdown inside the 2-column grid; moved **Textbeschriftungen auf Karten anzeigen** (`showCardLabels`) and **Regen-Alternativen anzeigen** (`showRainAlternatives`) from **Darstellung** into the per-section inspector (wired directly to existing `block.presentation.*` overrides).
