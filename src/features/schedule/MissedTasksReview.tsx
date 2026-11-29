import { AlertCircle, CalendarClock, SkipForward } from 'lucide-react';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import { formatDateHeading, formatTimeDisplay, getDateKeyInTimeZone } from '../../utils/dates';

interface MissedTasksReviewProps {
  overdueOccurrences: TaskOccurrenceWithTask[];
  timeZone: string;
  onReschedule: (occurrence: TaskOccurrenceWithTask) => void;
  onSkip: (occurrenceId: string) => void;
}

export function MissedTasksReview({
  overdueOccurrences,
  timeZone,
  onReschedule,
  onSkip,
}: MissedTasksReviewProps) {
  if (overdueOccurrences.length === 0) return null;

  return (
    <section
      aria-label="Missed tasks review"
      className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-5"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-semibold text-text-primary sm:text-base">
            You have {overdueOccurrences.length} overdue{' '}
            {overdueOccurrences.length === 1 ? 'task' : 'tasks'} to review
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Reschedule for a better time or skip without any XP penalty.
          </p>
        </div>
      </div>

      <div className="mt-3.5 space-y-2.5">
        {overdueOccurrences.slice(0, 4).map((occ) => {
          const dateKey = getDateKeyInTimeZone(new Date(occ.scheduled_at), timeZone);
          const timeLabel = formatTimeDisplay(occ.scheduled_at, timeZone);

          return (
            <div
              key={occ.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-surface p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">{occ.task.title}</p>
                <p className="text-xs text-text-secondary">
                  Was due {formatDateHeading(dateKey)} at {timeLabel}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onReschedule(occ)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-accent-purple px-3 text-xs font-semibold text-white hover:bg-accent-purple-hover"
                >
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reschedule</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSkip(occ.id)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-base px-3 text-xs font-medium text-text-secondary hover:text-text-primary"
                >
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Skip</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
