import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataPrivacyPanel } from '../../src/features/settings/DataPrivacyPanel';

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

describe('DataPrivacyPanel', () => {
  it('requires typing DELETE to enable permanent account deletion confirmation', async () => {
    const user = userEvent.setup();
    render(<DataPrivacyPanel />);

    expect(screen.getByRole('button', { name: /export backup \(json\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export tasks \(csv\)/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /delete account/i }));

    const confirmBtn = screen.getByRole('button', { name: /permanently delete/i });
    expect(confirmBtn).toBeDisabled();

    await user.type(screen.getByLabelText(/type delete to confirm/i), 'DELETE');
    expect(confirmBtn).toBeEnabled();
  });
});
