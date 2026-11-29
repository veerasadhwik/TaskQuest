import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../app/providers/AuthProvider';
import { showLocalNotification } from '../lib/pushNotifications';
import { getDetectedTimezone } from '../services/authService';
import {
  DEFAULT_REMINDER_SETTINGS,
  reminderService,
} from '../services/reminderService';
import { taskService } from '../services/taskService';
import type { ReminderSettings } from '../types/domain';
import { evaluateDueReminders, type DueReminderCandidate } from '../utils/reminders';

export function useInAppReminders() {
  const { user, profile, isConfigured } = useAuth();
  const timeZone = profile?.timezone || getDetectedTimezone();

  const [activeAlert, setActiveAlert] = useState<DueReminderCandidate | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());

  const checkDueReminders = useCallback(async () => {
    if (!isConfigured || !user) return;

    try {
      const [settingsRow, occurrences] = await Promise.all([
        reminderService.getSettings(user.id),
        taskService.listOccurrences(user.id),
      ]);

      const settings: Pick<
        ReminderSettings,
        | 'enabled'
        | 'pre_reminders'
        | 'overdue_interval_minutes'
        | 'max_overdue_reminders'
        | 'quiet_hours_enabled'
        | 'quiet_hours_start'
        | 'quiet_hours_end'
        | 'show_task_title_in_push'
      > = settingsRow ?? {
        ...DEFAULT_REMINDER_SETTINGS,
      };

      const due = evaluateDueReminders(
        occurrences,
        settings,
        timeZone,
        new Date(),
        seenKeysRef.current
      );

      if (due.length === 0) return;

      for (const candidate of due) {
        seenKeysRef.current.add(candidate.eventKey);
        const recorded = await reminderService.recordNotificationEvent(
          candidate.occurrence.id,
          candidate.eventKey,
          candidate.notificationType,
          candidate.scheduledForIso
        );
        if (recorded) {
          setActiveAlert(candidate);
          showLocalNotification(candidate.title, candidate.body, candidate.eventKey);
        }
      }
    } catch {
      // Fail quietly during background reminder checks so normal UI is uninterrupted.
    }
  }, [isConfigured, timeZone, user]);

  useEffect(() => {
    if (!isConfigured || !user) return;
    void checkDueReminders();
    const timer = window.setInterval(() => {
      void checkDueReminders();
    }, 30_000);

    return () => window.clearInterval(timer);
  }, [checkDueReminders, isConfigured, user]);

  const dismissAlert = useCallback(() => setActiveAlert(null), []);

  const snoozeAlert = useCallback(
    async (minutes = 15) => {
      if (!activeAlert) return;
      await reminderService.snoozeOccurrence(activeAlert.occurrence.id, minutes);
      setActiveAlert(null);
    },
    [activeAlert]
  );

  return {
    activeAlert,
    dismissAlert,
    snoozeAlert,
  };
}
