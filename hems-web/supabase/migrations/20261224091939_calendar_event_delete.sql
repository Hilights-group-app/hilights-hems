-- Calendar deletion keeps the original event, timing, audit trail and list links.
-- Only an authenticated Admin / home-branch Project Manager can remove it from the agenda.
begin;
do $preflight$
begin
  if pg_catalog.to_regclass('public.hems_calendar_events') is null
    or pg_catalog.to_regclass('hems_branch_internal.hems_calendar_events') is null
    or pg_catalog.to_regprocedure('public.hems_calendar_write_allowed()') is null
    or pg_catalog.to_regprocedure('public.hems_current_branch()') is null then
    raise exception 'Install the branch and calendar permissions updates first.';
  end if;
  if pg_catalog.to_regclass('hems_branch_internal.calendar_event_deletions') is not null
    or pg_catalog.to_regprocedure('public.hems_delete_calendar_event(uuid,integer,uuid)') is not null then
    raise exception 'Calendar Delete is already installed. Do not rerun this migration.';
  end if;
  if md5(pg_catalog.pg_get_viewdef('hems_branch_internal.hems_calendar_events'::regclass,true))
    <> '9eee6a755b0719d59963624ed1d9ce6d' then
    raise exception 'Calendar branch view changed. Review its definition before installing Delete.';
  end if;
end;
$preflight$;

create table hems_branch_internal.calendar_event_deletions (
  event_id uuid primary key references public.hems_calendar_events(id) on delete restrict,
  branch_id text not null check (branch_id in ('dubai','ksa')),
  request_id uuid not null unique,
  expected_revision integer not null check (expected_revision >= 0),
  actor_id uuid not null,
  deleted_at timestamptz not null default now()
);
comment on table hems_branch_internal.calendar_event_deletions is 'Calendar-only deletion receipts; original records, inventory and equipment lists are preserved.';
alter table hems_branch_internal.calendar_event_deletions enable row level security;
revoke all on table hems_branch_internal.calendar_event_deletions from public,anon,authenticated;
grant select on table hems_branch_internal.calendar_event_deletions to authenticated;
create policy calendar_deletions_branch_read on hems_branch_internal.calendar_event_deletions
  for select to authenticated using ((select auth.uid()) is not null and branch_id=(select public.hems_current_branch()));

-- The same exclusion covers REST reads, the event picker, PDF inputs and existing RPCs.
create policy hems_calendar_active_read on public.hems_calendar_events as restrictive for select to authenticated
  using (not exists(select 1 from hems_branch_internal.calendar_event_deletions d where d.event_id=hems_calendar_events.id));
create or replace view hems_branch_internal.hems_calendar_events
  with (security_invoker=true,check_option=cascaded) as
select e.id,e.title,e.venue,e.start_date,e.end_date,e.note,e.created_by,e.created_by_name,e.created_at,
  e.event_type,e.show_date,e.schedule_mode,e.schedule_revision,e.client_name,e.location_url,e.branch_id
from public.hems_calendar_events e
where e.branch_id=public.hems_current_branch()
  and not exists(select 1 from hems_branch_internal.calendar_event_deletions d where d.event_id=e.id);

create function hems_branch_internal.delete_calendar_event(p_event_id uuid,p_expected_revision integer,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  actor uuid:=auth.uid(); selected_branch text:=public.hems_current_branch();
  saved public.hems_calendar_events%rowtype;
  prior hems_branch_internal.calendar_event_deletions%rowtype;
begin
  if actor is null or public.hems_calendar_write_allowed() is not true then
    raise exception 'Only Admin and Project Manager can delete calendar events in this branch.' using errcode='42501';
  end if;
  if p_event_id is null or p_request_id is null or p_expected_revision is null or p_expected_revision<0 then
    raise exception 'Reload the event before deleting it.' using errcode='23514';
  end if;
  -- Share the existing create/edit locks; a stale confirmation must never delete a newer edit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_event_id::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select * into saved from public.hems_calendar_events
    where id=p_event_id and branch_id=selected_branch for update;
  if not found then raise exception 'This event is not available in this branch.' using errcode='42501'; end if;
  select * into prior from hems_branch_internal.calendar_event_deletions where event_id=p_event_id;
  if found then
    if prior.actor_id is distinct from actor or prior.request_id is distinct from p_request_id
      or prior.expected_revision is distinct from p_expected_revision or prior.branch_id is distinct from selected_branch then
      raise exception 'This event was already deleted. Refresh the calendar.' using errcode='40001';
    end if;
    return jsonb_build_object('deleted',true,'event_id',saved.id,'request_id',prior.request_id,'branch',prior.branch_id);
  end if;
  if saved.schedule_revision is distinct from p_expected_revision then
    raise exception 'Another user changed this event. Reload it before deleting.' using errcode='40001';
  end if;
  if exists(select 1 from hems_branch_internal.calendar_event_deletions where request_id=p_request_id) then
    raise exception 'This delete request was already used. Reload the event.' using errcode='40001';
  end if;
  insert into hems_branch_internal.calendar_event_deletions(event_id,branch_id,request_id,expected_revision,actor_id)
    values(saved.id,selected_branch,p_request_id,p_expected_revision,actor);
  return jsonb_build_object('deleted',true,'event_id',saved.id,'request_id',p_request_id,'branch',selected_branch);
end;
$function$;
revoke all on function hems_branch_internal.delete_calendar_event(uuid,integer,uuid) from public,anon,authenticated;
grant execute on function hems_branch_internal.delete_calendar_event(uuid,integer,uuid) to authenticated;

-- The exposed wrapper cannot bypass permissions or call arbitrary SQL.
create function public.hems_delete_calendar_event(p_event_id uuid,p_expected_revision integer,p_request_id uuid)
returns jsonb language sql security invoker set search_path='' as $function$
  select hems_branch_internal.delete_calendar_event(p_event_id,p_expected_revision,p_request_id);
$function$;
revoke all on function public.hems_delete_calendar_event(uuid,integer,uuid) from public,anon,authenticated;
grant execute on function public.hems_delete_calendar_event(uuid,integer,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
