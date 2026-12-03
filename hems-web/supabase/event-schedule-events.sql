-- Install before the matching UI. Events are planning only: no stock is reserved.
-- Existing lists, RLS, reservations, dispatch and return functions are not replaced.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
declare fingerprint text; column_type text;
begin
  if pg_catalog.to_regclass('public.equipment_lists') is null or pg_catalog.to_regclass('public.profiles') is null then
    raise exception 'Install the existing HEMS equipment-list workflow first. Nothing was changed.';
  end if;
  if pg_catalog.to_regclass('public.hems_calendar_events') is not null
    and pg_catalog.obj_description(pg_catalog.to_regclass('public.hems_calendar_events'),'pg_class') is distinct from 'HEMS Event Schedule planning events v1' then
    raise exception 'A different calendar table already exists. Stop and export it; nothing was changed.';
  end if;
  select pg_catalog.format_type(atttypid,atttypmod) into column_type from pg_catalog.pg_attribute
    where attrelid='public.equipment_lists'::regclass and attname='calendar_event_id' and not attisdropped;
  if column_type is not null and column_type <> 'uuid' then
    raise exception 'The live calendar_event_id column differs. Nothing was changed.';
  end if;
  if column_type is not null and pg_catalog.to_regclass('public.hems_calendar_events') is null then
    raise exception 'An existing agenda link has a different owner. Stop and export it.';
  end if;
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc
    where oid=pg_catalog.to_regprocedure('public.hems_create_calendar_event(uuid,text,text,date,date,text)');
  if fingerprint is not null and fingerprint <> '25cf879b4ef478a707b397210b5847ae' then
    raise exception 'The live Create Calendar Event function has changed. Stop and export it; nothing was changed.';
  end if;
end;
$preflight$;

create table if not exists public.hems_calendar_events (
  id uuid primary key,
  title text not null check (title=btrim(title) and length(title) between 1 and 160),
  venue text not null default '' check (length(venue)<=200),
  start_date date not null check (isfinite(start_date)),
  end_date date not null check (isfinite(end_date) and end_date>=start_date),
  note text not null default '' check (length(note)<=2000),
  created_by uuid not null,
  created_by_name text not null,
  created_at timestamptz not null default now()
);
comment on table public.hems_calendar_events is 'HEMS Event Schedule planning events v1';
create index if not exists hems_calendar_events_dates_idx on public.hems_calendar_events(start_date,end_date,id);

alter table public.hems_calendar_events enable row level security;
-- Shared team agenda; equipment-list visibility still uses its EXISTING RLS.
do $policy$
begin
  if not exists(select 1 from pg_catalog.pg_policy where polrelid='public.hems_calendar_events'::regclass and polname='hems_calendar_team_read') then
    create policy hems_calendar_team_read on public.hems_calendar_events for select to authenticated using ((select auth.uid()) is not null);
  end if;
end;
$policy$;
revoke all on table public.hems_calendar_events from public,anon,authenticated;
grant select on table public.hems_calendar_events to authenticated;

alter table public.equipment_lists add column if not exists calendar_event_id uuid;
do $links$
begin
  if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.equipment_lists'::regclass and conname='hems_list_calendar_event_fk') then
    alter table public.equipment_lists add constraint hems_list_calendar_event_fk foreign key(calendar_event_id) references public.hems_calendar_events(id) on delete set null;
  end if;
  if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.equipment_lists'::regclass and conname='hems_list_calendar_type_check') then
    alter table public.equipment_lists add constraint hems_list_calendar_type_check check(calendar_event_id is null or list_type::text in ('local_event','dry_hire'));
  end if;
end;
$links$;
create index if not exists hems_lists_calendar_event_idx on public.equipment_lists(calendar_event_id) where calendar_event_id is not null;

create or replace function public.hems_create_calendar_event(
  p_request_id uuid,p_title text,p_venue text,p_start_date date,p_end_date date,p_note text
)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  actor uuid:=auth.uid(); actor_name text; saved public.hems_calendar_events%rowtype;
  title_value text:=btrim(coalesce(p_title,'')); venue_value text:=btrim(coalesce(p_venue,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','warehouse_manager','head','viewer')) then
    raise exception 'Sign in with an active HEMS account to add an event.' using errcode='42501';
  end if;
  if p_request_id is null or length(title_value) not between 1 and 160 or length(venue_value)>200 or length(note_value)>2000 then
    raise exception 'Enter an event name up to 160 characters, a location up to 200 and notes up to 2000.' using errcode='23514';
  end if;
  if p_start_date is null or p_end_date is null or not isfinite(p_start_date) or not isfinite(p_end_date) or p_end_date<p_start_date then
    raise exception 'Choose valid event dates; end date cannot be before start date.' using errcode='23514';
  end if;
  -- Per-request lock only. This does NOT acquire the global equipment/stock lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from public.hems_calendar_events where id=p_request_id for update;
  if found then
    if saved.created_by is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if saved.title is distinct from title_value or saved.venue is distinct from venue_value or saved.start_date is distinct from p_start_date
      or saved.end_date is distinct from p_end_date or saved.note is distinct from note_value then
      raise exception 'This event request was already used with different details. Refresh before creating another event.' using errcode='40001';
    end if;
    return to_jsonb(saved);
  end if;
  select coalesce(nullif(btrim(full_name),''),'A team member') into actor_name from public.profiles where id=actor;
  insert into public.hems_calendar_events(id,title,venue,start_date,end_date,note,created_by,created_by_name)
    values(p_request_id,title_value,venue_value,p_start_date,p_end_date,note_value,actor,coalesce(actor_name,'A team member')) returning * into saved;
  return to_jsonb(saved);
end;
$function$;
revoke all on function public.hems_create_calendar_event(uuid,text,text,date,date,text) from public,anon;
grant execute on function public.hems_create_calendar_event(uuid,text,text,date,date,text) to authenticated;
notify pgrst,'reload schema';
commit;
