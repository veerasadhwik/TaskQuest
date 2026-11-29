import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../src/components/layout/AppShell';

vi.mock('../../src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'alex@example.com' },
    session: null,
    profile: { display_name: 'Alex', onboarding_completed: true },
    stats: null,
    loading: false,
    isConfigured: true,
    refreshProfile: vi.fn(),
    updateProfile: vi.fn(),
    signOut: vi.fn(),
  }),
}));

describe('AppShell navigation', () => {
  it('renders the four primary navigation sections (Home, Schedule, Progress, Settings)', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<div>Home Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getAllByRole('link', { name: 'Home' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Schedule' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Progress' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Settings' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Home Content')).toBeInTheDocument();
  });
});
