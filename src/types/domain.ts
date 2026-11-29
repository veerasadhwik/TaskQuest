export type ThemeMode = 'dark' | 'light';

export type TaskPriority = 'low' | 'medium' | 'high';

export type TaskDifficulty = 'easy' | 'normal' | 'hard' | 'major';

export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';

export type OccurrenceStatus =
  | 'upcoming'
  | 'pending'
  | 'completed'
  | 'overdue'
  | 'awaiting_decision'
  | 'skipped';

export type SyncConnectionState =
  | 'online'
  | 'offline'
  | 'syncing'
  | 'waiting_to_sync'
  | 'sync_failed';

export type RecurringEditScope = 'single' | 'future';

export interface RecurrenceConfig {
  interval?: number;
  /** 0 = Sunday .. 6 = Saturday */
  weekdays?: number[];
  /** 1..31 for monthly recurrence */
  dayOfMonth?: number;
  /** Interval in days for custom recurrence */
  intervalDays?: number;
}

export interface Profile {
  id: string;
  display_name: string;
  email: string;
  avatar_url: string | null;
  timezone: string;
  preferred_language: string;
  theme: ThemeMode;
  rest_days: number[];
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserStats {
  user_id: string;
  total_xp: number;
  current_level: number;
  current_streak: number;
  longest_streak: number;
  completed_tasks: number;
  last_completion_date: string | null;
  updated_at: string;
}

export interface ReminderSettings {
  id: string;
  user_id: string;
  enabled: boolean;
  pre_reminders: number[];
  overdue_interval_minutes: number;
  max_overdue_reminders: number;
  snooze_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  show_task_title_in_push: boolean;
  updated_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  difficulty: TaskDifficulty;
  xp_value: number;
  duration_minutes: number | null;
  requires_proof: boolean;
  reminders_enabled: boolean;
  recurrence_type: RecurrenceType;
  recurrence_config: RecurrenceConfig;
  start_at: string | null;
  end_at: string | null;
  timezone: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskOccurrence {
  id: string;
  task_id: string;
  user_id: string;
  scheduled_at: string;
  due_at: string | null;
  occurrence_key: string;
  status: OccurrenceStatus;
  xp_value: number;
  requires_proof: boolean;
  completed_at: string | null;
  skipped_at: string | null;
  snoozed_until: string | null;
  overdue_reminders_sent: number;
  created_at: string;
  updated_at: string;
}

export interface TaskOccurrenceWithTask extends TaskOccurrence {
  task: Pick<
    Task,
    | 'id'
    | 'title'
    | 'description'
    | 'priority'
    | 'difficulty'
    | 'duration_minutes'
    | 'recurrence_type'
    | 'recurrence_config'
    | 'reminders_enabled'
    | 'end_at'
    | 'timezone'
    | 'is_active'
  >;
}

export interface TaskFormValues {
  title: string;
  description: string;
  date: string; // YYYY-MM-DD in user's timezone
  time: string; // HH:mm in user's timezone
  durationMinutes: number | null;
  priority: TaskPriority;
  difficulty: TaskDifficulty;
  requiresProof: boolean;
  remindersEnabled: boolean;
  recurrenceType: RecurrenceType;
  recurrenceConfig: RecurrenceConfig;
  endDate: string; // YYYY-MM-DD or ''
}

export interface Achievement {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  requirement_type: 'completed_tasks' | 'streak_days' | 'level_reached';
  requirement_value: number;
  xp_reward: number;
  is_active: boolean;
}

export interface UserAchievement {
  id: string;
  user_id: string;
  achievement_id: string;
  reward_transaction_id: string | null;
  unlocked_at: string;
}

export interface XpTransaction {
  id: string;
  user_id: string;
  occurrence_id: string | null;
  source_type: 'task' | 'achievement' | 'adjustment';
  source_id: string | null;
  amount: number;
  transaction_type: 'earned' | 'adjustment';
  idempotency_key: string;
  description: string;
  created_at: string;
}

