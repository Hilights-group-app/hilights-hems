-- HEMS: Available + Maintenance equipment in Maintenance lists.
-- Run ONCE, before deploying the matching app. No existing stock/history is rewritten.
-- Checked against the live preflight supplied on 4 Dec 2026.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
declare expected record; actual text;
begin
  for expected in select * from (values
    ('public.approve_and_dispatch_equipment_list(uuid)','398997c774bed603623066b623784dd0'),
    ('public.hems_guard_draft_matrix_quantity()','5f3e5cbb44f81032e5a77bc6207df43a'),
    ('public.test_maintenance_list_item(uuid)','5cb8f09474417383112f6a36832df860'),
    ('public.hems_pending_window_totals(daterange,uuid,text,uuid)','38959743aa109ec60c66f9bb50feac07'),
    ('public.hems_reservation_period(jsonb,boolean)','2538762c3805b436a6aae3d940012b0b'),
    ('public.hems_reservation_target_period(jsonb,boolean)','5bb7ef957999c92933667d62fa18c259'),
    ('public.hems_can_edit_equipment_list(uuid)','954167a3528ea7ca33ec51db9e83d9b3'),
    ('public.hems_can_edit_list_item(uuid,jsonb)','ba0d3b2794ed9407b2b8f26a4e73182e'),
    ('public.hems_open_repair_quantity(text,uuid)','a7f0242104c30d1262d8b1efd2d38f19'),
    ('public.hems_led_issue_stock()','63c87eff213401f0514f086dad1d8288'),
    ('public.hems_repair_unit_is_consistent(uuid)','2e04d577cc1cbfc89d05e3f2ed02d151'),
    ('public.hems_lock_repair_unit(uuid)','38b71c4e7a2718947e956545f611191d')
  ) as manifest(signature,source_md5) loop
    select md5(p.prosrc) into actual from pg_catalog.pg_proc p
      where p.oid=pg_catalog.to_regprocedure(expected.signature);
    if actual is distinct from expected.source_md5 then
      raise exception 'Live function % changed. Stop and export it; do not bypass the check. Nothing was installed.',expected.signature;
    end if;
  end loop;
  if pg_catalog.to_regprocedure('public.hems_maintenance_available(uuid,text,uuid,uuid)') is not null
    or exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.equipment_list_items'::regclass
      and tgname='zz_hems_maintenance_available_item') then
    raise exception 'This Maintenance update is already installed, or a name is in use. Stop instead of rerunning older SQL.';
  end if;
end; $preflight$;

-- One set-based read for an opened picker, never one browser request per unit.
-- Maintenance can use existing unassigned Maintenance first, then free Available.
-- Maintenance has no return date: protect all current/future pending bookings.
create function public.hems_maintenance_stock_rows(
  p_list_id uuid, p_record_type text, p_record_id uuid,
  p_parent_record_id uuid default null
) returns table(record_id uuid, available_quantity bigint,
  maintenance_quantity bigint, selectable_quantity bigint)
language sql stable security definer set search_path = '' as $stock$
  with records as materialized (
    select u.id, 'unit'::text as kind, coalesce(u.status,'available') as state,
      1::bigint as total, 0::bigint as in_use, 0::bigint as ksa, 0::bigint as maintenance
    from public.units u where p_record_type='unit'
      and (p_record_id is not null and u.id=p_record_id
        or p_record_id is null and p_parent_record_id is not null and u.item_id=p_parent_record_id)
    union all
    select m.id, 'matrix_model', null, coalesce(m.total_qty,0)::bigint,
      coalesce(m.in_use_qty,0), coalesce(m.in_ksa_qty,0), coalesce(m.maintenance_qty,0)
    from public.matrix_models m where p_record_type='matrix_model' and m.id=p_record_id
    union all
    select r.id, 'matrix_row', null,
      (case when r.item_id is not null then coalesce(r.total_qty,0) else coalesce(r.qty,0) end)::bigint,
      coalesce(r.in_use_qty,0), coalesce(r.in_ksa_qty,0), coalesce(r.maintenance_qty,0)
    from public.matrix_rows r where p_record_type='matrix_row' and r.id=p_record_id
  ), repair as (
    select r.inventory_record_id as id,
      sum(greatest(0,r.quantity-coalesce(r.tested_quantity,0)))::bigint as quantity
    from public.maintenance_requests r join records s
      on s.kind=r.inventory_record_type and s.id=r.inventory_record_id
    where r.source_type='maintenance' and r.status in ('sent','received') group by 1
  ), movement as (
    select i.inventory_record_id as id,
      sum(greatest(0,(case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
        -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0)))::bigint as quantity
    from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
      join records s on s.kind=i.inventory_record_type and s.id=i.inventory_record_id
    where l.status in ('active','partially_returned') and l.list_type not in ('maintenance','transfer_in')
    group by 1
  ), pending as (
    select v.record_id as id, v.quantity
    from public.hems_pending_window_totals(
      daterange((now() at time zone 'Asia/Dubai')::date,null,'[)'),p_list_id,p_record_type,p_record_id) v
  ), free as (
    select s.id,
      case when s.kind='unit' then
        case when s.state='available' and coalesce(r.quantity,0)=0 and coalesce(m.quantity,0)=0
          then greatest(0,1-coalesce(p.quantity,0)) else 0 end
      when s.total<0 or s.maintenance<0 or s.in_use<0 or s.ksa<0
        or s.maintenance+s.in_use+s.ksa>s.total or coalesce(r.quantity,0)>s.maintenance then 0
      else greatest(0,s.total-s.maintenance-greatest(s.in_use+s.ksa,coalesce(m.quantity,0))-coalesce(p.quantity,0)) end as available,
      case when s.kind='unit' then
        case when s.state='maintenance' and coalesce(r.quantity,0)=0 and coalesce(m.quantity,0)=0 then 1 else 0 end
      when s.total<0 or s.maintenance<0 or s.in_use<0 or s.ksa<0 or s.maintenance+s.in_use+s.ksa>s.total then 0
      else greatest(0,s.maintenance-coalesce(r.quantity,0)) end as repairable
    from records s left join repair r on r.id=s.id left join movement m on m.id=s.id
      left join pending p on p.id=s.id
  ) select id, available, repairable, available+repairable from free;
$stock$;
revoke all on function public.hems_maintenance_stock_rows(uuid,text,uuid,uuid) from public,anon,authenticated;

create function public.hems_maintenance_available(
  p_list_id uuid, p_record_type text, p_record_id uuid default null,
  p_parent_record_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path='' as $choices$
declare parent public.equipment_lists%rowtype; rows jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to read maintenance stock.' using errcode='42501'; end if;
  select * into parent from public.equipment_lists where id=p_list_id;
  if not found or parent.list_type<>'maintenance' or parent.status not in ('draft','pending')
    or public.hems_can_edit_equipment_list(p_list_id) is not true then
    raise exception 'Choose an editable Maintenance Draft or Pending list.' using errcode='42501';
  end if;
  if p_record_type not in ('unit','matrix_model','matrix_row') or p_record_type is null
    or (p_record_type='unit' and (p_record_id is null)=(p_parent_record_id is null))
    or (p_record_type<>'unit' and (p_record_id is null or p_parent_record_id is not null)) then
    raise exception 'Choose a valid maintenance stock record.' using errcode='23514';
  end if;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.record_id),'[]'::jsonb) into rows
    from public.hems_maintenance_stock_rows(p_list_id,p_record_type,p_record_id,p_parent_record_id) s;
  return jsonb_build_object('version',1,'list_id',p_list_id,'record_type',p_record_type,
    'record_id',p_record_id,'parent_record_id',p_parent_record_id,'rows',rows);
end; $choices$;
revoke all on function public.hems_maintenance_available(uuid,text,uuid,uuid) from public,anon;
grant execute on function public.hems_maintenance_available(uuid,text,uuid,uuid) to authenticated;

-- Same order as LED report/repair operations: advisory, issue logs, then stock.
-- Called only inside a validated list edit/approval; never exposed to the client.
create function public.hems_lock_maintenance_stock(p_type text,p_id uuid)
returns void language plpgsql security definer set search_path='' as $lock$
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Maintenance changes require Read Committed isolation. Retry through the app.' using errcode='40001';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  if p_type='unit' then
    perform 1 from public.units where id=p_id for update;
  elsif p_type='matrix_model' then
    perform 1 from public.matrix_models where id=p_id for update;
  elsif p_type='matrix_row' then
    perform 1 from public.led_maintenance_logs where matrix_row_id=p_id order by created_at,id for update;
    perform 1 from public.matrix_rows where id=p_id for update;
  else raise exception 'Maintenance supports registered inventory only.' using errcode='23514'; end if;
  if not found then raise exception 'This maintenance stock record no longer exists.' using errcode='23514'; end if;
end; $lock$;
revoke all on function public.hems_lock_maintenance_stock(text,uuid) from public,anon,authenticated;

create function public.hems_check_maintenance_line(
  p_list_id uuid,p_type text,p_id uuid,p_parent uuid,p_metadata jsonb,p_quantity bigint
) returns void language plpgsql security definer set search_path='' as $check$
declare stock jsonb; capacity bigint; actual_parent uuid;
begin
  if auth.uid() is null or public.hems_can_edit_list_item(p_list_id,p_metadata) is not true then
    raise exception 'You cannot edit this Maintenance list item.' using errcode='42501'; end if;
  if p_quantity is null or p_quantity<1 or p_type is null or p_type not in ('unit','matrix_model','matrix_row')
    or coalesce(p_metadata->>'custom_item','false')='true' or (p_type='unit' and p_quantity<>1) then
    raise exception 'Use a positive whole quantity of registered maintenance stock.' using errcode='23514'; end if;
  perform public.hems_lock_maintenance_stock(p_type,p_id);
  if p_type='unit' then
    select to_jsonb(u),u.item_id into stock,actual_parent from public.units u where id=p_id;
  elsif p_type='matrix_row' then
    select to_jsonb(r),coalesce(r.item_id,r.model_id) into stock,actual_parent from public.matrix_rows r where id=p_id;
    if (nullif(stock->>'item_id','') is not null) is distinct from (coalesce(p_metadata->>'matrix_source','')='generic') then
      raise exception 'Inventory source changed. Reopen the item and try again.' using errcode='23514'; end if;
  else
    select to_jsonb(m) into stock from public.matrix_models m where id=p_id;
  end if;
  if p_parent is not null and actual_parent is not null and p_parent<>actual_parent then
    raise exception 'Inventory identity changed. Reopen the item and try again.' using errcode='23514'; end if;
  select s.selectable_quantity into capacity from public.hems_maintenance_stock_rows(p_list_id,p_type,p_id,null) s;
  if capacity is null or p_quantity>capacity then
    raise exception 'Only % unit(s) can be sent for repair. Review available stock, bookings and active repairs. Requested: %.',
      coalesce(capacity,0),p_quantity using errcode='23514'; end if;
end; $check$;
revoke all on function public.hems_check_maintenance_line(uuid,text,uuid,uuid,jsonb,bigint) from public,anon,authenticated;

create function public.hems_guard_maintenance_available_item()
returns trigger language plpgsql security definer set search_path='' as $guard$
declare parent public.equipment_lists%rowtype; wanted bigint;
begin
  if tg_op='UPDATE' and new.list_id is not distinct from old.list_id
    and new.inventory_record_type is not distinct from old.inventory_record_type
    and new.inventory_record_id is not distinct from old.inventory_record_id
    and new.parent_record_id is not distinct from old.parent_record_id
    and new.requested_quantity is not distinct from old.requested_quantity
    and new.metadata is not distinct from old.metadata then return new; end if;
  select * into parent from public.equipment_lists where id=new.list_id for no key update;
  if not found then raise exception 'Equipment list not found.' using errcode='23514'; end if;
  if parent.list_type<>'maintenance' or parent.status not in ('draft','pending') then return new; end if;
  select coalesce(sum(i.requested_quantity),0)+coalesce(new.requested_quantity,0) into wanted
    from public.equipment_list_items i where i.list_id=new.list_id
      and i.inventory_record_type=new.inventory_record_type and i.inventory_record_id=new.inventory_record_id
      and i.id is distinct from new.id;
  perform public.hems_check_maintenance_line(new.list_id,new.inventory_record_type,new.inventory_record_id,
    new.parent_record_id,new.metadata,wanted);
  return new;
end; $guard$;
revoke all on function public.hems_guard_maintenance_available_item() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.approve_and_dispatch_equipment_list(p_list_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_list public.equipment_lists%rowtype;
  v_item_lines integer;
  v_unit_lines integer;
  v_requested_quantity integer;
  v_updated_units integer;
  v_approved_at timestamptz := now();
  v_actor_name text;
  v_line record;
  v_capacity integer;
  v_legacy_quantity integer;
  v_active_quantity integer;
  v_available_quantity integer;
  v_department text;
  v_report_href text;
  v_source_summary text;
  v_maintenance_origins jsonb := '{}'::jsonb;
  v_repair_choice record;
  v_from_available integer;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  if not public.is_equipment_list_manager() then
    raise exception 'Only a Warehouse Manager or Admin can approve this list.'
      using errcode = '42501';
  end if;

  select * into v_list
  from public.equipment_lists
  where id = p_list_id
  for update;

  if not found then
    raise exception 'Equipment list not found.' using errcode = 'P0002';
  end if;

  if v_list.status <> 'pending' then
    raise exception 'Only a Pending list can be approved.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(742193, 1);

  select
    count(*)::integer,
    count(*) filter (where inventory_record_type = 'unit')::integer,
    coalesce(sum(requested_quantity), 0)::integer
  into v_item_lines, v_unit_lines, v_requested_quantity
  from public.equipment_list_items
  where list_id = p_list_id;

  if v_item_lines = 0 then
    raise exception 'Add at least one equipment item before approval.';
  end if;

  if exists (
    select inventory_record_type, inventory_record_id
    from public.equipment_list_items
    where list_id = p_list_id
    group by inventory_record_type, inventory_record_id
    having count(*) > 1
  ) then
    raise exception 'The list contains a duplicated inventory record.';
  end if;

  select nullif(btrim(full_name), '') into v_actor_name
  from public.profiles where id = auth.uid();

  if v_list.list_type::text = 'transfer_in' then
    for v_line in select * from public.equipment_list_items where list_id=p_list_id order by inventory_record_type,inventory_record_id loop
      if v_line.inventory_record_type::text='item' then
        if coalesce(v_line.metadata->>'custom_item','false')='true' and v_line.requested_quantity>=1 then continue; end if;
        raise exception 'Only custom items may be outside registered KSA stock.' using errcode='23514';
      end if;
      if coalesce(v_line.metadata->>'custom_item','false')='true' then raise exception 'Inventory equipment cannot be marked as custom.' using errcode='23514'; end if;
      v_capacity := public.hems_ksa_capacity(v_line.inventory_record_type::text,v_line.inventory_record_id);
      select coalesce(sum(greatest(0,i.requested_quantity-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)::integer
        into v_active_quantity from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
        where l.list_type::text='transfer_in' and l.status::text in ('draft','pending','active','partially_returned')
        and i.inventory_record_type=v_line.inventory_record_type and i.inventory_record_id=v_line.inventory_record_id and i.id<>v_line.id;
      if v_line.requested_quantity<1 or v_line.requested_quantity>greatest(0,v_capacity-v_active_quantity)
        or (v_line.inventory_record_type::text='unit' and v_line.requested_quantity<>1) then
        raise exception 'KSA quantity changed for %. Review and try again.',v_line.display_name using errcode='23514';
      end if;
    end loop;
    update public.equipment_list_items set approved_quantity=requested_quantity,updated_at=v_approved_at where list_id=p_list_id;
    if exists (select 1 from public.equipment_list_items where list_id=p_list_id and inventory_record_type::text<>'item') then
      update public.equipment_lists set status='active',approved_by=auth.uid(),approved_at=v_approved_at,updated_at=v_approved_at where id=p_list_id;
    else
      update public.equipment_lists set status='closed',closed_at=v_approved_at,approved_by=auth.uid(),approved_at=v_approved_at,updated_at=v_approved_at where id=p_list_id;
    end if;
    insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
      values(p_list_id,'transfer_in_approved',v_list.reference || ' returning from KSA',auth.uid(),coalesce(v_actor_name,'Warehouse'),jsonb_build_object('approved_quantity',v_requested_quantity));
    return jsonb_build_object('id',p_list_id,'status',(select status from public.equipment_lists where id=p_list_id),'approved_at',v_approved_at,'approved_by',auth.uid());
  end if;

  -- HEMS_MAINTENANCE_AVAILABLE_V1: use unassigned Maintenance first, then Available.
  -- Conversion happens atomically at approval; In Use/KSA/Total never change.
  if v_list.list_type = 'maintenance' then
    if exists (
      select 1 from public.equipment_list_items
      where list_id = p_list_id
        and inventory_record_type not in ('unit', 'matrix_model', 'matrix_row')
    ) then
      raise exception 'A maintenance list can contain only registered inventory.';
    end if;

    for v_line in
      select * from public.equipment_list_items where list_id=p_list_id
      order by inventory_record_type,inventory_record_id
      for update
    loop
      perform public.hems_check_maintenance_line(p_list_id,v_line.inventory_record_type,
        v_line.inventory_record_id,v_line.parent_record_id,v_line.metadata,v_line.requested_quantity);
      select * into v_repair_choice from public.hems_maintenance_stock_rows(
        p_list_id,v_line.inventory_record_type,v_line.inventory_record_id,null);
      v_from_available:=greatest(0,v_line.requested_quantity-v_repair_choice.maintenance_quantity)::integer;
      v_maintenance_origins:=v_maintenance_origins || jsonb_build_object(v_line.id::text,
        jsonb_build_object('version',1,'from_available',v_from_available,
          'from_maintenance',v_line.requested_quantity-v_from_available));
      if v_from_available>0 then
        if v_line.inventory_record_type='unit' then
          update public.units set status='maintenance' where id=v_line.inventory_record_id;
        elsif v_line.inventory_record_type='matrix_model' then
          update public.matrix_models set maintenance_qty=coalesce(maintenance_qty,0)+v_from_available
            where id=v_line.inventory_record_id;
        else
          update public.matrix_rows set maintenance_qty=coalesce(maintenance_qty,0)+v_from_available,
            available_qty=case when item_id is not null then available_qty
              else greatest(0,qty-in_use_qty-in_ksa_qty-maintenance_qty-v_from_available) end
            where id=v_line.inventory_record_id;
        end if;
      end if;
    end loop;

    update public.equipment_list_items
    set approved_quantity = requested_quantity, updated_at = v_approved_at
    where list_id = p_list_id;

    v_source_summary := case
      when nullif(btrim(v_list.repair_company), '') is not null
        then 'At ' || btrim(v_list.repair_company) || ' for Repair'
      else 'External Repair'
    end;

    for v_line in
      select *
      from public.equipment_list_items
      where list_id = p_list_id
      order by created_at
    loop
      v_department := public.hems_inventory_department(
        v_line.metadata ->> 'category',
        v_line.metadata ->> 'subcategory'
      );

      v_report_href := null;
      if v_line.inventory_record_type = 'unit'
        and coalesce(v_line.metadata ->> 'category', '') <> ''
        and coalesce(v_line.metadata ->> 'subcategory', '') <> ''
        and coalesce(v_line.metadata ->> 'item_id', '') <> '' then
        v_report_href := '/inventory/' || (v_line.metadata ->> 'category')
          || '/' || (v_line.metadata ->> 'subcategory')
          || '/' || (v_line.metadata ->> 'item_id');
      elsif v_line.inventory_record_type = 'matrix_row'
        and coalesce(v_line.metadata ->> 'matrix_source', '') <> 'generic'
        and coalesce(v_line.metadata ->> 'category', '') <> ''
        and coalesce(v_line.metadata ->> 'subcategory', '') <> '' then
        v_report_href := '/inventory/' || (v_line.metadata ->> 'category')
          || '/' || (v_line.metadata ->> 'subcategory')
          || '/led-report/' || v_line.inventory_record_id::text;
      elsif coalesce(v_line.metadata ->> 'category', '') <> ''
        and coalesce(v_line.metadata ->> 'subcategory', '') <> '' then
        v_report_href := '/inventory/' || (v_line.metadata ->> 'category')
          || '/' || (v_line.metadata ->> 'subcategory');
      end if;

      insert into public.maintenance_requests (
        list_id, list_item_id, inventory_record_type, inventory_record_id,
        parent_record_id, display_name, serial_number, quantity,
        received_quantity, tested_quantity, department, source_reference,
        source_type, source_summary, report_href, status, created_by,
        created_by_name, metadata
      ) values (
        v_list.id, v_line.id, v_line.inventory_record_type,
        v_line.inventory_record_id, v_line.parent_record_id,
        v_line.display_name, v_line.serial_number, v_line.requested_quantity,
        0, 0, v_department, v_list.reference, 'maintenance',
        v_source_summary, v_report_href, 'sent', auth.uid(),
        coalesce(v_actor_name, 'Warehouse Manager'),
        jsonb_build_object(
          'repair_company', v_list.repair_company,
          'sent_date', v_list.maintenance_sent_date,
          'equipment_metadata', v_line.metadata,
          'maintenance_available_v1', v_maintenance_origins->(v_line.id::text)
        )
      );
    end loop;

    update public.equipment_lists
    set status = 'active', approved_by = auth.uid(),
        approved_at = v_approved_at, updated_at = v_approved_at
    where id = p_list_id;

    insert into public.equipment_list_activity (
      list_id, action, message, actor_id, actor_name, details
    ) values (
      p_list_id, 'sent_for_maintenance',
      v_list.reference || ' sent to ' || coalesce(v_list.repair_company, 'repair'),
      auth.uid(), coalesce(v_actor_name, 'Warehouse Manager'),
      jsonb_build_object(
        'item_lines', v_item_lines,
        'approved_quantity', v_requested_quantity,
        'repair_company', v_list.repair_company
      )
    );

    return jsonb_build_object(
      'id', p_list_id,
      'reference', v_list.reference,
      'status', 'active',
      'approved_by', auth.uid(),
      'approved_at', v_approved_at,
      'approved_quantity', v_requested_quantity,
      'workflow', 'maintenance'
    );
  end if;

  if exists (
    select 1 from public.equipment_list_items
    where list_id = p_list_id
      and inventory_record_type not in ('unit', 'item', 'matrix_model', 'matrix_row')
  ) then
    raise exception 'This approval step does not support one selected record type.';
  end if;

  -- Own Pending reservation is excluded; physical counters are changed only
  -- by the original dispatch below. Other Pending lists remain protected.
  for v_line in select inventory_record_type::text as kind,inventory_record_id,
      sum(requested_quantity)::bigint as quantity,min(display_name) as name
    from public.equipment_list_items where list_id=p_list_id and inventory_record_type::text<>'item'
    group by inventory_record_type,inventory_record_id order by inventory_record_type,inventory_record_id
  loop
    perform public.hems_assert_dispatch_reservation(v_line.kind,v_line.inventory_record_id,v_line.quantity,p_list_id,v_line.name);
  end loop;

  for v_line in
    select inventory_record_type, inventory_record_id, metadata,
      sum(requested_quantity)::integer as requested_quantity
    from public.equipment_list_items
    where list_id = p_list_id
      and inventory_record_type in ('matrix_model', 'matrix_row')
    group by inventory_record_type, inventory_record_id, metadata
  loop
    if v_line.inventory_record_type = 'matrix_model' then
      select
        greatest(0, coalesce(total_qty, 0) - coalesce(maintenance_qty, 0)),
        greatest(0, coalesce(in_use_qty, 0) + coalesce(in_ksa_qty, 0))
      into v_capacity, v_legacy_quantity
      from public.matrix_models
      where id = v_line.inventory_record_id
      for update;
    elsif coalesce(v_line.metadata ->> 'matrix_source', '') = 'generic' then
      select
        greatest(0, coalesce(total_qty, 0) - coalesce(maintenance_qty, 0)),
        greatest(0, coalesce(in_use_qty, 0) + coalesce(in_ksa_qty, 0))
      into v_capacity, v_legacy_quantity
      from public.matrix_rows
      where id = v_line.inventory_record_id
      for update;
    else
      select
        greatest(0, coalesce(qty, 0) - coalesce(maintenance_qty, 0)),
        greatest(0, coalesce(in_use_qty, 0) + coalesce(in_ksa_qty, 0))
      into v_capacity, v_legacy_quantity
      from public.matrix_rows
      where id = v_line.inventory_record_id
      for update;
    end if;

    if not found then
      raise exception 'One selected Matrix item no longer exists.';
    end if;

    select coalesce(sum(greatest(
      0,
      (case when item.approved_quantity > 0
        then item.approved_quantity else item.requested_quantity end)
      - item.returned_ok_quantity - item.returned_maintenance_quantity
    )), 0)::integer
    into v_active_quantity
    from public.equipment_list_items item
    join public.equipment_lists active_list on active_list.id = item.list_id
    where item.inventory_record_type = v_line.inventory_record_type
      and item.inventory_record_id = v_line.inventory_record_id
      and active_list.status in ('active', 'partially_returned')
      and active_list.list_type not in ('maintenance','transfer_in')
      and item.list_id <> p_list_id;

    v_available_quantity := greatest(
      0, v_capacity - greatest(v_legacy_quantity, v_active_quantity)
    );

    if v_line.requested_quantity > v_available_quantity then
      raise exception
        'Only % unit(s) are available for one selected Matrix item. Requested: %.',
        v_available_quantity, v_line.requested_quantity;
    end if;
  end loop;

  update public.units unit_row
  set status = 'in_use'
  where unit_row.id in (
    select inventory_record_id from public.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'unit'
  )
    and coalesce(unit_row.status, 'available') = 'available';

  get diagnostics v_updated_units = row_count;
  if v_updated_units <> v_unit_lines then
    raise exception 'One or more selected serial numbers are no longer available. Review the list and try again.';
  end if;

  update public.equipment_list_items
  set approved_quantity = requested_quantity, updated_at = v_approved_at
  where list_id = p_list_id;

  with dispatched as (
    select inventory_record_id, sum(requested_quantity)::integer quantity
    from public.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'matrix_model'
    group by inventory_record_id
  )
  update public.matrix_models model
  set in_use_qty = coalesce(model.in_use_qty, 0) + dispatched.quantity
  from dispatched where model.id = dispatched.inventory_record_id;

  with dispatched as (
    select inventory_record_id, sum(requested_quantity)::integer quantity
    from public.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'matrix_row'
      and coalesce(metadata ->> 'matrix_source', '') = 'generic'
    group by inventory_record_id
  )
  update public.matrix_rows matrix_row
  set in_use_qty = coalesce(matrix_row.in_use_qty, 0) + dispatched.quantity
  from dispatched where matrix_row.id = dispatched.inventory_record_id;

  with dispatched as (
    select inventory_record_id, sum(requested_quantity)::integer quantity
    from public.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'matrix_row'
      and coalesce(metadata ->> 'matrix_source', '') <> 'generic'
    group by inventory_record_id
  )
  update public.matrix_rows matrix_row
  set
    in_use_qty = coalesce(matrix_row.in_use_qty, 0) + dispatched.quantity,
    available_qty = greatest(
      0,
      coalesce(matrix_row.qty, 0)
        - coalesce(matrix_row.maintenance_qty, 0)
        - coalesce(matrix_row.in_ksa_qty, 0)
        - coalesce(matrix_row.in_use_qty, 0)
        - dispatched.quantity
    )
  from dispatched where matrix_row.id = dispatched.inventory_record_id;

  update public.equipment_lists
  set status = 'active', approved_by = auth.uid(),
      approved_at = v_approved_at, updated_at = v_approved_at
  where id = p_list_id;

  insert into public.equipment_list_activity (
    list_id, action, message, actor_id, actor_name, details
  ) values (
    p_list_id, 'approved_and_dispatched',
    v_list.reference || ' approved and dispatched', auth.uid(),
    coalesce(v_actor_name, 'Warehouse Manager'),
    jsonb_build_object(
      'item_lines', v_item_lines,
      'approved_quantity', v_requested_quantity
    )
  );

  if v_list.list_type::text = 'transfer_out' then
    perform public.hems_archive_transfer_out(p_list_id);
    return jsonb_build_object('id',p_list_id,'status','closed','approved_at',v_approved_at,'approved_by',auth.uid());
  end if;

  return jsonb_build_object(
    'id', p_list_id, 'reference', v_list.reference, 'status', 'active',
    'approved_by', auth.uid(), 'approved_at', v_approved_at,
    'approved_quantity', v_requested_quantity
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.hems_guard_draft_matrix_quantity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  parent public.equipment_lists%rowtype;
  stock jsonb;
  capacity numeric;
  occupied numeric;
  active_quantity numeric;
  available_quantity numeric;
  sibling_quantity numeric;
  requested_quantity numeric;
begin
  if new.inventory_record_type::text not in ('matrix_model', 'matrix_row') then return new; end if;
  if tg_op = 'UPDATE' then
    if new.requested_quantity is not distinct from old.requested_quantity
      and new.list_id is not distinct from old.list_id
      and new.inventory_record_type is not distinct from old.inventory_record_type
      and new.inventory_record_id is not distinct from old.inventory_record_id
      and (new.metadata ->> 'matrix_source') is not distinct from (old.metadata ->> 'matrix_source') then
      return new;
    end if;
  end if;
  select * into parent from public.equipment_lists where id = new.list_id for no key update;
  if not found then raise exception 'Equipment list not found.'; end if;
  -- Transfer In has its own KSA reservation guard in ksa-transfer-workflow.sql.
  if parent.list_type::text = 'transfer_in' then return new; end if;
  if parent.status::text not in ('draft', 'pending') then return new; end if;
  -- The dedicated Maintenance guard validates units AND quantity stock atomically.
  if parent.list_type::text='maintenance' then return new; end if;
  if parent.list_type::text in ('local_event','dry_hire') then
    select coalesce(sum(i.requested_quantity),0)+coalesce(new.requested_quantity,0) into requested_quantity
      from public.equipment_list_items i where i.list_id=new.list_id
        and i.inventory_record_type=new.inventory_record_type and i.inventory_record_id=new.inventory_record_id
        and i.id is distinct from new.id;
    perform public.hems_assert_planned_outgoing_window(new.inventory_record_type::text,new.inventory_record_id,
      requested_quantity::bigint,new.list_id,new.display_name,public.hems_reservation_period(to_jsonb(parent),true));
    return new;
  end if;
  if parent.list_type::text<>'maintenance' then perform pg_catalog.pg_advisory_xact_lock(742193,1); end if;
  if new.inventory_record_type::text = 'matrix_model' then
    select to_jsonb(m) into stock from public.matrix_models m where m.id = new.inventory_record_id for share;
  else
    select to_jsonb(m) into stock from public.matrix_rows m where m.id = new.inventory_record_id for share;
  end if;
  if stock is null then raise exception 'This Matrix item no longer exists.' using errcode = '23514'; end if;
  if parent.list_type::text = 'maintenance' then
    capacity := greatest(0, coalesce((stock ->> 'maintenance_qty')::numeric, 0));
    select coalesce(sum(greatest(0, request.quantity - request.tested_quantity)), 0)
      into occupied from public.maintenance_requests request
      where request.inventory_record_type = new.inventory_record_type
        and request.inventory_record_id = new.inventory_record_id
        and request.source_type = 'maintenance' and request.status in ('sent', 'received');
  else
    capacity := greatest(0,
      coalesce((case when new.inventory_record_type::text = 'matrix_model'
        or new.metadata ->> 'matrix_source' = 'generic' then stock ->> 'total_qty' else stock ->> 'qty' end)::numeric, 0)
      - coalesce((stock ->> 'maintenance_qty')::numeric, 0));
    occupied := greatest(0, coalesce((stock ->> 'in_use_qty')::numeric, 0) + coalesce((stock ->> 'in_ksa_qty')::numeric, 0));
    select coalesce(sum(greatest(0,
      (case when i.approved_quantity > 0 then i.approved_quantity else i.requested_quantity end)
      - coalesce(i.returned_ok_quantity, 0) - coalesce(i.returned_maintenance_quantity, 0))), 0)
      into active_quantity
      from public.equipment_list_items i join public.equipment_lists l on l.id = i.list_id
      where i.inventory_record_type = new.inventory_record_type and i.inventory_record_id = new.inventory_record_id
        and l.status::text in ('active', 'partially_returned') and l.list_type::text not in ('maintenance','transfer_in')
        and i.list_id <> new.list_id;
    occupied := greatest(occupied, active_quantity);
  end if;
  available_quantity := greatest(0, capacity - occupied - case when parent.list_type::text='maintenance' then 0
    else public.hems_pending_reserved_quantity(new.inventory_record_type::text,new.inventory_record_id,new.list_id) end);
  select coalesce(sum(i.requested_quantity), 0) into sibling_quantity
    from public.equipment_list_items i where i.list_id = new.list_id
      and i.inventory_record_type = new.inventory_record_type and i.inventory_record_id = new.inventory_record_id
      and i.id is distinct from new.id;
  requested_quantity := coalesce(new.requested_quantity, 0) + sibling_quantity;
  if requested_quantity > available_quantity then
    raise exception 'Only % unit(s) are available for %. Requested: %.', available_quantity, new.display_name, requested_quantity
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.test_maintenance_list_item(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.maintenance_requests%rowtype;l public.equipment_lists%rowtype;
 v_list_id uuid;v_qty integer;v_floor integer;v_now timestamptz:=now();v_name text;v_status text;
 v_model public.matrix_models%rowtype;v_row public.matrix_rows%rowtype;
 v_log record;v_left integer;v_take integer;v_remaining boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock(742193,1);
 if auth.uid() is null then raise exception 'You must be signed in.' using errcode='42501'; end if;
 select list_id into v_list_id from public.maintenance_requests where id=p_request_id and source_type='maintenance';
 if not found then raise exception 'Maintenance request not found.' using errcode='P0002'; end if;
 select * into l from public.equipment_lists where id=v_list_id for update;
 select * into r from public.maintenance_requests where id=p_request_id and list_id=v_list_id for update;
 if not found then raise exception 'Maintenance request not found.'; end if;
 if public.can_complete_maintenance_request(r.department) is not true then
  raise exception 'Only Admin or the relevant department Head can confirm testing.' using errcode='42501'; end if;
 if r.status='resolved' then return jsonb_build_object('request_id',r.id,'status',r.status,'tested_quantity',r.tested_quantity,'list_status',l.status); end if;
 if l.list_type<>'maintenance' or l.status<>'active' then raise exception 'This maintenance list is not Active.'; end if;
 if r.status<>'received' then raise exception 'Warehouse must mark this item Received before testing.'; end if;
 v_qty:=r.received_quantity-r.tested_quantity;
 if v_qty<=0 then raise exception 'There is no received quantity waiting for test.'; end if;
 if r.inventory_record_type='unit' then
  perform public.hems_lock_repair_unit(r.id);
  update public.units set status='available' where id=r.inventory_record_id and status='maintenance';
 else
  if r.inventory_record_type='matrix_model' then
   select * into v_model from public.matrix_models where id=r.inventory_record_id for update;
   if not found then raise exception 'The Matrix item no longer exists.'; end if;
  else
   -- Issue edits lock their log before the stock row; use the same order here.
   perform 1 from public.led_maintenance_logs where matrix_row_id=r.inventory_record_id order by created_at,id for update;
   select * into v_row from public.matrix_rows where id=r.inventory_record_id for update;
   if not found then raise exception 'The Matrix row no longer exists.'; end if;
  end if;
  select coalesce(sum(m.quantity-m.tested_quantity),0)::integer into v_floor
   from public.maintenance_requests m join public.equipment_lists ml on ml.id=m.list_id
   where m.source_type='maintenance' and m.status in ('sent','received') and ml.status='active'
    and m.inventory_record_type=r.inventory_record_type and m.inventory_record_id=r.inventory_record_id;
  if (case when r.inventory_record_type='matrix_model' then coalesce(v_model.maintenance_qty,0) else coalesce(v_row.maintenance_qty,0) end)<v_floor then
   raise exception 'Repair / stock mismatch. Maintenance quantity is lower than outstanding repair quantities. Please review the stock.';
  end if;
  if r.inventory_record_type='matrix_model' then
   update public.matrix_models set maintenance_qty=maintenance_qty-v_qty where id=r.inventory_record_id;
  else
   update public.matrix_rows set maintenance_qty=maintenance_qty-v_qty,
    available_qty=case when coalesce(r.metadata#>>'{equipment_metadata,matrix_source}','')='generic' then available_qty
      else greatest(0,coalesce(qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)-(maintenance_qty-v_qty)) end
   where id=r.inventory_record_id;
   -- Historical LED issues remain visible; only their unresolved stock portion is consumed.
   -- HEMS_MAINTENANCE_AVAILABLE_V1: fresh Available panels do not repair old report issues.
   -- Untagged historical requests retain their exact original ledger behavior.
   v_left:=least(v_qty,greatest(0,coalesce((r.metadata#>>'{maintenance_available_v1,from_maintenance}')::integer,r.quantity)-r.tested_quantity));
   perform pg_catalog.set_config('hems.testing_led_stock','on',true);
   for v_log in select id,stock_quantity from public.led_maintenance_logs
     -- HEMS_LED_INDEPENDENT_REPORTS_V1: this older request must not consume a later independent report.
     where matrix_row_id=r.inventory_record_id and stock_quantity>0
       and not (r.id=any(prior_external_repair_ids))
     order by created_at,id for update
   loop
    exit when v_left<=0;
    v_take:=least(v_left,v_log.stock_quantity);
    update public.led_maintenance_logs set stock_quantity=stock_quantity-v_take where id=v_log.id;
    v_left:=v_left-v_take;
   end loop;
   perform pg_catalog.set_config('hems.testing_led_stock','off',true);
  end if;
 end if;
 v_status:=case when r.received_quantity>=r.quantity then 'resolved' else 'sent' end;
 update public.maintenance_requests set tested_quantity=received_quantity,tested_at=v_now,tested_by=auth.uid(),
  status=v_status,resolved_at=case when v_status='resolved' then v_now else null end,updated_at=v_now where id=r.id;
 select exists(select 1 from public.maintenance_requests where list_id=l.id and source_type='maintenance' and status<>'resolved') into v_remaining;
 if not v_remaining then update public.equipment_lists set status='closed',closed_at=v_now,updated_at=v_now where id=l.id; end if;
 select nullif(btrim(full_name),'') into v_name from public.profiles where id=auth.uid();
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
 values(l.id,'maintenance_tested',r.display_name||' tested and returned to Available',auth.uid(),coalesce(v_name,'Department Head'),
  jsonb_build_object('maintenance_request_id',r.id,'quantity',v_qty,'list_closed',not v_remaining));
 return jsonb_build_object('request_id',r.id,'status',v_status,'tested_quantity',r.received_quantity,'list_status',case when v_remaining then 'active' else 'closed' end);
end;
$function$;

create trigger zz_hems_maintenance_available_item before insert or update on public.equipment_list_items
  for each row execute function public.hems_guard_maintenance_available_item();
notify pgrst,'reload schema';
commit;
