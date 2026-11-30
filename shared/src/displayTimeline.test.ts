import { describe, expect, it } from 'vitest';
import {
  resolveDisplayIntlLocale,
  resolveLocalizedSymbolLabel,
  resolveLocalizedText,
} from './displayLanguages.js';
import {
  buildSingleClientTimeline,
  classifySingleClientPartialOverlap,
  mergeSingleClientSubChronology,
  minutesToTime,
  selectFocusSlot,
  selectLunchRoomWindow,
} from './displayTimeline.js';
import type { ProjectedCard, ProjectedSlot, SymbolItem } from './schemas.js';

function makeSymbol(id: string, label: string): SymbolItem {
  return {
    id,
    libraryId: 'lib-builtin',
    label,
    imageUrl: `/media/builtin/${id}.svg`,
    category: 'activities',
    conceptKey: null,
    validForDate: null,
    tags: [],
    synonyms: [],
    translations: {},
    customProps: {},
  };
}

function makeSlot(
  id: string,
  title: string,
  startTime: string | null,
  endTime: string | null,
  sortOrder = 1
): ProjectedSlot {
  return {
    slot: {
      id,
      templateId: 'tpl-basic',
      section: 'chronology',
      sortOrder,
      startTime,
      endTime,
      timeLabel: null,
      title,
      slotType: 'activity_group',
      fillMode: 'prompt_daily',
      fixedSymbolId: null,
      dutyId: null,
      targetClientIds: [],
      subSteps: [],
    },
    cards: [],
    subSteps: [],
  };
}

function makeAppointment(
  id: string,
  label: string,
  startTime: string,
  endTime?: string,
  endsDay?: boolean
): ProjectedCard {
  return {
    id,
    symbols: [{ role: 'primary', symbol: makeSymbol(`sym-${id}`, label) }],
    staff: [],
    clients: [],
    startTime,
    endTime,
    label,
    endsDay,
    isSpecialAppointment: true,
  };
}

describe('displayTimeline helpers', () => {
  it('formats minutes cleanly to HH:MM', () => {
    expect(minutesToTime(0)).toBe('00:00');
    expect(minutesToTime(14 * 60 + 15)).toBe('14:15');
  });

  describe('selectLunchRoomWindow', () => {
    const slots = [
      makeSlot('s1', 'Frühstück', '08:30', '09:30', 1),
      makeSlot('s2', 'Vormittag', '10:00', '12:00', 2),
      makeSlot('s3', 'Mittagessen', '12:30', '13:30', 3),
      makeSlot('s4', 'Nachmittag', '14:00', '16:00', 4),
    ];

    it('returns upcoming_pair before the first slot and during gaps', () => {
      const before = selectLunchRoomWindow(slots, [], 7 * 60 + 45);
      expect(before.state).toBe('upcoming_pair');
      expect(before.primaryKind).toBe('next');
      expect(before.primarySlot?.slot.id).toBe('s1');
      expect(before.secondaryKind).toBe('following');
      expect(before.secondarySlot?.slot.id).toBe('s2');

      const gap = selectLunchRoomWindow(slots, [], 9 * 60 + 45);
      expect(gap.state).toBe('upcoming_pair');
      expect(gap.primarySlot?.slot.id).toBe('s2');
      expect(gap.secondarySlot?.slot.id).toBe('s3');
    });

    it('returns active_with_next while a non-final slot is active', () => {
      const win = selectLunchRoomWindow(slots, [], 12 * 60 + 45);
      expect(win.state).toBe('active_with_next');
      expect(win.primaryKind).toBe('now');
      expect(win.primarySlot?.slot.id).toBe('s3');
      expect(win.secondaryKind).toBe('next');
      expect(win.secondarySlot?.slot.id).toBe('s4');
    });

    it('returns active_last during the final slot and day_complete afterwards', () => {
      const last = selectLunchRoomWindow(slots, [], 15 * 60 + 0);
      expect(last.state).toBe('active_last');
      expect(last.primaryKind).toBe('now');
      expect(last.primarySlot?.slot.id).toBe('s4');
      expect(last.secondarySlot).toBeNull();

      const done = selectLunchRoomWindow(slots, [], 16 * 60 + 30);
      expect(done.state).toBe('day_complete');
      expect(done.primarySlot).toBeNull();
      expect(done.secondarySlot).toBeNull();
    });

    it('includes relevant between-slot appointments as callouts without displacing main slots', () => {
      const betweenAppt = makeAppointment('a1', 'Arzt', '12:05', '12:25');
      const lateAppt = makeAppointment('a2', 'Abholung', '16:15', '16:30');
      const win = selectLunchRoomWindow(slots, [betweenAppt, lateAppt], 11 * 60 + 30);

      expect(win.state).toBe('active_with_next');
      expect(win.primarySlot?.slot.id).toBe('s2');
      expect(win.secondarySlot?.slot.id).toBe('s3');
      expect(win.calloutAppointments.map((a) => a.id)).toEqual(['a1']);
    });
  });

  describe('buildSingleClientTimeline', () => {
    it('classifies leading, trailing, interior, full, and none overlaps accurately', () => {
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '13:30', '14:15')).toBe('leading');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '14:00', '14:30')).toBe('leading');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '15:30', '16:15')).toBe('trailing');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '15:30', '16:00')).toBe('trailing');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '14:45', '14:55')).toBe('interior');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '14:00', '16:00')).toBe('full');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '13:30', '13:50')).toBe('none');
      expect(classifySingleClientPartialOverlap('14:00', '16:00', '15:00', undefined, true)).toBe(
        'trailing'
      );
    });

    it('cleaves exact-start and exact-end appointments into their own rows and shifts slot boundaries', () => {
      const slots = [makeSlot('s-after', 'Nachmittags-Angebot', '14:00', '16:00', 1)];
      const exactStart = makeAppointment('a-physio', 'Physiotherapie', '14:00', '14:30');
      const exactEnd = makeAppointment('a-pickup', 'Abholung', '15:30', '16:00');

      const startOnly = buildSingleClientTimeline(slots, [exactStart]);
      expect(startOnly.map((item) => item.kind)).toEqual(['appointment', 'slot']);
      expect(startOnly[0].kind === 'appointment' && startOnly[0].placement).toBe('leading');
      expect(startOnly[1].kind === 'slot' && startOnly[1].displayStartTime).toBe('14:30');
      expect(startOnly[1].kind === 'slot' && startOnly[1].displayEndTime).toBe('16:00');
      expect(startOnly[1].kind === 'slot' && startOnly[1].interiorAppointments).toEqual([]);

      const endOnly = buildSingleClientTimeline(slots, [exactEnd]);
      expect(endOnly.map((item) => item.kind)).toEqual(['slot', 'appointment']);
      expect(endOnly[0].kind === 'slot' && endOnly[0].displayStartTime).toBe('14:00');
      expect(endOnly[0].kind === 'slot' && endOnly[0].displayEndTime).toBe('15:30');
      expect(endOnly[1].kind === 'appointment' && endOnly[1].placement).toBe('trailing');
    });

    it('trims slot boundaries for leading/trailing overlaps and keeps interior overlaps inside the slot', () => {
      const slots = [
        makeSlot('s-lunch', 'Mittagessen', '12:30', '13:30', 1),
        makeSlot('s-after', 'Nachmittags-Angebot', '14:00', '16:00', 2),
      ];
      const appts = [
        makeAppointment('a-lead', 'Therapie', '13:30', '14:15'),
        makeAppointment('a-inner', 'Zähneputzen', '14:45', '14:55'),
        makeAppointment('a-trail', 'Abholen', '15:40', '16:10'),
      ];

      const timeline = buildSingleClientTimeline(slots, appts);
      expect(timeline.map((item) => item.kind)).toEqual([
        'slot',
        'appointment',
        'slot',
        'appointment',
      ]);

      const firstSlot = timeline[0];
      expect(firstSlot.kind === 'slot' && firstSlot.displayStartTime).toBe('12:30');
      expect(firstSlot.kind === 'slot' && firstSlot.displayEndTime).toBe('13:30');

      const leadAppt = timeline[1];
      expect(leadAppt.kind === 'appointment' && leadAppt.placement).toBe('leading');

      const secondSlot = timeline[2];
      expect(secondSlot.kind === 'slot' && secondSlot.displayStartTime).toBe('14:15');
      expect(secondSlot.kind === 'slot' && secondSlot.displayEndTime).toBe('15:40');
      expect(
        secondSlot.kind === 'slot' && secondSlot.interiorAppointments.map((a) => a.id)
      ).toEqual(['a-inner']);

      const trailAppt = timeline[3];
      expect(trailAppt.kind === 'appointment' && trailAppt.placement).toBe('trailing');
    });

    it('handles endsDay overlapping a slot by trimming end time and placing appointment after', () => {
      const slots = [makeSlot('s-after', 'Nachmittags-Angebot', '14:00', '16:00', 1)];
      const endsDayAppt = makeAppointment('a-home', 'Heimfahrt', '15:00', undefined, true);

      const timeline = buildSingleClientTimeline(slots, [endsDayAppt]);
      expect(timeline).toHaveLength(2);
      expect(timeline[0].kind === 'slot' && timeline[0].displayStartTime).toBe('14:00');
      expect(timeline[0].kind === 'slot' && timeline[0].displayEndTime).toBe('15:00');
      expect(timeline[1].kind === 'appointment' && timeline[1].placement).toBe('trailing');
    });

    it('deduplicates an appointment that touches the trailing edge of one slot and leading edge of the next', () => {
      const slots = [
        makeSlot('s1', 'Vormittag', '10:00', '12:00', 1),
        makeSlot('s2', 'Mittagessen', '12:30', '13:30', 2),
      ];
      const bridging = makeAppointment('a-bridge', 'Arzt', '11:45', '12:45');

      const timeline = buildSingleClientTimeline(slots, [bridging]);
      const apptItems = timeline.filter((item) => item.kind === 'appointment');
      expect(apptItems).toHaveLength(1);
      expect(apptItems[0].kind === 'appointment' && apptItems[0].appointment.id).toBe('a-bridge');
    });
  });

  describe('selectFocusSlot', () => {
    const slots = [
      makeSlot('s1', 'Frühstück', '08:30', '09:30', 1),
      makeSlot('s2', 'Vormittag', '10:00', '12:00', 2),
      makeSlot('s3', 'Mittagessen', '12:30', '13:30', 3),
    ];

    it('returns active slot when inside window, upcoming with countdown in gaps, and day_complete afterwards', () => {
      const active = selectFocusSlot(slots, [], 10 * 60 + 45);
      expect(active.state).toBe('active');
      expect(active.slot?.slot.id).toBe('s2');
      expect(active.timeState).toBe('now');
      expect(active.nextSlot?.slot.id).toBe('s3');

      const upcoming = selectFocusSlot(slots, [], 9 * 60 + 40);
      expect(upcoming.state).toBe('upcoming');
      expect(upcoming.slot?.slot.id).toBe('s2');
      expect(upcoming.timeState).toBe('upcoming');
      expect(upcoming.minutesUntilStart).toBe(20);

      const done = selectFocusSlot(slots, [], 15 * 60);
      expect(done.state).toBe('day_complete');
      expect(done.slot).toBeNull();
    });

    it('supports pinned focusSlotId and includes relevant between-slot callouts', () => {
      const callout = makeAppointment('a1', 'Arzt', '09:45', '09:55');
      const pinned = selectFocusSlot(slots, [callout], 9 * 60 + 35, 's3');
      expect(pinned.state).toBe('pinned');
      expect(pinned.slot?.slot.id).toBe('s3');
      expect(pinned.timeState).toBe('upcoming');
      expect(pinned.minutesUntilStart).toBe(175);
      expect(pinned.calloutAppointments.map((a) => a.id)).toEqual(['a1']);
    });
  });

  describe('mergeSingleClientSubChronology', () => {
    it('displaces overlapping generic chronology slots and sorts chronologically while keeping plan_info after', () => {
      const generic1 = makeSlot('s-morning', 'Frühstück', '08:30', '09:30', 1);
      const generic2 = makeSlot('s-forenoon', 'Vormittag', '10:00', '12:00', 2);
      const subSlot: ProjectedSlot = {
        ...makeSlot('sub-1', 'Sonder-Werkstatt', '10:30', '11:30', 1),
        slot: {
          ...makeSlot('sub-1', 'Sonder-Werkstatt', '10:30', '11:30', 1).slot,
          section: 'sub_chronology',
        },
      };
      const planInfo: ProjectedSlot = {
        ...makeSlot('info-1', 'Tagesinfo', null, null, 1),
        slot: {
          ...makeSlot('info-1', 'Tagesinfo', null, null, 1).slot,
          section: 'plan_info',
        },
      };

      const merged = mergeSingleClientSubChronology([generic1, generic2, subSlot, planInfo]);
      expect(merged.map((s) => s.slot.id)).toEqual(['s-morning', 'sub-1', 'info-1']);
    });
  });

  describe('displayLanguages helpers', () => {
    it('resolves bundled locales, regional subtags, custom labels, and German fallbacks', () => {
      expect(resolveDisplayIntlLocale('tr')).toBe('tr-TR');
      expect(resolveDisplayIntlLocale('en-US')).toBe('en-GB');
      expect(resolveDisplayIntlLocale('xx')).toBe('de-DE');

      expect(
        resolveLocalizedText('Mittagessen', { en: 'Lunch', tr: 'Öğle yemeği' }, 'TR')
      ).toBe('Öğle yemeği');
      expect(resolveLocalizedText('Mittagessen', { en: 'Lunch' }, 'en-US')).toBe('Lunch');
      expect(resolveLocalizedText('Mittagessen', { en: 'Lunch' }, 'fr')).toBe('Mittagessen');

      const sym = { label: 'Nudeln', translations: { en: 'Pasta' } };
      expect(resolveLocalizedSymbolLabel(sym, 'en')).toBe('Pasta');
      expect(resolveLocalizedSymbolLabel(sym, 'en', 'Spaghetti Bolognese')).toBe(
        'Spaghetti Bolognese'
      );
    });
  });
});
