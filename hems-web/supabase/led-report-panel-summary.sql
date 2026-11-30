-- Install before the matching UI. Existing reports/stock are NOT converted here.
-- One unique faulty-cabinet total controls stock; overlapping fault counts do not.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $$ declare body text; fingerprint text; begin
  if to_regclass('public.led_event_reports') is null
    or to_regprocedure('public.hems_open_repair_quantity(text,uuid)') is null then
    raise exception 'Install led-event-reports.sql and the LED repair lifecycle first.';
  end if;
  select prosrc into body from pg_catalog.pg_proc where oid=to_regprocedure('public.hems_led_issue_stock()');
  fingerprint:=md5(regexp_replace(body,'\s','','g'));
  if fingerprint is null or fingerprint not in ('16a23570236f6464923180d267d3caf1','5a93c97316710177190f83c7412f3786') then
    raise exception 'Live hems_led_issue_stock() differs from the supported LED repair version. Stop and export its definition. Nothing was changed.';
  end if;
end; $$;

alter table public.led_event_reports
  add column if not exists stock_mode text not null default 'legacy_issues' check(stock_mode in ('legacy_issues','panel_summary')),
  add column if not exists faulty_cabinets integer not null default 0 check(faulty_cabinets>=0),
  add column if not exists fault_counts jsonb not null default '{}'::jsonb,
  add column if not exists summary_note text not null default '',
  add column if not exists summary_photos text[] not null default '{}',
  add column if not exists summary_revision integer not null default 0;
-- Existing records retain legacy_issues; the existing Create Report RPC uses this default.
alter table public.led_event_reports alter column stock_mode set default 'panel_summary';
alter table public.led_maintenance_logs
  add column if not exists counts_stock boolean not null default true,
  add column if not exists is_report_summary boolean not null default false;
create unique index if not exists led_report_summary_ledger_idx on public.led_maintenance_logs(event_report_id) where is_report_summary;

create table if not exists public.led_report_summary_changes(
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.led_event_reports(id) on delete restrict,
  request_id uuid not null,
  payload_hash text not null,
  before_state jsonb not null,
  after_state jsonb not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null,
  created_at timestamptz not null default now(),
  unique(report_id,request_id)
);
alter table public.led_report_summary_changes enable row level security;
revoke all on public.led_report_summary_changes from public,anon,authenticated;
grant select on public.led_report_summary_changes to authenticated;
drop policy if exists "LED report summary audit read" on public.led_report_summary_changes;
create policy "LED report summary audit read" on public.led_report_summary_changes for select to authenticated using(auth.uid() is not null);

-- Minimal, fingerprint-checked extension of the existing trigger. All stock,
-- repair/Tested counters, availability and external-maintenance checks stay intact.
-- Archived old issue details have counts_stock=false, retaining their original data.
do $$ declare definition text; fingerprint text; begin
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc
    where oid='public.hems_led_issue_stock()'::regprocedure;
  if fingerprint='16a23570236f6464923180d267d3caf1' then
    select pg_catalog.pg_get_functiondef('public.hems_led_issue_stock()'::regprocedure) into definition;
    definition:=replace(definition,'if old.problem_type not in','if old.counts_stock and old.problem_type not in');
    definition:=replace(definition,'if new.problem_type not in','if new.counts_stock and new.problem_type not in');
    execute definition;
  end if;
end; $$;

create or replace function public.hems_guard_led_event_issue()
returns trigger language plpgsql security definer set search_path='' as $$
declare report public.led_event_reports%rowtype; record_row public.led_maintenance_logs%rowtype;
  internal_save boolean:=coalesce(current_setting('hems.led_summary_save',true),'')='on';
begin
  if tg_op='DELETE' then record_row:=old; else record_row:=new; end if;
  if tg_op='UPDATE' and (new.event_report_id is distinct from old.event_report_id
    or new.matrix_row_id is distinct from old.matrix_row_id) then
    raise exception 'An issue cannot be moved to another report. Its repair history must stay together.' using errcode='23514';
  end if;
  if record_row.event_report_id is null then
    if record_row.is_report_summary or not record_row.counts_stock then raise exception 'Summary stock must belong to an event report.'; end if;
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  -- Serialize a stale legacy Add Issue with conversion: after waiting it must
  -- recheck the committed stock_mode, not sneak in a second stock deduction.
  select * into report from public.led_event_reports where id=record_row.event_report_id and matrix_row_id=record_row.matrix_row_id for key share;
  if not found then raise exception 'The selected event report does not belong to this cabinet.' using errcode='23514'; end if;
  if auth.uid() is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can edit LED report issues.' using errcode='42501';
  end if;
  if not internal_save then
    if tg_op='UPDATE' and (new.counts_stock is distinct from old.counts_stock or new.is_report_summary is distinct from old.is_report_summary) then
      raise exception 'Use Save Report to change unique faulty panels.';
    end if;
    if record_row.is_report_summary then
      -- The existing trusted repair / external Tested paths may reduce remaining stock only.
      if tg_op<>'UPDATE' then raise exception 'Use Save Report to change unique faulty panels.'; end if;
      if coalesce(current_setting('hems.testing_led_stock',true),'')<>'on'
        or (to_jsonb(new)-'stock_quantity'-'repaired_quantity'-'repaired_at'-'repaired_by')
          is distinct from (to_jsonb(old)-'stock_quantity'-'repaired_quantity'-'repaired_at'-'repaired_by') then
        raise exception 'Use Save Report to change unique faulty panels.';
      end if;
    elsif report.stock_mode='panel_summary' or not record_row.counts_stock then
      raise exception 'This report uses one faulty-panel total. Old issue details are read-only; use Save Report.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  new.event_name:=report.event_name; new.event_date:=report.event_start_date;
  return new;
end; $$;
revoke all on function public.hems_guard_led_event_issue() from public,anon,authenticated;

create or replace function public.hems_led_panel_summary(p_report_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare report public.led_event_reports%rowtype; cabinet jsonb; ledger jsonb; legacy jsonb; repairs jsonb; changes jsonb; blocked boolean;
begin
  if auth.uid() is null then raise exception 'Sign in to view LED reports.' using errcode='42501'; end if;
  select * into report from public.led_event_reports where id=p_report_id;
  if not found then raise exception 'This event report no longer exists.' using errcode='23514'; end if;
  select jsonb_build_object('id',r.id,'size',r.size,'cabinet_model',r.cabinet_model,'model_name',m.name,
    'available_qty',r.available_qty,'maintenance_qty',r.maintenance_qty)
    into cabinet from public.matrix_rows r join public.matrix_models m on m.id=r.model_id where r.id=report.matrix_row_id;
  select to_jsonb(x) into ledger from public.led_maintenance_logs x where x.event_report_id=p_report_id and x.is_report_summary;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into legacy
    from public.led_maintenance_logs x where x.event_report_id=p_report_id and not x.is_report_summary;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id),'[]'::jsonb) into repairs
    from public.led_issue_repairs h join public.led_maintenance_logs x on x.id=h.issue_id where x.event_report_id=p_report_id;
  select coalesce(jsonb_agg(to_jsonb(h)-'payload_hash' order by h.created_at desc,h.id),'[]'::jsonb) into changes
    from public.led_report_summary_changes h where h.report_id=p_report_id;
  blocked:=report.stock_mode='legacy_issues' and exists(select 1 from public.led_maintenance_logs x
    where x.event_report_id=p_report_id and (x.repaired_quantity>0 or exists(select 1 from public.led_issue_repairs h where h.issue_id=x.id)));
  return jsonb_build_object('report',to_jsonb(report),'row',cabinet,'ledger',ledger,'previous_issues',legacy,'repairs',repairs,'changes',changes,
    'conversion_blocked',blocked,'external_repair_quantity',public.hems_open_repair_quantity('matrix_row',report.matrix_row_id));
end; $$;
revoke all on function public.hems_led_panel_summary(uuid) from public,anon;
grant execute on function public.hems_led_panel_summary(uuid) to authenticated;

create or replace function public.hems_save_led_panel_summary(
  p_report_id uuid,p_faulty_cabinets integer,p_fault_counts jsonb,p_note text,p_photos text[],
  p_expected_revision integer,p_request_id uuid
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare report public.led_event_reports%rowtype; ledger public.led_maintenance_logs%rowtype;
  previous_request public.led_report_summary_changes%rowtype; stock public.matrix_rows%rowtype;
  row_id uuid; actor text; counts jsonb:='{}'::jsonb; name text; count_value numeric;
  note_value text:=btrim(coalesce(p_note,'')); photos text[]:=coalesce(p_photos,'{}');
  fingerprint text; before_state jsonb; after_state jsonb; old_reserved integer; new_reserved integer; old_logs jsonb;
begin
  if auth.uid() is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can save LED reports.' using errcode='42501';
  end if;
  if p_faulty_cabinets is null or p_faulty_cabinets<0 or p_request_id is null or p_expected_revision is null then
    raise exception 'Enter a non-negative whole number of faulty cabinets and refresh the report.' using errcode='23514';
  end if;
  if jsonb_typeof(p_fault_counts) is distinct from 'object' then raise exception 'Invalid issue details.'; end if;
  if exists(select 1 from jsonb_object_keys(p_fault_counts) k where k not in ('dead_pixels','pixel_damage','ic_problem','housing_damage','flight_case_damage')) then
    raise exception 'Unknown issue category.';
  end if;
  foreach name in array array['dead_pixels','pixel_damage','ic_problem','housing_damage','flight_case_damage'] loop
    if p_fault_counts ? name and jsonb_typeof(p_fault_counts->name)<>'number' then raise exception 'Issue counts must be non-negative whole numbers.'; end if;
    count_value:=coalesce((p_fault_counts->>name)::numeric,0);
    if count_value<0 or count_value<>trunc(count_value) or count_value>1000000 then raise exception 'Issue counts must be whole numbers between 0 and 1000000.'; end if;
    counts:=counts || jsonb_build_object(name,count_value::integer);
  end loop;
  if length(note_value)>4000 or cardinality(photos)>3 or coalesce(array_ndims(photos),1)>1 then raise exception 'Use a note up to 4000 characters and at most 3 photos.'; end if;
  if exists(select 1 from unnest(photos) photo where photo is null or length(photo)>1500 or photo !~ '^https://') then
    raise exception 'Report photos must be uploaded image links.';
  end if;
  fingerprint:=md5(jsonb_build_object('faulty',p_faulty_cabinets,'counts',counts,'note',note_value,'photos',to_jsonb(photos))::text);
  -- Same serialization and lock ordering as dispatch, repair and external Tested.
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select matrix_row_id into row_id from public.led_event_reports where id=p_report_id;
  if not found then raise exception 'This event report no longer exists.'; end if;
  perform 1 from public.led_maintenance_logs where matrix_row_id=row_id order by created_at,id for update;
  select * into report from public.led_event_reports where id=p_report_id for update;
  select * into stock from public.matrix_rows where id=row_id for update;
  if not found then raise exception 'The LED stock row no longer exists.'; end if;
  select * into previous_request from public.led_report_summary_changes where report_id=p_report_id and request_id=p_request_id;
  if found then
    if previous_request.payload_hash<>fingerprint then raise exception 'This save request was already used. Refresh the report.' using errcode='40001'; end if;
    return public.hems_led_panel_summary(p_report_id);
  end if;
  if report.summary_revision<>p_expected_revision then raise exception 'Another user changed this report. Refresh before saving.' using errcode='40001'; end if;
  if p_faulty_cabinets>report.event_quantity then raise exception 'Faulty panels cannot exceed the cabinets sent to this event.' using errcode='23514'; end if;
  select * into ledger from public.led_maintenance_logs where event_report_id=p_report_id and is_report_summary;
  if p_faulty_cabinets<coalesce(ledger.repaired_quantity,0) then raise exception 'Faulty total cannot be less than the already repaired panels. Repair history is kept.'; end if;
  if report.stock_mode='legacy_issues' and exists(select 1 from public.led_maintenance_logs x where x.event_report_id=p_report_id
    and (x.repaired_quantity>0 or exists(select 1 from public.led_issue_repairs h where h.issue_id=x.id))) then
    raise exception 'This previous report already has repair/Tested history. Keep it unchanged and review its unique panels before conversion.';
  end if;
  if (report.stock_mode='legacy_issues' or p_faulty_cabinets<>report.faulty_cabinets)
    and public.hems_open_repair_quantity('matrix_row',row_id)>0 then
    raise exception 'Complete the active external repair (Received / Tested) before changing faulty-panel stock.';
  end if;
  select coalesce(sum(stock_quantity),0)::integer,coalesce(jsonb_agg(jsonb_build_object('id',id,'stock_quantity',stock_quantity,'qty',qty,'problem_type',problem_type)),'[]'::jsonb)
    into old_reserved,old_logs from public.led_maintenance_logs where event_report_id=p_report_id;
  before_state:=jsonb_build_object('stock_mode',report.stock_mode,'faulty_cabinets',report.faulty_cabinets,'reserved',old_reserved,
    'fault_counts',report.fault_counts,'note',report.summary_note,'photos',to_jsonb(report.summary_photos),'logs',old_logs);
  select coalesce(nullif(btrim(full_name),''),'Unknown User') into actor from public.profiles where id=auth.uid();
  perform pg_catalog.set_config('hems.led_summary_save','on',true);
  if report.stock_mode='legacy_issues' then
    -- Explicit user-confirmed unique total. Release duplicate old stock without
    -- deleting/retyping old issues or fabricating Repaired events.
    update public.led_maintenance_logs set counts_stock=false where event_report_id=p_report_id and not is_report_summary;
  end if;
  if ledger.id is null and p_faulty_cabinets>0 then
    insert into public.led_maintenance_logs(matrix_row_id,event_report_id,problem_type,qty,is_report_summary,created_by,note)
      values(row_id,p_report_id,'dead_pixels',p_faulty_cabinets,true,coalesce(actor,'Unknown User'),'Unique faulty panels (report summary; not a Dead Pixels count)');
  elsif ledger.id is not null and p_faulty_cabinets=0 then
    -- Only an un-repaired, mistaken summary may be cleared; audit retains it.
    if exists(select 1 from public.led_issue_repairs where issue_id=ledger.id) then raise exception 'A summary with repair history cannot be cleared.'; end if;
    delete from public.led_maintenance_logs where id=ledger.id;
  elsif ledger.id is not null and p_faulty_cabinets<>ledger.qty then
    update public.led_maintenance_logs set qty=p_faulty_cabinets where id=ledger.id;
  end if;
  update public.led_event_reports set stock_mode='panel_summary',faulty_cabinets=p_faulty_cabinets,fault_counts=counts,
    summary_note=note_value,summary_photos=photos,summary_revision=summary_revision+1 where id=p_report_id returning * into report;
  perform pg_catalog.set_config('hems.led_summary_save','off',true);
  select coalesce(sum(stock_quantity),0)::integer into new_reserved from public.led_maintenance_logs where event_report_id=p_report_id;
  after_state:=jsonb_build_object('stock_mode',report.stock_mode,'faulty_cabinets',report.faulty_cabinets,'reserved',new_reserved,
    'fault_counts',counts,'note',note_value,'photos',to_jsonb(photos),'revision',report.summary_revision);
  insert into public.led_report_summary_changes(report_id,request_id,payload_hash,before_state,after_state,actor_id,actor_name)
    values(p_report_id,p_request_id,fingerprint,before_state,after_state,auth.uid(),coalesce(actor,'Unknown User'));
  return public.hems_led_panel_summary(p_report_id);
end; $$;
revoke all on function public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid) from public,anon;
grant execute on function public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid) to authenticated;

create or replace function public.hems_led_event_workspace(p_row_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cabinet jsonb; reports jsonb; old_count integer;
begin
  if auth.uid() is null then raise exception 'Sign in to view LED reports.' using errcode='42501'; end if;
  select jsonb_build_object('id',r.id,'model_id',m.id,'model_name',m.name,'size',r.size,'cabinet_model',r.cabinet_model)
    into cabinet from public.matrix_rows r join public.matrix_models m on m.id=r.model_id
      join public.subcategories s on s.id=m.subcategory_id where r.id=p_row_id and s.type::text='led_screen_units';
  if not found then raise exception 'This LED cabinet no longer exists.' using errcode='23514'; end if;
  with totals as (
    select event_report_id,count(*) filter(where not is_report_summary)::integer as issue_count,
      sum(qty) filter(where counts_stock) as issue_quantity,
      sum(case when not counts_stock then 0 when problem_type in ('damaged_housing','hub_card_problem') then greatest(0,qty-coalesce(repaired_quantity,0)) else greatest(0,stock_quantity) end) as remaining_quantity
    from public.led_maintenance_logs where matrix_row_id=p_row_id and event_report_id is not null group by event_report_id
  ) select coalesce(jsonb_agg((to_jsonb(r)-'summary_note'-'summary_photos') || jsonb_build_object(
    'issue_count',case when r.stock_mode='panel_summary' then (select count(*) from jsonb_each(r.fault_counts) kv where (kv.value::text)::numeric>0) else coalesce(t.issue_count,0) end,
    'issue_quantity',case when r.stock_mode='panel_summary' then r.faulty_cabinets else coalesce(t.issue_quantity,0) end,
    'remaining_quantity',coalesce(t.remaining_quantity,0)) order by r.testing_date desc,r.created_at desc),'[]'::jsonb)
    into reports from public.led_event_reports r left join totals t on t.event_report_id=r.id where r.matrix_row_id=p_row_id;
  select count(*)::integer into old_count from public.led_maintenance_logs where matrix_row_id=p_row_id and event_report_id is null;
  return jsonb_build_object('row',cabinet,'reports',reports,'legacy_issue_count',old_count);
end; $$;
revoke all on function public.hems_led_event_workspace(uuid) from public,anon;
grant execute on function public.hems_led_event_workspace(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
