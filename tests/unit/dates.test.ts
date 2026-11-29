import { describe, expect, it } from 'vitest';
import {
  getMonthGridDateKeys,
  getTimeBlock,
  getWeekDateKeys,
  isOccurrenceOverdue,
} from '../../src/utils/dates';

describe('Date and schedule helpers', () => {
  it('returns Monday-to-Sunday week keys for a given anchor date', () => {
    // 2026-12-02 is Wednesday
    expect(getWeekDateKeys('2026-12-02')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
  });

  it('builds a full calendar grid for a month with inMonth flags', () => {
    const grid = getMonthGridDateKeys(2026, 12);
    expect(grid.length % 7).toBe(0);
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('categorizes scheduled times into morning, afternoon, and evening blocks', () => {
    expect(getTimeBlock('2026-12-01T08:30:00.000Z', 'UTC')).toBe('morning');
    expect(getTimeBlock('2026-12-01T14:00:00.000Z', 'UTC')).toBe('afternoon');
    expect(getTimeBlock('2026-12-01T19:00:00.000Z', 'UTC')).toBe('evening');
  });

  it('detects overdue status only for uncompleted and unskipped occurrences', () => {
    const now = new Date('2026-12-02T12:00:00.000Z');
    expect(isOccurrenceOverdue('2026-12-01T12:00:00.000Z', 'pending', now)).toBe(true);
    expect(isOccurrenceOverdue('2026-12-01T12:00:00.000Z', 'completed', now)).toBe(false);
    expect(isOccurrenceOverdue('2026-12-01T12:00:00.000Z', 'skipped', now)).toBe(false);
    expect(isOccurrenceOverdue('2026-12-03T12:00:00.000Z', 'pending', now)).toBe(false);
  });
});
