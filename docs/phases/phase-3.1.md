# Phase 3.1: Wizard Step Flavor Texts, Further-Information Modal & Slot/Duty Hints (Completed)

> ← [Implementation Plan Overview](../../implementation_plan.md) | Previous: [Phase 3](phase-3.md) | Next: [Phase 3.5](phase-3.5.md)

**Goal:** Give every Planning Wizard step a consistent 1-line flavor strip explaining what is asked, an optional **Mehr erfahren** modal detailing how the step works and connects to other steps/displays, and optional admin-editable hints on `TemplateSlot` (`wizardHint`) and `Duty` (`description`).

## Implemented Scope (Phase 3.1)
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
