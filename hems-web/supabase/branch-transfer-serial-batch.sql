-- Definitions only: installing this migration never receives shipment equipment.
-- Serial receipts use the existing linked branch transfer workflow, atomically.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $guard$ begin
  if to_regclass('hems_branch_internal.transfers') is null
    or to_regclass('hems_branch_internal.transfer_lines') is null
    or to_regclass('public.hems_missing_equipment') is null
    or to_regprocedure('public.hems_receive_branch_transfer(uuid,integer,integer)') is null
    or to_regprocedure('public.hems_current_branch()') is null
    or to_regprocedure('public.is_equipment_list_manager()') is null then
    raise exception 'Install branch transfer and Missing workflows before shipment bulk receipt.';
  end if;
end $guard$;

create schema if not exists private;
grant usage on schema private to authenticated;
create or replace function private.hems_receive_branch_serial_batch(p_list_id uuid,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ids uuid[];total integer;distinct_lines integer;locked integer;registered integer;unit_count integer;
  destination public.equipment_lists%rowtype;shipment hems_branch_internal.transfers%rowtype;
  line public.equipment_list_items%rowtype;final_status text;scope text;
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then
    raise exception 'Only a branch Warehouse Manager, Technical Director or Admin can receive shipment fixtures.' using errcode='42501';
  end if;
  scope:=public.hems_current_branch();
  if p_lines is null or jsonb_typeof(p_lines)<>'array' then
    raise exception 'Select outstanding shipment serials.' using errcode='23514';
  end if;
  total:=jsonb_array_length(p_lines);
  if total<1 or total>1000 then raise exception 'Select between 1 and 1000 shipment serials.' using errcode='23514';end if;
  select array_agg(e.id order by e.id),count(distinct e.id)::integer into ids,distinct_lines
    from jsonb_to_recordset(p_lines) as e(id uuid,approved integer,ok integer,maintenance integer,missing integer);
  if distinct_lines<>total then raise exception 'Select each shipment line once.' using errcode='23514';end if;

  -- Match existing dispatch/branch-receipt lock order: advisory -> destination -> ledger/lines -> units.
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into destination from public.equipment_lists
    where id=p_list_id and branch_id=scope for update;
  if not found or destination.list_type::text<>'transfer_in' or destination.branch_transfer_id is null
    or destination.status::text not in ('active','partially_returned') then
    raise exception 'Choose an incoming branch shipment awaiting receipt in the current branch.' using errcode='42501';
  end if;
  select * into shipment from hems_branch_internal.transfers
    where id=destination.branch_transfer_id and destination_list_id=destination.id and destination_branch=scope
      and status in ('in_transit','partially_received') for update;
  if not found then raise exception 'Shipment linkage changed. Refresh before receiving.' using errcode='40001';end if;
  perform i.id from public.equipment_list_items i
    where i.list_id=destination.id and i.branch_id=scope and i.id=any(ids) order by i.id for update;
  get diagnostics locked=row_count;
  if locked<>total then raise exception 'Some selected fixtures are no longer on this shipment. Refresh before receiving.' using errcode='40001';end if;

  -- Validate every expected receipt counter before the first stock mutation.
  if exists(select 1 from public.equipment_list_items i
    join jsonb_to_recordset(p_lines) as e(id uuid,approved integer,ok integer,maintenance integer,missing integer) on e.id=i.id
    where i.list_id=destination.id and i.id=any(ids) and (
      i.inventory_record_type::text<>'unit' or coalesce(i.metadata->>'custom_item','false')='true'
      or i.approved_quantity is distinct from 1 or i.returned_ok_quantity is distinct from 0
      or i.returned_maintenance_quantity is distinct from 0 or coalesce(i.missing_quantity,0)<>0
      or coalesce(i.transfer_received_quantity,0)<>0
      or e.approved is distinct from i.approved_quantity or e.ok is distinct from i.returned_ok_quantity
      or e.maintenance is distinct from i.returned_maintenance_quantity or e.missing is distinct from coalesce(i.missing_quantity,0))) then
    raise exception 'A selected fixture was already received or changed. Refresh the shipment; nothing was received.' using errcode='40001';
  end if;
  select count(distinct inventory_record_id)::integer into unit_count from public.equipment_list_items where id=any(ids);
  if unit_count<>total then raise exception 'Duplicate physical serials were found. Review the shipment.' using errcode='23514';end if;

  select count(*)::integer into registered from hems_branch_internal.transfer_lines d
    join public.equipment_list_items i on i.id=d.destination_line_id
    join public.equipment_list_items source_line on source_line.id=d.source_line_id
    where d.transfer_id=shipment.id and i.id=any(ids) and d.kind='unit' and d.quantity=1 and d.received_quantity=0
      and d.destination_record_id=i.inventory_record_id and d.source_record_id=i.inventory_record_id
      and source_line.list_id=shipment.source_list_id and source_line.branch_id=shipment.source_branch
      and source_line.inventory_record_type::text='unit' and source_line.inventory_record_id=d.source_record_id
      and source_line.approved_quantity=1 and coalesce(source_line.returned_ok_quantity,0)=0
      and coalesce(source_line.returned_maintenance_quantity,0)=0 and coalesce(source_line.missing_quantity,0)=0
      and coalesce(source_line.transfer_received_quantity,0)=0;
  if registered<>total then raise exception 'A selected serial no longer matches the dispatched shipment.' using errcode='40001';end if;
  perform u.id from public.units u join public.equipment_list_items i on i.inventory_record_id=u.id
    where i.id=any(ids) and u.branch_id=shipment.source_branch order by u.id for update of u;
  get diagnostics locked=row_count;
  if locked<>total or exists(select 1 from public.units u join public.equipment_list_items i on i.inventory_record_id=u.id
      where i.id=any(ids) and (u.branch_id<>shipment.source_branch or u.status::text is distinct from 'in_use')) then
    raise exception 'A selected inventory serial changed. Refresh the shipment; nothing was received.' using errcode='40001';
  end if;
  if exists(select 1 from public.hems_missing_equipment m where m.inventory_record_type='unit'
      and m.quantity>m.recovered_quantity and m.inventory_record_id in
        (select inventory_record_id from public.equipment_list_items where id=any(ids))) then
    raise exception 'A selected fixture has a Missing hold. Use Recovered for Missing equipment.' using errcode='23514';
  end if;

  -- One RPC / transaction. Any failure rolls back ALL selected fixtures, including receipt history.
  -- The existing workflow moves the original unit ID/serial, updates both lists and their audit trails.
  for line in select * from public.equipment_list_items where list_id=destination.id and id=any(ids) order by id loop
    perform public.hems_receive_branch_transfer(line.id,1,0);
  end loop;
  select status::text into final_status from public.equipment_lists where id=destination.id and branch_id=scope;
  return jsonb_build_object('list_id',destination.id,'received',total,'list_status',final_status);
end $$;
revoke all on function private.hems_receive_branch_serial_batch(uuid,jsonb) from public,anon;
grant execute on function private.hems_receive_branch_serial_batch(uuid,jsonb) to authenticated;

create or replace function public.hems_receive_branch_serial_batch(p_list_id uuid,p_lines jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.hems_receive_branch_serial_batch(p_list_id,p_lines);
$$;
revoke all on function public.hems_receive_branch_serial_batch(uuid,jsonb) from public,anon;
grant execute on function public.hems_receive_branch_serial_batch(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
