const STRICT_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface TimelineRange {
  startMinutes: number;
  endMinutes: number;
  hours: number[];
  ticks: number[];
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

function normalizeStepMinutes(stepMinutes = 15): number {
  if (!Number.isFinite(stepMinutes)) return 15;
  return Math.max(1, Math.min(60, Math.round(stepMinutes)));
}

function buildTimelineRange(
  startMinutes: number,
  endMinutes: number,
  stepMinutes = 15
): TimelineRange {
  const safeStep = normalizeStepMinutes(stepMinutes);
  const visualTickStep = safeStep < 5 ? 5 : safeStep;
  const clampedStart = Math.max(0, Math.min(1440, startMinutes));
  const clampedEnd = Math.max(clampedStart, Math.min(1440, endMinutes));

  const startHour = Math.ceil(clampedStart / 60);
  const endHour = Math.floor(clampedEnd / 60);
  const hours: number[] = [];
  for (let h = startHour; h <= endHour; h++) {
    hours.push(h);
  }

  const ticks: number[] = [];
  for (let t = clampedStart; t <= clampedEnd; t += visualTickStep) {
    ticks.push(t);
  }
  if (ticks[ticks.length - 1] !== clampedEnd) {
    ticks.push(clampedEnd);
  }

  return {
    startMinutes: clampedStart,
    endMinutes: clampedEnd,
    hours,
    ticks,
  };
}

/**
 * Computes the visible timeline range `[startMinutes, endMinutes]`, whole hours `hours`,
 * and `stepMinutes`-aligned `ticks` (inclusive). When no timed slots exist, centers
 * ±`bufferMinutes` around `emptyCenterMinutes` (default `12:00` → `10:30–13:30`).
 * Otherwise wraps `[minStart - bufferMinutes, maxEnd + bufferMinutes]` aligned to
 * `stepMinutes` increments within `[0, 1440]`.
 */
export function computeTimelineRange(
  slots: Array<{ startTime: string | null; endTime: string | null }>,
  bufferMinutes = 90,
  emptyCenterMinutes = 720,
  stepMinutes = 15
): TimelineRange {
  const safeStep = normalizeStepMinutes(stepMinutes);
  let minStart: number | null = null;
  let maxEnd: number | null = null;

  for (const slot of slots) {
    const startMin = parseTimeToMinutes(slot.startTime);
    if (startMin === null) continue;
    const rawEnd = parseTimeToMinutes(slot.endTime);
    const endMin =
      rawEnd !== null && rawEnd > startMin
        ? rawEnd
        : Math.min(1440, startMin + 60);

    minStart = minStart === null ? startMin : Math.min(minStart, startMin);
    maxEnd = maxEnd === null ? endMin : Math.max(maxEnd, endMin);
  }

  if (minStart === null || maxEnd === null) {
    const startMinutes = Math.max(
      0,
      Math.floor((emptyCenterMinutes - bufferMinutes) / safeStep) * safeStep
    );
    const endMinutes = Math.min(
      1440,
      Math.ceil((emptyCenterMinutes + bufferMinutes) / safeStep) * safeStep
    );
    return buildTimelineRange(startMinutes, endMinutes, safeStep);
  }

  const startMinutes = Math.max(
    0,
    Math.floor((minStart - bufferMinutes) / safeStep) * safeStep
  );
  const endMinutes = Math.min(
    1440,
    Math.ceil((maxEnd + bufferMinutes) / safeStep) * safeStep
  );
  return buildTimelineRange(startMinutes, endMinutes, safeStep);
}

/**
 * Expands an existing `TimelineRange` during active drag/resize so the ±`bufferMinutes`
 * cushion stays available at top/bottom without ever shrinking mid-gesture.
 */
export function expandTimelineRangeForDrag(
  range: TimelineRange,
  activeStartMin: number,
  activeEndMin: number,
  bufferMinutes = 90,
  stepMinutes = 15
): TimelineRange {
  const safeStep = normalizeStepMinutes(stepMinutes);
  const newStart = Math.min(
    range.startMinutes,
    Math.max(0, Math.floor((activeStartMin - bufferMinutes) / safeStep) * safeStep)
  );
  const newEnd = Math.max(
    range.endMinutes,
    Math.min(1440, Math.ceil((activeEndMin + bufferMinutes) / safeStep) * safeStep)
  );

  if (newStart === range.startMinutes && newEnd === range.endMinutes) {
    return range;
  }

  return buildTimelineRange(newStart, newEnd, safeStep);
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
