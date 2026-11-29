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
