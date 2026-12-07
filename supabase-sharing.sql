-- Run this once in Supabase: SQL Editor > New query > paste > Run.
-- It ADDS view-only sharing. It does not change or delete your existing plans.

create table if not exists public.plan_shares (
  link_id    uuid primary key default gen_random_uuid(),
  plan_id    uuid not null references public.plans(id) on delete cascade,
  trip_id    text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked    boolean not null default false
);

create index if not exists plan_shares_plan_idx on public.plan_shares (plan_id);

-- Lock the table: nobody can read or write it directly.
alter table public.plan_shares enable row level security;
revoke all on public.plan_shares from anon, authenticated;

-- Create a view-only link for one trip. Only works if you know the plan's edit id.
create or replace function public.create_share(p_plan uuid, p_trip text, p_days int default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.plans where id = p_plan) then
    raise exception 'Plan not found';
  end if;
  if p_trip is null or length(p_trip) > 64 then
    raise exception 'Bad trip';
  end if;
  if (select count(*) from public.plan_shares where plan_id = p_plan and not revoked) >= 50 then
    raise exception 'Too many active links';
  end if;
  insert into public.plan_shares (plan_id, trip_id, expires_at)
  values (
    p_plan, p_trip,
    case when p_days is null or p_days <= 0 then null else now() + make_interval(days => p_days) end
  )
  returning link_id into v_id;
  return v_id;
end;
$$;

-- List the active view links of a plan (needs the edit id).
create or replace function public.list_shares(p_plan uuid)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object(
      'link_id', link_id, 'trip_id', trip_id,
      'expires_at', expires_at, 'created_at', created_at
    ) order by created_at desc),
    '[]'::jsonb)
  from public.plan_shares
  where plan_id = p_plan and not revoked and (expires_at is null or expires_at > now());
$$;

-- Cancel a view link (needs the edit id).
create or replace function public.revoke_share(p_plan uuid, p_link uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.plan_shares set revoked = true
  where plan_id = p_plan and link_id = p_link;
$$;

-- What a viewer calls: returns ONLY the one shared trip, never other trips or the edit id.
create or replace function public.get_shared_trip(p_link uuid)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object('trip', t.elem)
  from public.plan_shares s
  join public.plans p on p.id = s.plan_id
  cross join lateral jsonb_array_elements(coalesce(p.data -> 'trips', '[]'::jsonb)) as t(elem)
  where s.link_id = p_link
    and not s.revoked
    and (s.expires_at is null or s.expires_at > now())
    and t.elem ->> 'id' = s.trip_id
  limit 1;
$$;

revoke all on function public.create_share(uuid, text, int) from public;
revoke all on function public.list_shares(uuid) from public;
revoke all on function public.revoke_share(uuid, uuid) from public;
revoke all on function public.get_shared_trip(uuid) from public;
grant execute on function public.create_share(uuid, text, int) to anon, authenticated;
grant execute on function public.list_shares(uuid) to anon, authenticated;
grant execute on function public.revoke_share(uuid, uuid) to anon, authenticated;
grant execute on function public.get_shared_trip(uuid) to anon, authenticated;
