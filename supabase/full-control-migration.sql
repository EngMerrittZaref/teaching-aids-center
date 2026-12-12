-- Let the administrator edit and delete every kind of record, safely:
-- a delete never strands a photo and never leaves a request pointing at nothing.
begin;

-- catalogue items
grant delete on public.items to authenticated;
drop policy if exists admin_delete_items on public.items;
create policy admin_delete_items on public.items for delete to authenticated using ((select private.is_member(true)));

create or replace function public.delete_item(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_open int;
begin
  if not private.is_member(true) then raise exception 'admin only' using errcode='42501'; end if;
  select count(*) into v_open from public.requests r, jsonb_array_elements(r.items) line
   where (line->>'item_id')::uuid = p_id and (line->>'state') in ('pending','approved','handed_over');
  if v_open > 0 then
    raise exception 'العنصر محجوز في % طلب لسه مفتوح. الغي الطلبات دي الأول.', v_open using errcode='23503';
  end if;
  delete from public.items where id=p_id;
end;
$$;
revoke execute on function public.delete_item(uuid) from public,anon;
grant execute on function public.delete_item(uuid) to authenticated;

-- requests: deleting one puts its reserved stock back
grant delete on public.requests to authenticated;
drop policy if exists admin_delete_requests on public.requests;
create policy admin_delete_requests on public.requests for delete to authenticated using ((select private.is_member(true)));

create or replace function public.delete_request(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_items jsonb; line jsonb;
begin
  if not private.is_member(true) then raise exception 'admin only' using errcode='42501'; end if;
  select items into v_items from public.requests where id=p_id for update;
  if v_items is null then return; end if;
  for line in select value from jsonb_array_elements(v_items) loop
    if line ? 'item_id' and (line->>'state') in ('pending','approved','handed_over') then
      update public.items set held=greatest(held-(line->>'quantity')::integer,0)
       where id=(line->>'item_id')::uuid;
    end if;
  end loop;
  delete from public.requests where id=p_id;
end;
$$;
revoke execute on function public.delete_request(uuid) from public,anon;
grant execute on function public.delete_request(uuid) to authenticated;

-- curriculum lessons: edit the title too, and delete
grant delete,update(title,period) on public.curriculum_lessons to authenticated;
drop policy if exists admin_curriculum_delete on public.curriculum_lessons;
create policy admin_curriculum_delete on public.curriculum_lessons for delete to authenticated using ((select private.is_member(true)));

-- announcements: delete an archived one
grant delete on public.announcements to authenticated;
drop policy if exists admin_delete_announcements on public.announcements;
create policy admin_delete_announcements on public.announcements for delete to authenticated using ((select private.is_member(true)));

-- servants: delete the account itself, but never the administrator and never
-- one who still has requests on record (those requests are her history).
create or replace function public.delete_servant(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_role text; v_requests int;
begin
  if not private.is_member(true) then raise exception 'admin only' using errcode='42501'; end if;
  select role into v_role from public.profiles where id=p_id;
  if v_role is null then return; end if;
  if v_role <> 'servant' then raise exception 'مينفعش تحذف حساب المسؤولة.' using errcode='42501'; end if;
  select count(*) into v_requests from public.requests where requester_id=p_id;
  if v_requests > 0 then
    raise exception 'الخادم ده عنده % طلب مسجل. استخدمي «إيقاف الحساب» بدل الحذف عشان الطلبات تفضل محفوظة.', v_requests using errcode='23503';
  end if;
  delete from auth.users where id=p_id;
end;
$$;
revoke execute on function public.delete_servant(uuid) from public,anon;
grant execute on function public.delete_servant(uuid) to authenticated;

commit;
