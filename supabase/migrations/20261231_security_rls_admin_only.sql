-- Run in Supabase SQL editor. Restricts write access to the single admin UID.
create schema if not exists private;
create or replace function private.is_admin() returns boolean language sql stable as $$ select auth.uid() = '85bec2fc-13df-4b53-84a3-9e15d14da142'::uuid $$;
-- NOTE: review pg_policies first; drop permissive "authenticated" write policies table by table and recreate with private.is_admin().
-- Example pattern (uncomment per table after checking existing policy names):
-- drop policy if exists "Admin Manage" on public.exams;
-- create policy "Admin Manage" on public.exams for all using (private.is_admin()) with check (private.is_admin());
-- RPC hardening: add private.is_admin() check inside admin_remove_academic_subject(), promote_students_atomic(), get_accounts_dashboard_stats()
-- and: revoke execute on function public.get_accounts_dashboard_stats() from anon, public;
alter table if exists public.teachers drop column if exists password;
