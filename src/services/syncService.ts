import {
  offlineOperationQueue,
  offlineProofStore,
  offlineTaskCache,
  type PendingOperationRecord,
} from '../lib/offlineDb';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import type { TaskFormValues, TaskOccurrenceWithTask } from '../types/domain';
import { getDateKeyInTimeZone, zonedDateTimeToUtc } from '../utils/dates';
import { filterOperationsForActiveAccount } from '../utils/sync';
import { DIFFICULTY_XP } from '../utils/xp';
import { proofService } from './proofService';

export interface SyncRunResult {
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
}

let activeSyncPromise: Promise<SyncRunResult> | null = null;

export const syncService = {
  async enqueueCreateTask(
    userId: string,
    values: TaskFormValues,
    timeZone: string
  ): Promise<TaskOccurrenceWithTask> {
    const taskId = crypto.randomUUID();
    const occurrenceId = crypto.randomUUID();
    const startUtc = zonedDateTimeToUtc(values.date, values.time, timeZone);
    const startAtIso = startUtc.toISOString();
    const endAtIso = values.endDate
      ? zonedDateTimeToUtc(values.endDate, '23:59', timeZone).toISOString()
      : null;
    const dueAtIso =
      values.durationMinutes && values.durationMinutes > 0
        ? new Date(startUtc.getTime() + values.durationMinutes * 60_000).toISOString()
        : null;
    const occurrenceKey = getDateKeyInTimeZone(startUtc, timeZone);
    const nowIso = new Date().toISOString();
    const xpValue = DIFFICULTY_XP[values.difficulty];

    const localOccurrence: TaskOccurrenceWithTask = {
      id: occurrenceId,
      task_id: taskId,
      user_id: userId,
      scheduled_at: startAtIso,
      due_at: dueAtIso,
      occurrence_key: occurrenceKey,
      status: 'pending',
      xp_value: xpValue,
      requires_proof: values.requiresProof,
      completed_at: null,
      skipped_at: null,
      snoozed_until: null,
      overdue_reminders_sent: 0,
      created_at: nowIso,
      updated_at: nowIso,
      task: {
        id: taskId,
        title: values.title.trim(),
        description: values.description.trim() || null,
        priority: values.priority,
        difficulty: values.difficulty,
        duration_minutes: values.durationMinutes,
        recurrence_type: values.recurrenceType,
        recurrence_config: values.recurrenceConfig,
        reminders_enabled: values.remindersEnabled,
        end_at: endAtIso,
        timezone: timeZone,
        is_active: true,
      },
    };

    await offlineTaskCache.upsertOccurrence(userId, localOccurrence);

    await offlineOperationQueue.enqueue({
      operationId: crypto.randomUUID(),
      userId,
      entityType: 'task',
      entityId: taskId,
      operationType: 'create',
      baseUpdatedAt: null,
      syncStatus: 'waiting_to_sync',
      createdAt: nowIso,
      payload: {
        title: values.title.trim(),
        description: values.description.trim() || null,
        priority: values.priority,
        difficulty: values.difficulty,
        duration_minutes: values.durationMinutes,
        requires_proof: values.requiresProof,
        reminders_enabled: values.remindersEnabled,
        recurrence_type: values.recurrenceType,
        recurrence_config: values.recurrenceConfig,
        start_at: startAtIso,
        end_at: endAtIso,
        timezone: timeZone,
        occurrence_id: occurrenceId,
        occurrence_key: occurrenceKey,
      },
    });

    return localOccurrence;
  },

  async enqueueUpdateTask(
    userId: string,
    occurrence: TaskOccurrenceWithTask,
    values: TaskFormValues,
    timeZone: string
  ): Promise<void> {
    const startUtc = zonedDateTimeToUtc(values.date, values.time, timeZone);
    const nowIso = new Date().toISOString();
    const xpValue = DIFFICULTY_XP[values.difficulty];

    const updatedLocal: TaskOccurrenceWithTask = {
      ...occurrence,
      xp_value: xpValue,
      requires_proof: values.requiresProof,
      updated_at: nowIso,
      task: {
        ...occurrence.task,
        title: values.title.trim(),
        description: values.description.trim() || null,
        priority: values.priority,
        difficulty: values.difficulty,
        duration_minutes: values.durationMinutes,
      },
    };

    await offlineTaskCache.upsertOccurrence(userId, updatedLocal);

    await offlineOperationQueue.enqueue({
      operationId: crypto.randomUUID(),
      userId,
      entityType: 'task',
      entityId: occurrence.task_id,
      operationType: 'update',
      baseUpdatedAt: occurrence.updated_at,
      syncStatus: 'waiting_to_sync',
      createdAt: nowIso,
      payload: {
        title: values.title.trim(),
        description: values.description.trim() || null,
        priority: values.priority,
        difficulty: values.difficulty,
        duration_minutes: values.durationMinutes,
        requires_proof: values.requiresProof,
        scheduled_at: startUtc.toISOString(),
      },
    });
  },

  async enqueueCompleteOccurrence(
    userId: string,
    occurrence: TaskOccurrenceWithTask
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    await offlineTaskCache.upsertOccurrence(userId, {
      ...occurrence,
      status: 'completed',
      completed_at: nowIso,
      updated_at: nowIso,
    });

    await offlineOperationQueue.enqueue({
      operationId: crypto.randomUUID(),
      userId,
      entityType: 'occurrence',
      entityId: occurrence.id,
      operationType: 'complete',
      baseUpdatedAt: occurrence.updated_at,
      syncStatus: 'waiting_to_sync',
      createdAt: nowIso,
      payload: {},
    });
  },

  async enqueueSkipOccurrence(
    userId: string,
    occurrence: TaskOccurrenceWithTask
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    await offlineTaskCache.upsertOccurrence(userId, {
      ...occurrence,
      status: 'skipped',
      skipped_at: nowIso,
      updated_at: nowIso,
    });

    await offlineOperationQueue.enqueue({
      operationId: crypto.randomUUID(),
      userId,
      entityType: 'occurrence',
      entityId: occurrence.id,
      operationType: 'skip',
      baseUpdatedAt: occurrence.updated_at,
      syncStatus: 'waiting_to_sync',
      createdAt: nowIso,
      payload: {},
    });
  },

  async enqueueRescheduleOccurrence(
    userId: string,
    occurrence: TaskOccurrenceWithTask,
    newScheduledAtIso: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    await offlineTaskCache.upsertOccurrence(userId, {
      ...occurrence,
      scheduled_at: newScheduledAtIso,
      status: 'pending',
      skipped_at: null,
      updated_at: nowIso,
    });

    await offlineOperationQueue.enqueue({
      operationId: crypto.randomUUID(),
      userId,
      entityType: 'occurrence',
      entityId: occurrence.id,
      operationType: 'reschedule',
      baseUpdatedAt: occurrence.updated_at,
      syncStatus: 'waiting_to_sync',
      createdAt: nowIso,
      payload: { new_scheduled_at: newScheduledAtIso },
    });
  },

  async enqueueDeleteTask(userId: string, taskId: string): Promise<void> {
    await offlineTaskCache.removeByTaskId(userId, taskId);
    await offlineOperationQueue.enqueue({
      operationId: crypto.randomUUID(),
      userId,
      entityType: 'task',
      entityId: taskId,
      operationType: 'delete',
      baseUpdatedAt: null,
      syncStatus: 'waiting_to_sync',
      createdAt: new Date().toISOString(),
      payload: {},
    });
  },

  async getPendingSnapshot(userId: string) {
    const [ops, photos] = await Promise.all([
      offlineOperationQueue.listForUser(userId),
      offlineProofStore.listForUser(userId),
    ]);
    return {
      operations: filterOperationsForActiveAccount(ops, userId),
      photos: filterOperationsForActiveAccount(photos, userId),
    };
  },

  async processSyncQueue(activeUserId: string): Promise<SyncRunResult> {
    if (!isSupabaseConfigured || !activeUserId) {
      return { syncedCount: 0, conflictCount: 0, failedCount: 0 };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { syncedCount: 0, conflictCount: 0, failedCount: 0 };
    }
    if (activeSyncPromise) {
      return activeSyncPromise;
    }

    activeSyncPromise = (async () => {
      const supabase = getSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUserId = sessionData.session?.user?.id ?? null;

      // Critical account-isolation guard: never sync if active session user differs
      if (!sessionUserId || sessionUserId !== activeUserId) {
        return { syncedCount: 0, conflictCount: 0, failedCount: 0 };
      }

      const rawOps = await offlineOperationQueue.listForUser(activeUserId);
      const userOps = filterOperationsForActiveAccount(rawOps, activeUserId);

      let syncedCount = 0;
      let conflictCount = 0;
      let failedCount = 0;

      for (const op of userOps) {
        if (op.syncStatus === 'conflict') {
          conflictCount += 1;
          continue;
        }

        try {
          await offlineOperationQueue.update({ ...op, syncStatus: 'syncing' });
          const { data, error } = await supabase.rpc('sync_single_operation', {
            p_operation_id: op.operationId,
            p_entity_type: op.entityType,
            p_operation_type: op.operationType,
            p_entity_id: op.entityId,
            p_payload: op.payload,
            p_base_updated_at: op.baseUpdatedAt,
          });

          if (error) {
            throw new Error(error.message);
          }

          const result = (data ?? {}) as {
            status?: string;
            server_record?: Record<string, unknown>;
          };

          if (result.status === 'synced' || result.status === 'already_processed' || result.status === 'rejected') {
            await offlineOperationQueue.remove(op.operationId);
            syncedCount += 1;
          } else if (result.status === 'conflict') {
            await offlineOperationQueue.update({
              ...op,
              syncStatus: 'conflict',
              conflictServerData: result.server_record,
            });
            conflictCount += 1;
          }
        } catch (err) {
          await offlineOperationQueue.update({
            ...op,
            syncStatus: 'failed',
            lastError: err instanceof Error ? err.message : 'Sync failed',
          });
          failedCount += 1;
        }
      }

      const photoSynced = await proofService.retryPendingUploads(activeUserId);
      syncedCount += photoSynced;

      await offlineOperationQueue.saveSyncMetadata({
        userId: activeUserId,
        lastSyncedAt: new Date().toISOString(),
        lastError: failedCount > 0 ? 'Some operations could not sync yet.' : null,
      });

      return { syncedCount, conflictCount, failedCount };
    })().finally(() => {
      activeSyncPromise = null;
    });

    return activeSyncPromise;
  },

  async resolveConflict(
    userId: string,
    op: PendingOperationRecord,
    choice: 'keep_mine' | 'keep_server'
  ): Promise<void> {
    if (op.userId !== userId) return;

    if (choice === 'keep_server') {
      await offlineOperationQueue.remove(op.operationId);
      return;
    }

    // Re-queue with baseUpdatedAt = null so user's explicit choice wins cleanly
    await offlineOperationQueue.update({
      ...op,
      baseUpdatedAt: null,
      syncStatus: 'waiting_to_sync',
      conflictServerData: undefined,
    });
    await this.processSyncQueue(userId);
  },
};
