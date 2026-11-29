import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SyncConflictDialog } from '../../src/features/sync/SyncConflictDialog';
import type { PendingOperationRecord } from '../../src/lib/offlineDb';

describe('SyncConflictDialog', () => {
  it('displays local and server versions and invokes explicit user resolution', async () => {
    const user = userEvent.setup();
    const onResolve = vi.fn().mockResolvedValue(undefined);
    const conflictOp: PendingOperationRecord = {
      operationId: 'op-1',
      userId: 'user-1',
      entityType: 'task',
      entityId: 'task-1',
      operationType: 'update',
      baseUpdatedAt: '2026-12-01T08:00:00.000Z',
      syncStatus: 'conflict',
      createdAt: '2026-12-01T09:00:00.000Z',
      payload: { title: 'Local Updated Title' },
      conflictServerData: { title: 'Cloud Updated Title' },
    };

    render(<SyncConflictDialog conflicts={[conflictOp]} onResolve={onResolve} />);

    expect(screen.getByText(/sync conflict detected/i)).toBeInTheDocument();
    expect(screen.getByText('Local Updated Title')).toBeInTheDocument();
    expect(screen.getByText('Cloud Updated Title')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /keep my edit/i }));
    expect(onResolve).toHaveBeenCalledWith(conflictOp, 'keep_mine');

    await user.click(screen.getByRole('button', { name: /use cloud version/i }));
    expect(onResolve).toHaveBeenCalledWith(conflictOp, 'keep_server');
  });
});
