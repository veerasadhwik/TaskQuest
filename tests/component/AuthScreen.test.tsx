import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthScreen } from '../../src/features/auth/AuthScreen';

vi.mock('../../src/app/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: null,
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

describe('AuthScreen', () => {
  it('renders login mode with Google and email options and toggles password visibility', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth?mode=login']}>
        <AuthScreen />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /sign in to taskquest/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeInTheDocument();

    const passwordInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput.type).toBe('text');
  });

  it('shows validation error for invalid email and short password in register mode', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth?mode=register']}>
        <AuthScreen />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/valid email/i);

    await user.clear(screen.getByLabelText(/email address/i));
    await user.type(screen.getByLabelText(/email address/i), 'user@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'short');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 8 characters/i);
  });

  it('switches to password reset mode', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth?mode=login']}>
        <AuthScreen />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /forgot password/i }));
    expect(screen.getByRole('heading', { name: /reset your password/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send reset link/i })).toBeInTheDocument();
  });
});
