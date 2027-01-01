-- Add notices.branch_id (admin notice form sends it; live DB only had the
-- legacy text column `branch`, causing PGRST204 on publish).
-- Safe to run repeatedly in the Supabase SQL editor.

ALTER TABLE public.notices
  ADD COLUMN IF NOT EXISTS branch_id bigint REFERENCES public.branches(id);

-- Backfill from the legacy text column when it exists ("all" = every branch).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notices' AND column_name = 'branch'
  ) THEN
    UPDATE public.notices
    SET branch_id = branch::bigint
    WHERE branch_id IS NULL
      AND branch ~ '^[0-9]+$'
      AND EXISTS (SELECT 1 FROM public.branches b WHERE b.id = branch::bigint);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS notices_branch_id_idx ON public.notices (branch_id);

-- Refresh PostgREST schema cache so the new column is visible immediately.
NOTIFY pgrst, 'reload schema';
