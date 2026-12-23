-- Additive permission: Video Head may edit Laser unit reports in their own branch.
-- Existing Lighting Head rights and dispatch/identity guards remain unchanged.
begin;
do $$ begin
 if md5(pg_get_functiondef('hems_branch_internal.guard_inventory_write()'::regprocedure)) <> 'cc0ef9b579fa2274c55d3e6396a7db49' then
  raise exception 'Inventory permission guard changed. Review it before applying Laser access.';
 end if;
end $$;
create or replace function hems_branch_internal.guard_inventory_write() returns trigger language plpgsql set search_path='' as $$
declare assigned_role text;parent_id uuid;department text;payload jsonb;laser_report boolean;
begin
 if current_user not in ('authenticated','anon') then
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 assigned_role:=public.hems_current_user_role();
 if auth.uid() is null then raise exception 'Sign in to change inventory.' using errcode='42501';end if;
 if assigned_role in ('admin','technical_director') then
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 -- Heads keep their existing unit-report editing in their own department/branch.
 if assigned_role='head' and tg_table_name='units' then
  payload:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  parent_id:=(payload->>'item_id')::uuid;
  select public.hems_inventory_department(c.slug,s.slug), c.slug='lighting' and s.slug='laser' into department,laser_report from public.items i
   join public.subcategories s on s.id=i.subcategory_id join public.categories c on c.id=s.category_id
   where i.id=parent_id and i.branch_id=public.hems_current_branch();
  if not (coalesce(department=public.hems_current_user_department(),false) and coalesce(department,'')<>''
    or coalesce(laser_report,false) and public.hems_current_user_department()='video') then raise exception 'This report belongs to another department or branch.' using errcode='42501';end if;
  if tg_op='UPDATE' and (new.id is distinct from old.id or new.item_id is distinct from old.item_id or new.branch_id is distinct from old.branch_id) then raise exception 'Report equipment cannot be moved or replaced.' using errcode='42501';end if;
  if tg_op<>'INSERT' and exists(select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
    where i.inventory_record_type='unit' and i.inventory_record_id=old.id and l.status in ('active','partially_returned')
    and i.approved_quantity>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then
   if tg_op='DELETE' then raise exception 'Receive dispatched equipment before deleting it.' using errcode='23514';end if;
   if new.status is distinct from old.status then raise exception 'Use the list Received action for dispatched equipment.' using errcode='42501';end if;
  end if;
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 raise exception 'Inventory is view-only for your role in this branch.' using errcode='42501';
end $$;

revoke all on function hems_branch_internal.guard_inventory_write() from public,anon,authenticated;
commit;
