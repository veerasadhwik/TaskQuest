import { AlertTriangle, Clock, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { SyncConnectionState } from '../../types/domain';

interface SyncStatusPillProps {
  isConfigured: boolean;
  syncState?: SyncConnectionState;
  pendingCount?: number;
  onRetrySync?: () => void;
}

export function SyncStatusPill({
  isConfigured,
  syncState,
  pendingCount = 0,
  onRetrySync,
}: SyncStatusPillProps) {
  const isOnline = useOnlineStatus();

  if (!isConfigured) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300"
        title="Supabase environment variables are not configured"
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Setup Needed</span>
      </span>
    );
  }

  const effectiveState: SyncConnectionState = syncState ?? (isOnline ? 'online' : 'offline');

  if (effectiveState === 'offline') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-elevated px-2.5 py-1 text-xs font-medium text-text-secondary">
        <WifiOff className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        <span>
          Offline{pendingCount > 0 ? ` (${pendingCount})` : ''}
        </span>
      </span>
    );
  }

  if (effectiveState === 'syncing') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-purple/30 bg-accent-purple/15 px-2.5 py-1 text-xs font-medium text-accent-purple">
        <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        <span>Syncing...</span>
      </span>
    );
  }

  if (effectiveState === 'sync_failed') {
    return (
      <button
        type="button"
        onClick={onRetrySync}
        className="inline-flex items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-500/20"
        title="Click to retry synchronization"
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Sync failed</span>
      </button>
    );
  }

  if (effectiveState === 'waiting_to_sync') {
    return (
      <button
        type="button"
        onClick={onRetrySync}
        className="inline-flex items-center gap-1.5 rounded-full border border-accent-purple/30 bg-accent-purple/15 px-2.5 py-1 text-xs font-medium text-accent-purple"
        title="Changes waiting to sync"
      >
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Waiting to sync ({pendingCount})</span>
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-green/25 bg-accent-green-muted px-2.5 py-1 text-xs font-medium text-accent-green">
      <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Online</span>
    </span>
  );
}
