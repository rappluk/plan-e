# Implementation Plan: Plan E (6-Phase Vertical-Slice Plan)

## Goal & Architectural Principles
Build the **Plan E** prototype (`1 Server → 1 Wohngruppe → 1 Admin → X Displays`) as an air-gapped, LAN-capable web application developed strictly inside **DDEV**.

### Locked-In Tech Stack
- **Local Dev Environment:** **DDEV only** (`nodejs_version: "22"`, `omit_containers: [db]`). All `npm`, build, migration, and test commands run strictly via `ddev exec ...`.
- **Monorepo:** npm workspaces (`@plan-e/shared`, `@plan-e/server`, `@plan-e/client`).
- **Backend:** Node.js + TypeScript + Fastify (`@fastify/websocket`, `@fastify/multipart`, `@fastify/static`) + `fflate` (fast zero-native-dep `.zip` pack/unpack for symbol libraries).
- **Database & File Storage:** SQLite (`better-sqlite3` + Drizzle ORM + SQL migrations in `data/plan_e.db`), portable file-backed templates (`data/templates/<slug>.json` in `plan-e-template-v2` format + `data/templates/plan-e-template-v2.schema.json`), and local disk media (`data/uploads/`, `data/libraries/`).
- **Frontend:** React 19 + TypeScript + Vite (`client/vite.config.ts` enables `server.watch.awaitWriteFinish` so Vite does not read and cache empty 0-byte modules mid-write on DDEV bind mounts) + Tailwind CSS v4 + `@dnd-kit/core` (using `<DragOverlay>` with instant `dropAnimation={null}` on valid drops and smooth return interpolation on invalid drops) + `lucide-react`.
- **Localization:** Bundled `i18next` + `react-i18next` (`de` primary, `en` secondary; zero external fetches), shared UTC-safe localized date formatters in `shared/src/dateFormat.ts` (`resolveDateLocale`, `formatLocalizedDate` → e.g. `29.11.2026` for `de`, `formatLocalizedShortDate` → e.g. `11. Nov.` for `de` / `Nov 11` for `en`; keeping ISO `YYYY-MM-DD` strictly for routes/APIs), plus per-display language selection in Phase 4.

---

## Core Domain Rules & Edge-Case Specifications

> [!WARNING]
> **DDEV-Only Rule:** Never run `npm install`, `node`, or `vitest` on the host machine. `better-sqlite3` compiles a native Linux C++ addon inside the DDEV container; host execution would mismatch binary ABIs.

### 1. Strict Staff vs. Client Separation & Visual-First Hierarchy
- **Reserved Role Frame Colors & Uniform Square Card Geometry (Never Randomized Per Person):**
  - **Employees (*Mitarbeiter*):** Emerald (`#059669` / `#187958`) border + enlarged full-card circular (`rounded-full`) portrait frame inside a square (`aspect-square`) `PersonAvatar` card with the name rendered on a crisp, edge-to-edge bottom overlay banderole layered over the portrait (clean portrait + name only—no briefcase corner badge and no role subtitle text).
  - **Clients (*Klienten*):** Blue (`#2563eb` / `#2162A8`) border (or Teal for due clients in Duty steps) + enlarged full-card circular (`rounded-full`) portrait frame inside a square (`aspect-square`) `PersonAvatar` card with the name rendered on a crisp, edge-to-edge bottom overlay banderole layered over the portrait (clean portrait + name only—no client/room subtitle text).
  - **Symbols, Text-Only Note Cards & Non-Person Display Cards:** Library symbols use square (`aspect-square`) `SquareSymbolCard` tiles with square/rounded-square image frames, while ad-hoc text-only note cards (`CardSymbolRef` with `kind: 'note'` and `noteText`, stored directly on the plan card without creating a library symbol) render compactly at standard tile width in the planning wizard and as **double-width rectangular cards** (`aspect-[2/1]`, 2× width at the same height) on read-only displays (`DisplayViewRenderer`); both person, symbol, and note cards use `FittedCardLabel` (with `lang`-scoped CSS hyphenation `.card-label-hyphen` and `ResizeObserver`-driven font step-down so labels never clip or push images). Each display's `viewConfig` (and template view presets) includes a `showCardLabels` toggle (default `true`): when disabled, `SquareSymbolCard` and `PersonAvatar` hide their text labels on read-only displays and symmetrically enlarge/center their pictograms and circular portraits inside the square card frames (while pure text-only note cards and symbol-less text fallbacks stay visible).
- **Separate Pools Everywhere:**
  - Separate non-technical management pages (`/admin/staff` vs. `/admin/clients`) organized into category tabs (*Stammteam*/*Stammklienten*, *Nachbargruppe*, *Besuch (Einmalig)*) with clean modal creation (`AddPersonModal`), touch-friendly full-width card actions, and confirmation-guarded deletion.
  - Separate attendance pages in the wizard (`1. Anwesenheit: Mitarbeiter` and `2. Anwesenheit: Klienten`), splitting system-absent / Springer people into a dedicated **„Abwesend / Springer“** row below the regularly present pool.
  - **Magnettafel Activity DnD Workspace (`md+`):** A **Left Vertical Client Rail** (symmetrically padded 2→3 col grid with `reserveGutter={false}` on `AlwaysVisibleScrollArea` so cards align cleanly without phantom right-side space; partial appointment badges display full `startTime–endTime` ranges; collapses to a compact auto-wrapping top Client tray on `< md`) paired with a **Right Pinboard Grid** of pixel-aligned 2-row group cards (`12px` shared horizontal gutter; Row 1: emerald Staff band left + Activity/Rain right; Row 2: full-width sky-blue Client well; out-of-flow outer-corner Trashbin `<Trash2 />` delete button) with a prominent, always-visible right-side `AlwaysVisibleScrollArea` (`scrollbarSize="lg"`) when groups overflow (no bottom pagination bar). Employees come prefilled in the `n` groups and can be dragged between cards or added via visual `+` placeholder cards—no redundant Staff bar. The entire group card container acts as a unified drop target routing dropped people into the matching Staff/Client band, the trailing `+` card creates a new group on click or drop, and a dynamic floating bottom Trash Drop-Zone appears during drag.
  - **Read-Only Display Group Cards (`DisplayViewRenderer` + `AdaptiveGroupCollection`):** Multiple group/appointment cards within a slot on TV (`group_overview` / `tv_landscape`) and Focus (`current_item_focus`) views render at a canonical `lg` (`w-36`) base geometry across both normal activity tiles and special appointment tiles, and are **uniformly scaled together** (`computeAdaptiveGroupLayout` in `shared/src/adaptiveGroupLayout.ts`) with ~1 picture width of clear visual separation between adjacent groups' pictures (`gapX = 112px`, `gapY = 84px` unscaled alongside `16px` card padding + `2px` border) centered horizontally and vertically within their available slot space—never wasting screen area with oversized `justify-evenly` gaps or tiny unscaled cards (meal slots with overlapping special appointments place the meal card and appointment cards side-by-side first in the same `AdaptiveGroupCollection` with `rowAlign="center"`—and `flex-wrap` on non-TV views—only wrapping onto a second row when horizontal space runs out). On the 16:9 Speisesaal-TV 2-slot view, vertical height is allocated **content-adaptively** via `computeTvSlotSplitLayout` (`shared/src/adaptiveGroupLayout.ts`): rich/activity secondary slots (*Als Nächstes* / *Danach*) always render their **complete normal contents** (activity/rain tiles, staff, clients, and embedded appointments via `AdaptiveGroupCollection`), compact primary slots (e.g. a meal without extra overlapping appointments, a single info card, or an empty slot) shrink cleanly to their natural content height (`fit-content`) whenever the upcoming secondary slot needs the vertical room, compact secondary slots remain a tight `shrink-0` horizontal strip, and paired rich slots divide height proportionally to their estimated vertical demand (35–65%, gently favoring the primary slot). A single horizontal row is preferred whenever cards stay comfortably readable, while **many groups automatically wrap into order-preserving balanced rows** (top-heavy tie-breaking via DP) whenever single-row layout would shrink cards below a comfortable size and vertical space is available; client lists inside group cards strongly prefer staying on **a single horizontal row** (`computeBalancedPeoplePerRow` thresholds `8/7/6` by card count) so embedded appointments never push a second client row downward, while preserving the strict zero-scroll one-screen `AutoFitContainer` design (and the quiet left TV sidebar omits redundant uppercase section headings). On TV/Focus/Standard views, each group card uses a centered **3-row layout** without inner green/blue container boxes or text headers (*Begleitung*, *Teilnehmer*, or *Besonderer Termin*): **Row 1 (top): square Activity / Appointment `SquareSymbolCard`(s)** (with a compact circular `<CloudRain />` icon badge between primary and alternative tiles), **Row 2 (middle): Employees** (or the time range badge directly beneath the symbol tile for special appointments), and **Row 3 (bottom): Clients** (relying on the reserved emerald vs. blue circular `PersonAvatar` frames, with partial-overlap appointments stacked directly beneath the respective client's portrait at matching width). On the **Client Room Portrait Tablet (`single_client` / `tablet_portrait`)**, every slot centers its contents (including meals, info cards, free time, and interior/standalone appointments), activity cards switch to a centered **horizontal 3-zone layout** (**left: Employees | middle: Activity + optional rain alternative | right: Other Clients**), and passed items (both regular slots and standalone appointments) remain **unfolded**—greyed out and slightly shrunk with a **large, clearly visible vivid green checkmark** badge (`#1D9A50`) rendered at full color/opacity beside the greyed-out card body.
- **Visual-First Proportions:** Pictograms (`h-32`–`h-36`) and person portraits (`h-14`–`h-28`) dominate over text labels across Admin, Wizard, Symbol Picker, and Displays.
- **Non-Technical Nordic Fokus-Fluss Hub (2-Level Menu Hierarchy):** The Admin homepage (`/admin`) uses a centered single-axis hub (`max-w-[780px]`) with a warm residential greeting, a prominent tactile **Heute planen** Hero card, and hairline-divided `<ListActionRow>` management rows with concise 1-line functional hints (zero step trails, zero count-list spam) linking to two dedicated sub-menu pages: **Personen und Dienste verwalten** (`/admin/people-duties` → *Mitarbeiter*, *Klienten*, *Dienste*) and **Administratorbereich** (`/admin/system` → *Symbolbibliotheken*, *Tagesabläufe*, *Plan-Displays*). Each sub-menu features a calm `<NoticeBanner>` explaining that it is not part of daily planning, and child pages link back to their parent sub-menu.
- **Mandatory Universal Delete Confirmation Rule:** There must **never** be any instant delete action anywhere in Plan E—every destructive delete across people, photos, duties, symbols, libraries, appointments, recurring rules, templates, slots, and views MUST present an explicit confirmation dialog before executing.

### 2. Unified `AssociationCard` Primitive
Introduced in **Phase 1** and shared by every slot type across Phases 1–6 so neither the database nor the display renderer needs a rewrite as new slot types arrive:

```ts
export interface AssociationCard {
  id: string;
  symbols: Array<{
    symbolId: string;
    role: 'primary' | 'alternative' | 'food';
    customLabel?: string;
  }>;
  staffIds: string[];
  clientIds: string[];
  startTime?: string; // 'HH:MM'
  endTime?: string;   // 'HH:MM'
  label?: string;     // Optional custom short text
}
```

How each of the 4 `SlotType`s (`meal`, `activity`, `duty`, `info`) plus special appointments maps onto `AssociationCard`:
| Domain Concept | Card Multiplicity | `symbols` | `staffIds` | `clientIds` | Time / Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Meal Card (`meal`)** | `1` card | `1` locked `primary` meal symbol + `0..N` optional `food` items (with optional `customLabel`) | `[]` (no people) | `[]` (no people) | From slot |
| **Activity (`activity`, optional `allowAlternative`)** | `1` card per group | `1` `primary` (+ optional `1` `alternative` when `allowAlternative === true`) | `0..N` (supports staff-less, co-led & multi-group) | `0..N` (multi-group allowed) | From slot |
| **Duty (`duty`)** | `1` card | Duty's `symbolId` | `[]` | `0..N` assigned clients | Duty name |
| **Info / Single Symbol (`info`)** | `1` card | `1` `primary` | `[]` | `[]` | Optional label |
| **Special Appointment (*Besonderer Termin*)** | `1` card per appointment | `1` primary | `[]` | `1..N` target clients | Required `startTime`, optional `endTime` & `label` |

### 3. Deletion, Privacy (DSGVO) & Live Template Rollout Rules
- **Person Deleted (Immediate DSGVO Erasure):**
  - Hard-deletes the row in `people`, deletes their uploaded photo file from `data/uploads/people/`, and hard-deletes all their rows in `duty_assignments`.
  - Plans do **not** cascade-delete when a person is erased: whenever the projection engine encounters a `personId` in a current/future `DailyPlan` or `DisplayOverride` that no longer exists in `people`, it substitutes a localized placeholder `{ id: 'deleted', name: t('common.unknownPerson'), isPlaceholder: true }` (*"Unbekannte Person"*).
- **Symbol Deleted (Reference Guard):**
  - Checks references across `templates` (`template_slots`), `duties`, and `daily_plans` / `display_overrides` where `date >= today`.
  - If referenced anywhere, returns `409 Conflict` listing the exact templates/duties/plans blocking deletion. Otherwise hard-deletes the DB row and any custom uploaded image file.
- **Portable File-Backed Templates (*Tagesabläufe*, `plan-e-template-v2`) & Live Rollout:**
  - Templates are stored as DSGVO-free, portable JSON files in `data/templates/<slug>.json` (e.g., `basis-tagesplan.json`, `wochenende.json`) alongside `data/templates/plan-e-template-v2.schema.json` (`TEMPLATE_V2_JSON_SCHEMA`).
  - Template files contain **zero person IDs or facility-specific database IDs**: symbols are referenced by German label (with fallback to exact symbol `id`, synonyms, and `translations.de`; `conceptKey` deduplication was removed in Phase 4.6 so multi-variant libraries never hide cards), duties are embedded as inline portable specs (`PortableDutySpec`: `name`, `symbol`, `assigneeCount`, `nameTranslations`, `description`) and matched case-insensitively by duty name, and `views` remain client-agnostic presets.
  - `TemplateFileStore` writes files atomically (`<slug>.json.tmp` → `rename`), caches parsed files by `mtimeMs` + `size`, and watches `data/templates/` (`fs.watch` with 60ms debounce) so direct edits or dropped `.json` files reload and re-broadcast to connected displays live over WebSockets.
  - Missing references on import or disk drop never crash projection: `Template.unresolvedIssues` (`missingDuties`, `missingSymbols`) surfaces an amber banner in `/admin/templates` and a transparent resolution modal (create duty / map to existing duty / remove slot; pick replacement symbol).
  - `DailyPlan` references live slot IDs (no frozen snapshot): saving UI or disk template edits immediately re-projects and broadcasts over WebSockets if today uses that template (`slotId` entries preserve content; deleted slots drop content; new slots render empty until filled).
- **Template Deleted:**
  - Checks if any `DailyPlan` (`date >= today`) uses the template. If so, returns `409 TEMPLATE_IN_USE` with usage details and requires explicit force-confirmation (`?force=true`, which clears affected current/future plans); guards the last remaining template (`400 LAST_TEMPLATE`). Otherwise deletes `<slug>.json` immediately.

### 4. Wizard Step Order & Appointment ↔ Group Activity Overlap Rule
1. **Dynamic Step-by-Step Wizard Order (`buildWizardSteps`):** `[1. Tagesablauf (if multiple templates)] → Anwesenheit: Mitarbeiter → Anwesenheit: Klienten → [Besondere Termine (if enabled)] → Focused step per daily-prompted Chronology (`chronology`) & Plan-Info (`plan_info`) slot (sorted by section & sortOrder; skipping fixed slots such as fixed Breakfast/Tea-time) → Final Step: Prüfen & Ausspielen`.
   - Every slot step shows only that single slot, hiding the sticky Client drag pool for person-less slot types (`meal`, `info`) and showing the current step in a compact pinned top header (with a prominent leading timeslot badge directly in front of the slot name and without Chronology / Plan Info section labels) alongside a step-switcher dropdown menu + Quick-Save button during mid-day edits; the template selection step renders templates as a vertical expandable list where each item can be expanded to inspect its chronological slots, all-day duties/infos, and special appointments status.
   - When opening today's wizard while a saved plan already exists (`todayPlan !== null`), `getInitialWizardStepIndex` jumps straight to the final **Prüfen & Ausspielen** (`review`) summary step so staff can immediately review or jump to any editable section by clicking/tapping anywhere on its summary card (while keeping its *Ändern* button) or via the step menu; entering a step from the overview replaces the bottom Back/Next buttons with a single **Speichern & zurück zur Übersicht** button.
   - The `review` step includes a button-invoked **Display-Vorschau** (`DisplayPreviewModal`, hidden by default) letting staff preview every display with simulated clock before publishing.
2. **Why *Besondere Termine* Comes Before *Aktivitäts-Zuordnung*:**
   - **Full-Slot Overlap** (`appt.startTime <= slot.startTime && appt.endTime && appt.endTime >= slot.endTime`): The client's card in the *Aktivitäts-Zuordnung* drag bar is dimmed/badged as *"Verplant (Ganzer Zeitraum)"* and does **not** trigger an unassigned-client warning.
   - **Partial Overlap** (any other time overlap between `appt` and `slot`, e.g., Group Activity `14:00–16:00` Board Games + Appointment `14:45–14:55` Brush Teeth):
     - In the Wizard, the client's card displays a compact appointment badge (`14:45 Zähneputzen`).
     - In the **Group Activity View on Displays**, that appointment (`14:45–14:55` + pictogram + label) renders **directly beneath/next to that client's portrait inside the Group Activity card**.
     - In the **Single-Client View on Displays**, partial overlaps follow three temporal shapes:
       1. *Leading boundary overlap* (`appt.startTime <= slot.startTime < appt.endTime < slot.endTime`, e.g. `13:30–14:15` or `14:00–14:30` Therapy at the start of `14:00–16:00` Activity): render the appointment **before** the slot and push the slot's displayed start time to `appt.endTime` (`14:15–16:00` / `14:30–16:00`).
       2. *Trailing boundary overlap* (`slot.startTime < appt.startTime < slot.endTime <= appt.endTime`, e.g. `15:30–16:00` or `15:30–16:15` at the end of `14:00–16:00`): trim the slot's displayed end time to `appt.startTime` (`14:00–15:30`) and render the appointment **after** the slot.
       3. *Interior overlap* (`slot.startTime < appt.startTime` and `appt.endTime < slot.endTime`): render the appointment **next to** the slot/symbol area it falls into temporally.
     - Unassigned activity slots on the **Single-Client View** render a neutral **"Freie Zeit"** placeholder rather than disappearing.

### 5. Distinct Per-Display URLs, Model A Display-Centric Routing & Multi-Language Displays
- Each registered `Display` receives an opaque, permanent URL: `/display/:displayId` (e.g., `/display/disp-1`).
- **Model A (Display-Centric Base View + Optional Client-Agnostic Template View Presets):** Physical `Display` rows own `language`, `viewType` (`group_overview`, `single_client`, `current_item_focus`, `custom_sections`), `viewConfig` (layout, window, sections/slots, focus slot), and `targetClientId`, so every display automatically adapts to whichever *Tagesablauf* is chosen during daily planning. Optional template-level `views` inside `data/templates/<slug>.json` remain strictly client-agnostic presets (no `targetClientId`), while `display_view_assignments` binds physical displays (with optional per-assignment `targetClientId`) to a template view preset when needed.
- **Per-Display Localization:** Displays support 7 bundled LTR languages (`de`, `en`, `tr`, `uk`, `ru`, `pl`, `fr`) plus custom language codes for imported symbol libraries via an isolated display dictionary (`displayLocales.ts`) and `resolveLocalizedSymbolLabel` / slot & duty translations—never mutating the German Admin UI's `i18next` state.
- Kiosk resilience:
  - Auto-rollover timer at `00:00` midnight requests the new day's projection.
  - Calm TEACCH waiting screen (weekday color header, current date & clock, *"Tagesplan wird vorbereitet"*) when today has no published plan yet.
  - `localStorage` caching of the last received `DisplayRenderPayload` so brief Wi-Fi/LAN restarts never flash an error page at residents.
  - **Strict Zero-Scrollbar & Zero-Overflow Guarantee:** Read-only display routes (`/display/:displayId` via `PlanDisplayPage`) lock `html`/`body` overflow to `hidden` while mounted, render inside a `fixed inset-0 h-dvh w-screen overflow-hidden` shell in `DisplayViewRenderer` (without any internal `overflow-*-auto` scroll areas), and wrap `<main>` content in `AutoFitContainer` (`ResizeObserver` + binary-search uniform `scale()` fitting in `DisplayViewRenderer` and `DisplayPreviewModal`) so TV and wall-tablet displays never show scrollbars or clip content.

---

## Phase Roadmap Overview

```mermaid
flowchart LR
    P1["Phase 1<br/>Thin E2E Slice in DDEV<br/>(Big-Tile UX, Role Separation,<br/>Zero-Lag DnD, 1 Live Display)"] --> P2["Phase 2<br/>People Photos (DSGVO),<br/>.zip Symbol Libraries &<br/>Smart Symbol Picker v1"]
    P2 --> P3["Phase 3<br/>All Slot Types, Appointments<br/>& Group-Level Duties"]
    P3 --> P35["Phase 3.5<br/>Lunch Room TV & Client Room<br/>Portrait Views & Wizard Refinements"]
    P35 --> P36["Phase 3.6<br/>People Redux:<br/>Schedules, Guests, Absences &<br/>Recurring Appointments"]
    P36 --> P37["Phase 3.7<br/>Installable Web App (PWA) &<br/>Always-On Kiosk Mode"]
    P37 --> P4["Phase 4 / v2<br/>Portable Tagesablauf Builder,<br/>Focus Views, Per-Display<br/>Language & Routing"]
    P4 --> P45["Phase 4.5<br/>Split-Pane Symbol Picker,<br/>137-Card Library & Slot-Weighted Ranking"]
    P45 --> P46["Phase 4.6<br/>Modular Symbol Packs (ARASAAC),<br/>Remove Built-in & conceptKey,<br/>B-Scale Performance"]
    P46 --> P49["Phase 4.9<br/>Visual Design Specification<br/>(Plan E Visual Identity)"]
    P49 --> P5["Phase 5<br/>Per-Display Dynamic<br/>2D Override Stage"]
    P5 --> P6["Phase 6<br/>Accessibility Polish, Offline AI<br/>Symbol Search, E2E & Seed CLI"]
```

---

## Phase Index

Detailed per-phase implementation scopes and specifications live in [`docs/phases/`](docs/phases/). Read only the phase file(s) relevant to your current task to save context, and consult additional phase files later if cross-phase details are unclear.

| Phase | Title | Status | Key Topics | File |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | End-to-End Thin Vertical Slice in DDEV | Completed + Refined | DDEV Node 22 setup, monorepo (`shared`/`server`/`client`), SQLite + Fastify + WebSocket pipeline, Big-Tile Admin UI, Staff/Client separation, `AssociationCard`, `MealSlotEditor`, zero-lag DnD, initial read-only display | [phase-1.md](docs/phases/phase-1.md) |
| **Phase 2** | People Photos (DSGVO), Extensible Symbol Libraries & Smart Symbol Picker v1 | Completed | DSGVO person photo uploads + 512px downscaling & deletion, `.zip` symbol library import/export (`fflate`), `conceptKey` priority deduplication, `409` reference guards, `ddev seed`, step-by-step wizard refactor, iPad-optimized DnD & `WizardDragOverlay` | [phase-2.md](docs/phases/phase-2.md) |
| **Phase 3** | All Slot Types, Appointments-Before-Groups & Group-Level Duties | Completed | All 4 slot types (`meal`, `activity` + `allowAlternative`, `duty`, `info`), `Besondere Termine` (`endsDay`, partial/full/between-slot overlap), group-level `DutiesSetupPage` & `longest_since`/`random` auto-assignment | [phase-3.md](docs/phases/phase-3.md) |
| **Phase 3.1** | Wizard Step Flavor Texts, Further-Information Modal & Slot/Duty Hints | Completed | `WizardStepInfoBar` 1-line flavor strip, zero-layout-shift **Mehr erfahren** modal, admin-editable `TemplateSlot.wizardHint` & `Duty.description` | [phase-3.1.md](docs/phases/phase-3.1.md) |
| **Phase 3.5** | Parameterized Views (Lunch Room TV & Client Room Tablet) & Wizard Refinements | Completed | `16:9` Lunch Room TV (*Jetzt & Als Nächstes*, single-row content-fitted group cards), Portrait Client Room Tablet (*Freie Zeit*, boundary-trimmed partial overlaps, *Dein Dienst*), `SquareSymbolCard`, `FittedCardLabel` hyphenation | [phase-3.5.md](docs/phases/phase-3.5.md) |
| **Phase 3.6** | People Redux — Presence Modes, Schedules, Planned Absences, One-Day Guests & Recurring Appointments | Completed | `regular`/`irregular`/`adjacent` presence modes, fixed weekdays, planned absences, ephemeral multi-day guests (`validForDate`/`validUntilDate`) & auto-purge, client recurring appointments (*Serientermine*), wizard `+` tabbed overlay & `AlwaysVisibleScrollArea` | [phase-3.6.md](docs/phases/phase-3.6.md) |
| **Phase 3.7** | Installable Web App (PWA) & Always-On Kiosk Mode | Completed | Air-gapped app icons & Service Worker, per-display dynamic manifests (`/api/displays/:displayId/manifest.webmanifest`), `useDisplayKiosk` Wake Lock + gesture fullscreen, safe-area insets & zoom locking, `AppInstallGuideModal` | [phase-3.7.md](docs/phases/phase-3.7.md) |
| **Phase 4** | Portable Tagesablauf v2 Builder, Focus Detail Views, Per-Display Language & Model A Routing | Completed | File-backed `plan-e-template-v2` JSON templates (`data/templates/<slug>.json`), `TemplateFileStore` (`fs.watch` live rollout, import/export & conflict resolution), 15-min drag-and-resize timeline, `current_item_focus` & `custom_sections`, 7-language displays, Model A routing, `AutoFitContainer`, `DisplayPreviewModal` | [phase-4.md](docs/phases/phase-4.md) |
| **Phase 4.5** | Split-Pane Symbol Picker, 137-Card Library & Template→Slot Usage Ranking | Completed | Split-pane tablet-first `SymbolPickerModal` (`⭐ Häufig hier`, category rail, subcategory filter chips, global search, floating upload), initial 137 TEACCH SVGs across 10 categories (replaced in Phase 4.6), `categoryMeta` colors/images, `template → slot` weighted usage history & seed | [phase-4.5.md](docs/phases/phase-4.5.md) |
| **Phase 4.6** | Modular Symbol Pack Importer (ARASAAC + Local Folder), Placeholder & `conceptKey` Removal, Hierarchical Multi-Category Tree & B-Scale Performance | Completed | Pluggable `SymbolPackAdapter` (`arasaac` 7-lang/500px WebP/full German category tree + `local-folder` for METACOM/TEACCH), `categoryPaths: string[][]` multi-category arbitrary-depth tree (breadcrumbs + drill-down chips + unique counts), removed `lib-builtin` & `conceptKey` deduplication, label-first template refs, library-agnostic `randomPlan.ts`, SQLite indexes, `GET /api/symbols/search`, debounced/incremental picker (72-tile batches) & paginated admin browser (60/page) | [phase-4.6.md](docs/phases/phase-4.6.md) |
| **Phase 4.9** | Visual Design Specification („Wohnzimmer × Magnettafel“) | Completed | Self-hosted `Fraunces` + `Plus Jakarta Sans` + `IBM Plex Mono`, dotted magnetic canvases & multi-layer warm surfaces, reusable `client/src/components/ui/` primitives (`Button`, `Card` Header/Subheader/Content/Footer, `ListActionRow`, `RadioOptionCard`), Nordic Fokus-Fluss Startseite & TV/Tablet displays, Magnettafel 2-col Special Appointment Card-Builder (preserving `-- ODER --` radio cards), Left-Rail + Pinboard Activity DnD with 3-level overflow spec & dynamic Trash Drop-Zone, preserved Phase 4.5 Symbol Picker layout, full extrapolation & contradiction audit ([Final Design Board](docs/design/phase-4.9-final-design-board.html)) | [phase-4.9.md](docs/phases/phase-4.9.md) |
| **Phase 5** | Per-Display 2D Override Mode (Dynamic-Resolution Stage) | Planned (Spec Finalized) | Dynamic per-display viewport tracking (`lastKnownWidth`/`Height`), fixed live TEACCH header, full-view materialization, explicit-publish 2D editor (`OverrideEditorPage`), Wizard Review / Displays / Dashboard entry points, DSGVO re-resolution, `409 OVERRIDES_EXIST` guard | [phase-5.md](docs/phases/phase-5.md) |
| **Phase 6** | TEACCH Accessibility, Intelligent AI Symbol Search, E2E Suite & Seed CLI | Planned | Offline fuzzy + AI semantic symbol search (`intelligentSymbolSearch`), dormant Web Speech API TTS hook, interactive square face cropper (`512×512`), `seedDemo` CLI, full air-gapped build verification | [phase-6.md](docs/phases/phase-6.md) |
