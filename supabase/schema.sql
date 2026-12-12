begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check(length(trim(full_name)) between 1 and 120),
  role text not null default 'servant' check(role in ('servant','admin')),
  username text unique check(username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  active boolean not null default true,
  allowed_days int[] not null default '{}' check(allowed_days <@ array[1,2,3,4,5,6,7] and array_position(allowed_days,null) is null)
);
create unique index single_administrator on public.profiles(role) where role = 'admin';
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select,update(allowed_days) on public.profiles to authenticated;
create policy read_own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create function private.is_member(need_admin boolean) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=(select auth.uid()) and active and (not need_admin or role='admin'));
$$;
revoke execute on function private.is_member(boolean) from public;
grant execute on function private.is_member(boolean) to authenticated;
create policy admin_see_servants on public.profiles for select to authenticated using (role='servant' and (select private.is_member(true)));
create policy admin_edit_servant_days on public.profiles for update to authenticated using (role='servant' and (select private.is_member(true))) with check (role='servant' and (select private.is_member(true)));
create table public.catalog_categories (key text primary key);
insert into public.catalog_categories(key) values ('masks'),('puppets'),('games'),('materials'),('tools'),('av'),('paper'),('supplies'),('costumes');
alter table public.catalog_categories enable row level security;
revoke all on public.catalog_categories from public, anon, authenticated;
grant select on public.catalog_categories to authenticated;
create policy members_read_categories on public.catalog_categories for select to authenticated using ((select private.is_member(false)));
create table public.items (
  id uuid primary key default gen_random_uuid(),
  category text not null references public.catalog_categories(key),
  title text not null check(length(trim(title)) between 1 and 120),
  description text check(length(description)<=1500),
  occasion text check(length(occasion)<=120),
  status text not null default 'available' check(status in ('available','borrowed','maintenance')),
  copies int not null default 1 check(copies between 0 and 9999),
  held integer not null default 0 check(held between 0 and copies),
  available_copies int generated always as (case when status='available' then copies-held else 0 end) stored,
  image_paths text[] not null default '{}' check(cardinality(image_paths)<=20),
  image_path text, video_path text, audio_path text,
  video_link text check(length(video_link)<=1800 and video_link ~ '^https://'),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.items enable row level security;
revoke all on public.items from public, anon, authenticated;
grant select on public.items to authenticated;
grant insert(category,title,description,occasion,status,copies,image_paths,image_path,video_path,audio_path,video_link,sort_order),
      update(category,title,description,occasion,status,copies,image_paths,image_path,video_path,audio_path,video_link,sort_order) on public.items to authenticated;
create policy members_read_items on public.items for select to authenticated using ((select private.is_member(false)));
create policy admin_insert_items on public.items for insert to authenticated with check ((select private.is_member(true)));
create policy admin_update_items on public.items for update to authenticated using ((select private.is_member(true))) with check ((select private.is_member(true)));
create function private.valid_request_items(items jsonb) returns boolean
language plpgsql stable set search_path='' as $$
declare row_item jsonb;
begin
  if jsonb_typeof(items) is distinct from 'array' then return false; end if;
  if jsonb_array_length(items) not between 1 and 30 then return false; end if;
  for row_item in select value from jsonb_array_elements(items) loop
    if jsonb_typeof(row_item) is distinct from 'object' then return false; end if;
    if jsonb_typeof(row_item->'category') is distinct from 'string'
       or (row_item->>'category' <> 'other' and not exists (select 1 from public.catalog_categories where key = row_item->>'category'))
       or jsonb_typeof(row_item->'item_name') is distinct from 'string'
       or length(btrim(row_item->>'item_name')) not between 1 and 160
       or jsonb_typeof(row_item->'details') is distinct from 'string'
       or length(row_item->>'details') > 1500
       or not (row_item ? 'quantity')
       or jsonb_typeof(row_item->'quantity') not in ('null','number')
       or row_item - array['category','item_name','quantity','details','item_id'] <> '{}'::jsonb
       then return false; end if;
    if row_item ? 'item_id' and (jsonb_typeof(row_item->'item_id') is distinct from 'string' or (row_item->>'item_id') !~ '^[0-9a-fA-F-]{36}$' or jsonb_typeof(row_item->'quantity') <> 'number') then return false; end if;
    if jsonb_typeof(row_item->'quantity') = 'number' and (row_item->>'quantity' !~ '^[1-9][0-9]{0,4}$') then return false; end if;
  end loop;
  return true;
end;
$$;
revoke execute on function private.valid_request_items(jsonb) from public;
grant execute on function private.valid_request_items(jsonb) to authenticated;
create table public.service_weekdays (isodow integer primary key check(isodow between 1 and 7));
insert into public.service_weekdays values (5),(6),(7);
alter table public.service_weekdays enable row level security;
revoke all on public.service_weekdays from public, anon, authenticated;
grant select on public.service_weekdays to authenticated;
create policy members_read_service_days on public.service_weekdays for select to authenticated using ((select private.is_member(false)));
create table public.service_occasions (day date primary key, label text not null check(length(btrim(label)) between 1 and 120));
alter table public.service_occasions enable row level security;
revoke all on public.service_occasions from public, anon, authenticated;
grant select,insert,update,delete on public.service_occasions to authenticated;
create policy members_read_occasions on public.service_occasions for select to authenticated using ((select private.is_member(false)));
create policy admin_change_occasions on public.service_occasions for all to authenticated using ((select private.is_member(true))) with check ((select private.is_member(true)));
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid() references public.profiles(id),
  requester_name text not null check(length(trim(requester_name)) between 1 and 120),
  period text not null check(period in ('week','month','year','other')),
  needed_on date not null,
  lesson text not null check(length(btrim(lesson)) between 1 and 160),
  items jsonb not null,
  created_at timestamptz not null default now()
);
create function private.reserve_request() returns trigger language plpgsql security definer set search_path='' as $$
declare target record; row_item jsonb; actual record; updated_items jsonb := '[]';
begin
  if not private.is_member(false) then raise exception 'not a centre member' using errcode='42501'; end if;
  if not private.valid_request_items(new.items) then raise exception 'invalid request items' using errcode='22023'; end if;
  if new.needed_on < (now() at time zone 'Africa/Cairo')::date or (not exists(select 1 from public.service_occasions where day=new.needed_on) and not exists(select 1 from public.service_weekdays d join public.profiles p on p.id=(select auth.uid()) where d.isodow=extract(isodow from new.needed_on) and (p.role='admin' or d.isodow=any(p.allowed_days)))) then raise exception 'unavailable service date' using errcode='22023'; end if;
  new.lesson := btrim(new.lesson);
  select full_name into new.requester_name from public.profiles where id=(select auth.uid());
  for target in
    select (j->>'item_id')::uuid as id, sum((j->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(new.items) as lines(j) where j ? 'item_id'
    group by 1 order by 1
  loop
    update public.items set held=held+target.qty where id=target.id and available_copies>=target.qty;
    if not found then raise exception 'insufficient catalogue stock' using errcode='P0001'; end if;
  end loop;
  for row_item in select value from jsonb_array_elements(new.items) loop
    if row_item ? 'item_id' then
      select title,category into strict actual from public.items where id=(row_item->>'item_id')::uuid;
      row_item := row_item || jsonb_build_object('category',actual.category,'item_name',actual.title,'state','pending');
    else
      row_item := row_item || jsonb_build_object('state','unreserved');
    end if;
    updated_items := updated_items || jsonb_build_array(row_item);
  end loop;
  new.items := updated_items;
  return new;
end;
$$;
revoke execute on function private.reserve_request() from public;
create trigger reserve_request before insert on public.requests for each row execute function private.reserve_request();
create function public.set_request_line_state(p_request uuid, p_line integer, p_next text) returns text
language plpgsql security definer set search_path='' as $$
declare current_items jsonb; item jsonb; previous text;
begin
  if not private.is_member(true) then raise exception 'admin only' using errcode='42501'; end if;
  if p_line is null or p_line < 0 or p_next is null then raise exception 'invalid line' using errcode='22023'; end if;
  select items into current_items from public.requests where id=p_request for update;
  item := current_items->p_line;
  if item is null then raise exception 'missing line' using errcode='22023'; end if;
  previous := item->>'state';
  if previous=p_next then return previous; end if;
  if not ((previous='pending' and p_next in ('approved','cancelled')) or
          (previous='approved' and p_next in ('handed_over','cancelled')) or
          (previous='handed_over' and p_next in ('returned','consumed'))) then
    raise exception 'invalid status transition' using errcode='22023';
  end if;
  if p_next in ('cancelled','returned','consumed') then
    update public.items set held=held-(item->>'quantity')::integer,
      copies=copies-case when p_next='consumed' then (item->>'quantity')::integer else 0 end
      where id=(item->>'item_id')::uuid and held>=(item->>'quantity')::integer;
    if not found then raise exception 'stock ledger mismatch'; end if;
  end if;
  update public.requests set items=jsonb_set(current_items,array[p_line::text,'state'],to_jsonb(p_next)) where id=p_request;
  return p_next;
end;
$$;
revoke execute on function public.set_request_line_state(uuid,integer,text) from public, anon;
grant execute on function public.set_request_line_state(uuid,integer,text) to authenticated;
alter table public.requests enable row level security;
revoke all on public.requests from public, anon, authenticated;
grant select on public.requests to authenticated;
grant insert(period,needed_on,lesson,items) on public.requests to authenticated;
create policy members_send_request on public.requests for insert to authenticated with check ((select private.is_member(false)) and requester_id=(select auth.uid()));
create policy members_read_requests on public.requests for select to authenticated using ((select private.is_member(true)) or ((select private.is_member(false)) and requester_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('catalog-media','catalog-media',false,41943040,array['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp4','audio/ogg','audio/wav']);
create policy members_read_media on storage.objects for select to authenticated using (bucket_id='catalog-media' and (select private.is_member(false)));
create policy admin_add_media on storage.objects for insert to authenticated with check (bucket_id='catalog-media' and (select private.is_member(true)));
create policy admin_remove_media on storage.objects for delete to authenticated using (bucket_id='catalog-media' and (select private.is_member(true)));
create function public.sheet_export_snapshot() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('refreshed_at',now(),
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'requester_name',r.requester_name,'period',r.period,'needed_on',r.needed_on,'lesson',r.lesson,'items',r.items,'created_at',r.created_at) order by r.created_at desc,r.id) from public.requests r),'[]'::jsonb),
    'stock',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'category',i.category,'title',i.title,'total',i.copies,'held',i.held,'available',i.available_copies) order by i.category,i.title,i.id) from public.items i),'[]'::jsonb));
$$;
revoke execute on function public.sheet_export_snapshot() from public, anon, authenticated;
grant select on public.requests,public.items to service_role;
grant select,insert,update on public.profiles to service_role;
grant execute on function public.sheet_export_snapshot() to service_role;
create table public.announcements(id uuid primary key default gen_random_uuid(),body text not null check(length(btrim(body)) between 1 and 280),posted_at timestamptz not null default now(),live boolean not null default true);
create unique index announcements_single_live on public.announcements(live) where live;
alter table public.announcements enable row level security;
revoke all on public.announcements from public, anon, authenticated;
grant select on public.announcements to authenticated;
create policy announcements_for_members on public.announcements for select to authenticated using ((select private.is_member(true)) or (live and (select private.is_member(false))));
create function public.set_announcement(p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_member(true) then raise exception 'admin only' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(4900251);
  update public.announcements set live=false where live;
  if p_body is not null then insert into public.announcements(body) values(btrim(p_body)); end if;
  delete from public.announcements where id in (select id from public.announcements where not live order by posted_at desc,id offset 7);
end;
$$;
revoke execute on function public.set_announcement(text) from public,anon;
grant execute on function public.set_announcement(text) to authenticated;
create table public.announcement_receipts(announcement_id uuid not null references public.announcements on delete cascade,servant_id uuid not null references public.profiles on delete cascade,seen_at timestamptz,primary key(announcement_id,servant_id));
alter table public.announcement_receipts enable row level security;
revoke all on public.announcement_receipts from public,anon,authenticated;
grant select on public.announcement_receipts to authenticated;
create policy announcement_admin_receipts on public.announcement_receipts for select to authenticated using ((select private.is_member(true)));
create function private.announcement_audience() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.announcement_receipts(announcement_id,servant_id) select new.id,id from public.profiles where role='servant' and active on conflict do nothing;
 return new;
end;
$$;
revoke execute on function private.announcement_audience() from public;
create trigger announcement_audience after insert on public.announcements for each row execute function private.announcement_audience();
create function public.mark_announcement_seen(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=(select auth.uid()) and active and role='servant') then return; end if;
 if not exists(select 1 from public.announcements where id=p_id and live) then return; end if;
 insert into public.announcement_receipts(announcement_id,servant_id,seen_at) values(p_id,(select auth.uid()),now())
 on conflict(announcement_id,servant_id) do update set seen_at=excluded.seen_at where public.announcement_receipts.seen_at is null;
end;
$$;
revoke execute on function public.mark_announcement_seen(uuid) from public,anon;
grant execute on function public.mark_announcement_seen(uuid) to authenticated;
create table public.curriculum_lessons(id uuid primary key default gen_random_uuid(),period text not null check(period in ('week','month','year','other')),title text not null check(length(btrim(title)) between 1 and 160),active boolean not null default true);
create unique index curriculum_unique_period_title on public.curriculum_lessons(period,lower(btrim(title)));
alter table public.curriculum_lessons enable row level security;
revoke all on public.curriculum_lessons from public,anon,authenticated;
grant select,insert,update(active) on public.curriculum_lessons to authenticated;
create policy members_curriculum_lessons on public.curriculum_lessons for select to authenticated using ((select private.is_member(true)) or (active and (select private.is_member(false))));
create policy admin_curriculum_add on public.curriculum_lessons for insert to authenticated with check ((select private.is_member(true)));
create policy admin_curriculum_archive on public.curriculum_lessons for update to authenticated using ((select private.is_member(true))) with check ((select private.is_member(true)));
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
