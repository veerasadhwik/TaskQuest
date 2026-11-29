import { offlineProofStore, offlineTaskCache } from '../lib/offlineDb';
import { getSupabaseClient } from '../lib/supabaseClient';
import type { Profile, Task, TaskFormValues, UserStats } from '../types/domain';
import { getDateKeyInTimeZone, getTimeKeyInTimeZone } from '../utils/dates';
import {
  buildBackupJson,
  buildOccurrencesCsv,
  validateBackupJson,
  type TaskQuestBackupPayload,
} from '../utils/dataExport';
import { progressService } from './progressService';
import { taskService } from './taskService';

export interface RestoreResult {
  importedCount: number;
  skippedDuplicates: number;
}

export const accountDataService = {
  async exportBackup(userId: string, profile: Profile | null, stats: UserStats | null) {
    const supabase = getSupabaseClient();
    const [{ data: tasks, error: tasksErr }, occurrences, xpTransactions] = await Promise.all([
      supabase.from('tasks').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
      taskService.listOccurrences(userId),
      progressService.getXpHistory(userId, 1000),
    ]);

    if (tasksErr) throw tasksErr;

    const json = buildBackupJson({
      profile,
      stats,
      tasks: (tasks ?? []) as Task[],
      occurrences,
      xpTransactions,
    });
    const csv = buildOccurrencesCsv(occurrences);

    return { json, csv };
  },

  async restoreFromBackupJson(
    userId: string,
    rawJson: string,
    fallbackTimeZone: string
  ): Promise<RestoreResult> {
    const payload: TaskQuestBackupPayload = validateBackupJson(rawJson);
    const supabase = getSupabaseClient();

    const { data: existingTasks, error } = await supabase
      .from('tasks')
      .select('id, title, start_at')
      .eq('user_id', userId);

    if (error) throw error;

    const existingIds = new Set((existingTasks ?? []).map((t) => t.id));
    const existingSignatures = new Set(
      (existingTasks ?? []).map((t) => `${t.title.trim().toLowerCase()}|${t.start_at ?? ''}`)
    );

    let importedCount = 0;
    let skippedDuplicates = 0;

    for (const item of payload.tasks) {
      const signature = `${item.title.trim().toLowerCase()}|${item.start_at ?? ''}`;
      if ((item.id && existingIds.has(item.id)) || existingSignatures.has(signature)) {
        skippedDuplicates += 1;
        continue;
      }

      const tz = item.timezone || fallbackTimeZone;
      const startDate = item.start_at ? new Date(item.start_at) : new Date();
      const values: TaskFormValues = {
        title: item.title.trim(),
        description: item.description ?? '',
        date: getDateKeyInTimeZone(startDate, tz),
        time: getTimeKeyInTimeZone(startDate, tz),
        durationMinutes: item.duration_minutes ?? null,
        priority: item.priority,
        difficulty: item.difficulty,
        requiresProof: Boolean(item.requires_proof),
        remindersEnabled: item.reminders_enabled ?? true,
        recurrenceType: item.recurrence_type ?? 'none',
        recurrenceConfig: item.recurrence_config ?? {},
        endDate: item.end_at ? getDateKeyInTimeZone(new Date(item.end_at), tz) : '',
      };

      await taskService.createTask(userId, values, tz);
      existingSignatures.add(signature);
      importedCount += 1;
    }

    return { importedCount, skippedDuplicates };
  },

  async deleteAccount(userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.functions.invoke('delete-account', {
      body: { confirmation: 'DELETE' },
    });

    if (error) {
      throw new Error(
        error.message ||
          'Account deletion service could not be reached. Ensure the delete-account Edge Function is deployed.'
      );
    }

    if (data && typeof data === 'object' && 'success' in data && !data.success) {
      throw new Error('Account deletion failed on the server.');
    }

    await Promise.all([
      offlineTaskCache.clearCachedViewsForUser(userId).catch(() => {}),
      offlineProofStore.clearForUser(userId).catch(() => {}),
    ]);
  },
};
