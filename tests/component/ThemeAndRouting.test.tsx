import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../../src/app/providers/AuthProvider';
import { ThemeProvider, useTheme } from '../../src/app/providers/ThemeProvider';
import { AppRouter } from '../../src/app/router';

function ThemeProbe() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button type="button" onClick={toggleTheme}>
      theme:{theme}
    </button>
  );
}

describe('ThemeProvider & Protected Routing', () => {
  it('defaults to dark theme and toggles cleanly to light theme', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'theme:dark' })).toBeInTheDocument();

    await user.click(screen.getByRole('button'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(screen.getByRole('button', { name: 'theme:light' })).toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected Home route to WelcomeScreen', async () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/']}>
            <AppRouter />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );

    expect(
      await screen.findByRole('heading', { name: /simple daily tasks, steady progress/i })
    ).toBeInTheDocument();
  });
});
