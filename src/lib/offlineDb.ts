import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TaskOccurrenceWithTask, UserStats } from '../types/domain';
import type { AllowedProofMimeType } from '../utils/proofValidation';
import type { PendingSyncStatus } from '../utils/sync';

export interface PendingPhotoUploadRecord {
  id: string;
  userId: string;
  occurrenceId: string;
  fileBlob: Blob;
  fileType: AllowedProofMimeType;
  fileSize: number;
  status: 'waiting_to_sync' | 'uploading' | 'failed';
  lastError?: string;
  createdAt: string;
}

export interface CachedOccurrenceRecord extends TaskOccurrenceWithTask {
  userId: string;
}

export interface PendingOperationRecord {
  operationId: string;
  userId: string;
  entityType: 'task' | 'occurrence';
  entityId: string;
  operationType: 'create' | 'update' | 'complete' | 'skip' | 'reschedule' | 'delete';
  payload: Record<string, unknown>;
  baseUpdatedAt: string | null;
  syncStatus: PendingSyncStatus;
  conflictServerData?: Record<string, unknown>;
  lastError?: string;
  createdAt: string;
}

export interface SyncMetadataRecord {
  userId: string;
  lastSyncedAt: string | null;
  lastError?: string | null;
}

interface TaskQuestOfflineSchema extends DBSchema {
  pending_photo_uploads: {
    key: string;
    value: PendingPhotoUploadRecord;
    indexes: {
      'by-user': string;
      'by-occurrence': string;
    };
  };
  cached_occurrences: {
    key: string;
    value: CachedOccurrenceRecord;
    indexes: {
      'by-user': string;
    };
  };
  cached_stats: {
    key: string;
    value: UserStats;
  };
  pending_operations: {
    key: string;
    value: PendingOperationRecord;
    indexes: {
      'by-user': string;
    };
  };
  sync_metadata: {
    key: string;
    value: SyncMetadataRecord;
  };
}

const DB_NAME = 'taskquest-offline';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<TaskQuestOfflineSchema>> | null = null;

export function getOfflineDb(): Promise<IDBPDatabase<TaskQuestOfflineSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<TaskQuestOfflineSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('pending_photo_uploads')) {
          const store = db.createObjectStore('pending_photo_uploads', { keyPath: 'id' });
          store.createIndex('by-user', 'userId');
          store.createIndex('by-occurrence', 'occurrenceId');
        }
        if (!db.objectStoreNames.contains('cached_occurrences')) {
          const store = db.createObjectStore('cached_occurrences', { keyPath: 'id' });
          store.createIndex('by-user', 'userId');
        }
        if (!db.objectStoreNames.contains('cached_stats')) {
          db.createObjectStore('cached_stats', { keyPath: 'user_id' });
        }
        if (!db.objectStoreNames.contains('pending_operations')) {
          const store = db.createObjectStore('pending_operations', { keyPath: 'operationId' });
          store.createIndex('by-user', 'userId');
        }
        if (!db.objectStoreNames.contains('sync_metadata')) {
          db.createObjectStore('sync_metadata', { keyPath: 'userId' });
        }
      },
    });
  }
  return dbPromise;
}

export const offlineProofStore = {
  async enqueue(record: PendingPhotoUploadRecord): Promise<void> {
    const db = await getOfflineDb();
    await db.put('pending_photo_uploads', record);
  },

  async listForUser(userId: string): Promise<PendingPhotoUploadRecord[]> {
    const db = await getOfflineDb();
    return db.getAllFromIndex('pending_photo_uploads', 'by-user', userId);
  },

  async remove(id: string): Promise<void> {
    const db = await getOfflineDb();
    await db.delete('pending_photo_uploads', id);
  },

  async updateStatus(
    id: string,
    status: PendingPhotoUploadRecord['status'],
    lastError?: string
  ): Promise<void> {
    const db = await getOfflineDb();
    const existing = await db.get('pending_photo_uploads', id);
    if (!existing) return;
    await db.put('pending_photo_uploads', { ...existing, status, lastError });
  },

  async clearForUser(userId: string): Promise<void> {
    const db = await getOfflineDb();
    const records = await db.getAllFromIndex('pending_photo_uploads', 'by-user', userId);
    const tx = db.transaction('pending_photo_uploads', 'readwrite');
    for (const rec of records) {
      await tx.store.delete(rec.id);
    }
    await tx.done;
  },
};

export const offlineTaskCache = {
  async listOccurrencesForUser(userId: string): Promise<TaskOccurrenceWithTask[]> {
    const db = await getOfflineDb();
    const rows = await db.getAllFromIndex('cached_occurrences', 'by-user', userId);
    return rows.sort(
      (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
    );
  },

  async replaceOccurrencesForUser(
    userId: string,
    occurrences: TaskOccurrenceWithTask[]
  ): Promise<void> {
    const db = await getOfflineDb();
    const existing = await db.getAllFromIndex('cached_occurrences', 'by-user', userId);
    const tx = db.transaction('cached_occurrences', 'readwrite');
    for (const row of existing) {
      await tx.store.delete(row.id);
    }
    for (const occ of occurrences) {
      await tx.store.put({ ...occ, userId });
    }
    await tx.done;
  },

  async upsertOccurrence(userId: string, occurrence: TaskOccurrenceWithTask): Promise<void> {
    const db = await getOfflineDb();
    await db.put('cached_occurrences', { ...occurrence, userId });
  },

  async removeByTaskId(userId: string, taskId: string): Promise<void> {
    const db = await getOfflineDb();
    const existing = await db.getAllFromIndex('cached_occurrences', 'by-user', userId);
    const tx = db.transaction('cached_occurrences', 'readwrite');
    for (const row of existing) {
      if (row.task_id === taskId && row.status !== 'completed' && row.status !== 'skipped') {
        await tx.store.delete(row.id);
      }
    }
    await tx.done;
  },

  async clearCachedViewsForUser(userId: string): Promise<void> {
    const db = await getOfflineDb();
    const existing = await db.getAllFromIndex('cached_occurrences', 'by-user', userId);
    const tx = db.transaction(['cached_occurrences', 'cached_stats'], 'readwrite');
    for (const row of existing) {
      await tx.objectStore('cached_occurrences').delete(row.id);
    }
    await tx.objectStore('cached_stats').delete(userId);
    await tx.done;
  },

  async saveStats(stats: UserStats): Promise<void> {
    const db = await getOfflineDb();
    await db.put('cached_stats', stats);
  },

  async getStats(userId: string): Promise<UserStats | null> {
    const db = await getOfflineDb();
    return (await db.get('cached_stats', userId)) ?? null;
  },
};

export const offlineOperationQueue = {
  async enqueue(op: PendingOperationRecord): Promise<void> {
    const db = await getOfflineDb();
    await db.put('pending_operations', op);
  },

  async listForUser(userId: string): Promise<PendingOperationRecord[]> {
    const db = await getOfflineDb();
    const rows = await db.getAllFromIndex('pending_operations', 'by-user', userId);
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async remove(operationId: string): Promise<void> {
    const db = await getOfflineDb();
    await db.delete('pending_operations', operationId);
  },

  async update(op: PendingOperationRecord): Promise<void> {
    const db = await getOfflineDb();
    await db.put('pending_operations', op);
  },

  async saveSyncMetadata(meta: SyncMetadataRecord): Promise<void> {
    const db = await getOfflineDb();
    await db.put('sync_metadata', meta);
  },

  async getSyncMetadata(userId: string): Promise<SyncMetadataRecord | null> {
    const db = await getOfflineDb();
    return (await db.get('sync_metadata', userId)) ?? null;
  },
};
