import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MissedTasksReview } from '../../src/features/schedule/MissedTasksReview';
import { TaskCard } from '../../src/features/tasks/TaskCard';
import { TaskFormDialog } from '../../src/features/tasks/TaskFormDialog';
import type { TaskOccurrenceWithTask } from '../../src/types/domain';

function makeOccurrence(overrides: Partial<TaskOccurrenceWithTask> = {}): TaskOccurrenceWithTask {
  return {
    id: 'occ-1',
    task_id: 'task-1',
    user_id: 'user-1',
    scheduled_at: '2026-12-01T12:30:00.000Z',
    due_at: null,
    occurrence_key: '2026-12-01',
    status: 'pending',
    xp_value: 20,
    requires_proof: false,
    completed_at: null,
    skipped_at: null,
    snoozed_until: null,
    overdue_reminders_sent: 0,
    created_at: '2026-11-30T00:00:00.000Z',
    updated_at: '2026-11-30T00:00:00.000Z',
    task: {
      id: 'task-1',
      title: 'Study DBMS',
      description: 'Read chapter 4',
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

describe('Task UI components', () => {
  it('submits TaskFormDialog with chosen difficulty and title', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <TaskFormDialog
        open
        timeZone="UTC"
        initialDateKey="2026-12-01"
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    await user.type(screen.getByLabelText(/task title/i), 'Morning Run');
    await user.click(screen.getByRole('button', { name: /hard/i }));
    await user.click(screen.getByRole('button', { name: /create task/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: 'Morning Run',
      difficulty: 'hard',
      date: '2026-12-01',
    });
  });

  it('shows recurring edit scope options when editing a recurring occurrence', () => {
    const recurringOcc = makeOccurrence({
      task: {
        ...makeOccurrence().task,
        recurrence_type: 'daily',
      },
    });

    render(
      <TaskFormDialog
        open
        timeZone="UTC"
        editingOccurrence={recurringOcc}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /only this occurrence/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /this & future/i })).toBeInTheDocument();
  });

  it('triggers one-tap completion from TaskCard', async () => {
    const user = userEvent.setup();
    const occ = makeOccurrence();
    const onComplete = vi.fn();
    const onOpenDetails = vi.fn();

    render(
      <TaskCard
        occurrence={occ}
        timeZone="UTC"
        onComplete={onComplete}
        onOpenDetails={onOpenDetails}
      />
    );

    expect(screen.getByText('+20 XP')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /complete study dbms/i }));
    expect(onComplete).toHaveBeenCalledWith(occ);
  });

  it('renders MissedTasksReview and triggers Reschedule and Skip callbacks', async () => {
    const user = userEvent.setup();
    const occ = makeOccurrence();
    const onReschedule = vi.fn();
    const onSkip = vi.fn();

    render(
      <MissedTasksReview
        overdueOccurrences={[occ]}
        timeZone="UTC"
        onReschedule={onReschedule}
        onSkip={onSkip}
      />
    );

    expect(screen.getByText(/1 overdue task to review/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reschedule/i }));
    expect(onReschedule).toHaveBeenCalledWith(occ);

    await user.click(screen.getByRole('button', { name: /skip/i }));
    expect(onSkip).toHaveBeenCalledWith('occ-1');
  });
});
