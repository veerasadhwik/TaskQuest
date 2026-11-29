import { Camera, Check, Clock, Repeat, SkipForward } from 'lucide-react';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import { formatTimeDisplay, isOccurrenceOverdue } from '../../utils/dates';

interface TaskCardProps {
  occurrence: TaskOccurrenceWithTask;
  timeZone: string;
  busy?: boolean;
  proofWaitingSync?: boolean;
  onComplete: (occurrence: TaskOccurrenceWithTask) => void;
  onOpenDetails: (occurrence: TaskOccurrenceWithTask) => void;
}

const PRIORITY_STYLES: Record<string, string> = {
  high: 'border-amber-500/30 text-amber-300 bg-amber-500/10',
  medium: 'border-border-subtle text-text-secondary bg-bg-elevated',
  low: 'border-border-subtle text-text-muted bg-bg-base',
};

export function TaskCard({
  occurrence,
  timeZone,
  busy = false,
  proofWaitingSync = false,
  onComplete,
  onOpenDetails,
}: TaskCardProps) {
  const isCompleted = occurrence.status === 'completed';
  const isSkipped = occurrence.status === 'skipped';
  const overdue = isOccurrenceOverdue(occurrence.scheduled_at, occurrence.status);
  const timeLabel = formatTimeDisplay(occurrence.scheduled_at, timeZone);

  return (
    <div
      className={[
        'group flex items-center gap-3 rounded-2xl border p-3.5 transition-colors sm:p-4',
        isCompleted
          ? 'border-accent-green/25 bg-bg-surface/60 opacity-85'
          : overdue
            ? 'border-amber-500/35 bg-bg-surface'
            : 'border-border-subtle bg-bg-surface hover:border-accent-purple/40',
      ].join(' ')}
    >
      {/* One-tap Completion Button */}
      <button
        type="button"
        disabled={busy || isCompleted || isSkipped || proofWaitingSync}
        onClick={() => onComplete(occurrence)}
        aria-label={
          isCompleted
            ? `${occurrence.task.title} completed`
            : isSkipped
              ? `${occurrence.task.title} skipped`
              : proofWaitingSync
                ? `${occurrence.task.title} proof waiting to sync`
                : `Complete ${occurrence.task.title}`
        }
        className={[
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors',
          isCompleted
            ? 'border-accent-green bg-accent-green text-bg-base'
            : isSkipped || proofWaitingSync
              ? 'border-border-subtle bg-bg-elevated text-text-muted'
              : 'border-border-subtle bg-bg-base text-transparent hover:border-accent-purple hover:text-accent-purple',
        ].join(' ')}
      >
        {isSkipped ? (
          <SkipForward className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Check className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      {/* Main Content */}
      <button
        type="button"
        onClick={() => onOpenDetails(occurrence)}
        className="flex min-w-0 flex-1 flex-col items-start text-left"
      >
        <div className="flex w-full items-center gap-2">
          <span
            className={[
              'truncate text-sm font-semibold sm:text-base',
              isCompleted || isSkipped ? 'line-through text-text-secondary' : 'text-text-primary',
            ].join(' ')}
          >
            {occurrence.task.title}
          </span>
          {occurrence.requires_proof && (
            <span title="Photo proof required" className="inline-flex shrink-0 text-accent-purple">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          {occurrence.task.recurrence_type !== 'none' && (
            <span title="Recurring task" className="inline-flex shrink-0 text-text-muted">
              <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{timeLabel}</span>
          </span>

          {occurrence.task.duration_minutes && (
            <span className="tabular-nums text-text-muted">
              · {occurrence.task.duration_minutes}m
            </span>
          )}

          <span
            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium capitalize ${
              PRIORITY_STYLES[occurrence.task.priority] ?? PRIORITY_STYLES.medium
            }`}
          >
            {occurrence.task.priority}
          </span>

          {proofWaitingSync && (
            <span className="rounded-md bg-accent-purple/15 px-1.5 py-0.5 text-[11px] font-medium text-accent-purple">
              Proof waiting to sync
            </span>
          )}
          {!proofWaitingSync && overdue && (
            <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">
              Overdue
            </span>
          )}
          {isSkipped && (
            <span className="rounded-md bg-bg-elevated px-1.5 py-0.5 text-[11px] font-medium text-text-muted">
              Skipped
            </span>
          )}
        </div>
      </button>

      {/* XP Reward Badge */}
      <div className="shrink-0 text-right">
        <span
          className={[
            'inline-block rounded-lg px-2 py-1 tabular-nums text-xs font-semibold',
            isCompleted
              ? 'bg-accent-green-muted text-accent-green'
              : 'bg-bg-elevated text-text-secondary',
          ].join(' ')}
        >
          +{occurrence.xp_value} XP
        </span>
      </div>
    </div>
  );
}
