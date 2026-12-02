import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useTasks } from '../../hooks/useTasks';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import {
  addDaysToDateKey,
  formatDateHeading,
  formatDateKey,
  getDateKeyInTimeZone,
  getMonthGridDateKeys,
  getTimeBlock,
  getWeekDateKeys,
  isOccurrenceOverdue,
  parseDateKey,
  type TimeBlock,
} from '../../utils/dates';
import {
  DEFAULT_FILTER_CRITERIA,
  filterTaskOccurrences,
  type TaskFilterCriteria,
} from '../../utils/taskFilters';
import { formatErrorMessage } from '../../utils/errors';
import { PhotoProofDialog } from '../proof/PhotoProofDialog';
import { RescheduleDialog } from '../tasks/RescheduleDialog';
import { TaskCard } from '../tasks/TaskCard';
import { TaskDetailsDialog } from '../tasks/TaskDetailsDialog';
import { TaskFormDialog } from '../tasks/TaskFormDialog';
import { TaskSearchFilterBar } from '../tasks/TaskSearchFilterBar';
import { MissedTasksReview } from './MissedTasksReview';

type ScheduleView = 'daily' | 'weekly' | 'monthly';

const TIME_BLOCK_LABELS: Record<TimeBlock, string> = {
  morning: 'Morning (00:00 – 11:59)',
  afternoon: 'Afternoon (12:00 – 16:59)',
  evening: 'Evening (17:00 – 23:59)',
};

export function SchedulePage() {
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

  const todayKey = getDateKeyInTimeZone(new Date(), timeZone);
  const [view, setView] = useState<ScheduleView>('daily');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);

  const [formOpen, setFormOpen] = useState(false);
  const [editingOcc, setEditingOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [detailsOcc, setDetailsOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [rescheduleOcc, setRescheduleOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [proofOcc, setProofOcc] = useState<TaskOccurrenceWithTask | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [filterCriteria, setFilterCriteria] = useState<TaskFilterCriteria>(
    DEFAULT_FILTER_CRITERIA
  );

  const occurrencesByDate = useMemo(() => {
    const map = new Map<string, TaskOccurrenceWithTask[]>();
    for (const occ of occurrences) {
      const key = getDateKeyInTimeZone(new Date(occ.scheduled_at), timeZone);
      const bucket = map.get(key) ?? [];
      bucket.push(occ);
      map.set(key, bucket);
    }
    return map;
  }, [occurrences, timeZone]);

  const selectedDayOccurrences = useMemo(
    () =>
      filterTaskOccurrences(
        occurrencesByDate.get(selectedDateKey) ?? [],
        filterCriteria
      ),
    [filterCriteria, occurrencesByDate, selectedDateKey]
  );

  const timeBlocks = useMemo(() => {
    const blocks: Record<TimeBlock, TaskOccurrenceWithTask[]> = {
      morning: [],
      afternoon: [],
      evening: [],
    };
    for (const occ of selectedDayOccurrences) {
      blocks[getTimeBlock(occ.scheduled_at, timeZone)].push(occ);
    }
    return blocks;
  }, [selectedDayOccurrences, timeZone]);

  const overduePast = useMemo(
    () =>
      occurrences.filter((occ) => {
        const key = getDateKeyInTimeZone(new Date(occ.scheduled_at), timeZone);
        return key < todayKey && isOccurrenceOverdue(occ.scheduled_at, occ.status);
      }),
    [occurrences, timeZone, todayKey]
  );

  const weekKeys = useMemo(() => getWeekDateKeys(selectedDateKey), [selectedDateKey]);
  const { year: selYear, month: selMonth } = parseDateKey(selectedDateKey);
  const monthGrid = useMemo(
    () => getMonthGridDateKeys(selYear, selMonth),
    [selMonth, selYear]
  );

  const shiftPeriod = (direction: -1 | 1) => {
    if (view === 'daily') {
      setSelectedDateKey((prev) => addDaysToDateKey(prev, direction));
    } else if (view === 'weekly') {
      setSelectedDateKey((prev) => addDaysToDateKey(prev, direction * 7));
    } else {
      const nextMonth = selMonth - 1 + direction;
      const dt = new Date(Date.UTC(selYear, nextMonth, 1));
      setSelectedDateKey(formatDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1));
    }
  };

  const monthHeading = new Date(Date.UTC(selYear, selMonth - 1, 1)).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });

  const handleComplete = async (occ: TaskOccurrenceWithTask) => {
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Schedule</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Plan daily, weekly, monthly, and recurring tasks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Schedule view"
            className="inline-flex rounded-xl border border-border-subtle bg-bg-surface p-1"
          >
            {(['daily', 'weekly', 'monthly'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={view === tab}
                onClick={() => setView(tab)}
                className={[
                  'min-h-[38px] rounded-lg px-3.5 py-1.5 text-sm font-medium capitalize transition-colors',
                  view === tab
                    ? 'bg-accent-purple text-white'
                    : 'text-text-secondary hover:text-text-primary',
                ].join(' ')}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingOcc(null);
              setFormOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent-purple px-4 py-2 text-sm font-semibold text-white hover:bg-accent-purple-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Date Navigation Bar */}
      <div className="flex items-center justify-between rounded-2xl border border-border-subtle bg-bg-surface px-4 py-3">
        <button
          type="button"
          onClick={() => shiftPeriod(-1)}
          aria-label="Previous period"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold sm:text-base">
            {view === 'monthly' ? monthHeading : formatDateHeading(selectedDateKey)}
          </span>
          {selectedDateKey !== todayKey && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(todayKey)}
              className="rounded-lg border border-border-subtle bg-bg-base px-2.5 py-1 text-xs font-medium text-accent-purple hover:border-accent-purple"
            >
              Today
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => shiftPeriod(1)}
          aria-label="Next period"
          className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {(error || feedbackError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          <span>{feedbackError || error}</span>
          {error && (
            <button type="button" onClick={() => void reload()} className="font-semibold underline">
              Retry
            </button>
          )}
        </div>
      )}

      <MissedTasksReview
        overdueOccurrences={overduePast}
        timeZone={timeZone}
        onReschedule={(occ) => setRescheduleOcc(occ)}
        onSkip={(occId) => void skipOccurrence(occId)}
      />

      {/* Weekly Strip */}
      {view === 'weekly' && (
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {weekKeys.map((key) => {
            const items = occurrencesByDate.get(key) ?? [];
            const completed = items.filter((i) => i.status === 'completed').length;
            const { day } = parseDateKey(key);
            const weekdayShort = new Date(`${key}T12:00:00Z`).toLocaleDateString(undefined, {
              timeZone: 'UTC',
              weekday: 'short',
            });
            const isSelected = key === selectedDateKey;
            const isToday = key === todayKey;

            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDateKey(key)}
                className={[
                  'flex min-h-[76px] flex-col items-center justify-center rounded-2xl border p-2 text-center transition-colors',
                  isSelected
                    ? 'border-accent-purple bg-accent-purple/15 text-text-primary'
                    : 'border-border-subtle bg-bg-surface text-text-secondary hover:border-accent-purple/40',
                ].join(' ')}
              >
                <span className="text-[11px] uppercase">{weekdayShort}</span>
                <span
                  className={[
                    'mt-1 tabular-nums text-base font-bold',
                    isToday ? 'text-accent-purple' : '',
                  ].join(' ')}
                >
                  {day}
                </span>
                <span className="mt-1 tabular-nums text-[11px] text-accent-green">
                  {items.length > 0 ? `${completed}/${items.length}` : '—'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Monthly Calendar Grid */}
      {view === 'monthly' && (
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-3 sm:p-4">
          <div className="mb-2 grid grid-cols-7 text-center text-xs font-medium text-text-muted">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {monthGrid.map(({ dateKey, inMonth }) => {
              const items = occurrencesByDate.get(dateKey) ?? [];
              const completed = items.filter((i) => i.status === 'completed').length;
              const { day } = parseDateKey(dateKey);
              const isSelected = dateKey === selectedDateKey;
              const isToday = dateKey === todayKey;

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(dateKey)}
                  className={[
                    'flex min-h-[54px] flex-col items-center justify-center rounded-xl border p-1 transition-colors',
                    isSelected
                      ? 'border-accent-purple bg-accent-purple/15'
                      : 'border-transparent hover:border-border-subtle hover:bg-bg-elevated/50',
                    !inMonth ? 'opacity-40' : '',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'tabular-nums text-xs font-semibold sm:text-sm',
                      isToday ? 'text-accent-purple' : 'text-text-primary',
                    ].join(' ')}
                  >
                    {day}
                  </span>
                  {items.length > 0 && (
                    <span className="mt-1 flex items-center gap-1 text-[10px] tabular-nums text-accent-green">
                      <span
                        className={[
                          'h-1.5 w-1.5 rounded-full',
                          completed === items.length ? 'bg-accent-green' : 'bg-accent-purple',
                        ].join(' ')}
                      />
                      <span>{items.length}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Day Agenda */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">
            {formatDateHeading(selectedDateKey)}
          </h2>
          <span className="tabular-nums text-xs text-text-secondary">
            {selectedDayOccurrences.length}{' '}
            {selectedDayOccurrences.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        <TaskSearchFilterBar criteria={filterCriteria} onChange={setFilterCriteria} />

        {loading ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center text-sm text-text-secondary">
            Loading schedule...
          </div>
        ) : selectedDayOccurrences.length === 0 ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-8 text-center">
            <CalendarDays className="mx-auto h-7 w-7 text-accent-purple" aria-hidden="true" />
            <p className="mt-2.5 text-sm font-semibold">No tasks scheduled for this day</p>
            <button
              type="button"
              onClick={() => {
                setEditingOcc(null);
                setFormOpen(true);
              }}
              className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-4 text-xs font-semibold text-text-primary hover:border-accent-purple"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Schedule Task</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {(['morning', 'afternoon', 'evening'] as TimeBlock[]).map((block) => {
              const items = timeBlocks[block];
              if (items.length === 0) return null;
              return (
                <div key={block} className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                    {TIME_BLOCK_LABELS[block]}
                  </h3>
                  <div className="space-y-2">
                    {items.map((occ) => (
                      <TaskCard
                        key={occ.id}
                        occurrence={occ}
                        timeZone={timeZone}
                        busy={busyId === occ.id}
                        proofWaitingSync={pendingProofIds.has(occ.id)}
                        onComplete={(item) => void handleComplete(item)}
                        onOpenDetails={(item) => setDetailsOcc(item)}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {formOpen && (
        <TaskFormDialog
          open={formOpen}
          timeZone={timeZone}
          initialDateKey={selectedDateKey}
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
        onComplete={handleComplete}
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
