alter table if exists public.exams add column if not exists exam_fee numeric;
create table if not exists public.academic_calendar_events(
 id uuid primary key default gen_random_uuid(), year int not null, title text not null,
 category text not null default 'কার্যক্রম', start_date date not null, end_date date not null,
 description text default '', branch text default '', created_at timestamptz default now());
alter table public.academic_calendar_events enable row level security;
drop policy if exists "public read calendar" on public.academic_calendar_events;
create policy "public read calendar" on public.academic_calendar_events for select using (true);
drop policy if exists "admin manage calendar" on public.academic_calendar_events;
create policy "admin manage calendar" on public.academic_calendar_events for all using (auth.uid()='85bec2fc-13df-4b53-84a3-9e15d14da142'::uuid) with check (auth.uid()='85bec2fc-13df-4b53-84a3-9e15d14da142'::uuid);
