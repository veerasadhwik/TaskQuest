import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useTheme } from '../../app/providers/ThemeProvider';
import { BrandMark } from '../../components/common/BrandMark';
import { getDetectedTimezone } from '../../services/authService';
import type { ThemeMode } from '../../types/domain';
import { formatErrorMessage } from '../../utils/errors';

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function ProfileSetupScreen() {
  const { profile, user, updateProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const detectedTz = getDetectedTimezone();
  const timezoneOptions = COMMON_TIMEZONES.includes(detectedTz)
    ? COMMON_TIMEZONES
    : [detectedTz, ...COMMON_TIMEZONES];

  const [displayName, setDisplayName] = useState(
    profile?.display_name || user?.email?.split('@')[0] || ''
  );
  const [timezone, setTimezone] = useState(profile?.timezone || detectedTz);
  const [selectedTheme, setSelectedTheme] = useState<ThemeMode>(profile?.theme || theme);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleThemePick = (nextTheme: ThemeMode) => {
    setSelectedTheme(nextTheme);
    setTheme(nextTheme);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await updateProfile({
        display_name: displayName.trim() || 'TaskQuest User',
        timezone,
        theme: selectedTheme,
        onboarding_completed: true,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(formatErrorMessage(err, 'Could not save profile setup.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-bg-base px-4 py-8 text-text-primary">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <BrandMark size={36} />
          <div>
            <h1 className="text-xl font-bold tracking-tight">Quick Profile Setup</h1>
            <p className="text-xs text-text-secondary">
              Just the essentials so your schedule and streaks match your local day.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="setup-name" className="mb-1.5 block text-sm font-medium">
              What should we call you?
            </label>
            <input
              id="setup-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="setup-timezone" className="mb-1.5 block text-sm font-medium">
              Time zone
            </label>
            <select
              id="setup-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium">Appearance</span>
            <div className="grid grid-cols-2 gap-3">
              {(['dark', 'light'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleThemePick(option)}
                  className={[
                    'min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium capitalize transition-colors',
                    selectedTheme === option
                      ? 'border-accent-purple bg-accent-purple/15 text-accent-purple'
                      : 'border-border-subtle bg-bg-base text-text-secondary hover:text-text-primary',
                  ].join(' ')}
                >
                  {option} theme
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent-purple px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>Continue to Home</span>
          </button>
        </form>
      </div>
    </div>
  );
}
