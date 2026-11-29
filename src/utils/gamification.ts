import type { TaskOccurrenceWithTask, XpTransaction } from '../types/domain';
import {
  addDaysToDateKey,
  getDateKeyInTimeZone,
  getWeekDateKeys,
  weekdayOfDateKey,
} from './dates';

export interface StreakCalculationResult {
  currentStreak: number;
  longestStreak: number;
  lastCompletionDate: string | null;
}

/**
 * Pure timezone-aware streak calculator supporting planned rest days.
 * - Multiple completions on the same local calendar day count once.
 * - Planned rest days (0=Sun..6=Sat) between active days preserve the streak without penalty.
 */
export function computeStreakFromCompletionDates(
  completionTimestamps: string[],
  timeZone: string,
  restDays: number[] = []
): StreakCalculationResult {
  if (completionTimestamps.length === 0) {
    return { currentStreak: 0, longestStreak: 0, lastCompletionDate: null };
  }

  const restSet = new Set(restDays);
  const uniqueDays = Array.from(
    new Set(completionTimestamps.map((ts) => getDateKeyInTimeZone(new Date(ts), timeZone)))
  ).sort();

  let current = 0;
  let longest = 0;
  let prevDay: string | null = null;

  for (const dayKey of uniqueDays) {
    if (!prevDay) {
      current = 1;
    } else {
      let bridged = true;
      let cursor = addDaysToDateKey(prevDay, 1);
      while (cursor < dayKey) {
        if (!restSet.has(weekdayOfDateKey(cursor))) {
          bridged = false;
          break;
        }
        cursor = addDaysToDateKey(cursor, 1);
      }
      current = bridged ? current + 1 : 1;
    }

    if (current > longest) {
      longest = current;
    }
    prevDay = dayKey;
  }

  return {
    currentStreak: current,
    longestStreak: longest,
    lastCompletionDate: prevDay,
  };
}

export interface WeeklyDayStat {
  dateKey: string;
  label: string;
  completedCount: number;
  eligibleCount: number;
}

export interface WeeklyProgressSummary {
  days: WeeklyDayStat[];
  totalScheduled: number;
  totalCompleted: number;
  completionPercent: number;
  activeDays: number;
  xpEarnedThisWeek: number;
}

/**
 * Computes Monday-Sunday weekly completion statistics and XP earned in the user's timezone.
 */
export function computeWeeklyProgress(
  occurrences: TaskOccurrenceWithTask[],
  xpTransactions: XpTransaction[],
  timeZone: string,
  now: Date = new Date()
): WeeklyProgressSummary {
  const todayKey = getDateKeyInTimeZone(now, timeZone);
  const weekKeys = getWeekDateKeys(todayKey);
  const weekSet = new Set(weekKeys);

  const dayBuckets = new Map<string, { completed: number; eligible: number }>();
  for (const key of weekKeys) {
    dayBuckets.set(key, { completed: 0, eligible: 0 });
  }

  let totalScheduled = 0;
  let totalCompleted = 0;

  for (const occ of occurrences) {
    if (occ.status === 'skipped') continue;
    const key = getDateKeyInTimeZone(new Date(occ.scheduled_at), timeZone);
    const bucket = dayBuckets.get(key);
    if (!bucket) continue;

    bucket.eligible += 1;
    totalScheduled += 1;
    if (occ.status === 'completed') {
      bucket.completed += 1;
      totalCompleted += 1;
    }
  }

  let activeDays = 0;
  const days: WeeklyDayStat[] = weekKeys.map((key) => {
    const bucket = dayBuckets.get(key) ?? { completed: 0, eligible: 0 };
    if (bucket.completed > 0) activeDays += 1;
    const label = new Date(`${key}T12:00:00Z`).toLocaleDateString(undefined, {
      timeZone: 'UTC',
      weekday: 'short',
    });
    return {
      dateKey: key,
      label,
      completedCount: bucket.completed,
      eligibleCount: bucket.eligible,
    };
  });

  let xpEarnedThisWeek = 0;
  for (const tx of xpTransactions) {
    const txDay = getDateKeyInTimeZone(new Date(tx.created_at), timeZone);
    if (weekSet.has(txDay) && tx.amount > 0) {
      xpEarnedThisWeek += tx.amount;
    }
  }

  const completionPercent =
    totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 100) : 0;

  return {
    days,
    totalScheduled,
    totalCompleted,
    completionPercent,
    activeDays,
    xpEarnedThisWeek,
  };
}
