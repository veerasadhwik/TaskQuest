import { getSupabaseClient } from '../lib/supabaseClient';
import type {
  RecurringEditScope,
  Task,
  TaskFormValues,
  TaskOccurrenceWithTask,
} from '../types/domain';
import { getDateKeyInTimeZone, zonedDateTimeToUtc } from '../utils/dates';
import { generateOccurrenceSpecs } from '../utils/recurrence';
import { DIFFICULTY_XP } from '../utils/xp';

function buildStartAndEndIso(values: TaskFormValues, timeZone: string) {
  const startUtc = zonedDateTimeToUtc(values.date, values.time, timeZone);
  const endUtc = values.endDate
    ? zonedDateTimeToUtc(values.endDate, '23:59', timeZone)
    : null;

  return {
    startAtIso: startUtc.toISOString(),
    endAtIso: endUtc ? endUtc.toISOString() : null,
  };
}

export const taskService = {
  async listOccurrences(
    userId: string,
    fromIso?: string,
    toIso?: string
  ): Promise<TaskOccurrenceWithTask[]> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('task_occurrences')
      .select(
        `
        *,
        task:tasks!inner (
          id,
          title,
          description,
          priority,
          difficulty,
          duration_minutes,
          recurrence_type,
          recurrence_config,
          reminders_enabled,
          end_at,
          timezone,
          is_active
        )
      `
      )
      .eq('user_id', userId)
      .order('scheduled_at', { ascending: true });

    if (fromIso) {
      query = query.gte('scheduled_at', fromIso);
    }
    if (toIso) {
      query = query.lte('scheduled_at', toIso);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as unknown as TaskOccurrenceWithTask[];
  },

  async ensureRollingOccurrences(userId: string, defaultTimeZone: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { data: recurringTasks, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true)
      .neq('recurrence_type', 'none');

    if (error) throw error;
    if (!recurringTasks || recurringTasks.length === 0) return;

    const todayKey = getDateKeyInTimeZone(new Date(), defaultTimeZone);
    const rowsToInsert: Array<Record<string, unknown>> = [];

    for (const task of recurringTasks as Task[]) {
      if (!task.start_at || Number.isNaN(Date.parse(task.start_at))) continue;
      const tz = task.timezone || defaultTimeZone;
      const specs = generateOccurrenceSpecs({
        startAtIso: task.start_at,
        endAtIso: task.end_at,
        timeZone: tz,
        recurrenceType: task.recurrence_type,
        recurrenceConfig: task.recurrence_config ?? {},
        durationMinutes: task.duration_minutes,
        windowStartDateKey: todayKey,
        windowDays: 35,
      });

      for (const spec of specs) {
        rowsToInsert.push({
          task_id: task.id,
          user_id: userId,
          scheduled_at: spec.scheduledAt,
          due_at: spec.dueAt,
          occurrence_key: spec.occurrenceKey,
          status: 'pending',
          xp_value: DIFFICULTY_XP[task.difficulty],
          requires_proof: task.requires_proof,
        });
      }
    }

    if (rowsToInsert.length > 0) {
      const { error: upsertError } = await supabase
        .from('task_occurrences')
        .upsert(rowsToInsert, {
          onConflict: 'task_id,occurrence_key',
          ignoreDuplicates: true,
        });
      if (upsertError) throw upsertError;
    }
  },

  async createTask(
    userId: string,
    values: TaskFormValues,
    timeZone: string
  ): Promise<Task> {
    const title = values.title.trim();
    if (!title) {
      throw new Error('Task title is required.');
    }

    const supabase = getSupabaseClient();
    const { startAtIso, endAtIso } = buildStartAndEndIso(values, timeZone);

    const { data: createdTask, error: taskError } = await supabase
      .from('tasks')
      .insert({
        user_id: userId,
        title,
        description: values.description.trim() || null,
        priority: values.priority,
        difficulty: values.difficulty,
        xp_value: DIFFICULTY_XP[values.difficulty],
        duration_minutes: values.durationMinutes,
        requires_proof: values.requiresProof,
        reminders_enabled: values.remindersEnabled,
        recurrence_type: values.recurrenceType,
        recurrence_config: values.recurrenceConfig,
        start_at: startAtIso,
        end_at: endAtIso,
        timezone: timeZone,
        is_active: true,
      })
      .select('*')
      .single();

    if (taskError) throw taskError;

    const task = createdTask as Task;
    const specs = generateOccurrenceSpecs({
      startAtIso,
      endAtIso,
      timeZone,
      recurrenceType: values.recurrenceType,
      recurrenceConfig: values.recurrenceConfig,
      durationMinutes: values.durationMinutes,
    });

    if (specs.length > 0) {
      const occurrencesPayload = specs.map((spec) => ({
        task_id: task.id,
        user_id: userId,
        scheduled_at: spec.scheduledAt,
        due_at: spec.dueAt,
        occurrence_key: spec.occurrenceKey,
        status: 'pending',
        xp_value: task.xp_value,
        requires_proof: task.requires_proof,
      }));

      const { error: occError } = await supabase
        .from('task_occurrences')
        .upsert(occurrencesPayload, {
          onConflict: 'task_id,occurrence_key',
          ignoreDuplicates: true,
        });

      if (occError) throw occError;
    }

    return task;
  },

  async updateOccurrenceAndTask(
    userId: string,
    occurrence: TaskOccurrenceWithTask,
    values: TaskFormValues,
    scope: RecurringEditScope,
    timeZone: string
  ): Promise<void> {
    const title = values.title.trim();
    if (!title) {
      throw new Error('Task title is required.');
    }

    const supabase = getSupabaseClient();
    const { startAtIso, endAtIso } = buildStartAndEndIso(values, timeZone);
    const dueAtIso =
      values.durationMinutes && values.durationMinutes > 0
        ? new Date(new Date(startAtIso).getTime() + values.durationMinutes * 60_000).toISOString()
        : null;

    if (occurrence.task.recurrence_type === 'none' || scope === 'single') {
      if (occurrence.task.recurrence_type === 'none') {
        const { error: taskError } = await supabase
          .from('tasks')
          .update({
            title,
            description: values.description.trim() || null,
            priority: values.priority,
            difficulty: values.difficulty,
            xp_value: DIFFICULTY_XP[values.difficulty],
            duration_minutes: values.durationMinutes,
            requires_proof: values.requiresProof,
            reminders_enabled: values.remindersEnabled,
            recurrence_type: values.recurrenceType,
            recurrence_config: values.recurrenceConfig,
            start_at: startAtIso,
            end_at: endAtIso,
            timezone: timeZone,
          })
          .eq('id', occurrence.task_id)
          .eq('user_id', userId);

        if (taskError) throw taskError;
      }

      const { error: occError } = await supabase
        .from('task_occurrences')
        .update({
          scheduled_at: startAtIso,
          due_at: dueAtIso,
          requires_proof: values.requiresProof,
          xp_value: DIFFICULTY_XP[values.difficulty],
        })
        .eq('id', occurrence.id)
        .eq('user_id', userId);

      if (occError) throw occError;

      // If a non-recurring task was converted to recurring, generate its rolling occurrences
      if (occurrence.task.recurrence_type === 'none' && values.recurrenceType !== 'none') {
        await this.ensureRollingOccurrences(userId, timeZone);
      }
      return;
    }

    // Scope = 'future': update template and regenerate future uncompleted occurrences while preserving completed/skipped history
    const { error: templateError } = await supabase
      .from('tasks')
      .update({
        title,
        description: values.description.trim() || null,
        priority: values.priority,
        difficulty: values.difficulty,
        xp_value: DIFFICULTY_XP[values.difficulty],
        duration_minutes: values.durationMinutes,
        requires_proof: values.requiresProof,
        reminders_enabled: values.remindersEnabled,
        recurrence_type: values.recurrenceType,
        recurrence_config: values.recurrenceConfig,
        start_at: startAtIso,
        end_at: endAtIso,
        timezone: timeZone,
      })
      .eq('id', occurrence.task_id)
      .eq('user_id', userId);

    if (templateError) throw templateError;

    const { error: cleanupError } = await supabase
      .from('task_occurrences')
      .delete()
      .eq('task_id', occurrence.task_id)
      .eq('user_id', userId)
      .gte('scheduled_at', occurrence.scheduled_at)
      .not('status', 'in', '("completed","skipped")');

    if (cleanupError) throw cleanupError;

    const specs = generateOccurrenceSpecs({
      startAtIso,
      endAtIso,
      timeZone,
      recurrenceType: values.recurrenceType,
      recurrenceConfig: values.recurrenceConfig,
      durationMinutes: values.durationMinutes,
    });

    if (specs.length > 0) {
      const payload = specs.map((spec) => ({
        task_id: occurrence.task_id,
        user_id: userId,
        scheduled_at: spec.scheduledAt,
        due_at: spec.dueAt,
        occurrence_key: spec.occurrenceKey,
        status: 'pending',
        xp_value: DIFFICULTY_XP[values.difficulty],
        requires_proof: values.requiresProof,
      }));

      const { error: upsertError } = await supabase
        .from('task_occurrences')
        .upsert(payload, {
          onConflict: 'task_id,occurrence_key',
          ignoreDuplicates: true,
        });
      if (upsertError) throw upsertError;
    }
  },

  async duplicateOccurrenceTask(
    userId: string,
    occurrence: TaskOccurrenceWithTask,
    timeZone: string
  ): Promise<Task> {
    const dateKey = getDateKeyInTimeZone(new Date(occurrence.scheduled_at), timeZone);
    const dt = new Date(occurrence.scheduled_at);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(dt);
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '09';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';

    return this.createTask(
      userId,
      {
        title: `${occurrence.task.title} (Copy)`,
        description: occurrence.task.description ?? '',
        date: dateKey,
        time: `${hour}:${minute}`,
        durationMinutes: occurrence.task.duration_minutes,
        priority: occurrence.task.priority,
        difficulty: occurrence.task.difficulty,
        requiresProof: occurrence.requires_proof,
        remindersEnabled: occurrence.task.reminders_enabled,
        recurrenceType: 'none',
        recurrenceConfig: {},
        endDate: '',
      },
      timeZone
    );
  },

  async completeOccurrence(occurrenceId: string, proofId?: string | null) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('complete_task_occurrence', {
      p_occurrence_id: occurrenceId,
      p_operation_id: crypto.randomUUID(),
      p_proof_id: proofId ?? null,
    });
    if (error) throw error;
    return data;
  },

  async skipOccurrence(occurrenceId: string) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('skip_task_occurrence', {
      p_occurrence_id: occurrenceId,
      p_operation_id: crypto.randomUUID(),
    });
    if (error) throw error;
    return data;
  },

  async rescheduleOccurrence(occurrenceId: string, newScheduledAtIso: string) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('reschedule_task_occurrence', {
      p_occurrence_id: occurrenceId,
      p_new_scheduled_at: newScheduledAtIso,
      p_operation_id: crypto.randomUUID(),
    });
    if (error) throw error;
    return data;
  },

  async archiveOrDeleteTask(taskId: string) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('archive_task_preserving_history', {
      p_task_id: taskId,
    });
    if (error) throw error;
    return data;
  },
};
