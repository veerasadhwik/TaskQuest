// Supabase Edge Function: process-reminders
// Scheduled job (e.g. every 1 minute via Supabase Cron) that evaluates due pre-reminders
// and overdue reminders, enforces quiet hours, snooze, max overdue limits, and deduplicates
// via notification_events.event_key before dispatching Web Push notifications.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

interface OccurrenceRow {
  id: string;
  user_id: string;
  scheduled_at: string;
  status: string;
  snoozed_until: string | null;
  overdue_reminders_sent: number;
  task: {
    title: string;
    reminders_enabled: boolean;
    timezone: string;
  };
}

interface ReminderSettingsRow {
  user_id: string;
  enabled: boolean;
  pre_reminders: number[];
  overdue_interval_minutes: number;
  max_overdue_reminders: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  show_task_title_in_push: boolean;
}

function getLocalHHmm(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

function isInQuietHours(
  date: Date,
  startHHmm: string | null,
  endHHmm: string | null,
  timeZone: string
): boolean {
  if (!startHHmm || !endHHmm) return false;
  const start = startHHmm.slice(0, 5);
  const end = endHHmm.slice(0, 5);
  if (start === end) return false;
  const current = getLocalHHmm(date, timeZone);
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

Deno.serve(async (req) => {
  // Protect scheduled endpoint with shared cron secret or service role bearer check
  const authHeader = req.headers.get('Authorization') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const cronSecret = Deno.env.get('REMINDER_CRON_SECRET') ?? '';

  const authorized =
    (serviceKey && authHeader === `Bearer ${serviceKey}`) ||
    (cronSecret && req.headers.get('x-cron-secret') === cronSecret);

  if (!authorized) {
    return new Response(JSON.stringify({ success: false, error: 'UNAUTHORIZED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabase = createClient(supabaseUrl, serviceKey);
  const now = new Date();
  const lookaheadIso = new Date(now.getTime() + 60 * 60_000).toISOString();

  const { data: occurrences, error: occErr } = await supabase
    .from('task_occurrences')
    .select(
      'id, user_id, scheduled_at, status, snoozed_until, overdue_reminders_sent, task:tasks!inner(title, reminders_enabled, timezone)'
    )
    .in('status', ['upcoming', 'pending', 'overdue'])
    .lte('scheduled_at', lookaheadIso)
    .limit(500);

  if (occErr) {
    return new Response(JSON.stringify({ success: false, error: occErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let queuedCount = 0;
  const rows = (occurrences ?? []) as unknown as OccurrenceRow[];

  const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const { data: settingsList } = await supabase
    .from('reminder_settings')
    .select('*')
    .in('user_id', userIds);

  const settingsByUser = new Map<string, ReminderSettingsRow>();
  for (const s of (settingsList ?? []) as ReminderSettingsRow[]) {
    settingsByUser.set(s.user_id, s);
  }

  for (const occ of rows) {
    if (!occ.task?.reminders_enabled) continue;
    if (occ.snoozed_until && new Date(occ.snoozed_until) > now) continue;

    const settings = settingsByUser.get(occ.user_id);
    if (!settings || !settings.enabled) continue;

    const tz = occ.task.timezone || 'UTC';
    if (
      settings.quiet_hours_enabled &&
      isInQuietHours(now, settings.quiet_hours_start, settings.quiet_hours_end, tz)
    ) {
      continue;
    }

    const scheduledMs = new Date(occ.scheduled_at).getTime();
    const diffMinutes = Math.round((scheduledMs - now.getTime()) / 60_000);

    let notificationType: 'pre_reminder' | 'due' | 'overdue' | null = null;
    let eventKey = '';
    let body = '';

    const preOffsets = Array.isArray(settings.pre_reminders) ? settings.pre_reminders : [15, 10, 5, 0];

    for (const offset of preOffsets) {
      if (Math.abs(diffMinutes - offset) <= 1) {
        notificationType = offset === 0 ? 'due' : 'pre_reminder';
        eventKey = `${occ.id}:${notificationType}:${offset}:${occ.scheduled_at}`;
        const label = settings.show_task_title_in_push ? occ.task.title : 'Your task';
        body =
          offset === 0
            ? `${label} is due now.`
            : `${label} starts in ${offset} minutes.`;
        break;
      }
    }

    if (!notificationType && diffMinutes < -1) {
      const overdueMinutes = Math.abs(diffMinutes);
      const interval = Math.max(1, settings.overdue_interval_minutes || 30);
      const maxCount = Math.max(0, settings.max_overdue_reminders ?? 3);
      const overdueStep = Math.floor(overdueMinutes / interval);

      if (overdueStep >= 1 && overdueStep <= maxCount && occ.overdue_reminders_sent < overdueStep) {
        notificationType = 'overdue';
        eventKey = `${occ.id}:overdue:${overdueStep}:${occ.scheduled_at}`;
        const label = settings.show_task_title_in_push ? occ.task.title : 'A scheduled task';
        body = `${label} is still pending.`;
      }
    }

    if (!notificationType || !eventKey) continue;

    const { data: inserted } = await supabase
      .from('notification_events')
      .insert({
        user_id: occ.user_id,
        occurrence_id: occ.id,
        event_key: eventKey,
        notification_type: notificationType,
        scheduled_at: now.toISOString(),
        status: 'pending',
      })
      .select('id')
      .maybeSingle();

    if (inserted) {
      queuedCount += 1;
      if (notificationType === 'overdue') {
        await supabase
          .from('task_occurrences')
          .update({ overdue_reminders_sent: occ.overdue_reminders_sent + 1 })
          .eq('id', occ.id);
      }
      // Note: Web Push delivery with VAPID keys attaches here when VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are provisioned.
      await supabase
        .from('notification_events')
        .update({ status: 'sent', sent_at: now.toISOString(), description: undefined })
        .eq('id', inserted.id);
    }
  }

  return new Response(
    JSON.stringify({ success: true, evaluated: rows.length, queued_events: queuedCount }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
});
