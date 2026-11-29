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
