import { AlertTriangle } from 'lucide-react';
import type { PendingOperationRecord } from '../../lib/offlineDb';

interface SyncConflictDialogProps {
  conflicts: PendingOperationRecord[];
  onResolve: (op: PendingOperationRecord, choice: 'keep_mine' | 'keep_server') => Promise<void>;
}

export function SyncConflictDialog({ conflicts, onResolve }: SyncConflictDialogProps) {
  if (conflicts.length === 0) return null;
  const active = conflicts[0];
  const localTitle = String(active.payload.title ?? 'Your local edit');
  const serverTitle = String(active.conflictServerData?.title ?? 'Server version');

  return (
    <div
      role="alert"
      className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-text-primary">
            Sync conflict detected ({conflicts.length} pending)
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            This task was updated on another device while you were offline. Choose which version to
            keep:
          </p>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-3 text-xs">
              <p className="font-semibold text-accent-purple">Your offline edit</p>
              <p className="mt-1 truncate text-text-primary">{localTitle}</p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-3 text-xs">
              <p className="font-semibold text-accent-green">Cloud version</p>
              <p className="mt-1 truncate text-text-primary">{serverTitle}</p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onResolve(active, 'keep_mine')}
              className="min-h-[38px] rounded-lg bg-accent-purple px-3.5 text-xs font-semibold text-white hover:bg-accent-purple-hover"
            >
              Keep My Edit
            </button>
            <button
              type="button"
              onClick={() => void onResolve(active, 'keep_server')}
              className="min-h-[38px] rounded-lg border border-border-subtle bg-bg-surface px-3.5 text-xs font-medium text-text-primary hover:border-accent-green"
            >
              Use Cloud Version
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
