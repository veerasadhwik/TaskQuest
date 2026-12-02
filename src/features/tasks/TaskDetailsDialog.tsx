import { useEffect, useState } from 'react';
import {
  BellOff,
  CalendarClock,
  Camera,
  Check,
  Copy,
  Edit3,
  Repeat,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { proofService, type PhotoProofRecord } from '../../services/proofService';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import { formatDateHeading, formatTimeDisplay, getDateKeyInTimeZone } from '../../utils/dates';
import { formatErrorMessage } from '../../utils/errors';
import { formatRecurrenceSummary } from '../../utils/recurrence';

interface TaskDetailsDialogProps {
  occurrence: TaskOccurrenceWithTask | null;
  timeZone: string;
  onClose: () => void;
  onComplete: (occ: TaskOccurrenceWithTask) => Promise<void>;
  onEdit: (occ: TaskOccurrenceWithTask) => void;
  onReschedule: (occ: TaskOccurrenceWithTask) => void;
  onSkip: (occId: string) => Promise<void>;
  onSnooze?: (occId: string, minutes?: number) => Promise<void>;
  onDuplicate: (occ: TaskOccurrenceWithTask) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
}

export function TaskDetailsDialog({
  occurrence,
  timeZone,
  onClose,
  onComplete,
  onEdit,
  onReschedule,
  onSkip,
  onSnooze,
  onDuplicate,
  onDelete,
}: TaskDetailsDialogProps) {
  const { user, isConfigured } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [proofRecord, setProofRecord] = useState<PhotoProofRecord | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setProofRecord(null);
    setProofUrl(null);

    if (
      !occurrence ||
      !isConfigured ||
      !user ||
      occurrence.status !== 'completed' ||
      !occurrence.requires_proof
    ) {
      return;
    }

    proofService
      .getProofForOccurrence(user.id, occurrence.id)
      .then(async (record) => {
        if (!active || !record) return;
        setProofRecord(record);
        const signed = await proofService.getSignedProofUrl(record.storage_path);
        if (active) setProofUrl(signed);
      })
      .catch(() => {
        // Private photo load failed quietly
      });

    return () => {
      active = false;
    };
  }, [isConfigured, occurrence, user]);

  if (!occurrence) return null;

  const isCompleted = occurrence.status === 'completed';
  const isSkipped = occurrence.status === 'skipped';
  const dateKey = getDateKeyInTimeZone(new Date(occurrence.scheduled_at), timeZone);
  const timeLabel = formatTimeDisplay(occurrence.scheduled_at, timeZone);

  const runAction = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
      onClose();
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Action failed.'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-details-title"
    >
      <div className="w-full max-w-lg rounded-t-2xl border border-border-subtle bg-bg-surface p-5 sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block rounded-lg bg-accent-purple/15 px-2.5 py-1 text-xs font-semibold capitalize text-accent-purple">
              {occurrence.status.replace('_', ' ')}
            </span>
            <h2 id="task-details-title" className="mt-2 text-xl font-bold">
              {occurrence.task.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-elevated"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {occurrence.task.description && (
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-text-secondary">
            {occurrence.task.description}
          </p>
        )}

        <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-border-subtle bg-bg-base/60 p-4 text-sm">
          <div>
            <dt className="text-xs text-text-muted">Scheduled</dt>
            <dd className="mt-0.5 font-medium">
              {formatDateHeading(dateKey)} · {timeLabel}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Reward</dt>
            <dd className="mt-0.5 font-semibold capitalize text-accent-green">
              {occurrence.task.difficulty} (+{occurrence.xp_value} XP)
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Priority</dt>
            <dd className="mt-0.5 font-medium capitalize">{occurrence.task.priority}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Recurrence</dt>
            <dd className="mt-0.5 flex items-center gap-1.5 font-medium">
              <Repeat className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
              <span>
                {formatRecurrenceSummary(
                  occurrence.task.recurrence_type,
                  occurrence.task.recurrence_config
                )}
              </span>
            </dd>
          </div>
        </dl>

        {occurrence.requires_proof && !proofUrl && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-accent-purple/30 bg-accent-purple/10 px-3.5 py-2.5 text-xs text-accent-purple">
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Photo proof is required to complete this task.</span>
          </div>
        )}

        {proofRecord && proofUrl && (
          <div className="mt-4 space-y-2 rounded-xl border border-border-subtle bg-bg-base/60 p-3">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Submitted photo proof (private)</span>
              <button
                type="button"
                onClick={async () => {
                  await proofService.deleteProof(proofRecord.id, proofRecord.storage_path);
                  setProofRecord(null);
                  setProofUrl(null);
                }}
                className="font-medium text-red-300 hover:underline"
              >
                Delete photo
              </button>
            </div>
            <img
              src={proofUrl}
              alt="Submitted task proof"
              className="max-h-48 w-full rounded-lg object-contain"
            />
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
          >
            {actionError}
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          {!isCompleted && !isSkipped && (
            <button
              type="button"
              onClick={() => void runAction(() => onComplete(occurrence))}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-accent-green px-4 text-sm font-semibold text-bg-base hover:opacity-90"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Complete</span>
            </button>
          )}

          {!isCompleted && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(occurrence);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-3.5 text-sm font-medium hover:border-accent-purple"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}

          {!isCompleted && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onReschedule(occurrence);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-3.5 text-sm font-medium hover:border-accent-purple"
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              <span>Reschedule</span>
            </button>
          )}

          {!isCompleted && !isSkipped && onSnooze && (
            <button
              type="button"
              onClick={() => void runAction(() => onSnooze(occurrence.id, 15))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-3.5 text-sm font-medium text-text-secondary hover:text-text-primary"
            >
              <BellOff className="h-4 w-4" aria-hidden="true" />
              <span>Snooze 15m</span>
            </button>
          )}

          {!isCompleted && !isSkipped && (
            <button
              type="button"
              onClick={() => void runAction(() => onSkip(occurrence.id))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-3.5 text-sm font-medium text-text-secondary hover:text-text-primary"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>Skip</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void runAction(() => onDuplicate(occurrence))}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-3.5 text-sm font-medium text-text-secondary hover:text-text-primary"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>Duplicate</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-elevated px-3.5 text-sm font-medium text-red-300 hover:border-red-500/40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runAction(() => onDelete(occurrence.task_id))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-600 px-3.5 text-sm font-semibold text-white hover:bg-red-700"
            >
              <span>Confirm Delete</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
