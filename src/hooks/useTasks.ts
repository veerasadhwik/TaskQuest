import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../app/providers/AuthProvider';
import { useOptionalSync } from '../app/providers/SyncProvider';
import { offlineProofStore, offlineTaskCache } from '../lib/offlineDb';
import { getDetectedTimezone } from '../services/authService';
import { proofService } from '../services/proofService';
import { reminderService } from '../services/reminderService';
import { syncService } from '../services/syncService';
import { taskService } from '../services/taskService';
import type {
  RecurringEditScope,
  TaskFormValues,
  TaskOccurrenceWithTask,
} from '../types/domain';
import { sanitizeTimeZone } from '../utils/dates';
import { formatErrorMessage } from '../utils/errors';
import { useOnlineStatus } from './useOnlineStatus';

export function useTasks() {
  const { user, profile, isConfigured, refreshProfile } = useAuth();
  const userId = user?.id ?? null;
  const sync = useOptionalSync();
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const isOnline = useOnlineStatus();
  const timeZone = sanitizeTimeZone(profile?.timezone || getDetectedTimezone());

  const [occurrences, setOccurrences] = useState<TaskOccurrenceWithTask[]>([]);
  const [pendingProofIds, setPendingProofIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refreshPendingProofs = useCallback(async () => {
    if (!userId) {
      setPendingProofIds((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    try {
      const pending = await offlineProofStore.listForUser(userId);
      setPendingProofIds(new Set(pending.map((p) => p.occurrenceId)));
    } catch {
      // Ignore IndexedDB unavailability in restricted modes.
    }
  }, [userId]);

  const loadTasks = useCallback(async () => {
    if (!isConfigured || !userId) {
      setOccurrences((prev) => (prev.length === 0 ? prev : []));
      setPendingProofIds((prev) => (prev.size === 0 ? prev : new Set()));
      setLoading(false);
      return;
    }

    setError(null);

    // Offline-first read: hydrate from IndexedDB cache immediately
    try {
      const cached = await offlineTaskCache.listOccurrencesForUser(userId);
      if (cached.length > 0) {
        setOccurrences(cached);
        setLoading(false);
      }
    } catch {
      // Ignore IndexedDB read errors
    }

    await refreshPendingProofs();

    if (!isOnline) {
      setLoading(false);
      return;
    }

    try {
      await taskService.ensureRollingOccurrences(userId, timeZone);
      const list = await taskService.listOccurrences(userId);
      setOccurrences(list);
      await offlineTaskCache.replaceOccurrencesForUser(userId, list).catch(() => {});
    } catch (err) {
      const cachedFallback = await offlineTaskCache
        .listOccurrencesForUser(userId)
        .catch(() => []);
      if (cachedFallback.length === 0) {
        setError(formatErrorMessage(err, 'Unable to load tasks.'));
      }
    } finally {
      setLoading(false);
    }
  }, [isConfigured, isOnline, refreshPendingProofs, timeZone, userId]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (!isConfigured || !userId || !isOnline) return;

    let cancelled = false;
    const syncWhenOnline = async () => {
      try {
        const result = await syncService.processSyncQueue(userId);
        const photoCount = await proofService.retryPendingUploads(userId);
        if (cancelled) return;
        await syncRef.current?.refreshQueueState();
        if (result.syncedCount > 0 || photoCount > 0) {
          await Promise.all([loadTasks(), refreshProfile()]);
        }
      } catch {
        // Retry automatically on next online event or manual sync
      }
    };

    void syncWhenOnline();
    return () => {
      cancelled = true;
    };
  }, [isConfigured, isOnline, loadTasks, refreshProfile, userId]);

  const createTask = useCallback(
    async (values: TaskFormValues) => {
      if (!user) throw new Error('Authentication required');
      if (!isOnline) {
        await syncService.enqueueCreateTask(user.id, values, timeZone);
        const cached = await offlineTaskCache.listOccurrencesForUser(user.id);
        setOccurrences(cached);
        await syncRef.current?.refreshQueueState();
        return;
      }

      try {
        await taskService.createTask(user.id, values, timeZone);
        await loadTasks();
      } catch {
        await syncService.enqueueCreateTask(user.id, values, timeZone);
        const cached = await offlineTaskCache.listOccurrencesForUser(user.id);
        setOccurrences(cached);
        await syncRef.current?.refreshQueueState();
      }
    },
    [isOnline, loadTasks, timeZone, user]
  );

  const updateTaskOrOccurrence = useCallback(
    async (
      occurrence: TaskOccurrenceWithTask,
      values: TaskFormValues,
      scope: RecurringEditScope
    ) => {
      if (!user) throw new Error('Authentication required');
      if (!isOnline) {
        await syncService.enqueueUpdateTask(user.id, occurrence, values, timeZone);
        const cached = await offlineTaskCache.listOccurrencesForUser(user.id);
        setOccurrences(cached);
        await syncRef.current?.refreshQueueState();
        return;
      }

      await taskService.updateOccurrenceAndTask(user.id, occurrence, values, scope, timeZone);
      await loadTasks();
    },
    [isOnline, loadTasks, timeZone, user]
  );

  const completeOccurrence = useCallback(
    async (occurrence: TaskOccurrenceWithTask) => {
      if (!user) throw new Error('Authentication required');
      if (occurrence.requires_proof) {
        throw new Error('Photo proof required before completion.');
      }

      setBusyId(occurrence.id);
      try {
        if (!isOnline) {
          await syncService.enqueueCompleteOccurrence(user.id, occurrence);
          const cached = await offlineTaskCache.listOccurrencesForUser(user.id);
          setOccurrences(cached);
          await syncRef.current?.refreshQueueState();
          return;
        }

        await taskService.completeOccurrence(occurrence.id);
        await Promise.all([loadTasks(), refreshProfile()]);
      } finally {
        setBusyId(null);
      }
    },
    [isOnline, loadTasks, refreshProfile, user]
  );

  const skipOccurrence = useCallback(
    async (occurrenceId: string) => {
      if (!user) throw new Error('Authentication required');
      setBusyId(occurrenceId);
      try {
        if (!isOnline) {
          const target = occurrences.find((o) => o.id === occurrenceId);
          if (target) {
            await syncService.enqueueSkipOccurrence(user.id, target);
            setOccurrences(await offlineTaskCache.listOccurrencesForUser(user.id));
            await syncRef.current?.refreshQueueState();
          }
          return;
        }

        await taskService.skipOccurrence(occurrenceId);
        await loadTasks();
      } finally {
        setBusyId(null);
      }
    },
    [isOnline, loadTasks, occurrences, user]
  );

  const rescheduleOccurrence = useCallback(
    async (occurrenceId: string, newScheduledAtIso: string) => {
      if (!user) throw new Error('Authentication required');
      setBusyId(occurrenceId);
      try {
        if (!isOnline) {
          const target = occurrences.find((o) => o.id === occurrenceId);
          if (target) {
            await syncService.enqueueRescheduleOccurrence(user.id, target, newScheduledAtIso);
            setOccurrences(await offlineTaskCache.listOccurrencesForUser(user.id));
            await syncRef.current?.refreshQueueState();
          }
          return;
        }

        await taskService.rescheduleOccurrence(occurrenceId, newScheduledAtIso);
        await loadTasks();
      } finally {
        setBusyId(null);
      }
    },
    [isOnline, loadTasks, occurrences, user]
  );

  const duplicateOccurrence = useCallback(
    async (occurrence: TaskOccurrenceWithTask) => {
      if (!user) throw new Error('Authentication required');
      setBusyId(occurrence.id);
      try {
        await taskService.duplicateOccurrenceTask(user.id, occurrence, timeZone);
        await loadTasks();
      } finally {
        setBusyId(null);
      }
    },
    [loadTasks, timeZone, user]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!user) throw new Error('Authentication required');
      setBusyId(taskId);
      try {
        if (!isOnline) {
          await syncService.enqueueDeleteTask(user.id, taskId);
          setOccurrences(await offlineTaskCache.listOccurrencesForUser(user.id));
          await syncRef.current?.refreshQueueState();
          return;
        }

        await taskService.archiveOrDeleteTask(taskId);
        await loadTasks();
      } finally {
        setBusyId(null);
      }
    },
    [isOnline, loadTasks, user]
  );

  const snoozeOccurrence = useCallback(
    async (occurrenceId: string, minutes = 15) => {
      setBusyId(occurrenceId);
      try {
        await reminderService.snoozeOccurrence(occurrenceId, minutes);
        await loadTasks();
      } finally {
        setBusyId(null);
      }
    },
    [loadTasks]
  );

  return {
    occurrences,
    pendingProofIds,
    timeZone,
    loading,
    error,
    busyId,
    reload: loadTasks,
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
  };
}
