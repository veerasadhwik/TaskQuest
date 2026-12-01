import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../src/app/providers/ThemeProvider';
import { AppRouter } from '../../src/app/router';

vi.mock('../../src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'alex@example.com' },
    session: null,
    profile: {
      id: 'user-1',
      display_name: 'Alex',
      email: 'alex@example.com',
      avatar_url: null,
      timezone: 'Invalid/Timezone', // Deliberately invalid to verify sanitization
      preferred_language: 'en',
      theme: 'dark',
      rest_days: null as unknown as number[], // Deliberately malformed to verify guard
      onboarding_completed: true,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    stats: {
      user_id: 'user-1',
      total_xp: 120,
      current_level: 2,
      current_streak: 3,
      longest_streak: 5,
      completed_tasks: 6,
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

describe('All primary pages navigation & resilience', () => {
  it('navigates cleanly across Home, Schedule (Daily/Weekly/Monthly), Progress, and Settings', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <AppRouter />
        </MemoryRouter>
      </ThemeProvider>
    );

    // 1. Home
    expect(screen.getByRole('heading', { name: /alex/i })).toBeInTheDocument();

    // 2. Schedule + Weekly & Monthly views
    await user.click(screen.getAllByRole('link', { name: 'Schedule' })[0]);
    expect(screen.getByRole('heading', { name: /^schedule$/i })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /weekly/i }));
    await user.click(screen.getByRole('tab', { name: /monthly/i }));

    // 3. Progress
    await user.click(screen.getAllByRole('link', { name: 'Progress' })[0]);
    expect(screen.getByRole('heading', { name: /^progress$/i })).toBeInTheDocument();
    expect(screen.getByText('120 XP')).toBeInTheDocument();

    // 4. Settings (even with malformed rest_days / timezone)
    await user.click(screen.getAllByRole('link', { name: 'Settings' })[0]);
    expect(screen.getByRole('heading', { name: /^settings$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /planned rest days/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /reminders & notifications/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /data & privacy/i })).toBeInTheDocument();
  });
});
