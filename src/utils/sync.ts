import type { SyncConnectionState } from '../types/domain';

export type PendingSyncStatus = 'waiting_to_sync' | 'syncing' | 'conflict' | 'failed';

export interface SyncQueueSummaryInput {
  isOnline: boolean;
  isSyncing: boolean;
  pendingOperations: Array<{ userId: string; syncStatus: PendingSyncStatus }>;
  pendingPhotos: Array<{ userId: string; status: 'waiting_to_sync' | 'uploading' | 'failed' }>;
  activeUserId: string | null;
}

/**
 * Derives the visible synchronization status indicator while enforcing user-account isolation.
 */
export function deriveSyncConnectionState({
  isOnline,
  isSyncing,
  pendingOperations,
  pendingPhotos,
  activeUserId,
}: SyncQueueSummaryInput): { state: SyncConnectionState; pendingCount: number; conflictCount: number } {
  const userOps = activeUserId
    ? pendingOperations.filter((op) => op.userId === activeUserId)
    : [];
  const userPhotos = activeUserId
    ? pendingPhotos.filter((ph) => ph.userId === activeUserId)
    : [];

  const pendingCount = userOps.length + userPhotos.length;
  const conflictCount = userOps.filter((op) => op.syncStatus === 'conflict').length;
  const hasFailures =
    conflictCount > 0 ||
    userOps.some((op) => op.syncStatus === 'failed') ||
    userPhotos.some((ph) => ph.status === 'failed');

  if (!isOnline) {
    return { state: 'offline', pendingCount, conflictCount };
  }
  if (isSyncing) {
    return { state: 'syncing', pendingCount, conflictCount };
  }
  if (hasFailures) {
    return { state: 'sync_failed', pendingCount, conflictCount };
  }
  if (pendingCount > 0) {
    return { state: 'waiting_to_sync', pendingCount, conflictCount };
  }
  return { state: 'online', pendingCount: 0, conflictCount: 0 };
}

/**
 * Guards against syncing queued operations belonging to a different account after account switching.
 */
export function filterOperationsForActiveAccount<T extends { userId: string }>(
  operations: T[],
  activeUserId: string | null
): T[] {
  if (!activeUserId) return [];
  return operations.filter((op) => op.userId === activeUserId);
}
