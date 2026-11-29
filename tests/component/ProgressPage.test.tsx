import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProgressPage } from '../../src/features/progress/ProgressPage';

vi.mock('../../src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'alex@example.com' },
    session: null,
    profile: { timezone: 'UTC' },
    stats: {
      user_id: 'user-1',
      total_xp: 280,
      current_level: 3,
      current_streak: 4,
      longest_streak: 7,
      completed_tasks: 15,
      last_completion_date: '2026-12-01',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    loading: false,
    isConfigured: false,
    refreshProfile: vi.fn(),
    updateProfile: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../../src/hooks/useTasks', () => ({
  useTasks: () => ({
    occurrences: [],
    timeZone: 'UTC',
  }),
}));

describe('ProgressPage', () => {
  it('displays level, XP, streaks, completed count, weekly section, achievements, and XP history', () => {
    render(<ProgressPage />);

    expect(screen.getByText(/Level 3 · Explorer/i)).toBeInTheDocument();
    expect(screen.getByText('280 XP')).toBeInTheDocument();
    expect(screen.getByText(/170 XP to Level 4/i)).toBeInTheDocument();
    expect(screen.getByText('4 days')).toBeInTheDocument();
    expect(screen.getByText('7 days')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
    expect(screen.getByText(/This Week's Consistency/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Achievements/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Recent XP History/i })).toBeInTheDocument();
  });
});
