-- TaskQuest Full Non-Destructive Setup Script (0001-0008)
-- Paste and run this entire script once in Supabase Dashboard -> SQL Editor.
-- Safe to re-run: preserves existing user data, never disables RLS.

-- >>> 0001_initial_schema.sql <<<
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


-- >>> 0002_task_operations.sql <<<
-- TaskQuest Phase 2 Migration: Atomic Task Completion, Skip, Reschedule, and Archive RPCs

-- Helper function to calculate level from cumulative total XP (matches src/utils/xp.ts)
CREATE OR REPLACE FUNCTION public.level_for_xp(p_total_xp BIGINT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_xp BIGINT := GREATEST(0, COALESCE(p_total_xp, 0));
  v_level INTEGER := 1;
  v_next_threshold BIGINT := 100;
  v_thresholds BIGINT[] := ARRAY[0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200];
BEGIN
  FOR i IN 2..10 LOOP
    IF v_xp >= v_thresholds[i] THEN
      v_level := i;
    ELSE
      RETURN v_level;
    END IF;
  END LOOP;

  v_next_threshold := 3200;
  WHILE TRUE LOOP
    v_next_threshold := v_next_threshold + (800 + (v_level - 10) * 100);
    EXIT WHEN v_xp < v_next_threshold;
    v_level := v_level + 1;
  END LOOP;

  RETURN v_level;
END;
$$;

-- Atomic task completion with idempotency and server-side XP validation
CREATE OR REPLACE FUNCTION public.complete_task_occurrence(
  p_occurrence_id UUID,
  p_operation_id UUID DEFAULT NULL,
  p_proof_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_occ public.task_occurrences%ROWTYPE;
  v_task public.tasks%ROWTYPE;
  v_proof_valid BOOLEAN := FALSE;
  v_xp_amount INTEGER;
  v_idempotency_key TEXT;
  v_tx_inserted UUID;
  v_new_total_xp BIGINT;
  v_new_level INTEGER;
  v_completed_count INTEGER;
  v_now TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT * INTO v_occ
  FROM public.task_occurrences
  WHERE id = p_occurrence_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = v_occ.task_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TASK_NOT_FOUND: Parent task not found';
  END IF;

  -- Idempotent return if already completed
  IF v_occ.status = 'completed' THEN
    SELECT total_xp, current_level INTO v_new_total_xp, v_new_level
    FROM public.user_stats
    WHERE user_id = v_uid;

    RETURN jsonb_build_object(
      'success', TRUE,
      'already_completed', TRUE,
      'occurrence_id', v_occ.id,
      'status', 'completed',
      'xp_awarded', 0,
      'total_xp', COALESCE(v_new_total_xp, 0),
      'level', COALESCE(v_new_level, 1)
    );
  END IF;

  IF v_occ.status = 'skipped' THEN
    RAISE EXCEPTION 'INVALID_STATE: Cannot complete a skipped occurrence directly';
  END IF;

  -- Enforce photo proof when required
  IF v_occ.requires_proof THEN
    IF p_proof_id IS NULL THEN
      RAISE EXCEPTION 'PROOF_REQUIRED: Photo proof is required before completing this task';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.photo_proofs
      WHERE id = p_proof_id
        AND user_id = v_uid
        AND occurrence_id = v_occ.id
        AND upload_status = 'uploaded'
    ) INTO v_proof_valid;

    IF NOT v_proof_valid THEN
      RAISE EXCEPTION 'PROOF_NOT_VALID: Valid uploaded photo proof not found';
    END IF;
  END IF;

  v_xp_amount := public.xp_for_difficulty(v_task.difficulty);
  v_idempotency_key := 'task_completion:' || v_occ.id::TEXT;

  UPDATE public.task_occurrences
  SET status = 'completed',
      completed_at = v_now,
      xp_value = v_xp_amount
  WHERE id = v_occ.id;

  INSERT INTO public.task_completions (
    occurrence_id,
    user_id,
    completed_at,
    completion_type,
    proof_required,
    proof_id,
    xp_awarded
  )
  VALUES (
    v_occ.id,
    v_uid,
    v_now,
    CASE WHEN v_occ.requires_proof THEN 'proof' ELSE 'normal' END,
    v_occ.requires_proof,
    p_proof_id,
    v_xp_amount
  )
  ON CONFLICT (occurrence_id) DO NOTHING;

  INSERT INTO public.xp_transactions (
    user_id,
    occurrence_id,
    source_type,
    source_id,
    amount,
    transaction_type,
    idempotency_key,
    description
  )
  VALUES (
    v_uid,
    v_occ.id,
    'task',
    v_occ.id,
    v_xp_amount,
    'earned',
    v_idempotency_key,
    'Completed: ' || v_task.title
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_tx_inserted;

  INSERT INTO public.user_stats (user_id, total_xp, current_level, completed_tasks)
  VALUES (v_uid, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  IF v_tx_inserted IS NOT NULL THEN
    UPDATE public.user_stats
    SET total_xp = total_xp + v_xp_amount,
        completed_tasks = completed_tasks + 1,
        current_level = public.level_for_xp(total_xp + v_xp_amount)
    WHERE user_id = v_uid
    RETURNING total_xp, current_level, completed_tasks
    INTO v_new_total_xp, v_new_level, v_completed_count;
  ELSE
    SELECT total_xp, current_level, completed_tasks
    INTO v_new_total_xp, v_new_level, v_completed_count
    FROM public.user_stats
    WHERE user_id = v_uid;
  END IF;

  IF p_operation_id IS NOT NULL THEN
    INSERT INTO public.sync_operations_log (user_id, operation_id, entity_type, operation_type, status)
    VALUES (v_uid, p_operation_id, 'occurrence', 'complete', 'synced')
    ON CONFLICT (user_id, operation_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'already_completed', FALSE,
    'occurrence_id', v_occ.id,
    'status', 'completed',
    'xp_awarded', CASE WHEN v_tx_inserted IS NOT NULL THEN v_xp_amount ELSE 0 END,
    'total_xp', COALESCE(v_new_total_xp, 0),
    'level', COALESCE(v_new_level, 1),
    'completed_tasks', COALESCE(v_completed_count, 0)
  );
END;
$$;

-- Skip a pending or overdue occurrence without deducting XP
CREATE OR REPLACE FUNCTION public.skip_task_occurrence(
  p_occurrence_id UUID,
  p_operation_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_occ public.task_occurrences%ROWTYPE;
  v_now TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT * INTO v_occ
  FROM public.task_occurrences
  WHERE id = p_occurrence_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  IF v_occ.status = 'completed' THEN
    RAISE EXCEPTION 'ALREADY_COMPLETED: Completed occurrences cannot be skipped';
  END IF;

  UPDATE public.task_occurrences
  SET status = 'skipped',
      skipped_at = v_now
  WHERE id = v_occ.id;

  IF p_operation_id IS NOT NULL THEN
    INSERT INTO public.sync_operations_log (user_id, operation_id, entity_type, operation_type, status)
    VALUES (v_uid, p_operation_id, 'occurrence', 'skip', 'synced')
    ON CONFLICT (user_id, operation_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'occurrence_id', v_occ.id,
    'status', 'skipped'
  );
END;
$$;

-- Reschedule an uncompleted occurrence while preserving history
CREATE OR REPLACE FUNCTION public.reschedule_task_occurrence(
  p_occurrence_id UUID,
  p_new_scheduled_at TIMESTAMPTZ,
  p_operation_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_occ public.task_occurrences%ROWTYPE;
  v_next_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT * INTO v_occ
  FROM public.task_occurrences
  WHERE id = p_occurrence_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  IF v_occ.status = 'completed' THEN
    RAISE EXCEPTION 'ALREADY_COMPLETED: Completed occurrences cannot be rescheduled';
  END IF;

  v_next_status := CASE
    WHEN p_new_scheduled_at > timezone('utc', now()) + INTERVAL '1 hour' THEN 'upcoming'
    ELSE 'pending'
  END;

  UPDATE public.task_occurrences
  SET scheduled_at = p_new_scheduled_at,
      status = v_next_status,
      skipped_at = NULL
  WHERE id = v_occ.id;

  IF p_operation_id IS NOT NULL THEN
    INSERT INTO public.sync_operations_log (user_id, operation_id, entity_type, operation_type, status)
    VALUES (v_uid, p_operation_id, 'occurrence', 'reschedule', 'synced')
    ON CONFLICT (user_id, operation_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'occurrence_id', v_occ.id,
    'scheduled_at', p_new_scheduled_at,
    'status', v_next_status
  );
END;
$$;

-- Archive a task template and remove uncompleted future occurrences while preserving completed history
CREATE OR REPLACE FUNCTION public.archive_task_preserving_history(
  p_task_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_task public.tasks%ROWTYPE;
  v_has_history BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = p_task_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TASK_NOT_FOUND: Task not found';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.task_occurrences
    WHERE task_id = p_task_id AND status IN ('completed', 'skipped')
  ) INTO v_has_history;

  DELETE FROM public.task_occurrences
  WHERE task_id = p_task_id
    AND status NOT IN ('completed', 'skipped');

  IF v_has_history THEN
    UPDATE public.tasks
    SET is_active = FALSE
    WHERE id = p_task_id;
  ELSE
    DELETE FROM public.tasks
    WHERE id = p_task_id;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'task_id', p_task_id,
    'archived', v_has_history
  );
END;
$$;


-- >>> 0003_reminders.sql <<<
-- TaskQuest Phase 3 Migration: Snooze support, overdue tracking, and notification event helpers

ALTER TABLE public.task_occurrences
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS overdue_reminders_sent INTEGER NOT NULL DEFAULT 0 CHECK (overdue_reminders_sent >= 0);

-- Snooze an uncompleted occurrence for a configured duration
CREATE OR REPLACE FUNCTION public.snooze_task_occurrence(
  p_occurrence_id UUID,
  p_snooze_minutes INTEGER DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_occ public.task_occurrences%ROWTYPE;
  v_minutes INTEGER := GREATEST(1, LEAST(240, COALESCE(p_snooze_minutes, 15)));
  v_until TIMESTAMPTZ := timezone('utc', now()) + make_interval(mins => v_minutes);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT * INTO v_occ
  FROM public.task_occurrences
  WHERE id = p_occurrence_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  IF v_occ.status IN ('completed', 'skipped') THEN
    RAISE EXCEPTION 'INVALID_STATE: Completed or skipped tasks cannot be snoozed';
  END IF;

  UPDATE public.task_occurrences
  SET snoozed_until = v_until
  WHERE id = v_occ.id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'occurrence_id', v_occ.id,
    'snoozed_until', v_until
  );
END;
$$;

-- Record a deduplicated notification event for the current user (used for in-app / client-verified deduplication)
CREATE OR REPLACE FUNCTION public.record_notification_event(
  p_occurrence_id UUID,
  p_event_key TEXT,
  p_notification_type TEXT,
  p_scheduled_at TIMESTAMPTZ,
  p_status TEXT DEFAULT 'sent'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inserted UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.task_occurrences
    WHERE id = p_occurrence_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  INSERT INTO public.notification_events (
    user_id,
    occurrence_id,
    event_key,
    notification_type,
    scheduled_at,
    status,
    sent_at
  )
  VALUES (
    v_uid,
    p_occurrence_id,
    p_event_key,
    p_notification_type,
    p_scheduled_at,
    p_status,
    CASE WHEN p_status = 'sent' THEN timezone('utc', now()) ELSE NULL END
  )
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_inserted;

  RETURN v_inserted IS NOT NULL;
END;
$$;


-- >>> 0004_photo_proofs.sql <<<
-- TaskQuest Phase 4 Migration: Photo Proof confirmation & deletion RPCs

CREATE OR REPLACE FUNCTION public.confirm_photo_proof_upload(
  p_occurrence_id UUID,
  p_storage_path TEXT,
  p_file_type TEXT,
  p_file_size BIGINT
)
RETURNS public.photo_proofs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_occ_exists BOOLEAN;
  v_proof public.photo_proofs%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.task_occurrences
    WHERE id = p_occurrence_id AND user_id = v_uid
  ) INTO v_occ_exists;

  IF NOT v_occ_exists THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  IF position(v_uid::TEXT || '/' IN p_storage_path) <> 1 THEN
    RAISE EXCEPTION 'FORBIDDEN: Invalid storage path ownership';
  END IF;

  IF p_file_type NOT IN ('image/jpeg', 'image/png', 'image/webp') THEN
    RAISE EXCEPTION 'INVALID_INPUT: Unsupported image format';
  END IF;

  IF p_file_size IS NULL OR p_file_size <= 0 OR p_file_size > 10485760 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Image exceeds 10 MB size limit';
  END IF;

  INSERT INTO public.photo_proofs (
    user_id,
    occurrence_id,
    storage_path,
    file_type,
    file_size,
    upload_status,
    uploaded_at
  )
  VALUES (
    v_uid,
    p_occurrence_id,
    p_storage_path,
    p_file_type,
    p_file_size,
    'uploaded',
    timezone('utc', now())
  )
  RETURNING * INTO v_proof;

  RETURN v_proof;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_photo_proof(
  p_proof_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_deleted_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  DELETE FROM public.photo_proofs
  WHERE id = p_proof_id AND user_id = v_uid
  RETURNING id INTO v_deleted_id;

  RETURN v_deleted_id IS NOT NULL;
END;
$$;


-- >>> 0005_gamification.sql <<<
-- TaskQuest Phase 5 Migration: Timezone-aware streaks with planned rest days & automatic achievement unlocking

CREATE OR REPLACE FUNCTION public.is_rest_bridged(
  p_last_date DATE,
  p_current_date DATE,
  p_rest_days JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_cursor DATE;
  v_dow INTEGER;
BEGIN
  IF p_last_date IS NULL OR p_current_date <= p_last_date THEN
    RETURN FALSE;
  END IF;

  IF p_current_date = p_last_date + 1 THEN
    RETURN TRUE;
  END IF;

  -- Every intermediate day must be a planned rest day (0=Sun..6=Sat)
  v_cursor := p_last_date + 1;
  WHILE v_cursor < p_current_date LOOP
    v_dow := EXTRACT(DOW FROM v_cursor)::INTEGER;
    IF NOT (COALESCE(p_rest_days, '[]'::jsonb) @> to_jsonb(v_dow)) THEN
      RETURN FALSE;
    END IF;
    v_cursor := v_cursor + 1;
  END LOOP;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_task_occurrence(
  p_occurrence_id UUID,
  p_operation_id UUID DEFAULT NULL,
  p_proof_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_occ public.task_occurrences%ROWTYPE;
  v_task public.tasks%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_proof_valid BOOLEAN := FALSE;
  v_xp_amount INTEGER;
  v_idempotency_key TEXT;
  v_tx_inserted UUID;
  v_stats public.user_stats%ROWTYPE;
  v_new_total_xp BIGINT;
  v_new_level INTEGER;
  v_completed_count INTEGER;
  v_new_streak INTEGER;
  v_longest_streak INTEGER;
  v_local_date DATE;
  v_tz TEXT;
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_ach RECORD;
  v_ach_tx_id UUID;
  v_ach_key TEXT;
  v_unlocked_json JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  SELECT * INTO v_occ
  FROM public.task_occurrences
  WHERE id = p_occurrence_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OCCURRENCE_NOT_FOUND: Task occurrence not found';
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = v_occ.task_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TASK_NOT_FOUND: Parent task not found';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid;

  v_tz := COALESCE(NULLIF(v_profile.timezone, ''), NULLIF(v_task.timezone, ''), 'UTC');
  v_local_date := (v_now AT TIME ZONE v_tz)::DATE;

  -- Idempotent return if already completed
  IF v_occ.status = 'completed' THEN
    SELECT * INTO v_stats FROM public.user_stats WHERE user_id = v_uid;
    RETURN jsonb_build_object(
      'success', TRUE,
      'already_completed', TRUE,
      'occurrence_id', v_occ.id,
      'status', 'completed',
      'xp_awarded', 0,
      'total_xp', COALESCE(v_stats.total_xp, 0),
      'level', COALESCE(v_stats.current_level, 1),
      'current_streak', COALESCE(v_stats.current_streak, 0),
      'unlocked_achievements', '[]'::jsonb
    );
  END IF;

  IF v_occ.status = 'skipped' THEN
    RAISE EXCEPTION 'INVALID_STATE: Cannot complete a skipped occurrence directly';
  END IF;

  -- Enforce photo proof when required
  IF v_occ.requires_proof THEN
    IF p_proof_id IS NULL THEN
      RAISE EXCEPTION 'PROOF_REQUIRED: Photo proof is required before completing this task';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.photo_proofs
      WHERE id = p_proof_id
        AND user_id = v_uid
        AND occurrence_id = v_occ.id
        AND upload_status = 'uploaded'
    ) INTO v_proof_valid;

    IF NOT v_proof_valid THEN
      RAISE EXCEPTION 'PROOF_NOT_VALID: Valid uploaded photo proof not found';
    END IF;
  END IF;

  v_xp_amount := public.xp_for_difficulty(v_task.difficulty);
  v_idempotency_key := 'task_completion:' || v_occ.id::TEXT;

  UPDATE public.task_occurrences
  SET status = 'completed',
      completed_at = v_now,
      xp_value = v_xp_amount
  WHERE id = v_occ.id;

  INSERT INTO public.task_completions (
    occurrence_id,
    user_id,
    completed_at,
    completion_type,
    proof_required,
    proof_id,
    xp_awarded
  )
  VALUES (
    v_occ.id,
    v_uid,
    v_now,
    CASE WHEN v_occ.requires_proof THEN 'proof' ELSE 'normal' END,
    v_occ.requires_proof,
    p_proof_id,
    v_xp_amount
  )
  ON CONFLICT (occurrence_id) DO NOTHING;

  INSERT INTO public.xp_transactions (
    user_id,
    occurrence_id,
    source_type,
    source_id,
    amount,
    transaction_type,
    idempotency_key,
    description
  )
  VALUES (
    v_uid,
    v_occ.id,
    'task',
    v_occ.id,
    v_xp_amount,
    'earned',
    v_idempotency_key,
    'Completed: ' || v_task.title
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_tx_inserted;

  INSERT INTO public.user_stats (user_id, total_xp, current_level, completed_tasks)
  VALUES (v_uid, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_stats
  FROM public.user_stats
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_tx_inserted IS NOT NULL THEN
    -- Compute timezone-aware streak with planned rest day bridging
    IF v_stats.last_completion_date IS NULL THEN
      v_new_streak := 1;
    ELSIF v_local_date = v_stats.last_completion_date THEN
      v_new_streak := GREATEST(1, v_stats.current_streak);
    ELSIF v_local_date < v_stats.last_completion_date THEN
      v_new_streak := v_stats.current_streak;
    ELSIF public.is_rest_bridged(v_stats.last_completion_date, v_local_date, v_profile.rest_days) THEN
      v_new_streak := v_stats.current_streak + 1;
    ELSE
      v_new_streak := 1;
    END IF;

    v_longest_streak := GREATEST(v_stats.longest_streak, v_new_streak);
    v_new_total_xp := v_stats.total_xp + v_xp_amount;
    v_completed_count := v_stats.completed_tasks + 1;
    v_new_level := public.level_for_xp(v_new_total_xp);

    UPDATE public.user_stats
    SET total_xp = v_new_total_xp,
        current_level = v_new_level,
        current_streak = v_new_streak,
        longest_streak = v_longest_streak,
        completed_tasks = v_completed_count,
        last_completion_date = GREATEST(COALESCE(v_stats.last_completion_date, v_local_date), v_local_date)
    WHERE user_id = v_uid;

    -- Evaluate and unlock qualifying achievements idempotently
    FOR v_ach IN
      SELECT a.*
      FROM public.achievements a
      WHERE a.is_active = TRUE
        AND NOT EXISTS (
          SELECT 1 FROM public.user_achievements ua
          WHERE ua.user_id = v_uid AND ua.achievement_id = a.id
        )
        AND (
          (a.requirement_type = 'completed_tasks' AND v_completed_count >= a.requirement_value)
          OR (a.requirement_type = 'streak_days' AND v_new_streak >= a.requirement_value)
          OR (a.requirement_type = 'level_reached' AND v_new_level >= a.requirement_value)
        )
    LOOP
      v_ach_tx_id := NULL;
      IF v_ach.xp_reward > 0 THEN
        v_ach_key := 'achievement:' || v_uid::TEXT || ':' || v_ach.id::TEXT;
        INSERT INTO public.xp_transactions (
          user_id,
          occurrence_id,
          source_type,
          source_id,
          amount,
          transaction_type,
          idempotency_key,
          description
        )
        VALUES (
          v_uid,
          NULL,
          'achievement',
          v_ach.id,
          v_ach.xp_reward,
          'earned',
          v_ach_key,
          'Achievement unlocked: ' || v_ach.name
        )
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id INTO v_ach_tx_id;

        IF v_ach_tx_id IS NOT NULL THEN
          v_new_total_xp := v_new_total_xp + v_ach.xp_reward;
          v_new_level := public.level_for_xp(v_new_total_xp);
          UPDATE public.user_stats
          SET total_xp = v_new_total_xp,
              current_level = v_new_level
          WHERE user_id = v_uid;
        END IF;
      END IF;

      INSERT INTO public.user_achievements (user_id, achievement_id, reward_transaction_id)
      VALUES (v_uid, v_ach.id, v_ach_tx_id)
      ON CONFLICT (user_id, achievement_id) DO NOTHING;

      v_unlocked_json := v_unlocked_json || jsonb_build_object(
        'id', v_ach.id,
        'name', v_ach.name,
        'xp_reward', v_ach.xp_reward
      );
    END LOOP;
  ELSE
    v_new_total_xp := v_stats.total_xp;
    v_new_level := v_stats.current_level;
    v_new_streak := v_stats.current_streak;
    v_completed_count := v_stats.completed_tasks;
  END IF;

  IF p_operation_id IS NOT NULL THEN
    INSERT INTO public.sync_operations_log (user_id, operation_id, entity_type, operation_type, status)
    VALUES (v_uid, p_operation_id, 'occurrence', 'complete', 'synced')
    ON CONFLICT (user_id, operation_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'already_completed', FALSE,
    'occurrence_id', v_occ.id,
    'status', 'completed',
    'xp_awarded', CASE WHEN v_tx_inserted IS NOT NULL THEN v_xp_amount ELSE 0 END,
    'total_xp', COALESCE(v_new_total_xp, 0),
    'level', COALESCE(v_new_level, 1),
    'current_streak', COALESCE(v_new_streak, 0),
    'completed_tasks', COALESCE(v_completed_count, 0),
    'unlocked_achievements', v_unlocked_json
  );
END;
$$;


-- >>> 0006_sync_operations.sql <<<
-- TaskQuest Phase 6 Migration: Idempotent Offline Sync RPC with Conflict Detection

CREATE OR REPLACE FUNCTION public.sync_single_operation(
  p_operation_id UUID,
  p_entity_type TEXT,
  p_operation_type TEXT,
  p_entity_id UUID,
  p_payload JSONB,
  p_base_updated_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_log public.sync_operations_log%ROWTYPE;
  v_task public.tasks%ROWTYPE;
  v_occ_id UUID;
  v_difficulty TEXT;
  v_xp INTEGER;
  v_start_at TIMESTAMPTZ;
  v_end_at TIMESTAMPTZ;
  v_occ_key TEXT;
  v_duration INTEGER;
  v_due_at TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required';
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing_log
  FROM public.sync_operations_log
  WHERE user_id = v_uid AND operation_id = p_operation_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'operation_id', p_operation_id,
      'status', 'already_processed'
    );
  END IF;

  IF p_operation_type = 'create' AND p_entity_type = 'task' THEN
    v_difficulty := COALESCE(p_payload ->> 'difficulty', 'normal');
    v_xp := public.xp_for_difficulty(v_difficulty);
    v_start_at := NULLIF(p_payload ->> 'start_at', '')::TIMESTAMPTZ;
    v_end_at := NULLIF(p_payload ->> 'end_at', '')::TIMESTAMPTZ;
    v_duration := NULLIF(p_payload ->> 'duration_minutes', '')::INTEGER;

    INSERT INTO public.tasks (
      id,
      user_id,
      title,
      description,
      priority,
      difficulty,
      xp_value,
      duration_minutes,
      requires_proof,
      reminders_enabled,
      recurrence_type,
      recurrence_config,
      start_at,
      end_at,
      timezone,
      is_active
    )
    VALUES (
      p_entity_id,
      v_uid,
      COALESCE(NULLIF(trim(p_payload ->> 'title'), ''), 'Untitled Task'),
      NULLIF(p_payload ->> 'description', ''),
      COALESCE(p_payload ->> 'priority', 'medium'),
      v_difficulty,
      v_xp,
      v_duration,
      COALESCE((p_payload ->> 'requires_proof')::BOOLEAN, FALSE),
      COALESCE((p_payload ->> 'reminders_enabled')::BOOLEAN, TRUE),
      COALESCE(p_payload ->> 'recurrence_type', 'none'),
      COALESCE(p_payload -> 'recurrence_config', '{}'::jsonb),
      v_start_at,
      v_end_at,
      COALESCE(NULLIF(p_payload ->> 'timezone', ''), 'UTC'),
      TRUE
    )
    ON CONFLICT (id) DO NOTHING;

    v_occ_id := NULLIF(p_payload ->> 'occurrence_id', '')::UUID;
    v_occ_key := COALESCE(NULLIF(p_payload ->> 'occurrence_key', ''), to_char(COALESCE(v_start_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD'));
    IF v_occ_id IS NOT NULL AND v_start_at IS NOT NULL THEN
      v_due_at := CASE WHEN v_duration IS NOT NULL AND v_duration > 0 THEN v_start_at + make_interval(mins => v_duration) ELSE NULL END;
      INSERT INTO public.task_occurrences (
        id,
        task_id,
        user_id,
        scheduled_at,
        due_at,
        occurrence_key,
        status,
        xp_value,
        requires_proof
      )
      VALUES (
        v_occ_id,
        p_entity_id,
        v_uid,
        v_start_at,
        v_due_at,
        v_occ_key,
        'pending',
        v_xp,
        COALESCE((p_payload ->> 'requires_proof')::BOOLEAN, FALSE)
      )
      ON CONFLICT (task_id, occurrence_key) DO NOTHING;
    END IF;

  ELSIF p_operation_type = 'update' AND p_entity_type = 'task' THEN
    SELECT * INTO v_task
    FROM public.tasks
    WHERE id = p_entity_id AND user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'operation_id', p_operation_id,
        'status', 'rejected',
        'reason', 'TASK_NOT_FOUND'
      );
    END IF;

    -- Explicit conflict check when client supplies base_updated_at
    IF p_base_updated_at IS NOT NULL AND v_task.updated_at > p_base_updated_at THEN
      RETURN jsonb_build_object(
        'operation_id', p_operation_id,
        'status', 'conflict',
        'server_record', to_jsonb(v_task)
      );
    END IF;

    v_difficulty := COALESCE(p_payload ->> 'difficulty', v_task.difficulty);
    v_xp := public.xp_for_difficulty(v_difficulty);

    UPDATE public.tasks
    SET title = COALESCE(NULLIF(trim(p_payload ->> 'title'), ''), v_task.title),
        description = CASE WHEN p_payload ? 'description' THEN NULLIF(p_payload ->> 'description', '') ELSE v_task.description END,
        priority = COALESCE(p_payload ->> 'priority', v_task.priority),
        difficulty = v_difficulty,
        xp_value = v_xp,
        duration_minutes = CASE WHEN p_payload ? 'duration_minutes' THEN NULLIF(p_payload ->> 'duration_minutes', '')::INTEGER ELSE v_task.duration_minutes END,
        requires_proof = COALESCE((p_payload ->> 'requires_proof')::BOOLEAN, v_task.requires_proof)
    WHERE id = p_entity_id AND user_id = v_uid;

  ELSIF p_operation_type = 'complete' AND p_entity_type = 'occurrence' THEN
    PERFORM public.complete_task_occurrence(p_entity_id, p_operation_id, NULL);
    RETURN jsonb_build_object('operation_id', p_operation_id, 'status', 'synced');

  ELSIF p_operation_type = 'skip' AND p_entity_type = 'occurrence' THEN
    PERFORM public.skip_task_occurrence(p_entity_id, p_operation_id);
    RETURN jsonb_build_object('operation_id', p_operation_id, 'status', 'synced');

  ELSIF p_operation_type = 'reschedule' AND p_entity_type = 'occurrence' THEN
    PERFORM public.reschedule_task_occurrence(
      p_entity_id,
      (p_payload ->> 'new_scheduled_at')::TIMESTAMPTZ,
      p_operation_id
    );
    RETURN jsonb_build_object('operation_id', p_operation_id, 'status', 'synced');

  ELSIF p_operation_type = 'delete' AND p_entity_type = 'task' THEN
    PERFORM public.archive_task_preserving_history(p_entity_id);
  ELSE
    RETURN jsonb_build_object(
      'operation_id', p_operation_id,
      'status', 'rejected',
      'reason', 'INVALID_OPERATION'
    );
  END IF;

  INSERT INTO public.sync_operations_log (user_id, operation_id, entity_type, operation_type, status)
  VALUES (v_uid, p_operation_id, p_entity_type, p_operation_type, 'synced')
  ON CONFLICT (user_id, operation_id) DO NOTHING;

  RETURN jsonb_build_object(
    'operation_id', p_operation_id,
    'status', 'synced'
  );
END;
$$;


-- >>> 0007_existing_users_backfill.sql <<<
-- TaskQuest Safe Non-Destructive Backfill & PostgREST Permissions (0007)
-- Ensures users who signed up in Supabase Auth before migrations ran receive
-- their required profiles, reminder_settings, and user_stats rows without
-- overwriting any existing data.

INSERT INTO public.profiles (id, display_name, email, avatar_url)
SELECT
  u.id,
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
    'TaskQuest User'
  ) AS display_name,
  COALESCE(u.email, '') AS email,
  u.raw_user_meta_data ->> 'avatar_url' AS avatar_url
FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.reminder_settings (user_id)
SELECT u.id
FROM auth.users AS u
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_stats (user_id)
SELECT u.id
FROM auth.users AS u
ON CONFLICT (user_id) DO NOTHING;

-- Ensure authenticated role has schema, table, and RPC privileges (enforced by RLS)
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.tasks,
  public.task_occurrences,
  public.photo_proofs,
  public.reminder_settings,
  public.push_subscriptions
TO authenticated;

GRANT SELECT ON TABLE
  public.task_completions,
  public.notification_events,
  public.xp_transactions,
  public.user_stats,
  public.achievements,
  public.user_achievements,
  public.sync_operations_log
TO authenticated;

GRANT EXECUTE ON FUNCTION public.ensure_user_bootstrap() TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task_occurrence(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.skip_task_occurrence(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_task_occurrence(UUID, TIMESTAMPTZ, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_task_preserving_history(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.snooze_task_occurrence(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_notification_event(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_photo_proof_upload(UUID, TEXT, TEXT, BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_photo_proof(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_single_operation(UUID, TEXT, TEXT, UUID, JSONB, TIMESTAMPTZ) TO authenticated;

-- Ask PostgREST to reload its schema cache so new tables and RPCs resolve immediately
NOTIFY pgrst, 'reload schema';


-- >>> 0008_schema_repair_and_verify.sql <<<
-- TaskQuest Non-Destructive Schema Repair & Verification (0008)
-- Safe to run on any existing database: never drops tables or deletes rows.
-- Ensures all expected columns, constraints, foreign keys, grants, and
-- PostgREST schema cache entries exist even if partial tables pre-dated 0001.

-- 1. profiles columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS theme TEXT NOT NULL DEFAULT 'dark',
  ADD COLUMN IF NOT EXISTS rest_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now());

-- 2. tasks columns
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS xp_value INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS requires_proof BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS recurrence_type TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS recurrence_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now());

-- 3. task_occurrences columns
ALTER TABLE public.task_occurrences
  ADD COLUMN IF NOT EXISTS task_id UUID,
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS occurrence_key TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS xp_value INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS requires_proof BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS overdue_reminders_sent INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS skipped_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now());

-- Ensure foreign key task_occurrences.task_id -> tasks.id exists for PostgREST joins
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.task_occurrences'::regclass
      AND contype = 'f'
      AND confrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.task_occurrences
      ADD CONSTRAINT task_occurrences_task_id_fkey
      FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE NOT VALID;
    BEGIN
      ALTER TABLE public.task_occurrences VALIDATE CONSTRAINT task_occurrences_task_id_fkey;
    EXCEPTION WHEN foreign_key_violation THEN
      NULL;
    END;
  END IF;
END $$;

-- Ensure unique constraint (task_id, occurrence_key) exists for occurrence upserts
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.task_occurrences'::regclass
      AND contype = 'u'
      AND conname = 'uq_task_occurrence_key'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'task_occurrences'
      AND indexdef ILIKE '%(task_id, occurrence_key)%'
  ) THEN
    BEGIN
      ALTER TABLE public.task_occurrences
        ADD CONSTRAINT uq_task_occurrence_key UNIQUE (task_id, occurrence_key);
    EXCEPTION WHEN unique_violation THEN
      NULL;
    END;
  END IF;
END $$;

-- 4. reminder_settings, user_stats, xp_transactions, user_achievements columns
ALTER TABLE public.reminder_settings
  ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pre_reminders JSONB NOT NULL DEFAULT '[15, 10, 5, 0]'::jsonb,
  ADD COLUMN IF NOT EXISTS overdue_interval_minutes INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS max_overdue_reminders INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS snooze_minutes INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS quiet_hours_start TIME,
  ADD COLUMN IF NOT EXISTS quiet_hours_end TIME,
  ADD COLUMN IF NOT EXISTS show_task_title_in_push BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now());

ALTER TABLE public.user_stats
  ADD COLUMN IF NOT EXISTS total_xp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS current_level INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS current_streak INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS longest_streak INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_tasks INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_completion_date DATE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now());

-- Ensure RLS stays enabled on all tables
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

-- Backfill any Auth users missing starter records
INSERT INTO public.profiles (id, display_name, email, avatar_url)
SELECT
  u.id,
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
    'TaskQuest User'
  ),
  COALESCE(u.email, ''),
  u.raw_user_meta_data ->> 'avatar_url'
FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.reminder_settings (user_id)
SELECT u.id FROM auth.users AS u
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_stats (user_id)
SELECT u.id FROM auth.users AS u
ON CONFLICT (user_id) DO NOTHING;

-- Refresh authenticated role grants and reload PostgREST schema cache
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.tasks,
  public.task_occurrences,
  public.photo_proofs,
  public.reminder_settings,
  public.push_subscriptions
TO authenticated;

GRANT SELECT ON TABLE
  public.task_completions,
  public.notification_events,
  public.xp_transactions,
  public.user_stats,
  public.achievements,
  public.user_achievements,
  public.sync_operations_log
TO authenticated;

NOTIFY pgrst, 'reload schema';
