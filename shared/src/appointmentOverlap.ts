import type {
  AssociationCard,
  ProjectedCard,
  ProjectedSlot,
  TemplateSlot,
} from './schemas.js';

export type AppointmentOverlapKind = 'none' | 'partial' | 'full';

export interface ClientSlotAppointmentState {
  isFullOverlap: boolean;
  fullAppointments: AssociationCard[];
  partialAppointments: AssociationCard[];
}

export type ChronologyTimelineItem =
  | { kind: 'slot'; slot: ProjectedSlot }
  | { kind: 'between_appointment'; appointment: ProjectedCard };

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Classifies overlap between a special appointment and a chronology slot:
 * - 'none': no overlap
 * - 'full': appointment covers the entire slot duration (or longer)
 * - 'partial': appointment overlaps part of the slot
 */
export function classifyAppointmentOverlap(
  slotStart?: string | null,
  slotEnd?: string | null,
  apptStart?: string,
  apptEnd?: string
): AppointmentOverlapKind {
  if (!slotStart || !apptStart) return 'none';
  const sStart = timeToMinutes(slotStart);
  const sEnd = slotEnd ? timeToMinutes(slotEnd) : sStart + 60;
  const aStart = timeToMinutes(apptStart);
  const aEnd = apptEnd ? timeToMinutes(apptEnd) : aStart + 15;

  if (aEnd <= sStart || aStart >= sEnd) return 'none';
  if (aStart <= sStart && aEnd >= sEnd) return 'full';
  return 'partial';
}

/**
 * Computes a client's appointment overlaps for a single chronology slot
 * so the Planning Wizard can dim/badge full-slot overlaps and flag partial overlaps.
 */
export function getClientSlotAppointmentState(
  slot: Pick<TemplateSlot, 'startTime' | 'endTime'>,
  clientId: string,
  specialAppointments: AssociationCard[]
): ClientSlotAppointmentState {
  const fullAppointments: AssociationCard[] = [];
  const partialAppointments: AssociationCard[] = [];

  const clientAppointments = specialAppointments
    .filter((appt) => appt.clientIds.includes(clientId))
    .slice()
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  for (const appt of clientAppointments) {
    const overlap = classifyAppointmentOverlap(
      slot.startTime,
      slot.endTime,
      appt.startTime,
      appt.endTime
    );
    if (overlap === 'full') {
      fullAppointments.push(appt);
    } else if (overlap === 'partial') {
      partialAppointments.push(appt);
    }
  }

  return {
    isFullOverlap: fullAppointments.length > 0,
    fullAppointments,
    partialAppointments,
  };
}

/**
 * Returns the earliest `endsDay` special appointment for `clientId` whose `startTime`
 * is at or before this chronology slot's `startTime`, or `null` if none applies.
 */
export function getClientDayEndingAppointment(
  slot: Pick<TemplateSlot, 'startTime'>,
  clientId: string,
  specialAppointments: AssociationCard[]
): AssociationCard | null {
  if (!slot.startTime) return null;
  const slotStartMins = timeToMinutes(slot.startTime);
  const matching = specialAppointments
    .filter(
      (appt) =>
        appt.endsDay === true &&
        appt.clientIds.includes(clientId) &&
        Boolean(appt.startTime) &&
        slotStartMins >= timeToMinutes(appt.startTime!)
    )
    .sort((a, b) => timeToMinutes(a.startTime!) - timeToMinutes(b.startTime!));
  return matching[0] ?? null;
}

/**
 * Returns true if the client has an `endsDay` special appointment whose startTime
 * is at or before this chronology slot's startTime (so they should not appear
 * in activity pools from that time onward).
 */
export function hasClientEndedDayBeforeSlot(
  slot: Pick<TemplateSlot, 'startTime'>,
  clientId: string,
  specialAppointments: AssociationCard[]
): boolean {
  return Boolean(getClientDayEndingAppointment(slot, clientId, specialAppointments));
}

/**
 * Interleaves between-slot special appointments (those with `'none'` overlap
 * against every timed chronology slot) in chronological order between slots.
 */
export function buildChronologyTimeline(
  chronologySlots: ProjectedSlot[],
  specialAppointments: ProjectedCard[]
): ChronologyTimelineItem[] {
  const timedSlots = chronologySlots.filter((s) => Boolean(s.slot.startTime));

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

  const timeline: ChronologyTimelineItem[] = [];
  let apptIdx = 0;

  for (const projSlot of chronologySlots) {
    if (projSlot.slot.startTime) {
      const slotStartMins = timeToMinutes(projSlot.slot.startTime);
      while (apptIdx < betweenAppointments.length) {
        const appt = betweenAppointments[apptIdx];
        const apptStartMins = timeToMinutes(appt.startTime!);
        if (apptStartMins < slotStartMins) {
          timeline.push({ kind: 'between_appointment', appointment: appt });
          apptIdx += 1;
        } else {
          break;
        }
      }
    }
    timeline.push({ kind: 'slot', slot: projSlot });
  }

  while (apptIdx < betweenAppointments.length) {
    timeline.push({
      kind: 'between_appointment',
      appointment: betweenAppointments[apptIdx],
    });
    apptIdx += 1;
  }

  return timeline;
}
