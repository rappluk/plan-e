# Implementation Plan: Plan E (6-Phase Vertical-Slice Plan)

## Goal & Architectural Principles
Build the **Plan E** prototype (`1 Server → 1 Wohngruppe → 1 Admin → X Displays`) as an air-gapped, LAN-capable web application developed strictly inside **DDEV**.

### Locked-In Tech Stack
- **Local Dev Environment:** **DDEV only** (`nodejs_version: "22"`, `omit_containers: [db]`). All `npm`, build, migration, and test commands run strictly via `ddev exec ...`.
- **Monorepo:** npm workspaces (`@plan-e/shared`, `@plan-e/server`, `@plan-e/client`).
- **Backend:** Node.js + TypeScript + Fastify (`@fastify/websocket`, `@fastify/multipart`, `@fastify/static`) + `fflate` (fast zero-native-dep `.zip` pack/unpack for symbol libraries).
- **Database:** SQLite (`better-sqlite3` + Drizzle ORM + SQL migrations in `data/plan_e.db`) + local disk media (`data/uploads/`, `data/libraries/`).
- **Frontend:** React 19 + TypeScript + Vite (`client/vite.config.ts` enables `server.watch.awaitWriteFinish` so Vite does not read and cache empty 0-byte modules mid-write on DDEV bind mounts) + Tailwind CSS v4 + `@dnd-kit/core` (using `<DragOverlay>` with instant `dropAnimation={null}` on valid drops and smooth return interpolation on invalid drops) + `lucide-react`.
- **Localization:** Bundled `i18next` + `react-i18next` (`de` primary, `en` secondary; zero external fetches), shared UTC-safe localized date formatters in `shared/src/dateFormat.ts` (`resolveDateLocale`, `formatLocalizedDate` → e.g. `29.11.2026` for `de`, `formatLocalizedShortDate` → e.g. `11. Nov.` for `de` / `Nov 11` for `en`; keeping ISO `YYYY-MM-DD` strictly for routes/APIs), plus per-display language selection in Phase 4.

---

## Core Domain Rules & Edge-Case Specifications

> [!WARNING]
> **DDEV-Only Rule:** Never run `npm install`, `node`, or `vitest` on the host machine. `better-sqlite3` compiles a native Linux C++ addon inside the DDEV container; host execution would mismatch binary ABIs.

### 1. Strict Staff vs. Client Separation & Visual-First Hierarchy
- **Reserved Role Frame Colors & Uniform Square Card Geometry (Never Randomized Per Person):**
  - **Employees (*Mitarbeiter*):** Emerald (`#059669`) border + circular (`rounded-full`) portrait frame inside a square (`aspect-square`) `PersonAvatar` card (clean portrait + name only—no briefcase corner badge and no role subtitle text).
  - **Clients (*Klienten*):** Blue (`#2563eb`) border (or Teal for due clients in Duty steps) + circular (`rounded-full`) portrait frame inside a square (`aspect-square`) `PersonAvatar` card (clean portrait + name only—no client/room subtitle text).
  - **Symbols & Non-Person Display Cards:** Square (`aspect-square`) outer `SquareSymbolCard` with square/rounded-square (`aspect-square rounded-lg/xl`) image frames; both person and symbol cards use `FittedCardLabel` (max 2 lines with `lang`-scoped CSS hyphenation `.card-label-hyphen` and `ResizeObserver`-driven font step-down so labels never clip or push images).
- **Separate Pools Everywhere:**
  - Separate non-technical management pages (`/admin/staff` vs. `/admin/clients`) organized into category tabs (*Stammteam*/*Stammklienten*, *Nachbargruppe*, *Besuch (Einmalig)*) with clean modal creation (`AddPersonModal`), touch-friendly full-width card actions, and confirmation-guarded deletion.
  - Separate attendance pages in the wizard (`1. Anwesenheit: Mitarbeiter` and `2. Anwesenheit: Klienten`), splitting system-absent / Springer people into a dedicated **„Abwesend / Springer“** row below the regularly present pool.
  - Separate sticky Client drag source pool without redundant header text (employees come prefilled in the `n` side-by-side groups and can be dragged between cards or added via visual `+` placeholder cards—no redundant sticky Staff bar) AND separate visual Staff/Client display bands on every wizard editor card (emerald Staff band on top, blue Client band directly below, each offering a `+` placeholder card with a portrait picker popover), where the entire group card container acts as a unified drop target that highlights both the card and the matching Staff/Client subarea and routes dropped people into the corresponding band, while the trailing `+` card acts both as a click-to-add button and a drop target that creates a new group pre-populated with the dropped person.
  - **Read-Only Display Group Cards (`DisplayViewRenderer`):** Multiple group/appointment cards within a slot sit **side-by-side in a single horizontal row** aligned at the top; specifically on the Speisesaal (`group_overview` / `tv_landscape`) view, activity group cards use **content-fitted background widths (`w-fit min-w-0 shrink`)** in a single non-wrapping horizontal row with `justify-evenly` spacing along a central vertical axis (with meals, single-symbol cards, sub-steps, and callouts centered as well)—never overflowing into neighboring areas or wrapping into multiple group rows, and shrinking horizontally while wrapping internal portraits vertically in tight/many-group emergencies while preserving the strict zero-scroll one-screen `AutoFitContainer` design. Each group card uses a centered **3-row layout** without inner green/blue container boxes or text headers (*Begleitung* / *Teilnehmer*): **Row 1 (top): Employees**, **Row 2 (middle): square Activity `SquareSymbolCard`(s)** (with a compact circular `<CloudRain />` icon badge between primary and alternative tiles instead of a wide text banner), and **Row 3 (bottom): Clients** (relying on the reserved emerald vs. blue circular `PersonAvatar` frames, with partial-overlap appointments stacked directly beneath the respective client's portrait at matching width).
- **Visual-First Proportions:** Pictograms (`h-32`–`h-36`) and person portraits (`h-14`–`h-28`) dominate over text labels across Admin, Wizard, Symbol Picker, and Displays.
- **Non-Technical Big-Tile UX (2-Level Menu Hierarchy):** The Admin homepage (`/admin`) keeps **Heute planen** prominent as the first-class hero tile and groups secondary management areas into two dedicated sub-menu pages instead of dense technical tables or cluttering daily planning: **Personen und Dienste verwalten** (`/admin/people-duties` → *Mitarbeiter*, *Klienten*, *Dienste*) and **Administratorbereich** (`/admin/system` → *Symbolbibliotheken*, *Tagesabläufe*, *Plan-Displays*). Each sub-menu features a calm notice explaining that it is not part of daily planning, and child pages link back to their parent sub-menu.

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

How every concept maps onto `AssociationCard`:
| Domain Concept | Card Multiplicity | `symbols` | `staffIds` | `clientIds` | Time / Label |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Symbol–Person Assoc. (Phase 1)** | `1..N` cards | `1` primary | `0..N` | `0..N` | From slot |
| **Meal Card (`meal`, Phase 1)** | `1` card | `1` locked `primary` meal symbol + `0..N` optional `food` items (with optional `customLabel`) | `[]` (no people) | `[]` (no people) | From slot |
| **Simple Symbol Slot** | `1` card | `1` primary | `[]` | `[]` | Optional label |
| **Activity Group (+ Alt)** | `1` card per group | `1` primary (+ `1` `alternative`) | `0..N` (supports staff-less, co-led & multi-group) | `0..N` (multi-group allowed) | From slot |
| **Duty (*Dienst-Zuweisung*)** | `1` card | Duty's `symbolId` | `[]` | `0..N` assigned clients | Duty name |
| **Special Appointment (*Besonderer Termin*)** | `1` card per appointment | `1` primary | `[]` | `1..N` target clients | Required `startTime`, optional `endTime` & `label` |

### 3. Deletion, Privacy (DSGVO) & Live Template Rollout Rules
- **Person Deleted (Immediate DSGVO Erasure):**
  - Hard-deletes the row in `people`, deletes their uploaded photo file from `data/uploads/people/`, and hard-deletes all their rows in `duty_assignments`.
  - Plans do **not** cascade-delete when a person is erased: whenever the projection engine encounters a `personId` in a current/future `DailyPlan` or `DisplayOverride` that no longer exists in `people`, it substitutes a localized placeholder `{ id: 'deleted', name: t('common.unknownPerson'), isPlaceholder: true }` (*"Unbekannte Person"*).
- **Symbol Deleted (Reference Guard):**
  - Checks references across `templates` (`template_slots`), `duties`, and `daily_plans` / `display_overrides` where `date >= today`.
  - If referenced anywhere, returns `409 Conflict` listing the exact templates/duties/plans blocking deletion. Otherwise hard-deletes the DB row and any custom uploaded image file.
- **Template (*Tagesablauf*) Edited (Live Rollout):**
  - `DailyPlan` references live `template_slots` by `slotId` (no frozen snapshot).
  - Saving template edits immediately re-projects and broadcasts over WebSockets if today uses that template: unchanged `slotId` entries preserve their daily content; deleted slots drop their content; newly added slots render empty until filled by stepping through *Heute planen* again.
- **Template Deleted:**
  - Checks if any `DailyPlan` (`date >= today`) uses the template. If so, returns usage details and requires explicit force-confirmation (`?force=true`, which clears affected current/future plans); otherwise deletes immediately.

### 4. Wizard Step Order & Appointment ↔ Group Activity Overlap Rule
1. **Dynamic Step-by-Step Wizard Order (`buildWizardSteps`):** `1. Anwesenheit: Mitarbeiter → 2. Anwesenheit: Klienten → [3. Tagesablauf (if multiple templates)] → [4. Besondere Termine (if enabled)] → Focused step per daily-prompted Chronology, Sub-Chronology & Plan-Info slot (sorted by section & sortOrder; skipping fixed slots such as fixed Breakfast/Tea-time) → Final Step: Prüfen & Ausspielen`.
   - Every slot step shows only that single slot, hiding the sticky Client drag pool for person-less slot types (`meal`, `simple_symbol`) and showing the current section header in a compact single-row responsive sticky top bar with an adjacent step-switcher dropdown menu + Quick-Save button during mid-day edits.
   - Slots that define nested `subSteps` render a **collapsed-by-default `"Einzelschritte anpassen"` panel** inside the slot step (requiring zero extra clicks on normal days) so staff can optionally toggle steps on/off, edit labels/durations, swap symbols, or add a temporary step for today.
   - When opening today's wizard while a saved plan already exists (`todayPlan !== null`), `getInitialWizardStepIndex` jumps straight to the final **Prüfen & Ausspielen** (`review`) summary step so staff can immediately review or jump to any editable section by clicking/tapping anywhere on its summary card (while keeping its *Ändern* button) or via the step menu; entering a step from the overview replaces the bottom Back/Next buttons with a single **Speichern & zurück zur Übersicht** button.
   - *(Planned future refinement on `review`: a button-invoked **Display-Vorschau** switcher, hidden by default, letting staff preview individual display views before publishing.)*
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
- **Model A (Display-Centric Base View + Optional Per-Template Special Views):** Each `Display` owns its `language`, `viewType` (`group_overview`, `single_client`, `current_item_focus`, `custom_sections`), `viewConfig` (layout, window, sections, `showSubSteps`), and `targetClientId`, so it automatically adapts to whichever *Tagesablauf* is chosen during daily planning. Optional template-specific `template_views` + `display_view_assignments` can still override a display for a specific template (e.g., pinned `focusSlotId` or hand-picked `includedSlotIds`).
- **Per-Display Localization:** Displays support 7 bundled LTR languages (`de`, `en`, `tr`, `uk`, `ru`, `pl`, `fr`) plus custom language codes for imported symbol libraries via an isolated display dictionary (`displayLocales.ts`) and `resolveLocalizedSymbolLabel` / slot & duty translations—never mutating the German Admin UI's `i18next` state.
- **Nested Sub-Step (`TemplateSlot.subSteps`) Precedence:**
  1. View default (`TemplateViewConfig.showSubSteps`, e.g. `false` on Lunch Room, `true` on Client Room)
  2. Per-Display override (`display_view_assignments.showSubStepsOverride`, if non-null)
  3. Optional per-sub-step `targetClientIds` (`[]` = visible to all clients when enabled; non-empty = only when the display's `targetClientId` is included)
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
    P3 --> P35["Phase 3.5<br/>Lunch Room TV & Client Room<br/>Portrait Views, Sub-Steps &<br/>Wizard Refinements"]
    P35 --> P36["Phase 3.6<br/>People Redux:<br/>Schedules, Guests, Absences &<br/>Recurring Appointments"]
    P36 --> P37["Phase 3.7<br/>Installable Web App (PWA) &<br/>Always-On Kiosk Mode"]
    P37 --> P4["Phase 4<br/>Template Builder, Focus Views,<br/>Per-Display Language & Routing"]
    P4 --> P5["Phase 5<br/>Per-Display 1920x1080<br/>2D Override Stage"]
    P5 --> P6["Phase 6<br/>Accessibility Polish, Offline AI<br/>Symbol Search, E2E & Seed CLI"]
```

---

## Phase 1: End-to-End Thin Vertical Slice in DDEV (Completed + Refined)

**Goal:** Stand up the entire DDEV + Monorepo + SQLite + Fastify + WebSocket + React + Tailwind + `i18next` pipeline and prove the complete loop from **Non-Technical Big-Tile Admin → Wizard → SQLite → WebSocket → Read-Only Display** using a starter *Tagesablauf* (`symbol_person_assoc`).

### Implemented Scope (Phase 1)
- `.ddev/config.yaml`, `.ddev/docker-compose.ports.yaml` & `.ddev/start-dev.sh`: DDEV Node 22 environment with `plan-e-dev` daemon, `https://plan-e.ddev.site` HTTP/WSS routing, and fixed `0.0.0.0:8080:5173` host port mapping so direct `IP:port` / LAN URLs remain stable across `ddev restart`s.
- `@plan-e/shared`: Zod schemas (`ROLE_COLORS`, `Person`, `SymbolItem`, `AssociationCard` with `food` role & `customLabel`, `SlotType` including `'meal'`, `DailyPlan`, `DisplayRenderPayload`).
- `@plan-e/server`: SQLite WAL DB with idempotent column & starter-slot migration, 22 built-in TEACCH SVG pictograms (including 8 food/drink symbols), Fastify REST + WebSocket hub, meal slot projection (locked meal symbol + `0..N` food symbols, zero people), and DSGVO hard-delete + *"Unbekannte Person"* substitution.
- `@plan-e/client`:
  - Non-technical Big-Tile Homepage (`AdminDashboard`) with `AdminHeader` rendering the air-gapped path-converted `client/public/plane.svg` brand logo (also wired as the favicon in `client/index.html`, without the redundant `app.subtitle` subheader), linking to `/admin/plan/:date`, `/admin/staff`, `/admin/clients`, `/admin/displays` (+ preview tiles for upcoming phases).
  - Separate Employee (`StaffManagementPage`) and Client (`ClientsManagementPage`) creation/management pages with clean portrait+name cards (`PersonAvatar` with emerald rounded-square vs. blue circle frames, no badges or subtitles).
  - `PlanningWizardPage` with compact Employee & Client Attendance pools (without above-widget hint text), sticky Client drag pool (with prefilled Employee groups), separate green/blue drop slots on `symbol_person_assoc` cards, dedicated `MealSlotEditor` (locked meal symbol + `0..N` optional food icons/labels, no people), giant visual symbol buttons, and zero-lag `<DragOverlay dropAnimation={null}>` DnD.
  - Read-only `PlanDisplayPage` (`/display/:displayId`) with giant pictograms, dedicated meal card layout, separated Staff/Client bands, 30s **"JETZT"-Indikator**, offline `localStorage` fallback, and midnight rollover.

---

## Phase 2: People Photos (DSGVO), Extensible Symbol Libraries & Smart Symbol Picker v1 (Completed)

**Goal:** Add local photo uploads for Staff & Clients, full multi-library `.zip` Symbol Management, reference-guarded deletion, and **Context + Frequency-Aware Symbol Picking**.

### Implemented Scope (Phase 2)
- `@plan-e/shared`: Added `UpdatePersonInputSchema`, `CreateLibraryInputSchema`, `UpdateLibraryInputSchema`, `ReorderLibrariesInputSchema`, `UpdateSymbolInputSchema`, `RecordSymbolUsageInputSchema`, `SymbolUsageStatSchema`, `SymbolReferenceSchema`, `LibraryZipManifestSchema` (with optional `conceptKey`), `conceptKey`/`validForDate`/`translations` on `SymbolItemSchema`, and `priority` on `SymbolLibrarySchema`. Added `symbolRanking.ts` (`rankSymbolsForPicker`, `normalizeSearchText` with German umlaut folding, `inferPreferredCategory`) and `wizardSteps.ts` (`buildWizardSteps`, `slotAcceptsPeople`).
- `@plan-e/server`:
  - Idempotent SQLite migration adding `symbol_libraries.priority`, `symbols.concept_key`, `symbols.valid_for_date`, `symbols.translations_json`, and `symbol_usage_stats`.
  - Assigned canonical `conceptKey`s to all 22 built-in starter symbols (`meal:lunch`, `activity:walk`, etc.).
  - `server/src/scripts/seedPeople.ts` + `.ddev/commands/web/seed`: Added `ddev seed` / `ddev exec npm run seed` (`--reset` supported) to seed 4 random employees (`staff`) and 10 random clients (`client`) along with gender-matched portrait photos fetched from `randomuser.me` into `data/uploads/people/` (with graceful warning and fallback to initials when offline), plus plausible past `duty_assignments` dates for all existing duties (clearing stale duty exclusions on `--reset`).
  - `server/src/routes/people.ts`: `PUT /api/people/:id`, `POST /api/people/:id/photo`, `DELETE /api/people/:id/photo`, and DSGVO `DELETE /api/people/:id` (unlinks photo on disk + erases `duty_assignments`).
  - `server/src/services/symbolService.ts`, `repository.ts`, `projectionService.ts`, & `routes/libraries.ts`: Multi-library CRUD, `POST /api/libraries/reorder` priority ordering, `conceptKey` deduplication in picker and automatic icon swapping on displays, custom symbol upload (`POST /api/symbols`, supporting permanent vs. one-off `validForDate`), metadata editing, image replacement, `409 Conflict` reference guard (`findSymbolReferences`), `fflate` `.zip` library export/import (`plan-e-symbol-library-v1`), and `POST /api/symbols/usage` tracking.
- `@plan-e/client`:
  - `PersonManagementView.tsx`: Category tabs (`core`, `adjacent`, `ephemeral`) with count badges and per-tab empty states (defaulting to *Stammteam* / *Stammklienten*), photo selection on creation, unified full-width split-action photo button (`min-h-[44px] w-full` with vertical divider and integrated `min-w-[44px]` trash delete trigger when a photo exists), full-width stacked touch action buttons (`Photo` & `Edit`), and a large `44×44px` top-right `<Trash2 />` button opening a portal delete confirmation modal before DSGVO deletion, while keeping `PersonAvatar` clean (portrait + name only).
  - `SymbolPickerModal.tsx`: Smart Symbol Picker v1 with **"Häufig gewählt"** top strip, suggested category boosting, umlaut-tolerant synonym/translation search, dynamic category `<datalist>`, and inline **"+ Eigenes Symbol"** upload with **"Dauerhaft" vs. "Nur für diesen Tag"** toggle.
  - `LibrariesSetupPage.tsx` (`/admin/libraries`): Activated via the **Symbolbibliotheken** big tile on `AdminDashboard.tsx`, featuring priority reordering (`↑`/`↓`), `.zip` import/export, dynamic category & `conceptKey` inputs, dynamic multi-language translation rows (`lang → label`), and read-only `customProps` display.
  - `AdminDashboard.tsx` & `DELETE /api/plans/:date`: Added a **Heutigen Plan zurücksetzen** button with 2-step inline confirmation on the homepage hero tile whenever today has a saved plan (`data.todayPlan !== null`), clearing `daily_plans`, `display_overrides`, and `duty_assignments` and broadcasting live to revert displays to `unplanned`.
  - `PlanningWizardPage.tsx` & `@plan-e/shared` (`wizardSteps.ts`): Refactored into a step-by-step wizard powered by `buildWizardSteps` (with separate consecutive `attendance_staff` and `attendance_clients` steps, plus two separate clickable summary cards on the review step), prompting each `prompt_daily` chronology, sub-chronology, and plan-info slot individually on its own focused step (showing the label-free sticky Client drag pool only when `slotAcceptsPeople` is true—with a green checkmark badge and muted portrait styling for clients already assigned to at least one group, and consistent top-left `-top-1.5 -left-1.5` badge placement for both unassigned `!` and assigned `✓` badges; no separate Staff bar since employees come prefilled in the `n` groups and can be moved across cards via drag & drop or added additively via visual `+` placeholder cards with a portrait picker popover), with a compact single-row responsive sticky current-section header (section & time badges, omitting redundant slot progress text) and an adjacent step-switcher dropdown menu for quick back/forward navigation, Quick-Save during edits, automatic prefilling of `n` groups (one per present employee) for activity-planning slots (`symbol_person_assoc`, `activity_group`, `activity_group_alt`) synced with employee attendance, draggable assigned person cards (`DraggableAssignedPerson` for both staff and clients, with `removeIcon="trash"` passed to `PersonAvatar` for assigned employees in `AssociationCardEditor`, using `assignStaffToCardInSlot` / `assignClientToCardInSlot` when dropped anywhere on a whole `AssociationCardEditor` container—highlighting both the outer card and the matching green/blue `RoleDropZone` subarea—to move people out of source cards and destroy empty source cards while keeping source cards that still have symbols, people, or labels, or using `assignPersonToNewCardInSlot` when dropped onto the trailing `AddGroupDropButton` `+` area to automatically create and scroll to a new group card) with instant `dropAnimation={null}` on valid drops and smooth `@dnd-kit` `<DragOverlay>` return interpolation back to the source when dropping a portrait onto an invalid/non-droppable target, plus a slide-up bottom `TrashDropZone` (prioritized by `trashAwareCollisionDetection` with `MeasuringStrategy.Always`, using `removePersonFromCardInSlot` to remove the person and auto-remove completely empty groups while always keeping at least one card, alongside existing click-to-remove buttons) as well as a `ClientPoolDropZone` wrapper around the sticky Client Pool across both activity and duty slots so dragging an assigned client back into the pool also removes them from their source card (dual removal gestures), alongside draggable materialized activity symbols (`primary` & `alternative`) that can be moved or swapped between group cards/symbol slots, dropped onto `+` to create a new group, or dropped onto the bottom `TrashDropZone` to remove (with smooth return interpolation on invalid drops), alongside additive multi-group & co-led employee assignment via `+` quick-assign, compact group cards with a dedicated top thumb-edge area for the group delete button (`Trash2`) so it cannot be mistaken for the activity delete button—triggering a delete confirmation dialog when deleting a group card changed from its initial population while untouched cards delete immediately—and a smooth 240ms exit collapse animation (`exitingCardIds` + `scheduleCardExit` + `commitPersonCardTransition`, with gap-canceling margins, disabled droppable during exit, and `stripExitingCards` guard on save/publish) whenever a group card vanishes (deleted or emptied via drag-out), side-by-side horizontal group card layout with fixed uniform `w-[326px]` card width (preventing width jumps when portraits wrap to a second row), high-contrast solid blue (`bg-blue-600 text-white`, `h-12 w-12`, `shadow-lg`) side-mounted left/right scroll arrows in `HorizontalGroupsTrack`, edge fade indicators, visible scrollbar with conditional bottom padding, and an inline `+` add-group card/drop-target (`AddGroupDropButton`) pinned always-onscreen on the right edge when horizontal group cards overflow, a red warning text at the bottom of activity-planning steps showing how many present employees are not assigned to any group, automatic omission of untouched prefilled staff-only cards in Review/Publish, and a **Prüfen & Ausspielen** summary step (opened immediately via `getInitialWizardStepIndex` when today already has a published plan, rendering activity slot groups in a clear 2-row layout: Row 1 emerald-tinted Employees, Row 2 blue-tinted Clients), using a viewport-fit `min-h-dvh` flex-column layout with in-flow `sticky bottom-0` floating Back / Continue (or Publish) buttons and a flush compact sticky Client pool so vertical scrolling only occurs as a last resort without phantom bottom overflow, plus a top-left Home icon button—and matching attendance-step *Mitarbeiter verwalten* / *Klienten verwalten* links—triggering a prominent Save/Discard confirmation modal when leaving with unsaved changes (saving `'preplanned'` drafts without triggering duty history sync in `PUT /api/plans/:date` and showing draft state on `AdminDashboard`). Cross-browser desktop & touch drag uses unified `PointerSensor` (`distance: 5`), suppresses iOS Safari long-press image callouts/previews (`pointer-events-none select-none` + `draggable={false}` on avatar/button `<img>` elements plus global/`.touch-drag-item` `-webkit-touch-callout: none` & `-webkit-user-drag: none`), blocks `contextmenu`/`dragstart` on draggable chips, locks selection/overscroll via `body.is-dragging`, removes CSS `scroll-smooth` on the horizontal groups track so `@dnd-kit` auto-scroll does not stutter, stops `onPointerDown`/`onMouseDown`/`onTouchStart` propagation on `PersonAvatar` remove buttons, and closes popovers/step menus via `pointerdown` for reliable iOS whitespace dismissal.

---

## Phase 3: All Slot Types, Appointments-Before-Groups & Group-Level Duties (Completed)

**Goal:** Expand the Planning Wizard and Projection Engine to support all slot types from `big_picture.md`: `simple_symbol`, `activity_group`, `activity_group_alt` (side-by-side rain/alternative), `Besondere Termine` (chronology-integrated partial/full/between-slot rendering), and group-level `Dienst-Zuweisung` (multi-client capacity, opt-out exclusions, and history-based auto-assignment).

### Implemented Scope (Phase 3)
- `@plan-e/shared`:
  - `shared/src/appointmentOverlap.ts`: Shared `classifyAppointmentOverlap` (`none`/`partial`/`full`), `getClientSlotAppointmentState` (wizard full-overlap dimming & partial-overlap pills), `hasClientEndedDayBeforeSlot` (`endsDay` early-leaving filter), and `buildChronologyTimeline` (chronological interleaving of between-slot appointments).
  - `shared/src/schemas.ts`: Added `DutySchema`, `CreateDutyInputSchema`, `UpdateDutyInputSchema`, `DutyAssignmentRecordSchema`, `DutyAutoAssignModeSchema`, `DutyAutoAssignInputSchema`, `DutyAutoAssignResultSchema`, `DutyHistoryResponseSchema`, `endsDay` on `AssociationCardSchema`/`ProjectedCardSchema`/`EmbeddedAppointmentSchema`, `ProjectedCardSchema.isSpecialAppointment`, and `BootstrapPayloadSchema.duties`.
  - `shared/src/wizardSteps.ts`: Added `setCardSymbolByRole` (independent `'primary'` / `'alternative'` updates), `cleanSpecialAppointmentsForPublish`, `endsDay` cleanup in `cleanSlotEntriesForPublish`, and `duty` / `simple_symbol` configuration & publish cleanup rules.
- `@plan-e/server`:
  - `server/src/db/bootstrap.ts`: Seeded default `duty-kitchen` (*Küchendienst*) and idempotently upgraded `tpl-basic` (`enableSpecialAppointments: true`, `slot-forenoon` → `activity_group`, `slot-afternoon` → `activity_group_alt`, `slot-duty-kitchen` (`duty`, `plan_info`), and `slot-day-info` (`simple_symbol`, `plan_info`)).
  - `server/src/services/dutyService.ts` & `server/src/routes/duties.ts`: Duties CRUD (`GET/POST/PUT/DELETE /api/duties` with `409 DUTY_IN_USE` reference guard), `GET /api/duties/:id/history`, `POST /api/duties/:id/auto-assign` (`longest_since` strictly `< date` + `random` with `excludedClientIds` & `shortfall`), idempotent `syncDutyAssignmentsForPlan` inside `PUT /api/plans/:date`, and DSGVO exclusion scrubbing in `DELETE /api/people/:id`.
  - `server/src/services/projectionService.ts`: Live duty title/symbol projection, `partial` appointment embedding under assigned clients, `full`-slot and unembedded `partial` appointment cards (`isSpecialAppointment: true`, `staff: []`) inside timed chronology slots, `endsDay` pass-through, and chronologically sorted `specialAppointments`.
- `@plan-e/client`:
  - `AdminDashboard.tsx` & `DutiesSetupPage.tsx` (`/admin/duties`): Added big teal **Dienste** tile (and narrowed Phase 4 preview tile to **Tagesabläufe**); full Duty CRUD with a prominent add button opening a `z-40` `AddDutyModal` (`w-[90vw] max-w-2xl max-h-[90dvh]`, below `SymbolPickerModal`'s `z-50`), `assigneeCount` stepper, clickable Client eligibility grid with green checkmark badges and green `Wählbar`/`Eligible` pills for eligible clients plus `<strong>`-bolded `nicht`/`not` in the eligibility flavortext, `409` reference display, and per-client history drawer.
  - `PlanningWizardPage.tsx` & `builtinSymbols.ts`: Added **Besondere Termine** list-only main view (whole appointment box click-to-edit + large external delete button) with a big Add Appointment button and `z-40` `SpecialAppointmentModal` overlay popup (`w-[90vw] max-h-[90dvh]`, matching the 90%-screen sizing across `SymbolPickerModal`, `DisplayPreviewModal`, symbol edit modal, and leave-wizard modal; below `SymbolPickerModal`'s `z-50`) featuring `isDirty` unsaved-changes discard confirmation on Cancel/backdrop/Escape, `DeleteAppointmentConfirmDialog` across all delete entry points (list, modal, blocking-appointment popup), and recurring series deletion (`deleteRecurringAppointment`) with a dedicated second confirmation dialog and local `boot.recurringAppointments` + today's plan cleanup. Appointment drafts start without a preselected symbol (showing a placeholder that opens `SymbolPickerModal` in the new `appointments`/*Termine* category seeded with 6 built-in TEACCH icons: `sym-picked-up` *Abgeholt*, `sym-afternoon-school` *Nachmittagsschule*, `sym-doctor` *Arzttermin*, `sym-visit` *Besuch*, `sym-speech-therapy` *Logopädie*, `sym-hairdresser` *Friseur*), place a 2-mode radio selector (*Bestimmter Zeitraum* vs. *Beendet den Tag für Klienten*) next to the symbol button that switches the row below between *Beginn* & optional *Ende* (+ duration presets including `+45 Min.` and `+1:30 h`) and a single *Zeitpunkt* field using native `<input type="time" step={300}>` (keeping direct keyboard time entry alongside an explicit clear button on `endTime`), and include client multi-select (with emerald checkmark badges on selected clients and muted/greyed-out styling on unselected clients), live overlap preview badges, and **„Beendet den Tag für Klienten“** `endsDay` pruning/badges (where unavailable clients render with a red portrait-overlaid `Weg` overlay showing `ab HH:MM` and the activity name—matching the full-overlap `Verplant` portrait overlay while keeping only partial overlaps in the bottom pill style—and clicking either a `Weg` or `Verplant` portrait opens the `blockingApptNotice` explanation popup showing why the client cannot be scheduled, with a button to open `SpecialAppointmentModal` to change or delete that blocking appointment); side-by-side Primary + Alternative pickers on `activity_group_alt`, portrait-overlaid `Verplant` overlay (showing title, time, and activity name) & partial bottom pills in sticky Client pool/cards, and `DutySlotEditor` with automatic `longest_since` prefill, one-click `Vorschlag (Fällig)` / `Zufällig`, `sortClientsForDutyPool` ordering (oldest / „Noch nie“ first, excluded clients at the end across both the sticky pool and the `+` quick-assign picker), `splitDutyPoolClients` pulling the top `duty.assigneeCount` eligible *"fällig"* clients out into a separate teal-framed left special pool (`Fällig`) beside the regular blue client pool (`Übrige Klienten sortiert nach letztem {{duty}}`) and styling those due clients with a teal avatar/card frame (`frameTone="teal"` on `PersonAvatar`) in the duty step instead of blue, compact `<Clock />` icon + unambiguous month-abbreviated short date pills (`11. Nov.` with `tabular-nums`, or `Noch nie`) below every client in both pools and assigned card, the small teal `<History />` corner bubble on assigned cards and `+` quick-assign items, and badged manual exclusion overrides.
  - `PlanDisplayPage.tsx`: 2-column responsive layout separating Chronology and `Plan-Infos & Dienste` sidebar, chronological interleaving of between-slot appointments, side-by-side equal-width horizontal group cards with centered 3-row hierarchy (Employees → compact Activity symbol(s) → Clients + embedded partial-overlap appointment tile & time directly beneath the client portrait), compact `<CloudRain />` icon badge between Primary + Alternative tiles, staff-less full-slot appointment cards inside slots, and clean `duty` / `simple_symbol` cards.
  - `server/src/phase3.test.ts` & `shared/src/schemas.test.ts`: Automated `vitest` suite covering overlap classification, timeline interleaving, Duties CRUD/`409` guard, multi-client `longest_since`/`random` auto-assignment, idempotent plan sync, DSGVO cleanup, and display projection.

---

## Phase 3.1: Wizard Step Flavor Texts, Further-Information Modal & Slot/Duty Hints (Completed)

**Goal:** Give every Planning Wizard step a consistent 1-line flavor strip explaining what is asked, an optional **Mehr erfahren** modal detailing how the step works and connects to other steps/displays, and optional admin-editable hints on `TemplateSlot` (`wizardHint`) and `Duty` (`description`).

### Implemented Scope (Phase 3.1)
- `@plan-e/shared`:
  - `shared/src/schemas.ts`: Added optional `description` (nullable, max 240) to `DutySchema` / `CreateDutyInputSchema` / `UpdateDutyInputSchema` and optional `wizardHint` (nullable, max 240) to `TemplateSlotSchema` / `TemplateSlotInputSchema`.
  - `shared/src/wizardSteps.ts` & `shared/src/schemas.test.ts`: Added `resolveSlotWizardHint` enforcing precedence `slot.wizardHint` → `duty.description` (for `duty` slots) → `null` (falling back to built-in default flavor text) with unit tests.
- `@plan-e/server`:
  - `server/src/db/schema.ts` & `server/src/db/index.ts`: Added `duties.description` and `template_slots.wizard_hint` columns with idempotent `ALTER TABLE` migrations (starter templates & default `duty-kitchen` left `null` so built-in defaults show cleanly).
  - `server/src/services/dutyService.ts`, `routes/duties.ts`, `services/repository.ts`, `routes/templates.ts`: Persisted, mapped, updated, and duplicated `Duty.description` and `TemplateSlot.wizardHint` (normalizing blank strings to `null`), covered by automated tests in `server/src/phase4.test.ts`.
- `@plan-e/client`:
  - `client/src/i18n/locales/de.json` & `en.json`: Added `wizard.stepGuidance` (`flavor`, `howItWorks`, `howItConnects`) for every wizard step (`attendance_staff`, `attendance_clients`, `template`, `special_appointments`, all slot types, and `review`) plus setup labels for `TemplateSlot.wizardHint` and `Duty.description`.
  - `client/src/components/WizardStepInfoBar.tsx` & `client/src/pages/PlanningWizardPage.tsx`: Added compact 1-line flavor strip (placed outside sticky client pools so it scrolls naturally without shrinking viewport height) + zero-layout-shift `z-50` portal **Mehr erfahren** modal highlighting slot/duty notes, *Was du hier machst*, and *Zusammenspiel & Displays*, and removed redundant inline subtitles.
  - `client/src/pages/TemplatesSetupPage.tsx` & `client/src/pages/DutiesSetupPage.tsx`: Added optional **Planungs-Hinweis** drawer on `prompt_daily` template slots and optional planning hint field on duties.

---

## Phase 3.5: Parameterized Views (Lunch Room TV & Client Room Tablet), Detailed Sub-Steps & Wizard Refinements (Completed)

**Goal:** Refine the starter template, wizard logic, and display projection before Phase 4's full Template Builder so two real-world display views work end-to-end: a compact `16:9` **Lunch Room TV** (*Jetzt & Als Nächstes* + full-day info/duties) and a portrait **Client Room Tablet** (client-filtered full-day chronology, *Freie Zeit* placeholders, boundary-trimmed partial appointments, and detailed nested slot sub-steps).

### Implemented Scope (Phase 3.5)
- `@plan-e/shared`:
  - `shared/src/schemas.ts`: Added `TemplateSlotSubStepSchema`, `DailySubStepItemSchema`, `ChronologyWindowModeSchema` (`'full' | 'current_and_next'`), `ViewLayoutModeSchema` (`'standard' | 'tv_landscape' | 'tablet_portrait'`), `DisplayViewAssignmentSchema`, `UpdateDisplayAssignmentInputSchema`, `ProjectedSubStepSchema`, `TemplateSlot.subSteps`, `DailyPlan.slotSubStepOverrides`, `BootstrapPayload.displayAssignments`, `ProjectedSlot.isFreeTime`, and single-client status fields on `DisplayRenderPayloadSchema` (`targetClient`, `targetClientMissing`, `targetClientAbsent`, `effectiveShowSubSteps`).
  - `shared/src/displayTimeline.ts` & `shared/src/displayTimeline.test.ts`: Added `minutesToTime`, `selectLunchRoomWindow` (smart 2-slot window + between-slot callouts), `classifySingleClientPartialOverlap`, and `buildSingleClientTimeline` (leading/trailing boundary trimming, interior placement, and deduplication).
- `@plan-e/server`:
  - `server/src/db/schema.ts` & `server/src/db/index.ts`: Added `template_slots.sub_steps_json`, `display_view_assignments.target_client_id`, `display_view_assignments.show_sub_steps_override`, and `daily_plans.slot_sub_step_overrides_json` with idempotent `ALTER TABLE` migrations.
  - `server/src/assets/builtinSymbols.ts`: Added 4 built-in TEACCH SVG pictograms (`sym-wash-hands`, `sym-set-table`, `sym-pray`, `sym-eat-meal`).
  - `server/src/db/bootstrap.ts`: Seeded `disp-1` (*Speisesaal TV* → `view-basic-group`) and `disp-2` (*Klienten-Tablet* → `view-basic-client`), set `slot-morning` (*Frühstück*) and `slot-teatime` (*Tee-Zeit*) to `fillMode: 'fixed'`, and seeded 4 default sub-steps on `slot-lunch` (*Hände waschen*, *Tisch decken*, *Beten*, *Essen* with `durationLabel: '10 Min.'` and `attachDailyFood: true`).
  - `server/src/routes/displays.ts` & `server/src/app.ts`: Added `PUT /api/displays/:displayId/assignment` (with live WebSocket push), included `displayAssignments` in `GET /api/bootstrap`, and persisted `slotSubStepOverrides` in `PUT /api/plans/:date`.
  - `server/src/routes/people.ts`, `server/src/services/symbolService.ts`, `server/src/scripts/seedPeople.ts`: Cleared `display_view_assignments.targetClientId` on DSGVO deletion, added sub-step reference checks (`409 SYMBOL_IN_USE`), and auto-bound `disp-2` to `createdClients[0]` during `seedRandomPeople`.
  - `server/src/services/projectionService.ts`: Implemented parameterized `single_client` filtering (missing/absent states, other-clients-only, *Dein Dienst*, *Freie Zeit*, `endsDay` hiding subsequent slots including meals, and `subSteps` resolution with view default → display override → `targetClientIds` → daily overrides → `conceptKey` swaps).
  - `server/src/phase35.test.ts`: Automated `vitest` coverage verifying seeded displays/views/fixed slots/sub-steps, assignment validation & DSGVO cleanup, single-client projection, and `409` sub-step symbol reference guards.
- `@plan-e/client`:
  - `client/src/pages/DisplaysOverviewPage.tsx` & `client/src/lib/api.ts`: Added view badges, minimal target client `<select>` dropdown for `single_client` displays, and dev-only clock switcher (`?time=HH:MM`).
  - `client/src/pages/PlanningWizardPage.tsx`: Added collapsed-by-default `SlotSubStepsDrawer` (*Einzelschritte anpassen*) with per-day step toggling, label/duration editing, symbol swapping, temporary step addition, and default restore.
  - `client/src/pages/PlanDisplayPage.tsx`, `DisplayViewRenderer.tsx`, `FittedCardLabel.tsx`, & `PersonAvatar.tsx`: Implemented `16:9` viewport-fit **Lunch Room TV** (*Jetzt & Als Nächstes* + between-slot callouts + full-day sidebar), where Speisesaal (`group_overview` / `tv_landscape`) activity groups render in a single non-wrapping horizontal row with content-fitted background widths (`w-fit min-w-0 shrink`) and `justify-evenly` spacing along a central vertical axis (with meals, single-symbol cards, sub-steps, and callouts centered as well)—never overflowing into adjacent areas or wrapping into multiple group rows, shrinking horizontally and wrapping internal portraits vertically in tight emergencies while preserving the strict zero-scroll one-screen `AutoFitContainer` design—**Client Room Portrait Tablet** (client header, top *Dein Dienst* & Info strip, compacted past slots, *Freie Zeit*, boundary-trimmed partial overlaps, interior overlaps, and full sub-step replacement with food icon attachment), and `?time=HH:MM` simulation support. All display cards use square (`aspect-square`) outer geometry (`SquareSymbolCard` with square image frames for symbols/meals/food/sub-steps/duties/appointments; `PersonAvatar` with circular `rounded-full` portrait frames for all people preserving emerald/blue/teal role borders + optional `removeIcon?: 'x' | 'trash'`) and `FittedCardLabel` (2-line max `line-clamp-2`, `.card-label-hyphen` CSS hyphenation, and `ResizeObserver` font-size step-down, with `PlanDisplayPage` syncing `document.documentElement.lang` to the display's active language for accurate browser hyphenation).

---

## Phase 3.6: People Redux — Presence Modes, Schedules, Planned Absences, One-Day Guests & Recurring Appointments (Completed)

**Goal:** Expand person customization for irregular/floating staff, twin-group/adjacent clients, fixed working/attendance days, planned absences, one-day guests/staff, and client recurring appointments (*Serientermine*) while keeping spontaneous mid-wizard replanning effortless and read-only displays visually unchanged.

### Implemented Scope (Phase 3.6)
- `@plan-e/shared`:
  - `shared/src/schemas.ts`: Added `IsoWeekdaySchema`, `PersonPresenceModeSchema` (`'regular' | 'irregular' | 'adjacent'`), `PlannedAbsenceSchema`, `RecurrenceTypeSchema` (`'daily' | 'weekly'`), `RecurringAppointmentSchema` (+ Create/Update inputs), extended `PersonSchema` (`presenceMode`, `regularWeekdays`, `plannedAbsences`, `validForDate`, optional `validUntilDate` with `superRefine` validation requiring `validForDate` when `validUntilDate` is set and `validUntilDate >= validForDate`), `AssociationCardSchema.recurringAppointmentId`, `SymbolReferenceSchema` (`'recurring_appointment'`), and `BootstrapPayloadSchema.recurringAppointments`.
  - `shared/src/peopleSchedule.ts` & `shared/src/peopleSchedule.test.ts`: Added UTC-safe helpers (`getIsoWeekday`, `getActiveAbsenceForDate`, `isPersonDefaultPresentOnDate`, `isClientEligibleForDuties`, `isPersonVisibleOnDate` supporting `[validForDate, validUntilDate]` multi-day guest ranges, `computeDefaultAttendanceForDate`, `doesRecurringAppointmentMatchDate`, `recurringAppointmentToCard`, `syncRecurringAppointmentsForAttendance`) and unit tests.
- `@plan-e/server`:
  - `server/src/db/schema.ts` & `server/src/db/index.ts`: Added `presence_mode`, `regular_weekdays_json`, `planned_absences_json`, `valid_for_date`, and `valid_until_date` columns on `people` (with idempotent `ALTER TABLE` migrations) plus `recurring_appointments` table (`ON DELETE CASCADE` to `people`).
  - `server/src/services/repository.ts`, `routes/people.ts`, `routes/recurringAppointments.ts`, `app.ts`: Role-validated person schedule/mode CRUD (allowing `adjacent` affiliation for both `staff` and `client`, while keeping `irregular` / Springer staff-only, plus `validUntilDate` validation/persistence), `GET /api/people?date=...` (including date-range guest filtering), `purgeExpiredOneDayPeople` (auto-purging expired `COALESCE(valid_until_date, valid_for_date) < today` people and uploaded photos on startup and bootstrap), full `/api/recurring-appointments` CRUD, and `includeAllEphemeral: true` lookup in `projectionService.ts`.
  - `server/src/services/dutyService.ts` & `symbolService.ts`: Auto-excluded adjacent and one-day clients from `computeAutoAssignment` (while preserving manual assignment) and added `recurring_appointment` checks to `findSymbolReferences` (`409 SYMBOL_IN_USE`).
  - `server/src/phase36.test.ts`: Automated `vitest` suite covering presence modes/schedules/absences validation (including `adjacent` staff), one-day people scoping/display rendering/auto-purge, recurring appointments CRUD/DSGVO cascade/`409` symbol guard, and duty auto-assign exclusions.
- `@plan-e/client`:
  - `client/src/components/PersonManagementView.tsx`: Replaced inline add form with a big-tile button opening `AddPersonModal` (matching `SpecialAppointmentModal`), split **Zugehörigkeit** (*Stammteam/Stammklient*, *Nachbargruppe*, *Besuch (Einmalig)* with start date + optional `validUntilDate` expiry date) and **Anwesenheit** (*Täglich*, *Feste Tage* with inline Mo–So toggles inside the box, and *Nach Bedarf (Springer)* for staff) into explanatory selectable boxes shared via `PersonScheduleBoxes` with `PersonDetailModal` (which also displays and edits `validUntilDate` for ephemeral guests), organized people into category tabs matching `RoleDropZone` (*Stammteam*/*Stammklienten*, *Nachbargruppe*, *Besuch (Einmalig)*) with badge counts and *Bis `<date>`* chips, upgraded card buttons to full-width touch-friendly (`min-h-[44px]`) controls with a split-action photo/remove button and a `44×44` top-right trashcan delete button backed by a confirmation modal, plus client recurring appointments (using `SymbolPickerModal`).
  - `client/src/pages/DisplaysOverviewPage.tsx` & `DutiesSetupPage.tsx`: Filtered single-client display pickers and duty exclusion grids to regular persistent clients (`isClientEligibleForDuties`).
  - `client/src/pages/PlanningWizardPage.tsx` & `client/src/components/AlwaysVisibleScrollArea.tsx`: Initialized new plans with `computeDefaultAttendanceForDate` and `syncRecurringAppointmentsForAttendance`; separated system-absent / Springer people (`!isPersonDefaultPresentOnDate`) into a dedicated **„Abwesend / Springer“** row below regularly present people on both `attendance_staff` and `attendance_clients` (preserving 1-click toggling); separated the *Nachbargruppe* card (opening `AdjacentPeopleModal` with an explanation banner and inline persistent `adjacent` person creation) and *Einmaliger Mitarbeiter / Einmaliger Gast* card (opening `OneDayPersonModal`, with optional `validUntilDate` expiry picker for both guest clients and guest staff and `Gast bis <date>` pill display) behind a subtle divider into a right-hand column beside each attendance pool (`AttendancePoolLayout` with `hasMultipleRows` forcing the utility cards into a vertical column whenever the pool renders multiple rows on `>= 640px` screens)—styling both right-hand utility cards on both attendance steps with neutral grey dashed frames and round (`rounded-full`) neutral grey icon frames featuring clearer, easier-to-understand icons (`Users` + `+` badge for *Nachbargruppe*; `UserPlus` + clock/calendar badge for *Einmaliger Mitarbeiter / Gast*)—and added reason pills (`Springer`, `Frei`, `Abwesend bis ...`, `Nachbargruppe`, `Nur heute`, `Gast bis ...`); added *Serientermin* badge, dismissal tracking, and **„Als Serientermin speichern“** toggle in `SpecialAppointmentModal`; and refactored `RoleDropZone` `+` popovers into a tabbed overlay (`Anwesend` by default, plus separate tabs for `Weitere` (subcategorized into *Abwesend* and *Nachbargruppe*) and `Gast`/`Einmalig` creation via `OneDayPersonModal`) wrapped in `AlwaysVisibleScrollArea` so overflow immediately renders a prominent, always-visible custom scrollbar rail.

---

## Phase 3.7: Installable Web App (PWA) & Always-On Kiosk Mode (Completed)

**Goal:** Make both the Admin UI and each individual Display (`/display/:displayId`) installable as a Home Screen / standalone Web App across Android tablets and iPads, keep Display screens automatically awake and fullscreen without visible UI clutter, and provide a non-technical OS kiosk setup guide.

### Implemented Scope (Phase 3.7)
- **Air-Gapped Icons & Manifests (`client/public/`, `server/src/routes/displays.ts`):**
  - Path-converted `client/public/plane_icon.svg` (removing external `'Caveat Brush'` font dependency) and generated static PNG app icons (`client/public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`).
  - Added static Admin PWA manifest (`client/public/manifest.webmanifest` with `start_url: "/admin"`, `display: "standalone"`), iOS/Android PWA `<head>` meta tags & `viewport-fit=cover` in `client/index.html`, and an air-gapped Service Worker (`client/public/sw.js` registered in `client/src/main.tsx`, bypassing `/api/*`, `/ws/*`, and Vite HMR paths while caching app shell/icons/built-in symbols).
  - Added `GET /api/displays/:displayId/manifest.webmanifest` in `server/src/routes/displays.ts` returning per-display manifests (`id` & `start_url: /display/:displayId`, `display: "standalone"`, `display_override: ["fullscreen", "standalone"]`, and `orientation` matched to `layoutMode`), and rewrote `<link rel="manifest">` (plus `apple-mobile-web-app-title` & `<title>` in production) in initial HTML responses for `/display/:displayId` across both Vite dev (`client/vite.config.ts`) and Fastify production (`server/src/app.ts`) so iPadOS Safari captures each display's own `start_url` and name on Add to Home Screen.
- **Silent Always-On Kiosk Behavior & Safe-Area Support (`client/src/hooks/useDisplayKiosk.ts`, `PlanDisplayPage.tsx`, `DisplayViewRenderer.tsx`):**
  - `useDisplayKiosk` dynamically syncs `<link rel="manifest">`, `document.title`, and `apple-mobile-web-app-title` to the active display, requests and re-acquires `navigator.wakeLock` on `visibilitychange` / interaction, and silently triggers gesture-assisted `requestFullscreen()` when opened in a regular browser (skipped when already standalone), rendering zero visible UI controls on displays.
  - Added `env(safe-area-inset-*)` padding helpers (`display-safe-header` / `display-safe-main` in `client/src/index.css` and `DisplayViewRenderer.tsx`) for notched tablets in standalone mode, plus iPadOS-keyboard-safe zoom locking (`viewport-fit=cover` without `user-scalable=no` in `client/index.html`, `touch-action: manipulation` and `16px` minimum coarse-pointer input font size in `client/src/index.css`, input-guarded `gesture*`/trackpad `Ctrl+wheel` prevention without global non-passive `touchmove` in `client/src/main.tsx`, and `max-h-[90%]` fixed-overlay modals).
- **Admin Install Prompt & Kiosk Setup Guide (`client/src/hooks/usePwaInstallPrompt.ts`, `AdminHeader.tsx`, `AppInstallGuideModal.tsx`, `DisplaysOverviewPage.tsx`):**
  - `usePwaInstallPrompt` captures `beforeinstallprompt` across route transitions and detects standalone mode; `AdminHeader` shows a subtle **App installieren** button when installable.
  - Added **Als App / Kiosk einrichten** (`AppInstallGuideModal`) on `/admin/displays` with 1-click install (when supported) and step-by-step instructions for Android (*App installieren* + *App anheften*) and iPadOS (*Zum Home-Bildschirm* + *Geführter Zugriff*).
- `server/src/phase37.test.ts`: Automated `vitest` test verifying dynamic per-display manifest fields, orientations (`landscape`/`portrait`/`any`), and `404` handling.

---

## Phase 4: Tagesablauf Template Builder, Focus Detail Views, Per-Display Language & Model A Routing (Completed)

**Goal:** Unlock full Setup for **Tagesabläufe** (`/admin/templates` with Chronology, Plan-Info, Sub-Chronology, nested `subSteps`, duplicate, atomic draft save & live rollout), add **Current/Next Item Focus Detail Views** (`current_item_focus`) & **Custom Section/Slot Views** (`custom_sections`), add **7-Language Per-Display Localization**, enable full **Display CRUD & Model A Routing** on `/admin/displays`, and add a button-invoked **Display-Vorschau** modal on the wizard's review step.

### Implemented Scope (Phase 4)
- `@plan-e/shared`:
  - `shared/src/displayLanguages.ts`: Added `BUNDLED_DISPLAY_LANGUAGES` (`de`, `en`, `tr`, `uk`, `ru`, `pl`, `fr`), `normalizeLanguageCode`, `resolveDisplayIntlLocale`, `resolveLocalizedText`, and `resolveLocalizedSymbolLabel`.
  - `shared/src/schemas.ts`: Expanded `ViewTypeSchema` (`current_item_focus`), added `includedSlotIds` & `focusSlotId` on `TemplateViewConfigSchema`, `DEFAULT_VIEW_CONFIG_BY_TYPE` / `getDefaultViewConfig`, optional `titleTranslations`/`labelTranslations`/`nameTranslations` maps, Model A fields (`language`, `viewType`, `viewConfig`, `targetClientId`, `showSubStepsOverride`) on `DisplaySchema`, and Template/Display CRUD + `PreviewDisplayPlanInputSchema` schemas.
  - `shared/src/displayTimeline.ts`: Added `selectFocusSlot` (active, upcoming + countdown, pinned `focusSlotId`, `day_complete`, between-slot callouts) and `mergeSingleClientSubChronology` (sub-chronology slots displacing overlapping generic chronology slots).
  - `shared/src/randomPlan.ts` & `shared/src/randomPlan.test.ts`: Added `buildRandomizedDailyPlan` (generating realistic randomized `SaveDailyPlanInput` payloads with sensible defaults across attendance, optional special appointments, meals, duties, and activity groups) along with deterministic unit tests.
- `@plan-e/server`:
  - `server/src/db/schema.ts`, `index.ts`, `assets/builtinSymbols.ts`, `db/bootstrap.ts`: Added `app_meta` table, idempotent migrations + pre-Phase-4 display backfill, 6-language translations on all 26 built-in TEACCH symbols, seeded `disp-3` (*Aktivitätsraum-Tablet*, `current_item_focus`), and seeded second starter template `tpl-weekend` (*Wochenende*).
  - `server/src/routes/templates.ts` & `routes/displays.ts`: Full Template CRUD (`GET/POST/PUT/DELETE` + `/duplicate` with slot-ID remapping in cloned views, atomic `PUT` live rollout, `400 LAST_TEMPLATE` & `409 TEMPLATE_IN_USE` → `?force=true`), full Display CRUD (`GET/POST/PUT/DELETE`), `DELETE /api/displays/:displayId/assignment/:templateId`, and non-mutating `POST /api/displays/:displayId/preview`.
  - `server/src/services/projectionService.ts`, `routes/people.ts`, `scripts/seedPeople.ts`: Extracted `buildDisplayPayloadForPlan`, implemented Model A resolution + optional per-template special-view overrides, 7-language slot/duty/sub-step/symbol/placeholder projection, `current_item_focus` & `custom_sections` filtering, `sub_chronology` merging, and DSGVO cleanup across `displays.targetClientId` & template targeting.
- `@plan-e/client`:
  - `client/src/i18n/displayLocales.ts`: Isolated 7-language display dictionary (`createDisplayTranslator`) so foreign-language displays never affect the German Admin UI.
  - `client/src/components/AutoFitContainer.tsx`, `DisplayViewRenderer.tsx`, `DisplayPreviewModal.tsx`, & `pages/PlanDisplayPage.tsx`: Reusable viewport-locked, zero-scrollbar display renderer using `AutoFitContainer` automatic scale-to-fit across all view types (`group_overview`, `single_client`, `current_item_focus`, `custom_sections`), giant `current_item_focus` view, responsive `custom_sections` layout, full 7-language symbol/UI localization, and live preview modal with display tabs and simulated clock.
  - `client/src/pages/TemplatesSetupPage.tsx` & `AdminDashboard.tsx`: Activated **Tagesabläufe** big tile (`/admin/templates`) with template list, duplicate, guarded delete, atomic draft save bar, section tabs (*Chronologie*, *Plan-Infos*, *Sub-Chronologie*, *Spezial-Ansichten*), slot/sub-step authoring, and optional translations, plus a dev-only (`import.meta.env.DEV`) **Zufallsplan erstellen** button next to the *Heute planen* hero tile on `AdminDashboard.tsx`.
  - `client/src/pages/DisplaysOverviewPage.tsx`: Display creation/rename/delete, Model A view/language/client/sub-step/layout/section controls, and collapsible per-template special-view overrides.
  - `client/src/components/DisplayPreviewModal.tsx` & `pages/PlanningWizardPage.tsx`: Added hidden-by-default **Display-Vorschau** button on *Prüfen & Ausspielen* opening a scaled live preview modal (with explicit `aspect-[9/16]` / `aspect-video` stages) with display tabs and simulated clock.
- `server/src/phase4.test.ts` & `shared/src/displayTimeline.test.ts`: Automated `vitest` suite covering focus selection, sub-chronology merging, localization helpers, template CRUD/duplicate/live rollout/guards, display CRUD & Model A routing, 7-language projection, and wizard preview endpoint.

---

## Phase 5: Per-Display 2D Override Mode (`1920×1080` Virtual Stage)

**Goal:** Allow staff to enter a per-display freeform **2D Override Mode** (for today only) pre-populated with the currently generated plan, freely move/resize/add/delete symbols, people, and labels, and safely reset overrides when re-running the central Planning Wizard.

### Proposed Changes (Phase 5)
- #### [NEW] `server/src/services/overrideMaterializer.ts` & `server/src/routes/overrides.ts`
  - `POST /api/overrides/:date/:displayId/materialize`: Deterministically converts that display's current structured `DisplayRenderPayload` into positioned `OverrideCanvasItem[]` inside a `1920×1080` virtual coordinate space.
  - `PUT /api/overrides/:date/:displayId` & `DELETE /api/overrides/:date/:displayId`: Save or clear today's 2D override and broadcast immediately.
  - Update `PUT /api/plans/:date` to return `409 { code: 'OVERRIDES_EXIST', affectedDisplays }` unless `confirmResetOverrides === true`.
- #### [NEW] `client/src/pages/OverrideEditorPage.tsx` & `client/src/components/OverrideStageRenderer.tsx`
  - Interactive `1920×1080` aspect-ratio stage (`ResizeObserver` scaled), pointer drag & resize, toolbar to add symbols/people/labels or reset, and read-only renderer inside `PlanDisplayPage`.

### Phase 5 Verification
- Automated `vitest` lifecycle test: materialize → edit → `409` on unconfirmed re-plan → `200` + reset on confirmed re-plan.

---

## Phase 6: TEACCH Accessibility, Intelligent AI Symbol Search, E2E Suite & Seed CLI

**Goal:** Complete TEACCH accessibility polish, implement **offline-capable Intelligent / AI-assisted Symbol Search**, add an opt-in `ddev exec npm run seed` script, and run full air-gapped verification.

### Proposed Changes (Phase 6)
- #### [NEW] `server/src/services/intelligentSymbolSearch.ts` (Air-Gapped Compatible)
  - Typo-tolerant fuzzy matching (Damerau-Levenshtein + German umlaut normalization) combined with contextual + frequency scoring.
  - **AI-Powered Synonym & Semantic Search Exploration/Integration:**
    - Support local/air-gapped semantic synonym expansion (e.g., bundled German concept clusters/embeddings or optional local Ollama/ONNX endpoint at setup/import time) so natural queries like *"draußen bewegen"* or *"Durst"* surface *"Spaziergang"* or *"Nachmittagspause"* even without exact tag matches.
    - Configurable at library authoring/import time so zero external internet access is required during daily facility operation.
- #### [MODIFY] `client/src/pages/PlanDisplayPage.tsx` & Media Enhancements
  - Dormant `speakLabel(text, lang)` Web Speech API hook respecting `display.language`, refined contrast/collapsing options, and midnight rollover polish.
  - **Client-Side Interactive Face Cropper + Auto-Resize:** Square pan/zoom cropper with automatic `512×512` downscaling for tablet camera person photo uploads.
- #### [NEW] `server/src/scripts/seedDemo.ts` (`ddev exec npm run seed`)
  - Explicit opt-in CLI script populating realistic staff, clients, duties with history, templates, and multi-language displays for demonstrations.

### Phase 6 Verification
- Run `ddev exec npm run typecheck && ddev exec npm test && ddev exec npm run build` and verify single-port production serving (`ddev exec npm start`) with zero external network calls.
