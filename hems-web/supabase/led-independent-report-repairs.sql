-- Run this focused patch after led-report-panel-summary.sql (and the existing 24-photo patch).
-- Separates NEW report stock from external repair requests already active when it was saved.
-- Existing stock, old issue quantities, requests, notes, photos and repair history are not rewritten.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $check$ declare fingerprint text; begin
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)');
  if fingerprint is null or fingerprint not in ('fc11baf4b08f7b2f75819e22a06ff315','b034b50a86eb8ef704ae1a4ed1e7e4ab','46ed0fbd2c4a406e7ff107a817d249fc','d2f13449b85784d0a00ec9f063a990bf') then
    raise exception 'Live hems_save_led_panel_summary differs from the supported version. Stop and export its definition. Nothing was changed.';
  end if;
end; $check$;
do $check$ declare fingerprint text; begin
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_repair_led_issue(uuid,integer,integer,text)');
  if fingerprint is null or fingerprint not in ('fcd1d6f679dc3d8d919fa9d4cd7dabe6','7e5931c4dc0641eb9aeff28e75abd05c') then
    raise exception 'Live hems_repair_led_issue differs from the supported version. Stop and export its definition. Nothing was changed.';
  end if;
end; $check$;
do $check$ declare fingerprint text; begin
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.test_maintenance_list_item(uuid)');
  if fingerprint is null or fingerprint not in ('746336fc42a8f314ff6bcba3c679c191','09bf6ba4eaf84305b3849b74fd25f028') then
    raise exception 'Live test_maintenance_list_item differs from the supported version. Stop and export its definition. Nothing was changed.';
  end if;
end; $check$;
do $check$ declare fingerprint text; begin
  select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_led_panel_summary(uuid)');
  if fingerprint is null or fingerprint not in ('ae0278543e20fc431dcf2efd7392a43b','138a59be0c58430962cbc711636a6c7d') then
    raise exception 'Live hems_led_panel_summary differs from the supported version. Stop and export its definition. Nothing was changed.';
  end if;
end; $check$;
do $check$ begin
  if (select md5(regexp_replace(prosrc,'\s','','g')) from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_led_issue_stock()')) is distinct from '5a93c97316710177190f83c7412f3786' then
    raise exception 'Live hems_led_issue_stock differs from the supported summary version. Stop and export it. Nothing was changed.';
  end if;
  if (select md5(regexp_replace(prosrc,'\s','','g')) from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_open_repair_quantity(text,uuid)')) is distinct from '068fd3b636d2d0ac88803b8c716f3690' then
    raise exception 'Live hems_open_repair_quantity has changed. Stop and export it. Nothing was changed.';
  end if;
end; $check$;

do $check$ begin
  if pg_catalog.to_regprocedure('public.hems_capture_led_report_repair_scope()') is not null and
    (select md5(regexp_replace(prosrc,'\s','','g')) from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_capture_led_report_repair_scope()')) is distinct from 'b13991b9df15978317e3c72f2f1229b5' then
    raise exception 'Live hems_capture_led_report_repair_scope has changed. Stop and export it. Nothing was changed.';
  end if;
end; $check$;
do $check$ begin
  if pg_catalog.to_regprocedure('public.hems_led_issue_has_independent_scope(uuid)') is not null and
    (select md5(regexp_replace(prosrc,'\s','','g')) from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_led_issue_has_independent_scope(uuid)')) is distinct from '4354c025dda64d38c57affc00fe30847' then
    raise exception 'Live hems_led_issue_has_independent_scope has changed. Stop and export it. Nothing was changed.';
  end if;
end; $check$;
do $check$ begin
  if pg_catalog.to_regprocedure('public.hems_led_local_repair_capacity(uuid)') is not null and
    (select md5(regexp_replace(prosrc,'\s','','g')) from pg_catalog.pg_proc where oid=pg_catalog.to_regprocedure('public.hems_led_local_repair_capacity(uuid)')) is distinct from '6bf686d7aef9c5ccf459b52cbf9723e0' then
    raise exception 'Live hems_led_local_repair_capacity has changed. Stop and export it. Nothing was changed.';
  end if;
end; $check$;

alter table public.led_maintenance_logs add column if not exists prior_external_repair_ids uuid[] not null default '{}';

-- Snapshot is server-owned and immutable. New requests are deliberately NOT added later.
create or replace function public.hems_capture_led_report_repair_scope()
returns trigger language plpgsql security definer set search_path='' as $scope$
begin
  if tg_op='UPDATE' then
    if new.prior_external_repair_ids is distinct from old.prior_external_repair_ids then
      raise exception 'The report external-repair snapshot is immutable.' using errcode='42501';
    end if;
  else
    new.prior_external_repair_ids:='{}'::uuid[];
    if new.is_report_summary and new.event_report_id is not null then
      select coalesce(array_agg(r.id order by r.id),'{}'::uuid[]) into new.prior_external_repair_ids
      from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
      where r.inventory_record_type='matrix_row' and r.inventory_record_id=new.matrix_row_id
        and r.source_type='maintenance' and r.status in ('sent','received')
        and r.quantity>r.tested_quantity and l.list_type='maintenance' and l.status='active';
    end if;
  end if;
  return new;
end; $scope$;
revoke all on function public.hems_capture_led_report_repair_scope() from public,anon,authenticated;
drop trigger if exists hems_led_issue_scope on public.led_maintenance_logs;
create trigger hems_led_issue_scope before insert or update on public.led_maintenance_logs
  for each row execute function public.hems_capture_led_report_repair_scope();

create or replace function public.hems_led_issue_has_independent_scope(p_issue_id uuid)
returns boolean language sql stable security definer set search_path='' as $scope$
  select exists(select 1 from public.led_maintenance_logs x
    where x.id=p_issue_id and x.is_report_summary and x.counts_stock and x.event_report_id is not null
      and not exists(select 1 from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
        where r.inventory_record_type='matrix_row' and r.inventory_record_id=x.matrix_row_id
          and r.source_type='maintenance' and r.status in ('sent','received') and r.quantity>r.tested_quantity
          and l.list_type='maintenance' and l.status='active' and not (r.id=any(x.prior_external_repair_ids))));
$scope$;
revoke all on function public.hems_led_issue_has_independent_scope(uuid) from public,anon,authenticated;

create or replace function public.hems_led_local_repair_capacity(p_issue_id uuid)
returns integer language sql stable security definer set search_path='' as $scope$
  select coalesce((select greatest(0,least(x.stock_quantity,coalesce(c.maintenance_qty,0)-public.hems_open_repair_quantity('matrix_row',c.id)))
    from public.led_maintenance_logs x join public.matrix_rows c on c.id=x.matrix_row_id
    where x.id=p_issue_id and public.hems_led_issue_has_independent_scope(x.id)),0);
$scope$;
revoke all on function public.hems_led_local_repair_capacity(uuid) from public,anon,authenticated;

do $patch$ declare definition text; fingerprint text; begin
  select pg_catalog.pg_get_functiondef('public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)'::regprocedure),md5(regexp_replace(prosrc,'\s','','g'))
    into definition,fingerprint from pg_catalog.pg_proc where oid='public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)'::regprocedure;
  if fingerprint in ('fc11baf4b08f7b2f75819e22a06ff315','b034b50a86eb8ef704ae1a4ed1e7e4ab') then
    definition:=replace(definition,$before$  if (report.stock_mode='legacy_issues' or p_faulty_cabinets<>report.faulty_cabinets)
    and public.hems_open_repair_quantity('matrix_row',row_id)>0 then
    raise exception 'Complete the active external repair (Received / Tested) before changing faulty-panel stock.';
  end if;$before$,$after$  -- HEMS_LED_INDEPENDENT_REPORTS_V1: a new summary adds separate stock; old repair requests stay protected.
  if public.hems_open_repair_quantity('matrix_row',row_id)>0 and (
    report.stock_mode='legacy_issues' or
    (p_faulty_cabinets<>report.faulty_cabinets and ledger.id is not null
      and public.hems_led_issue_has_independent_scope(ledger.id) is not true)
  ) then
    raise exception 'This report may include panels assigned to an external repair. Complete Received / Tested before changing its affected total.';
  end if;$after$);
    execute definition;
    select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid='public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)'::regprocedure;
    if fingerprint not in ('46ed0fbd2c4a406e7ff107a817d249fc','d2f13449b85784d0a00ec9f063a990bf') then raise exception 'Patch verification failed for hems_save_led_panel_summary. No changes were committed.'; end if;
  end if;
end; $patch$;

do $patch$ declare definition text; fingerprint text; begin
  select pg_catalog.pg_get_functiondef('public.hems_repair_led_issue(uuid,integer,integer,text)'::regprocedure),md5(regexp_replace(prosrc,'\s','','g'))
    into definition,fingerprint from pg_catalog.pg_proc where oid='public.hems_repair_led_issue(uuid,integer,integer,text)'::regprocedure;
  if fingerprint in ('fcd1d6f679dc3d8d919fa9d4cd7dabe6') then
    definition:=replace(definition,$before$ if public.hems_open_repair_quantity('matrix_row',v_row_id)>0 then
  raise exception 'This cabinet type has an active external repair. Complete Received and Tested in the maintenance list first.';
 end if;$before$,$after$ -- HEMS_LED_INDEPENDENT_REPORTS_V1: only an independently-created summary can bypass the old row-wide block.
 if public.hems_open_repair_quantity('matrix_row',v_row_id)>0 and
   public.hems_led_issue_has_independent_scope(v_issue.id) is not true then
  raise exception 'This report may include panels assigned to an external repair. Complete Received / Tested for those panels first.';
 end if;
 if v_stock_tracked and coalesce(v_row.maintenance_qty,0)-p_quantity<public.hems_open_repair_quantity('matrix_row',v_row_id) then
  raise exception 'Repair / stock mismatch. External repair quantities must remain in Maintenance.';
 end if;$after$);
    execute definition;
    select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid='public.hems_repair_led_issue(uuid,integer,integer,text)'::regprocedure;
    if fingerprint not in ('7e5931c4dc0641eb9aeff28e75abd05c') then raise exception 'Patch verification failed for hems_repair_led_issue. No changes were committed.'; end if;
  end if;
end; $patch$;

do $patch$ declare definition text; fingerprint text; begin
  select pg_catalog.pg_get_functiondef('public.test_maintenance_list_item(uuid)'::regprocedure),md5(regexp_replace(prosrc,'\s','','g'))
    into definition,fingerprint from pg_catalog.pg_proc where oid='public.test_maintenance_list_item(uuid)'::regprocedure;
  if fingerprint in ('746336fc42a8f314ff6bcba3c679c191') then
    definition:=replace(definition,$before$     where matrix_row_id=r.inventory_record_id and stock_quantity>0 order by created_at,id for update$before$,$after$     -- HEMS_LED_INDEPENDENT_REPORTS_V1: this older request must not consume a later independent report.
     where matrix_row_id=r.inventory_record_id and stock_quantity>0
       and not (r.id=any(prior_external_repair_ids))
     order by created_at,id for update$after$);
    definition:=replace(definition,$before$ if auth.uid() is null then raise exception 'You must be signed in.' using errcode='42501'; end if;$before$,$after$ perform pg_catalog.pg_advisory_xact_lock(742193,1);
 if auth.uid() is null then raise exception 'You must be signed in.' using errcode='42501'; end if;$after$);
    execute definition;
    select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid='public.test_maintenance_list_item(uuid)'::regprocedure;
    if fingerprint not in ('09bf6ba4eaf84305b3849b74fd25f028') then raise exception 'Patch verification failed for test_maintenance_list_item. No changes were committed.'; end if;
  end if;
end; $patch$;

do $patch$ declare definition text; fingerprint text; begin
  select pg_catalog.pg_get_functiondef('public.hems_led_panel_summary(uuid)'::regprocedure),md5(regexp_replace(prosrc,'\s','','g'))
    into definition,fingerprint from pg_catalog.pg_proc where oid='public.hems_led_panel_summary(uuid)'::regprocedure;
  if fingerprint in ('ae0278543e20fc431dcf2efd7392a43b') then
    definition:=replace(definition,$before$    'conversion_blocked',blocked,'external_repair_quantity',public.hems_open_repair_quantity('matrix_row',report.matrix_row_id));$before$,$after$    -- HEMS_LED_INDEPENDENT_REPORTS_V1: server-derived capacity; never inferred from client totals.
    'conversion_blocked',blocked,'external_repair_quantity',public.hems_open_repair_quantity('matrix_row',report.matrix_row_id),
    'external_repair_isolated',report.stock_mode='panel_summary' and (ledger is null or public.hems_led_issue_has_independent_scope((ledger->>'id')::uuid)),
    'local_repair_quantity',public.hems_led_local_repair_capacity((ledger->>'id')::uuid));$after$);
    execute definition;
    select md5(regexp_replace(prosrc,'\s','','g')) into fingerprint from pg_catalog.pg_proc where oid='public.hems_led_panel_summary(uuid)'::regprocedure;
    if fingerprint not in ('138a59be0c58430962cbc711636a6c7d') then raise exception 'Patch verification failed for hems_led_panel_summary. No changes were committed.'; end if;
  end if;
end; $patch$;
notify pgrst,'reload schema';
commit;

