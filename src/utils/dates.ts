/**
 * Timezone-aware date & scheduling helpers for TaskQuest.
 * Ensures wall-clock dates and times respect the user's configured IANA timezone.
 */

export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  weekday: number; // 0 = Sun .. 6 = Sat
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function sanitizeTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim();
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // Invalid IANA timezone string; fall back safely
    }
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getZonedParts(date: Date, timeZone: string): ZonedDateParts {
  const safeTz = sanitizeTimeZone(timeZone);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(safeDate);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }

  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
    hour: Number(lookup.hour) % 24,
    minute: Number(lookup.minute),
    second: Number(lookup.second),
    weekday: WEEKDAY_MAP[lookup.weekday] ?? 0,
  };
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getDateKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = getZonedParts(date, timeZone);
  return formatDateKey(parts.year, parts.month, parts.day);
}

export function getTimeKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = getZonedParts(date, timeZone);
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Adds calendar days to a YYYY-MM-DD date key using UTC calendar math (no DST drift).
 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Returns day-of-week (0=Sun..6=Sat) for a YYYY-MM-DD calendar date.
 */
export function weekdayOfDateKey(dateKey: string): number {
  const { year, month, day } = parseDateKey(dateKey);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Converts a wall-clock YYYY-MM-DD + HH:mm in an IANA time zone into an exact UTC Date.
 * Uses iterative offset refinement so DST boundaries resolve accurately.
 */
export function zonedDateTimeToUtc(
  dateKey: string,
  timeHHmm: string,
  timeZone: string
): Date {
  const { year, month, day } = parseDateKey(dateKey);
  const [hourStr, minStr] = timeHHmm.split(':');
  const hour = Number(hourStr ?? 9);
  const minute = Number(minStr ?? 0);

  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = new Date(targetUtcMs);

  for (let i = 0; i < 3; i += 1) {
    const zoned = getZonedParts(guess, timeZone);
    const zonedAsUtcMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0
    );
    const diffMs = targetUtcMs - zonedAsUtcMs;
    if (diffMs === 0) break;
    guess = new Date(guess.getTime() + diffMs);
  }

  return guess;
}

export function formatTimeDisplay(isoString: string, timeZone: string): string {
  return new Date(isoString).toLocaleTimeString(undefined, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDateHeading(dateKey: string): string {
  const { year, month, day } = parseDateKey(dateKey);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return dt.toLocaleDateString(undefined, {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export function getWeekDateKeys(anchorDateKey: string): string[] {
  const dow = weekdayOfDateKey(anchorDateKey);
  // Start week on Monday (ISO week)
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = addDaysToDateKey(anchorDateKey, mondayOffset);
  return Array.from({ length: 7 }, (_, idx) => addDaysToDateKey(monday, idx));
}

export function getMonthGridDateKeys(year: number, month: number): Array<{ dateKey: string; inMonth: boolean }> {
  const firstKey = formatDateKey(year, month, 1);
  const firstDow = weekdayOfDateKey(firstKey);
  const leadingEmpty = firstDow === 0 ? 6 : firstDow - 1; // Monday-start calendar
  const totalDays = daysInMonth(year, month);
  const totalCells = Math.ceil((leadingEmpty + totalDays) / 7) * 7;

  const cells: Array<{ dateKey: string; inMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - leadingEmpty;
    const dateKey = addDaysToDateKey(firstKey, dayOffset);
    const inMonth = dayOffset >= 0 && dayOffset < totalDays;
    cells.push({ dateKey, inMonth });
  }
  return cells;
}

export type TimeBlock = 'morning' | 'afternoon' | 'evening';

export function getTimeBlock(isoString: string, timeZone: string): TimeBlock {
  const { hour } = getZonedParts(new Date(isoString), timeZone);
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

export function isOccurrenceOverdue(
  scheduledAtIso: string,
  status: string,
  now: Date = new Date()
): boolean {
  if (status === 'completed' || status === 'skipped') return false;
  if (status === 'overdue' || status === 'awaiting_decision') return true;
  return new Date(scheduledAtIso).getTime() < now.getTime();
}
