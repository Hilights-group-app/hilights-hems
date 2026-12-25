-- Partial physical receipts; testing remains the existing, separate stock release.
begin;
do $preflight$
begin
  if pg_catalog.to_regclass('hems_branch_internal.maintenance_requests') is null
    or pg_catalog.to_regprocedure('public.hems_current_branch()') is null
    or pg_catalog.to_regprocedure('public.is_equipment_list_manager()') is null then
    raise exception 'Install full branches and branch roles first.';
  end if;
  if pg_catalog.to_regclass('hems_branch_internal.maintenance_receipts') is not null
    or pg_catalog.to_regprocedure('public.hems_receive_maintenance_quantity(uuid,integer,integer,integer,uuid)') is not null then
    raise exception 'Partial maintenance receipts are already installed. Do not rerun this migration.';
  end if;
  if md5(pg_catalog.pg_get_functiondef('public.hems_repair_status()'::regprocedure)) <> 'f803ccc239b16c66a21c5cf80284655b'
    or md5(pg_catalog.pg_get_functiondef('public.hems_action_notifications()'::regprocedure)) <> '410da18d97a9032e25ba93b74b9533cd' then
    raise exception 'Repair badges or notifications changed. Review the live definitions before installing.';
  end if;
end;
$preflight$;

create table hems_branch_internal.maintenance_receipts (
  receipt_id uuid primary key,
  request_id uuid not null references public.maintenance_requests(id) on delete restrict,
  list_id uuid not null references public.equipment_lists(id) on delete restrict,
  branch_id text not null check(branch_id in ('dubai','ksa')),
  actor_id uuid not null,
  quantity integer not null check(quantity>0),
  expected_received integer not null check(expected_received>=0),
  expected_tested integer not null check(expected_tested>=0 and expected_tested<=expected_received),
  result jsonb not null,
  created_at timestamptz not null default now()
);
create index maintenance_receipts_request_idx on hems_branch_internal.maintenance_receipts(request_id);
alter table hems_branch_internal.maintenance_receipts enable row level security;
revoke all on table hems_branch_internal.maintenance_receipts from public,anon,authenticated;
-- Receipts are accessed only by the guarded internal function, never directly by a client.
create policy maintenance_receipts_private on hems_branch_internal.maintenance_receipts
  for all to anon,authenticated using(false) with check(false);

create function hems_branch_internal.receive_maintenance_quantity(
  p_request_id uuid,p_quantity integer,p_expected_received integer,p_expected_tested integer,p_receipt_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare
  r public.maintenance_requests%rowtype; l public.equipment_lists%rowtype;
  saved hems_branch_internal.maintenance_receipts%rowtype;
  v_list_id uuid; v_branch text; v_actor uuid:=auth.uid(); v_name text;
  v_now timestamptz:=now(); v_received integer; v_result jsonb;
begin
  if v_actor is null or public.is_equipment_list_manager() is not true then
    raise exception 'Only an authorized branch Warehouse Manager, Technical Director or Admin can receive repaired equipment.' using errcode='42501';
  end if;
  v_branch:=public.hems_current_branch();
  if p_request_id is null or p_receipt_id is null or p_quantity is null or p_quantity<1
    or p_expected_received is null or p_expected_received<0 or p_expected_tested is null
    or p_expected_tested<0 or p_expected_tested>p_expected_received then
    raise exception 'Enter a valid whole received quantity.' using errcode='22023';
  end if;
  -- Same order as Tested: stock advisory lock, parent, request, then serial stock.
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select list_id into v_list_id from hems_branch_internal.maintenance_requests
    where id=p_request_id and source_type='maintenance' and branch_id=v_branch;
  if not found then raise exception 'Maintenance request not found in this branch.' using errcode='P0002'; end if;
  select * into l from hems_branch_internal.equipment_lists where id=v_list_id and branch_id=v_branch for update;
  if not found then raise exception 'Maintenance list not found in this branch.' using errcode='P0002'; end if;
  select * into r from hems_branch_internal.maintenance_requests where id=p_request_id and list_id=l.id and branch_id=v_branch for update;
  if not found then raise exception 'Maintenance request not found.' using errcode='P0002'; end if;
  select * into saved from hems_branch_internal.maintenance_receipts where receipt_id=p_receipt_id;
  if found then
    if saved.request_id<>r.id or saved.list_id<>l.id or saved.branch_id<>v_branch or saved.actor_id<>v_actor
      or saved.quantity<>p_quantity or saved.expected_received<>p_expected_received or saved.expected_tested<>p_expected_tested then
      raise exception 'This receipt ID belongs to another operation.' using errcode='23505';
    end if;
    return saved.result;
  end if;
  if l.list_type::text<>'maintenance' or l.status::text<>'active' or r.status not in ('sent','received') then
    raise exception 'This maintenance list is not awaiting receipt.' using errcode='23514';
  end if;
  if r.received_quantity<>p_expected_received or r.tested_quantity<>p_expected_tested then
    raise exception 'Repair progress changed. Refresh the list before receiving this batch.' using errcode='40001';
  end if;
  if r.quantity<1 or r.received_quantity<r.tested_quantity or r.received_quantity>r.quantity
    or p_quantity>r.quantity-r.received_quantity then
    raise exception 'Only % unit(s) remain at the repair company.',greatest(0,r.quantity-r.received_quantity) using errcode='23514';
  end if;
  if r.inventory_record_type='unit' then
    if r.quantity<>1 or p_quantity<>1 then raise exception 'A serial number has quantity 1.' using errcode='23514'; end if;
    perform public.hems_lock_repair_unit(r.id);
    update hems_branch_internal.units set status='maintenance' where id=r.inventory_record_id and status='available';
  elsif r.inventory_record_type not in ('matrix_model','matrix_row') then
    raise exception 'Unsupported maintenance inventory type.' using errcode='23514';
  end if;
  v_received:=r.received_quantity+p_quantity;
  update hems_branch_internal.maintenance_requests set received_quantity=v_received,
    received_at=v_now,received_by=v_actor,status='received',updated_at=v_now where id=r.id;
  v_result:=jsonb_build_object('version',1,'receipt_id',p_receipt_id,'request_id',r.id,'list_id',l.id,'branch',v_branch,
    'quantity',p_quantity,'received_quantity',v_received,'tested_quantity',r.tested_quantity,
    'outstanding_quantity',r.quantity-v_received,'status','received');
  insert into hems_branch_internal.maintenance_receipts(receipt_id,request_id,list_id,branch_id,actor_id,quantity,expected_received,expected_tested,result)
    values(p_receipt_id,r.id,l.id,v_branch,v_actor,p_quantity,p_expected_received,p_expected_tested,v_result);
  select nullif(btrim(full_name),'') into v_name from public.profiles where id=v_actor;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(l.id,'maintenance_received',r.display_name||' - '||p_quantity::text||' received from repair; awaiting test',v_actor,
      coalesce(v_name,'Warehouse Manager'),jsonb_build_object('maintenance_request_id',r.id,'receipt_id',p_receipt_id,
        'quantity',p_quantity,'received_total',v_received,'remaining_at_repair',r.quantity-v_received));
  return v_result;
end;
$function$;
revoke all on function hems_branch_internal.receive_maintenance_quantity(uuid,integer,integer,integer,uuid) from public,anon,authenticated;
grant execute on function hems_branch_internal.receive_maintenance_quantity(uuid,integer,integer,integer,uuid) to authenticated;
create function public.hems_receive_maintenance_quantity(
  p_request_id uuid,p_quantity integer,p_expected_received integer,p_expected_tested integer,p_receipt_id uuid
) returns jsonb language sql security invoker set search_path='' as $function$
  select hems_branch_internal.receive_maintenance_quantity(p_request_id,p_quantity,p_expected_received,p_expected_tested,p_receipt_id);
$function$;
revoke all on function public.hems_receive_maintenance_quantity(uuid,integer,integer,integer,uuid) from public,anon;
grant execute on function public.hems_receive_maintenance_quantity(uuid,integer,integer,integer,uuid) to authenticated;

-- Prevent a later receipt from being silently included in an older Tested confirmation.
-- The existing stock-release routine is retained verbatim and runs under these locks.
create function hems_branch_internal.test_received_maintenance(p_request_id uuid,p_expected_received integer,p_expected_tested integer)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare r public.maintenance_requests%rowtype;l public.equipment_lists%rowtype;v_list uuid;v_branch text;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  if p_expected_received is null or p_expected_tested is null or p_expected_tested<0 or p_expected_received<=p_expected_tested then
    raise exception 'No received quantity is awaiting testing.' using errcode='22023';
  end if;
  v_branch:=public.hems_current_branch();
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select list_id into v_list from hems_branch_internal.maintenance_requests where id=p_request_id and branch_id=v_branch and source_type='maintenance';
  if not found then raise exception 'Maintenance request not found in this branch.' using errcode='P0002'; end if;
  select * into l from hems_branch_internal.equipment_lists where id=v_list and branch_id=v_branch for update;
  select * into r from hems_branch_internal.maintenance_requests where id=p_request_id and list_id=l.id and branch_id=v_branch for update;
  if not found or public.can_complete_maintenance_request(r.department) is not true then
    raise exception 'Only Admin, branch Technical Director or the relevant department Head can confirm testing.' using errcode='42501';
  end if;
  if r.tested_quantity>=p_expected_received then
    return jsonb_build_object('request_id',r.id,'status',r.status,'tested_quantity',r.tested_quantity,'list_status',l.status);
  end if;
  if r.received_quantity<>p_expected_received or r.tested_quantity<>p_expected_tested then
    raise exception 'Repair progress changed. Refresh the list and confirm the quantities awaiting test.' using errcode='40001';
  end if;
  return public.test_maintenance_list_item(p_request_id);
end;
$function$;
revoke all on function hems_branch_internal.test_received_maintenance(uuid,integer,integer) from public,anon,authenticated;
grant execute on function hems_branch_internal.test_received_maintenance(uuid,integer,integer) to authenticated;
create function public.hems_test_received_maintenance(p_request_id uuid,p_expected_received integer,p_expected_tested integer)
returns jsonb language sql security invoker set search_path='' as $function$
  select hems_branch_internal.test_received_maintenance(p_request_id,p_expected_received,p_expected_tested);
$function$;
revoke all on function public.hems_test_received_maintenance(uuid,integer,integer) from public,anon;
grant execute on function public.hems_test_received_maintenance(uuid,integer,integer) to authenticated;

-- One repair may now have both stock at the company and a received batch awaiting test.
create function hems_branch_internal.repair_status() returns jsonb language plpgsql stable security definer set search_path='' as $function$
begin
  if auth.uid() is null then raise exception 'You must be signed in.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',r.id,'list_id',r.list_id,'parent_record_id',r.parent_record_id,
    'inventory_record_type',r.inventory_record_type,'inventory_record_id',r.inventory_record_id,
    'reference',l.reference,'quantity',phase.quantity,'phase',phase.name,
    'label',case when phase.name='received' then 'Received · Awaiting Testing'
      else 'At '||coalesce(nullif(btrim(l.repair_company),''),nullif(btrim(r.metadata->>'repair_company'),''),'External Company')||' for Repair' end,
    'stock_conflict',case when r.inventory_record_type='unit' then not public.hems_repair_unit_is_consistent(r.id)
      or not exists(select 1 from hems_branch_internal.units u where u.id=r.inventory_record_id and u.status='maintenance')
      when r.inventory_record_type='matrix_model' then not exists(select 1 from hems_branch_internal.matrix_models m
        where m.id=r.inventory_record_id and coalesce(m.maintenance_qty,0)>=public.hems_open_repair_quantity('matrix_model',m.id))
      else not exists(select 1 from hems_branch_internal.matrix_rows mr where mr.id=r.inventory_record_id
        and coalesce(mr.maintenance_qty,0)>=public.hems_open_repair_quantity('matrix_row',mr.id)) end
  ) order by r.created_at,r.id,phase.name)
  from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
  cross join lateral (values ('sent',r.quantity-r.received_quantity),('received',r.received_quantity-r.tested_quantity)) phase(name,quantity)
  where r.source_type='maintenance' and r.status in ('sent','received') and l.status::text='active'
    and l.list_type::text='maintenance' and phase.quantity>0),'[]'::jsonb);
end;
$function$;
revoke all on function hems_branch_internal.repair_status() from public,anon,authenticated;
grant execute on function hems_branch_internal.repair_status() to authenticated;
create or replace function public.hems_repair_status() returns jsonb language sql stable security invoker set search_path='' as $function$
  select hems_branch_internal.repair_status();
$function$;
revoke all on function public.hems_repair_status() from public,anon;
grant execute on function public.hems_repair_status() to authenticated;

-- This is a live work queue. Closing a reminder never marks its testing task complete.
create function hems_branch_internal.action_notifications() returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  with tasks as (
    select 'approval:'||l.id::text as id,'approval'::text as kind,'LIST SUBMITTED - APPROVAL REQUIRED'::text as title,
      l.reference||' - '||coalesce(nullif(btrim(p.full_name),''),'A team member')||' submitted this list' as message,
      '/inventory/lists/'||l.id::text as href,coalesce(l.submitted_at,l.updated_at,l.created_at) as created_at
    from hems_branch_internal.equipment_lists l left join public.profiles p on p.id=l.created_by
    where public.is_equipment_list_manager() is true and l.status::text='pending'
      and l.list_type::text<>'internal_use' and l.created_by is distinct from auth.uid()
    union all
    select 'testing:'||r.id::text,'testing','RECEIVED - TESTING REQUIRED',
      r.source_reference||' - '||r.display_name||case when nullif(btrim(r.serial_number),'') is not null then ' - SN '||r.serial_number else '' end
        ||' - '||(r.received_quantity-r.tested_quantity)::text||' pcs waiting to be tested',
      '/inventory/lists/'||r.list_id::text,coalesce(r.received_at,r.updated_at,r.created_at)
    from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
    where public.can_complete_maintenance_request(r.department) is true and r.source_type='maintenance'
      and r.status='received' and l.status::text='active' and r.received_quantity>r.tested_quantity
  ) select coalesce(jsonb_agg(to_jsonb(page)),'[]'::jsonb) into result
    from (select * from tasks order by (case when kind='testing' then 0 else 1 end),created_at desc,id limit 100) page;
  return result;
end;
$function$;
revoke all on function hems_branch_internal.action_notifications() from public,anon,authenticated;
grant execute on function hems_branch_internal.action_notifications() to authenticated;
create or replace function public.hems_action_notifications() returns jsonb language sql stable security invoker set search_path='' as $function$
  select hems_branch_internal.action_notifications();
$function$;
revoke all on function public.hems_action_notifications() from public,anon;
grant execute on function public.hems_action_notifications() to authenticated;
notify pgrst,'reload schema';
commit;
