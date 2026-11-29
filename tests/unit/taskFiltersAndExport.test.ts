import { describe, expect, it } from 'vitest';
import type { TaskOccurrenceWithTask } from '../../src/types/domain';
import {
  buildBackupJson,
  buildOccurrencesCsv,
  validateBackupJson,
} from '../../src/utils/dataExport';
import { filterTaskOccurrences } from '../../src/utils/taskFilters';

function makeOcc(overrides: Partial<TaskOccurrenceWithTask> = {}): TaskOccurrenceWithTask {
  return {
    id: 'occ-1',
    task_id: 'task-1',
    user_id: 'user-1',
    scheduled_at: '2026-12-01T12:00:00.000Z',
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
      description: 'Normalization chapter',
      priority: 'high',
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

describe('Task search filters & data export/backup validation', () => {
  it('filters occurrences by query, status, and priority', () => {
    const items = [
      makeOcc({ id: '1', status: 'pending' }),
      makeOcc({
        id: '2',
        status: 'completed',
        task: { ...makeOcc().task, id: 't2', title: 'Morning Run', priority: 'low' },
      }),
    ];

    expect(
      filterTaskOccurrences(
        items,
        { query: 'dbms', status: 'all', priority: 'all' },
        new Date('2026-12-01T10:00:00.000Z')
      )
    ).toHaveLength(1);

    expect(
      filterTaskOccurrences(
        items,
        { query: '', status: 'completed', priority: 'low' },
        new Date('2026-12-01T10:00:00.000Z')
      )
    ).toHaveLength(1);
  });

  it('escapes CSV formula injection prefixes cleanly', () => {
    const csv = buildOccurrencesCsv([
      makeOcc({
        task: { ...makeOcc().task, title: '=CMD|calc!A0' },
      }),
    ]);
    expect(csv).toContain("'=CMD|calc!A0");
  });

  it('builds and validates backup JSON payloads', () => {
    const json = buildBackupJson({
      profile: null,
      stats: null,
      tasks: [
        {
          id: 'task-1',
          user_id: 'u1',
          title: 'Read Book',
          description: null,
          priority: 'medium',
          difficulty: 'easy',
          xp_value: 10,
          duration_minutes: 20,
          requires_proof: false,
          reminders_enabled: true,
          recurrence_type: 'none',
          recurrence_config: {},
          start_at: '2026-12-01T10:00:00.000Z',
          end_at: null,
          timezone: 'UTC',
          is_active: true,
          created_at: '2026-12-01T00:00:00.000Z',
          updated_at: '2026-12-01T00:00:00.000Z',
        },
      ],
      occurrences: [makeOcc()],
      xpTransactions: [],
    });

    const parsed = validateBackupJson(json);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.tasks).toHaveLength(1);

    expect(() => validateBackupJson('{"schemaVersion":99}')).toThrow(/unsupported/i);
    expect(() => validateBackupJson('not json')).toThrow(/invalid json/i);
  });
});
