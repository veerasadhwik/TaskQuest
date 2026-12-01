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
