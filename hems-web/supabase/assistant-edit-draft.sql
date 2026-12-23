-- Only patch explicitly selected inventory lines in an owned Draft.
-- Unrelated lines, line IDs, notes, order, header and stock are preserved.
begin;
create or replace function hems_branch_internal.assistant_patch_owned_draft(
 p_list_id uuid,p_sync_id uuid,p_expected_list jsonb,p_expected_items jsonb,p_changes jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 caller uuid:=auth.uid(); parent public.equipment_lists%rowtype;
 line public.equipment_list_items%rowtype; receipt public.hems_offline_sync_receipts%rowtype;
 current_items jsonb; expected_items jsonb; request_hash text; raw jsonb; stock jsonb; equipment jsonb;
 entry public.equipment_list_items%rowtype; planning jsonb; capacity integer; duplicates integer; ordinal integer;
 cat text; subcat text; canonical_meta jsonb; source_photo text; fill_photo boolean;
begin
 if caller is null or coalesce(public.hems_current_user_role(),'') not in ('admin','warehouse_manager','technical_director','head','viewer') then
  raise exception 'Your role cannot edit equipment drafts.' using errcode='42501';
 end if;
 if p_list_id is null or p_sync_id is null or jsonb_typeof(p_expected_list) is distinct from 'object'
  or jsonb_typeof(p_expected_items) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array'
  or jsonb_array_length(p_changes) not between 1 and 250 then raise exception 'Invalid draft update.'; end if;
 perform pg_advisory_xact_lock(742193,1);
 select * into parent from public.equipment_lists where id=p_list_id and branch_id=public.hems_current_branch() for update;
 if not found or parent.created_by is distinct from caller or parent.status::text<>'draft'
  or parent.list_type::text not in ('local_event','dry_hire') or public.hems_can_edit_equipment_list(parent.id) is not true then
  raise exception 'Only your own Local Event or Dry Hire Draft in this branch can be edited.' using errcode='42501';
 end if;
 if parent.approved_at is not null then raise exception 'This draft has dispatch history. Review it in Lists.'; end if;
 request_hash:=encode(sha256(convert_to(jsonb_build_object('kind','assistant_patch_draft','list',p_list_id,
  'expected',p_expected_list,'items',p_expected_items,'changes',p_changes)::text,'UTF8')),'hex');
 select * into receipt from hems_branch_internal.hems_offline_sync_receipts where actor_id=caller and sync_id=p_sync_id;
 if found then
  if receipt.list_id is distinct from p_list_id or receipt.branch_id is distinct from parent.branch_id
   or receipt.request_hash is distinct from request_hash then raise exception 'This confirmation belongs to a different change.'; end if;
  return public.hems_offline_draft_snapshot(p_list_id);
 end if;
 perform 1 from public.equipment_list_items where list_id=p_list_id for update;
 select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]'::jsonb) into current_items from public.equipment_list_items i where list_id=p_list_id;
 select coalesce(jsonb_agg(value order by value->>'id'),'[]'::jsonb) into expected_items from jsonb_array_elements(p_expected_items);
 if to_jsonb(parent) is distinct from p_expected_list or current_items is distinct from expected_items then
  raise exception 'This draft changed after the preview. Ask for a new preview.' using errcode='40001';
 end if;
 if exists(select 1 from jsonb_array_elements(p_changes) e group by e->>'inventory_record_type',e->>'inventory_record_id' having count(*)>1)
  or exists(select 1 from jsonb_array_elements(p_changes) e group by e->>'id' having count(*)>1) then raise exception 'Choose each equipment line once.'; end if;
 -- Lock all selected stock before reading availability; dispatch takes the same advisory lock.
 perform 1 from public.units where branch_id=parent.branch_id and id in (select (v->>'inventory_record_id')::uuid from jsonb_array_elements(p_changes) v where v->>'inventory_record_type'='unit') order by id for update;
 perform 1 from public.matrix_models where branch_id=parent.branch_id and id in (select (v->>'inventory_record_id')::uuid from jsonb_array_elements(p_changes) v where v->>'inventory_record_type'='matrix_model') order by id for update;
 perform 1 from public.matrix_rows where branch_id=parent.branch_id and id in (select (v->>'inventory_record_id')::uuid from jsonb_array_elements(p_changes) v where v->>'inventory_record_type'='matrix_row') order by id for update;
 planning:=public.hems_assistant_stock(coalesce(parent.setup_date,parent.pickup_date),coalesce(parent.dismantling_date,parent.return_date));
 select coalesce(max(draft_sort_order),-1)+1 into ordinal from public.equipment_list_items where list_id=p_list_id;
 for raw in select value from jsonb_array_elements(p_changes) loop
  entry:=jsonb_populate_record(null::public.equipment_list_items,raw);
  if entry.id is null or entry.inventory_record_id is null or entry.inventory_record_type::text not in ('unit','matrix_model','matrix_row')
   or entry.requested_quantity is null or entry.requested_quantity not between 0 and 100000
   or jsonb_typeof(coalesce(entry.metadata,'{}'))<>'object' or coalesce(entry.metadata->>'custom_item','false')='true' then
   raise exception 'Invalid equipment change.';
  end if;
  select count(*) into duplicates from public.equipment_list_items where list_id=p_list_id
   and inventory_record_type=entry.inventory_record_type and inventory_record_id=entry.inventory_record_id;
  if duplicates>1 then raise exception 'This equipment has duplicate rows. Review it in Lists first.'; end if;
  select * into line from public.equipment_list_items where list_id=p_list_id
   and inventory_record_type=entry.inventory_record_type and inventory_record_id=entry.inventory_record_id;
  if found and (line.id is distinct from entry.id or line.approved_quantity<>0 or line.returned_ok_quantity<>0
    or line.returned_maintenance_quantity<>0 or line.missing_quantity<>0 or line.transfer_received_quantity<>0) then
   raise exception 'Equipment identity or history changed. Review this draft.';
  end if;
  if not found and exists(select 1 from public.equipment_list_items where id=entry.id) then raise exception 'Equipment line ID is already in use.'; end if;
  if entry.requested_quantity=0 then
   if line.id is null then raise exception 'The equipment line no longer exists.'; end if;
   if not public.hems_can_edit_list_item(p_list_id,line.metadata) then raise exception 'Equipment edit denied.' using errcode='42501'; end if;
   delete from public.equipment_list_items where id=line.id and list_id=p_list_id;
   continue;
  end if;
  stock:=null;equipment:=null;cat:=null;subcat:=null;
  if entry.inventory_record_type::text='unit' then
   select to_jsonb(u) into stock from public.units u where id=entry.inventory_record_id and branch_id=parent.branch_id for update;
   if stock is null or entry.requested_quantity<>1 or (stock->>'status') is distinct from 'available' then raise exception 'This serial is not available.'; end if;
   entry.parent_record_id:=(stock->>'item_id')::uuid;entry.serial_number:=stock->>'serial';
   select to_jsonb(i) into equipment from public.items i where id=entry.parent_record_id and branch_id=parent.branch_id;
  elsif entry.inventory_record_type::text='matrix_model' then
   select to_jsonb(m) into stock from public.matrix_models m where id=entry.inventory_record_id and branch_id=parent.branch_id for update;
   equipment:=stock; entry.parent_record_id:=null;
  else
   select to_jsonb(r) into stock from public.matrix_rows r where id=entry.inventory_record_id and branch_id=parent.branch_id for update;
   entry.parent_record_id:=coalesce(nullif(stock->>'item_id',''),nullif(stock->>'model_id',''))::uuid;
   select to_jsonb(m) into equipment from public.matrix_models m where id=entry.parent_record_id and branch_id=parent.branch_id;
  end if;
  if stock is null or equipment is null then raise exception 'This equipment is not in the selected branch.'; end if;
  select (v->>'available')::integer into capacity from jsonb_array_elements(planning->'rows') v
   where v->>'record_type'=entry.inventory_record_type::text and v->>'record_id'=entry.inventory_record_id::text;
  if capacity is null or entry.requested_quantity>capacity then raise exception 'Equipment availability changed. Ask for a new preview.' using errcode='40001'; end if;
  select c.slug,s.slug into cat,subcat from public.subcategories s join public.categories c on c.id=s.category_id
   where s.id=(equipment->>'subcategory_id')::uuid;
  if cat is null then raise exception 'Equipment category is unavailable.'; end if;
  canonical_meta:=coalesce(entry.metadata,'{}') || jsonb_build_object('category',cat,'subcategory',subcat,'custom_item',false);
  if entry.inventory_record_type::text='unit' then canonical_meta:=canonical_meta || jsonb_build_object(
   'item_id',entry.parent_record_id,'unit_no',stock->'unit_no','fixture_type',equipment->'fixture_type');end if;
  if entry.inventory_record_type::text<>'unit' then canonical_meta:=canonical_meta || jsonb_build_object('matrix_source',
   case when entry.inventory_record_type::text='matrix_row' and nullif(stock->>'item_id','') is null then 'led' else 'generic' end);end if;
  source_photo:=coalesce(nullif(btrim(case when entry.inventory_record_type::text='unit' then equipment->>'photo_url' else stock->>'photo_data' end),''),
    nullif(btrim(equipment->>'photo_data'),''));
  canonical_meta:=canonical_meta || jsonb_build_object('photo_url',source_photo);
  if not public.hems_can_edit_list_item(p_list_id,canonical_meta) then raise exception 'Equipment edit denied.' using errcode='42501'; end if;
  if line.id is not null then
   -- Preserve existing notes, IDs, order, names and timestamps for no-op lines.
   fill_photo:=nullif(btrim(line.metadata->>'photo_url'),'') is null and source_photo is not null;
   if line.requested_quantity is distinct from entry.requested_quantity or fill_photo then
    update public.equipment_list_items set requested_quantity=entry.requested_quantity,
     metadata=(case when canonical_meta ? 'actual_sqm' then line.metadata || jsonb_build_object('actual_sqm',canonical_meta->'actual_sqm','requested_sqm',canonical_meta->'requested_sqm') else line.metadata end)
       || case when fill_photo then jsonb_build_object('photo_url',source_photo) else '{}'::jsonb end
     where id=line.id and list_id=p_list_id;
   end if;
  else
   if nullif(btrim(entry.display_name),'') is null then raise exception 'Missing equipment name.';end if;
   insert into public.equipment_list_items(id,list_id,branch_id,inventory_record_type,inventory_record_id,parent_record_id,
    display_name,serial_number,block_name,requested_quantity,metadata,draft_sort_order)
   values(entry.id,p_list_id,parent.branch_id,entry.inventory_record_type,entry.inventory_record_id,entry.parent_record_id,
    btrim(entry.display_name),entry.serial_number,entry.block_name,entry.requested_quantity,canonical_meta,ordinal);
   ordinal:=ordinal+1;
  end if;
 end loop;
 insert into hems_branch_internal.hems_offline_sync_receipts(actor_id,sync_id,list_id,branch_id,request_hash)
  values(caller,p_sync_id,p_list_id,parent.branch_id,request_hash);
 return public.hems_offline_draft_snapshot(p_list_id);
end $$;
revoke all on function hems_branch_internal.assistant_patch_owned_draft(uuid,uuid,jsonb,jsonb,jsonb) from public,anon;
grant execute on function hems_branch_internal.assistant_patch_owned_draft(uuid,uuid,jsonb,jsonb,jsonb) to authenticated;
-- Public RPC is invoker-only; the guarded implementation stays in the private schema.
create or replace function public.hems_assistant_patch_draft(
 p_list_id uuid,p_sync_id uuid,p_expected_list jsonb,p_expected_items jsonb,p_changes jsonb
) returns jsonb language sql security invoker set search_path='' as $$
 select hems_branch_internal.assistant_patch_owned_draft(p_list_id,p_sync_id,p_expected_list,p_expected_items,p_changes);
$$;
revoke all on function public.hems_assistant_patch_draft(uuid,uuid,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.hems_assistant_patch_draft(uuid,uuid,jsonb,jsonb,jsonb) to authenticated;
commit;
