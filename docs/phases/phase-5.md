# Phase 5: Per-Display 2D Override Mode (Dynamic-Resolution 2D Override Stage)

> ← [Implementation Plan Overview](../../implementation_plan.md) | Previous: [Phase 4.5](phase-4.5.md) | Next: [Phase 6](phase-6.md)

**Status:** Planned (Design Finalized — Ready for Implementation)

**Goal:** Allow staff to enter a per-display freeform **2D Override Mode** (for today only) pre-populated with that display's currently generated plan inside its actual screen resolution, freely move/resize/add/delete symbols, people, labels, and group boxes, explicitly publish changes to the display, and safely prompt to reset overrides when re-running the central Planning Wizard.

---

## Decided Design & UX Rules

1. **Dynamic Per-Display Resolution (Not Fixed 1920×1080):**
   - Each physical display (`/display/:displayId` in `PlanDisplayPage`) reports its actual viewport dimensions (`window.innerWidth × window.innerHeight`) to the server on WebSocket open and debounced `window.resize` (plus HTTP fallback `POST /api/displays/:displayId/viewport`).
   - The server persists these on the display row (`last_known_width`, `last_known_height` on `displays`).
   - Materialization sets the stage body below the fixed TEACCH header (`HEADER_HEIGHT_PX = 96`) to `lastKnownWidth × Math.max(320, lastKnownHeight - 96)`.
   - When a display has never connected yet (`lastKnownWidth`/`Height` is `null`), it falls back to portrait (`1080 × 1824` body for `1080 × 1920` screen) when `display.viewType === 'single_client' || display.viewConfig.layoutMode === 'tablet_portrait'`, or landscape (`1920 × 984` body for `1920 × 1080` screen) otherwise.
2. **Fixed Live TEACCH Header + Editable 2D Canvas:**
   - On both the live display (`DisplayViewRenderer` when `payload.mode === 'override'`) and the editor (`OverrideEditorPage`), the weekday-colored TEACCH header (date, live clock, display name, offline badge) remains live and fixed at the top; the area below it is the editable 2D canvas.
3. **Full-View Materialization:**
   - `POST /api/overrides/:date/:displayId/materialize` deterministically converts **all** slots & plan-info cards belonging to that display's view (respecting `includedSections`, `includedSlotIds`, `targetClientId`, and `focusSlotId`) into non-overlapping `OverrideCanvasItem[]` (`group_box`, `symbol_card`, `person_badge`, `text_label`) so the 2D board stays valid for the whole day:
     - **Landscape (`virtualWidth >= virtualHeight`):** Left main column (~74% width) stacks chronology slots & standalone special appointments; right sidebar (~24% width) stacks plan-info duties & info cards.
     - **Portrait (`virtualWidth < virtualHeight`):** Top compact strip for plan-info duties/infos, followed by stacked chronology slots & appointments below.
   - If no plan is published today (`unplanned`), materialization returns `{ virtualWidth, virtualHeight, items: [] }` cleanly.
   - Materialization does **not** persist to SQLite or alter the live display until staff explicitly save.
4. **Explicit Publish & Undoable Editing (`OverrideEditorPage`):**
   - Edits happen locally in the editor (mouse/touch pointer drag & 4-corner resize, 16px snap-to-grid toggle, z-order controls, 50-step Undo/Redo with `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`, add Symbol via `SymbolPickerModal`, add Person via Staff/Client picker, add Text, add Group Box, inspector for `label`, `timeLabel`, accent `colorHex`, duplicate, remove).
   - Changes push to the live display **only** on clicking **„Speichern & auf Display ausspielen“** (`PUT /api/overrides/:date/:displayId`), with an unsaved-changes confirmation guard when navigating away.
   - Removing a single canvas item works immediately (recoverable via Undo/Redo); **„Tafel leeren“**, **„Aus Tagesplan neu laden“** (when dirty), and **„Auf normalen Tagesplan zurücksetzen“** (`DELETE /api/overrides/:date/:displayId`) require explicit confirmation dialogs.
5. **Entry Points & Active-Override Discovery:**
   - `GET /api/bootstrap` includes `todayOverrides: DisplayOverrideSummary[]`.
   - Staff can launch the 2D Override Editor (`/admin/displays/:displayId/override` and `/admin/displays/:displayId/override/:date`) from:
     1. **Wizard Review step** (`PlanningWizardPage`, next to „Display-Vorschau“).
     2. **Displays Management** (`/admin/displays`, showing detected resolution, active *„2D-Anpassung aktiv“* badge, *„Heute frei anpassen (2D)“* button, and confirmed *„Anpassung zurücksetzen“* button).
   - **Admin Dashboard** (`/admin`) displays a compact amber status badge/links on the *„Heute planen“* hero card whenever any displays have active overrides today.
6. **409 Re-Plan Conflict Guard & DSGVO Person Erasure:**
   - `PUT /api/plans/:date` returns `409 { code: 'OVERRIDES_EXIST', affectedDisplayIds, affectedDisplays: [{ id, name }] }` unless `confirmResetOverrides === true`.
   - `PlanningWizardPage` removes hardcoded `confirmResetOverrides: true` from save/publish/leave-save handlers, catches `OverridesExistError`, and presents a confirmation modal naming the affected displays before re-submitting with `confirmResetOverrides: true`.
   - `buildDisplayPayload` in `projectionService.ts` re-resolves `person_badge` items on active overrides against the live `people` table so DSGVO person erasure immediately substitutes the localized *"Unbekannte Person"* placeholder.

---

## Architecture Overview

```mermaid
flowchart LR
    Disp["Physical Display<br/>(/display/:displayId)"] -- "WS: report_viewport<br/>(width, height)" --> Hub["DisplayHub + SQLite<br/>(displays.last_known_*)"]
    Editor["OverrideEditorPage<br/>(/admin/displays/:id/override)"] -- "POST /materialize" --> Mat["overrideMaterializer.ts"]
    Mat -- "Uses lastKnownWidth/Height<br/>+ structured DisplayRenderPayload" --> Editor
    Editor -- "PUT /api/overrides/:date/:displayId" --> DB["display_overrides"]
    DB -- "WS: display_snapshot<br/>(mode: 'override')" --> Disp
    Wizard["PlanningWizardPage"] -- "PUT /api/plans/:date" --> Guard{"Overrides exist?"}
    Guard -- "No confirmResetOverrides" --> Err409["409 OVERRIDES_EXIST<br/>(affectedDisplays)"]
    Guard -- "confirmResetOverrides: true" --> Clear["Delete overrides + Save plan<br/>+ Broadcast structured"]
```

---

## Proposed Changes (Phase 5)

- #### [MODIFY] `shared/src/schemas.ts`
  - Add `lastKnownWidth` / `lastKnownHeight` (`number | null`, optional) to `DisplaySchema`.
  - Add optional `zIndex` to `OverrideCanvasItemSchema`.
  - Add `DisplayViewportInputSchema`, `SaveDisplayOverrideInputSchema`, `DisplayOverrideSummarySchema`, `DisplayOverrideSchema`.
  - Add `todayOverrides: z.array(DisplayOverrideSummarySchema).default([])` to `BootstrapPayloadSchema`.

- #### [MODIFY] `server/src/db/schema.ts`, `server/src/db/index.ts` & `server/src/services/repository.ts`
  - Add `last_known_width` and `last_known_height` columns to `displays` (plus idempotent `ALTER TABLE` migration in `createDatabase()`).
  - Map viewport fields in `mapDisplayRow` and add `updateDisplayViewport`, `listOverrideSummariesForDate`, `getDisplayOverride`.

- #### [MODIFY] `server/src/ws/displayHub.ts` & `server/src/services/projectionService.ts`
  - Handle `{ type: 'report_viewport', width, height }` in `DisplayHub`.
  - Export `buildStructuredDisplayPayload(...)` in `projectionService.ts` (bypassing `display_overrides` for materialization) and re-resolve `person_badge` items against live `people` when serving `mode: 'override'`.

- #### [NEW] `server/src/services/overrideMaterializer.ts` & `server/src/routes/overrides.ts`
  - Implement `resolveVirtualStageSize(display)` and `materializeDisplayOverride(db, templateFileStore, displayId, date)`.
  - Register `GET /api/overrides/:date`, `GET /api/overrides/:date/:displayId`, `POST /api/overrides/:date/:displayId/materialize`, `PUT /api/overrides/:date/:displayId`, `DELETE /api/overrides/:date/:displayId` (broadcasting via `hub.broadcastDisplay`).
  - Add `POST /api/displays/:displayId/viewport` in `server/src/routes/displays.ts`.
  - Enrich `409 OVERRIDES_EXIST` in `server/src/routes/plans.ts` with `affectedDisplays: Array<{ id: string; name: string }>`, and include `todayOverrides` in `/api/bootstrap` (`server/src/app.ts`).

- #### [NEW] `client/src/components/OverrideStageRenderer.tsx` & `client/src/pages/OverrideEditorPage.tsx`
  - `OverrideStageRenderer`: `ResizeObserver`-scaled read-only renderer for `group_box`, `symbol_card`, `person_badge`, `text_label` inside `DisplayViewRenderer` beneath the fixed TEACCH header.
  - `OverrideEditorPage` (`/admin/displays/:displayId/override` and `/:date`): Scaled stage with live header preview, pointer drag & 4-corner resize, snap-to-grid, 50-step Undo/Redo, add Symbol/Person/Text/Group Box toolbars, inspector bar, confirmed Clear & Reset actions, and explicit **„Speichern & auf Display ausspielen“**.

- #### [MODIFY] `client/src/lib/api.ts`, `client/src/pages/PlanDisplayPage.tsx`, `client/src/components/DisplayViewRenderer.tsx`, `client/src/App.tsx`, `client/src/pages/PlanningWizardPage.tsx`, `client/src/pages/DisplaysOverviewPage.tsx`, `client/src/pages/AdminDashboard.tsx`, `client/src/i18n/locales/de.json`, `client/src/i18n/locales/en.json`
  - Report viewport size from `PlanDisplayPage` via WebSocket + HTTP fallback.
  - Add `OverridesExistError` and override/viewport API functions in `api.ts`.
  - Wire Wizard Review launcher + `OverridesExistError` confirmation modal, Displays card badges/buttons + detected resolution, and Admin Dashboard active-override badge.

---

## Phase 5 Verification

### Automated Tests (`server/src/phase5.test.ts`, run inside DDEV)
- Viewport reporting (`POST /api/displays/:id/viewport` + WS `report_viewport`) persists `lastKnownWidth` / `lastKnownHeight` and drives materialized `virtualWidth × virtualHeight` (including portrait & landscape fallbacks).
- Materialization (`POST /api/overrides/:date/:displayId/materialize`) deterministically converts structured slots/cards/people/symbols into non-overlapping `OverrideCanvasItem[]` within stage bounds, and returns `items: []` when unplanned.
- Full override lifecycle: `materialize` → `PUT /api/overrides/:date/:displayId` → `GET /api/displays/:id/render` returns `mode: 'override'` → `PUT /api/plans/:date` without confirmation returns `409 { code: 'OVERRIDES_EXIST', affectedDisplays }` → `PUT /api/plans/:date` with `confirmResetOverrides: true` returns `200`, clears override, and display reverts to `mode: 'structured'`.
- `DELETE /api/overrides/:date/:displayId` clears override immediately and reverts display to `mode: 'structured'`.
- DSGVO person erasure on active `display_overrides` substitutes localized *"Unbekannte Person"* placeholder on render.
- Run `ddev exec npm test` and `ddev exec npm run build`.

### Manual Verification
- Open `/display/disp-1` and verify detected resolution appears on `/admin/displays`.
- Launch **Heute frei anpassen (2D)** from Wizard Review or `/admin/displays`, drag/resize/add items, test Undo/Redo, publish, and verify live WebSocket update with fixed header and zero scrollbars.
- Verify active-override badge on `/admin`, then open `/admin/plan` and confirm the `OVERRIDES_EXIST` reset dialog on re-publish.
