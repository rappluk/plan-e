import { describe, expect, it } from 'vitest';
import {
  AssociationCardSchema,
  CreatePersonInputSchema,
  SaveDailyPlanInputSchema,
  TimeStringSchema,
} from './schemas.js';

describe('@plan-e/shared schemas', () => {
  it('validates HH:MM time strings strictly', () => {
    expect(TimeStringSchema.safeParse('08:30').success).toBe(true);
    expect(TimeStringSchema.safeParse('23:59').success).toBe(true);
    expect(TimeStringSchema.safeParse('24:00').success).toBe(false);
    expect(TimeStringSchema.safeParse('8:30').success).toBe(false);
  });

  it('validates unified AssociationCard structures', () => {
    const parsed = AssociationCardSchema.safeParse({
      id: 'card-1',
      symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
      staffIds: ['staff-1'],
      clientIds: ['client-1', 'client-2'],
      startTime: '12:00',
      endTime: '13:00',
      label: 'Gemeinsam kochen',
    });
    expect(parsed.success).toBe(true);
  });

  it('validates SaveDailyPlanInput defaults', () => {
    const parsed = SaveDailyPlanInputSchema.parse({
      templateId: 'tpl-basic',
      presentClientIds: ['c1'],
      presentStaffIds: ['s1'],
      slotEntries: {
        'slot-1': [
          {
            id: 'card-1',
            symbols: [{ symbolId: 'sym-1', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1'],
          },
        ],
      },
    });
    expect(parsed.status).toBe('published');
    expect(parsed.specialAppointments).toEqual([]);
  });

  it('rejects empty person names', () => {
    expect(CreatePersonInputSchema.safeParse({ name: '   ', role: 'client' }).success).toBe(false);
  });
});
