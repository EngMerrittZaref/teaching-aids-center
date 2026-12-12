-- Servant duties: plain servant, period responsible, centre responsible.
-- The centre responsible sees every request and records handovers; everyone else
-- keeps seeing only their own requests. Merritt (admin) keeps full control.
begin;

alter table public.profiles add column if not exists duty text not null default 'servant';
alter table public.profiles drop constraint if exists profiles_duty_check;
alter table public.profiles add constraint profiles_duty_check check (duty in ('servant','period','centre'));

create or replace function private.has_duty(p_duty text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=(select auth.uid()) and active and duty=p_duty);
$$;
revoke execute on function private.has_duty(text) from public;
grant execute on function private.has_duty(text) to authenticated;

drop policy if exists members_read_requests on public.requests;
create policy members_read_requests on public.requests for select to authenticated using (
  (select private.is_member(true))
  or (select private.has_duty('centre'))
  or ((select private.is_member(false)) and requester_id=(select auth.uid()))
);

create or replace function public.set_request_line_state(p_request uuid, p_line integer, p_next text) returns text
language plpgsql security definer set search_path='' as $$
declare current_items jsonb; item jsonb; previous text; is_admin boolean;
begin
  is_admin := private.is_member(true);
  if not (is_admin or private.has_duty('centre')) then raise exception 'not allowed' using errcode='42501'; end if;
  if p_line is null or p_line < 0 or p_next is null then raise exception 'invalid line' using errcode='22023'; end if;
  select items into current_items from public.requests where id=p_request for update;
  item := current_items->p_line;
  if item is null then raise exception 'missing line' using errcode='22023'; end if;
  previous := item->>'state';
  if previous=p_next then return previous; end if;
  if is_admin then
    if not ((previous='pending' and p_next in ('approved','cancelled')) or
            (previous='approved' and p_next in ('handed_over','cancelled')) or
            (previous='handed_over' and p_next in ('returned','consumed'))) then
      raise exception 'invalid status transition' using errcode='22023';
    end if;
  else
    -- the centre responsible only records handing items out and taking them back
    if not ((previous in ('pending','approved','unreserved') and p_next='handed_over') or
            (previous='handed_over' and p_next='returned')) then
      raise exception 'invalid status transition' using errcode='22023';
    end if;
  end if;
  if p_next in ('cancelled','returned','consumed') and item ? 'item_id' then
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
commit;
