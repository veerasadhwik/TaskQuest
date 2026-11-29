import type { ReminderSettings, TaskOccurrenceWithTask } from '../types/domain';
import { getZonedParts } from './dates';

export const DEFAULT_PRE_REMINDERS = [15, 10, 5, 0];

export interface DueReminderCandidate {
  occurrence: TaskOccurrenceWithTask;
  notificationType: 'pre_reminder' | 'due' | 'overdue';
  eventKey: string;
  scheduledForIso: string;
  title: string;
  body: string;
}

/**
 * Sanitizes and deduplicates pre-reminder minute offsets (non-negative, sorted descending).
 */
export function normalizePreReminders(offsets: number[]): number[] {
  const valid = offsets
    .map((n) => Math.floor(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 1440);
  return Array.from(new Set(valid)).sort((a, b) => b - a);
}

/**
 * Checks if `date` falls inside quiet hours in the user's configured IANA timezone.
 * Correctly handles midnight-crossing windows such as 22:00 -> 07:00.
 */
export function isWithinQuietHours(
  date: Date,
  startHHmm: string | null | undefined,
  endHHmm: string | null | undefined,
  timeZone: string
): boolean {
  if (!startHHmm || !endHHmm) return false;
  const start = startHHmm.slice(0, 5);
  const end = endHHmm.slice(0, 5);
  if (start === end) return false;

  const { hour, minute } = getZonedParts(date, timeZone);
  const current = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  if (start < end) {
    return current >= start && current < end;
  }
  // Crosses midnight (e.g., 22:00 to 07:00)
  return current >= start || current < end;
}

/**
 * Evaluates which task occurrences have a reminder due right now.
 * Enforces:
 * - task.reminders_enabled and global settings.enabled
 * - completed/skipped stop immediately
 * - snoozed_until pause
 * - quiet hours suppression/deferral (no stale burst)
 * - maximum overdue reminder count limit
 * - deterministic eventKey for deduplication
 */
export function evaluateDueReminders(
  occurrences: TaskOccurrenceWithTask[],
  settings: Pick<
    ReminderSettings,
    | 'enabled'
    | 'pre_reminders'
    | 'overdue_interval_minutes'
    | 'max_overdue_reminders'
    | 'quiet_hours_enabled'
    | 'quiet_hours_start'
    | 'quiet_hours_end'
    | 'show_task_title_in_push'
  >,
  timeZone: string,
  now: Date = new Date(),
  alreadySentKeys: Set<string> = new Set()
): DueReminderCandidate[] {
  if (!settings.enabled) return [];

  if (
    settings.quiet_hours_enabled &&
    isWithinQuietHours(now, settings.quiet_hours_start, settings.quiet_hours_end, timeZone)
  ) {
    return [];
  }

  const preOffsets = normalizePreReminders(
    settings.pre_reminders.length > 0 ? settings.pre_reminders : DEFAULT_PRE_REMINDERS
  );
  const overdueInterval = Math.max(1, settings.overdue_interval_minutes || 30);
  const maxOverdue = Math.max(0, settings.max_overdue_reminders ?? 3);

  const candidates: DueReminderCandidate[] = [];
  const nowMs = now.getTime();

  for (const occ of occurrences) {
    if (occ.status === 'completed' || occ.status === 'skipped') continue;
    if (!occ.task.reminders_enabled) continue;
    if (occ.snoozed_until && new Date(occ.snoozed_until).getTime() > nowMs) continue;

    const scheduledMs = new Date(occ.scheduled_at).getTime();
    const diffMinutes = Math.round((scheduledMs - nowMs) / 60_000);
    const label = settings.show_task_title_in_push ? occ.task.title : 'Your scheduled task';

    let matched: DueReminderCandidate | null = null;

    // Pre-reminders and due-time reminder (within +/- 1 minute firing window)
    for (const offset of preOffsets) {
      if (diffMinutes <= offset && diffMinutes >= offset - 1) {
        const type: 'due' | 'pre_reminder' = offset === 0 ? 'due' : 'pre_reminder';
        const eventKey = `${occ.id}:${type}:${offset}:${occ.scheduled_at}`;
        if (!alreadySentKeys.has(eventKey)) {
          matched = {
            occurrence: occ,
            notificationType: type,
            eventKey,
            scheduledForIso: new Date(scheduledMs - offset * 60_000).toISOString(),
            title: type === 'due' ? 'Task Due Now' : 'Upcoming Task',
            body:
              type === 'due'
                ? `${label} is due now.`
                : `${label} starts in ${offset} ${offset === 1 ? 'minute' : 'minutes'}.`,
          };
        }
        break;
      }
    }

    // Overdue reminders bounded by maxOverdue
    if (!matched && diffMinutes < -1 && maxOverdue > 0) {
      const overdueMinutes = Math.abs(diffMinutes);
      const step = Math.floor(overdueMinutes / overdueInterval);
      if (step >= 1 && step <= maxOverdue) {
        const eventKey = `${occ.id}:overdue:${step}:${occ.scheduled_at}`;
        if (!alreadySentKeys.has(eventKey)) {
          matched = {
            occurrence: occ,
            notificationType: 'overdue',
            eventKey,
            scheduledForIso: new Date(scheduledMs + step * overdueInterval * 60_000).toISOString(),
            title: 'Task Reminder',
            body: `${label} is still pending.`,
          };
        }
      }
    }

    if (matched) {
      candidates.push(matched);
    }
  }

  return candidates;
}
