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
