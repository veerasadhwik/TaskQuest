import type { RecurrenceConfig, RecurrenceType } from '../types/domain';
import {
  addDaysToDateKey,
  daysInMonth,
  formatDateKey,
  getDateKeyInTimeZone,
  getTimeKeyInTimeZone,
  parseDateKey,
  weekdayOfDateKey,
  zonedDateTimeToUtc,
} from './dates';

export interface GeneratedOccurrenceSpec {
  occurrenceKey: string;
  scheduledAt: string; // UTC ISO string
  dueAt: string | null;
}

export interface RecurrenceGenerationInput {
  startAtIso: string;
  endAtIso: string | null;
  timeZone: string;
  recurrenceType: RecurrenceType;
  recurrenceConfig: RecurrenceConfig;
  durationMinutes: number | null;
  windowStartDateKey?: string;
  windowDays?: number;
}

const DEFAULT_ROLLING_WINDOW_DAYS = 35;

/**
 * Generates deterministic, timezone-accurate occurrence timestamps within a bounded rolling window.
 * Each occurrence gets a unique occurrenceKey (`YYYY-MM-DD` in the task's timezone) to prevent duplicates.
 */
export function generateOccurrenceSpecs({
  startAtIso,
  endAtIso,
  timeZone,
  recurrenceType,
  recurrenceConfig,
  durationMinutes,
  windowStartDateKey,
  windowDays = DEFAULT_ROLLING_WINDOW_DAYS,
}: RecurrenceGenerationInput): GeneratedOccurrenceSpec[] {
  const startDate = new Date(startAtIso);
  const startDateKey = getDateKeyInTimeZone(startDate, timeZone);
  const wallTime = getTimeKeyInTimeZone(startDate, timeZone);

  const endBoundaryKey = endAtIso
    ? getDateKeyInTimeZone(new Date(endAtIso), timeZone)
    : null;

  const effectiveStartKey =
    windowStartDateKey && windowStartDateKey > startDateKey
      ? windowStartDateKey
      : startDateKey;

  const maxDateKey = addDaysToDateKey(effectiveStartKey, Math.max(0, windowDays));

  const buildSpec = (dateKey: string): GeneratedOccurrenceSpec => {
    const scheduledUtc = zonedDateTimeToUtc(dateKey, wallTime, timeZone);
    const dueAt =
      durationMinutes && durationMinutes > 0
        ? new Date(scheduledUtc.getTime() + durationMinutes * 60_000).toISOString()
        : null;

    return {
      occurrenceKey: dateKey,
      scheduledAt: scheduledUtc.toISOString(),
      dueAt,
    };
  };

  if (recurrenceType === 'none') {
    if (endBoundaryKey && startDateKey > endBoundaryKey) return [];
    return [buildSpec(startDateKey)];
  }

  const results: GeneratedOccurrenceSpec[] = [];
  const capDateKey =
    endBoundaryKey && endBoundaryKey < maxDateKey ? endBoundaryKey : maxDateKey;

  if (effectiveStartKey > capDateKey) {
    return [];
  }

  if (recurrenceType === 'daily') {
    const step = Math.max(1, recurrenceConfig.interval ?? 1);
    let cursor = startDateKey;
    while (cursor <= capDateKey) {
      if (cursor >= effectiveStartKey) {
        results.push(buildSpec(cursor));
      }
      cursor = addDaysToDateKey(cursor, step);
    }
    return results;
  }

  if (recurrenceType === 'custom') {
    const step = Math.max(1, recurrenceConfig.intervalDays ?? recurrenceConfig.interval ?? 1);
    let cursor = startDateKey;
    while (cursor <= capDateKey) {
      if (cursor >= effectiveStartKey) {
        results.push(buildSpec(cursor));
      }
      cursor = addDaysToDateKey(cursor, step);
    }
    return results;
  }

  if (recurrenceType === 'weekly') {
    const intervalWeeks = Math.max(1, recurrenceConfig.interval ?? 1);
    const selectedWeekdays =
      recurrenceConfig.weekdays && recurrenceConfig.weekdays.length > 0
        ? new Set(recurrenceConfig.weekdays)
        : new Set([weekdayOfDateKey(startDateKey)]);

    const startDow = weekdayOfDateKey(startDateKey);
    const startMondayOffset = startDow === 0 ? -6 : 1 - startDow;
    const anchorMonday = addDaysToDateKey(startDateKey, startMondayOffset);

    let cursor = effectiveStartKey;
    while (cursor <= capDateKey) {
      if (selectedWeekdays.has(weekdayOfDateKey(cursor))) {
        const cursorDow = weekdayOfDateKey(cursor);
        const cursorMonday = addDaysToDateKey(
          cursor,
          cursorDow === 0 ? -6 : 1 - cursorDow
        );
        const daysBetweenMondays = Math.round(
          (Date.parse(`${cursorMonday}T00:00:00Z`) -
            Date.parse(`${anchorMonday}T00:00:00Z`)) /
            86_400_000
        );
        const weekIndex = Math.floor(daysBetweenMondays / 7);
        if (weekIndex >= 0 && weekIndex % intervalWeeks === 0) {
          results.push(buildSpec(cursor));
        }
      }
      cursor = addDaysToDateKey(cursor, 1);
    }
    return results;
  }

  if (recurrenceType === 'monthly') {
    const intervalMonths = Math.max(1, recurrenceConfig.interval ?? 1);
    const startParts = parseDateKey(startDateKey);
    const targetDay = Math.min(
      31,
      Math.max(1, recurrenceConfig.dayOfMonth ?? startParts.day)
    );

    let year = startParts.year;
    let month = startParts.month;

    // Bound iterations safely
    for (let i = 0; i < 60; i += 1) {
      const clampedDay = Math.min(targetDay, daysInMonth(year, month));
      const candidateKey = formatDateKey(year, month, clampedDay);

      if (candidateKey > capDateKey) break;
      if (candidateKey >= startDateKey && candidateKey >= effectiveStartKey) {
        results.push(buildSpec(candidateKey));
      }

      const nextZeroBasedMonth = month - 1 + intervalMonths;
      year += Math.floor(nextZeroBasedMonth / 12);
      month = (nextZeroBasedMonth % 12) + 1;
    }

    return results;
  }

  return results;
}

export function formatRecurrenceSummary(
  recurrenceType: RecurrenceType,
  config: RecurrenceConfig
): string {
  if (recurrenceType === 'none') return 'Does not repeat';
  if (recurrenceType === 'daily') {
    const n = config.interval ?? 1;
    return n === 1 ? 'Every day' : `Every ${n} days`;
  }
  if (recurrenceType === 'custom') {
    const n = config.intervalDays ?? config.interval ?? 1;
    return n === 1 ? 'Every day' : `Every ${n} days`;
  }
  if (recurrenceType === 'weekly') {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = (config.weekdays ?? []).slice().sort((a, b) => a - b);
    if (days.length === 0) return 'Weekly';
    return `Weekly on ${days.map((d) => names[d]).join(', ')}`;
  }
  if (recurrenceType === 'monthly') {
    const day = config.dayOfMonth;
    return day ? `Monthly on day ${day}` : 'Monthly';
  }
  return 'Custom';
}
