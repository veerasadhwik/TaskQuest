import { getSupabaseClient } from '../lib/supabaseClient';
import type { SerializedPushSubscription } from '../lib/pushNotifications';
import type { ReminderSettings } from '../types/domain';
import { DEFAULT_PRE_REMINDERS, normalizePreReminders } from '../utils/reminders';

export interface ReminderSettingsUpdate {
  enabled: boolean;
  pre_reminders: number[];
  overdue_interval_minutes: number;
  max_overdue_reminders: number;
  snooze_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  show_task_title_in_push: boolean;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettingsUpdate = {
  enabled: false,
  pre_reminders: DEFAULT_PRE_REMINDERS,
  overdue_interval_minutes: 30,
  max_overdue_reminders: 3,
  snooze_minutes: 15,
  quiet_hours_enabled: false,
  quiet_hours_start: '22:00',
  quiet_hours_end: '07:00',
  show_task_title_in_push: false,
};

export function validateReminderSettings(
  input: ReminderSettingsUpdate
): ReminderSettingsUpdate {
  const overdueInterval = Math.floor(input.overdue_interval_minutes);
  const maxOverdue = Math.floor(input.max_overdue_reminders);
  const snoozeMinutes = Math.floor(input.snooze_minutes);

  if (!Number.isFinite(overdueInterval) || overdueInterval < 1 || overdueInterval > 1440) {
    throw new Error('Overdue repeat interval must be between 1 and 1440 minutes.');
  }
  if (!Number.isFinite(maxOverdue) || maxOverdue < 0 || maxOverdue > 20) {
    throw new Error('Maximum overdue reminders must be between 0 and 20.');
  }
  if (!Number.isFinite(snoozeMinutes) || snoozeMinutes < 1 || snoozeMinutes > 240) {
    throw new Error('Snooze duration must be between 1 and 240 minutes.');
  }
  if (input.quiet_hours_enabled && (!input.quiet_hours_start || !input.quiet_hours_end)) {
    throw new Error('Please choose both start and end times for quiet hours.');
  }

  return {
    ...input,
    pre_reminders: normalizePreReminders(input.pre_reminders),
    overdue_interval_minutes: overdueInterval,
    max_overdue_reminders: maxOverdue,
    snooze_minutes: snoozeMinutes,
    quiet_hours_start: input.quiet_hours_start || null,
    quiet_hours_end: input.quiet_hours_end || null,
  };
}

export const reminderService = {
  async getSettings(userId: string): Promise<ReminderSettings | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('reminder_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    return data as ReminderSettings | null;
  },

  async updateSettings(
    userId: string,
    updates: ReminderSettingsUpdate
  ): Promise<ReminderSettings> {
    const validated = validateReminderSettings(updates);
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('reminder_settings')
      .upsert(
        {
          user_id: userId,
          ...validated,
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();

    if (error) throw error;
    return data as ReminderSettings;
  },

  async registerSubscription(
    userId: string,
    subscription: SerializedPushSubscription,
    deviceLabel: string
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth_key: subscription.authKey,
        device_label: deviceLabel,
        is_active: true,
      },
      { onConflict: 'user_id,endpoint' }
    );
    if (error) throw error;
  },

  async snoozeOccurrence(occurrenceId: string, snoozeMinutes: number): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('snooze_task_occurrence', {
      p_occurrence_id: occurrenceId,
      p_snooze_minutes: snoozeMinutes,
    });
    if (error) throw error;
  },

  async recordNotificationEvent(
    occurrenceId: string,
    eventKey: string,
    notificationType: 'pre_reminder' | 'due' | 'overdue',
    scheduledAtIso: string
  ): Promise<boolean> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('record_notification_event', {
      p_occurrence_id: occurrenceId,
      p_event_key: eventKey,
      p_notification_type: notificationType,
      p_scheduled_at: scheduledAtIso,
      p_status: 'sent',
    });
    if (error) return false;
    return Boolean(data);
  },
};
