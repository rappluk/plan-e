import { describe, expect, it } from 'vitest';
import {
  computeDefaultAttendanceForDate,
  doesRecurringAppointmentMatchDate,
  getActiveAbsenceForDate,
  getIsoWeekday,
  isClientEligibleForDuties,
  isPersonDefaultPresentOnDate,
  isPersonVisibleOnDate,
  syncRecurringAppointmentsForAttendance,
} from './peopleSchedule.js';
import { CreatePersonInputSchema, type Person, type RecurringAppointment } from './schemas.js';

function makePerson(overrides: Partial<Person> & { id: string; role: 'staff' | 'client' }): Person {
  return {
    name: overrides.id,
    photoUrl: null,
    colorHex: overrides.role === 'staff' ? '#059669' : '#2563eb',
    presenceMode: 'regular',
    regularWeekdays: null,
    plannedAbsences: [],
    validForDate: null,
    validUntilDate: null,
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('peopleSchedule', () => {
  it('computes ISO weekdays accurately in UTC', () => {
    // 2026-12-07 is Monday, 2026-12-13 is Sunday
    expect(getIsoWeekday('2026-12-07')).toBe(1);
    expect(getIsoWeekday('2026-12-08')).toBe(2);
    expect(getIsoWeekday('2026-12-12')).toBe(6);
    expect(getIsoWeekday('2026-12-13')).toBe(7);
  });

  it('computes default attendance across regular, weekday-scheduled, irregular, adjacent, absent, and one-day people', () => {
    const monday = '2026-12-07';
    const wednesday = '2026-12-09';

    const staffFull = makePerson({ id: 's-full', role: 'staff' });
    const staffMonTue = makePerson({
      id: 's-mt',
      role: 'staff',
      regularWeekdays: [1, 2],
    });
    const staffSpringer = makePerson({
      id: 's-spr',
      role: 'staff',
      presenceMode: 'irregular',
    });
    const staffAbsent = makePerson({
      id: 's-abs',
      role: 'staff',
      plannedAbsences: [
        { id: 'abs-1', startDate: '2026-12-07', endDate: '2026-12-10', reason: 'Urlaub' },
      ],
    });
    const staffOneDay = makePerson({
      id: 's-1d',
      role: 'staff',
      validForDate: monday,
    });

    const clientReg = makePerson({ id: 'c-reg', role: 'client' });
    const clientWeekdays = makePerson({
      id: 'c-wd',
      role: 'client',
      regularWeekdays: [1, 3, 5],
    });
    const clientAdj = makePerson({
      id: 'c-adj',
      role: 'client',
      presenceMode: 'adjacent',
    });
    const clientGuest = makePerson({
      id: 'c-gst',
      role: 'client',
      validForDate: wednesday,
    });

    const all = [
      staffFull,
      staffMonTue,
      staffSpringer,
      staffAbsent,
      staffOneDay,
      clientReg,
      clientWeekdays,
      clientAdj,
      clientGuest,
    ];

    const monResult = computeDefaultAttendanceForDate(all, monday);
    expect(monResult.presentStaffIds).toEqual(['s-full', 's-mt', 's-1d']);
    expect(monResult.presentClientIds).toEqual(['c-reg', 'c-wd']);

    const wedResult = computeDefaultAttendanceForDate(all, wednesday);
    expect(wedResult.presentStaffIds).toEqual(['s-full']);
    expect(wedResult.presentClientIds).toEqual(['c-reg', 'c-wd', 'c-gst']);

    expect(getActiveAbsenceForDate(staffAbsent, monday)?.reason).toBe('Urlaub');
    expect(isPersonDefaultPresentOnDate(staffAbsent, '2026-12-11')).toBe(true);
    expect(isClientEligibleForDuties(clientReg)).toBe(true);
    expect(isClientEligibleForDuties(clientAdj)).toBe(false);
    expect(isClientEligibleForDuties(clientGuest)).toBe(false);
    expect(isClientEligibleForDuties(staffFull)).toBe(false);
  });

  it('matches daily and weekly recurring appointments and syncs with attendance toggles and dismissals', () => {
    const monday = '2026-12-07';
    const rules: RecurringAppointment[] = [
      {
        id: 'rec-daily',
        clientId: 'c-1',
        symbolId: 'sym-doctor',
        label: 'Medikamente',
        startTime: '08:30',
        endTime: '08:45',
        endsDay: false,
        recurrenceType: 'daily',
        weekdays: [],
      },
      {
        id: 'rec-mon',
        clientId: 'c-2',
        symbolId: 'sym-picked-up',
        label: 'Reiten',
        startTime: '15:00',
        endsDay: true,
        recurrenceType: 'weekly',
        weekdays: [1, 4],
      },
      {
        id: 'rec-tue',
        clientId: 'c-1',
        symbolId: 'sym-speech-therapy',
        startTime: '10:00',
        endTime: '10:45',
        endsDay: false,
        recurrenceType: 'weekly',
        weekdays: [2],
      },
    ];

    expect(doesRecurringAppointmentMatchDate(rules[0], monday)).toBe(true);
    expect(doesRecurringAppointmentMatchDate(rules[1], monday)).toBe(true);
    expect(doesRecurringAppointmentMatchDate(rules[2], monday)).toBe(false);

    let seq = 1;
    const createCardId = () => `card-${seq++}`;
    const dismissed = new Set<string>();

    const initial = syncRecurringAppointmentsForAttendance({
      rules,
      dateStr: monday,
      presentClientIds: ['c-1', 'c-2'],
      existingCards: [],
      dismissedRuleIds: dismissed,
      createCardId,
    });
    expect(initial).toHaveLength(2);
    expect(initial[0].recurringAppointmentId).toBe('rec-daily');
    expect(initial[1].endsDay).toBe(true);
    expect(initial[1].endTime).toBeUndefined();

    // Toggling c-2 absent removes rec-mon; toggling c-2 back present restores it unless dismissed
    const withoutC2 = syncRecurringAppointmentsForAttendance({
      rules,
      dateStr: monday,
      presentClientIds: ['c-1'],
      existingCards: initial,
      dismissedRuleIds: dismissed,
      createCardId,
    });
    expect(withoutC2.map((c) => c.recurringAppointmentId)).toEqual(['rec-daily']);

    dismissed.add('rec-mon');
    const restoredWithDismissal = syncRecurringAppointmentsForAttendance({
      rules,
      dateStr: monday,
      presentClientIds: ['c-1', 'c-2'],
      existingCards: withoutC2,
      dismissedRuleIds: dismissed,
      createCardId,
    });
    expect(restoredWithDismissal.map((c) => c.recurringAppointmentId)).toEqual(['rec-daily']);
  });

  it('supports optional validUntilDate for multi-day guests and validates date range', () => {
    const oneDayGuest = makePerson({
      id: 'g-1d',
      role: 'client',
      validForDate: '2026-12-08',
      validUntilDate: null,
    });
    const multiDayGuest = makePerson({
      id: 'g-multi',
      role: 'client',
      validForDate: '2026-12-08',
      validUntilDate: '2026-12-10',
    });

    // 1-day guest only visible/present on validForDate
    expect(isPersonVisibleOnDate(oneDayGuest, '2026-12-07')).toBe(false);
    expect(isPersonVisibleOnDate(oneDayGuest, '2026-12-08')).toBe(true);
    expect(isPersonVisibleOnDate(oneDayGuest, '2026-12-09')).toBe(false);
    expect(isPersonDefaultPresentOnDate(oneDayGuest, '2026-12-08')).toBe(true);
    expect(isPersonDefaultPresentOnDate(oneDayGuest, '2026-12-09')).toBe(false);

    // Multi-day guest visible/present across [validForDate, validUntilDate]
    expect(isPersonVisibleOnDate(multiDayGuest, '2026-12-07')).toBe(false);
    expect(isPersonVisibleOnDate(multiDayGuest, '2026-12-08')).toBe(true);
    expect(isPersonVisibleOnDate(multiDayGuest, '2026-12-09')).toBe(true);
    expect(isPersonVisibleOnDate(multiDayGuest, '2026-12-10')).toBe(true);
    expect(isPersonVisibleOnDate(multiDayGuest, '2026-12-11')).toBe(false);
    expect(isPersonDefaultPresentOnDate(multiDayGuest, '2026-12-09')).toBe(true);
    expect(isPersonDefaultPresentOnDate(multiDayGuest, '2026-12-11')).toBe(false);

    expect(computeDefaultAttendanceForDate([oneDayGuest, multiDayGuest], '2026-12-08').presentClientIds).toEqual([
      'g-1d',
      'g-multi',
    ]);
    expect(computeDefaultAttendanceForDate([oneDayGuest, multiDayGuest], '2026-12-09').presentClientIds).toEqual([
      'g-multi',
    ]);
    expect(computeDefaultAttendanceForDate([oneDayGuest, multiDayGuest], '2026-12-11').presentClientIds).toEqual([]);

    expect(isClientEligibleForDuties(oneDayGuest)).toBe(false);
    expect(isClientEligibleForDuties(multiDayGuest)).toBe(false);

    // Schema validation
    expect(
      CreatePersonInputSchema.safeParse({
        name: 'Gast',
        role: 'client',
        validForDate: '2026-12-08',
        validUntilDate: '2026-12-10',
      }).success
    ).toBe(true);
    expect(
      CreatePersonInputSchema.safeParse({
        name: 'Gast',
        role: 'client',
        validForDate: '2026-12-08',
        validUntilDate: '2026-12-08',
      }).success
    ).toBe(true);
    expect(
      CreatePersonInputSchema.safeParse({
        name: 'Gast',
        role: 'client',
        validUntilDate: null,
      }).success
    ).toBe(true);
    expect(
      CreatePersonInputSchema.safeParse({
        name: 'Gast',
        role: 'client',
        validUntilDate: '2026-12-10',
      }).success
    ).toBe(false);
    expect(
      CreatePersonInputSchema.safeParse({
        name: 'Gast',
        role: 'client',
        validForDate: '2026-12-08',
        validUntilDate: '2026-12-07',
      }).success
    ).toBe(false);
  });
});
