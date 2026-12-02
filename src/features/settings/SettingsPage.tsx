import { useEffect, useState, type FormEvent } from 'react';
import { CalendarOff, LogOut, Moon, Sun, User } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useTheme } from '../../app/providers/ThemeProvider';
import { getDetectedTimezone } from '../../services/authService';
import { progressService } from '../../services/progressService';
import { sanitizeTimeZone } from '../../utils/dates';
import { formatErrorMessage } from '../../utils/errors';
import { ReminderSettingsPanel } from '../reminders/ReminderSettingsPanel';
import { DataPrivacyPanel } from './DataPrivacyPanel';

const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

export function SettingsPage() {
  const { user, profile, isConfigured, updateProfile, refreshProfile, signOut } = useAuth();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [timezone, setTimezone] = useState(
    sanitizeTimeZone(profile?.timezone ?? getDetectedTimezone())
  );
  const [restDays, setRestDays] = useState<number[]>(
    Array.isArray(profile?.rest_days) ? profile.rest_days : []
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const profileDisplayName = profile?.display_name ?? '';
  const profileTimezone = profile?.timezone ?? '';
  const profileRestDaysKey = Array.isArray(profile?.rest_days)
    ? profile.rest_days.join(',')
    : '';

  useEffect(() => {
    if (!profile?.id) return;
    setDisplayName(profileDisplayName);
    setTimezone(sanitizeTimeZone(profileTimezone || getDetectedTimezone()));
    setRestDays(
      profileRestDaysKey
        ? profileRestDaysKey.split(',').map(Number).filter(Number.isInteger)
        : []
    );
  }, [profile?.id, profileDisplayName, profileTimezone, profileRestDaysKey]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!isConfigured || !user) {
      setError('Sign in with a configured Supabase project to save profile changes.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        display_name: displayName.trim() || 'TaskQuest User',
        timezone: timezone.trim() || 'UTC',
        theme,
      });
      setMessage('Preferences saved.');
    } catch (err) {
      setError(formatErrorMessage(err, 'Unable to save settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleThemeChange = async (nextTheme: 'dark' | 'light') => {
    setTheme(nextTheme);
    if (isConfigured && user) {
      try {
        await updateProfile({ theme: nextTheme });
      } catch {
        // Local theme still applies even when offline.
      }
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Manage your account, appearance, reminders, and privacy.
        </p>
      </div>

      {message && (
        <div
          role="status"
          className="rounded-xl border border-accent-green/30 bg-accent-green-muted px-4 py-3 text-sm text-accent-green"
        >
          {message}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {error}
        </div>
      )}

      {/* Account & Preferences */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <User className="h-4 w-4 text-accent-purple" aria-hidden="true" />
          <h2 className="text-base font-semibold">Account & Profile</h2>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Email</label>
            <p className="rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2.5 text-sm text-text-secondary">
              {user?.email ?? 'Not signed in'}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-display-name" className="mb-1.5 block text-sm font-medium">
                Display name
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="TaskQuest User"
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="settings-timezone" className="mb-1.5 block text-sm font-medium">
                Time zone
              </label>
              <input
                id="settings-timezone"
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-accent-purple px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </section>

      {/* Theme */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <h2 className="text-base font-semibold">Theme</h2>
        <p className="mt-1 text-sm text-text-secondary">
          Hybrid dark mode is enabled by default for comfortable daily focus.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-sm">
          <button
            type="button"
            onClick={() => void handleThemeChange('dark')}
            className={[
              'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors',
              theme === 'dark'
                ? 'border-accent-purple bg-accent-purple/15 text-accent-purple'
                : 'border-border-subtle bg-bg-base text-text-secondary hover:text-text-primary',
            ].join(' ')}
          >
            <Moon className="h-4 w-4" aria-hidden="true" />
            <span>Dark</span>
          </button>

          <button
            type="button"
            onClick={() => void handleThemeChange('light')}
            className={[
              'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors',
              theme === 'light'
                ? 'border-accent-purple bg-accent-purple/15 text-accent-purple'
                : 'border-border-subtle bg-bg-base text-text-secondary hover:text-text-primary',
            ].join(' ')}
          >
            <Sun className="h-4 w-4" aria-hidden="true" />
            <span>Light</span>
          </button>
        </div>
      </section>

      {/* Planned Rest Days */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <CalendarOff className="h-4 w-4 text-accent-green" aria-hidden="true" />
          <h2 className="text-base font-semibold">Planned Rest Days</h2>
        </div>
        <p className="mt-1 text-sm text-text-secondary">
          Choose rest days that will never break your consistency streak.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {WEEKDAY_OPTIONS.map((day) => {
            const active = restDays.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                onClick={async () => {
                  const next = active
                    ? restDays.filter((d) => d !== day.value)
                    : [...restDays, day.value];
                  setRestDays(next);
                  if (isConfigured && user) {
                    try {
                      await progressService.updateRestDays(user.id, next);
                      await refreshProfile();
                    } catch {
                      setError('Unable to save rest days.');
                    }
                  }
                }}
                className={[
                  'min-h-[40px] rounded-xl border px-3.5 text-sm font-medium transition-colors',
                  active
                    ? 'border-accent-green bg-accent-green-muted text-accent-green'
                    : 'border-border-subtle bg-bg-base text-text-secondary hover:text-text-primary',
                ].join(' ')}
              >
                {day.label}
              </button>
            );
          })}
        </div>
      </section>

      <ReminderSettingsPanel />

      <DataPrivacyPanel />

      {/* Sign out */}
      <section className="flex items-center justify-between rounded-2xl border border-border-subtle bg-bg-surface p-5">
        <div>
          <p className="text-sm font-medium">Session</p>
          <p className="text-xs text-text-muted">TaskQuest v1.0.0</p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:border-red-500/40 hover:text-red-300"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </section>
    </div>
  );
}
