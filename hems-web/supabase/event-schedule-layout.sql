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

-- Typed agenda events. NULL remains legacy/unspecified; never guess or relabel
-- already-saved events from their linked lists or names.
do $typed_preflight$
declare fingerprint text; actual text; expected record;
begin
  for expected in select * from (values ('event_type','text'),('show_date','date')) as fields(name,kind) loop
    select pg_catalog.format_type(atttypid,atttypmod) into actual from pg_catalog.pg_attribute
      where attrelid='public.hems_calendar_events'::regclass and attname=expected.name and not attisdropped;
    if actual is not null and actual<>expected.kind then raise exception 'The existing calendar % column differs. Stop and export it.',expected.name; end if;
  end loop;
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc
    where oid=pg_catalog.to_regprocedure('public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date)');
  if fingerprint is not null and fingerprint<>'918afc7622c9510f290e11e1aa070162' then raise exception 'The live typed calendar Create function has changed. Stop and export it.'; end if;
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc
    where oid=pg_catalog.to_regprocedure('public.hems_guard_calendar_list_type()');
  if fingerprint is not null and fingerprint<>'5e9541b59f2cc1959a5755b95a6e5600' then raise exception 'The live calendar list-type guard has changed. Stop and export it.'; end if;
  if exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.equipment_lists'::regclass
    and tgname='hems_calendar_list_kind_guard'
    and (tgfoid is distinct from pg_catalog.to_regprocedure('public.hems_guard_calendar_list_type()') or tgtype<>23 or tgenabled<>'O')) then
    raise exception 'The existing calendar list-type trigger differs. Stop and export it.';
  end if;
end;
$typed_preflight$;

alter table public.hems_calendar_events add column if not exists event_type text;
alter table public.hems_calendar_events add column if not exists show_date date;
do $typed_constraint$
begin
  if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.hems_calendar_events'::regclass and conname='hems_calendar_event_dates_check') then
    alter table public.hems_calendar_events add constraint hems_calendar_event_dates_check check (
      case
        when event_type is null then show_date is null
        when event_type='local_event' then show_date is not null and isfinite(show_date) and show_date>=start_date and show_date<=end_date
        when event_type='dry_hire' then show_date is null
        else false
      end
    );
  end if;
end;
$typed_constraint$;
create index if not exists hems_calendar_events_type_dates_idx on public.hems_calendar_events(event_type,start_date desc,id);

-- New name avoids PostgREST overload ambiguity; the original six-argument
-- Create remains unchanged for old installed app versions.
create or replace function public.hems_create_typed_calendar_event(
  p_request_id uuid,p_title text,p_venue text,p_start_date date,p_end_date date,p_note text,p_event_type text,p_show_date date
)
returns jsonb language plpgsql security definer set search_path='' as $typed_function$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype;
  title_value text:=btrim(coalesce(p_title,'')); venue_value text:=btrim(coalesce(p_venue,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','warehouse_manager','head','viewer')) then
    raise exception 'Sign in with an active HEMS account to add an event.' using errcode='42501';
  end if;
  if p_request_id is null or p_event_type is null or p_event_type not in ('local_event','dry_hire') then
    raise exception 'Choose Local Event or Dry Hire.' using errcode='23514';
  end if;
  if p_start_date is null or p_end_date is null or not isfinite(p_start_date) or not isfinite(p_end_date) or p_end_date<p_start_date then
    raise exception 'Choose valid event dates in order.' using errcode='23514';
  end if;
  if p_event_type='local_event' and (p_show_date is null or not isfinite(p_show_date) or p_show_date<p_start_date or p_show_date>p_end_date) then
    raise exception 'Show Date must be between Setup Date and Dismantling Date.' using errcode='23514';
  end if;
  if p_event_type='dry_hire' and p_show_date is not null then raise exception 'Dry Hire uses Collection Date and Return Date, not Show Date.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from public.hems_calendar_events where id=p_request_id for update;
  if found then
    if saved.created_by is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if saved.title is distinct from title_value or saved.venue is distinct from venue_value or saved.start_date is distinct from p_start_date
      or saved.end_date is distinct from p_end_date or saved.note is distinct from note_value or saved.event_type is distinct from p_event_type
      or saved.show_date is distinct from p_show_date then
      raise exception 'This event request was already used with different details. Refresh before creating another event.' using errcode='40001';
    end if;
    return to_jsonb(saved);
  end if;
  -- Reuse the original attribution / text-validation path; both writes are in
  -- this same transaction. Any failure rolls back the entire Create.
  perform public.hems_create_calendar_event(p_request_id,p_title,p_venue,p_start_date,p_end_date,p_note);
  update public.hems_calendar_events set event_type=p_event_type,show_date=p_show_date where id=p_request_id returning * into saved;
  return to_jsonb(saved);
end;
$typed_function$;
revoke all on function public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date) from public,anon;
grant execute on function public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date) to authenticated;

-- Reject mismatched links even through direct API calls; no existing list RLS
-- or dispatch/stock/return functions are replaced.
create or replace function public.hems_guard_calendar_list_type()
returns trigger language plpgsql security definer set search_path='' as $guard_function$
declare kind text;
begin
  if new.calendar_event_id is null then return new; end if;
  select event_type into kind from public.hems_calendar_events where id=new.calendar_event_id;
  if found and kind is not null and kind is distinct from new.list_type::text then
    raise exception 'Choose an agenda event matching this list type (Local Event / Dry Hire).' using errcode='23514';
  end if;
  return new;
end;
$guard_function$;
revoke all on function public.hems_guard_calendar_list_type() from public,anon,authenticated;
do $typed_trigger$
begin
  if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.equipment_lists'::regclass and tgname='hems_calendar_list_kind_guard') then
    create trigger hems_calendar_list_kind_guard before insert or update of calendar_event_id,list_type on public.equipment_lists
      for each row execute function public.hems_guard_calendar_list_type();
  end if;
end;
$typed_trigger$;

-- Daily schedules: old dates remain unchanged until an explicit, authorized Save.
do $daily_preflight$
declare expression text; fingerprint text; entry record;
begin
  for entry in select * from (values
    ('public.hems_calendar_event_days','HEMS calendar daily timing v1'),
    ('public.hems_calendar_schedule_changes','HEMS calendar schedule audit v1')
  ) as owned(name,tag) loop
    if pg_catalog.to_regclass(entry.name) is not null and pg_catalog.obj_description(pg_catalog.to_regclass(entry.name),'pg_class') is distinct from entry.tag then
      raise exception 'A different % table exists. Stop and export it.',entry.name;
    end if;
  end loop;
  select lower(regexp_replace(replace(pg_catalog.pg_get_expr(conbin,conrelid),'::text',''),'[[:space:]()]','','g')) into expression
    from pg_catalog.pg_constraint where conrelid='public.hems_calendar_events'::regclass and conname='hems_calendar_event_dates_check';
  if expression is null or expression not in ($old_check$casewhenevent_typeisnullthenshow_dateisnullwhenevent_type='local_event'thenshow_dateisnotnullandisfiniteshow_dateandshow_date>=start_dateandshow_date<=end_datewhenevent_type='dry_hire'thenshow_dateisnullelsefalseend$old_check$,$daily_check$casewhenschedule_mode='daily'thenevent_type='local_event'orevent_type='dry_hire'andshow_dateisnullorisfiniteshow_dateandshow_date>=start_dateandshow_date<=end_dateandevent_type<>'dry_hire'orshow_dateisnullelsecasewhenevent_typeisnullthenshow_dateisnullwhenevent_type='local_event'thenshow_dateisnotnullandisfiniteshow_dateandshow_date>=start_dateandshow_date<=end_datewhenevent_type='dry_hire'thenshow_dateisnullelsefalseendend$daily_check$) then
    raise exception 'The calendar date constraint differs from the supported version. Stop and export it.';
  end if;
  for entry in select * from (values
    ('public.hems_calendar_schedule_payload(text,jsonb)','5ad0d9516d2fb72f4f6dbbdf0200d536'),
    ('public.hems_can_edit_calendar_event(uuid)','8b814a33f5226c88fa7a3903113165c7'),
    ('public.hems_calendar_event_schedule(uuid)','65a402a25335baf7805a1192e5493550'),
    ('public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb)','70a3db5730012289e6a58dc6e89842f4'),
    ('public.hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb)','2b326af3fad1757877408d81bf7a2809')
  ) as functions(signature,expected) loop
    select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure(entry.signature);
    if fingerprint is not null and fingerprint<>entry.expected then raise exception 'The live % function has changed. Stop and export it.',entry.signature; end if;
  end loop;
end;
$daily_preflight$;

alter table public.hems_calendar_events add column if not exists schedule_mode text not null default 'single_dates';
alter table public.hems_calendar_events add column if not exists schedule_revision integer not null default 0;
do $daily_constraints$
begin
  if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.hems_calendar_events'::regclass and conname='hems_calendar_schedule_mode_check') then
    alter table public.hems_calendar_events add constraint hems_calendar_schedule_mode_check check(schedule_mode in ('single_dates','daily') and schedule_revision>=0);
  end if;
end;
$daily_constraints$;
alter table public.hems_calendar_events drop constraint hems_calendar_event_dates_check;
alter table public.hems_calendar_events add constraint hems_calendar_event_dates_check check (case when schedule_mode='daily' then (event_type='local_event' or event_type='dry_hire') and (show_date is null or (isfinite(show_date) and show_date>=start_date and show_date<=end_date)) and (event_type<>'dry_hire' or show_date is null) else case when event_type is null then show_date is null when event_type='local_event' then show_date is not null and isfinite(show_date) and show_date>=start_date and show_date<=end_date when event_type='dry_hire' then show_date is null else false end end);

create table if not exists public.hems_calendar_event_days(
  event_id uuid not null references public.hems_calendar_events(id) on delete cascade,
  phase text not null check(phase in ('setup','rehearsal','show','dismantling','collection','return')),
  event_date date not null check(isfinite(event_date)),
  start_time text check(start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text check(end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_next_day boolean not null default false,
  primary key(event_id,event_date,phase),
  check(end_next_day or start_time is null or end_time is null or end_time>=start_time)
);
comment on table public.hems_calendar_event_days is 'HEMS calendar daily timing v1';
create index if not exists hems_calendar_days_date_idx on public.hems_calendar_event_days(event_date,event_id,phase);
alter table public.hems_calendar_event_days enable row level security;
do $daily_policy$
begin
  if not exists(select 1 from pg_catalog.pg_policy where polrelid='public.hems_calendar_event_days'::regclass and polname='hems_calendar_days_team_read') then
    create policy hems_calendar_days_team_read on public.hems_calendar_event_days for select to authenticated using((select auth.uid()) is not null);
  end if;
end;
$daily_policy$;
revoke all on table public.hems_calendar_event_days from public,anon,authenticated;
grant select on table public.hems_calendar_event_days to authenticated;

create table if not exists public.hems_calendar_schedule_changes(
  event_id uuid not null references public.hems_calendar_events(id) on delete cascade,
  request_id uuid not null,
  action text not null check(action in ('created','schedule_saved')),
  payload_hash text not null,
  before_state jsonb,
  after_state jsonb not null,
  actor_id uuid not null,
  actor_name text not null,
  saved_at timestamptz not null default now(),
  primary key(event_id,request_id)
);
comment on table public.hems_calendar_schedule_changes is 'HEMS calendar schedule audit v1';
alter table public.hems_calendar_schedule_changes enable row level security;
revoke all on table public.hems_calendar_schedule_changes from public,anon,authenticated;

-- Private canonicalization. NULL times mean TBC; never turn an unknown time into midnight.
create or replace function public.hems_calendar_schedule_payload(p_type text,p_days jsonb)
returns jsonb language plpgsql immutable set search_path='' as $daily_payload$
declare row jsonb; phase text; date_value date; start_value text; end_value text; next_day boolean; result jsonb:='[]';
begin
  if p_type is null or p_type not in ('local_event','dry_hire') or jsonb_typeof(p_days) is distinct from 'array' then raise exception 'Choose an event type and schedule entries.' using errcode='23514'; end if;
  if jsonb_array_length(p_days)<1 or jsonb_array_length(p_days)>366 then raise exception 'Add 1 to 366 schedule entries.' using errcode='23514'; end if;
  for row in select value from jsonb_array_elements(p_days) loop
    if jsonb_typeof(row) is distinct from 'object' then raise exception 'Invalid schedule entry.' using errcode='23514'; end if;
    if exists(select 1 from jsonb_object_keys(row) key where key not in ('phase','date','start_time','end_time','end_next_day')) then raise exception 'Invalid schedule entry.' using errcode='23514'; end if;
    phase:=row->>'phase';
    if phase is null or (p_type='local_event' and phase not in ('setup','rehearsal','show','dismantling'))
      or (p_type='dry_hire' and phase not in ('collection','return')) then raise exception 'Choose phases matching the event type.' using errcode='23514'; end if;
    if jsonb_typeof(row->'date') is distinct from 'string' or (row->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Choose a date for each entry.' using errcode='23514'; end if;
    begin date_value:=(row->>'date')::date; exception when others then raise exception 'Choose a valid schedule date.' using errcode='23514'; end;
    start_value:=row->>'start_time';end_value:=row->>'end_time';
    if (start_value is not null and (jsonb_typeof(row->'start_time')<>'string' or start_value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      or (end_value is not null and (jsonb_typeof(row->'end_time')<>'string' or end_value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')) then raise exception 'Choose valid times or leave them TBC.' using errcode='23514'; end if;
    if row ? 'end_next_day' and jsonb_typeof(row->'end_next_day')<>'boolean' then raise exception 'Choose whether the end is next day.' using errcode='23514'; end if;
    next_day:=coalesce((row->>'end_next_day')::boolean,false);
    if not next_day and start_value is not null and end_value is not null and end_value<start_value then raise exception 'For overnight timing select End next day.' using errcode='23514'; end if;
    result:=result||jsonb_build_array(jsonb_build_object('phase',phase,'date',date_value,'start_time',start_value,'end_time',end_value,'end_next_day',next_day));
  end loop;
  if exists(select 1 from jsonb_array_elements(result) as entries(value) group by value->>'date',value->>'phase' having count(*)>1) then raise exception 'This phase is already added on that date.' using errcode='23514'; end if;
  select jsonb_agg(value order by value->>'date',case value->>'phase' when 'setup' then 1 when 'rehearsal' then 2 when 'show' then 3 when 'dismantling' then 4 when 'collection' then 5 else 6 end)
    into result from jsonb_array_elements(result) as entries(value);
  return result;
end;
$daily_payload$;
revoke all on function public.hems_calendar_schedule_payload(text,jsonb) from public,anon,authenticated;

create or replace function public.hems_can_edit_calendar_event(p_event_id uuid)
returns boolean language sql stable security definer set search_path='' as $daily_can_edit$
  select auth.uid() is not null and exists(
    select 1 from public.hems_calendar_events e join public.profiles p on p.id=auth.uid()
    where e.id=p_event_id and p.role::text in ('admin','warehouse_manager','head','viewer') and (e.created_by=auth.uid() or p.role::text='admin')
  );
$daily_can_edit$;
revoke all on function public.hems_can_edit_calendar_event(uuid) from public,anon;
grant execute on function public.hems_can_edit_calendar_event(uuid) to authenticated;

create or replace function public.hems_calendar_event_schedule(p_event_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $daily_editor$
  select jsonb_build_object('event',to_jsonb(e),'can_edit',public.hems_can_edit_calendar_event(e.id),
    'days',coalesce((select jsonb_agg(jsonb_build_object('phase',d.phase,'date',d.event_date,'start_time',d.start_time,'end_time',d.end_time,'end_next_day',d.end_next_day)
      order by d.event_date,case d.phase when 'setup' then 1 when 'rehearsal' then 2 when 'show' then 3 when 'dismantling' then 4 when 'collection' then 5 else 6 end)
      from public.hems_calendar_event_days d where d.event_id=e.id),'[]'::jsonb))
  from public.hems_calendar_events e where e.id=p_event_id and auth.uid() is not null;
$daily_editor$;
revoke all on function public.hems_calendar_event_schedule(uuid) from public,anon;
grant execute on function public.hems_calendar_event_schedule(uuid) to authenticated;

create or replace function public.hems_create_calendar_event_schedule(
  p_request_id uuid,p_title text,p_venue text,p_note text,p_event_type text,p_days jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $daily_create$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype; previous public.hems_calendar_schedule_changes%rowtype;
  days jsonb; fingerprint text; first_date date; last_date date; show_date_value date; state jsonb;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','warehouse_manager','head','viewer')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
  if p_request_id is null then raise exception 'Refresh before creating an event.' using errcode='23514'; end if;
  days:=public.hems_calendar_schedule_payload(p_event_type,p_days);
  fingerprint:=md5(jsonb_build_object('title',btrim(coalesce(p_title,'')),'venue',btrim(coalesce(p_venue,'')),'note',btrim(coalesce(p_note,'')),'type',p_event_type,'days',days)::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from public.hems_calendar_events where id=p_request_id for update;
  if found then
    select * into previous from public.hems_calendar_schedule_changes where event_id=p_request_id and request_id=p_request_id;
    if saved.created_by is distinct from actor or previous.actor_id is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if previous.action is distinct from 'created' or previous.payload_hash is distinct from fingerprint then raise exception 'This event request was already used with different details.' using errcode='40001'; end if;
    return public.hems_calendar_event_schedule(saved.id)||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
  end if;
  select min((row->>'date')::date),max((row->>'date')::date+case when (row->>'end_next_day')::boolean then 1 else 0 end),min((row->>'date')::date) filter(where row->>'phase'='show')
    into first_date,last_date,show_date_value from jsonb_array_elements(days) row;
  perform public.hems_create_calendar_event(p_request_id,p_title,p_venue,first_date,last_date,p_note);
  update public.hems_calendar_events set event_type=p_event_type,show_date=show_date_value,schedule_mode='daily' where id=p_request_id returning * into saved;
  insert into public.hems_calendar_event_days(event_id,phase,event_date,start_time,end_time,end_next_day)
    select saved.id,row->>'phase',(row->>'date')::date,row->>'start_time',row->>'end_time',(row->>'end_next_day')::boolean from jsonb_array_elements(days) row;
  state:=public.hems_calendar_event_schedule(saved.id);
  insert into public.hems_calendar_schedule_changes(event_id,request_id,action,payload_hash,before_state,after_state,actor_id,actor_name)
    values(saved.id,p_request_id,'created',fingerprint,null,state,actor,saved.created_by_name);
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
end;
$daily_create$;
revoke all on function public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb) from public,anon;
grant execute on function public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb) to authenticated;

create or replace function public.hems_save_calendar_event_schedule(
  p_event_id uuid,p_expected_revision integer,p_request_id uuid,p_event_type text,p_days jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $daily_save$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype; previous public.hems_calendar_schedule_changes%rowtype;
  days jsonb; fingerprint text; first_date date; last_date date; show_date_value date; before_state jsonb; after_state jsonb; actor_name text;
begin
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Only the event creator or Admin can edit this schedule.' using errcode='42501'; end if;
  if p_request_id is null or p_expected_revision is null or p_expected_revision<0 then raise exception 'Refresh the schedule before saving.' using errcode='23514'; end if;
  days:=public.hems_calendar_schedule_payload(p_event_type,p_days);
  fingerprint:=md5(jsonb_build_object('type',p_event_type,'days',days,'expected_revision',p_expected_revision)::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select * into saved from public.hems_calendar_events where id=p_event_id for update;
  if not found then raise exception 'This event no longer exists.' using errcode='23514'; end if;
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Your schedule access changed. Reload before saving.' using errcode='42501'; end if;
  select * into previous from public.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;
  if found then
    if previous.actor_id is distinct from actor then raise exception 'This save request belongs to another user.' using errcode='42501'; end if;
    if previous.action<>'schedule_saved' or previous.payload_hash<>fingerprint then raise exception 'This save request was used with different details.' using errcode='40001'; end if;
    return public.hems_calendar_event_schedule(saved.id)||jsonb_build_object('request_id',p_request_id,'saved_revision',(previous.after_state->'event'->>'schedule_revision')::integer);
  end if;
  if saved.schedule_revision<>p_expected_revision then raise exception 'Another user changed this schedule. Reload before saving.' using errcode='40001'; end if;
  if saved.event_type is not null and saved.event_type<>p_event_type then raise exception 'Keep the existing event type.' using errcode='23514'; end if;
  if exists(select 1 from public.equipment_lists where calendar_event_id=saved.id and list_type::text<>p_event_type) then raise exception 'Linked equipment lists use another type. Keep this event unchanged and review its links.' using errcode='23514'; end if;
  before_state:=public.hems_calendar_event_schedule(saved.id);
  select min((row->>'date')::date),max((row->>'date')::date+case when (row->>'end_next_day')::boolean then 1 else 0 end),min((row->>'date')::date) filter(where row->>'phase'='show')
    into first_date,last_date,show_date_value from jsonb_array_elements(days) row;
  -- Replace only this authorized event's planning rows. Full before/after data
  -- is retained below. No equipment-list dates or inventory counters are touched.
  delete from public.hems_calendar_event_days where event_id=saved.id;
  update public.hems_calendar_events set event_type=p_event_type,show_date=show_date_value,start_date=first_date,end_date=last_date,schedule_mode='daily',schedule_revision=schedule_revision+1
    where id=saved.id returning * into saved;
  insert into public.hems_calendar_event_days(event_id,phase,event_date,start_time,end_time,end_next_day)
    select saved.id,row->>'phase',(row->>'date')::date,row->>'start_time',row->>'end_time',(row->>'end_next_day')::boolean from jsonb_array_elements(days) row;
  after_state:=public.hems_calendar_event_schedule(saved.id);
  select coalesce(nullif(btrim(full_name),''),'A team member') into actor_name from public.profiles where id=actor;
  insert into public.hems_calendar_schedule_changes(event_id,request_id,action,payload_hash,before_state,after_state,actor_id,actor_name)
    values(saved.id,p_request_id,'schedule_saved',fingerprint,before_state,after_state,actor,coalesce(actor_name,'A team member'));
  return after_state||jsonb_build_object('request_id',p_request_id,'saved_revision',saved.schedule_revision);
end;
$daily_save$;
revoke all on function public.hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb) from public,anon;
grant execute on function public.hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb) to authenticated;
-- Optional client / Maps metadata. Existing Create/Save RPCs above retain their
-- exact published bodies; older app versions keep working without clearing it.
do $details_preflight$
declare entry record; actual text; fingerprint text;
begin
  for entry in select * from (values ('public.hems_calendar_events','client_name','text'),('public.hems_calendar_events','location_url','text'),('public.hems_calendar_schedule_changes','details_hash','text')) as fields(table_name,column_name,kind) loop
    select pg_catalog.format_type(atttypid,atttypmod) into actual from pg_catalog.pg_attribute where attrelid=pg_catalog.to_regclass(entry.table_name) and attname=entry.column_name and not attisdropped;
    if actual is not null and actual<>entry.kind then raise exception 'The existing calendar % column differs. Stop and export it.',entry.column_name; end if;
  end loop;
  for entry in select * from (values
    ('public.hems_calendar_details_payload(text,text,text,text)','04ffcc37af24abbed93b6d9f3b129143'),
    ('public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text)','a325b8e142520ea61d7e355a296a9cf5'),
    ('public.hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text)','40d8fb0ab0a16d8c18604cc0beb63a59')
  ) as functions(signature,expected) loop
    select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure(entry.signature);
    if fingerprint is not null and fingerprint<>entry.expected then raise exception 'The live % function has changed. Stop and export it.',entry.signature; end if;
  end loop;
end;
$details_preflight$;

alter table public.hems_calendar_events add column if not exists client_name text not null default '';
alter table public.hems_calendar_events add column if not exists location_url text not null default '';
alter table public.hems_calendar_schedule_changes add column if not exists details_hash text;
do $details_constraints$
begin
  if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.hems_calendar_events'::regclass and conname='hems_calendar_client_name_check') then
    alter table public.hems_calendar_events add constraint hems_calendar_client_name_check check(client_name=btrim(client_name) and length(client_name)<=160 and (event_type is distinct from 'dry_hire' or client_name=''));
  end if;
  if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.hems_calendar_events'::regclass and conname='hems_calendar_maps_link_check') then
    alter table public.hems_calendar_events add constraint hems_calendar_maps_link_check check(location_url='' or (
      location_url=btrim(location_url) and length(location_url)<=2048 and location_url !~ '[[:space:]<>]' and strpos(location_url,chr(92))=0 and
      location_url ~* '^https://((www\.)?google\.com/maps([/?#]|$)|maps\.google\.com([/?#]|$)|maps\.app\.goo\.gl/[^/?#]|goo\.gl/maps/[^/?#]|maps\.apple\.com([/?#]|$)|(www\.)?bing\.com/maps([/?#]|$)|(www\.)?openstreetmap\.org([/?#]|$))'
    ));
  end if;
end;
$details_constraints$;

-- Links are stored, never fetched/resolved server-side. Unknown / unsafe hosts,
-- credentials, ports and script schemes are rejected rather than opened.
create or replace function public.hems_calendar_details_payload(p_type text,p_client_name text,p_venue text,p_location_url text)
returns jsonb language plpgsql immutable set search_path='' as $details_payload$
declare client_value text:=btrim(coalesce(p_client_name,'')); venue_value text:=btrim(coalesce(p_venue,'')); url_value text:=btrim(coalesce(p_location_url,''));
begin
  if p_type is null or p_type not in ('local_event','dry_hire') or length(client_value)>160 or length(venue_value)>200 then raise exception 'Choose an event type, client name up to 160 characters and location up to 200.' using errcode='23514'; end if;
  if p_type='dry_hire' and client_value<>'' then raise exception 'Client name is for Local Event planning. Dry Hire keeps its existing company field.' using errcode='23514'; end if;
  if url_value<>'' and (length(url_value)>2048 or url_value ~ '[[:space:]<>]' or strpos(url_value,chr(92))>0 or
    url_value !~* '^https://((www\.)?google\.com/maps([/?#]|$)|maps\.google\.com([/?#]|$)|maps\.app\.goo\.gl/[^/?#]|goo\.gl/maps/[^/?#]|maps\.apple\.com([/?#]|$)|(www\.)?bing\.com/maps([/?#]|$)|(www\.)?openstreetmap\.org([/?#]|$))') then
    raise exception 'Use a valid https Google Maps, Apple Maps, Bing Maps or OpenStreetMap link (up to 2048 characters).' using errcode='23514';
  end if;
  return jsonb_build_object('client_name',client_value,'venue',venue_value,'location_url',url_value);
end;
$details_payload$;
revoke all on function public.hems_calendar_details_payload(text,text,text,text) from public,anon,authenticated;

create or replace function public.hems_create_calendar_event_details(
  p_request_id uuid,p_title text,p_venue text,p_note text,p_event_type text,p_days jsonb,p_client_name text,p_location_url text
)
returns jsonb language plpgsql security definer set search_path='' as $details_create$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and role::text in ('admin','warehouse_manager','head','viewer')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
  if p_request_id is null then raise exception 'Refresh before creating an event.' using errcode='23514'; end if;
  details:=public.hems_calendar_details_payload(p_event_type,p_client_name,p_venue,p_location_url);fingerprint:=md5(details::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select details_hash into prior_hash from public.hems_calendar_schedule_changes where event_id=p_request_id and request_id=p_request_id;had_request:=found;
  -- Original daily validation checks actor, full schedule and Create identity.
  result:=public.hems_create_calendar_event_schedule(p_request_id,p_title,p_venue,p_note,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This event request was already used with different client or location details.' using errcode='40001'; end if;
    return result;
  end if;
  update public.hems_calendar_events set client_name=details->>'client_name',location_url=details->>'location_url' where id=p_request_id;
  state:=public.hems_calendar_event_schedule(p_request_id);
  update public.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_request_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
end;
$details_create$;
revoke all on function public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text) from public,anon;
grant execute on function public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text) to authenticated;

create or replace function public.hems_save_calendar_event_details(
  p_event_id uuid,p_expected_revision integer,p_request_id uuid,p_event_type text,p_days jsonb,p_client_name text,p_venue text,p_location_url text
)
returns jsonb language plpgsql security definer set search_path='' as $details_save$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
begin
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Only the event creator or Admin can edit this event.' using errcode='42501'; end if;
  if p_request_id is null or p_expected_revision is null then raise exception 'Reload the event before saving.' using errcode='23514'; end if;
  details:=public.hems_calendar_details_payload(p_event_type,p_client_name,p_venue,p_location_url);fingerprint:=md5(details::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select details_hash into prior_hash from public.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;had_request:=found;
  -- The original daily Save owns row locking, permission recheck, revision,
  -- request identity, phase validation, history and legacy conversion checks.
  result:=public.hems_save_calendar_event_schedule(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This save request was already used with different client or location details.' using errcode='40001'; end if;
    return result;
  end if;
  update public.hems_calendar_events set client_name=details->>'client_name',venue=details->>'venue',location_url=details->>'location_url' where id=p_event_id;
  state:=public.hems_calendar_event_schedule(p_event_id);
  update public.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_event_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',(result->>'saved_revision')::integer);
end;
$details_save$;
revoke all on function public.hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text) from public,anon;
grant execute on function public.hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
