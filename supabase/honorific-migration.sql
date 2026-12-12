-- Honorific chosen by the administrator for each servant: أنكل or ميس, or none.
-- The administrator writes it directly; servants can only read their own row.
begin;
alter table public.profiles add column if not exists honorific text;
alter table public.profiles drop constraint if exists profiles_honorific_check;
alter table public.profiles add constraint profiles_honorific_check check (honorific is null or honorific in ('ankel','miss'));
grant update(honorific) on public.profiles to authenticated;
commit;
