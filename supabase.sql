-- 摄影社团公假登记：在 Supabase SQL Editor 中完整运行一次。
create extension if not exists pgcrypto;

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 100),
  event_date date not null,
  start_time time,
  end_time time,
  location text,
  expected_count integer check (expected_count is null or expected_count between 1 and 500),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists one_active_activity
  on public.activities (is_active) where is_active = true;

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 30),
  class_name text not null check (char_length(btrim(class_name)) between 2 and 40),
  created_at timestamptz not null default now()
);

create unique index if not exists one_submission_per_member_per_activity
  on public.submissions (activity_id, lower(btrim(name)), lower(btrim(class_name)));

alter table public.activities enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "public can view active activity" on public.activities;
create policy "public can view active activity" on public.activities
  for select to anon, authenticated using (is_active = true);

drop policy if exists "admins can view all activities" on public.activities;
create policy "admins can view all activities" on public.activities
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "public can submit to active activity" on public.submissions;
create policy "public can submit to active activity" on public.submissions
  for insert to anon, authenticated
  with check (
    char_length(btrim(name)) between 2 and 30
    and char_length(btrim(class_name)) between 2 and 40
    and exists (select 1 from public.activities a where a.id = activity_id and a.is_active = true)
  );

drop policy if exists "admins can view submissions" on public.submissions;
create policy "admins can view submissions" on public.submissions
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.active_submission_count()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.submissions s
  join public.activities a on a.id = s.activity_id
  where a.is_active = true;
$$;
revoke all on function public.active_submission_count() from public;
grant execute on function public.active_submission_count() to anon, authenticated;

create or replace function public.start_activity(
  p_title text,
  p_event_date date,
  p_start_time time default null,
  p_end_time time default null,
  p_location text default null,
  p_expected_count integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare new_id uuid;
begin
  if (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'admin role required';
  end if;
  if char_length(btrim(p_title)) not between 2 and 100 then
    raise exception 'invalid activity title';
  end if;
  if p_expected_count is not null and p_expected_count not between 1 and 500 then
    raise exception 'invalid expected count';
  end if;
  update public.activities set is_active = false where is_active = true;
  insert into public.activities(title,event_date,start_time,end_time,location,expected_count,is_active)
  values (btrim(p_title),p_event_date,p_start_time,p_end_time,nullif(btrim(p_location),''),p_expected_count,true)
  returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.start_activity(text,date,time,time,text,integer) from public;
grant execute on function public.start_activity(text,date,time,time,text,integer) to authenticated;

grant select on public.activities to anon, authenticated;
grant insert on public.submissions to anon, authenticated;
grant select on public.submissions to authenticated;

-- 管理员创建方法见 README：在 Supabase Auth 用户详情的 app_metadata 中设置 {"role":"admin"}。
