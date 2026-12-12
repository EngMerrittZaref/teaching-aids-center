begin;
alter table public.service_periods alter column starts_on drop not null;
alter table public.service_periods add column if not exists sort_order int not null default 100;

insert into public.service_periods(name,sort_order) values
 ('بيبي كلاس',10),('حضانة',20),('أولى',30),('تانية',40),('تالتة',50),('رابعة',60),
 ('خامسة',70),('سادسة',80),('إعدادي',90),('ثانوي',100),('شباب',110)
on conflict (name) do nothing;

alter table public.servant_quotas add column if not exists reset_mode text not null default 'stage'
  check (reset_mode in ('stage','monthly'));
alter table public.servant_quotas add column if not exists reset_at timestamptz not null default now();

create or replace function private.enforce_servant_quota() returns trigger
language plpgsql security definer set search_path='' as $$
declare line jsonb; q record; used int; asked int; wanted jsonb := '{}'::jsonb; cat text; qty int;
        per uuid; served int; cap int; since timestamptz;
begin
  select period_id, served_count into per, served from public.profiles where id=new.requester_id;
  for line in select value from jsonb_array_elements(new.items) loop
    cat := line->>'category';
    if cat is null or cat='other' or jsonb_typeof(line->'quantity')<>'number' then continue; end if;
    qty := (line->>'quantity')::int;
    wanted := jsonb_set(wanted, array[cat], to_jsonb(coalesce((wanted->>cat)::int,0)+qty));
  end loop;
  for cat in select jsonb_object_keys(wanted) loop
    select max_units, per_child, reset_mode, reset_at into q
      from public.servant_quotas
     where servant_id=new.requester_id and category=cat and period_id is not distinct from per;
    if not found then continue; end if;
    cap := coalesce(q.max_units, case when q.per_child is not null then floor(q.per_child * coalesce(served,0))::int end);
    if cap is null then continue; end if;
    since := case when q.reset_mode='monthly' then greatest(q.reset_at, date_trunc('month', now())) else q.reset_at end;
    select coalesce(sum((l->>'quantity')::int),0) into used
      from public.requests r, jsonb_array_elements(r.items) l
     where r.requester_id=new.requester_id and r.created_at >= since
       and (l->>'category')=cat
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number';
    asked := (wanted->>cat)::int;
    if used + asked > cap then
      raise exception 'الحد المسموح لك في القسم ده % وحدة، استخدمت % والمتبقي %. قلل العدد أو كلمي مسؤولة المركز.',
        cap, used, greatest(cap-used,0) using errcode='P0002';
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
      join public.servant_quotas q on q.servant_id=r.requester_id
           and q.category=(l->>'category')
           and q.period_id is not distinct from (select period_id from public.profiles where id=p_servant)
     where r.requester_id=p_servant
       and r.created_at >= case when q.reset_mode='monthly' then greatest(q.reset_at, date_trunc('month', now())) else q.reset_at end
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number'
     group by 1) x;
$$;
revoke execute on function public.servant_usage(uuid) from public,anon;
grant execute on function public.servant_usage(uuid) to authenticated;
commit;
