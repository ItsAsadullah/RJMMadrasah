-- Teacher/staff deactivate (নিষ্ক্রিয়) support: status + reason + timestamp.
-- Run manually in the Supabase SQL editor. Safe to run repeatedly.
-- Until this runs, the app treats every teacher as active and the
-- deactivate action shows a message asking to run this file.

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS inactive_reason text,
  ADD COLUMN IF NOT EXISTS inactive_at timestamptz;

-- Normalise in case the columns already existed in a looser form.
ALTER TABLE public.teachers ALTER COLUMN status SET DEFAULT 'active';
UPDATE public.teachers SET status = 'active' WHERE status IS NULL;
-- Inactive rows must carry a reason (see constraint below).
UPDATE public.teachers
SET inactive_reason = 'অন্যান্য'
WHERE status = 'inactive'
  AND (inactive_reason IS NULL OR btrim(inactive_reason) = '');
ALTER TABLE public.teachers ALTER COLUMN status SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'teachers_status_check'
      AND conrelid = 'public.teachers'::regclass
  ) THEN
    ALTER TABLE public.teachers
      ADD CONSTRAINT teachers_status_check
      CHECK (status IN ('active', 'inactive'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'teachers_inactive_reason_required'
      AND conrelid = 'public.teachers'::regclass
  ) THEN
    ALTER TABLE public.teachers
      ADD CONSTRAINT teachers_inactive_reason_required
      CHECK (
        status <> 'inactive'
        OR (inactive_reason IS NOT NULL AND btrim(inactive_reason) <> '')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS teachers_status_idx ON public.teachers (status);

-- Refresh PostgREST schema cache so the new columns are visible immediately.
NOTIFY pgrst, 'reload schema';
