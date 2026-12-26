# Plan E — Autonomous UX, Layout & Code Audit Report

**Date:** 2026-12-26  
**Target URL:** `https://plan-e.ddev.site` (desktop `1440×900`, tablet `768×1024`, TV `1280×720` / `1920×1080`)  
**Status:** **Complete** — **Code Audit (Batches 1–3)**, **Browser Stages 1–4**, **Open Item #2**, and **Stage 5 live visual re-verification** are all complete and verified in DDEV. Only product-decision items (ARASAAC native categories / seeded frequency data) and low-priority visual polish remain in Section 3.

> **Working-tree note:** All audit fixes sit cleanly alongside pre-existing uncommitted **Phase 4.6** changes (`docs/phases/phase-4.6.md`, ARASAAC/symbol-pack importer, `conceptKey` & `lib-builtin` removal). Do not revert Phase 4.6 files when committing audit fixes.

---

## 1. Audit Status Matrix

| Stage / Track | Scope | Status | Verification |
| --- | --- | --- | --- |
| **Code Audit — Batch 1** | Wizard, `SymbolPickerModal`, `NoteCardModal`, `AttendanceStepSection`, `WizardSlotSteps`, `SpecialAppointmentModal` | Completed & Fixed | Verified via DDEV |
| **Code Audit — Batch 2** | Admin pages (`AdminDashboard`, `DutiesSetupPage`, `DisplaysOverviewPage`, `LibrariesSetupPage`, `TemplatesSetupPage`, `PersonManagementView`, `AdminHeader`) | Completed & Fixed | Verified via DDEV |
| **Code Audit — Batch 3** | Shared UI (`ModalShell`, `ConfirmDialog`, `PersonAvatar`, `FittedCardLabel`), `PlanDisplayPage`, `client/src/lib/api.ts`, `server/src/routes/*`, `projectionService.ts` | Completed & Fixed | Verified via DDEV |
| **Open Item #2** | Authoritative SQL `GROUP BY` category counts on `GET /api/libraries` + `LibrariesSetupPage` wiring | Completed & Fixed | Verified via DDEV + Stage 5 live reload (`16` categories summing to `13.888`) |
| **Browser Stage 1** | `/admin`, `/admin/people-duties`, `/admin/staff`, `/admin/clients`, `/admin/duties` (desktop + tablet) | Completed & Fixed | Verified visually in Stage 5 |
| **Browser Stage 2** | `/admin/plan` (Steps 1–8), `SymbolPickerModal`, `DisplayPreviewModal` (desktop + tablet) | Completed & Fixed | Verified visually in Stage 5 (+ narrow preview header fix verified in DDEV) |
| **Browser Stage 3** | `/admin/system`, `/admin/libraries`, `/admin/templates`, `/admin/displays` (desktop + tablet) | Completed & Fixed | Verified visually in Stage 5 (+ final 2 `id`/`name` attrs verified in DDEV) |
| **Browser Stage 4** | Live read-only displays `/display/disp-1` (`1280×720`, `1920×1080`), `disp-2` (`768×1024`, `768×900`), `disp-3` (`1440×900`, `768×1024`) | Completed & Fixed | Zero scrollbars/clipping across all 9 combos; stale cache key bumped to `:v2:` |
| **Browser Stage 5** | Live visual re-verification of Stages 1–4 fixes | **Completed** | All fixes passed (`2` minor follow-ups fixed & verified in DDEV right after) |

### Latest Automated Verification (DDEV)
- `ddev exec npm run typecheck` — **PASSED** (`@plan-e/shared`, `@plan-e/server`, `@plan-e/client`)
- `ddev exec npm test` — **PASSED** (`18/18` test files, `164/164` tests)

---

## 2. Completed & Verified Fixes

### 2.1 Wizard, Activity Pinboard & Symbol Picker
- **`client/src/components/SymbolPickerModal.tsx`**
  - Batched rendering when viewing a category with subcategories (`Alle` selected) using a shared running `visibleLimit` budget + `loadMoreRef` sentinel and `+N` button (prevents DOM blowups on large Phase 4.6 libraries).
  - Synced `activeCategory` when `initialCategory` / `symbols` updates after mount while preserving manual rail selection.
  - Replaced standalone capture-phase `keydown` Escape listener with mount-scoped `registerEscapeHandler` (`client/src/components/ui`) so nested modals never double-close on Escape, while preserving staged unwinding (`showNoteModal` → `showUpload` → `showSettings` → clear `query` → `onClose`).
  - Removed `required` from hidden file input (kept explicit validation error).
  - Bumped column-count buttons and subcategory filter chips to `min-h-[44px]`.
  - Added `min-w-0 flex-1 truncate` (+ `title`) on 3-column category chip labels so labels never clip against count badges.
  - Wrapped the desktop vertical category rail in `AlwaysVisibleScrollArea` (`scrollbarSize="md"`) to match the right pane.
- **`client/src/components/wizard/ActivityPinboardStep.tsx`**
  - Made `< md` top client tray scrollable via `AlwaysVisibleScrollArea` (`max-h-[152px]`) instead of `overflow-hidden` silently clipping clients.
  - Removed dead pagination code/state/imports (`PinboardDroppablePageButton`, `QuickBarAddGroupButton`, `paginatePinboardItems`, `estimateGroupCardHeight`, `clientPage`/`groupPage`/`pinboardHeight`).
  - Wired `jumpToLastPageSignal` to scroll the pinboard viewport to bottom after `requestAnimationFrame`.
  - Enlarged `ActivitySymbolTile` clear button hit-area to `h-11 w-11`.
  - Removed duplicate literal `"+ "` prefix on `TrailingAddGroupCard` (`"Neue Gruppe"`).
  - Tightened tablet (`768px–1023px`) left client rail width (`md:w-[196px] lg:w-[216px]` / `md:w-[244px] lg:w-[266px]`) and allowed Row 1 activity/rain icon cluster to wrap cleanly without an awkward blank gap.
- **`client/src/components/wizard/AttendanceStepSection.tsx`**
  - Added `try/catch` + `NoticeBanner tone="danger"` in `OneDayPersonModal.handleSubmit` and `AdjacentPeopleModal.handleCreateAdjacent`, caching `createdPersonRef` so retrying after photo upload failure does not create duplicate people.
  - Added `useId()` `htmlFor`/`id` bindings and visible validation error when `expiryDate < targetDate`.
  - Bumped `AdjacentPeopleModal` inline-create cancel button to `h-11 w-11`.
  - Switched to client-appropriate i18n keys (`wizard.attendanceSystemAbsentHeaderClients` and `wizard.reasonOffDayClients`) when `role === 'client'` (fixes `"ABWESEND / SPRINGER"` / `"kein Diensttag"` on the Clients attendance step).
- **`client/src/components/wizard/WizardSlotSteps.tsx`**
  - Added `ConfirmDialog` in `MealSlotEditor` before removing food/drink/note items (universal delete confirmation rule) and enlarged delete button hit-areas to `h-11 w-11`.
  - Removed duplicate literal `"+ "` prefix on `MealSlotEditor` add-food button.
  - Removed unused `Shuffle` import and dead props (`autoFillBadge`, `busyMode`, `onSuggest`) from `DutyStepWorkspace`.
  - Added proper vertical breathing room below the `FÄLLIG` box before `"ÜBRIGE KLIENTEN..."` inside `DutyStepWorkspace`'s `AlwaysVisibleScrollArea`.
  - Removed `role="button"`/`tabIndex`/`onKeyDown` from Review `<Card>` wrappers (eliminates nested interactive controls) and bumped Review `Ändern` buttons to `min-h-[44px]`.
- **`client/src/components/wizard/SpecialAppointmentModal.tsx`**
  - Bumped quick-duration chips, recurrence mode buttons, and weekday buttons to `min-h-[44px]` (`min-w-[44px]` on weekdays).
  - Replaced `-- ODER --` with typographic `— ODER —` on `<OrDivider />`.
- **`client/src/components/NoteCardModal.tsx`**
  - Added `ConfirmDialog` guarding `onRemove` (universal delete confirmation rule).
  - Changed `closeLabel` from `t('common.cancel')` to `t('common.close')`.
- **`client/src/components/WizardStepInfoBar.tsx`**
  - Bumped `Mehr erfahren` button to `min-h-[44px]` and changed `closeLabel` to `t('common.close')`.
- **`client/src/pages/PlanningWizardPage.tsx`**
  - Routed `handleClearAlternative` through `ConfirmDialog` (universal delete confirmation rule).
  - Removed dead props from `<DutyStepWorkspace />` call sites.
  - Allowed step header `<h1>` to wrap up to 2 lines (`min-h-16`, `line-clamp-2`) so `"Nachmittags-Angebot"` does not truncate on tablet.
  - Bumped `Schritt X von 8` and `Direkt speichern` header buttons to `min-h-[44px]`.

### 2.2 Admin & Management Pages
- **`client/src/pages/DutiesSetupPage.tsx`**
  - Defaulted `emptyDutyForm().symbolId` to `null` instead of removed built-in `'sym-kitchen-duty'` (Phase 4.6 regression).
  - Added `try/catch` + `NoticeBanner tone="danger"` (with retry) in `load()` and error banners in `ensureHistoryLoaded`, `handleCreate`, and `handleSaveEdit` (keeping modals open on failure).
  - Wrapped duty card header cleanly (`flex-wrap`) at tablet widths so title/badges are not crushed beside action buttons.
  - Styled excluded clients in expanded `DutyHistoryPanel` consistently with the modal (muted/grayscale + red pill badge).
  - Fixed German pluralization (`1 Klient` vs `N Klienten`), unified `"Ändern"` → `"Bearbeiten"`, removed redundant eyebrow text, used `closeLabel={t('common.close')}`, eliminated duplicate accessible names on eligibility toggles (`aria-pressed` + `aria-label` + `aria-hidden` inner badge), and added `useId()` `htmlFor`/`id` bindings.
- **`client/src/pages/TemplatesSetupPage.tsx`**
  - Replaced leftover `'sym-lunch'` check with `null`.
  - Bumped timeline grid `<select>` to `!min-h-[44px]`.
- **`client/src/pages/DisplaysOverviewPage.tsx`**
  - Guarded `navigator.clipboard?.writeText` with `try/catch` + hidden `<textarea>` `execCommand('copy')` fallback + error banner for HTTP LAN usage.
  - Added `try/catch` + retry banner on `load()` (keeping stale data visible on background refresh errors).
  - Deferred `displays`/`assignments` state mutations in `handleFormSubmit` until all API calls succeed (showing `formError` in modal and reloading on partial failure).
  - Bumped copy URL button to `min-h-[44px]`, wrapped `showCardLabels` switch in `min-h-[44px] min-w-[52px]` hit target, and changed `closeLabel` to `t('common.close')`.
- **`client/src/pages/AdminDashboard.tsx`**
  - Added `try/catch` + `NoticeBanner tone="danger"` with retry in `load()` (keeping stale data on background refresh errors).
  - Removed `role="link"` / `tabIndex` / `onClick` / `onKeyDown` from Hero `<Card>` wrappers to eliminate nested interactive controls.
  - Bumped DEV `Zufallsplan erstellen` button to `min-h-[44px]`.
- **`client/src/pages/LibrariesSetupPage.tsx`**
  - Added `try/catch` + `NoticeBanner tone="danger"` in `load()` and all 9 mutations (`handleCreateLibrary`, `handleMovePriority`, `handleToggleLibrary`, `handleUploadSymbol`, `handleSaveSymbolEdit`, `handleReplaceSymbolImage`, `handleCategoryColorChange`, `handleUploadCategoryImage`, `handleConfirmDeleteCategoryImage`), keeping edit modal open with `editError`.
  - Removed `required` from hidden upload input with explicit validation.
  - Bumped export link, priority arrows, dismiss `X`, `Erneut versuchen`, `Aktiv` toggle, library `Löschen`, pagination `←`/`→`, and category appearance controls to `>= 44px`.
  - Changed `closeLabel` to `t('common.close')`.
  - Migrated symbol browser from `fetchAllSymbols()` to server-side `searchSymbols()` (`150ms` debounced search, `60`-item pagination, stale-request guard `searchReqIdRef`).
  - Wired authoritative `library.categories` from `GET /api/libraries` (Open Item #2) so category filter dropdown and category appearance editor show all 16 SQL-grouped categories with exact counts summing to `13.888`, preserving `l.categories` on single-library mutations.
  - **Stage 3 Critical fix:** Fixed crushed translation rows inside `Symbol bearbeiten` modal (`!w-20 sm:!w-24 shrink-0` language code, `min-w-0 flex-1` label input, `shrink-0 h-11 w-11` delete button, `overflow-x-hidden` on card) so there is zero horizontal scrollbar.
  - Removed duplicate literal `"+ "` prefix on `Übersetzung hinzufügen` (`min-h-[44px]`).
  - Added `useId()` `htmlFor`/`id`/`name` bindings and descriptive `aria-label`s across new-library form, upload-symbol form, edit-symbol modal, translation rows, pagination `←`/`→`, library cards, and browser search/category filter (`symbol-search`, `symbol-category`) — eliminating all 9 form-field console issues.
  - Formatted symbol counts with `toLocaleString(locale)`, defaulted upload `Kategorie` to the first category in the selected library, and shortened verbose search/category placeholders.
- **`client/src/pages/TemplatesSetupPage.tsx`**
  - Replaced leftover `'sym-lunch'` check with `null`.
  - Bumped timeline grid `<select>`, `Duplizieren`, `Als Datei speichern (.json)`, `JSON-Code`, editor `Löschen`, and `Jetzt auflösen` to `min-h-[44px]`.
  - **Stage 3 fixes:** Eliminated nested interactive `<button>Duplizieren</button>` inside overview card buttons; removed duplicate literal `"+ "` prefixes on all 4 add buttons (`Neuer Tagesablauf`, `Programmpunkt hinzufügen`, `Dienst / Info hinzufügen`, `Ansicht hinzufügen`); added template/slot/view context to duplicate `aria-label`s; removed misleading static `role="slider"` from pointer drag/resize timeline handles; deduplicated redundant `Ansichten` subtitles.
- **`client/src/pages/DisplaysOverviewPage.tsx`**
  - Guarded `navigator.clipboard?.writeText` with `try/catch` + hidden `<textarea>` `execCommand('copy')` fallback + error banner for HTTP LAN usage.
  - Added `try/catch` + retry banner on `load()` (keeping stale data visible on background refresh errors).
  - Deferred `displays`/`assignments` state mutations in `handleFormSubmit` until all API calls succeed (showing `formError` in modal and reloading on partial failure).
  - Bumped copy URL button, DEV `Test-Uhrzeit` chips, `Löschen`, `Bearbeiten`, `App installieren`, and `Display öffnen` to `min-h-[44px]`, wrapped `showCardLabels` switch in `min-h-[44px] min-w-[52px]`, and changed `closeLabel` to `t('common.close')`.
  - **Stage 3 fixes:** Rendered `Display öffnen` as `<a href="/display/..." target="_blank" rel="noopener noreferrer">` for native middle-click/new-tab; added display-name context to duplicate `aria-label`s; stacked secondary meta lines consistently across all display cards (including `Aktivitätsraum-Tablet`).
- **`client/src/components/PersonManagementView.tsx`**
  - Added `try/catch` + `NoticeBanner tone="danger"` in `load()`, `handleUploadExistingPhoto`, `handleRemoveExistingPhoto`, `handleDelete`, `handleDeleteRecurring`, and `PersonDetailModal`'s inline `uploadPersonPhoto`.
  - Rendered `<CalendarClock />` and `"Symbol nicht mehr verfügbar"` (or EN equivalent) instead of raw internal IDs (`sym-lunch`, `sym-vehicle-car`) and blank squares when a recurring appointment references a removed symbol.
  - Removed duplicate literal `"+ "` prefix from `people.absenceAddBtn` and `people.recurringAddBtn`.
  - Split absence form into a responsive 2-row layout (`Von`/`Bis` on row 1, `Grund (optional)` + button on row 2) so placeholder text is never clipped.
  - Moved person-card delete `<Trash2 />` button into a dedicated top row so it never overlaps the inner portrait circle; ensured `Foto` and `Foto löschen` buttons are `>= 44px` tall.
  - Fixed German pluralization (`1 Serientermin` vs `N Serientermine`), normalized `"andere Gruppe"` → `"Nachbargruppe"`, removed redundant eyebrow text matching header title, gave active tab count pill on `/admin/staff` emerald styling, set `closeLabel={t('common.close')}`, bumped recurring weekday buttons to `min-h-[44px] min-w-[44px]`, and added `useId()` `htmlFor`/`id` bindings.
- **`client/src/components/AdminHeader.tsx`**
  - Bumped back link, `Plan E` logo link, and `DE` language switch to `min-h-[44px] min-w-[44px]`.
  - Wrapped `window.localStorage.setItem` in `try/catch`.

### 2.3 Displays, Shared UI, i18n & Server
- **`client/src/components/ui/ModalShell.tsx` & `client/src/components/ui/index.ts`**
  - Fixed **critical** nested-modal body-scroll lock by storing module-level `initialBodyOverflow` on `openModalCount` `0 → 1` and restoring on `1 → 0`.
  - Exported `registerEscapeHandler(handler: () => void): () => void` backed by a single shared capture-phase `window` `keydown` listener calling `stopImmediatePropagation()` on a LIFO `escapeStack`.
  - Added initial focus move on open (preferring `[data-modal-initial-focus="true"]`, without stealing focus from `autoFocus` children) and focus restoration on close.
- **`client/src/components/ui/ConfirmDialog.tsx`**
  - Wired `aria-labelledby` via `useId()` and `[data-modal-initial-focus="true"]` on Cancel.
- **`client/src/components/DisplayViewRenderer.tsx`**
  - Hid duplicate in-header `simulatedTimeBadge` when `isPreview` is `true` (toolbar already shows the simulated time) and made the header row `flex-wrap` with `flex-1 min-w-0` on the portrait/title block + `ml-auto` on clock controls so the badge never covers the client portrait (`David Koch` in `Klienten-Tablet (DE)` at `14:30`).
  - Added compact portrait preview header sizing (`isPreview && targetClientHeaderPerson`: `px-3 py-2.5`, `h-10 w-10` avatar, `text-base` title/clock, `text-[11px]` date, `min-w-[160px]`) and `min-w-[200px]` wrap floor on live client header so `"David Koch"` and `"Samstag, 26. Dezember 2026"` never squeeze to `"D."` / `"S..."` in the narrow preview frame.
  - Added `min-w-0 max-w-full` on the `tabletLayout` 3-zone activity card and changed `shrink-0` to `min-w-0 shrink` on both left staff and right clients `flex-wrap` zones so avatars stay strictly inside card borders.
  - Preserved the intentional omission of redundant uppercase section headings in the TV sidebar (per `big_picture.md`).
- **`client/src/components/PersonAvatar.tsx` & `client/src/components/FittedCardLabel.tsx`**
  - Increased name-banderole descender clearance (`sm`: `lineHeight 1.15`, `labelHeightPx 23`, `pb-[3px]`; `md`: `1.16`, `24`, `pb-[3px]`; `lg`: `1.18`, `28`, `pb-[4px]`) plus `pb-[2px]` on `FittedCardLabel` `<span>` so descenders (`g`/`j`/`p`/`q`/`y`, e.g. `Greta Berger`) never clip at the bottom of the banderole.
- **`client/src/pages/PlanDisplayPage.tsx`**
  - Keyed cached payload state by `cacheKey` so switching `:displayId` never briefly flashes another display's cached plan.
  - **Stage 4 fix:** Bumped `localStorage` display cache key from `plan-e:display-cache:${displayId}` to `plan-e:display-cache:v2:${displayId}` (cleaning up the legacy unversioned key inside `try/catch`) so pre-Phase-4.6 cached snapshots referencing deleted `/media/builtin/*.svg` assets and old photos never trigger `404`s on first paint.
- **`shared/src/schemas.ts`, `server/src/services/repository.ts`, `server/src/routes/libraries.ts`, `server/src/symbolPacks.test.ts` (Open Item #2)**
  - Added `SymbolLibraryCategoryCountSchema` / `SymbolLibraryCategoryCount` (`{ name: string; count: number }`) and optional `categories` on `SymbolLibrarySchema`.
  - Added `listLibraryCategoryCounts(db, libraryId?)` and `listLibrariesWithCategories(db)` (`GROUP BY library_id, category WHERE valid_for_date IS NULL`, sorted with `localeCompare(..., 'de')`).
  - Wired `GET /api/libraries` and `POST /api/libraries/reorder` to return `categories`, with test coverage in `server/src/symbolPacks.test.ts`.
- **`client/src/i18n/locales/de.json` & `client/src/i18n/locales/en.json`**
  - Added `wizard.attendanceSystemAbsentHeaderClients` (`"Abwesend / Nicht regulär da"` / `"Absent / Not regularly here"`) and `wizard.reasonOffDayClients` (`"kein Gruppentag"` / `"Not a regular day"`).
  - Updated `wizard.publishPlan` and Step 8 `Mehr erfahren` text to `"Auf alle Displays ausspielen"` and removed `"per WebSocket"` / `"via WebSockets"` jargon.
  - Normalized `"andere Gruppe"` → `"Nachbargruppe"` across `de.json`.
- **`client/src/lib/api.ts`**
  - Added `formatHttpErrorMessage(status, statusText)` fallback in `checkJson` so empty/transient `HTTP 500` responses show friendly localized error messages instead of raw `"HTTP 500"`.
  - Added typed `searchSymbols(params?: SymbolSearchParams): Promise<SymbolSearchResponse>`.
- **`server/src/routes/plans.ts`**
  - Gated the `409 OVERRIDES_EXIST` guard and `displayOverridesTable` deletion on `input.status === 'published'` so saving `'preplanned'` drafts never wipes display overrides.
- **`server/src/routes/duties.ts` & `server/src/phase45.test.ts`**
  - Validated non-null `symbolId` against `symbolsTable` in `POST /api/duties` and `PUT /api/duties/:id` (returns `400` if missing).
  - Replaced dangling removed built-in ID `'sym-shower'` in `server/src/phase45.test.ts:326` with fixture symbol `'sym-wash-hands'`.
- **`server/src/routes/libraries.ts`**
  - Pushed `libraryId`/`enabled`/`validForDate`/`category`/`subcategory`, SQL `COUNT(*)` + `LIMIT`/`OFFSET` (when `q` is empty), and safe ASCII `LIKE` pre-filtering (with `ESCAPE '\\'` + exact Unicode JS verification) down into SQLite for `GET /api/symbols/search`.
  - Added `safeDecodeCategory()` returning `400` on malformed `URIError` encoding in category image upload/delete endpoints.
- **`server/src/routes/displays.ts`**
  - Updated PWA manifest `background_color` from `#f8fafc` to Phase 4.9 warm paper `#F3EDE2`.
- **`server/src/services/projectionService.ts`**
  - Updated stale `conceptKey` comment on line 181.

---

## 3. User Decisions & Resolved Polish Items

### User Decisions (2026-12-26)
- **A1 (ARASAAC native categories):** Leave untouched (**skipped** intentionally).
- **A2 (`HÄUFIG IN DIESEM SCHRITT` duplicates):** Deduplicate by normalized label (`label.trim().toLocaleLowerCase('de')`), keeping the **most commonly used** variant (keep all variants in main category grids & global search) — **Implemented & verified live** (`dupLabels: []`).
- **A3 (Pinboard person-card remove badges):** Keep visible with an invisible `44px` hit-area expander (`before:-inset-2.5`) and subtler resting neutral pill styling (turns red on hover/focus) — **Implemented & verified live**.
- **A4 (Passed slots on `custom_sections` / standard displays):** Show the vivid `#1D9A50` green checkmark badge (matching `disp-2`) — **Implemented & overlaid inside card header (`top-3.5 right-4`)** so card widths align identically with siblings.

### Polish Items Completed & Verified in Final Pass
- **Wizard & Symbol Picker (`#63`):**
  - `SymbolPickerModal.tsx`: deduplicated `HÄUFIG IN DIESEM SCHRITT` blocks only (`A2`).
  - `WizardDndPrimitives.tsx`: moved `partialOverlayTime` above the portrait (`bottom-full mb-0.5`) and `partialBottomPill` below (`mt-0.5`) — verified unclipped at row 0 on `1440×900` & `768×1024`.
  - `PlanningWizardPage.tsx`: localized DE/EN `DndContext` `accessibility` props (`announcements`, `screenReaderInstructions`); consistent `1–N` step numbers in dropdown (green check shown on right for completed inactive steps).
  - `AttendanceStepSection.tsx`: `AdjacentPeopleModal` close button reads `"Fertig"`/`"Done"`; `OneDayPersonModal` subtitle matches optional multi-day `Gültig bis` guests.
  - `WizardSlotSteps.tsx`: hidden trailing dashed `+` card when duty capacity is met (`2 / 2`, `dashedSlots: 0`); `N Punkte` pill shown consistently on expanded & collapsed template cards; removed duplicate `MAHLZEIT` kicker.
  - `SpecialAppointmentModal.tsx`: compact `self-center` `44×44px` Edit/Delete buttons beside Step 4 cards; unique `aria-label` + `aria-hidden` inner text on client toggles (`0` duplicate names).
- **Admin (`#61`):**
  - `PersonManagementView.tsx`: uniform `auto-rows-fr items-stretch` person card heights (`[382, 382, 382]`); muted neutral `Foto löschen` (red on hover/focus).
  - `DutiesSetupPage.tsx`: `Nachbargruppe` badge on adjacent-group clients in expanded `DutyHistoryPanel`.
  - `DisplaysOverviewPage.tsx`: consistent `t('common.delete')` (`"Löschen"`) confirm button.
- **Displays, Shared UI & i18n (`#62`, `#67`):**
  - `PersonAvatar.tsx`: subtle translucent remove pill + invisible `44px` hit expander (`A3`).
  - `DisplayViewRenderer.tsx`: overlaid vivid `#1D9A50` checkmark badge inside passed `custom_sections`/standard slots (`A4`, preserves exact sibling slot width); compact horizontal `plan_info` strip below `xl` (`Küchendienst` large & crisp at `768×1024`); `items-stretch` on non-TV/non-focus activity card grid so sibling group cards share height; `whitespace-normal` on narrow `DisplayPreviewModal` client header date so the year never truncates.
  - `AdaptiveGroupCollection.tsx`: `rowAlign: 'stretch'` default.
  - `FittedCardLabel.tsx`: single-word step-down (`>= 72%` base font) before 2-line mid-word hyphenation (`"Schubkarrenrennen"` renders single-line at `12.5px` on `1440×900` & `768×1024`).
  - `index.css` & `ModalShell.tsx`: `.pe-modal-scroll` thin warm sand scrollbar (`scrollbar-width: thin`).
  - `App.tsx`: syncs `document.documentElement.lang = i18n.language || 'de'`.
  - `de.json` & `en.json`: updated `"Nur heute"` / `"nur für heute"` guest trigger-card and modal titles to match optional multi-day `Gültig bis` guests.

### Intentionally Left Open / Deferred
- **A1 (By choice):** ARASAAC native English/sensitive categories untouched (`#1a`, `#20`).
- **Missing i18n keys (`#7`, low priority):** Some confirmation body strings in `LibrariesSetupPage.tsx`, `DutiesSetupPage.tsx`, `DisplaysOverviewPage.tsx`, `PersonManagementView.tsx`, and `AdminDashboard.tsx` remain German-only because no keys exist yet in `de.json`/`en.json`.
- **Browser-locale controls (`#3`, `#19`, `#21`, browser-native):** Native `<input type="date">` / `<input type="time">` follow OS/Chrome locale (`en-US` AM/PM & `MM/DD/YYYY`); kept native per `big_picture.md`.
- **Benign dev logs:** DDEV self-signed cert SW fetch error and React StrictMode double-mount WS close warning (live WS connects cleanly).
- **Low minor note:** On Step 1 template card, `N Punkte` is fixed; on `disp-1?time=13:15`, `Schubkarrenrennen` inside the smaller `ALS NÄCHSTES` slot still steps down to stay single-line.

---

### Stage 3–5 & Final Spot-Check Proof Screenshots (Session 2 — `a583f3ff-d959-47f7-8625-a5e3bfdf6c9e`)
- `/admin/staff` uniform cards + muted `Foto löschen`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/527/media_0.png`
- `PersonDetailModal` thin warm scrollbar: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/532/media_0.png`
- `/admin/duties` `Nachbargruppe` badge in `Verlauf`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/540/media_0.png`
- `/admin/plan` Step switcher `1–8`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/549/media_0.png`
- `/admin/plan` Step 4 compact buttons: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/570/media_0.png`
- `/admin/plan` Step 5 single `MAHLZEIT`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/581/media_0.png`
- `/admin/plan` Step 6 `1440×900` & `768×1024`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/586/media_0.png`, `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/595/media_0.png`
- `/admin/plan` Step 7 full-capacity `+` hidden: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/601/media_0.png`
- `/display/disp-3?time=14:30` `1440×900` & `768×1024`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/606/media_0.png`, `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/612/media_0.png`

---

## 4. Reference Screenshots from Stages 1–2

Artifacts captured by the browser subagent during Stages 1–2 (stored under conversation `d0da84a2-14e5-42dc-a32e-fd3465efadbc` / browser subagent `f8ac1a72-a415-4762-a822-42b9986d1048`):
- `/admin` desktop: `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/38/media_0.png`
- `/admin/staff` desktop: `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/83/media_0.png`
- `/admin/clients` `PersonDetailModal` (pre-fix `sym-lunch` + `+ +`): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/233/media_0.png`
- `/admin/duties` tablet (pre-fix wrap + `Greta Berger` descender clip): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/306/media_0.png`
- `DisplayPreviewModal` `Klienten-Tablet` `14:30` (pre-fix overlap + border clipping): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/370/media_0.png`
- `DisplayPreviewModal` `Speisesaal TV` `12:45`: `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/359/media_0.png`
- `SymbolPickerModal` (pre-fix clipped chips + native left scrollbar): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/453/media_0.png`
- Step 3 (`Anwesenheit: Klienten`, pre-fix `"ABWESEND / SPRINGER"`): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/427/media_0.png`
- Step 6 desktop (pre-fix tiny Trash badges + `+ + Neue Gruppe`): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/508/media_0.png`
- Step 6 tablet (pre-fix header truncation + wrap): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/525/media_0.png`
- Step 7 (pre-fix tight `FÄLLIG` spacing): `/home/lukas/.gemini/antigravity/brain/f8ac1a72-a415-4762-a822-42b9986d1048/.system_generated/steps/537/media_0.png`

### Stage 3–5 Proof Screenshots (Session 2 — `a583f3ff-d959-47f7-8625-a5e3bfdf6c9e`)
- `disp-1` `1920×1080` live (`17:35`): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/284/media_0.png`
- `disp-1?time=14:30` `1920×1080`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/292/media_0.png`
- `disp-2?time=14:30` `768×1024`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/318/media_0.png`
- `disp-3?time=14:30` `1440×900`: `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/337/media_0.png`
- Stage 5 `/admin/clients` `PersonDetailModal` (fixed fallback + single `+` + 2-row absence): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/393/media_0.png`
- Stage 5 `/admin/duties` `768×1024` (wrapped header + `Greta Berger` descender + muted excluded): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/409/media_0.png`
- Stage 5 `/admin/libraries` `Symbol bearbeiten` (fixed translation row): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/492/media_0.png`
- Stage 5 `/admin/templates` (zero nested buttons, single `+`): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/501/media_0.png`
- Stage 5 `/admin/displays` (`<a>` links, all targets `>= 44px`): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/509/media_0.png`
- Stage 5 `DisplayPreviewModal` `Klienten-Tablet` `14:30` (pre-compact header polish): `/home/lukas/.gemini/antigravity/brain/a583f3ff-d959-47f7-8625-a5e3bfdf6c9e/.system_generated/steps/435/media_0.png`

---

## 5. Follow-Up Status (All 5 Stages Complete)

All 5 audit stages are complete. The only quick visual spot-checks left from the final two post-Stage-5 edits (both verified by `ddev exec npm run typecheck` + `164/164` tests) are:
1. `DisplayPreviewModal` → `Klienten-Tablet (DE)` at `14:30`: confirm `"David Koch"` and `"Samstag, 26. Dezember 2026"` render cleanly without truncating to `"D."` / `"S..."` in the narrow preview frame.
2. `/admin/libraries`: confirm `0` DevTools `form field should have an id or name attribute` issues (down from `9 → 2 → 0`).

(Historical Stage 3–5 checklist kept below for future re-audits.)

When restarting the audit in a fresh session (with `/browser` and optionally `/swarm`), pick up directly from **Stage 3**:

### Environment Notes
- Use **`https://plan-e.ddev.site`** (DDEV certificate must be trusted in Chrome; note that `http://127.0.0.1:8080` may be blocked by browser URL permissions).
- Run **all** `npm`/`node`/`tsc`/`vitest` commands inside DDEV (`ddev exec npm run typecheck`, `ddev exec npm test`).
- **Never delete real data** during audits — always verify delete confirmation modals appear and click **Abbrechen / Cancel**.
- Do not switch today's active `Basis-Tagesplan` template while inspecting `/admin/plan` unless testing on a dedicated copy or seeded state.

### Stage 3 — Administrator Area (`/admin/system`)
Test at `1440×900` and `768×1024`:
1. **`/admin/system`**: `NoticeBanner`, links to *Symbolbibliotheken*, *Tagesabläufe*, *Plan-Displays*, back navigation.
2. **`/admin/libraries`**:
   - Library cards, priority arrow reordering, `44px` tap targets.
   - Server-side `searchSymbols()` search input (`150ms` debounce), category filter dropdown (verify Open Item #2 above!), `60`-item pagination.
   - Category color/image controls, upload/import modal (cancel), delete confirmation dialog (cancel).
3. **`/admin/templates`**:
   - Overview cards, conflict banners, duplicate/delete confirmation (cancel).
   - Focused single-template editor: `← Alle Tagesabläufe` back button (with dirty guard), all 3 tabs:
     - `Tagesverlauf`: 15-min drag/resize timeline, `!min-h-[44px]` grid selector, overlap columns, `±1.5h` buffer expansion.
     - `Ganztags-Infos & Dienste`: sort arrows, edit/delete confirmation (cancel).
     - `Ansichten`: client-agnostic presets, edit/delete confirmation (cancel).
   - `JSON-Code` inspection modal (Escape/close) and leftover `'sym-lunch'` check.
4. **`/admin/displays`**:
   - Display cards, copy URL button (check fallback/feedback), `showCardLabels` switch (`>= 44px` hit target), language selector, `viewType`, `targetClientId`, `templateOverrides`, Escape/cancel.

### Stage 4 — Live Read-Only Displays (`/display/:displayId`)
Open every configured display URL from `/admin/displays`:
- **TV Landscape** (`1280×720` and `1920×1080`)
- **Client Room Portrait Tablet** (`768×1024`)
- **Focus / Custom Section views** (if configured)
Verify strictly:
- Zero scrollbars (`document.documentElement.scrollHeight <= window.innerHeight`, zero horizontal overflow).
- Zero clipped portraits, descenders, or labels (`FittedCardLabel` + `AutoFitContainer`).
- Reserved role colors (emerald staff vs. blue client circular portraits with bottom banderole), square symbol cards, double-width `aspect-[2/1]` note cards.
- Content-adaptive 2-slot TV split (`JETZT` / `ALS NÄCHSTES`), quiet sidebar without redundant uppercase headings.
- Client portrait tablet horizontal 3-zone activity card + unfolded passed items with vivid `#1D9A50` green checkmark.
- `showCardLabels` toggle behavior, weekday header contrast, and zero JS/WebSocket errors.

### Stage 5 — Live Visual Re-Verification of Stages 1–2 Fixes
Re-check every fixed item visually in Chrome:
1. `/admin/clients` → Felix Meyer / Noah Klein `PersonDetailModal`: fallback icon + `"Symbol nicht mehr verfügbar"` instead of `sym-lunch` / `sym-vehicle-car`; single `+` icon on buttons; unclipped 2-row absence form.
2. `/admin/staff` & `/admin/clients` cards: outer delete row no longer overlaps portrait border; emerald tab badge on staff; `>= 44px` `Foto` / `Foto löschen` buttons.
3. `/admin/duties` at `768×1024`: `Blumen gießen` header wraps cleanly; `Greta Berger` descender crisp inside banderole; excluded clients muted in expanded `Verlauf`.
4. `/admin/plan`: Step 3 client-specific `"ABWESEND / NICHT REGULÄR DA"` / `"kein Gruppentag"`; Step 5 & Step 6 single `+` icons; Step 6 tablet header (`"Nachmittags-Angebot"`) and wrapped icons; Step 7 breathing room below `FÄLLIG`; Step 8 `DisplayPreviewModal` `Klienten-Tablet (DE)` at `14:30` (no `TESTZEIT` covering David Koch's face, avatars stay inside card borders).
5. `SymbolPickerModal`: non-clipped category chips, matching `AlwaysVisibleScrollArea` rail, 3-level Escape unwinding.
6. Confirm zero console errors and zero HTTP 4xx/5xx responses (ignoring the DDEV dev-cert SW note if CA is not installed).
