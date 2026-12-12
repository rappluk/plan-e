import { describe, expect, it } from 'vitest';
import { TimeStringSchema } from './schemas.js';
import {
  computeOverlapColumns,
  computeTimelineRange,
  expandTimelineRangeForDrag,
  formatMinutesToTime,
  parseTimeToMinutes,
  snapMinutes,
} from './timelineLayout.js';

describe('timelineLayout helpers', () => {
  describe('parseTimeToMinutes', () => {
    it('parses valid HH:MM times and rejects invalid/empty inputs', () => {
      expect(parseTimeToMinutes('00:00')).toBe(0);
      expect(parseTimeToMinutes('08:30')).toBe(510);
      expect(parseTimeToMinutes('23:59')).toBe(1439);
      expect(parseTimeToMinutes(null)).toBeNull();
      expect(parseTimeToMinutes(undefined)).toBeNull();
      expect(parseTimeToMinutes('')).toBeNull();
      expect(parseTimeToMinutes('8:30')).toBeNull();
      expect(parseTimeToMinutes('24:00')).toBeNull();
      expect(parseTimeToMinutes('12:60')).toBeNull();
    });
  });

  describe('formatMinutesToTime & snapMinutes', () => {
    it('formats minutes to valid HH:MM strings with 00:00 and <= 23:45 clamping', () => {
      expect(formatMinutesToTime(0)).toBe('00:00');
      expect(formatMinutesToTime(-30)).toBe('00:00');
      expect(formatMinutesToTime(510)).toBe('08:30');
      expect(formatMinutesToTime(1425)).toBe('23:45');
      expect(formatMinutesToTime(1439)).toBe('23:59');
      expect(formatMinutesToTime(1440)).toBe('23:45');
      expect(formatMinutesToTime(1600)).toBe('23:45');

      for (const sample of [-10, 0, 420, 1425, 1439, 1440, 1800]) {
        expect(TimeStringSchema.safeParse(formatMinutesToTime(sample)).success).toBe(
          true
        );
      }
    });

    it('snaps minutes to 15-minute increments by default', () => {
      expect(snapMinutes(0)).toBe(0);
      expect(snapMinutes(-2)).toBe(0);
      expect(snapMinutes(547)).toBe(540);
      expect(snapMinutes(548)).toBe(555);
      expect(snapMinutes(1432)).toBe(1425);
      expect(snapMinutes(550, 30)).toBe(540);
    });
  });

  describe('computeTimelineRange', () => {
    it('returns 12:00-centered ±1.5h range (10:30–13:30) with 15-min ticks when no timed slots exist', () => {
      const empty = computeTimelineRange([{ startTime: null, endTime: null }]);
      expect(empty.startMinutes).toBe(630);
      expect(empty.endMinutes).toBe(810);
      expect(empty.hours).toEqual([11, 12, 13]);
      expect(empty.ticks).toEqual([
        630, 645, 660, 675, 690, 705, 720, 735, 750, 765, 780, 795, 810,
      ]);
    });

    it('computes minimum-necessary ±1.5h buffered range aligned to 15-min ticks', () => {
      const range = computeTimelineRange([
        { startTime: '08:35', endTime: '09:30' },
        { startTime: '14:00', endTime: '16:10' },
      ]);
      // 08:35 (515) - 90 = 425 -> floor/15 = 420 (07:00)
      // 16:10 (970) + 90 = 1060 -> ceil/15 = 1065 (17:45)
      expect(range.startMinutes).toBe(420);
      expect(range.endMinutes).toBe(1065);
      expect(range.hours).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
      expect(range.ticks[0]).toBe(420);
      expect(range.ticks[range.ticks.length - 1]).toBe(1065);
      expect(range.ticks.every((t, idx) => idx === 0 || t - range.ticks[idx - 1] === 15)).toBe(
        true
      );
    });

    it('defaults missing or non-increasing endTime to +60m and clamps bounds to 00:00..24:00', () => {
      const earlyLate = computeTimelineRange([
        { startTime: '00:30', endTime: '01:00' },
        { startTime: '22:45', endTime: null },
      ]);
      expect(earlyLate.startMinutes).toBe(0);
      expect(earlyLate.endMinutes).toBe(1440);
      expect(earlyLate.hours[0]).toBe(0);
      expect(earlyLate.hours[earlyLate.hours.length - 1]).toBe(24);
      expect(earlyLate.ticks[0]).toBe(0);
      expect(earlyLate.ticks[earlyLate.ticks.length - 1]).toBe(1440);
    });

    it('supports custom stepMinutes for ticks and alignment', () => {
      const range30 = computeTimelineRange(
        [{ startTime: '10:15', endTime: '11:15' }],
        90,
        720,
        30
      );
      // 10:15 (615) - 90 = 525 -> floor/30 = 510 (08:30)
      // 11:15 (675) + 90 = 765 -> ceil/30 = 780 (13:00)
      expect(range30.startMinutes).toBe(510);
      expect(range30.endMinutes).toBe(780);
      expect(range30.ticks).toEqual([
        510, 540, 570, 600, 630, 660, 690, 720, 750, 780,
      ]);

      const range10 = computeTimelineRange(
        [{ startTime: '10:00', endTime: '10:20' }],
        30,
        720,
        10
      );
      expect(range10.startMinutes).toBe(570);
      expect(range10.endMinutes).toBe(650);
      expect(range10.ticks).toEqual([570, 580, 590, 600, 610, 620, 630, 640, 650]);

      const range1 = computeTimelineRange(
        [{ startTime: '10:00', endTime: '10:10' }],
        15,
        720,
        1
      );
      expect(range1.startMinutes).toBe(585);
      expect(range1.endMinutes).toBe(625);
      // Visual ticks cap at 5-min spacing for sub-5-min step overrides
      expect(range1.ticks).toEqual([585, 590, 595, 600, 605, 610, 615, 620, 625]);
    });
  });

  describe('expandTimelineRangeForDrag', () => {
    it('expands top or bottom when dragging into the 1.5h buffer and never shrinks inward', () => {
      const initial = computeTimelineRange([
        { startTime: '10:00', endTime: '12:00' },
      ]);
      // 10:00 (600) - 90 = 510 (08:30); 12:00 (720) + 90 = 810 (13:30)
      expect(initial.startMinutes).toBe(510);
      expect(initial.endMinutes).toBe(810);

      // Moving within inner bounds keeps the exact same range reference
      const unchanged = expandTimelineRangeForDrag(initial, 615, 705);
      expect(unchanged).toBe(initial);

      // Dragging up toward 09:00 (540) pushes start buffer to 450 (07:30) without shrinking end
      const expandedTop = expandTimelineRangeForDrag(initial, 540, 660);
      expect(expandedTop.startMinutes).toBe(450);
      expect(expandedTop.endMinutes).toBe(810);
      expect(expandedTop.hours).toEqual([8, 9, 10, 11, 12, 13]);
      expect(expandedTop.ticks[0]).toBe(450);

      // Dragging back inward never shrinks the expanded range
      const afterInwardMove = expandTimelineRangeForDrag(expandedTop, 600, 720);
      expect(afterInwardMove).toBe(expandedTop);

      // Dragging down past 12:30 (750) -> 13:30 (810) pushes end buffer to 900 (15:00)
      const expandedBottom = expandTimelineRangeForDrag(expandedTop, 750, 810);
      expect(expandedBottom.startMinutes).toBe(450);
      expect(expandedBottom.endMinutes).toBe(900);
      expect(expandedBottom.hours).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
      expect(expandedBottom.ticks[expandedBottom.ticks.length - 1]).toBe(900);
    });
  });

  describe('computeOverlapColumns', () => {
    it('omits untimed slots and defaults missing or non-increasing endTime', () => {
      const result = computeOverlapColumns([
        { id: 'untimed', startTime: null, endTime: null },
        { id: 's1', startTime: '10:00', endTime: null },
        { id: 's2', startTime: '23:30', endTime: '23:00' },
      ]);

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        item: { id: 's1' },
        startMin: 600,
        endMin: 660,
        columnIndex: 0,
        columnCount: 1,
      });
      expect(result[1]).toMatchObject({
        item: { id: 's2' },
        startMin: 1410,
        endMin: 1440,
        columnIndex: 0,
        columnCount: 1,
      });
    });

    it('treats back-to-back touching slots as non-overlapping', () => {
      const result = computeOverlapColumns([
        { id: 'b', startTime: '13:00', endTime: '14:00' },
        { id: 'a', startTime: '12:00', endTime: '13:00' },
      ]);

      expect(result.map((r) => ({ id: r.item.id, col: r.columnIndex, count: r.columnCount }))).toEqual([
        { id: 'a', col: 0, count: 1 },
        { id: 'b', col: 0, count: 1 },
      ]);
    });

    it('assigns 2-way and 3-way overlapping clusters Google Calendar style', () => {
      const result = computeOverlapColumns([
        { id: 'a', startTime: '10:00', endTime: '12:00' },
        { id: 'b', startTime: '10:30', endTime: '11:00' },
        { id: 'd', startTime: '10:45', endTime: '11:30' },
        { id: 'c', startTime: '11:15', endTime: '11:45' },
        { id: 'e', startTime: '14:00', endTime: '15:00' },
        { id: 'f', startTime: '14:30', endTime: '15:30' },
      ]);

      expect(
        result.map((r) => ({
          id: r.item.id,
          col: r.columnIndex,
          count: r.columnCount,
        }))
      ).toEqual([
        { id: 'a', col: 0, count: 3 },
        { id: 'b', col: 1, count: 3 },
        { id: 'd', col: 2, count: 3 },
        { id: 'c', col: 1, count: 3 },
        { id: 'e', col: 0, count: 2 },
        { id: 'f', col: 1, count: 2 },
      ]);
    });
  });
});
