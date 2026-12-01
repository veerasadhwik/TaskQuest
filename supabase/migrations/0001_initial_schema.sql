-- TaskQuest Initial Schema Migration (Phase 1)
-- Enforces user data isolation via Row Level Security (RLS),
-- server-derived XP values, idempotency constraints, and private photo storage.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper trigger function to maintain updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Helper function to derive canonical XP from difficulty
CREATE OR REPLACE FUNCTION public.xp_for_difficulty(p_difficulty TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_difficulty
    WHEN 'easy' THEN 10
    WHEN 'normal' THEN 20
    WHEN 'hard' THEN 30
    WHEN 'major' THEN 50
    ELSE 20
  END;
$$;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  preferred_language TEXT NOT NULL DEFAULT 'en',
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  rest_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. tasks
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0 AND char_length(title) <= 200),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 2000),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  difficulty TEXT NOT NULL DEFAULT 'normal' CHECK (difficulty IN ('easy', 'normal', 'hard', 'major')),
  xp_value INTEGER NOT NULL DEFAULT 20 CHECK (xp_value > 0),
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes <= 1440)),
  requires_proof BOOLEAN NOT NULL DEFAULT FALSE,
  reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  recurrence_type TEXT NOT NULL DEFAULT 'none' CHECK (recurrence_type IN ('none', 'daily', 'weekly', 'monthly', 'custom')),
  recurrence_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE OR REPLACE FUNCTION public.enforce_task_xp_value()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.xp_value = public.xp_for_difficulty(NEW.difficulty);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_xp_value ON public.tasks;
CREATE TRIGGER trg_tasks_xp_value
  BEFORE INSERT OR UPDATE OF difficulty ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.enforce_task_xp_value();

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. task_occurrences
CREATE TABLE IF NOT EXISTS public.task_occurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  due_at TIMESTAMPTZ,
  occurrence_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('upcoming', 'pending', 'completed', 'overdue', 'awaiting_decision', 'skipped')
  ),
  xp_value INTEGER NOT NULL DEFAULT 20 CHECK (xp_value > 0),
  requires_proof BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  skipped_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_task_occurrence_key UNIQUE (task_id, occurrence_key)
);

DROP TRIGGER IF EXISTS trg_task_occurrences_updated_at ON public.task_occurrences;
CREATE TRIGGER trg_task_occurrences_updated_at
  BEFORE UPDATE ON public.task_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. photo_proofs
CREATE TABLE IF NOT EXISTS public.photo_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  occurrence_id UUID NOT NULL REFERENCES public.task_occurrences(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size BIGINT NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  upload_status TEXT NOT NULL DEFAULT 'pending' CHECK (upload_status IN ('pending', 'uploaded', 'failed')),
  uploaded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 5. task_completions
CREATE TABLE IF NOT EXISTS public.task_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id UUID NOT NULL UNIQUE REFERENCES public.task_occurrences(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  completion_type TEXT NOT NULL DEFAULT 'normal' CHECK (completion_type IN ('normal', 'proof')),
  proof_required BOOLEAN NOT NULL DEFAULT FALSE,
  proof_id UUID REFERENCES public.photo_proofs(id) ON DELETE SET NULL,
  xp_awarded INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 6. reminder_settings
CREATE TABLE IF NOT EXISTS public.reminder_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  pre_reminders JSONB NOT NULL DEFAULT '[15, 10, 5, 0]'::jsonb,
  overdue_interval_minutes INTEGER NOT NULL DEFAULT 30 CHECK (overdue_interval_minutes > 0 AND overdue_interval_minutes <= 1440),
  max_overdue_reminders INTEGER NOT NULL DEFAULT 3 CHECK (max_overdue_reminders >= 0 AND max_overdue_reminders <= 20),
  snooze_minutes INTEGER NOT NULL DEFAULT 15 CHECK (snooze_minutes > 0 AND snooze_minutes <= 240),
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_start TIME,
  quiet_hours_end TIME,
  show_task_title_in_push BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_reminder_settings_updated_at ON public.reminder_settings;
CREATE TRIGGER trg_reminder_settings_updated_at
  BEFORE UPDATE ON public.reminder_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. push_subscriptions
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  device_label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_user_push_endpoint UNIQUE (user_id, endpoint)
);

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. notification_events
CREATE TABLE IF NOT EXISTS public.notification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  occurrence_id UUID NOT NULL REFERENCES public.task_occurrences(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL UNIQUE,
  notification_type TEXT NOT NULL CHECK (
    notification_type IN ('pre_reminder', 'due', 'overdue', 'missed_summary')
  ),
  scheduled_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'suppressed', 'failed')),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 9. xp_transactions
CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  occurrence_id UUID REFERENCES public.task_occurrences(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('task', 'achievement', 'adjustment')),
  source_id UUID,
  amount INTEGER NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('earned', 'adjustment')),
  idempotency_key TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_earned_xp_positive CHECK (
    transaction_type <> 'earned' OR amount > 0
  )
);

-- 10. user_stats
CREATE TABLE IF NOT EXISTS public.user_stats (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_xp BIGINT NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  current_level INTEGER NOT NULL DEFAULT 1 CHECK (current_level >= 1),
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  completed_tasks INTEGER NOT NULL DEFAULT 0 CHECK (completed_tasks >= 0),
  last_completion_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_user_stats_updated_at ON public.user_stats;
CREATE TRIGGER trg_user_stats_updated_at
  BEFORE UPDATE ON public.user_stats
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. achievements & user_achievements
CREATE TABLE IF NOT EXISTS public.achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'award',
  requirement_type TEXT NOT NULL CHECK (
    requirement_type IN ('completed_tasks', 'streak_days', 'level_reached')
  ),
  requirement_value INTEGER NOT NULL CHECK (requirement_value > 0),
  xp_reward INTEGER NOT NULL DEFAULT 0 CHECK (xp_reward >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  achievement_id UUID NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  reward_transaction_id UUID REFERENCES public.xp_transactions(id) ON DELETE SET NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_user_achievement UNIQUE (user_id, achievement_id)
);

-- 12. sync_operations_log
CREATE TABLE IF NOT EXISTS public.sync_operations_log (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation_id UUID NOT NULL,
  entity_type TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  status TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, operation_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_tasks_user_active ON public.tasks (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_occurrences_user_scheduled ON public.task_occurrences (user_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_occurrences_task_scheduled ON public.task_occurrences (task_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_occurrences_user_status ON public.task_occurrences (user_id, status);
CREATE INDEX IF NOT EXISTS idx_completions_user_completed ON public.task_completions (user_id, completed_at);
CREATE INDEX IF NOT EXISTS idx_proofs_user_occurrence ON public.photo_proofs (user_id, occurrence_id);
CREATE INDEX IF NOT EXISTS idx_xp_user_created ON public.xp_transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_user_active ON public.push_subscriptions (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_notif_user_scheduled ON public.notification_events (user_id, scheduled_at);

-- Seed initial achievements
INSERT INTO public.achievements (code, name, description, icon, requirement_type, requirement_value, xp_reward)
VALUES
  ('first_step', 'First Step', 'Complete your first task.', 'check-circle', 'completed_tasks', 1, 20),
  ('getting_started', 'Getting Started', 'Complete 10 tasks.', 'sparkles', 'completed_tasks', 10, 30),
  ('productive_mind', 'Productive Mind', 'Complete 25 tasks.', 'target', 'completed_tasks', 25, 50),
  ('task_master', 'Task Master', 'Complete 50 tasks.', 'medal', 'completed_tasks', 50, 75),
  ('century_club', 'Century Club', 'Complete 100 tasks.', 'trophy', 'completed_tasks', 100, 100),
  ('three_day_run', 'Three-Day Run', 'Maintain a 3-day consistency streak.', 'flame', 'streak_days', 3, 20),
  ('week_warrior', 'Week Warrior', 'Maintain a 7-day consistency streak.', 'flame', 'streak_days', 7, 50),
  ('monthly_momentum', 'Monthly Momentum', 'Maintain a 30-day consistency streak.', 'crown', 'streak_days', 30, 150),
  ('rising_star', 'Rising Star', 'Reach Level 5.', 'star', 'level_reached', 5, 0),
  ('legend_status', 'Legend Status', 'Reach Level 10.', 'shield', 'level_reached', 10, 0)
ON CONFLICT (code) DO NOTHING;

-- Bootstrap profile, reminder_settings, and user_stats on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display_name TEXT;
BEGIN
  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'TaskQuest User'
  );

  INSERT INTO public.profiles (id, display_name, email, avatar_url)
  VALUES (
    NEW.id,
    v_display_name,
    COALESCE(NEW.email, ''),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.reminder_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_stats (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Idempotent bootstrap RPC for authenticated clients
CREATE OR REPLACE FUNCTION public.ensure_user_bootstrap()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.profiles (id, display_name, email)
  VALUES (v_uid, COALESCE(NULLIF(split_part(COALESCE(v_email, ''), '@', 1), ''), 'TaskQuest User'), COALESCE(v_email, ''))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.reminder_settings (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_stats (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;

-- Enable Row Level Security on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photo_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations_log ENABLE ROW LEVEL SECURITY;

-- RLS Policies: profiles
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- RLS Policies: tasks
DROP POLICY IF EXISTS "tasks_select_own" ON public.tasks;
CREATE POLICY "tasks_select_own" ON public.tasks
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "tasks_insert_own" ON public.tasks;
CREATE POLICY "tasks_insert_own" ON public.tasks
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "tasks_update_own" ON public.tasks;
CREATE POLICY "tasks_update_own" ON public.tasks
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "tasks_delete_own" ON public.tasks;
CREATE POLICY "tasks_delete_own" ON public.tasks
  FOR DELETE USING (auth.uid() = user_id);

-- RLS Policies: task_occurrences
DROP POLICY IF EXISTS "occurrences_select_own" ON public.task_occurrences;
CREATE POLICY "occurrences_select_own" ON public.task_occurrences
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "occurrences_insert_own" ON public.task_occurrences;
CREATE POLICY "occurrences_insert_own" ON public.task_occurrences
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "occurrences_update_own" ON public.task_occurrences;
CREATE POLICY "occurrences_update_own" ON public.task_occurrences
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "occurrences_delete_own" ON public.task_occurrences;
CREATE POLICY "occurrences_delete_own" ON public.task_occurrences
  FOR DELETE USING (auth.uid() = user_id);

-- RLS Policies: photo_proofs
DROP POLICY IF EXISTS "proofs_select_own" ON public.photo_proofs;
CREATE POLICY "proofs_select_own" ON public.photo_proofs
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "proofs_insert_own" ON public.photo_proofs;
CREATE POLICY "proofs_insert_own" ON public.photo_proofs
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "proofs_update_own" ON public.photo_proofs;
CREATE POLICY "proofs_update_own" ON public.photo_proofs
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "proofs_delete_own" ON public.photo_proofs;
CREATE POLICY "proofs_delete_own" ON public.photo_proofs
  FOR DELETE USING (auth.uid() = user_id);

-- RLS Policies: reminder_settings
DROP POLICY IF EXISTS "reminder_settings_select_own" ON public.reminder_settings;
CREATE POLICY "reminder_settings_select_own" ON public.reminder_settings
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "reminder_settings_insert_own" ON public.reminder_settings;
CREATE POLICY "reminder_settings_insert_own" ON public.reminder_settings
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "reminder_settings_update_own" ON public.reminder_settings;
CREATE POLICY "reminder_settings_update_own" ON public.reminder_settings
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- RLS Policies: push_subscriptions
DROP POLICY IF EXISTS "push_subs_select_own" ON public.push_subscriptions;
CREATE POLICY "push_subs_select_own" ON public.push_subscriptions
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "push_subs_insert_own" ON public.push_subscriptions;
CREATE POLICY "push_subs_insert_own" ON public.push_subscriptions
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "push_subs_update_own" ON public.push_subscriptions;
CREATE POLICY "push_subs_update_own" ON public.push_subscriptions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "push_subs_delete_own" ON public.push_subscriptions;
CREATE POLICY "push_subs_delete_own" ON public.push_subscriptions
  FOR DELETE USING (auth.uid() = user_id);

-- RLS Policies: read-only user tables (mutations performed via protected backend RPCs/Edge Functions)
DROP POLICY IF EXISTS "completions_select_own" ON public.task_completions;
CREATE POLICY "completions_select_own" ON public.task_completions
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "notif_events_select_own" ON public.notification_events;
CREATE POLICY "notif_events_select_own" ON public.notification_events
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "xp_tx_select_own" ON public.xp_transactions;
CREATE POLICY "xp_tx_select_own" ON public.xp_transactions
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "user_stats_select_own" ON public.user_stats;
CREATE POLICY "user_stats_select_own" ON public.user_stats
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "user_achievements_select_own" ON public.user_achievements;
CREATE POLICY "user_achievements_select_own" ON public.user_achievements
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "sync_log_select_own" ON public.sync_operations_log;
CREATE POLICY "sync_log_select_own" ON public.sync_operations_log
  FOR SELECT USING (auth.uid() = user_id);

-- RLS Policies: achievements (authenticated users can read active catalog)
DROP POLICY IF EXISTS "achievements_select_active" ON public.achievements;
CREATE POLICY "achievements_select_active" ON public.achievements
  FOR SELECT TO authenticated USING (is_active = TRUE);

-- Private Storage bucket for photo proofs (10 MB limit, images only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'photo-proofs',
  'photo-proofs',
  FALSE,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "photo_proofs_storage_select_own" ON storage.objects;
CREATE POLICY "photo_proofs_storage_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'photo-proofs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "photo_proofs_storage_insert_own" ON storage.objects;
CREATE POLICY "photo_proofs_storage_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'photo-proofs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "photo_proofs_storage_delete_own" ON storage.objects;
CREATE POLICY "photo_proofs_storage_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'photo-proofs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
