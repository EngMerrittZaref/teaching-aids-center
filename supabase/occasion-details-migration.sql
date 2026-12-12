begin;
alter table public.service_occasions add column starts_at time, add column segment text check(length(btrim(segment)) between 1 and 300);
alter table public.requests add column occasion_day date, add column occasion_name text, add column occasion_time time, add column occasion_segment text, add column sector text check(length(btrim(sector)) between 1 and 120);
grant insert(occasion_day,sector) on public.requests to authenticated;
create function private.snapshot_occasion() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.occasion_day is not null then
    if new.occasion_day <> new.needed_on then raise exception 'occasion and request dates differ' using errcode='22023'; end if;
    select label,starts_at,segment into new.occasion_name,new.occasion_time,new.occasion_segment from public.service_occasions where day=new.occasion_day;
    if not found then raise exception 'occasion unavailable' using errcode='22023'; end if;
    new.sector:=nullif(btrim(new.sector),'');
  else
    new.sector:=null;
  end if;
  return new;
end;
$$;
revoke execute on function private.snapshot_occasion() from public;
create trigger snapshot_occasion before insert on public.requests for each row execute function private.snapshot_occasion();
create or replace function public.sheet_export_snapshot() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('refreshed_at',now(),
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'requester_name',r.requester_name,'period',r.period,'needed_on',r.needed_on,'lesson',r.lesson,'occasion_name',r.occasion_name,'occasion_time',r.occasion_time,'occasion_segment',r.occasion_segment,'sector',r.sector,'items',r.items,'created_at',r.created_at) order by r.created_at desc,r.id) from public.requests r),'[]'::jsonb),
    'stock',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'category',i.category,'title',i.title,'total',i.copies,'held',i.held,'available',i.available_copies) order by i.category,i.title,i.id) from public.items i),'[]'::jsonb));
$$;
commit;
