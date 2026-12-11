const STRICT_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface TimelineRange {
  startMinutes: number;
  endMinutes: number;
  hours: number[];
}

export interface OverlapColumnEntry<T> {
  item: T;
  startMin: number;
  endMin: number;
  columnIndex: number;
  columnCount: number;
}

/**
 * Parses an `'HH:MM'` string (`00:00`..`23:59`) into minutes `0..1439`.
 * Returns `null` for null, undefined, or invalid strings.
 */
export function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (typeof time !== 'string') return null;
  const match = STRICT_TIME_REGEX.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  return hours * 60 + mins;
}

/**
 * Formats minutes into a valid `'HH:MM'` string (`00:00`..`23:59`).
 * Values `>= 1440` (or multiples of 15 past `1425`) clamp to `1425` (`'23:45'`);
 * non-multiples within `[0, 1439]` remain exact; negative values clamp to `'00:00'`.
 */
export function formatMinutesToTime(minutes: number): string {
  const rounded = Number.isFinite(minutes) ? Math.round(minutes) : 0;
  const clamped =
    rounded < 0
      ? 0
      : rounded >= 1440
        ? 1425
        : rounded;
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Snaps `minutes` to the nearest `step` (default 15 minutes).
 */
export function snapMinutes(minutes: number, step = 15): number {
  const safeStep = step > 0 && Number.isFinite(step) ? step : 15;
  const snapped = Math.round(minutes / safeStep) * safeStep;
  return snapped === 0 ? 0 : snapped;
}

/**
 * Computes the visible whole-hour timeline range `[startMinutes, endMinutes]`
 * and hour labels `hours` (inclusive). Defaults to `07:00–20:00` and expands
 * to whole hours within `[0, 1440]` if any slot extends earlier or later.
 */
export function computeTimelineRange(
  slots: Array<{ startTime: string | null; endTime: string | null }>,
  defaultStartHour = 7,
  defaultEndHour = 20
): TimelineRange {
  let startMinutes = Math.max(0, Math.min(24, Math.floor(defaultStartHour)) * 60);
  let endMinutes = Math.max(
    startMinutes + 60,
    Math.min(24, Math.ceil(defaultEndHour)) * 60
  );

  for (const slot of slots) {
    const startMin = parseTimeToMinutes(slot.startTime);
    const endMin = parseTimeToMinutes(slot.endTime);

    if (startMin !== null) {
      startMinutes = Math.min(startMinutes, Math.floor(startMin / 60) * 60);
      const effectiveEnd =
        endMin !== null && endMin > startMin
          ? endMin
          : Math.min(1440, startMin + 60);
      endMinutes = Math.max(endMinutes, Math.ceil(effectiveEnd / 60) * 60);
    } else if (endMin !== null) {
      endMinutes = Math.max(endMinutes, Math.ceil(endMin / 60) * 60);
    }
  }

  startMinutes = Math.max(0, startMinutes);
  endMinutes = Math.min(1440, endMinutes);

  const startHour = Math.floor(startMinutes / 60);
  const endHour = Math.ceil(endMinutes / 60);
  const hours: number[] = [];
  for (let h = startHour; h <= endHour; h++) {
    hours.push(h);
  }

  return { startMinutes, endMinutes, hours };
}

/**
 * Assigns side-by-side column indices and cluster column counts (Google Calendar style)
 * for timed slots. Slots without a valid `startTime` are omitted.
 */
export function computeOverlapColumns<
  T extends { id: string; startTime: string | null; endTime: string | null },
>(slots: T[], defaultDurationMin = 60): Array<OverlapColumnEntry<T>> {
  const parsed = slots
    .map((item) => {
      const startMin = parseTimeToMinutes(item.startTime);
      if (startMin === null) return null;
      const rawEnd = parseTimeToMinutes(item.endTime);
      const endMin =
        rawEnd !== null && rawEnd > startMin
          ? rawEnd
          : Math.min(1440, startMin + defaultDurationMin);
      return { item, startMin, endMin };
    })
    .filter(
      (entry): entry is { item: T; startMin: number; endMin: number } =>
        entry !== null
    );

  parsed.sort((a, b) => {
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    if (a.endMin !== b.endMin) return a.endMin - b.endMin;
    return a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0;
  });

  const results: Array<OverlapColumnEntry<T>> = [];
  let cluster: Array<{
    item: T;
    startMin: number;
    endMin: number;
    columnIndex: number;
  }> = [];
  let colEnds: number[] = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const columnCount = colEnds.length;
    for (const entry of cluster) {
      results.push({
        item: entry.item,
        startMin: entry.startMin,
        endMin: entry.endMin,
        columnIndex: entry.columnIndex,
        columnCount,
      });
    }
    cluster = [];
    colEnds = [];
    clusterMaxEnd = -1;
  };

  for (const entry of parsed) {
    if (cluster.length > 0 && entry.startMin >= clusterMaxEnd) {
      flushCluster();
    }

    let assignedCol = colEnds.findIndex((colEnd) => colEnd <= entry.startMin);
    if (assignedCol === -1) {
      assignedCol = colEnds.length;
      colEnds.push(entry.endMin);
    } else {
      colEnds[assignedCol] = entry.endMin;
    }

    cluster.push({
      ...entry,
      columnIndex: assignedCol,
    });
    clusterMaxEnd = Math.max(clusterMaxEnd, entry.endMin);
  }

  flushCluster();
  return results;
}
