import type { TaskDifficulty, TaskOccurrenceWithTask, TaskPriority } from '../types/domain';
import { isOccurrenceOverdue } from './dates';

export type TaskStatusFilter = 'all' | 'pending' | 'completed' | 'overdue' | 'skipped';

export interface TaskFilterCriteria {
  query: string;
  status: TaskStatusFilter;
  priority: TaskPriority | 'all';
  difficulty?: TaskDifficulty | 'all';
}

export const DEFAULT_FILTER_CRITERIA: TaskFilterCriteria = {
  query: '',
  status: 'all',
  priority: 'all',
  difficulty: 'all',
};

export function filterTaskOccurrences(
  occurrences: TaskOccurrenceWithTask[],
  criteria: TaskFilterCriteria,
  now: Date = new Date()
): TaskOccurrenceWithTask[] {
  const q = criteria.query.trim().toLowerCase();

  return occurrences.filter((occ) => {
    if (q) {
      const titleMatch = occ.task.title.toLowerCase().includes(q);
      const descMatch = (occ.task.description ?? '').toLowerCase().includes(q);
      if (!titleMatch && !descMatch) return false;
    }

    if (criteria.priority !== 'all' && occ.task.priority !== criteria.priority) {
      return false;
    }

    if (
      criteria.difficulty &&
      criteria.difficulty !== 'all' &&
      occ.task.difficulty !== criteria.difficulty
    ) {
      return false;
    }

    if (criteria.status === 'all') return true;
    if (criteria.status === 'completed') return occ.status === 'completed';
    if (criteria.status === 'skipped') return occ.status === 'skipped';
    if (criteria.status === 'overdue') {
      return isOccurrenceOverdue(occ.scheduled_at, occ.status, now);
    }
    if (criteria.status === 'pending') {
      return (
        occ.status !== 'completed' &&
        occ.status !== 'skipped' &&
        !isOccurrenceOverdue(occ.scheduled_at, occ.status, now)
      );
    }

    return true;
  });
}
