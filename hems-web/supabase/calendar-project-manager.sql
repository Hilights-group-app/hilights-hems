-- Install BEFORE the matching app. Existing account roles and events are NOT reassigned.
-- Transactional, fail-closed installer based on the supplied live preflight (3 Dec 2026).
-- Admin / Project Manager: Calendar create + edit all events. Others: Calendar read only.
-- Project Manager: read-only outside Calendar, including direct API / SECURITY DEFINER writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

do $preflight$
declare expected record; actual text; tables text[];
begin
  if (select pg_catalog.format_type(atttypid,atttypmod) from pg_catalog.pg_attribute where attrelid=pg_catalog.to_regclass('public.profiles') and attname='role' and not attisdropped) is distinct from 'text' then
    raise exception 'Live profile role type differs. Stop and export the permissions again.';
  end if;
  if exists(select 1 from pg_catalog.pg_constraint where conrelid=pg_catalog.to_regclass('public.profiles') and contype='c' and pg_catalog.pg_get_constraintdef(oid) ilike '%role%') then
    raise exception 'An unreviewed role constraint exists. Nothing was changed.';
  end if;
  for expected in select * from (values
    ('public.hems_calendar_details_payload(text, text, text, text)','fa8b4d67a3f778dcb33a4d7810285d70'),
    ('public.hems_calendar_event_schedule(uuid)','3f3544634e44d7c57b62938c94e89c41'),
    ('public.hems_calendar_schedule_payload(text, jsonb)','7e46f2202b11233f51e5b31c353cf5fb'),
    ('public.hems_can_edit_calendar_event(uuid)','d3862e19052ab7d1b62e0f1eb6c6a9b2'),
    ('public.hems_create_calendar_event(uuid, text, text, date, date, text)','15f1d6a46bd30a531403601c4ef48a57'),
    ('public.hems_create_calendar_event_details(uuid, text, text, text, text, jsonb, text, text)','cd7503f47b9861945bece34fc42e0ea9'),
    ('public.hems_create_calendar_event_schedule(uuid, text, text, text, text, jsonb)','078260de27ab78c399d1097632c57f0c'),
    ('public.hems_create_typed_calendar_event(uuid, text, text, date, date, text, text, date)','a681b5e61e07caaacec6e47523b49af9'),
    ('public.hems_current_user_role()','9b6a4035b4aff6398f5c88023e9be8f6'),
    ('public.hems_save_calendar_event_details(uuid, integer, uuid, text, jsonb, text, text, text)','b01a50c56146f9b70ceea784f9615b10'),
    ('public.hems_save_calendar_event_schedule(uuid, integer, uuid, text, jsonb)','9a7e55737221edba396d8e264b6d7703'),
    ('public.hems_pending_reservation_labels(daterange)','91ba8f61fec085463d131ed56128e46c')
  ) as functions(signature,fingerprint) loop
    select md5(prosrc) into actual from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure(expected.signature);
    if actual is distinct from expected.fingerprint then raise exception 'Live function % changed, or installer already ran. Stop and export it before continuing.',expected.signature; end if;
  end loop;
  if pg_catalog.to_regprocedure('public.hems_calendar_access()') is not null
    or pg_catalog.to_regprocedure('public.hems_calendar_write_allowed()') is not null
    or pg_catalog.to_regprocedure('public.hems_guard_project_manager_write()') is not null
    or pg_catalog.to_regprocedure('public.hems_guard_calendar_write()') is not null
    or pg_catalog.to_regprocedure('public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text)') is not null then
    raise exception 'Calendar role helper already exists. Stop; do not overwrite it.';
  end if;
  select array_agg(c.relname::text order by c.relname::text) into tables from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p');
  if tables is distinct from array['categories','equipment_list_activity','equipment_list_items','equipment_list_reference_counters','equipment_lists','hems_calendar_event_days','hems_calendar_events','hems_calendar_schedule_changes','hems_missing_equipment','hems_missing_recoveries','hems_offline_sync_receipts','inventory_locations','items','led_event_reports','led_issue_repairs','led_maintenance_logs','led_report_summary_changes','maintenance_requests','matrix_manual_orders','matrix_models','matrix_rows','notifications','profiles','subcategories','units']::text[] then
    raise exception 'The live application tables changed. Run permissions preflight again.';
  end if;
  if exists(select 1 from pg_catalog.pg_trigger where tgname in ('hems_project_manager_read_only','hems_calendar_role_write_guard') and not tgisinternal)
    or exists(select 1 from pg_catalog.pg_policy where polrelid=pg_catalog.to_regclass('storage.objects') and polname like 'hems_pm_no_storage_%') then
    raise exception 'A role protection with this name already exists. Stop and review it.';
  end if;
end;
$preflight$;

create function public.hems_calendar_write_allowed()
returns boolean language sql stable security definer set search_path='' as $function$
  select auth.uid() is not null and exists(select 1 from public.profiles where id=auth.uid() and role::text in ('admin','project_manager'));
$function$;
revoke all on function public.hems_calendar_write_allowed() from public,anon,authenticated;

create function public.hems_calendar_access()
returns jsonb language sql stable security definer set search_path='' as $function$
  select jsonb_build_object('user_id',auth.uid(),'role',public.hems_current_user_role(),'can_edit',public.hems_calendar_write_allowed());
$function$;
revoke all on function public.hems_calendar_access() from public,anon;
grant execute on function public.hems_calendar_access() to authenticated;

create or replace function public.hems_can_edit_calendar_event(p_event_id uuid)
returns boolean language sql stable security definer set search_path='' as $function$
  select public.hems_calendar_write_allowed() and exists(select 1 from public.hems_calendar_events where id=p_event_id);
$function$;

-- Harden every old Create entry point too; old installed apps cannot bypass the rule.
CREATE OR REPLACE FUNCTION public.hems_create_calendar_event(p_request_id uuid, p_title text, p_venue text, p_start_date date, p_end_date date, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); actor_name text; saved public.hems_calendar_events%rowtype;
  title_value text:=btrim(coalesce(p_title,'')); venue_value text:=btrim(coalesce(p_venue,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then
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

CREATE OR REPLACE FUNCTION public.hems_create_calendar_event_details(p_request_id uuid, p_title text, p_venue text, p_note text, p_event_type text, p_days jsonb, p_client_name text, p_location_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and role::text in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.hems_create_calendar_event_schedule(p_request_id uuid, p_title text, p_venue text, p_note text, p_event_type text, p_days jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype; previous public.hems_calendar_schedule_changes%rowtype;
  days jsonb; fingerprint text; first_date date; last_date date; show_date_value date; state jsonb;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.hems_create_typed_calendar_event(p_request_id uuid, p_title text, p_venue text, p_start_date date, p_end_date date, p_note text, p_event_type text, p_show_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype;
  title_value text:=btrim(coalesce(p_title,'')); venue_value text:=btrim(coalesce(p_venue,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then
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
$function$;


-- Preserve viewer-level reservation visibility for the new role. The exact
-- projection body matches the supplied live hash; no booking math is changed.
create or replace function public.hems_pending_reservation_labels(p_period daterange)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; today date:=(now() at time zone 'Asia/Dubai')::date;
begin
  if auth.uid() is null or coalesce(public.hems_current_user_role(),'')
    not in ('admin','warehouse_manager','head','viewer','project_manager') then
    raise exception 'Sign in with a HEMS team account to read reservations.' using errcode='42501';
  end if;
  with candidates as materialized (
    select l.id,l.list_type::text as list_type,
      public.hems_reservation_period(to_jsonb(l),false) as span,
      case when l.list_type::text='dry_hire' then coalesce(nullif(btrim(l.client_company),''),'Dry Hire')
        when l.list_type::text='local_event' then coalesce(nullif(concat_ws(' · ',nullif(btrim(l.event_name),''),nullif(btrim(l.venue),'')),''),'Local Event')
        when l.list_type::text='transfer_out' then coalesce(nullif(btrim(l.destination_name),''),'Transfer Out')
        else coalesce(nullif(btrim(l.purpose),''),'Internal Use') end as label
    from public.equipment_lists l where l.status::text='pending'
      and l.list_type::text in ('local_event','dry_hire','transfer_out','internal_use')
  ), facts as materialized (
    select i.inventory_record_type::text as record_type,i.inventory_record_id as record_id,
      case when i.inventory_record_type::text='unit' then u.item_id
        when i.inventory_record_type::text='matrix_row' then coalesce(m.item_id,m.model_id)
        else i.inventory_record_id end as parent_id,
      c.id as list_id,c.list_type,c.label,
      lower(c.span) as start_date,upper(c.span)-1 as end_date,
      greatest(0,coalesce(i.requested_quantity,0))::bigint as quantity
    from candidates c join public.equipment_list_items i on i.list_id=c.id
    left join public.units u on i.inventory_record_type::text='unit' and u.id=i.inventory_record_id
    left join public.matrix_rows m on i.inventory_record_type::text='matrix_row' and m.id=i.inventory_record_id
    where i.inventory_record_type::text in ('unit','matrix_model','matrix_row')
      and (upper_inf(c.span) or upper(c.span)>today or c.span&&p_period)
  ), shown as (
    select record_type,record_id,parent_id,list_id,list_type,label,start_date,end_date,sum(quantity)::bigint as quantity
    from facts group by record_type,record_id,parent_id,list_id,list_type,label,start_date,end_date
  )
  select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(s)
      order by s.start_date nulls last,s.list_id,s.record_type,s.record_id) from shown s),'[]'::jsonb),
    'hidden','[]'::jsonb) into result;
  return result;
end; $$;

-- Deny Project Manager mutations outside Calendar even from owner-bypass RPCs.
-- Statement guards run before row triggers/changes and cover TRUNCATE as well.
-- Admin/Warehouse/Head/Viewer keep their existing non-Calendar behavior.
create function public.hems_guard_project_manager_write()
returns trigger language plpgsql security definer set search_path='' as $function$
begin
  if auth.uid() is not null and public.hems_current_user_role()='project_manager' then
    raise exception 'Project Manager is read-only outside Event Schedule.' using errcode='42501';
  end if;
  return null;
end;
$function$;
revoke all on function public.hems_guard_project_manager_write() from public,anon,authenticated;

create function public.hems_guard_calendar_write()
returns trigger language plpgsql security definer set search_path='' as $function$
begin
  -- Null identity is retained for trusted SQL/service-role maintenance; anonymous
  -- clients have no calendar write grants and all write RPCs reject null identity.
  if auth.uid() is not null and public.hems_calendar_write_allowed() is not true then
    raise exception 'Only Admin or Project Manager can change Event Schedule.' using errcode='42501';
  end if;
  return null;
end;
$function$;
revoke all on function public.hems_guard_calendar_write() from public,anon,authenticated;

do $guards$
declare target record;
begin
  for target in select c.oid,n.nspname,c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') loop
    if target.relname in ('hems_calendar_events','hems_calendar_event_days','hems_calendar_schedule_changes') then
      execute format('create trigger hems_calendar_role_write_guard before insert or update or delete or truncate on %I.%I for each statement execute function public.hems_guard_calendar_write()',target.nspname,target.relname);
    else
      execute format('create trigger hems_project_manager_read_only before insert or update or delete or truncate on %I.%I for each statement execute function public.hems_guard_project_manager_write()',target.nspname,target.relname);
    end if;
  end loop;
end;
$guards$;

-- Keep calendar table writes RPC-only; do not grant direct audit access.
revoke all on table public.hems_calendar_events,public.hems_calendar_event_days,public.hems_calendar_schedule_changes from public,anon,authenticated;
grant select on table public.hems_calendar_events,public.hems_calendar_event_days to authenticated;

-- Existing Storage policies are permissive. Add restrictive PM-only write denials.
create policy hems_pm_no_storage_insert on storage.objects as restrictive for insert to authenticated with check ((select public.hems_current_user_role()) is distinct from 'project_manager');
create policy hems_pm_no_storage_update on storage.objects as restrictive for update to authenticated using ((select public.hems_current_user_role()) is distinct from 'project_manager') with check ((select public.hems_current_user_role()) is distinct from 'project_manager');
create policy hems_pm_no_storage_delete on storage.objects as restrictive for delete to authenticated using ((select public.hems_current_user_role()) is distinct from 'project_manager');

-- New RPC name avoids overload ambiguity and preserves older Save callers.
create function public.hems_save_calendar_event_full_details(
  p_event_id uuid,p_expected_revision integer,p_request_id uuid,p_event_type text,p_days jsonb,
  p_client_name text,p_venue text,p_location_url text,p_title text,p_note text
)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
  title_value text:=btrim(coalesce(p_title,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Only Admin or Project Manager can edit this event.' using errcode='42501'; end if;
  if p_request_id is null or p_expected_revision is null or p_expected_revision<0 then raise exception 'Reload the event before saving.' using errcode='23514'; end if;
  if length(title_value) not between 1 and 160 or length(note_value)>2000 then raise exception 'Enter a name up to 160 characters and notes up to 2000.' using errcode='23514'; end if;
  details:=public.hems_calendar_details_payload(p_event_type,p_client_name,p_venue,p_location_url)||jsonb_build_object('title',title_value,'note',note_value);
  fingerprint:=md5(details::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select details_hash into prior_hash from public.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;had_request:=found;
  -- Existing Save validates every phase/date, actor, revision, request identity,
  -- event type, legacy links and before/after audit. No equipment stock is written.
  result:=public.hems_save_calendar_event_schedule(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This save request was used with different event details. Reload before saving.' using errcode='40001'; end if;
    return result;
  end if;
  update public.hems_calendar_events set title=title_value,note=note_value,client_name=details->>'client_name',venue=details->>'venue',location_url=details->>'location_url' where id=p_event_id;
  state:=public.hems_calendar_event_schedule(p_event_id);
  update public.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_event_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',(result->>'saved_revision')::integer);
end;
$function$;
revoke all on function public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text) from public,anon;
grant execute on function public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text) to authenticated;

notify pgrst,'reload schema';
commit;
