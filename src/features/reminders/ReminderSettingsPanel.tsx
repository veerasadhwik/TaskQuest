import { useEffect, useState, type FormEvent } from 'react';
import { Bell, BellOff, Info, Loader2, Plus, X } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import {
  getNotificationPermission,
  requestPermissionAndSubscribe,
} from '../../lib/pushNotifications';
import {
  DEFAULT_REMINDER_SETTINGS,
  reminderService,
  type ReminderSettingsUpdate,
} from '../../services/reminderService';
import { formatErrorMessage } from '../../utils/errors';
import { normalizePreReminders } from '../../utils/reminders';

export function ReminderSettingsPanel() {
  const { user, isConfigured } = useAuth();
  const [settings, setSettings] = useState<ReminderSettingsUpdate>(DEFAULT_REMINDER_SETTINGS);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [customOffset, setCustomOffset] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isConfigured || !userId) {
      setLoading(false);
      return;
    }

    reminderService
      .getSettings(userId)
      .then((row) => {
        if (row) {
          setSettings({
            enabled: row.enabled,
            pre_reminders: Array.isArray(row.pre_reminders)
              ? normalizePreReminders(row.pre_reminders)
              : DEFAULT_REMINDER_SETTINGS.pre_reminders,
            overdue_interval_minutes: row.overdue_interval_minutes,
            max_overdue_reminders: row.max_overdue_reminders,
            snooze_minutes: row.snooze_minutes,
            quiet_hours_enabled: row.quiet_hours_enabled,
            quiet_hours_start: row.quiet_hours_start?.slice(0, 5) ?? '22:00',
            quiet_hours_end: row.quiet_hours_end?.slice(0, 5) ?? '07:00',
            show_task_title_in_push: row.show_task_title_in_push,
          });
        }
      })
      .catch(() => {
        // Keep defaults if settings fetch fails.
      })
      .finally(() => setLoading(false));
  }, [isConfigured, userId]);

  const handleEnableNotifications = async () => {
    setError(null);
    setMessage(null);
    const result = await requestPermissionAndSubscribe();
    setPermission(result.permission);

    if (result.permission === 'granted') {
      setSettings((prev) => ({ ...prev, enabled: true }));
      if (isConfigured && user) {
        if (result.subscription) {
          await reminderService.registerSubscription(
            user.id,
            result.subscription,
            navigator.userAgent.includes('Android') ? 'Android PWA' : 'Desktop Browser'
          );
        }
        await reminderService.updateSettings(user.id, { ...settings, enabled: true });
      }
      setMessage('Reminders enabled for this device.');
    } else if (result.permission === 'denied') {
      setError(
        'Browser notification permission is blocked. You can still use TaskQuest normally, or re-enable notifications in your browser site settings.'
      );
    }
  };

  const addPreReminderOffset = () => {
    const val = Number(customOffset);
    if (!Number.isFinite(val) || val < 0 || val > 1440) return;
    setSettings((prev) => ({
      ...prev,
      pre_reminders: normalizePreReminders([...prev.pre_reminders, val]),
    }));
    setCustomOffset('');
  };

  const removePreReminderOffset = (offset: number) => {
    setSettings((prev) => ({
      ...prev,
      pre_reminders: prev.pre_reminders.filter((o) => o !== offset),
    }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!isConfigured || !user) {
      setError('Sign in with a configured Supabase project to save reminder preferences.');
      return;
    }

    setSaving(true);
    try {
      const saved = await reminderService.updateSettings(user.id, settings);
      setSettings((prev) => ({
        ...prev,
        pre_reminders: saved.pre_reminders,
        overdue_interval_minutes: saved.overdue_interval_minutes,
        max_overdue_reminders: saved.max_overdue_reminders,
        snooze_minutes: saved.snooze_minutes,
      }));
      setMessage('Reminder preferences saved.');
    } catch (err) {
      setError(formatErrorMessage(err, 'Unable to save reminder preferences.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-accent-purple" aria-hidden="true" />
          <h2 className="text-base font-semibold">Reminders &amp; Notifications</h2>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) =>
              setSettings((prev) => ({ ...prev, enabled: e.target.checked }))
            }
            className="h-4 w-4 accent-accent-purple"
          />
          <span>{settings.enabled ? 'Enabled' : 'Paused'}</span>
        </label>
      </div>

      {/* Permission & Honest PWA Explanation */}
      <div className="mb-5 rounded-xl border border-border-subtle bg-bg-base/70 p-4 text-xs leading-relaxed text-text-secondary">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-text-primary">
              Browser notification permission:{' '}
              <span className="capitalize text-accent-purple">{permission}</span>
            </p>
            <p className="mt-1">
              Enable notifications to receive pre-task and due reminders while browsing or via
              supported Web Push.
            </p>
          </div>

          {permission !== 'granted' && permission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleEnableNotifications()}
              className="min-h-[40px] shrink-0 rounded-xl bg-accent-purple px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-purple-hover"
            >
              Enable Notifications
            </button>
          )}
        </div>

        {permission === 'denied' && (
          <p className="mt-2 flex items-start gap-1.5 text-amber-300">
            <BellOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Permission was denied in your browser. To turn push alerts back on, open your browser
              site settings for TaskQuest and allow Notifications.
            </span>
          </p>
        )}

        <p className="mt-2.5 flex items-start gap-1.5 text-text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Browser and PWA notifications are best-effort and cannot guarantee exact alarm delivery
            when the app is closed, offline, or restricted by device battery settings.
          </span>
        </p>
      </div>

      {message && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-accent-green/30 bg-accent-green-muted px-3.5 py-2.5 text-sm text-accent-green"
        >
          {message}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-text-secondary">Loading reminder preferences...</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-5">
          {/* Pre-reminder offsets */}
          <div>
            <span className="mb-2 block text-sm font-medium">Pre-task &amp; due reminders</span>
            <div className="flex flex-wrap gap-2">
              {settings.pre_reminders.map((offset) => (
                <span
                  key={offset}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-base px-3 py-1.5 text-xs font-medium"
                >
                  <span>{offset === 0 ? 'At due time' : `${offset}m before`}</span>
                  <button
                    type="button"
                    onClick={() => removePreReminderOffset(offset)}
                    aria-label={`Remove ${offset} minute reminder`}
                    className="text-text-muted hover:text-text-primary"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={1440}
                value={customOffset}
                onChange={(e) => setCustomOffset(e.target.value)}
                placeholder="Minutes before (e.g. 30)"
                aria-label="Add reminder minutes before task"
                className="min-h-[40px] w-48 rounded-xl border border-border-subtle bg-bg-base px-3 text-xs text-text-primary focus:border-accent-purple focus:outline-none"
              />
              <button
                type="button"
                onClick={addPreReminderOffset}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-border-subtle bg-bg-elevated px-3 text-xs font-medium hover:border-accent-purple"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Overdue & Snooze */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="overdue-interval" className="mb-1 block text-xs font-medium text-text-secondary">
                Overdue repeat (min)
              </label>
              <input
                id="overdue-interval"
                type="number"
                min={1}
                max={1440}
                value={settings.overdue_interval_minutes}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    overdue_interval_minutes: Number(e.target.value) || 30,
                  }))
                }
                className="min-h-[42px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="max-overdue" className="mb-1 block text-xs font-medium text-text-secondary">
                Max overdue alerts
              </label>
              <input
                id="max-overdue"
                type="number"
                min={0}
                max={20}
                value={settings.max_overdue_reminders}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    max_overdue_reminders: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                  }))
                }
                className="min-h-[42px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="snooze-duration" className="mb-1 block text-xs font-medium text-text-secondary">
                Snooze duration (min)
              </label>
              <input
                id="snooze-duration"
                type="number"
                min={1}
                max={240}
                value={settings.snooze_minutes}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    snooze_minutes: Number(e.target.value) || 15,
                  }))
                }
                className="min-h-[42px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
              />
            </div>
          </div>

          {/* Quiet hours */}
          <div className="space-y-3 rounded-xl border border-border-subtle bg-bg-base/50 p-4">
            <div className="flex items-center justify-between">
              <div>
                <label htmlFor="quiet-hours-toggle" className="text-sm font-medium">
                  Quiet hours
                </label>
                <p className="text-xs text-text-muted">
                  Pause reminder notifications during your rest window.
                </p>
              </div>
              <input
                id="quiet-hours-toggle"
                type="checkbox"
                checked={settings.quiet_hours_enabled}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, quiet_hours_enabled: e.target.checked }))
                }
                className="h-5 w-5 accent-accent-purple"
              />
            </div>

            {settings.quiet_hours_enabled && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="quiet-start" className="mb-1 block text-xs text-text-secondary">
                    Start
                  </label>
                  <input
                    id="quiet-start"
                    type="time"
                    value={settings.quiet_hours_start ?? '22:00'}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, quiet_hours_start: e.target.value }))
                    }
                    className="min-h-[40px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="quiet-end" className="mb-1 block text-xs text-text-secondary">
                    End
                  </label>
                  <input
                    id="quiet-end"
                    type="time"
                    value={settings.quiet_hours_end ?? '07:00'}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, quiet_hours_end: e.target.value }))
                    }
                    className="min-h-[40px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-accent-purple focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Privacy toggle */}
          <div className="flex items-center justify-between">
            <div>
              <label htmlFor="push-title-privacy" className="text-sm font-medium">
                Show task titles in notifications
              </label>
              <p className="text-xs text-text-muted">
                Off by default so lock-screen alerts stay generic and private.
              </p>
            </div>
            <input
              id="push-title-privacy"
              type="checkbox"
              checked={settings.show_task_title_in_push}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, show_task_title_in_push: e.target.checked }))
              }
              className="h-5 w-5 accent-accent-purple"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-accent-purple px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{saving ? 'Saving...' : 'Save Reminder Settings'}</span>
          </button>
        </form>
      )}
    </section>
  );
}
