import { describe, expect, it } from 'vitest';
import { validateReminderSettings } from '../../src/services/reminderService';
import type { TaskOccurrenceWithTask } from '../../src/types/domain';
import {
  evaluateDueReminders,
  isWithinQuietHours,
  normalizePreReminders,
} from '../../src/utils/reminders';

function makeOccurrence(overrides: Partial<TaskOccurrenceWithTask> = {}): TaskOccurrenceWithTask {
  return {
    id: 'occ-1',
    task_id: 'task-1',
    user_id: 'user-1',
    scheduled_at: '2026-12-01T18:00:00.000Z',
    due_at: null,
    occurrence_key: '2026-12-01',
    status: 'pending',
    xp_value: 20,
    requires_proof: false,
    completed_at: null,
    skipped_at: null,
    snoozed_until: null,
    overdue_reminders_sent: 0,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    task: {
      id: 'task-1',
      title: 'Study DBMS',
      description: null,
      priority: 'medium',
      difficulty: 'normal',
      duration_minutes: 30,
      recurrence_type: 'none',
      recurrence_config: {},
      reminders_enabled: true,
      end_at: null,
      timezone: 'UTC',
      is_active: true,
    },
    ...overrides,
  };
}

const baseSettings = {
  enabled: true,
  pre_reminders: [15, 10, 5, 0],
  overdue_interval_minutes: 30,
  max_overdue_reminders: 3,
  quiet_hours_enabled: false,
  quiet_hours_start: '22:00',
  quiet_hours_end: '07:00',
  show_task_title_in_push: false,
};

describe('Reminder engine', () => {
  it('normalizes and deduplicates pre-reminder offsets', () => {
    expect(normalizePreReminders([5, 15, 10, 5, -2, 0])).toEqual([15, 10, 5, 0]);
  });

  it('handles quiet hours including midnight-crossing windows in user timezone', () => {
    // 23:30 UTC
    const lateUtc = new Date('2026-12-01T23:30:00.000Z');
    expect(isWithinQuietHours(lateUtc, '22:00', '07:00', 'UTC')).toBe(true);
    // 23:30 UTC is 05:00 Asia/Kolkata -> still inside 22:00..07:00
    expect(isWithinQuietHours(lateUtc, '22:00', '07:00', 'Asia/Kolkata')).toBe(true);
    // 12:00 UTC is outside 22:00..07:00
    expect(isWithinQuietHours(new Date('2026-12-01T12:00:00.000Z'), '22:00', '07:00', 'UTC')).toBe(
      false
    );
  });

  it('fires pre-reminders and due reminder with generic copy by default', () => {
    const occ = makeOccurrence();
    const at15Before = new Date('2026-12-01T17:45:00.000Z');
    const due15 = evaluateDueReminders([occ], baseSettings, 'UTC', at15Before);
    expect(due15).toHaveLength(1);
    expect(due15[0].notificationType).toBe('pre_reminder');
    expect(due15[0].body).toBe('Your scheduled task starts in 15 minutes.');
    expect(due15[0].body).not.toContain('Study DBMS');

    const atDue = new Date('2026-12-01T18:00:00.000Z');
    const dueNow = evaluateDueReminders(
      [occ],
      { ...baseSettings, show_task_title_in_push: true },
      'UTC',
      atDue
    );
    expect(dueNow).toHaveLength(1);
    expect(dueNow[0].notificationType).toBe('due');
    expect(dueNow[0].body).toBe('Study DBMS is due now.');
  });

  it('enforces maximum overdue reminder limit and stops after completion or skip', () => {
    const occ = makeOccurrence();

    // 90 minutes overdue with 30m interval -> step 3 (allowed since max = 3)
    const step3 = evaluateDueReminders(
      [occ],
      baseSettings,
      'UTC',
      new Date('2026-12-01T19:30:00.000Z')
    );
    expect(step3).toHaveLength(1);
    expect(step3[0].notificationType).toBe('overdue');

    // 120 minutes overdue -> step 4 (must stop because max_overdue_reminders = 3)
    const step4 = evaluateDueReminders(
      [occ],
      baseSettings,
      'UTC',
      new Date('2026-12-01T20:00:00.000Z')
    );
    expect(step4).toHaveLength(0);

    // Completed & skipped never fire
    expect(
      evaluateDueReminders(
        [makeOccurrence({ status: 'completed' })],
        baseSettings,
        'UTC',
        new Date('2026-12-01T17:45:00.000Z')
      )
    ).toHaveLength(0);
    expect(
      evaluateDueReminders(
        [makeOccurrence({ status: 'skipped' })],
        baseSettings,
        'UTC',
        new Date('2026-12-01T17:45:00.000Z')
      )
    ).toHaveLength(0);
  });

  it('respects snooze, quiet hours, and deduplication keys', () => {
    const snoozedOcc = makeOccurrence({ snoozed_until: '2026-12-01T18:10:00.000Z' });
    expect(
      evaluateDueReminders([snoozedOcc], baseSettings, 'UTC', new Date('2026-12-01T18:00:00.000Z'))
    ).toHaveLength(0);

    const occ = makeOccurrence({ scheduled_at: '2026-12-01T23:00:00.000Z' });
    expect(
      evaluateDueReminders(
        [occ],
        { ...baseSettings, quiet_hours_enabled: true },
        'UTC',
        new Date('2026-12-01T23:00:00.000Z')
      )
    ).toHaveLength(0);

    const normalOcc = makeOccurrence();
    const first = evaluateDueReminders(
      [normalOcc],
      baseSettings,
      'UTC',
      new Date('2026-12-01T17:55:00.000Z')
    );
    expect(first).toHaveLength(1);
    const deduped = evaluateDueReminders(
      [normalOcc],
      baseSettings,
      'UTC',
      new Date('2026-12-01T17:55:00.000Z'),
      new Set([first[0].eventKey])
    );
    expect(deduped).toHaveLength(0);
  });

  it('validates reminder settings boundaries', () => {
    expect(() =>
      validateReminderSettings({
        ...baseSettings,
        snooze_minutes: 0,
        overdue_interval_minutes: 0,
      })
    ).toThrow(/between 1 and 1440/i);

    expect(() =>
      validateReminderSettings({
        ...baseSettings,
        snooze_minutes: 15,
        max_overdue_reminders: 25,
      })
    ).toThrow(/between 0 and 20/i);
  });
});
