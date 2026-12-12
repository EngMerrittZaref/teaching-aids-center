-- Scheduled private backup of the centre's data (catalogue, curriculum, occasions,
-- announcements, servants' records without any password material, requests).
-- Runs inside the centre's own Supabase project via pg_cron, so it needs no
-- outside service and no person to press anything.
begin;

create table if not exists public.backup_snapshots (
  id bigserial primary key,
  taken_at timestamptz not null default now(),
  kind text not null default 'auto',
  payload jsonb not null
);
create index if not exists backup_snapshots_taken_at_idx on public.backup_snapshots (taken_at desc);
alter table public.backup_snapshots enable row level security;
revoke all on public.backup_snapshots from public, anon, authenticated;
grant select,insert on public.backup_snapshots to service_role;
grant usage,select on sequence public.backup_snapshots_id_seq to service_role;

-- Full snapshot. Deliberately contains no passwords, no password hashes and no
-- auth rows: servants' logins are re-issued by the administrator after a restore.
create or replace function public.backup_snapshot() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'schema_version',1,
    'categories',coalesce((select jsonb_agg(jsonb_build_object('key',c.key) order by c.key) from public.catalog_categories c),'[]'::jsonb),
    'service_weekdays',coalesce((select jsonb_agg(w.isodow order by w.isodow) from public.service_weekdays w),'[]'::jsonb),
    'occasions',coalesce((select jsonb_agg(jsonb_build_object('day',o.day,'label',o.label,'starts_at',o.starts_at,'segment',o.segment) order by o.day) from public.service_occasions o),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(jsonb_build_object(
        'id',i.id,'category',i.category,'title',i.title,'description',i.description,
        'occasion',i.occasion,'status',i.status,'copies',i.copies,'held',i.held,
        'image_paths',i.image_paths,'image_path',i.image_path,'video_path',i.video_path,
        'audio_path',i.audio_path,'video_link',i.video_link,'sort_order',i.sort_order,
        'created_at',i.created_at) order by i.created_at,i.id) from public.items i),'[]'::jsonb),
    'curriculum',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'period',l.period,'title',l.title,'active',l.active) order by l.title,l.id) from public.curriculum_lessons l),'[]'::jsonb),
    'announcements',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'body',a.body,'posted_at',a.posted_at,'live',a.live) order by a.posted_at,a.id) from public.announcements a),'[]'::jsonb),
    'servants',coalesce((select jsonb_agg(jsonb_build_object('full_name',p.full_name,'username',p.username,'role',p.role,'active',p.active,'allowed_days',p.allowed_days) order by p.username) from public.profiles p where p.username is not null),'[]'::jsonb),
    'requests',coalesce((select jsonb_agg(jsonb_build_object(
        'id',r.id,'requester_username',p.username,'requester_name',r.requester_name,
        'period',r.period,'needed_on',r.needed_on,'lesson',r.lesson,'items',r.items,
        'created_at',r.created_at,'occasion_day',r.occasion_day,'occasion_name',r.occasion_name,
        'occasion_time',r.occasion_time,'occasion_segment',r.occasion_segment,'sector',r.sector)
        order by r.created_at,r.id)
      from public.requests r left join public.profiles p on p.id=r.requester_id),'[]'::jsonb),
    'media',coalesce((select jsonb_agg(jsonb_build_object('name',o.name,'size',(o.metadata->>'size')::bigint,'mimetype',o.metadata->>'mimetype','updated_at',o.updated_at) order by o.name) from storage.objects o where o.bucket_id='catalog-media'),'[]'::jsonb)
  );
$$;
revoke execute on function public.backup_snapshot() from public,anon,authenticated;
grant execute on function public.backup_snapshot() to service_role;

-- Takes a snapshot, stores it, and prunes: everything from the last 7 days is kept,
-- then one snapshot per day for 30 days, older ones are dropped.
create or replace function private.take_backup(p_kind text default 'auto') returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_payload jsonb;
begin
  v_payload := public.backup_snapshot();
  insert into public.backup_snapshots(kind,payload) values (coalesce(p_kind,'auto'),v_payload);
  delete from public.backup_snapshots b
   where b.id not in (
     select x.id from (
       select id,(taken_at at time zone 'Africa/Cairo')::date as d,
              row_number() over (partition by (taken_at at time zone 'Africa/Cairo')::date order by taken_at) as rn
         from public.backup_snapshots) x
      where x.d >= (now() at time zone 'Africa/Cairo')::date - 7
         or (x.rn = 1 and x.d >= (now() at time zone 'Africa/Cairo')::date - 30));
  return v_payload;
end;
$$;
revoke execute on function private.take_backup(text) from public,anon,authenticated;

-- Used by the private off-platform copy (daily file in the administrator's own storage).
create or replace function public.backup_now() returns jsonb
language sql security definer set search_path='' as $$
  select private.take_backup('export');
$$;
revoke execute on function public.backup_now() from public,anon,authenticated;
grant execute on function public.backup_now() to service_role;

create or replace function public.last_backup_at() returns timestamptz
language sql stable security definer set search_path='' as $$
  select max(taken_at) from public.backup_snapshots;
$$;
revoke execute on function public.last_backup_at() from public,anon,authenticated;
grant execute on function public.last_backup_at() to service_role;

create extension if not exists pg_cron;
select cron.unschedule('bezalel-hourly-backup') where exists (select 1 from cron.job where jobname='bezalel-hourly-backup');
select cron.schedule('bezalel-hourly-backup','5 * * * *',$$select private.take_backup('auto')$$);
commit;
