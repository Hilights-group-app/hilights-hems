-- Install BEFORE the matching UI. Adds only three standalone LED report types.
-- Local Event / Dry Hire creation, stock, Repaired and external Tested stay intact.
-- This migration never edits existing reports, quantities, issues or repair history.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
declare expression text; fingerprint text;
begin
  if pg_catalog.to_regprocedure('public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)') is null
    or pg_catalog.to_regprocedure('public.hems_led_event_workspace(uuid)') is null then
    raise exception 'Install the current event-report / panel-summary workflow first. Nothing was changed.';
  end if;
  select regexp_replace(pg_catalog.pg_get_expr(conbin, conrelid), '[[:space:]()]', '', 'g')
    into expression from pg_catalog.pg_constraint
    where conrelid = 'public.led_event_reports'::regclass and conname = 'led_event_reports_list_type_check' and contype = 'c';
  if expression is null or expression not in (
    $old$list_type=ANYARRAY['local_event'::text,'dry_hire'::text]$old$,
    $new$list_type=ANYARRAY['local_event'::text,'dry_hire'::text,'warehouse_inspection'::text,'handling_damage'::text,'transport_damage'::text]$new$
  ) then
    raise exception 'The live LED report type constraint differs from the supported version. Stop and export it; nothing was changed.';
  end if;
  select md5(regexp_replace(prosrc, '\s', '', 'g')) into fingerprint from pg_catalog.pg_proc
    where oid = pg_catalog.to_regprocedure('public.hems_create_led_standalone_report(uuid,text,text,integer,date,uuid)');
  if fingerprint is not null and fingerprint <> '21543377071b7847fb5c0f30de3f8194' then
    raise exception 'The standalone Create Report function has changed. Stop and export it; nothing was changed.';
  end if;
end;
$preflight$;

-- This is an LED REPORT type constraint, NOT equipment_lists.list_type.
alter table public.led_event_reports drop constraint led_event_reports_list_type_check;
alter table public.led_event_reports add constraint led_event_reports_list_type_check
  check (list_type in ('local_event','dry_hire','warehouse_inspection','handling_damage','transport_damage'));

do $source_constraint$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conrelid = 'public.led_event_reports'::regclass and conname = 'led_standalone_report_source_check') then
    alter table public.led_event_reports add constraint led_standalone_report_source_check check (
      list_type in ('local_event','dry_hire') or
      (equipment_list_id is null and stock_mode = 'panel_summary' and event_start_date is null and event_end_date is null)
    );
  end if;
end;
$source_constraint$;
create unique index if not exists led_standalone_report_reference_uidx on public.led_event_reports(list_reference)
  where list_type in ('warehouse_inspection','handling_damage','transport_damage');

create or replace function public.hems_create_led_standalone_report(
  p_row_id uuid, p_report_type text, p_title text, p_total_cabinets integer,
  p_testing_date date, p_request_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  saved public.led_event_reports%rowtype;
  actor_id uuid := auth.uid();
  title_value text := btrim(coalesce(p_title, ''));
  total_cabinets integer;
  reference_value text;
begin
  if actor_id is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can create LED reports.' using errcode = '42501';
  end if;
  if p_report_type is null or p_report_type not in ('warehouse_inspection','handling_damage','transport_damage') then
    raise exception 'Choose Warehouse Inspection, Handling Damage or Transport Damage.' using errcode = '23514';
  end if;
  if p_request_id is null or p_row_id is null or p_testing_date is null then
    raise exception 'Choose a cabinet and testing date, then refresh if needed.' using errcode = '23514';
  end if;
  if title_value = '' or length(title_value) > 160 then
    raise exception 'Enter a report title up to 160 characters.' using errcode = '23514';
  end if;
  if p_total_cabinets is null or p_total_cabinets <= 0 then
    raise exception 'Total Qty tested must be a positive whole number of cabinets.' using errcode = '23514';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(742193, 1);
  -- The client reuses this UUID after an uncertain response. Never create a
  -- second report for a retry or let another owner reuse the request.
  select * into saved from public.led_event_reports where id = p_request_id for update;
  if found then
    if saved.created_by is distinct from actor_id then
      raise exception 'This report request cannot be reused. Refresh and try again.' using errcode = '42501';
    end if;
    if saved.matrix_row_id is distinct from p_row_id or saved.list_type is distinct from p_report_type
      or saved.event_name is distinct from title_value or saved.event_quantity is distinct from p_total_cabinets
      or saved.testing_date is distinct from p_testing_date or saved.equipment_list_id is not null then
      raise exception 'This create request was already used with different details. Refresh and try again.' using errcode = '40001';
    end if;
    return to_jsonb(saved);
  end if;

  select r.qty into total_cabinets from public.matrix_rows r
    join public.matrix_models m on m.id = r.model_id
    join public.subcategories s on s.id = m.subcategory_id
    where r.id = p_row_id and s.type::text = 'led_screen_units' for key share of r;
  if not found then raise exception 'This LED cabinet no longer exists.' using errcode = '23514'; end if;
  if p_total_cabinets > coalesce(total_cabinets, 0) then
    raise exception 'Total Qty tested cannot exceed this cabinet stock (% cabinets).', coalesce(total_cabinets, 0) using errcode = '23514';
  end if;
  reference_value := 'LR-' || to_char(p_testing_date, 'YYYY') || '-' || upper(right(replace(p_request_id::text, '-', ''), 12));
  insert into public.led_event_reports (
    id, matrix_row_id, equipment_list_id, list_reference, list_type, event_name,
    location, event_start_date, event_end_date, event_quantity, testing_date,
    created_by, created_by_name, stock_mode, faulty_cabinets, summary_revision
  ) values (
    p_request_id, p_row_id, null, reference_value, p_report_type, title_value,
    '', null, null, p_total_cabinets, p_testing_date, actor_id,
    coalesce((select nullif(btrim(full_name), '') from public.profiles where id = actor_id), 'Unknown User'),
    'panel_summary', 0, 0
  ) returning * into saved;
  -- Create only stores report metadata. The existing Save Report RPC is still
  -- the sole source of unique affected-panel stock, including all its guards.
  return to_jsonb(saved);
end;
$function$;
revoke all on function public.hems_create_led_standalone_report(uuid,text,text,integer,date,uuid) from public, anon;
grant execute on function public.hems_create_led_standalone_report(uuid,text,text,integer,date,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
