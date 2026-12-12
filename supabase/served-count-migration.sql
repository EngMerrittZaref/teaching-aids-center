begin;
alter table public.profiles add column if not exists served_count int check (served_count is null or served_count between 0 and 999);
grant update(served_count) on public.profiles to authenticated;

alter table public.servant_quotas alter column max_units drop not null;
alter table public.servant_quotas add column if not exists per_child numeric(6,2) check (per_child is null or per_child >= 0);

create or replace function private.enforce_servant_quota() returns trigger
language plpgsql security definer set search_path='' as $$
declare line jsonb; q record; used int; asked int; wanted jsonb := '{}'::jsonb; cat text; qty int;
        per uuid; since date; served int; cap int;
begin
  select period_id, served_count into per, served from public.profiles where id=new.requester_id;
  if per is null then return new; end if;
  select starts_on into since from public.service_periods where id=per;
  for line in select value from jsonb_array_elements(new.items) loop
    cat := line->>'category';
    if cat is null or cat='other' or jsonb_typeof(line->'quantity')<>'number' then continue; end if;
    qty := (line->>'quantity')::int;
    wanted := jsonb_set(wanted, array[cat], to_jsonb(coalesce((wanted->>cat)::int,0)+qty));
  end loop;
  for cat in select jsonb_object_keys(wanted) loop
    select max_units, per_child into q from public.servant_quotas where servant_id=new.requester_id and period_id=per and category=cat;
    if not found then continue; end if;
    cap := coalesce(q.max_units, case when q.per_child is not null then floor(q.per_child * coalesce(served,0))::int end);
    if cap is null then continue; end if;
    select coalesce(sum((l->>'quantity')::int),0) into used
      from public.requests r, jsonb_array_elements(r.items) l
     where r.requester_id=new.requester_id and r.created_at >= since
       and (l->>'category')=cat
       and (l->>'state') in ('pending','approved','handed_over','consumed')
       and jsonb_typeof(l->'quantity')='number';
    asked := (wanted->>cat)::int;
    if used + asked > cap then
      raise exception 'الحد المسموح لك في القسم ده % وحدة في الفترة الحالية، استخدمت % والمتبقي %. قلل العدد أو كلمي مسؤولة المركز.',
        cap, used, greatest(cap-used,0) using errcode='P0002';
    end if;
  end loop;
  return new;
end;
$$;
commit;
