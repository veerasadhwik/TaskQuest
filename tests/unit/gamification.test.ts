import { describe, expect, it } from 'vitest';
import type { TaskOccurrenceWithTask, XpTransaction } from '../../src/types/domain';
import {
  computeStreakFromCompletionDates,
  computeWeeklyProgress,
} from '../../src/utils/gamification';

describe('Gamification streak & weekly stats', () => {
  it('counts multiple completions on the same local day only once', () => {
    const res = computeStreakFromCompletionDates(
      [
        '2026-12-01T08:00:00.000Z',
        '2026-12-01T14:00:00.000Z',
        '2026-12-02T09:00:00.000Z',
      ],
      'UTC'
    );
    expect(res.currentStreak).toBe(2);
    expect(res.longestStreak).toBe(2);
  });

  it('bridges planned rest days without breaking the streak (GRD example)', () => {
    // 2026-11-30 Mon, 2026-12-01 Tue, 2026-12-02 Wed, (Thu Dec 3 rest day = 4), 2026-12-04 Fri
    const res = computeStreakFromCompletionDates(
      [
        '2026-11-30T10:00:00.000Z',
        '2026-12-01T10:00:00.000Z',
        '2026-12-02T10:00:00.000Z',
        '2026-12-04T10:00:00.000Z',
      ],
      'UTC',
      [4] // Thursday planned rest day
    );
    expect(res.currentStreak).toBe(4);
    expect(res.longestStreak).toBe(4);
  });

  it('resets current streak after an unplanned missed day while preserving longest streak', () => {
    const res = computeStreakFromCompletionDates(
      [
        '2026-11-30T10:00:00.000Z',
        '2026-12-01T10:00:00.000Z',
        '2026-12-02T10:00:00.000Z',
        // Missed Dec 3 (not a rest day)
        '2026-12-04T10:00:00.000Z',
      ],
      'UTC',
      []
    );
    expect(res.currentStreak).toBe(1);
    expect(res.longestStreak).toBe(3);
  });

  it('respects user timezone when grouping completions into calendar days', () => {
    // 2026-12-01T19:00Z is 2026-12-02 00:30 in Asia/Kolkata; 2026-12-01T10:00Z is 2026-12-01 15:30 IST
    const res = computeStreakFromCompletionDates(
      ['2026-12-01T10:00:00.000Z', '2026-12-01T19:00:00.000Z'],
      'Asia/Kolkata'
    );
    expect(res.currentStreak).toBe(2);
    expect(res.lastCompletionDate).toBe('2026-12-02');
  });

  it('computes weekly completion percentage, active days, and weekly XP excluding skipped tasks', () => {
    const baseOcc = {
      task_id: 't1',
      user_id: 'u1',
      due_at: null,
      occurrence_key: 'k',
      xp_value: 20,
      requires_proof: false,
      completed_at: null,
      skipped_at: null,
      snoozed_until: null,
      overdue_reminders_sent: 0,
      created_at: '2026-11-30T00:00:00.000Z',
      updated_at: '2026-11-30T00:00:00.000Z',
      task: {
        id: 't1',
        title: 'Task',
        description: null,
        priority: 'medium' as const,
        difficulty: 'normal' as const,
        duration_minutes: 30,
        recurrence_type: 'none' as const,
        recurrence_config: {},
        reminders_enabled: true,
        end_at: null,
        timezone: 'UTC',
        is_active: true,
      },
    };

    const occurrences: TaskOccurrenceWithTask[] = [
      { ...baseOcc, id: '1', scheduled_at: '2026-11-30T09:00:00.000Z', status: 'completed' },
      { ...baseOcc, id: '2', scheduled_at: '2026-12-01T09:00:00.000Z', status: 'completed' },
      { ...baseOcc, id: '3', scheduled_at: '2026-12-02T09:00:00.000Z', status: 'pending' },
      { ...baseOcc, id: '4', scheduled_at: '2026-12-02T12:00:00.000Z', status: 'skipped' },
    ];

    const txs: XpTransaction[] = [
      {
        id: 'tx1',
        user_id: 'u1',
        occurrence_id: '1',
        source_type: 'task',
        source_id: '1',
        amount: 20,
        transaction_type: 'earned',
        idempotency_key: 'k1',
        description: 'Completed',
        created_at: '2026-11-30T09:10:00.000Z',
      },
      {
        id: 'tx2',
        user_id: 'u1',
        occurrence_id: '2',
        source_type: 'task',
        source_id: '2',
        amount: 30,
        transaction_type: 'earned',
        idempotency_key: 'k2',
        description: 'Completed',
        created_at: '2026-12-01T09:10:00.000Z',
      },
    ];

    const summary = computeWeeklyProgress(
      occurrences,
      txs,
      'UTC',
      new Date('2026-12-02T10:00:00.000Z')
    );

    expect(summary.totalScheduled).toBe(3); // skipped task excluded
    expect(summary.totalCompleted).toBe(2);
    expect(summary.completionPercent).toBe(67);
    expect(summary.activeDays).toBe(2);
    expect(summary.xpEarnedThisWeek).toBe(50);
  });
});
