-- Fix missing `updated_at` column on live `public.home_sections` table
-- referenced by trigger `trg_home_sections_updated_at` (`NEW.updated_at = now()`).
ALTER TABLE public.home_sections
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

CREATE OR REPLACE FUNCTION public.update_home_sections_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_home_sections_updated_at ON public.home_sections;
CREATE TRIGGER trg_home_sections_updated_at
  BEFORE UPDATE ON public.home_sections
  FOR EACH ROW EXECUTE FUNCTION public.update_home_sections_updated_at();
