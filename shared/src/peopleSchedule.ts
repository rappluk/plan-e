import type {
  AssociationCard,
  IsoWeekday,
  Person,
  PlannedAbsence,
  RecurringAppointment,
} from './schemas.js';

export const ISO_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * Returns the ISO-8601 weekday (1 = Monday .. 7 = Sunday) for a YYYY-MM-DD date string
 * in a timezone-independent UTC-safe manner.
 */
export function getIsoWeekday(dateStr: string): IsoWeekday {
  const utcDay = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  return (utcDay === 0 ? 7 : utcDay) as IsoWeekday;
}

/**
 * Returns the first planned absence whose [startDate, endDate] range covers `dateStr`, or null.
 */
export function getActiveAbsenceForDate(
  person: Pick<Person, 'plannedAbsences'>,
  dateStr: string
): PlannedAbsence | null {
  for (const absence of person.plannedAbsences ?? []) {
    if (absence.startDate <= dateStr && dateStr <= absence.endDate) {
      return absence;
    }
  }
  return null;
}

/**
 * Determines whether a person is selected by default in Step 1 (Attendance) on `dateStr`.
 */
export function isPersonDefaultPresentOnDate(
  person: Pick<
    Person,
    'presenceMode' | 'regularWeekdays' | 'plannedAbsences' | 'validForDate'
  > &
    Partial<Pick<Person, 'validUntilDate'>>,
  dateStr: string
): boolean {
  if (person.validForDate) {
    return isPersonVisibleOnDate(person, dateStr);
  }
  const mode = person.presenceMode ?? 'regular';
  if (mode === 'irregular' || mode === 'adjacent') {
    return false;
  }
  if (getActiveAbsenceForDate(person, dateStr)) {
    return false;
  }
  if (person.regularWeekdays && person.regularWeekdays.length > 0) {
    return person.regularWeekdays.includes(getIsoWeekday(dateStr));
  }
  return true;
}

/**
 * Adjacent and one-day guest clients are automatically excluded from Duty auto-assignment
 * and Single-Client display pickers (though still manually assignable to duties).
 */
export function isClientEligibleForDuties(
  person: Pick<Person, 'role' | 'presenceMode' | 'validForDate'>
): boolean {
  return (
    person.role === 'client' &&
    (person.presenceMode ?? 'regular') === 'regular' &&
    !person.validForDate
  );
}

export function isPersonVisibleOnDate(
  person: Pick<Person, 'validForDate'> & Partial<Pick<Person, 'validUntilDate'>>,
  dateStr: string
): boolean {
  if (!person.validForDate) return true;
  if (person.validUntilDate) {
    return dateStr >= person.validForDate && dateStr <= person.validUntilDate;
  }
  return person.validForDate === dateStr;
}

export function computeDefaultAttendanceForDate(
  people: Person[],
  dateStr: string
): { presentStaffIds: string[]; presentClientIds: string[] } {
  const presentStaffIds: string[] = [];
  const presentClientIds: string[] = [];

  for (const person of people) {
    if (!isPersonVisibleOnDate(person, dateStr)) continue;
    if (!isPersonDefaultPresentOnDate(person, dateStr)) continue;
    if (person.role === 'staff') {
      presentStaffIds.push(person.id);
    } else {
      presentClientIds.push(person.id);
    }
  }

  return { presentStaffIds, presentClientIds };
}

export function doesRecurringAppointmentMatchDate(
  rule: Pick<RecurringAppointment, 'recurrenceType' | 'weekdays'>,
  dateStr: string
): boolean {
  if (rule.recurrenceType === 'daily') {
    return true;
  }
  const weekday = getIsoWeekday(dateStr);
  return rule.weekdays.includes(weekday);
}

export function recurringAppointmentToCard(
  rule: RecurringAppointment,
  cardId: string
): AssociationCard {
  return {
    id: cardId,
    symbols: [{ symbolId: rule.symbolId, role: 'primary' }],
    staffIds: [],
    clientIds: [rule.clientId],
    startTime: rule.startTime,
    endTime: rule.endsDay ? undefined : rule.endTime,
    label: rule.label,
    endsDay: rule.endsDay ? true : undefined,
    recurringAppointmentId: rule.id,
  };
}

export function syncRecurringAppointmentsForAttendance(params: {
  rules: RecurringAppointment[];
  dateStr: string;
  presentClientIds: string[];
  existingCards: AssociationCard[];
  dismissedRuleIds: ReadonlySet<string>;
  createCardId: () => string;
}): AssociationCard[] {
  const {
    rules,
    dateStr,
    presentClientIds,
    existingCards,
    dismissedRuleIds,
    createCardId,
  } = params;

  const presentSet = new Set(presentClientIds);
  const rulesById = new Map(rules.map((r) => [r.id, r]));

  // Keep manually added cards and recurring cards whose target client is still present
  const kept: AssociationCard[] = [];
  const presentRuleIds = new Set<string>();

  for (const card of existingCards) {
    if (!card.recurringAppointmentId) {
      kept.push(card);
      continue;
    }
    const rule = rulesById.get(card.recurringAppointmentId);
    const allClientsAbsent =
      card.clientIds.length > 0 && card.clientIds.every((cid) => !presentSet.has(cid));
    if (rule && !presentSet.has(rule.clientId) && allClientsAbsent) {
      continue;
    }
    if (allClientsAbsent) {
      continue;
    }
    kept.push(card);
    presentRuleIds.add(card.recurringAppointmentId);
  }

  // Materialize matching rules for present clients if not dismissed and not already materialized
  for (const rule of rules) {
    if (!presentSet.has(rule.clientId)) continue;
    if (dismissedRuleIds.has(rule.id)) continue;
    if (presentRuleIds.has(rule.id)) continue;
    if (!doesRecurringAppointmentMatchDate(rule, dateStr)) continue;

    kept.push(recurringAppointmentToCard(rule, createCardId()));
    presentRuleIds.add(rule.id);
  }

  return kept;
}
