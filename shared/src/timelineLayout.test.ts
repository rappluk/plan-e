import { describe, expect, it } from 'vitest';
import { TimeStringSchema } from './schemas.js';
import {
  computeOverlapColumns,
  computeTimelineRange,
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
    it('defaults to 07:00–20:00 when empty or inside default bounds', () => {
      const empty = computeTimelineRange([]);
      expect(empty.startMinutes).toBe(420);
      expect(empty.endMinutes).toBe(1200);
      expect(empty.hours).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);

      const inside = computeTimelineRange([
        { startTime: '08:30', endTime: '09:30' },
        { startTime: '14:00', endTime: '19:45' },
      ]);
      expect(inside.startMinutes).toBe(420);
      expect(inside.endMinutes).toBe(1200);
    });

    it('expands to whole hours when slots start earlier or end later, clamped to 00:00..24:00', () => {
      const expanded = computeTimelineRange([
        { startTime: '06:15', endTime: '07:30' },
        { startTime: '20:15', endTime: '21:10' },
      ]);
      expect(expanded.startMinutes).toBe(360);
      expect(expanded.endMinutes).toBe(1320);
      expect(expanded.hours[0]).toBe(6);
      expect(expanded.hours[expanded.hours.length - 1]).toBe(22);

      const extreme = computeTimelineRange([
        { startTime: '00:10', endTime: '01:00' },
        { startTime: '23:15', endTime: null },
      ]);
      expect(extreme.startMinutes).toBe(0);
      expect(extreme.endMinutes).toBe(1440);
      expect(extreme.hours[0]).toBe(0);
      expect(extreme.hours[extreme.hours.length - 1]).toBe(24);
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
