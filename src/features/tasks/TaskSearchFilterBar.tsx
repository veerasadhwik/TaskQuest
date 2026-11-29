import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import type { TaskPriority } from '../../types/domain';
import type { TaskFilterCriteria, TaskStatusFilter } from '../../utils/taskFilters';

interface TaskSearchFilterBarProps {
  criteria: TaskFilterCriteria;
  onChange: (next: TaskFilterCriteria) => void;
  showStatusFilter?: boolean;
}

export function TaskSearchFilterBar({
  criteria,
  onChange,
  showStatusFilter = true,
}: TaskSearchFilterBarProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasActiveFilter =
    criteria.query.trim().length > 0 ||
    criteria.status !== 'all' ||
    criteria.priority !== 'all';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          ref={searchInputRef}
          type="search"
          value={criteria.query}
          onChange={(e) => onChange({ ...criteria, query: e.target.value })}
          placeholder="Search tasks... (Ctrl+K)"
          aria-label="Search tasks"
          className="min-h-[40px] w-full rounded-xl border border-border-subtle bg-bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-purple focus:outline-none"
        />
      </div>

      {showStatusFilter && (
        <select
          aria-label="Filter by status"
          value={criteria.status}
          onChange={(e) =>
            onChange({ ...criteria, status: e.target.value as TaskStatusFilter })
          }
          className="min-h-[40px] rounded-xl border border-border-subtle bg-bg-surface px-3 text-xs font-medium text-text-primary focus:border-accent-purple focus:outline-none"
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="overdue">Overdue</option>
          <option value="completed">Completed</option>
          <option value="skipped">Skipped</option>
        </select>
      )}

      <select
        aria-label="Filter by priority"
        value={criteria.priority}
        onChange={(e) =>
          onChange({ ...criteria, priority: e.target.value as TaskPriority | 'all' })
        }
        className="min-h-[40px] rounded-xl border border-border-subtle bg-bg-surface px-3 text-xs font-medium text-text-primary focus:border-accent-purple focus:outline-none"
      >
        <option value="all">All priorities</option>
        <option value="high">High priority</option>
        <option value="medium">Medium priority</option>
        <option value="low">Low priority</option>
      </select>

      {hasActiveFilter && (
        <button
          type="button"
          onClick={() =>
            onChange({ query: '', status: 'all', priority: 'all', difficulty: 'all' })
          }
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-border-subtle bg-bg-base px-3 text-xs font-medium text-text-secondary hover:text-text-primary"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear</span>
        </button>
      )}
    </div>
  );
}
