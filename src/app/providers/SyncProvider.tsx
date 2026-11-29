import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { PendingOperationRecord } from '../../lib/offlineDb';
import { syncService } from '../../services/syncService';
import type { SyncConnectionState } from '../../types/domain';
import { deriveSyncConnectionState } from '../../utils/sync';
import { useAuth } from './AuthProvider';

interface SyncContextValue {
  syncState: SyncConnectionState;
  pendingCount: number;
  conflicts: PendingOperationRecord[];
  refreshQueueState: () => Promise<void>;
  triggerSync: () => Promise<void>;
  resolveConflict: (
    op: PendingOperationRecord,
    choice: 'keep_mine' | 'keep_server'
  ) => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | undefined>(undefined);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { user, isConfigured, refreshProfile } = useAuth();
  const isOnline = useOnlineStatus();

  const [isSyncing, setIsSyncing] = useState(false);
  const [operations, setOperations] = useState<PendingOperationRecord[]>([]);
  const [photosCount, setPhotosCount] = useState(0);
  const [failedPhotoExists, setFailedPhotoExists] = useState(false);

  const refreshQueueState = useCallback(async () => {
    if (!user) {
      setOperations([]);
      setPhotosCount(0);
      setFailedPhotoExists(false);
      return;
    }
    try {
      const snap = await syncService.getPendingSnapshot(user.id);
      setOperations(snap.operations);
      setPhotosCount(snap.photos.length);
      setFailedPhotoExists(snap.photos.some((p) => p.status === 'failed'));
    } catch {
      // Ignore IndexedDB availability issues
    }
  }, [user]);

  const triggerSync = useCallback(async () => {
    if (!user || !isConfigured || !isOnline) {
      await refreshQueueState();
      return;
    }

    setIsSyncing(true);
    try {
      const result = await syncService.processSyncQueue(user.id);
      await refreshQueueState();
      if (result.syncedCount > 0) {
        await refreshProfile();
      }
    } finally {
      setIsSyncing(false);
    }
  }, [isConfigured, isOnline, refreshProfile, refreshQueueState, user]);

  useEffect(() => {
    void refreshQueueState();
  }, [refreshQueueState]);

  useEffect(() => {
    if (isOnline && user && isConfigured) {
      void triggerSync();
    }
  }, [isConfigured, isOnline, triggerSync, user]);

  const resolveConflict = useCallback(
    async (op: PendingOperationRecord, choice: 'keep_mine' | 'keep_server') => {
      if (!user) return;
      setIsSyncing(true);
      try {
        await syncService.resolveConflict(user.id, op, choice);
        await refreshQueueState();
        await refreshProfile();
      } finally {
        setIsSyncing(false);
      }
    },
    [refreshProfile, refreshQueueState, user]
  );

  const { state: syncState, pendingCount } = useMemo(() => {
    const derived = deriveSyncConnectionState({
      isOnline,
      isSyncing,
      pendingOperations: operations,
      pendingPhotos: Array.from({ length: photosCount }, (_, idx) => ({
        userId: user?.id ?? '',
        status: idx === 0 && failedPhotoExists ? 'failed' : 'waiting_to_sync',
      })),
      activeUserId: user?.id ?? null,
    });
    return derived;
  }, [failedPhotoExists, isOnline, isSyncing, operations, photosCount, user?.id]);

  const conflicts = useMemo(
    () => operations.filter((op) => op.syncStatus === 'conflict'),
    [operations]
  );

  const value = useMemo<SyncContextValue>(
    () => ({
      syncState,
      pendingCount,
      conflicts,
      refreshQueueState,
      triggerSync,
      resolveConflict,
    }),
    [conflicts, pendingCount, refreshQueueState, resolveConflict, syncState, triggerSync]
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync must be used inside SyncProvider');
  }
  return ctx;
}

export function useOptionalSync(): SyncContextValue | null {
  return useContext(SyncContext) ?? null;
}
