# Implementation Plan: Plan E (6-Phase Vertical-Slice Plan)

## Goal & Architectural Principles
Build the **Plan E** prototype (`1 Server → 1 Wohngruppe → 1 Admin → X Displays`) as an air-gapped, LAN-capable web application developed strictly inside **DDEV**.

### Locked-In Tech Stack
- **Local Dev Environment:** **DDEV only** (`nodejs_version: "22"`, `omit_containers: [db]`). All `npm`, build, migration, and test commands run strictly via `ddev exec ...`.
- **Monorepo:** npm workspaces (`@plan-e/shared`, `@plan-e/server`, `@plan-e/client`).
- **Backend:** Node.js + TypeScript + Fastify (`@fastify/websocket`, `@fastify/multipart`, `@fastify/static`) + `fflate` (fast zero-native-dep `.zip` pack/unpack for symbol libraries).
- **Database:** SQLite (`better-sqlite3` + Drizzle ORM + SQL migrations in `data/plan_e.db`) + local disk media (`data/uploads/`, `data/libraries/`).
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + `@dnd-kit/core` + `lucide-react`.
- **Localization:** Bundled `i18next` + `react-i18next` (`de` primary, `en` secondary; zero external fetches).

---

## Core Domain Rules & Edge-Case Specifications

> [!WARNING]
> **DDEV-Only Rule:** Never run `npm install`, `node`, or `vitest` on the host machine. `better-sqlite3` compiles a native Linux C++ addon inside the DDEV container; host execution would mismatch binary ABIs.

### 1. Unified `AssociationCard` Primitive
Introduced in **Phase 1** and shared by every slot type across Phases 1–6 so neither the database nor the display renderer needs a rewrite as new slot types arrive:

```ts
export interface AssociationCard {
  id: string;
  symbols: Array<{
    symbolId: string;
    role: 'primary' | 'alternative';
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
| **Simple Symbol Slot** | `1` card | `1` primary | `[]` | `[]` | Optional label |
| **Activity Group (+ Alt)** | `1` card per group | `1` primary (+ `1` `alternative`) | `0..N` (supports staff-less & merged co-led) | `0..N` (multi-group allowed) | From slot |
| **Duty (*Dienst-Zuweisung*)** | `1` card | Duty's `symbolId` | `[]` | `0..N` assigned clients | Duty name |
| **Special Appointment (*Besonderer Termin*)** | `1` card per appointment | `1` primary | `[]` | `1..N` target clients | Required `startTime`, optional `endTime` & `label` |

### 2. Deletion, Privacy (DSGVO) & Live Template Rollout Rules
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

### 3. Wizard Step Order & Appointment ↔ Group Activity Overlap Rule
1. **Wizard Order:** `1. Anwesenheit → 2. Tagesablauf → 3. Besondere Termine → 4. Chronologie & Aktivitäts-Zuordnung → 5. Plan-Infos & Dienst-Zuweisung → 6. Prüfen & Ausspielen`.
2. **Why *Besondere Termine* Comes Before *Aktivitäts-Zuordnung*:**
   - **Full-Slot Overlap** (`appt.startTime <= slot.startTime && appt.endTime && appt.endTime >= slot.endTime`): The client's card in the *Aktivitäts-Zuordnung* drag bar is dimmed/badged as *"Verplant (Ganzer Zeitraum)"* and does **not** trigger an unassigned-client warning.
   - **Partial Overlap** (any other time overlap between `appt` and `slot`, e.g., Group Activity `14:00–16:00` Board Games + Appointment `14:45–14:55` Brush Teeth):
     - In the Wizard, the client's card displays a compact appointment badge (`14:45 Zähneputzen`).
     - In the **Group Activity View on Displays**, that appointment (`14:45–14:55` + pictogram + label) renders **directly beneath/next to that client's portrait inside the Group Activity card**!

### 4. Distinct Per-Display URLs & Admin-Controlled View Assignment
- Each registered `Display` receives an opaque, permanent URL: `/display/:displayId` (e.g., `/display/disp-1`).
- Opening `/display/:displayId` never decides *what* view is shown—the **Admin UI** assigns which `TemplateView` each `Display` displays (`display_view_assignments` per `(displayId, templateId)`, plus instant live view switching from the Admin Dashboard).
- Kiosk resilience:
  - Auto-rollover timer at `00:00` midnight requests the new day's projection.
  - Calm TEACCH waiting screen (weekday color header, current date & clock, *"Tagesplan wird vorbereitet"*) when today has no published plan yet.
  - `localStorage` caching of the last received `DisplayRenderPayload` so brief Wi-Fi/LAN restarts never flash an error page at residents.

---

## Phase Roadmap Overview

```mermaid
flowchart LR
    P1["Phase 1<br/>Thin E2E Slice in DDEV<br/>(1 Template + Wizard + 1 Live Display)"] --> P2["Phase 2<br/>People (DSGVO) &<br/>.zip Symbol Libraries"]
    P2 --> P3["Phase 3<br/>All Slot Types, Appointments<br/>& Group-Level Duties"]
    P3 --> P4["Phase 4<br/>Template Builder, Views<br/>& Admin Display Routing"]
    P4 --> P5["Phase 5<br/>Per-Display 1920x1080<br/>2D Override Stage"]
    P5 --> P6["Phase 6<br/>Accessibility Polish,<br/>E2E Suite & Seed CLI"]
```

---

## Phase 1: End-to-End Thin Vertical Slice in DDEV

**Goal:** Stand up the entire DDEV + Monorepo + SQLite + Fastify + WebSocket + React + Tailwind + `i18next` pipeline and prove the complete loop from **Admin Wizard → SQLite → WebSocket → Read-Only Display** using a single hardcoded *Tagesablauf* with 1 slot type (**Symbol–Person Association**).

### Proposed Changes (Phase 1)
- #### [NEW] `.ddev/config.yaml`
  - `name: plan-e`, `type: generic`, `webserver_type: generic`, `nodejs_version: "22"`, `omit_containers: [db]`.
  - Expose Vite (`5173`) and Fastify (`3000`) via `web_extra_exposed_ports` so `https://plan-e.ddev.site` routes cleanly to the app, with `wss://` WebSocket upgrade support.
- #### [NEW] `package.json`, `tsconfig.base.json`, `shared/src/schemas.ts`
  - Define core Zod schemas (`Person`, `SymbolItem`, `AssociationCard`, `DailyPlan`, `DisplayRenderPayload`).
- #### [NEW] `server/src/db/schema.ts`, `server/src/db/bootstrap.ts`, `server/assets/builtin-symbols/*`
  - Initialize SQLite (`WAL` mode) with core tables (`people`, `symbol_libraries`, `symbols`, `templates`, `template_slots`, `template_views`, `displays`, `display_view_assignments`, `daily_plans`).
  - Auto-load the **built-in SVG starter pictogram pack** (~15 crisp, high-contrast TEACCH SVGs: meals, indoor/outdoor activities, hygiene/therapies, household duties) into `symbol_libraries` (`isBuiltin = true`), plus 1 default Display (`disp-1`) and 1 starter hardcoded *Tagesablauf* (*"Basis-Tagesplan"* with `symbol_person_assoc` chronology slots) if none exist.
- #### [NEW] `server/src/index.ts`, `server/src/ws/displayHub.ts`, `server/src/services/projectionService.ts`
  - Fastify server serving `/api/bootstrap`, `GET/PUT /api/plans/:date`, `GET /api/displays/:displayId/render`, `/media/*`, and WebSocket `/ws/displays?displayId=...` (pushing full snapshot immediately on connect + on every plan save).
- #### [NEW] `client/src/i18n/*`, `client/src/pages/AdminDashboard.tsx`, `PlanningWizard.tsx`, `PlanDisplayPage.tsx`
  - `AdminDashboard`: Primary **"Heute planen"** / **"Heutigen Plan anpassen"** CTA, disabled **"Vorausplanen (Bald verfügbar)"** placeholder button, quick quick-add for test people in Phase 1, and live link to `/display/disp-1`.
  - `PlanningWizard` (Phase 1 slice): Step 1 (*Anwesenheit* photo toggle) → Step 2 (*Symbol–Person Association* using `@dnd-kit` + basic symbol picker) → Save & Publish.
  - `PlanDisplayPage` (`/display/:displayId`): Read-only TEACCH layout, 30s local **"Jetzt"-Indikator** clock, calm waiting screen when unplanned, `localStorage` offline fallback, and auto-reconnecting WebSocket client.

### Phase 1 Verification
- `ddev start && ddev exec npm install && ddev exec npm test`
- Open `https://plan-e.ddev.site/admin` and `https://plan-e.ddev.site/display/disp-1` side-by-side; complete *Heute planen* and verify live WebSocket rendering without page reload.

---

## Phase 2: People Management (DSGVO) & Extensible Symbol Libraries

**Goal:** Replace Phase 1's minimal person/symbol helpers with full CRUD for Residents & Staff (with strict DSGVO erasure) and multi-library Symbol Management (rich metadata, custom image uploads, reference-guarded deletion, and `.zip` bundle import/export).

### Proposed Changes (Phase 2)
- #### [NEW] `server/src/routes/people.ts` & `server/src/services/personService.ts`
  - `GET/POST/PUT/DELETE /api/people` + `POST /api/people/:id/photo` (`@fastify/multipart` saving resized/sanitized avatars to `data/uploads/people/`).
  - `DELETE /api/people/:id`: Hard-deletes DB row, unlinks photo file from disk, deletes `duty_assignments` for that person, and triggers WebSocket re-projection (rendering *"Unbekannte Person"* wherever their ID still appears in current/future plans).
- #### [NEW] `server/src/routes/libraries.ts` & `server/src/services/symbolService.ts`
  - `symbol_libraries` CRUD (create library, toggle `enabled`, delete non-referenced library).
  - `symbols` CRUD + custom image upload (`PNG/JPG/SVG/WEBP`) + rich metadata (`category`, `tags[]`, `synonyms[]`, `customProps` key-value JSON).
  - Reference-checked `DELETE /api/symbols/:id` returning `409 Conflict` with usage list if used in templates, duties, or active/future plans.
  - **`.zip` Import / Export (`fflate`):**
    - `GET /api/libraries/:id/export` → downloads `<slug>.plan-e-lib.zip` containing `manifest.json` (all symbol labels, categories, tags, synonyms, `customProps`) + `images/*`.
    - `POST /api/libraries/import` → validates `manifest.json` with Zod, extracts assets into `data/libraries/<id>/`, and registers the library.
- #### [NEW] `client/src/pages/setup/PeopleSetupPage.tsx`, `LibrariesSetupPage.tsx`, `components/SymbolPickerModal.tsx`
  - Full Admin pages for People (role tabs *Klienten* / *Mitarbeiter*, color picker, photo upload, DSGVO delete confirmation) and Symbol Libraries (enable/disable switch, `.zip` import/export, tag/synonym editor).
  - Reusable `SymbolPickerModal` with instant search across `label`, `tags`, and `synonyms`, category filter pills, and inline "Neues Symbol hochladen" shortcut.

### Phase 2 Verification
- Automated `vitest` tests: DSGVO person deletion unlinks photo + substitutes *"Unbekannte Person"* in today's projection; symbol in use returns `409`; `.zip` round-trip export → import preserves all tags, synonyms, and `customProps`.

---

## Phase 3: All Slot Types, Appointments-Before-Groups & Group-Level Duties

**Goal:** Expand the Planning Wizard and Projection Engine to support all slot types from `big_picture.md`: `simple_symbol`, `activity_group`, `activity_group_alt` (side-by-side rain/alternative), `Besondere Termine` (with partial-vs-full overlap logic), and group-level `Dienst-Zuweisung` (multi-client capacity, opt-out exclusions, and history-based auto-assignment).

### Proposed Changes (Phase 3)
- #### [MODIFY] `server/src/db/schema.ts` & `shared/src/schemas.ts`
  - Add `duties` (`id`, `name`, `symbolId`, `assigneeCount`, `excludedClientIds`) and `duty_assignments` (`date`, `dutyId`, `clientId`, unique composite index).
  - Expand `TemplateSlot.slotType`: `'simple_symbol' | 'symbol_person_assoc' | 'activity_group' | 'activity_group_alt' | 'duty'`.
- #### [NEW] `server/src/services/dutyService.ts` & `server/src/routes/duties.ts`
  - Duties Setup CRUD (`assigneeCount >= 1`, opt-out `excludedClientIds` checkboxes so newly added clients are eligible by default).
  - `computeAutoAssignment(date, dutyId, presentClientIds, mode: 'longest_since' | 'random')`: queries `MAX(date) < :date` per eligible present client, prioritizing never-assigned clients first, then oldest `lastAssignedDate`, returning up to `assigneeCount` clients.
  - Upserts `duty_assignments` idempotently when saving `PUT /api/plans/:date`.
- #### [MODIFY] `client/src/pages/PlanningWizard.tsx`
  - Implement full dynamic step sequence:
    1. **Anwesenheit** (clients + staff).
    2. **Tagesablauf wählen** (defaults to existing selection when re-editing).
    3. **Besondere Termine** (if enabled on template): Add `1..N` entries (`clientIds[]`, `startTime`, optional `endTime`, `symbolId` via `SymbolPickerModal`, optional `label`).
    4. **Chronologie & Aktivitäts-Zuordnung:**
       - Auto-skips `fixed` slots and skips slots whose `targetClientIds` are all absent today.
       - **Group Builder (`activity_group` / `activity_group_alt`):**
         - Auto-seeds 1 group per present staff member (on initial fill).
         - Supports **dismissing** an unused staff group, adding a **staff-less group**, dragging Staff A onto Staff B to **merge** into a co-led group, and clicking **Entkoppeln (Unmerge)** on co-led staff badges.
         - Persistent **"Anwesende Klienten"** drag source bar: allows dropping a client into **multiple groups**, flags clients with a **full-slot appointment** as *"Verplant"*, displays compact partial-appointment badges (`14:45 …`), and shows a non-blocking warning badge if any available present client is in `0` groups.
         - Side-by-side Primary + Alternative symbol pickers when `slotType === 'activity_group_alt'`.
    5. **Plan-Infos & Dienst-Zuweisung:** Shows *"Zuletzt: Datum / Noch nie"* badges, 1-click **"Automatisch zuweisen (Längste Pause / Zufall)"** filling `assigneeCount` slots, plus manual drag-and-drop adjustment.
- #### [MODIFY] `server/src/services/projectionService.ts` & `client/src/pages/PlanDisplayPage.tsx`
  - Implement partial-overlap appointment embedding: if a client in a Group Activity (`14:00–16:00`) has a partial appointment (`14:45–14:55`), attach that appointment directly onto that client's member entry inside the group card so the display renders it right beneath/next to the client's portrait.
  - Render Primary + Alternative activity symbols side-by-side on displays (with sun/alternative visual indicator).

### Phase 3 Verification
- Automated `vitest` tests for:
  - Multi-client duty auto-assignment (`assigneeCount = 2`), opt-out `excludedClientIds`, absent-client exclusion, and idempotent same-day re-save.
  - Appointment overlap classification: `14:45–14:55` inside `14:00–16:00` embeds under client inside group card; `13:30–16:30` flags full-slot overlap.

---

## Phase 4: Tagesablauf Template Builder, Custom Views & Admin Display Routing

**Goal:** Unlock full Setup configuration for **Tagesabläufe** (sections, slots, client sub-chronologies, live edit rollout) and **Template Views**, plus the **Display Registry** where Admin assigns any View to any distinct `/display/:displayId` URL in real time.

### Proposed Changes (Phase 4)
- #### [NEW] `server/src/routes/templates.ts` & `server/src/routes/displays.ts`
  - Full CRUD for `templates`, `template_slots` (ordered sections: `chronology`, `plan_info`, client-targeted `sub_chronology`), and `template_views`:
    - `TemplateView` supports `viewType`: `'group_overview' | 'single_client' | 'custom_sections'` (configuring which sections/slots appear, `targetClientId` for single-client timelines, color/header options, and `"Jetzt"-Indikator` mode).
  - Live template edit rollout: saving changes to a `Tagesablauf` preserves unchanged `slotId` data in existing plans, drops removed slot data, leaves newly added slots empty, and immediately broadcasts updated payloads to connected displays.
  - Guarded template delete (`?force=true` warning if used on `date >= today`).
  - **Displays Registry & Routing:**
    - Create/rename/delete `Display` endpoints generating distinct URLs (`/display/:displayId`).
    - Admin endpoint `PUT /api/displays/:displayId/assignment` sets which `TemplateView` that display renders (stored per `(displayId, templateId)` with an optional immediate override view), pushing the new view instantaneously over WebSocket to `/display/:displayId`.
    - Live connection tracker (`/ws/admin`) showing green *"Online (X verbunden)"* vs. *"Offline"* badges per registered display in Admin.
- #### [NEW] `client/src/pages/setup/TemplatesSetupPage.tsx`, `DisplaysSetupPage.tsx`
  - Visual *Tagesablauf* editor: add/reorder slots (`@dnd-kit`), toggle `fixed` vs. `prompt_daily`, pick fixed symbols or linked duties, scope sub-chronology slots to specific client(s), and configure the template's named **Views** (e.g., *Gruppenplan*, *Küchen-Display*, *Einzelplan Klient A*).
  - Displays management page + Admin Dashboard quick-switcher: copy `/display/:displayId` URL, see live online status, and assign which View each display shows via dropdown.
- #### [MODIFY] `client/src/pages/PlanDisplayPage.tsx`
  - Add dedicated **Single-Client Unified Timeline** renderer (interleaving main chronology groups involving that client, client `sub_chronology` slots, and `Besondere Termine` chronologically, plus that client's duties) and **Custom Section View** renderer.

### Phase 4 Verification
- Automated `vitest` tests for live template edit rollout (existing slot values kept, deleted slots pruned, new slots empty) and Single-Client timeline merging.
- Manual check in DDEV: open `/display/disp-1` and `/display/disp-2`; switch `disp-2` from *Gruppenplan* to *Einzelplan Klient A* in Admin and verify `/display/disp-2` morphs live without touching the display tab.

---

## Phase 5: Per-Display 2D Override Mode (`1920×1080` Virtual Stage)

**Goal:** Allow staff to enter a per-display freeform **2D Override Mode** (for today only) pre-populated with the currently generated plan, freely move/resize/add/delete symbols, people, and labels, and safely reset overrides when re-running the central Planning Wizard.

### Proposed Changes (Phase 5)
- #### [NEW] `server/src/services/overrideMaterializer.ts` & `server/src/routes/overrides.ts`
  - `POST /api/overrides/:date/:displayId/materialize`: Deterministically converts that display's current structured `DisplayRenderPayload` into positioned `OverrideCanvasItem[]` inside a `1920×1080` virtual coordinate space (cards, symbols, person badges, group containers, time headers).
  - `PUT /api/overrides/:date/:displayId` & `DELETE /api/overrides/:date/:displayId`: Save or clear today's 2D override for that single display and broadcast immediately to `/display/:displayId`.
  - Update `PUT /api/plans/:date`: Check if `display_overrides` exist for `date`; if `confirmResetOverrides !== true` and overrides exist, return `409 { code: 'OVERRIDES_EXIST', affectedDisplays }` so the Admin Wizard shows a clear confirmation dialog before wiping today's 2D overrides.
- #### [NEW] `client/src/pages/OverrideEditorPage.tsx` & `client/src/components/OverrideStageRenderer.tsx`
  - Interactive `1920×1080` aspect-ratio stage (CSS-scaled via `ResizeObserver` to fit any admin laptop/tablet or wall TV identically).
  - Freeform pointer-based drag & resize handles, snap-to-grid toggle, toolbar to **Add Symbol** (`SymbolPickerModal`), **Add Person**, **Add Text/Time Label**, **Delete Item**, and **"Override zurücksetzen"** (revert to auto-generated view).
  - Read-only `OverrideStageRenderer` inside `PlanDisplayPage` using the exact same `1920×1080` scaling math (without editor handles) when `payload.mode === 'override'`.

### Phase 5 Verification
- Automated `vitest` lifecycle test: materialize override on `disp-1` → move/delete item → verify `disp-1` serves override while `disp-2` still serves structured view → save updated `DailyPlan` without confirm (`409`) → save with confirm (`200`) → verify `disp-1` override is cleared.

---

## Phase 6: TEACCH Accessibility Polish, Midnight Rollover & Optional Demo Seed CLI

**Goal:** Polish TEACCH visual accessibility, verify offline/air-gapped resilience and midnight auto-rollover, complete end-to-end test coverage, and add an opt-in `ddev exec npm run seed` script for rich demonstrations.

### Proposed Changes (Phase 6)
- #### [MODIFY] `client/src/pages/PlanDisplayPage.tsx` & Theme Polish
  - TEACCH weekday color-coding (configurable standard weekday banner colors, e.g., Monday blue, Tuesday green, etc.), high-contrast borders, per-client accent colors, configurable past-slot dimming/collapsing on the **"Jetzt"-Indikator**, and midnight (`00:00`) rollover watcher.
  - Clean dormant `speakLabel(text, lang)` Web Speech API hook in display components (off in v1 read-only mode, ready for future touch mode).
- #### [NEW] `server/src/scripts/seedDemo.ts` (`ddev exec npm run seed`)
  - Explicit opt-in CLI script (never run automatically on startup) that populates a realistic *Wohngruppe* (6 residents, 4 staff with generated SVG avatars, *Küchendienst* & *Tischdienst* with historical dates, *Werktag* & *Wochenende* templates, and 3 pre-configured Displays: *Gruppenraum*, *Küche*, *Einzelplan*) for instant demos/presentations.
- #### [NEW] Full Regression & Air-Gapped Verification Suite
  - End-to-end Vitest suite verifying every domain invariant + automated build check confirming zero external URLs (`https://fonts.googleapis.com`, etc.) in `client/dist/`.

### Phase 6 Verification
- Run `ddev exec npm test` and `ddev exec npm run build`.
- Verify production single-port serving (`ddev exec npm start`) with browser DevTools Network tab set to LAN-only (no external requests).
