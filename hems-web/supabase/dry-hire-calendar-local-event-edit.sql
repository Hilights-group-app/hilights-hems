-- Run ONCE before deploying the matching app. No existing list or stock is changed on Run.
-- Submitted Dry Hire calendar projection + owner/shared Draft / Admin submitted Local Event details.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

do $preflight$
declare actual text; signature text;
begin
  select md5(btrim(replace(prosrc,chr(13),''),E' \n\t')) into actual from pg_catalog.pg_proc
    where oid=pg_catalog.to_regprocedure('public.hems_guard_equipment_draft_sharing()');
  if actual is null or actual not in ('a34bfbec374591225c73b818c6210f1a','3b87fb146ca1b713e3171fa6140d5434') then
    raise exception 'Live draft-sharing guard changed. Stop and export hems_guard_equipment_draft_sharing(); do not bypass this check.';
  end if;
  select md5(btrim(replace(prosrc,chr(13),''),E' \n\t')) into actual from pg_catalog.pg_proc
    where oid=pg_catalog.to_regprocedure('public.hems_guard_pending_reservation()');
  if actual is null or actual not in ('867b5f51abaa8b11b4cbb85704d3ac12','81491a22c4fcb82869592a55490e2533') then
    raise exception 'Live Pending reservation guard changed. Stop and export hems_guard_pending_reservation(); do not bypass this check.';
  end if;
  foreach signature in array array[
    'public.hems_reservation_target_period(jsonb,boolean)',
    'public.hems_outgoing_free_quantity(text,uuid)',
    'public.hems_pending_window_totals(daterange,uuid,text,uuid)',
    'public.hems_can_view_equipment_list(uuid)',
    'public.hems_current_user_role()'
  ] loop
    if pg_catalog.to_regprocedure(signature) is null then raise exception 'Required function % is missing. Nothing was changed.',signature; end if;
  end loop;
  if pg_catalog.to_regprocedure('public.hems_calendar_dry_hire_lists(date,date,integer,integer)') is not null
    or pg_catalog.to_regprocedure('public.hems_check_local_event_header_dates(jsonb)') is not null
    or pg_catalog.to_regprocedure('public.hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date)') is not null then
    raise exception 'This patch is already installed, or a function with its name exists. Stop and verify; do not overwrite it.';
  end if;
end;
$preflight$;

-- Intentionally exposes ONLY calendar header metadata, also for other users' Pending hires.
-- It does NOT broaden equipment_lists RLS or expose drafts, equipment lines, quantities or notes.
create function public.hems_calendar_dry_hire_lists(
  p_start_date date,p_end_date date,p_offset integer default 0,p_limit integer default 200
) returns table(
  id uuid,reference text,list_type text,status text,event_name text,venue text,client_company text,
  setup_date date,dismantling_date date,pickup_date date,return_date date,created_by_name text
) language plpgsql stable security definer set search_path='' as $function$
begin
  if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid()
    and p.role::text in ('admin','warehouse_manager','head','viewer','project_manager')) then
    raise exception 'Sign in with a HEMS account to view the calendar.' using errcode='42501';
  end if;
  if p_start_date is null or p_end_date is null or not isfinite(p_start_date) or not isfinite(p_end_date)
    or p_end_date<p_start_date or p_end_date-p_start_date>62
    or p_offset is null or p_offset<0 or p_offset>=2000 or p_limit is null or p_limit<1 or p_limit>200 then
    raise exception 'Choose a valid calendar range and page.' using errcode='22023';
  end if;
  return query select l.id,l.reference::text,'dry_hire'::text,l.status::text,null::text,null::text,l.client_company::text,
      null::date,null::date,l.pickup_date,l.return_date,l.created_by_name::text
    from public.equipment_lists l
    where l.list_type::text='dry_hire' and l.status::text in ('pending','active','partially_returned','closed')
      and l.pickup_date is not null and l.return_date is not null and l.return_date>=l.pickup_date
      and l.pickup_date<=p_end_date and l.return_date>=p_start_date
    order by l.id limit p_limit offset p_offset;
end;
$function$;
revoke all on function public.hems_calendar_dry_hire_lists(date,date,integer,integer) from public,anon;
grant execute on function public.hems_calendar_dry_hire_lists(date,date,integer,integer) to authenticated;

-- Same active-booking protection as the existing Dry Hire date editor.
-- Dates do not release dispatched stock; only Received can do that.
create function public.hems_check_local_event_header_dates(p_list jsonb)
returns void language plpgsql volatile security definer set search_path='' as $function$
declare span daterange; line record; free bigint; reserved bigint; target_list_id uuid:=(p_list->>'id')::uuid;
begin
  if p_list->>'list_type' is distinct from 'local_event' then raise exception 'Choose a Local Event list.' using errcode='23514'; end if;
  span:=public.hems_reservation_target_period(p_list,true);
  if p_list->>'status' not in ('active','partially_returned') then return; end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Retry using Read Committed isolation.' using errcode='40001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  for line in select i.inventory_record_type::text as kind,i.inventory_record_id,min(i.display_name) as name
    from public.equipment_list_items i where i.list_id=target_list_id and i.inventory_record_type::text<>'item'
      and coalesce(i.approved_quantity,0)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)
    group by i.inventory_record_type,i.inventory_record_id order by i.inventory_record_type,i.inventory_record_id
  loop
    free:=public.hems_outgoing_free_quantity(line.kind,line.inventory_record_id);
    select t.quantity into reserved from public.hems_pending_window_totals(span,target_list_id,line.kind,line.inventory_record_id) t;
    if coalesce(reserved,0)>free then
      raise exception 'These dates conflict with another Pending reservation for %. Only % free; % reserved in the new period.',line.name,free,reserved using errcode='23514';
    end if;
  end loop;
end;
$function$;
revoke all on function public.hems_check_local_event_header_dates(jsonb) from public,anon,authenticated;

-- Replace only the reviewed Local Event exception. Preserve all other creator,
-- Submit, Share, Dry Hire and Project Manager protections.
do $sharing$
declare definition text;
  old_rule text:=$old$
    -- Scoped metadata-only exception; Submit and Share remain creator-only.
    if old.list_type::text='local_event' and old.status::text='draft' and new.status::text='draft'
      and (to_jsonb(new)-'event_name'-'venue'-'updated_at') is not distinct from (to_jsonb(old)-'event_name'-'venue'-'updated_at') then
      if public.hems_can_view_equipment_list(old.id) is not true
        or (caller=old.created_by or coalesce(old.shared_with @> array[caller],false) or public.hems_current_user_role()='admin') is not true then
        raise exception 'This draft is not shared with you.' using errcode='42501'; end if;
      return new;
    end if;
    if old.list_type::text='local_event' and old.status::text<>'draft'
      and (new.event_name is distinct from old.event_name or new.venue is distinct from old.venue) then
      if public.hems_current_user_role() is distinct from 'admin' or new.venue is distinct from old.venue then
        raise exception 'Only Admin can rename a submitted event; location stays unchanged.' using errcode='42501'; end if;
    end if;
$old$;
  new_rule text:=$new$
    -- Scoped metadata-only exception; Submit and Share remain creator-only.
    if old.list_type::text='local_event' and old.status::text='draft' and new.status::text='draft'
      and (to_jsonb(new)-'event_name'-'venue'-'setup_date'-'dismantling_date'-'updated_at') is not distinct from
        (to_jsonb(old)-'event_name'-'venue'-'setup_date'-'dismantling_date'-'updated_at') then
      if public.hems_can_view_equipment_list(old.id) is not true
        or public.hems_current_user_role()='project_manager'
        or (caller=old.created_by or coalesce(old.shared_with @> array[caller],false) or public.hems_current_user_role()='admin') is not true then
        raise exception 'This draft is not shared with you.' using errcode='42501'; end if;
      perform public.hems_check_local_event_header_dates(to_jsonb(new));
      return new;
    end if;
    if old.list_type::text='local_event' and old.status::text<>'draft'
      and (new.event_name is distinct from old.event_name or new.venue is distinct from old.venue
        or new.setup_date is distinct from old.setup_date or new.dismantling_date is distinct from old.dismantling_date) then
      if public.hems_current_user_role() is distinct from 'admin' then
        raise exception 'Only Admin can edit a submitted Local Event name, location or dates.' using errcode='42501'; end if;
      if new.setup_date is distinct from old.setup_date or new.dismantling_date is distinct from old.dismantling_date then
        perform public.hems_check_local_event_header_dates(to_jsonb(new));
      end if;
    end if;
$new$;
begin
  definition:=pg_catalog.pg_get_functiondef('public.hems_guard_equipment_draft_sharing()'::regprocedure);
  if (length(definition)-length(replace(definition,old_rule,'')))/length(old_rule)<>1 then
    raise exception 'Local Event guard structure changed. Stop and export the live function.';
  end if;
  execute replace(definition,old_rule,new_rule);
end;
$sharing$;

-- Name/location-only edits cannot alter reservations. Date edits still run the
-- full existing BEFORE guard using NEW dates, never a bypass/session flag.
do $pending$
declare definition text; needle text:=$needle$  perform pg_catalog.pg_advisory_xact_lock(742193,1);$needle$;
begin
  definition:=pg_catalog.pg_get_functiondef('public.hems_guard_pending_reservation()'::regprocedure);
  if (length(definition)-length(replace(definition,needle,'')))/length(needle)<>1 then raise exception 'Pending guard structure changed. Stop and export it.'; end if;
  execute replace(definition,needle,$insert$  if old.list_type::text='local_event' and old.status::text='pending' and new.status::text='pending'
    and (to_jsonb(new)-'event_name'-'venue'-'updated_at') is not distinct from (to_jsonb(old)-'event_name'-'venue'-'updated_at') then
    return new;
  end if;
$insert$ || needle);
end;
$pending$;

-- New RPC name leaves the old app's name-only RPC intact. No stock mutation.
create function public.hems_edit_local_event_details(
  p_list_id uuid,p_event_name text,p_venue text,p_setup_date date,p_dismantling_date date,
  p_expected_name text,p_expected_venue text,p_expected_status text,p_expected_setup date,p_expected_dismantling date
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare parent public.equipment_lists%rowtype; caller uuid:=auth.uid(); role_name text; actor text;
  event_title text:=btrim(coalesce(p_event_name,'')); location_name text:=btrim(coalesce(p_venue,''));
begin
  role_name:=public.hems_current_user_role();
  if caller is null or role_name='project_manager' then raise exception 'You cannot edit this equipment list.' using errcode='42501'; end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Retry using Read Committed isolation.' using errcode='40001'; end if;
  -- Use the existing global stock lock BEFORE the list lock, like dispatch/date edits.
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into parent from public.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
  if not found or parent.list_type::text<>'local_event' then raise exception 'This Local Event is unavailable.' using errcode='42501'; end if;
  if parent.status::text='draft' then
    if (parent.created_by=caller or coalesce(parent.shared_with @> array[caller],false) or role_name='admin') is not true then
      raise exception 'This draft is not shared with you.' using errcode='42501'; end if;
  elsif parent.status::text in ('pending','active','partially_returned','closed') then
    if role_name is distinct from 'admin' then raise exception 'Only Admin can edit a submitted Local Event.' using errcode='42501'; end if;
  else raise exception 'This event cannot be edited.' using errcode='23514'; end if;
  if parent.status::text is distinct from p_expected_status or parent.event_name is distinct from p_expected_name
    or parent.venue is distinct from p_expected_venue or parent.setup_date is distinct from p_expected_setup
    or parent.dismantling_date is distinct from p_expected_dismantling then
    raise exception 'Event name, location, dates or status changed. Refresh before editing.' using errcode='40001';
  end if;
  if length(event_title) not between 1 and 200 or length(location_name) not between 1 and 300 then
    raise exception 'Enter an event name up to 200 characters and a location up to 300.' using errcode='23514'; end if;
  if p_setup_date is null or p_dismantling_date is null or not isfinite(p_setup_date) or not isfinite(p_dismantling_date) or p_dismantling_date<p_setup_date then
    raise exception 'Enter valid Setup and Dismantling dates (Dismantling on or after Setup).' using errcode='22007'; end if;
  if parent.event_name is distinct from event_title or parent.venue is distinct from location_name
    or parent.setup_date is distinct from p_setup_date or parent.dismantling_date is distinct from p_dismantling_date then
    update public.equipment_lists set event_name=event_title,venue=location_name,setup_date=p_setup_date,dismantling_date=p_dismantling_date,updated_at=now() where id=parent.id;
    select nullif(btrim(full_name),'') into actor from public.profiles where id=caller;
    insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
      values(parent.id,'event_details_updated',parent.reference || ' event details updated',caller,coalesce(actor,'Team member'),
        jsonb_build_object('old_event_name',parent.event_name,'new_event_name',event_title,'old_location',parent.venue,'new_location',location_name,
          'old_setup_date',parent.setup_date,'new_setup_date',p_setup_date,'old_dismantling_date',parent.dismantling_date,'new_dismantling_date',p_dismantling_date));
  end if;
  return jsonb_build_object('id',parent.id,'event_name',event_title,'venue',location_name,'setup_date',p_setup_date,'dismantling_date',p_dismantling_date,'status',parent.status);
end;
$function$;
revoke all on function public.hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date) from public,anon;
grant execute on function public.hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date) to authenticated;

notify pgrst,'reload schema';
commit;
