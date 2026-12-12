begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check(length(trim(full_name)) between 1 and 120),
  role text not null default 'servant' check(role in ('servant','admin'))
);
create unique index single_administrator on public.profiles(role) where role = 'admin';
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
create policy read_own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create function private.is_member(need_admin boolean) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=(select auth.uid()) and (not need_admin or role='admin'));
$$;
revoke execute on function private.is_member(boolean) from public;
grant execute on function private.is_member(boolean) to authenticated;
create table public.items (
  id uuid primary key default gen_random_uuid(),
  category text not null check(category in ('masks','puppets','games','materials','tools')),
  title text not null check(length(trim(title)) between 1 and 120),
  description text check(length(description)<=1500),
  stage text check(stage in ('ابتدائي','إعدادي','ثانوي','شباب')),
  occasion text check(length(occasion)<=120),
  status text not null default 'available' check(status in ('available','borrowed','maintenance')),
  copies int not null default 1 check(copies between 0 and 9999),
  image_path text, video_path text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.items enable row level security;
revoke all on public.items from public, anon, authenticated;
grant select, insert, update on public.items to authenticated;
create policy members_read_items on public.items for select to authenticated using ((select private.is_member(false)));
create policy admin_insert_items on public.items for insert to authenticated with check ((select private.is_member(true)));
create policy admin_update_items on public.items for update to authenticated using ((select private.is_member(true))) with check ((select private.is_member(true)));
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid() references public.profiles(id),
  requester_name text not null check(length(trim(requester_name)) between 1 and 120),
  period text not null check(period in ('week','month','year','other')),
  needed_on date,
  category text not null check(category in ('masks','puppets','games','materials','tools','other')),
  item_name text not null check(length(trim(item_name)) between 1 and 160),
  quantity integer check(quantity between 1 and 99999),
  details text not null default '' check(length(details)<=1500),
  created_at timestamptz not null default now()
);
create function private.attach_requester_name() returns trigger language plpgsql set search_path='' as $$
begin
  select full_name into new.requester_name from public.profiles where id=(select auth.uid());
  return new;
end;
$$;
revoke execute on function private.attach_requester_name() from public;
create trigger attach_requester_name before insert on public.requests for each row execute function private.attach_requester_name();
alter table public.requests enable row level security;
revoke all on public.requests from public, anon, authenticated;
grant select on public.requests to authenticated;
grant insert(requester_name,period,needed_on,category,item_name,quantity,details) on public.requests to authenticated;
create policy members_send_request on public.requests for insert to authenticated with check ((select private.is_member(false)) and requester_id=(select auth.uid()));
create policy admin_read_requests on public.requests for select to authenticated using ((select private.is_member(true)));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('catalog-media','catalog-media',false,41943040,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
create policy members_read_media on storage.objects for select to authenticated using (bucket_id='catalog-media' and (select private.is_member(false)));
create policy admin_add_media on storage.objects for insert to authenticated with check (bucket_id='catalog-media' and (select private.is_member(true)));
create policy admin_remove_media on storage.objects for delete to authenticated using (bucket_id='catalog-media' and (select private.is_member(true)));
commit;
