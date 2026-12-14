# Phase 5: Per-Display 2D Override Mode (`1920×1080` Virtual Stage)

> ← [Implementation Plan Overview](../../implementation_plan.md) | Previous: [Phase 4.5](phase-4.5.md) | Next: [Phase 6](phase-6.md)

**Goal:** Allow staff to enter a per-display freeform **2D Override Mode** (for today only) pre-populated with the currently generated plan, freely move/resize/add/delete symbols, people, and labels, and safely reset overrides when re-running the central Planning Wizard.

## Proposed Changes (Phase 5)
- #### [NEW] `server/src/services/overrideMaterializer.ts` & `server/src/routes/overrides.ts`
  - `POST /api/overrides/:date/:displayId/materialize`: Deterministically converts that display's current structured `DisplayRenderPayload` into positioned `OverrideCanvasItem[]` inside a `1920×1080` virtual coordinate space.
  - `PUT /api/overrides/:date/:displayId` & `DELETE /api/overrides/:date/:displayId`: Save or clear today's 2D override and broadcast immediately.
  - Update `PUT /api/plans/:date` to return `409 { code: 'OVERRIDES_EXIST', affectedDisplays }` unless `confirmResetOverrides === true`.
- #### [NEW] `client/src/pages/OverrideEditorPage.tsx` & `client/src/components/OverrideStageRenderer.tsx`
  - Interactive `1920×1080` aspect-ratio stage (`ResizeObserver` scaled), pointer drag & resize, toolbar to add symbols/people/labels or reset, and read-only renderer inside `PlanDisplayPage`.

## Phase 5 Verification
- Automated `vitest` lifecycle test: materialize → edit → `409` on unconfirmed re-plan → `200` + reset on confirmed re-plan.
