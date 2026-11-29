import type {
  Profile,
  RecurrenceConfig,
  Task,
  TaskDifficulty,
  TaskOccurrenceWithTask,
  TaskPriority,
  UserStats,
  XpTransaction,
} from '../types/domain';

export interface TaskQuestBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  profile: Partial<Profile> | null;
  stats: Partial<UserStats> | null;
  tasks: Array<{
    id?: string;
    title: string;
    description: string | null;
    priority: TaskPriority;
    difficulty: TaskDifficulty;
    duration_minutes: number | null;
    requires_proof: boolean;
    reminders_enabled: boolean;
    recurrence_type: Task['recurrence_type'];
    recurrence_config: RecurrenceConfig;
    start_at: string | null;
    end_at: string | null;
    timezone: string;
  }>;
  occurrences: Array<{
    id: string;
    task_id: string;
    scheduled_at: string;
    status: string;
    xp_value: number;
    completed_at: string | null;
  }>;
  xpTransactions: XpTransaction[];
}

function escapeCsvCell(raw: unknown): string {
  let str = raw == null ? '' : String(raw);
  // Neutralize spreadsheet formula injection characters
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildOccurrencesCsv(occurrences: TaskOccurrenceWithTask[]): string {
  const headers = [
    'Occurrence ID',
    'Task Title',
    'Description',
    'Priority',
    'Difficulty',
    'XP Value',
    'Status',
    'Scheduled At',
    'Completed At',
    'Recurrence',
  ];

  const rows = occurrences.map((occ) =>
    [
      occ.id,
      occ.task.title,
      occ.task.description ?? '',
      occ.task.priority,
      occ.task.difficulty,
      occ.xp_value,
      occ.status,
      occ.scheduled_at,
      occ.completed_at ?? '',
      occ.task.recurrence_type,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\r\n');
}

export function buildBackupJson(params: {
  profile: Profile | null;
  stats: UserStats | null;
  tasks: Task[];
  occurrences: TaskOccurrenceWithTask[];
  xpTransactions: XpTransaction[];
}): string {
  const payload: TaskQuestBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    profile: params.profile
      ? {
          display_name: params.profile.display_name,
          timezone: params.profile.timezone,
          theme: params.profile.theme,
          rest_days: params.profile.rest_days,
        }
      : null,
    stats: params.stats
      ? {
          total_xp: params.stats.total_xp,
          current_level: params.stats.current_level,
          current_streak: params.stats.current_streak,
          longest_streak: params.stats.longest_streak,
          completed_tasks: params.stats.completed_tasks,
        }
      : null,
    tasks: params.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      priority: t.priority,
      difficulty: t.difficulty,
      duration_minutes: t.duration_minutes,
      requires_proof: t.requires_proof,
      reminders_enabled: t.reminders_enabled,
      recurrence_type: t.recurrence_type,
      recurrence_config: t.recurrence_config,
      start_at: t.start_at,
      end_at: t.end_at,
      timezone: t.timezone,
    })),
    occurrences: params.occurrences.map((o) => ({
      id: o.id,
      task_id: o.task_id,
      scheduled_at: o.scheduled_at,
      status: o.status,
      xp_value: o.xp_value,
      completed_at: o.completed_at,
    })),
    xpTransactions: params.xpTransactions,
  };

  return JSON.stringify(payload, null, 2);
}

const VALID_DIFFICULTIES = new Set<TaskDifficulty>(['easy', 'normal', 'hard', 'major']);
const VALID_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high']);

export function validateBackupJson(rawText: string): TaskQuestBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must be a JSON object.');
  }

  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== 1 || !Array.isArray(record.tasks)) {
    throw new Error('Unsupported or incomplete TaskQuest backup format.');
  }

  for (const item of record.tasks) {
    if (!item || typeof item !== 'object') {
      throw new Error('Backup contains an invalid task entry.');
    }
    const t = item as Record<string, unknown>;
    if (typeof t.title !== 'string' || t.title.trim().length === 0) {
      throw new Error('Backup contains a task missing a valid title.');
    }
    if (typeof t.difficulty !== 'string' || !VALID_DIFFICULTIES.has(t.difficulty as TaskDifficulty)) {
      throw new Error(`Invalid task difficulty in backup for "${t.title}".`);
    }
    if (typeof t.priority !== 'string' || !VALID_PRIORITIES.has(t.priority as TaskPriority)) {
      throw new Error(`Invalid task priority in backup for "${t.title}".`);
    }
  }

  return parsed as TaskQuestBackupPayload;
}
