-- Atomic student promotion RPC
-- Supports both:
--   1) Standard/Noorani class promotion (moves to next class, updates year + roll)
--   2) Hifz year-only promotion (keeps same class_name, department, and roll; updates academic_year only)
CREATE OR REPLACE FUNCTION public.promote_students_atomic(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_from_class_id uuid;
  v_to_class_id uuid;
  v_exam_id uuid;
  v_academic_year integer;
  v_total_students integer;
  v_students jsonb;
  v_to_class record;
  v_from_class record;
  v_item jsonb;
  v_promoted_count integer := 0;
  v_log_id uuid;
  v_is_hifz boolean := false;
BEGIN
  -- Require authenticated user
  IF auth.role() NOT IN ('authenticated', 'service_role') THEN
    RAISE EXCEPTION 'Unauthorized: authentication required';
  END IF;

  v_from_class_id := NULLIF(payload->>'from_class_id', '')::uuid;
  v_to_class_id := NULLIF(payload->>'to_class_id', '')::uuid;
  v_exam_id := NULLIF(payload->>'exam_id', '')::uuid;
  v_academic_year := (payload->>'academic_year')::integer;
  v_total_students := COALESCE((payload->>'total_students')::integer, 0);
  v_students := COALESCE(payload->'students', '[]'::jsonb);

  IF v_from_class_id IS NULL OR v_to_class_id IS NULL OR v_academic_year IS NULL THEN
    RAISE EXCEPTION 'Invalid promotion payload: missing required fields';
  END IF;

  SELECT * INTO v_from_class FROM public.academic_classes WHERE id = v_from_class_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source class not found';
  END IF;

  SELECT * INTO v_to_class FROM public.academic_classes WHERE id = v_to_class_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target class not found';
  END IF;

  IF v_from_class.branch_id IS DISTINCT FROM v_to_class.branch_id THEN
    RAISE EXCEPTION 'Cannot promote students across different branches';
  END IF;

  v_is_hifz := lower(COALESCE(v_from_class.department, '')) ~ '(হিফজ|হেফজ|hifz)'
    OR COALESCE((payload->>'year_only')::boolean, false);

  -- Update each promoted student
  FOR v_item IN SELECT * FROM jsonb_array_elements(v_students)
  LOOP
    IF v_is_hifz THEN
      -- Hifz: update academic_year ONLY; preserve class_name, department, and roll
      UPDATE public.students
      SET academic_year = v_academic_year
      WHERE id = (v_item->>'id')::uuid
        AND status = 'active';
    ELSE
      -- Non-Hifz: update class, department, academic_year, and roll
      UPDATE public.students
      SET
        class_name = v_to_class.name,
        department = COALESCE(NULLIF(v_to_class.department, ''), department),
        academic_year = v_academic_year,
        roll_no = NULLIF(v_item->>'new_roll', ''),
        roll_number = NULLIF(v_item->>'new_roll', '')
      WHERE id = (v_item->>'id')::uuid
        AND status = 'active'
        AND NOT (lower(COALESCE(department, '')) ~ '(হিফজ|হেফজ|hifz)');
    END IF;

    IF FOUND THEN
      v_promoted_count := v_promoted_count + 1;
    END IF;
  END LOOP;

  IF v_promoted_count = 0 THEN
    RAISE EXCEPTION 'No eligible students were updated';
  END IF;

  -- Write promotion log
  INSERT INTO public.promotion_logs (
    academic_year,
    from_class_id,
    to_class_id,
    exam_id,
    total_students,
    promoted_count,
    failed_count,
    data
  ) VALUES (
    v_academic_year,
    v_from_class_id,
    v_to_class_id,
    v_exam_id,
    GREATEST(v_total_students, v_promoted_count),
    v_promoted_count,
    GREATEST(v_total_students - v_promoted_count, 0),
    (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', elem->>'student_id',
            'name_bn', COALESCE(NULLIF(elem->>'name_bn', ''), elem->>'name_en'),
            'old_roll', COALESCE(elem->>'roll_no', ''),
            'new_roll', CASE WHEN v_is_hifz THEN COALESCE(elem->>'roll_no', '') ELSE elem->>'new_roll' END,
            'marks', COALESCE((elem->>'total_marks')::numeric, 0),
            'is_manual', COALESCE((elem->>'is_manual')::boolean, false),
            'manual_reason', elem->>'manual_reason'
          )
        ),
        '[]'::jsonb
      )
      FROM jsonb_array_elements(v_students) AS elem
    )
  )
  RETURNING id INTO v_log_id;

  RETURN jsonb_build_object(
    'success', true,
    'promoted_count', v_promoted_count,
    'log_id', v_log_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.promote_students_atomic(jsonb) TO authenticated, service_role;
