import { classifyAppointmentOverlap, timeToMinutes } from './appointmentOverlap.js';
import type { ProjectedCard, ProjectedSlot } from './schemas.js';

export type LunchRoomWindowState =
  | 'active_with_next'
  | 'active_last'
  | 'upcoming_pair'
  | 'day_complete';

export interface LunchRoomWindowResult {
  state: LunchRoomWindowState;
  primarySlot: ProjectedSlot | null;
  primaryKind: 'now' | 'next' | null;
  secondarySlot: ProjectedSlot | null;
  secondaryKind: 'next' | 'following' | null;
  calloutAppointments: ProjectedCard[];
}

export type SingleClientOverlapKind = 'none' | 'full' | 'leading' | 'trailing' | 'interior';

export type SingleClientTimelineItem =
  | {
      kind: 'slot';
      slot: ProjectedSlot;
      displayStartTime: string | null;
      displayEndTime: string | null;
      interiorAppointments: ProjectedCard[];
    }
  | {
      kind: 'appointment';
      appointment: ProjectedCard;
      placement: 'between' | 'leading' | 'trailing';
    };

export type FocusSlotState = 'pinned' | 'active' | 'upcoming' | 'day_complete';

export interface FocusSlotResult {
  state: FocusSlotState;
  slot: ProjectedSlot | null;
  timeState: 'past' | 'now' | 'upcoming' | null;
  minutesUntilStart: number | null;
  nextSlot: ProjectedSlot | null;
  calloutAppointments: ProjectedCard[];
}

export function minutesToTime(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function getSlotWindowMinutes(slot: ProjectedSlot): { startMins: number; endMins: number } | null {
  if (!slot.slot.startTime) return null;
  const startMins = timeToMinutes(slot.slot.startTime);
  const endMins = slot.slot.endTime ? timeToMinutes(slot.slot.endTime) : startMins + 60;
  return { startMins, endMins };
}

/**
 * Selects the smart 2-slot chronology window for the 16:9 Lunch Room TV display:
 * - Active slot: [Current, Next] (or [Current] alone when on the last slot)
 * - Gap / before first slot: [Upcoming Next, Following] (or [Upcoming Next] if only 1 left)
 * - After last slot: 'day_complete'
 *
 * Between-slot Special Appointments never displace main chronology slots; relevant
 * ongoing/upcoming ones inside or right before/between the shown slots are returned
 * in `calloutAppointments`.
 */
export function selectLunchRoomWindow(
  chronologySlots: ProjectedSlot[],
  specialAppointments: ProjectedCard[],
  nowMins: number
): LunchRoomWindowResult {
  const timedSlots = chronologySlots
    .filter((s) => Boolean(s.slot.startTime))
    .slice()
    .sort((a, b) => timeToMinutes(a.slot.startTime!) - timeToMinutes(b.slot.startTime!));

  const betweenAppointments = specialAppointments
    .filter((appt) => {
      if (!appt.startTime) return false;
      return timedSlots.every(
        (s) =>
          classifyAppointmentOverlap(
            s.slot.startTime,
            s.slot.endTime,
            appt.startTime,
            appt.endTime
          ) === 'none'
      );
    })
    .slice()
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  const activeIdx = timedSlots.findIndex((s) => {
    const win = getSlotWindowMinutes(s);
    return win !== null && nowMins >= win.startMins && nowMins < win.endMins;
  });

  let state: LunchRoomWindowState;
  let primarySlot: ProjectedSlot | null = null;
  let primaryKind: 'now' | 'next' | null = null;
  let secondarySlot: ProjectedSlot | null = null;
  let secondaryKind: 'next' | 'following' | null = null;

  if (activeIdx >= 0) {
    primarySlot = timedSlots[activeIdx];
    primaryKind = 'now';
    if (activeIdx + 1 < timedSlots.length) {
      state = 'active_with_next';
      secondarySlot = timedSlots[activeIdx + 1];
      secondaryKind = 'next';
    } else {
      state = 'active_last';
    }
  } else {
    const nextIdx = timedSlots.findIndex((s) => {
      const win = getSlotWindowMinutes(s);
      return win !== null && nowMins < win.startMins;
    });
    if (nextIdx >= 0) {
      state = 'upcoming_pair';
      primarySlot = timedSlots[nextIdx];
      primaryKind = 'next';
      if (nextIdx + 1 < timedSlots.length) {
        secondarySlot = timedSlots[nextIdx + 1];
        secondaryKind = 'following';
      }
    } else {
      state = 'day_complete';
    }
  }

  const windowCutoffSlot = secondarySlot ?? primarySlot;
  const windowEndMins = windowCutoffSlot
    ? getSlotWindowMinutes(windowCutoffSlot)?.endMins ?? null
    : null;

  const calloutAppointments = betweenAppointments.filter((appt) => {
    const aStart = timeToMinutes(appt.startTime!);
    const aEnd = appt.endTime ? timeToMinutes(appt.endTime) : aStart + 15;
    if (aEnd <= nowMins) return false;
    if (windowEndMins === null) return true;
    return aStart < windowEndMins;
  });

  return {
    state,
    primarySlot,
    primaryKind,
    secondarySlot,
    secondaryKind,
    calloutAppointments,
  };
}

/**
 * Classifies how a client's Special Appointment overlaps a single chronology slot
 * for the Client Room portrait view, distinguishing boundary-crossing overlaps
 * ('leading' / 'trailing') from fully interior overlaps ('interior').
 */
export function classifySingleClientPartialOverlap(
  slotStart?: string | null,
  slotEnd?: string | null,
  apptStart?: string,
  apptEnd?: string,
  endsDay?: boolean
): SingleClientOverlapKind {
  if (!slotStart || !apptStart) return 'none';
  const sStart = timeToMinutes(slotStart);
  const sEnd = slotEnd ? timeToMinutes(slotEnd) : sStart + 60;
  const aStart = timeToMinutes(apptStart);
  const aEnd = apptEnd ? timeToMinutes(apptEnd) : aStart + 15;

  if (aEnd <= sStart || aStart >= sEnd) return 'none';
  if (aStart <= sStart && aEnd >= sEnd) return 'full';
  if (endsDay && aStart > sStart && aStart < sEnd) return 'trailing';
  if (aStart <= sStart && aEnd > sStart && aEnd < sEnd) return 'leading';
  if (aStart > sStart && aStart < sEnd && aEnd >= sEnd) return 'trailing';
  return 'interior';
}

/**
 * Builds the portrait Client Room chronology timeline:
 * - Trims slot boundaries when appointments cross into the start ('leading') or end ('trailing')
 * - Places 'leading' appointments before and 'trailing' appointments after the affected slot
 * - Attaches 'interior' overlapping appointments directly onto the slot
 * - Interleaves non-overlapping between-slot appointments chronologically
 * - Deduplicates appointments so an appointment bridging two slots renders only once
 */
export function buildSingleClientTimeline(
  chronologySlots: ProjectedSlot[],
  clientAppointments: ProjectedCard[]
): SingleClientTimelineItem[] {
  const timedSlots = chronologySlots.filter((s) => Boolean(s.slot.startTime));
  const sortedAppts = clientAppointments
    .filter((appt) => Boolean(appt.startTime))
    .slice()
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  const fullApptIds = new Set<string>();
  for (const appt of sortedAppts) {
    if (
      timedSlots.some(
        (s) =>
          classifySingleClientPartialOverlap(
            s.slot.startTime,
            s.slot.endTime,
            appt.startTime,
            appt.endTime,
            appt.endsDay
          ) === 'full'
      )
    ) {
      fullApptIds.add(appt.id);
    }
  }

  const betweenAppts = sortedAppts.filter(
    (appt) =>
      !fullApptIds.has(appt.id) &&
      timedSlots.every(
        (s) =>
          classifySingleClientPartialOverlap(
            s.slot.startTime,
            s.slot.endTime,
            appt.startTime,
            appt.endTime,
            appt.endsDay
          ) === 'none'
      )
  );

  const renderedApptIds = new Set<string>();
  const timeline: SingleClientTimelineItem[] = [];
  let betweenIdx = 0;

  for (const projSlot of chronologySlots) {
    const slotStart = projSlot.slot.startTime;
    const slotEnd = projSlot.slot.endTime;

    if (!slotStart) {
      timeline.push({
        kind: 'slot',
        slot: projSlot,
        displayStartTime: null,
        displayEndTime: null,
        interiorAppointments: [],
      });
      continue;
    }

    const baseStartMins = timeToMinutes(slotStart);
    const baseEndMins = slotEnd ? timeToMinutes(slotEnd) : baseStartMins + 60;

    while (betweenIdx < betweenAppts.length) {
      const appt = betweenAppts[betweenIdx];
      if (timeToMinutes(appt.startTime!) < baseStartMins) {
        if (!renderedApptIds.has(appt.id)) {
          renderedApptIds.add(appt.id);
          timeline.push({ kind: 'appointment', appointment: appt, placement: 'between' });
        }
        betweenIdx += 1;
      } else {
        break;
      }
    }

    let trimmedStartMins = baseStartMins;
    let trimmedEndMins = baseEndMins;
    const leadingAppts: ProjectedCard[] = [];
    const trailingAppts: ProjectedCard[] = [];
    const interiorAppts: ProjectedCard[] = [];

    for (const appt of sortedAppts) {
      if (fullApptIds.has(appt.id)) continue;
      const kind = classifySingleClientPartialOverlap(
        slotStart,
        slotEnd,
        appt.startTime,
        appt.endTime,
        appt.endsDay
      );
      if (kind === 'leading') {
        const aEnd = appt.endTime
          ? timeToMinutes(appt.endTime)
          : timeToMinutes(appt.startTime!) + 15;
        trimmedStartMins = Math.max(trimmedStartMins, aEnd);
        leadingAppts.push(appt);
      } else if (kind === 'trailing') {
        const aStart = timeToMinutes(appt.startTime!);
        trimmedEndMins = Math.min(trimmedEndMins, aStart);
        trailingAppts.push(appt);
      } else if (kind === 'interior') {
        interiorAppts.push(appt);
      }
    }

    for (const appt of leadingAppts) {
      if (!renderedApptIds.has(appt.id)) {
        renderedApptIds.add(appt.id);
        timeline.push({ kind: 'appointment', appointment: appt, placement: 'leading' });
      }
    }

    if (trimmedStartMins < trimmedEndMins) {
      timeline.push({
        kind: 'slot',
        slot: projSlot,
        displayStartTime: minutesToTime(trimmedStartMins),
        displayEndTime:
          slotEnd || trimmedEndMins !== baseEndMins ? minutesToTime(trimmedEndMins) : null,
        interiorAppointments: interiorAppts,
      });
    }

    for (const appt of trailingAppts) {
      if (!renderedApptIds.has(appt.id)) {
        renderedApptIds.add(appt.id);
        timeline.push({ kind: 'appointment', appointment: appt, placement: 'trailing' });
      }
    }
  }

  while (betweenIdx < betweenAppts.length) {
    const appt = betweenAppts[betweenIdx];
    if (!renderedApptIds.has(appt.id)) {
      renderedApptIds.add(appt.id);
      timeline.push({ kind: 'appointment', appointment: appt, placement: 'between' });
    }
    betweenIdx += 1;
  }

  return timeline;
}

/**
 * Selects the focal slot for `current_item_focus` views:
 * - Pinned mode: returns the requested `focusSlotId` if present in `chronologySlots`
 * - Dynamic mode: active slot ('now'), else next upcoming slot ('upcoming' + `minutesUntilStart`),
 *   else 'day_complete'
 * Also returns relevant between-slot appointments occurring before the focused slot finishes.
 */
export function selectFocusSlot(
  chronologySlots: ProjectedSlot[],
  specialAppointments: ProjectedCard[],
  nowMins: number,
  focusSlotId?: string | null
): FocusSlotResult {
  const timedSlots = chronologySlots
    .filter((s) => Boolean(s.slot.startTime))
    .slice()
    .sort((a, b) => timeToMinutes(a.slot.startTime!) - timeToMinutes(b.slot.startTime!));

  const betweenAppointments = specialAppointments
    .filter((appt) => {
      if (!appt.startTime) return false;
      return timedSlots.every(
        (s) =>
          classifyAppointmentOverlap(
            s.slot.startTime,
            s.slot.endTime,
            appt.startTime,
            appt.endTime
          ) === 'none'
      );
    })
    .slice()
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  const computeCallouts = (targetSlot: ProjectedSlot | null): ProjectedCard[] => {
    if (!targetSlot) return [];
    const win = getSlotWindowMinutes(targetSlot);
    const windowEndMins = win?.endMins ?? null;
    return betweenAppointments.filter((appt) => {
      const aStart = timeToMinutes(appt.startTime!);
      const aEnd = appt.endTime ? timeToMinutes(appt.endTime) : aStart + 15;
      if (aEnd <= nowMins) return false;
      if (windowEndMins === null) return true;
      return aStart < windowEndMins;
    });
  };

  if (focusSlotId) {
    const pinned = chronologySlots.find((s) => s.slot.id === focusSlotId);
    if (pinned) {
      const win = getSlotWindowMinutes(pinned);
      let timeState: 'past' | 'now' | 'upcoming' = 'upcoming';
      let minutesUntilStart: number | null = null;
      if (win) {
        if (nowMins >= win.startMins && nowMins < win.endMins) {
          timeState = 'now';
        } else if (nowMins >= win.endMins) {
          timeState = 'past';
        } else {
          timeState = 'upcoming';
          minutesUntilStart = win.startMins - nowMins;
        }
      }
      const timedIdx = timedSlots.findIndex((s) => s.slot.id === pinned.slot.id);
      const nextSlot =
        timedIdx >= 0 && timedIdx + 1 < timedSlots.length ? timedSlots[timedIdx + 1] : null;
      return {
        state: 'pinned',
        slot: pinned,
        timeState,
        minutesUntilStart,
        nextSlot,
        calloutAppointments: computeCallouts(pinned),
      };
    }
  }

  const activeIdx = timedSlots.findIndex((s) => {
    const win = getSlotWindowMinutes(s);
    return win !== null && nowMins >= win.startMins && nowMins < win.endMins;
  });

  if (activeIdx >= 0) {
    const activeSlot = timedSlots[activeIdx];
    return {
      state: 'active',
      slot: activeSlot,
      timeState: 'now',
      minutesUntilStart: null,
      nextSlot: timedSlots[activeIdx + 1] ?? null,
      calloutAppointments: computeCallouts(activeSlot),
    };
  }

  const nextIdx = timedSlots.findIndex((s) => {
    const win = getSlotWindowMinutes(s);
    return win !== null && nowMins < win.startMins;
  });

  if (nextIdx >= 0) {
    const nextUpcoming = timedSlots[nextIdx];
    const win = getSlotWindowMinutes(nextUpcoming)!;
    return {
      state: 'upcoming',
      slot: nextUpcoming,
      timeState: 'upcoming',
      minutesUntilStart: win.startMins - nowMins,
      nextSlot: timedSlots[nextIdx + 1] ?? null,
      calloutAppointments: computeCallouts(nextUpcoming),
    };
  }

  return {
    state: 'day_complete',
    slot: null,
    timeState: null,
    minutesUntilStart: null,
    nextSlot: null,
    calloutAppointments: [],
  };
}

/**
 * Merges `sub_chronology` slots chronologically into `chronology` for single-client views.
 * Any timed `sub_chronology` slot displaces generic `chronology` slots whose time window overlaps it.
 */
export function mergeSingleClientSubChronology(slots: ProjectedSlot[]): ProjectedSlot[] {
  const planInfoSlots = slots.filter((s) => s.slot.section === 'plan_info');
  const chronologySlots = slots.filter((s) => s.slot.section === 'chronology');
  const subChronologySlots = slots.filter((s) => s.slot.section === 'sub_chronology');

  const timedSubWindows = subChronologySlots
    .map((s) => getSlotWindowMinutes(s))
    .filter((w): w is { startMins: number; endMins: number } => w !== null);

  const nonOverlappingChronology = chronologySlots.filter((s) => {
    const win = getSlotWindowMinutes(s);
    if (!win) return true;
    return !timedSubWindows.some(
      (sub) => win.startMins < sub.endMins && sub.startMins < win.endMins
    );
  });

  const mergedChronology = [...nonOverlappingChronology, ...subChronologySlots].sort((a, b) => {
    const aHasTime = Boolean(a.slot.startTime);
    const bHasTime = Boolean(b.slot.startTime);
    if (aHasTime && bHasTime) {
      const diff = timeToMinutes(a.slot.startTime!) - timeToMinutes(b.slot.startTime!);
      if (diff !== 0) return diff;
    } else if (aHasTime !== bHasTime) {
      return aHasTime ? -1 : 1;
    }
    if (a.slot.section !== b.slot.section) {
      return a.slot.section === 'sub_chronology' ? -1 : 1;
    }
    return a.slot.sortOrder - b.slot.sortOrder;
  });

  return [...mergedChronology, ...planInfoSlots];
}
