import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReminderSettingsPanel } from '../../src/features/reminders/ReminderSettingsPanel';

vi.mock('../../src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: null,
    session: null,
    profile: null,
    stats: null,
    loading: false,
    isConfigured: false,
    refreshProfile: vi.fn(),
    updateProfile: vi.fn(),
    signOut: vi.fn(),
  }),
}));

describe('ReminderSettingsPanel', () => {
  it('renders default pre-reminders, quiet hours toggle, and honest PWA notification disclaimer', async () => {
    const user = userEvent.setup();
    render(<ReminderSettingsPanel />);

    expect(screen.getByText('15m before')).toBeInTheDocument();
    expect(screen.getByText('10m before')).toBeInTheDocument();
    expect(screen.getByText('5m before')).toBeInTheDocument();
    expect(screen.getByText('At due time')).toBeInTheDocument();
    expect(
      screen.getByText(/cannot guarantee exact alarm delivery/i)
    ).toBeInTheDocument();

    // Add a custom 30m reminder offset
    await user.type(screen.getByLabelText(/add reminder minutes before task/i), '30');
    await user.click(screen.getByRole('button', { name: /^add$/i }));
    expect(screen.getByText('30m before')).toBeInTheDocument();

    // Enable quiet hours reveals start & end inputs
    await user.click(screen.getByLabelText(/quiet hours/i));
    expect(screen.getByLabelText(/^start$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^end$/i)).toBeInTheDocument();
  });
});
