import { describe, expect, it } from 'vitest';
import {
  deriveSyncConnectionState,
  filterOperationsForActiveAccount,
} from '../../src/utils/sync';

describe('Offline sync state & account isolation', () => {
  it('derives all five connection states accurately', () => {
    expect(
      deriveSyncConnectionState({
        isOnline: false,
        isSyncing: false,
        pendingOperations: [{ userId: 'u1', syncStatus: 'waiting_to_sync' }],
        pendingPhotos: [],
        activeUserId: 'u1',
      })
    ).toEqual({ state: 'offline', pendingCount: 1, conflictCount: 0 });

    expect(
      deriveSyncConnectionState({
        isOnline: true,
        isSyncing: true,
        pendingOperations: [{ userId: 'u1', syncStatus: 'syncing' }],
        pendingPhotos: [],
        activeUserId: 'u1',
      })
    ).toEqual({ state: 'syncing', pendingCount: 1, conflictCount: 0 });

    expect(
      deriveSyncConnectionState({
        isOnline: true,
        isSyncing: false,
        pendingOperations: [{ userId: 'u1', syncStatus: 'waiting_to_sync' }],
        pendingPhotos: [{ userId: 'u1', status: 'waiting_to_sync' }],
        activeUserId: 'u1',
      })
    ).toEqual({ state: 'waiting_to_sync', pendingCount: 2, conflictCount: 0 });

    expect(
      deriveSyncConnectionState({
        isOnline: true,
        isSyncing: false,
        pendingOperations: [{ userId: 'u1', syncStatus: 'conflict' }],
        pendingPhotos: [],
        activeUserId: 'u1',
      })
    ).toEqual({ state: 'sync_failed', pendingCount: 1, conflictCount: 1 });

    expect(
      deriveSyncConnectionState({
        isOnline: true,
        isSyncing: false,
        pendingOperations: [],
        pendingPhotos: [],
        activeUserId: 'u1',
      })
    ).toEqual({ state: 'online', pendingCount: 0, conflictCount: 0 });
  });

  it('prevents User A pending operations from synchronizing or displaying under User B', () => {
    const queue = [
      { operationId: 'op-a1', userId: 'user-a', syncStatus: 'waiting_to_sync' as const },
      { operationId: 'op-b1', userId: 'user-b', syncStatus: 'waiting_to_sync' as const },
    ];

    const filteredForB = filterOperationsForActiveAccount(queue, 'user-b');
    expect(filteredForB).toHaveLength(1);
    expect(filteredForB[0].operationId).toBe('op-b1');

    const stateForB = deriveSyncConnectionState({
      isOnline: true,
      isSyncing: false,
      pendingOperations: [{ userId: 'user-a', syncStatus: 'failed' }],
      pendingPhotos: [{ userId: 'user-a', status: 'failed' }],
      activeUserId: 'user-b',
    });

    expect(stateForB).toEqual({ state: 'online', pendingCount: 0, conflictCount: 0 });
    expect(filterOperationsForActiveAccount(queue, null)).toEqual([]);
  });
});
