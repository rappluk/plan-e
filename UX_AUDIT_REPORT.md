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

## 3. Open / Deferred Findings

### High Priority (Needs Product Decision)
1. **ARASAAC Native Categories & Seeded Frequent-Symbol Data (`SymbolPickerModal` & `DutiesSetupPage` dropdown)**
   - **Observed:** `Start-Kategorie im Symbol-Picker` (`<select>` in Add Duty modal) and `SymbolPickerModal` display ~40 untranslated English native ARASAAC categories, including **`"Sexschool"`**, `"Hospital Room"`, `"Ultra Processed Food"`, `"Library Science"`, `"Crockery"`, and lowercase `"transport"`.
   - **Observed:** Under `HÄUFIG IN DIESEM SCHRITT`, the seeded/local DB showed **`Aa machen` 4× in a row**, **`Abendessen` 2×**, and test/sensitive symbols (`Popeln`, `Nackt`).
   - **Decision needed before fixing:**
     - Translate/normalize native ARASAAC category names into German (with consistent capitalization) vs. keeping raw imported names?
     - Add an admin category allowlist/denylist or pack-import filter (e.g., excluding `Sexschool` or NSFW categories)?
     - Deduplicate visually identical labels or confirm whether multiple distinct ARASAAC variants in `HÄUFIG IN DIESEM SCHRITT` are desired (Phase 4.6 intentionally removed `conceptKey` deduplication).

### Resolved
- ~~**Open Item #2 (`LibrariesSetupPage.tsx` Category Dropdown Coverage)**~~ — **Resolved & verified.** `GET /api/libraries` now returns SQL-grouped `categories: Array<{ name: string; count: number }>` and `LibrariesSetupPage.tsx` renders all 16 categories with exact German-formatted counts summing to `13.888`.

### Low Priority — Stage 1 Polish Backlog
3. **`<input type="date">` locale display:** Renders `MM/DD/YYYY` on `en-US` browsers inside the German UI (`AddPersonModal`, `PersonDetailModal`).
4. **Native modal scrollbars:** Thick default OS scrollbars appear inside rounded modals (`PersonDetailModal`, etc.) instead of matching `AlwaysVisibleScrollArea` styling.
5. **`/admin/staff` 4-col grid spacing & uneven card heights:** 3 cards sit left-aligned leaving an empty 4th column at `1440px`, and cards with `Springer`/`Nachbargruppe` pills are taller than neighbors.
6. **Neighbor-group client consistency on `/admin/duties`:** Neighbor-group client `test` appears in expanded `Verlauf` without a badge while omitted from `"Für Dienst wählbare Klienten"` toggle grid in the modal.
7. **Remaining hardcoded German strings in confirmation dialogs / banners:** `LibrariesSetupPage.tsx`, `DutiesSetupPage.tsx`, `DisplaysOverviewPage.tsx`, `PersonManagementView.tsx`, and `AdminDashboard.tsx` (`isEn ? ... : ...`) — move into `client/src/i18n/locales/{de,en}.json`.
8. **DDEV dev-cert Service Worker log:** `An SSL certificate error occurred when fetching the script.` appears on full page loads under DDEV's local self-signed cert (expected in dev unless `mkcert -install` / trusted CA is installed in Chrome).
9. **Person card delete vs. `Foto löschen` styling:** Visually distinct top row placement is fixed; consider whether `Foto löschen` should also use a subtler outline color/icon treatment if users still confuse the two red `Trash2` controls.

### Low Priority — Stage 2 Polish Backlog
10. **Activity/Duty pinboard remove badges:** `PersonAvatar.tsx:118` (`h-6 w-6` on `sm` `88×88px` cards) and ~16+ small pink Trash badges on the pinboard create visual clutter and tight hit targets (drag-to-trash is already the primary large target). Consider invisible hit expansion (`before:-inset-2`) or showing remove buttons cleanly on tap/focus.
11. **`David Koch` `14:45–15:15` partial appointment badge overlap:** On Step 6 rail/group, the small appointment badge overlaps the portrait edge in tight font.
12. **Step 6 / Step 7 screen-reader announcements:** `@dnd-kit/core` uses default English instructions (`"To pick up a draggable item..."`). Pass localized German/English `accessibility={{ announcements, screenReaderInstructions }}` props.
13. **Step 2 (`Anwesenheit: Mitarbeiter`) `Nachbargruppe` & `Gast-Mitarbeiter` modals:**
    - `Nachbargruppe` popup toggles immediately yet shows `"Speichern"` with no `"Abbrechen"` button.
    - `Gast-Mitarbeiter` title says `"nur für heute"` while optional `"Gültig bis"` allows multi-day guests.
14. **Step 7 (`Küchendienst`) full-capacity slot:** Dashed `+` slot stays visible inside the right card even when capacity is full (`2 / 2 Klienten`).
15. **Step 1 (`Tagesablauf`) pill consistency:** `7 Punkte` pill appears only on collapsed template cards (`Wochenende`), not expanded (`Basis-Tagesplan`).
16. **Step 4 (`Besondere Termine`) polish:** Tall full-height vertical Edit/Delete button strips (`~230px` tall) beside appointment cards; duplicate accessible names on client toggle buttons inside `SpecialAppointmentModal` (`"David Koch David Koch"`).
17. **Step 5 (`Mittagessen`) duplicate eyebrow/label:** `"MAHLZEIT"` appears twice.
18. **Step switcher menu consistency:** Displays numbers for steps `1, 2, 3, 8` and icons for `4–7`.
19. **`DisplayPreviewModal` polish:** `DANACH` (`Nachmittags-Angebot`) group boxes appear small/centered inside a wide preview; `<input type="time">` renders `12:45 PM` (`en-US` browser locale) beside 24h quick-time buttons.

### Low Priority — Stage 3 & Stage 4 Polish Backlog
20. **`/admin/libraries` minor polish:** Upload form raw English/lowercase category values in dataset (`"Home (3)"`, `"transport (1)"`); duplicate accessible button names (`Aktiv`, `Löschen`, `Priorität`) were already addressed with library context in Stage 3.
21. **`/admin/displays` minor polish:** Delete-confirm button wording `"Wirklich löschen?"` vs `"Löschen"`; DEV `Test-Uhrzeit` `<input type="time">` shows 12h AM/PM in EN-locale browser.
22. **Live displays (`disp-1`, `disp-2`, `disp-3`) minor polish:**
    - `disp-3?time=14:30` (`1440×900` & `768×1024`): `"Schubkarrenrennen"` wraps mid-word as `Schubkarrenren-` / `nen` (whereas `disp-1` shrinks font to keep it single-line).
    - `disp-3?time=14:30` (`768×1024`): top `Küchendienst` strip portraits (`Greta Berger` / `Julia Hoffmann`) render small (~6–7px names) despite abundant horizontal space.
    - `disp-1?time=13:15` (`1280×720`): `Schubkarrenrennen` inside smaller `ALS NÄCHSTES` slot shrinks to ~7px font.
    - `disp-1?time=14:30` & `disp-3?time=14:30`: left `Spielplatz` card stretches taller than right `Schubkarrenrennen` card due to embedded `Baden 14:00–14:30` appointment, leaving blank space below the right card.
    - `disp-3` passed `Mittagessen` slot only dims without the `#1D9A50` checkmark badge shown on `disp-2`.
    - `Elena Lehmann`'s amber `14:00–14:30` badge on Step 6 tablet slightly touches the top edge of her circular photo border.
    - React StrictMode double-mount logs one benign dev-mode WS warning (`WebSocket is closed before the connection is established`); live WS connects cleanly (`onlineCount >= 1`).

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
