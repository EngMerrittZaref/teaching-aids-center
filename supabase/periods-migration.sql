-- Service periods she controls, and a consumption quota per servant per period.
begin;

create table if not exists public.service_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 80),
  starts_on date not null,
  created_at timestamptz not null default now()
);
alter table public.service_periods enable row level security;
revoke all on public.service_periods from public, anon, authenticated;
grant select,insert,update,delete on public.service_periods to authenticated;
drop policy if exists members_read_periods on public.service_periods;
create policy members_read_periods on public.service_periods for select to authenticated using ((select private.is_member(false)));
drop policy if exists admin_manage_periods on public.service_periods;
create policy admin_manage_periods on public.service_periods for all to authenticated
  using ((select private.is_member(true))) with check ((select private.is_member(true)));

alter table public.profiles add column if not exists period_id uuid references public.service_periods(id) on delete set null;

drop table if exists public.servant_quotas;
create table public.servant_quotas (
  servant_id uuid not null references public.profiles(id) on delete cascade,
  period_id uuid not null references public.service_periods(id) on delete cascade,
  category text not null references public.catalog_categories(key),
  max_units int not null check (max_units between 0 and 9999),
  primary key (servant_id, period_id, category)
);
alter table public.servant_quotas enable row level security;
revoke all on public.servant_quotas from public, anon, authenticated;
grant select,insert,update,delete on public.servant_quotas to authenticated;
drop policy if exists admin_quotas on public.servant_quotas;
create policy admin_quotas on public.servant_quotas for all to authenticated
  using ((select private.is_member(true))) with check ((select private.is_member(true)));

create or replace function private.enforce_servant_quota() returns trigger
language plpgsql security definer set search_path='' as $$
declare line jsonb; q record; used int; asked int; wanted jsonb := '{}'::jsonb; cat text; qty int; per uuid; since date;
begin
  select period_id into per from public.profiles where id=new.requester_id;
  if per is null then return new; end if;
  select starts_on into since from public.service_periods where id=per;
  for line in select value from jsonb_array_elements(new.items) loop
    cat := line->>'category';
    if cat is null or cat='other' or jsonb_typeof(line->'quantity')<>'number' then continue; end if;
    qty := (line->>'quantity')::int;
    wanted := jsonb_set(wanted, array[cat], to_jsonb(coalesce((wanted->>cat)::int,0)+qty));
  end loop;
  for cat in select jsonb_object_keys(wanted) loop
    select max_units into q from public.servant_quotas where servant_id=new.requester_id and period_id=per and category=cat;
    if not found then continue; end if;
    select coalesce(sum((l->>'quantity')::int),0) into used
      from public.requests r, jsonb_array_elements(r.items) l
     where r.requester_id=new.requester_id and r.created_at >= since
       and (l->>'category')=cat
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number';
    asked := (wanted->>cat)::int;
    if used + asked > q.max_units then
      raise exception 'الحد المسموح لك في القسم ده % وحدة في الفترة الحالية، استخدمت % والمتبقي %. قلل العدد أو كلمي مسؤولة المركز.',
        q.max_units, used, greatest(q.max_units-used,0) using errcode='P0002';
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function private.enforce_servant_quota() from public,anon,authenticated;

create or replace function public.servant_usage(p_servant uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(category, used),'{}'::jsonb) from (
    select l->>'category' as category, sum((l->>'quantity')::int) as used
      from public.requests r
      cross join lateral jsonb_array_elements(r.items) l
      join public.profiles p on p.id=r.requester_id
      join public.service_periods s on s.id=p.period_id
     where r.requester_id=p_servant and r.created_at >= s.starts_on
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number'
     group by 1) x;
$$;
revoke execute on function public.servant_usage(uuid) from public,anon;
grant execute on function public.servant_usage(uuid) to authenticated;
commit;
