import { useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Loader2, X } from 'lucide-react';
import type {
  RecurrenceType,
  RecurringEditScope,
  TaskDifficulty,
  TaskFormValues,
  TaskOccurrenceWithTask,
  TaskPriority,
} from '../../types/domain';
import { getDateKeyInTimeZone, getTimeKeyInTimeZone } from '../../utils/dates';
import { formatErrorMessage } from '../../utils/errors';
import { DIFFICULTY_XP } from '../../utils/xp';

interface TaskFormDialogProps {
  open: boolean;
  timeZone: string;
  initialDateKey?: string;
  editingOccurrence?: TaskOccurrenceWithTask | null;
  onClose: () => void;
  onSubmit: (values: TaskFormValues, scope: RecurringEditScope) => Promise<void>;
}

const WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

const DURATION_PRESETS = [15, 30, 45, 60];

function buildInitialValues(
  timeZone: string,
  initialDateKey?: string,
  occ?: TaskOccurrenceWithTask | null
): TaskFormValues {
  if (occ) {
    const dt = new Date(occ.scheduled_at);
    return {
      title: occ.task.title,
      description: occ.task.description ?? '',
      date: getDateKeyInTimeZone(dt, timeZone),
      time: getTimeKeyInTimeZone(dt, timeZone),
      durationMinutes: occ.task.duration_minutes,
      priority: occ.task.priority,
      difficulty: occ.task.difficulty,
      requiresProof: occ.requires_proof,
      remindersEnabled: occ.task.reminders_enabled,
      recurrenceType: occ.task.recurrence_type,
      recurrenceConfig: occ.task.recurrence_config ?? {},
      endDate: occ.task.end_at ? getDateKeyInTimeZone(new Date(occ.task.end_at), timeZone) : '',
    };
  }

  const now = new Date();
  const defaultDate = initialDateKey || getDateKeyInTimeZone(now, timeZone);
  return {
    title: '',
    description: '',
    date: defaultDate,
    time: '09:00',
    durationMinutes: 30,
    priority: 'medium',
    difficulty: 'normal',
    requiresProof: false,
    remindersEnabled: true,
    recurrenceType: 'none',
    recurrenceConfig: {},
    endDate: '',
  };
}

export function TaskFormDialog({
  open,
  timeZone,
  initialDateKey,
  editingOccurrence,
  onClose,
  onSubmit,
}: TaskFormDialogProps) {
  const [values, setValues] = useState<TaskFormValues>(() =>
    buildInitialValues(timeZone, initialDateKey, editingOccurrence)
  );
  const [showAdvanced, setShowAdvanced] = useState<boolean>(
    Boolean(
      editingOccurrence &&
        (editingOccurrence.task.description ||
          editingOccurrence.task.recurrence_type !== 'none' ||
          editingOccurrence.requires_proof)
    )
  );
  const [editScope, setEditScope] = useState<RecurringEditScope>('single');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isRecurringEdit =
    Boolean(editingOccurrence) && editingOccurrence?.task.recurrence_type !== 'none';

  const toggleWeekday = (day: number) => {
    const current = new Set(values.recurrenceConfig.weekdays ?? []);
    if (current.has(day)) {
      current.delete(day);
    } else {
      current.add(day);
    }
    setValues((prev) => ({
      ...prev,
      recurrenceConfig: {
        ...prev.recurrenceConfig,
        weekdays: Array.from(current).sort((a, b) => a - b),
      },
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!values.title.trim()) {
      setError('Please enter a task title.');
      return;
    }
    if (!values.date || !values.time) {
      setError('Please select a scheduled date and time.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit(values, editScope);
      onClose();
    } catch (err) {
      setError(formatErrorMessage(err, 'Unable to save task.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-form-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border-subtle bg-bg-surface p-5 sm:rounded-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="task-form-title" className="text-lg font-bold">
            {editingOccurrence ? 'Edit Task' : 'New Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task form"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Title */}
          <div>
            <label htmlFor="task-title-input" className="mb-1.5 block text-sm font-medium">
              Task title
            </label>
            <input
              id="task-title-input"
              type="text"
              autoFocus
              required
              maxLength={200}
              value={values.title}
              onChange={(e) => setValues((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="e.g., Study DBMS for 30 minutes"
              className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-purple focus:outline-none"
            />
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-date-input" className="mb-1.5 block text-sm font-medium">
                Date
              </label>
              <input
                id="task-date-input"
                type="date"
                required
                value={values.date}
                onChange={(e) => setValues((prev) => ({ ...prev, date: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 py-2 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="task-time-input" className="mb-1.5 block text-sm font-medium">
                Time
              </label>
              <input
                id="task-time-input"
                type="time"
                required
                value={values.time}
                onChange={(e) => setValues((prev) => ({ ...prev, time: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 py-2 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>
          </div>

          {/* Difficulty (with XP display) */}
          <div>
            <span className="mb-1.5 block text-sm font-medium">Difficulty &amp; XP</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['easy', 'normal', 'hard', 'major'] as TaskDifficulty[]).map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setValues((prev) => ({ ...prev, difficulty: diff }))}
                  className={[
                    'min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-medium capitalize transition-colors',
                    values.difficulty === diff
                      ? 'border-accent-purple bg-accent-purple/15 text-accent-purple'
                      : 'border-border-subtle bg-bg-base text-text-secondary hover:text-text-primary',
                  ].join(' ')}
                >
                  <div>{diff}</div>
                  <div className="tabular-nums text-[11px] text-accent-green">
                    +{DIFFICULTY_XP[diff]} XP
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Priority */}
          <div>
            <span className="mb-1.5 block text-sm font-medium">Priority</span>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as TaskPriority[]).map((prio) => (
                <button
                  key={prio}
                  type="button"
                  onClick={() => setValues((prev) => ({ ...prev, priority: prio }))}
                  className={[
                    'min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition-colors',
                    values.priority === prio
                      ? 'border-accent-purple bg-accent-purple/15 text-accent-purple'
                      : 'border-border-subtle bg-bg-base text-text-secondary hover:text-text-primary',
                  ].join(' ')}
                >
                  {prio}
                </button>
              ))}
            </div>
          </div>

          {/* Recurring Edit Scope */}
          {isRecurringEdit && (
            <div className="rounded-xl border border-accent-purple/30 bg-accent-purple/10 p-3.5">
              <p className="text-xs font-semibold text-accent-purple">
                Editing a recurring task
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditScope('single')}
                  className={[
                    'min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                    editScope === 'single'
                      ? 'border-accent-purple bg-accent-purple text-white'
                      : 'border-border-subtle bg-bg-base text-text-secondary',
                  ].join(' ')}
                >
                  Only this occurrence
                </button>
                <button
                  type="button"
                  onClick={() => setEditScope('future')}
                  className={[
                    'min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                    editScope === 'future'
                      ? 'border-accent-purple bg-accent-purple text-white'
                      : 'border-border-subtle bg-bg-base text-text-secondary',
                  ].join(' ')}
                >
                  This &amp; future
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-text-secondary">
                Completed historical occurrences are always preserved.
              </p>
            </div>
          )}

          {/* Collapsible Advanced Options */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-accent-purple hover:underline"
            >
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{showAdvanced ? 'Hide optional settings' : 'More options (notes, repeat, proof)'}</span>
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-4 rounded-xl border border-border-subtle bg-bg-base/60 p-4">
                <div>
                  <label htmlFor="task-desc-input" className="mb-1 block text-xs font-medium text-text-secondary">
                    Notes (optional)
                  </label>
                  <textarea
                    id="task-desc-input"
                    rows={2}
                    maxLength={2000}
                    value={values.description}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder="Add details or steps..."
                    className="w-full rounded-xl border border-border-subtle bg-bg-base px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-purple focus:outline-none"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-text-secondary">
                    Duration (optional)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {DURATION_PRESETS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() =>
                          setValues((prev) => ({
                            ...prev,
                            durationMinutes: prev.durationMinutes === mins ? null : mins,
                          }))
                        }
                        className={[
                          'min-h-[36px] rounded-lg border px-3 text-xs font-medium',
                          values.durationMinutes === mins
                            ? 'border-accent-purple bg-accent-purple/15 text-accent-purple'
                            : 'border-border-subtle bg-bg-base text-text-secondary',
                        ].join(' ')}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>

                {(!isRecurringEdit || editScope === 'future') && (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="task-recurrence-select" className="mb-1 block text-xs font-medium text-text-secondary">
                        Repeat
                      </label>
                      <select
                        id="task-recurrence-select"
                        value={values.recurrenceType}
                        onChange={(e) => {
                          const nextType = e.target.value as RecurrenceType;
                          setValues((prev) => ({
                            ...prev,
                            recurrenceType: nextType,
                            recurrenceConfig:
                              nextType === 'custom'
                                ? { intervalDays: prev.recurrenceConfig.intervalDays ?? 3 }
                                : nextType === 'weekly'
                                  ? { weekdays: prev.recurrenceConfig.weekdays ?? [] }
                                  : {},
                          }));
                        }}
                        className="min-h-[42px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
                      >
                        <option value="none">Does not repeat</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly (selected weekdays)</option>
                        <option value="monthly">Monthly</option>
                        <option value="custom">Custom (every N days)</option>
                      </select>
                    </div>

                    {values.recurrenceType === 'weekly' && (
                      <div>
                        <span className="mb-1.5 block text-xs text-text-secondary">
                          Select weekdays
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {WEEKDAYS.map((wd) => {
                            const active = (values.recurrenceConfig.weekdays ?? []).includes(
                              wd.value
                            );
                            return (
                              <button
                                key={wd.value}
                                type="button"
                                onClick={() => toggleWeekday(wd.value)}
                                className={[
                                  'min-h-[36px] rounded-lg border px-2.5 text-xs font-medium',
                                  active
                                    ? 'border-accent-purple bg-accent-purple text-white'
                                    : 'border-border-subtle bg-bg-base text-text-secondary',
                                ].join(' ')}
                              >
                                {wd.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {values.recurrenceType === 'custom' && (
                      <div>
                        <label htmlFor="custom-interval-days" className="mb-1 block text-xs text-text-secondary">
                          Repeat every (days)
                        </label>
                        <input
                          id="custom-interval-days"
                          type="number"
                          min={1}
                          max={365}
                          value={values.recurrenceConfig.intervalDays ?? 3}
                          onChange={(e) =>
                            setValues((prev) => ({
                              ...prev,
                              recurrenceConfig: {
                                ...prev.recurrenceConfig,
                                intervalDays: Math.max(1, Number(e.target.value) || 1),
                              },
                            }))
                          }
                          className="min-h-[40px] w-28 rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
                        />
                      </div>
                    )}

                    {values.recurrenceType !== 'none' && (
                      <div>
                        <label htmlFor="task-end-date" className="mb-1 block text-xs text-text-secondary">
                          End date (optional)
                        </label>
                        <input
                          id="task-end-date"
                          type="date"
                          value={values.endDate}
                          onChange={(e) =>
                            setValues((prev) => ({ ...prev, endDate: e.target.value }))
                          }
                          className="min-h-[40px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <div>
                    <label htmlFor="task-proof-toggle" className="text-sm font-medium">
                      Require photo proof
                    </label>
                    <p className="text-xs text-text-muted">
                      Photo upload is required before completion.
                    </p>
                  </div>
                  <input
                    id="task-proof-toggle"
                    type="checkbox"
                    checked={values.requiresProof}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, requiresProof: e.target.checked }))
                    }
                    className="h-5 w-5 accent-accent-purple"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-border-subtle px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent-purple px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{editingOccurrence ? 'Save Changes' : 'Create Task'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
