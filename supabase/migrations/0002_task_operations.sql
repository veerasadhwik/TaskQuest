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
