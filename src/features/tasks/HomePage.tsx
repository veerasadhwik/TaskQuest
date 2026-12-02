import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Flame, Plus, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { useTasks } from '../../hooks/useTasks';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import {
  formatTimeDisplay,
  getDateKeyInTimeZone,
  isOccurrenceOverdue,
} from '../../utils/dates';
import {
  DEFAULT_FILTER_CRITERIA,
  filterTaskOccurrences,
  type TaskFilterCriteria,
} from '../../utils/taskFilters';
import { calculateLevelProgress } from '../../utils/xp';
import { formatErrorMessage } from '../../utils/errors';
import { MissedTasksReview } from '../schedule/MissedTasksReview';
import { PhotoProofDialog } from '../proof/PhotoProofDialog';
import { RescheduleDialog } from './RescheduleDialog';
import { TaskCard } from './TaskCard';
import { TaskDetailsDialog } from './TaskDetailsDialog';
import { TaskFormDialog } from './TaskFormDialog';
import { TaskSearchFilterBar } from './TaskSearchFilterBar';

function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomePage() {
  const { user, profile, stats } = useAuth();
  const {
    occurrences,
    pendingProofIds,
    timeZone,
    loading,
    error,
    busyId,
    reload,
    refreshPendingProofs,
    refreshProfile,
    createTask,
    updateTaskOrOccurrence,
    completeOccurrence,
    skipOccurrence,
    rescheduleOccurrence,
    duplicateOccurrence,
    deleteTask,
    snoozeOccurrence,
  } = useTasks();

  const [formOpen, setFormOpen] = useState(false);
  const [editingOcc, setEditingOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [detailsOcc, setDetailsOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [rescheduleOcc, setRescheduleOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [proofOcc, setProofOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [filterCriteria, setFilterCriteria] = useState<TaskFilterCriteria>(
    DEFAULT_FILTER_CRITERIA
  );

  const [now] = useState(() => new Date());
  const todayKey = getDateKeyInTimeZone(now, timeZone);
  const displayName =
    profile?.display_name?.trim() || user?.email?.split('@')[0] || 'there';

  const levelInfo = calculateLevelProgress(stats?.total_xp ?? 0);
  const currentStreak = stats?.current_streak ?? 0;

  const formattedDate = now.toLocaleDateString(undefined, {
    timeZone,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const {
    todayPending,
    todayCompleted,
    overdueFromPastDays,
    upNext,
    dailyPercent,
    todayEligibleCount,
    todayTotalCount,
  } = useMemo(() => {
    const todayItems = occurrences.filter(
      (occ) => getDateKeyInTimeZone(new Date(occ.scheduled_at), timeZone) === todayKey
    );

    const filteredToday = filterTaskOccurrences(todayItems, filterCriteria, now);
    const pending = filteredToday.filter(
      (occ) => occ.status !== 'completed' && occ.status !== 'skipped'
    );
    const completed = filteredToday.filter((occ) => occ.status === 'completed');

    const allTodayCompleted = todayItems.filter((occ) => occ.status === 'completed');
    const allTodayPending = todayItems.filter(
      (occ) => occ.status !== 'completed' && occ.status !== 'skipped'
    );
    const eligible = todayItems.filter((occ) => occ.status !== 'skipped');

    const overduePast = occurrences.filter((occ) => {
      const key = getDateKeyInTimeZone(new Date(occ.scheduled_at), timeZone);
      return key < todayKey && isOccurrenceOverdue(occ.scheduled_at, occ.status, now);
    });

    const nextUpcoming = allTodayPending[0] ?? null;
    const pct =
      eligible.length > 0
        ? Math.round((allTodayCompleted.length / eligible.length) * 100)
        : 0;

    return {
      todayPending: pending,
      todayCompleted: completed,
      overdueFromPastDays: overduePast,
      upNext: nextUpcoming,
      dailyPercent: pct,
      todayEligibleCount: eligible.length,
      todayTotalCount: todayItems.length,
    };
  }, [filterCriteria, now, occurrences, timeZone, todayKey]);

  const handleQuickComplete = async (occ: TaskOccurrenceWithTask) => {
    setFeedbackError(null);
    if (occ.requires_proof) {
      setProofOcc(occ);
      return;
    }
    try {
      await completeOccurrence(occ);
    } catch (err) {
      setFeedbackError(formatErrorMessage(err, 'Could not complete task.'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Date Header */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {getGreeting(now)}, {displayName}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">{formattedDate}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingOcc(null);
            setFormOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent-purple px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Task</span>
        </button>
      </section>

      {/* Level, XP & Streak Summary */}
      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          to="/progress"
          className="sm:col-span-2 rounded-2xl border border-border-subtle bg-bg-surface p-5 transition-colors hover:border-accent-purple/40"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent-purple" aria-hidden="true" />
              <span className="text-sm font-semibold">
                Level {levelInfo.level} · {levelInfo.title}
              </span>
            </div>
            <span className="tabular-nums text-sm font-semibold text-accent-green">
              {levelInfo.totalXp} XP
            </span>
          </div>

          <div
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-bg-elevated"
            role="progressbar"
            aria-valuenow={levelInfo.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Level XP progress"
          >
            <div
              className="h-full rounded-full bg-accent-green transition-all"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between text-xs text-text-secondary">
            <span className="tabular-nums">
              {levelInfo.xpNeededForNextLevel} XP to Level {levelInfo.level + 1}
            </span>
            {todayEligibleCount > 0 && (
              <span className="tabular-nums text-text-primary">
                Today: {todayCompleted.length} of {todayEligibleCount} ({dailyPercent}%)
              </span>
            )}
          </div>
        </Link>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-text-secondary">Current Streak</span>
            <Flame className="h-4 w-4 text-accent-purple" aria-hidden="true" />
          </div>
          <p className="mt-2 tabular-nums text-2xl font-bold">
            {currentStreak} {currentStreak === 1 ? 'Day' : 'Days'}
          </p>
          <p className="mt-1 text-xs text-text-muted">Complete 1 task daily to build</p>
        </div>
      </section>

      {(error || feedbackError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          <span>{feedbackError || error}</span>
          {error && (
            <button
              type="button"
              onClick={() => void reload()}
              className="shrink-0 font-semibold underline"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Overdue / Missed Tasks Review */}
      <MissedTasksReview
        overdueOccurrences={overdueFromPastDays}
        timeZone={timeZone}
        onReschedule={(occ) => setRescheduleOcc(occ)}
        onSkip={(occId) => void skipOccurrence(occId)}
      />

      {/* Up Next Highlight */}
      {upNext && (
        <section className="rounded-2xl border border-accent-purple/35 bg-bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-accent-purple">
                Up Next
              </span>
              <h2 className="mt-1 text-lg font-bold">{upNext.task.title}</h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-text-secondary">
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span className="tabular-nums">
                  {formatTimeDisplay(upNext.scheduled_at, timeZone)}
                </span>
                <span className="text-accent-green">· +{upNext.xp_value} XP</span>
              </p>
            </div>

            <button
              type="button"
              disabled={busyId === upNext.id}
              onClick={() => void handleQuickComplete(upNext)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent-green px-4 py-2 text-sm font-semibold text-bg-base transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Complete</span>
            </button>
          </div>
        </section>
      )}

      {/* Today's Tasks */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Today&apos;s Tasks</h2>
          <Link to="/schedule" className="text-xs font-medium text-accent-purple hover:underline">
            View schedule
          </Link>
        </div>

        {todayTotalCount > 0 && (
          <TaskSearchFilterBar criteria={filterCriteria} onChange={setFilterCriteria} />
        )}

        {loading ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center text-sm text-text-secondary">
            Loading tasks...
          </div>
        ) : todayTotalCount === 0 ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-8 text-center">
            <p className="text-base font-semibold">You don&apos;t have any tasks for today.</p>
            <p className="mt-1.5 text-sm text-text-secondary">
              Add a quick task to plan your day and earn XP.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingOcc(null);
                setFormOpen(true);
              }}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent-purple px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-purple-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Your First Task</span>
            </button>
          </div>
        ) : todayPending.length === 0 && todayCompleted.length === 0 ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center text-sm text-text-secondary">
            No tasks match your search or filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {todayPending.map((occ) => (
              <TaskCard
                key={occ.id}
                occurrence={occ}
                timeZone={timeZone}
                busy={busyId === occ.id}
                proofWaitingSync={pendingProofIds.has(occ.id)}
                onComplete={(item) => void handleQuickComplete(item)}
                onOpenDetails={(item) => setDetailsOcc(item)}
              />
            ))}

            {todayCompleted.length > 0 && (
              <div className="pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Completed ({todayCompleted.length})
                </p>
                <div className="space-y-2">
                  {todayCompleted.map((occ) => (
                    <TaskCard
                      key={occ.id}
                      occurrence={occ}
                      timeZone={timeZone}
                      busy={busyId === occ.id}
                      proofWaitingSync={pendingProofIds.has(occ.id)}
                      onComplete={(item) => void handleQuickComplete(item)}
                      onOpenDetails={(item) => setDetailsOcc(item)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Dialogs */}
      {formOpen && (
        <TaskFormDialog
          open={formOpen}
          timeZone={timeZone}
          initialDateKey={todayKey}
          editingOccurrence={editingOcc}
          onClose={() => {
            setFormOpen(false);
            setEditingOcc(null);
          }}
          onSubmit={async (values, scope) => {
            if (editingOcc) {
              await updateTaskOrOccurrence(editingOcc, values, scope);
            } else {
              await createTask(values);
            }
          }}
        />
      )}

      <TaskDetailsDialog
        occurrence={detailsOcc}
        timeZone={timeZone}
        onClose={() => setDetailsOcc(null)}
        onComplete={handleQuickComplete}
        onEdit={(occ) => {
          setEditingOcc(occ);
          setFormOpen(true);
        }}
        onReschedule={(occ) => setRescheduleOcc(occ)}
        onSkip={skipOccurrence}
        onSnooze={snoozeOccurrence}
        onDuplicate={duplicateOccurrence}
        onDelete={deleteTask}
      />

      <RescheduleDialog
        occurrence={rescheduleOcc}
        timeZone={timeZone}
        onClose={() => setRescheduleOcc(null)}
        onConfirm={rescheduleOccurrence}
      />

      <PhotoProofDialog
        occurrence={proofOcc}
        onClose={() => setProofOcc(null)}
        onCompleted={async (queuedOffline) => {
          await refreshPendingProofs();
          if (!queuedOffline) {
            await Promise.all([reload(), refreshProfile()]);
          }
        }}
      />
    </div>
  );
}
