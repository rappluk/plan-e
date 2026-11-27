import type { SlotSection, SlotType, Template, TemplateSlot } from './schemas.js';

export type WizardStep =
  | { id: 'attendance'; kind: 'attendance' }
  | { id: 'template'; kind: 'template' }
  | { id: 'special_appointments'; kind: 'special_appointments' }
  | {
      id: `slot:${string}`;
      kind: 'slot';
      slot: TemplateSlot;
      slotStepNumber: number;
      totalSlotSteps: number;
    }
  | { id: 'review'; kind: 'review' };

const SECTION_ORDER: Record<SlotSection, number> = {
  chronology: 0,
  sub_chronology: 1,
  plan_info: 2,
};

/**
 * Returns true when a slot type assigns staff/clients to cards,
 * so the wizard should show the Staff & Client drag pools.
 */
export function slotAcceptsPeople(slotType: SlotType): boolean {
  return slotType !== 'meal' && slotType !== 'simple_symbol';
}

/**
 * Builds the ordered step-by-step progression for the daily planning wizard:
 * 1. Attendance
 * 2. Template selection (when multiple templates exist)
 * 3. Special appointments (when enabled on template)
 * 4. One focused step per daily-prompted chronology, sub-chronology, or plan-info slot
 * 5. Review & publish
 */
export function buildWizardSteps(
  templates: Template[],
  activeTemplate: Template
): WizardStep[] {
  const steps: WizardStep[] = [{ id: 'attendance', kind: 'attendance' }];

  if (templates.length > 1) {
    steps.push({ id: 'template', kind: 'template' });
  }

  if (activeTemplate.enableSpecialAppointments) {
    steps.push({ id: 'special_appointments', kind: 'special_appointments' });
  }

  const promptSlots = activeTemplate.slots
    .filter((slot) => slot.fillMode === 'prompt_daily')
    .sort((a, b) => {
      const secDiff = SECTION_ORDER[a.section] - SECTION_ORDER[b.section];
      if (secDiff !== 0) return secDiff;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return (a.startTime ?? '').localeCompare(b.startTime ?? '');
    });

  promptSlots.forEach((slot, index) => {
    steps.push({
      id: `slot:${slot.id}`,
      kind: 'slot',
      slot,
      slotStepNumber: index + 1,
      totalSlotSteps: promptSlots.length,
    });
  });

  steps.push({ id: 'review', kind: 'review' });
  return steps;
}
