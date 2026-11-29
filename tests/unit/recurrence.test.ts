import { describe, expect, it } from 'vitest';
import { formatRecurrenceSummary, generateOccurrenceSpecs } from '../../src/utils/recurrence';
import { getDateKeyInTimeZone, getTimeKeyInTimeZone } from '../../src/utils/dates';

describe('Recurrence engine', () => {
  it('generates a single occurrence for non-recurring tasks', () => {
    const specs = generateOccurrenceSpecs({
      startAtIso: '2026-12-01T12:30:00.000Z',
      endAtIso: null,
      timeZone: 'Asia/Kolkata',
      recurrenceType: 'none',
      recurrenceConfig: {},
      durationMinutes: 30,
    });

    expect(specs).toHaveLength(1);
    expect(specs[0].occurrenceKey).toBe('2026-12-01');
    expect(specs[0].dueAt).toBe('2026-12-01T13:00:00.000Z');
  });

  it('generates daily occurrences with unique keys bounded by endAt', () => {
    const specs = generateOccurrenceSpecs({
      startAtIso: '2026-12-01T00:30:00.000Z', // 06:00 AM Asia/Kolkata
      endAtIso: '2026-12-04T18:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      recurrenceType: 'daily',
      recurrenceConfig: { interval: 1 },
      durationMinutes: null,
      windowDays: 30,
    });

    expect(specs.map((s) => s.occurrenceKey)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]);
    expect(new Set(specs.map((s) => s.occurrenceKey)).size).toBe(specs.length);
  });

  it('generates weekly occurrences only for selected weekdays (Mon, Wed, Fri)', () => {
    // 2026-11-30 is a Monday
    const specs = generateOccurrenceSpecs({
      startAtIso: '2026-11-30T09:00:00.000Z',
      endAtIso: '2026-12-06T23:59:00.000Z',
      timeZone: 'UTC',
      recurrenceType: 'weekly',
      recurrenceConfig: { weekdays: [1, 3, 5] },
      durationMinutes: null,
    });

    expect(specs.map((s) => s.occurrenceKey)).toEqual([
      '2026-11-30', // Mon
      '2026-12-02', // Wed
      '2026-12-04', // Fri
    ]);
  });

  it('clamps monthly 31st recurrence cleanly on shorter months and leap years', () => {
    const specs = generateOccurrenceSpecs({
      startAtIso: '2026-01-31T09:00:00.000Z',
      endAtIso: '2026-05-31T23:59:00.000Z',
      timeZone: 'UTC',
      recurrenceType: 'monthly',
      recurrenceConfig: { dayOfMonth: 31 },
      durationMinutes: null,
      windowDays: 150,
    });

    expect(specs.map((s) => s.occurrenceKey)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('supports custom every-N-days recurrence', () => {
    const specs = generateOccurrenceSpecs({
      startAtIso: '2026-12-01T10:00:00.000Z',
      endAtIso: '2026-12-10T23:59:00.000Z',
      timeZone: 'UTC',
      recurrenceType: 'custom',
      recurrenceConfig: { intervalDays: 3 },
      durationMinutes: null,
    });

    expect(specs.map((s) => s.occurrenceKey)).toEqual([
      '2026-12-01',
      '2026-12-04',
      '2026-12-07',
      '2026-12-10',
    ]);
  });

  it('preserves local wall-clock time across DST transition in America/New_York', () => {
    // 2026-03-07 is before US DST spring-forward (2026-03-08)
    const specs = generateOccurrenceSpecs({
      startAtIso: '2026-03-07T14:00:00.000Z', // 09:00 EST
      endAtIso: '2026-03-09T23:59:00.000Z',
      timeZone: 'America/New_York',
      recurrenceType: 'daily',
      recurrenceConfig: { interval: 1 },
      durationMinutes: null,
    });

    expect(specs).toHaveLength(3);
    for (const spec of specs) {
      expect(getTimeKeyInTimeZone(new Date(spec.scheduledAt), 'America/New_York')).toBe('09:00');
      expect(getDateKeyInTimeZone(new Date(spec.scheduledAt), 'America/New_York')).toBe(
        spec.occurrenceKey
      );
    }
  });

  it('formats human-readable recurrence summaries', () => {
    expect(formatRecurrenceSummary('none', {})).toBe('Does not repeat');
    expect(formatRecurrenceSummary('daily', { interval: 1 })).toBe('Every day');
    expect(formatRecurrenceSummary('weekly', { weekdays: [1, 3, 5] })).toBe(
      'Weekly on Mon, Wed, Fri'
    );
    expect(formatRecurrenceSummary('custom', { intervalDays: 3 })).toBe('Every 3 days');
  });
});
