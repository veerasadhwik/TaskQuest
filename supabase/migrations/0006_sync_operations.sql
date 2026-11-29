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
