-- Per-section visibility of counts, and per-servant consumption quotas.
begin;

alter table public.catalog_categories add column if not exists show_counts boolean not null default true;
update public.catalog_categories set show_counts=false where key='paper';
grant update(show_counts) on public.catalog_categories to authenticated;
drop policy if exists admin_edit_categories on public.catalog_categories;
create policy admin_edit_categories on public.catalog_categories for update to authenticated
  using ((select private.is_member(true))) with check ((select private.is_member(true)));

create table if not exists public.servant_quotas (
  servant_id uuid not null references public.profiles(id) on delete cascade,
  category text not null references public.catalog_categories(key),
  max_units int not null check (max_units between 0 and 9999),
  reset_at timestamptz not null default now(),
  primary key (servant_id, category)
);
alter table public.servant_quotas enable row level security;
revoke all on public.servant_quotas from public, anon, authenticated;
grant select,insert,update,delete on public.servant_quotas to authenticated;
drop policy if exists admin_quotas on public.servant_quotas;
create policy admin_quotas on public.servant_quotas for all to authenticated
  using ((select private.is_member(true))) with check ((select private.is_member(true)));

create or replace function private.enforce_servant_quota() returns trigger
language plpgsql security definer set search_path='' as $$
declare line jsonb; q record; used int; asked int; wanted jsonb := '{}'::jsonb; cat text; qty int;
begin
  for line in select value from jsonb_array_elements(new.items) loop
    cat := line->>'category';
    if cat is null or cat = 'other' or jsonb_typeof(line->'quantity') <> 'number' then continue; end if;
    qty := (line->>'quantity')::int;
    wanted := jsonb_set(wanted, array[cat], to_jsonb(coalesce((wanted->>cat)::int,0)+qty));
  end loop;
  for cat in select jsonb_object_keys(wanted) loop
    select max_units, reset_at into q from public.servant_quotas where servant_id=new.requester_id and category=cat;
    if not found then continue; end if;
    select coalesce(sum((l->>'quantity')::int),0) into used
      from public.requests r, jsonb_array_elements(r.items) l
     where r.requester_id=new.requester_id and r.created_at >= q.reset_at
       and (l->>'category')=cat
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number';
    asked := (wanted->>cat)::int;
    if used + asked > q.max_units then
      raise exception 'الحد المسموح لك في القسم ده % وحدة، استخدمت % والمتبقي %. قلل العدد أو كلمي مسؤولة المركز.',
        q.max_units, used, greatest(q.max_units-used,0) using errcode='P0002';
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function private.enforce_servant_quota() from public,anon,authenticated;
drop trigger if exists enforce_servant_quota on public.requests;
create trigger enforce_servant_quota before insert on public.requests
  for each row execute function private.enforce_servant_quota();

-- what a servant has used per section, for the admin screen
create or replace function public.servant_usage(p_servant uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(category, used), '{}'::jsonb) from (
    select l->>'category' as category, sum((l->>'quantity')::int) as used
      from public.requests r
      cross join lateral jsonb_array_elements(r.items) l
      join public.servant_quotas q on q.servant_id=r.requester_id and q.category=(l->>'category')
     where r.requester_id=p_servant and r.created_at >= q.reset_at
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number'
     group by 1) x;
$$;
revoke execute on function public.servant_usage(uuid) from public,anon;
grant execute on function public.servant_usage(uuid) to authenticated;
commit;
