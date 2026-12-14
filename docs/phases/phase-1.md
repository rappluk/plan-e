# Phase 1: End-to-End Thin Vertical Slice in DDEV (Completed + Refined)

> ← [Implementation Plan Overview](../../implementation_plan.md) | Next: [Phase 2](phase-2.md)

**Goal:** Stand up the entire DDEV + Monorepo + SQLite + Fastify + WebSocket + React + Tailwind + `i18next` pipeline and prove the complete loop from **Non-Technical Big-Tile Admin → Wizard → SQLite → WebSocket → Read-Only Display** using a starter *Tagesablauf* (`activity` + `meal`).

## Implemented Scope (Phase 1)
- `.ddev/config.yaml`, `.ddev/docker-compose.ports.yaml` & `.ddev/start-dev.sh`: DDEV Node 22 environment with `plan-e-dev` daemon, `https://plan-e.ddev.site` HTTP/WSS routing, and fixed `0.0.0.0:8080:5173` host port mapping so direct `IP:port` / LAN URLs remain stable across `ddev restart`s.
- `@plan-e/shared`: Zod schemas (`ROLE_COLORS`, `Person`, `SymbolItem`, `AssociationCard` with `food` role & `customLabel`, `SlotType` including `'meal'`, `DailyPlan`, `DisplayRenderPayload`).
- `@plan-e/server`: SQLite WAL DB with idempotent column & starter-slot migration, 22 built-in TEACCH SVG pictograms (including 8 food/drink symbols), Fastify REST + WebSocket hub, meal slot projection (locked meal symbol + `0..N` food symbols, zero people), and DSGVO hard-delete + *"Unbekannte Person"* substitution.
- `@plan-e/client`:
  - Non-technical Big-Tile Homepage (`AdminDashboard`) with `AdminHeader` rendering the air-gapped path-converted `client/public/plane.svg` brand logo (also wired as the favicon in `client/index.html`, without the redundant `app.subtitle` subheader), linking to `/admin/plan/:date`, `/admin/staff`, `/admin/clients`, `/admin/displays` (+ preview tiles for upcoming phases).
  - Separate Employee (`StaffManagementPage`) and Client (`ClientsManagementPage`) creation/management pages with clean portrait+name cards (`PersonAvatar` with emerald rounded-square vs. blue circle frames, no badges or subtitles).
  - `PlanningWizardPage` with compact Employee & Client Attendance pools (without above-widget hint text), sticky Client drag pool (with prefilled Employee groups), separate green/blue drop slots on `activity` cards, dedicated `MealSlotEditor` (locked meal symbol + `0..N` optional food icons/labels, no people), giant visual symbol buttons, and zero-lag `<DragOverlay dropAnimation={null}>` DnD.
  - Read-only `PlanDisplayPage` (`/display/:displayId`) with giant pictograms, dedicated meal card layout, separated Staff/Client bands, 30s **"JETZT"-Indikator**, offline `localStorage` fallback, and midnight rollover.
