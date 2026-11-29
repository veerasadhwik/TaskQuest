import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PhotoProofDialog } from '../../src/features/proof/PhotoProofDialog';
import { proofService } from '../../src/services/proofService';
import type { TaskOccurrenceWithTask } from '../../src/types/domain';

vi.mock('../../src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'alex@example.com' },
    session: null,
    profile: null,
    stats: null,
    loading: false,
    isConfigured: true,
    refreshProfile: vi.fn(),
    updateProfile: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../../src/hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => false,
}));

function makeProofOccurrence(): TaskOccurrenceWithTask {
  return {
    id: 'occ-proof-1',
    task_id: 'task-1',
    user_id: 'user-1',
    scheduled_at: '2026-12-01T12:00:00.000Z',
    due_at: null,
    occurrence_key: '2026-12-01',
    status: 'pending',
    xp_value: 30,
    requires_proof: true,
    completed_at: null,
    skipped_at: null,
    snoozed_until: null,
    overdue_reminders_sent: 0,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    task: {
      id: 'task-1',
      title: 'Gym Workout',
      description: null,
      priority: 'high',
      difficulty: 'hard',
      duration_minutes: 45,
      recurrence_type: 'none',
      recurrence_config: {},
      reminders_enabled: true,
      end_at: null,
      timezone: 'UTC',
      is_active: true,
    },
  };
}

describe('PhotoProofDialog', () => {
  it('renders camera/gallery buttons, offline notice, and queues valid photo offline honestly', async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-1');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const submitSpy = vi
      .spyOn(proofService, 'submitProof')
      .mockResolvedValue({ queuedOffline: true });
    const onCompleted = vi.fn().mockResolvedValue(undefined);

    render(
      <PhotoProofDialog
        occurrence={makeProofOccurrence()}
        onClose={vi.fn()}
        onCompleted={onCompleted}
      />
    );

    expect(screen.getByText(/not automatically verified by AI/i)).toBeInTheDocument();
    expect(screen.getByText(/you are offline/i)).toBeInTheDocument();

    const validPng = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])],
      'gym.png',
      { type: 'image/png' }
    );

    const galleryInput = screen.getByLabelText(/select photo from gallery/i) as HTMLInputElement;
    await user.upload(galleryInput, validPng);

    expect(screen.getByAltText(/selected task proof preview/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /queue photo offline/i }));

    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(onCompleted).toHaveBeenCalledWith(true);
    expect(screen.getByRole('status')).toHaveTextContent(/waiting to sync/i);
  });
});
