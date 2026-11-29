import { useState, type FormEvent } from 'react';
import { CalendarClock, X } from 'lucide-react';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import {
  addDaysToDateKey,
  getDateKeyInTimeZone,
  getTimeKeyInTimeZone,
  zonedDateTimeToUtc,
} from '../../utils/dates';

interface RescheduleDialogProps {
  occurrence: TaskOccurrenceWithTask | null;
  timeZone: string;
  onClose: () => void;
  onConfirm: (occurrenceId: string, newScheduledAtIso: string) => Promise<void>;
}

export function RescheduleDialog({
  occurrence,
  timeZone,
  onClose,
  onConfirm,
}: RescheduleDialogProps) {
  const initialDate = occurrence
    ? getDateKeyInTimeZone(new Date(occurrence.scheduled_at), timeZone)
    : getDateKeyInTimeZone(new Date(), timeZone);
  const initialTime = occurrence
    ? getTimeKeyInTimeZone(new Date(occurrence.scheduled_at), timeZone)
    : '09:00';

  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [saving, setSaving] = useState(false);

  if (!occurrence) return null;

  const applyTomorrow = () => {
    const todayKey = getDateKeyInTimeZone(new Date(), timeZone);
    setDate(addDaysToDateKey(todayKey, 1));
  };

  const applyTodayLater = () => {
    const twoHoursLater = new Date(Date.now() + 2 * 60 * 60_000);
    setDate(getDateKeyInTimeZone(twoHoursLater, timeZone));
    setTime(getTimeKeyInTimeZone(twoHoursLater, timeZone));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const nextUtc = zonedDateTimeToUtc(date, time, timeZone);
      await onConfirm(occurrence.id, nextUtc.toISOString());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reschedule-dialog-title"
    >
      <div className="w-full max-w-md rounded-t-2xl border border-border-subtle bg-bg-surface p-5 sm:rounded-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-accent-purple" aria-hidden="true" />
            <h2 id="reschedule-dialog-title" className="text-lg font-bold">
              Reschedule Task
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reschedule dialog"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-elevated"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mb-4 text-sm text-text-secondary">{occurrence.task.title}</p>

        <div className="mb-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={applyTodayLater}
            className="min-h-[38px] rounded-lg border border-border-subtle bg-bg-base px-3 text-xs font-medium text-text-primary hover:border-accent-purple"
          >
            In 2 hours
          </button>
          <button
            type="button"
            onClick={applyTomorrow}
            className="min-h-[38px] rounded-lg border border-border-subtle bg-bg-base px-3 text-xs font-medium text-text-primary hover:border-accent-purple"
          >
            Tomorrow
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reschedule-date" className="mb-1 block text-xs font-medium text-text-secondary">
                New date
              </label>
              <input
                id="reschedule-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="reschedule-time" className="mb-1 block text-xs font-medium text-text-secondary">
                New time
              </label>
              <input
                id="reschedule-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-border-subtle px-4 text-sm font-medium text-text-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-accent-purple px-5 text-sm font-semibold text-white hover:bg-accent-purple-hover disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save New Time'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
