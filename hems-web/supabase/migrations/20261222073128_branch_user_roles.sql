begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
lock table public.profiles in share row exclusive mode;
do $preflight$ begin
 if to_regclass('hems_branch_internal.installation') is null then raise exception 'Install full Dubai/KSA workspaces first.';end if;
 if to_regclass('hems_branch_internal.role_installation') is not null then raise exception 'Branch roles are already installed.';end if;
 if (select count(*) from public.profiles where lower(btrim(full_name)) in ('tamer oraby','tamer ourabi'))<>1
 or not exists(select 1 from public.profiles where lower(btrim(full_name)) in ('tamer oraby','tamer ourabi') and role='viewer') then
  raise exception 'Review the existing Tamer Viewer account before changing its role.';
 end if;
 if exists(select 1 from public.profiles where role is null or role not in ('admin','warehouse_manager','head','viewer','project_manager')) then raise exception 'Review unsupported existing roles.';end if;
end $preflight$;
do $fingerprints$ begin
if md5(pg_get_functiondef(to_regprocedure('hems_branch_internal.guard_branch()'))) is distinct from 'b54494335c043f66c4d95f67814844d8' then raise exception 'Backend routine changed: hems_branch_internal.guard_branch()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_dry_hire_lists(date,date,integer,integer)'))) is distinct from '467adefe303271dd7a4cabb705557edf' then raise exception 'Backend routine changed: public.hems_calendar_dry_hire_lists(date,date,integer,integer)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_edit_equipment_list(uuid)'))) is distinct from 'abba8402897049f5d328a9b340413465' then raise exception 'Backend routine changed: public.hems_can_edit_equipment_list(uuid)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event(uuid,text,text,date,date,text)'))) is distinct from 'fe244e3442f58624fb3f780ec98f68de' then raise exception 'Backend routine changed: public.hems_create_calendar_event(uuid,text,text,date,date,text)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text)'))) is distinct from 'c5507bc0949978e8baf3b54e86b07cff' then raise exception 'Backend routine changed: public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb)'))) is distinct from 'fb82c45da9eb03c404fcbada3c8a443e' then raise exception 'Backend routine changed: public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_switchable_item(uuid,text,text,text,text,integer,boolean)'))) is distinct from '5717a1b7bf66afd77d3d56e1ff7d7de2' then raise exception 'Backend routine changed: public.hems_create_switchable_item(uuid,text,text,text,text,integer,boolean)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_switchable_item_with_packing(uuid,text,text,text,text,integer,boolean,integer)'))) is distinct from 'd17a80295a989c9f0dd4f5116ad0f14d' then raise exception 'Backend routine changed: public.hems_create_switchable_item_with_packing(uuid,text,text,text,text,integer,boolean,integer)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date)'))) is distinct from '7d8517b21f195c6e2095275ddddce2c1' then raise exception 'Backend routine changed: public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_delete_quantity_only_item(uuid)'))) is distinct from 'ce53ec1bc8835f5d14af2ac9ceecd9b9' then raise exception 'Backend routine changed: public.hems_delete_quantity_only_item(uuid)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_edit_quantity_only_stock(uuid,integer,integer,integer)'))) is distinct from 'ae617d5090f218856a22bb289df698b4' then raise exception 'Backend routine changed: public.hems_edit_quantity_only_stock(uuid,integer,integer,integer)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_shared_draft_items()'))) is distinct from '12a4a67bbfc42b178830cd2c26e11f64' then raise exception 'Backend routine changed: public.hems_guard_shared_draft_items()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_pending_reservation_labels(daterange)'))) is distinct from '452117dda48d9228c98e0fb5e851e2c2' then raise exception 'Backend routine changed: public.hems_pending_reservation_labels(daterange)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_set_inventory_packing(text,uuid,integer)'))) is distinct from '99be6f1cdf761b90c1b8703a518b0678' then raise exception 'Backend routine changed: public.hems_set_inventory_packing(text,uuid,integer)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_set_led_report_testing_date(uuid,date)'))) is distinct from 'b72fc8be6ddc3345b0c54e308e600c6e' then raise exception 'Backend routine changed: public.hems_set_led_report_testing_date(uuid,date)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_sync_offline_draft(uuid,uuid,jsonb,jsonb,jsonb,jsonb)'))) is distinct from '44ac9d1b87ba0ac248ff3e70281df9d9' then raise exception 'Backend routine changed: public.hems_sync_offline_draft(uuid,uuid,jsonb,jsonb,jsonb,jsonb)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.can_complete_maintenance_request(text)'))) is distinct from '7dba63e9aaa948f753537b8a9275303c' then raise exception 'Backend routine changed: public.can_complete_maintenance_request(text)';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_branch_workspace()'))) is distinct from 'e21d9623c3dcfdaf6f52d95a4591c0ff' then raise exception 'Backend routine changed: public.hems_branch_workspace()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_write_allowed()'))) is distinct from '9a7c1da108846d9acc6b899fd068640d' then raise exception 'Backend routine changed: public.hems_calendar_write_allowed()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_save_matrix_order()'))) is distinct from 'a0a6c0bbd5e9064ef1d75ab8d2cde4ef' then raise exception 'Backend routine changed: public.hems_can_save_matrix_order()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_current_user_department()'))) is distinct from 'c14fab8373dcdfee0f3054e6dd064404' then raise exception 'Backend routine changed: public.hems_current_user_department()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_current_user_role()'))) is distinct from 'd84656cc589cbd6b66ae5b87d3380fab' then raise exception 'Backend routine changed: public.hems_current_user_role()';end if;
if md5(pg_get_functiondef(to_regprocedure('public.is_equipment_list_manager()'))) is distinct from '938bc1cd8b66b8998896d0b48f277ea6' then raise exception 'Backend routine changed: public.is_equipment_list_manager()';end if;
if (select md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public' and tablename='equipment_lists' and policyname='hems_lists_delete') is distinct from '008436cd065ccc9704537a426b772590' then raise exception 'Policy changed: hems_lists_delete';end if;
if (select md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public' and tablename='equipment_lists' and policyname='hems_lists_delete_guard') is distinct from '008436cd065ccc9704537a426b772590' then raise exception 'Policy changed: hems_lists_delete_guard';end if;
if (select md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public' and tablename='equipment_lists' and policyname='hems_lists_insert') is distinct from '09aac25203b59e5118d9f0ec394cad14' then raise exception 'Policy changed: hems_lists_insert';end if;
if (select md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public' and tablename='equipment_lists' and policyname='hems_lists_insert_guard') is distinct from '09aac25203b59e5118d9f0ec394cad14' then raise exception 'Policy changed: hems_lists_insert_guard';end if;
if (select md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public' and tablename='equipment_lists' and policyname='hems_lists_update') is distinct from '95bc63f561e372086331eeb96ee87324' then raise exception 'Policy changed: hems_lists_update';end if;
if (select md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public' and tablename='equipment_lists' and policyname='hems_lists_update_guard') is distinct from '95bc63f561e372086331eeb96ee87324' then raise exception 'Policy changed: hems_lists_update_guard';end if;
end $fingerprints$;
create table hems_branch_internal.role_installation(version integer primary key,installed_at timestamptz not null default now(),before_profiles jsonb not null);
alter table hems_branch_internal.role_installation enable row level security;
revoke all on hems_branch_internal.role_installation from public,anon,authenticated;
insert into hems_branch_internal.role_installation(version,before_profiles) select 1,jsonb_agg(jsonb_build_object('id',id,'role',role,'department',department)) from public.profiles;
alter table public.profiles add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.profiles add constraint hems_profile_role check(role in ('admin','warehouse_manager','head','viewer','project_manager','technical_director'));
update public.profiles set branch_id='ksa',role='technical_director' where lower(btrim(full_name)) in ('tamer oraby','tamer ourabi');

create or replace function public.hems_account_role() returns text language sql stable security definer set search_path='' as $$
 select coalesce((select role from public.profiles where id=auth.uid()),'');
$$;
revoke all on function public.hems_account_role() from public,anon;
grant execute on function public.hems_account_role() to authenticated,service_role;
create or replace function public.hems_current_user_role() returns text language sql stable security definer set search_path='' as $$
 select coalesce((select case
  when p.role in ('admin','viewer') then p.role
  when p.role in ('warehouse_manager','head','technical_director','project_manager') and p.branch_id=public.hems_current_branch() then p.role
  when p.role in ('warehouse_manager','head','technical_director','project_manager') then 'viewer'
  else '' end from public.profiles p where p.id=auth.uid()),'');
$$;
create or replace function public.hems_current_user_department() returns text language sql stable security definer set search_path='' as $$
 select case when public.hems_current_user_role()='head' then coalesce((select lower(btrim(department)) from public.profiles where id=auth.uid()),'') else '' end;
$$;
create or replace function public.is_equipment_list_manager() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.hems_current_user_role() in ('admin','warehouse_manager','technical_director');
$$;
create or replace function public.hems_can_save_matrix_order() returns boolean language sql stable security definer set search_path='' as $$
 select public.is_equipment_list_manager();
$$;
create or replace function public.can_complete_maintenance_request(p_department text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (public.hems_current_user_role() in ('admin','technical_director')
 or (public.hems_current_user_role()='head' and lower(btrim(coalesce(p_department,''))) in ('lighting','video','rigging') and public.hems_current_user_department()=lower(btrim(p_department))));
$$;
create or replace function public.hems_calendar_write_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.hems_current_user_role() in ('admin','project_manager');
$$;
create or replace function public.hems_can_edit_inventory() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.hems_current_user_role() in ('admin','technical_director');
$$;
revoke all on function public.hems_can_edit_inventory() from public,anon;
grant execute on function public.hems_can_edit_inventory() to authenticated,service_role;
create or replace function hems_branch_internal.assert_inventory_editor() returns void language plpgsql security definer set search_path='' as $$
begin
 if public.hems_can_edit_inventory() is not true then raise exception 'Only Admin or this branch''s Technical Director can edit inventory.' using errcode='42501';end if;
end $$;
revoke all on function hems_branch_internal.assert_inventory_editor() from public,anon,authenticated;

-- Protect the shared catalog and role assignments even when reached through SQL.
create function hems_branch_internal.guard_settings_write() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is null and current_user in ('postgres','supabase_admin','service_role') then return null;end if;
 if auth.uid() is null or public.hems_account_role()<>'admin' then raise exception 'Only Admin can manage users, roles and categories.' using errcode='42501';end if;
 return null;
end $$;
revoke all on function hems_branch_internal.guard_settings_write() from public,anon,authenticated;
create trigger hems_settings_admin_only before insert or update or delete or truncate on public.profiles for each statement execute function hems_branch_internal.guard_settings_write();
create trigger hems_settings_admin_only before insert or update or delete or truncate on public.categories for each statement execute function hems_branch_internal.guard_settings_write();
create trigger hems_settings_admin_only before insert or update or delete or truncate on public.subcategories for each statement execute function hems_branch_internal.guard_settings_write();

-- Invoker context distinguishes direct editing from authorized dispatch/report RPCs.
create function hems_branch_internal.guard_inventory_write() returns trigger language plpgsql set search_path='' as $$
declare assigned_role text;parent_id uuid;department text;payload jsonb;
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
  select public.hems_inventory_department(c.slug,s.slug) into department from public.items i
   join public.subcategories s on s.id=i.subcategory_id join public.categories c on c.id=s.category_id
   where i.id=parent_id and i.branch_id=public.hems_current_branch();
  if department is distinct from public.hems_current_user_department() or coalesce(department,'')='' then raise exception 'This report belongs to another department or branch.' using errcode='42501';end if;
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
create trigger "001_hems_inventory_permissions" before insert or update or delete on public.items for each row execute function hems_branch_internal.guard_inventory_write();
create trigger "001_hems_inventory_permissions" before insert or update or delete on public.units for each row execute function hems_branch_internal.guard_inventory_write();
create trigger "001_hems_inventory_permissions" before insert or update or delete on public.matrix_models for each row execute function hems_branch_internal.guard_inventory_write();
create trigger "001_hems_inventory_permissions" before insert or update or delete on public.matrix_rows for each row execute function hems_branch_internal.guard_inventory_write();

create or replace function public.hems_can_write_equipment_photo(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 -- Storage does not inherit the PostgREST branch header. Check ownership
 -- against the object's branch path and the server-managed account directly.
 select auth.uid() is not null and exists(select 1 from public.profiles p where p.id=auth.uid() and
  (p.role='admin' or (split_part(p_name,'/',2)=p.branch_id and
   ((p.role='technical_director' and split_part(p_name,'/',1) in ('items','unit-reports'))
   or (p.role='head' and split_part(p_name,'/',1)='unit-reports')))));
$$;
revoke all on function public.hems_can_write_equipment_photo(text) from public,anon;
grant execute on function public.hems_can_write_equipment_photo(text) to authenticated,service_role;
create policy hems_branch_photo_insert on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'equipment-photos' or public.hems_can_write_equipment_photo(name));
create policy hems_branch_photo_update on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'equipment-photos' or (public.hems_account_role() in ('admin','technical_director') and public.hems_can_write_equipment_photo(name))) with check(bucket_id<>'equipment-photos' or (public.hems_account_role() in ('admin','technical_director') and public.hems_can_write_equipment_photo(name)));
create policy hems_branch_photo_delete on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'equipment-photos' or (public.hems_account_role() in ('admin','technical_director') and public.hems_can_write_equipment_photo(name)));

create or replace function public.hems_branch_workspace() returns jsonb language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then null else (select jsonb_build_object('version',1,'permissions_version',1,
  'branch',public.hems_current_branch(),'name',case public.hems_current_branch() when 'ksa' then 'KSA' else 'Dubai' end,
  'assigned_role',p.role,'role',public.hems_current_user_role(),'user_branch',p.branch_id,'department',public.hems_current_user_department()) from public.profiles p where p.id=auth.uid()) end;
$$;

CREATE OR REPLACE FUNCTION hems_branch_internal.guard_branch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare row_data jsonb; parent_branch text; parent_id uuid; lookup_table text; lookup_column text:='id'; actor uuid:=auth.uid();fk record;pair record;predicate text;complete_key boolean;
begin
 if actor is null then
  if nullif(current_setting('request.method',true),'') is null and session_user in ('postgres','supabase_admin') then
   if tg_op='DELETE' then return old;else return new;end if;
  end if;
  raise exception 'Sign in before changing branch data.' using errcode='42501';
 end if;
 if current_setting('hems.branch_transfer_write',true)='1' and public.hems_account_role() in ('admin','warehouse_manager','technical_director') then
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 row_data:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 if row_data->>'branch_id' is distinct from public.hems_current_branch() then raise exception 'This record belongs to another branch. Switch branch first.' using errcode='42501';end if;
 if tg_op='UPDATE' and old.branch_id is distinct from new.branch_id then raise exception 'Use an inter-branch transfer to move stock.' using errcode='42501';end if;
 if tg_table_name in ('equipment_lists','equipment_list_items') then
  if tg_table_name='equipment_lists' then parent_id:=(row_data->>'id')::uuid;else parent_id:=(row_data->>'list_id')::uuid;end if;
  if exists(select 1 from public.equipment_lists where id=parent_id and branch_transfer_id is not null) then raise exception 'This transfer is dispatched. Receive it in the destination branch.' using errcode='42501';end if;
  if tg_table_name='equipment_lists' and (nullif(row_data->>'branch_transfer_id','') is not null or nullif(row_data->>'peer_list_id','') is not null) then raise exception 'Transfer linkage is managed by dispatch.' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 parent_id:=null;lookup_table:=null;
 if tg_table_name='units' then parent_id:=new.item_id;lookup_table:='items';
 elsif tg_table_name='matrix_rows' then parent_id:=coalesce(new.item_id,new.model_id);lookup_table:='matrix_models';
 elsif tg_table_name in ('equipment_list_items','equipment_list_activity','maintenance_requests','hems_missing_equipment','hems_offline_sync_receipts') then parent_id:=nullif(row_data->>'list_id','')::uuid;lookup_table:='equipment_lists';
 elsif tg_table_name in ('hems_calendar_event_days','hems_calendar_schedule_changes') then parent_id:=(row_data->>'event_id')::uuid;lookup_table:='hems_calendar_events';
 elsif tg_table_name in ('led_maintenance_logs','led_issue_repairs','led_event_reports') then parent_id:=(row_data->>'matrix_row_id')::uuid;lookup_table:='matrix_rows';
 elsif tg_table_name='led_report_summary_changes' then parent_id:=new.report_id;lookup_table:='led_event_reports';
 elsif tg_table_name='hems_missing_recoveries' then parent_id:=new.missing_id;lookup_table:='hems_missing_equipment';
 end if;
 if parent_id is not null then
  execute format('select branch_id from public.%I where id=$1',lookup_table) into parent_branch using parent_id;
  if parent_branch is distinct from new.branch_id then raise exception 'Parent record belongs to a different branch.' using errcode='23514';end if;
 end if;
 for fk in select c.confrelid,c.conkey,c.confkey,parent.relname
  from pg_catalog.pg_constraint c join pg_catalog.pg_class parent on parent.oid=c.confrelid
  where c.conrelid=tg_relid and c.contype='f' and exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=c.confrelid and a.attname='branch_id' and not a.attisdropped)
 loop
  predicate:='';complete_key:=true;
  for pair in select child.attname child_column,target.attname target_column,pg_catalog.format_type(target.atttypid,target.atttypmod) target_type
   from unnest(fk.conkey,fk.confkey) as k(child_key,parent_key)
   join pg_catalog.pg_attribute child on child.attrelid=tg_relid and child.attnum=k.child_key
   join pg_catalog.pg_attribute target on target.attrelid=fk.confrelid and target.attnum=k.parent_key
  loop
   if row_data->>pair.child_column is null then complete_key:=false;exit;end if;
   predicate:=predicate||case when predicate='' then '' else ' and ' end||format('%I=($1->>%L)::%s',pair.target_column,pair.child_column,pair.target_type);
  end loop;
  if complete_key then
   execute format('select branch_id from public.%I where %s',fk.relname,predicate) into parent_branch using row_data;
   if parent_branch is distinct from new.branch_id then raise exception 'Linked record belongs to a different branch.' using errcode='23514';end if;
  end if;
 end loop;
 if tg_table_name in ('equipment_list_items','maintenance_requests','hems_missing_equipment') and row_data->>'inventory_record_type'<>'item' then
  if tg_op='UPDATE' and row_data->>'inventory_record_id' is not distinct from to_jsonb(old)->>'inventory_record_id' and row_data->>'inventory_record_type' is not distinct from to_jsonb(old)->>'inventory_record_type' then return new;end if;
  parent_branch:=hems_branch_internal.record_branch(row_data->>'inventory_record_type',(row_data->>'inventory_record_id')::uuid);
  if parent_branch is distinct from new.branch_id then raise exception 'Equipment belongs to another branch.' using errcode='23514';end if;
 end if;
 if tg_table_name='equipment_lists' and nullif(row_data->>'calendar_event_id','') is not null then
  if not exists(select 1 from public.hems_calendar_events where id=new.calendar_event_id and branch_id=new.branch_id) then raise exception 'Choose a calendar event in this branch.';end if;
 end if;
 if tg_table_name='equipment_lists' and tg_op='INSERT' and row_data->>'list_type'='transfer_in' then
  raise exception 'Incoming transfers are created automatically when the other branch dispatches a Transfer Out.' using errcode='23514';
 end if;
 if tg_table_name in ('equipment_list_items','equipment_lists') then
  if tg_table_name='equipment_lists' then parent_id:=new.id;else parent_id:=new.list_id;end if;
  if exists(select 1 from public.equipment_lists where id=parent_id and branch_transfer_id is not null) then
   raise exception 'This transfer is dispatched. Receive it in the destination branch.' using errcode='42501';
  end if;
 end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.hems_calendar_dry_hire_lists(p_start_date date, p_end_date date, p_offset integer DEFAULT 0, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, reference text, list_type text, status text, event_name text, venue text, client_company text, setup_date date, dismantling_date date, pickup_date date, return_date date, created_by_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid()
    and p.role::text in ('admin','warehouse_manager','head','viewer','project_manager','technical_director')) then
    raise exception 'Sign in with a HEMS account to view the calendar.' using errcode='42501';
  end if;
  if p_start_date is null or p_end_date is null or not isfinite(p_start_date) or not isfinite(p_end_date)
    or p_end_date<p_start_date or p_end_date-p_start_date>62
    or p_offset is null or p_offset<0 or p_offset>=2000 or p_limit is null or p_limit<1 or p_limit>200 then
    raise exception 'Choose a valid calendar range and page.' using errcode='22023';
  end if;
  return query select l.id,l.reference::text,'dry_hire'::text,l.status::text,null::text,null::text,l.client_company::text,
      null::date,null::date,l.pickup_date,l.return_date,l.created_by_name::text
    from hems_branch_internal.equipment_lists l
    where l.list_type::text='dry_hire' and l.status::text in ('pending','active','partially_returned','closed')
      and l.pickup_date is not null and l.return_date is not null and l.return_date>=l.pickup_date
      and l.pickup_date<=p_end_date and l.return_date>=p_start_date
    order by l.id limit p_limit offset p_offset;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_can_edit_equipment_list(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists (
    select 1 from hems_branch_internal.equipment_lists l where l.id = p_list_id and (
      (l.status::text = 'draft' and l.list_type::text <> 'internal_use' and (
        (l.created_by = auth.uid() and (
          l.list_type::text <> 'maintenance'
          or public.hems_current_user_role() in ('admin', 'warehouse_manager', 'technical_director', 'head')))
        or (l.list_type::text in ('dry_hire', 'local_event', 'transfer_out')
          and l.shared_with @> array[auth.uid()])
      ))
      or (public.is_equipment_list_manager() and (
        (l.status::text = 'draft' and l.list_type::text = 'internal_use')
        or l.status::text in ('pending', 'active', 'partially_returned', 'closed', 'cancelled')
      ))
    )
  );
$function$
;
CREATE OR REPLACE FUNCTION public.hems_create_calendar_event(p_request_id uuid, p_title text, p_venue text, p_start_date date, p_end_date date, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); actor_name text; saved public.hems_calendar_events%rowtype;
  title_value text:=btrim(coalesce(p_title,'')); venue_value text:=btrim(coalesce(p_venue,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and public.hems_current_user_role() in ('admin','project_manager')) then
    raise exception 'Sign in with an active HEMS account to add an event.' using errcode='42501';
  end if;
  if p_request_id is null or length(title_value) not between 1 and 160 or length(venue_value)>200 or length(note_value)>2000 then
    raise exception 'Enter an event name up to 160 characters, a location up to 200 and notes up to 2000.' using errcode='23514';
  end if;
  if p_start_date is null or p_end_date is null or not isfinite(p_start_date) or not isfinite(p_end_date) or p_end_date<p_start_date then
    raise exception 'Choose valid event dates; end date cannot be before start date.' using errcode='23514';
  end if;
  -- Per-request lock only. This does NOT acquire the global equipment/stock lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from hems_branch_internal.hems_calendar_events where id=p_request_id for update;
  if found then
    if saved.created_by is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if saved.title is distinct from title_value or saved.venue is distinct from venue_value or saved.start_date is distinct from p_start_date
      or saved.end_date is distinct from p_end_date or saved.note is distinct from note_value then
      raise exception 'This event request was already used with different details. Refresh before creating another event.' using errcode='40001';
    end if;
    return to_jsonb(saved);
  end if;
  select coalesce(nullif(btrim(full_name),''),'A team member') into actor_name from public.profiles where id=actor;
  insert into public.hems_calendar_events(id,title,venue,start_date,end_date,note,created_by,created_by_name)
    values(p_request_id,title_value,venue_value,p_start_date,p_end_date,note_value,actor,coalesce(actor_name,'A team member')) returning * into saved;
  return to_jsonb(saved);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_create_calendar_event_details(p_request_id uuid, p_title text, p_venue text, p_note text, p_event_type text, p_days jsonb, p_client_name text, p_location_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and public.hems_current_user_role() in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
  if p_request_id is null then raise exception 'Refresh before creating an event.' using errcode='23514'; end if;
  details:=public.hems_calendar_details_payload(p_event_type,p_client_name,p_venue,p_location_url);fingerprint:=md5(details::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select details_hash into prior_hash from hems_branch_internal.hems_calendar_schedule_changes where event_id=p_request_id and request_id=p_request_id;had_request:=found;
  -- Original daily validation checks actor, full schedule and Create identity.
  result:=public.hems_create_calendar_event_schedule(p_request_id,p_title,p_venue,p_note,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This event request was already used with different client or location details.' using errcode='40001'; end if;
    return result;
  end if;
  update hems_branch_internal.hems_calendar_events set client_name=details->>'client_name',location_url=details->>'location_url' where id=p_request_id;
  state:=public.hems_calendar_event_schedule(p_request_id);
  update hems_branch_internal.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_request_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_create_calendar_event_schedule(p_request_id uuid, p_title text, p_venue text, p_note text, p_event_type text, p_days jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype; previous public.hems_calendar_schedule_changes%rowtype;
  days jsonb; fingerprint text; first_date date; last_date date; show_date_value date; state jsonb;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and public.hems_current_user_role() in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
  if p_request_id is null then raise exception 'Refresh before creating an event.' using errcode='23514'; end if;
  days:=public.hems_calendar_schedule_payload(p_event_type,p_days);
  fingerprint:=md5(jsonb_build_object('title',btrim(coalesce(p_title,'')),'venue',btrim(coalesce(p_venue,'')),'note',btrim(coalesce(p_note,'')),'type',p_event_type,'days',days)::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from hems_branch_internal.hems_calendar_events where id=p_request_id for update;
  if found then
    select * into previous from hems_branch_internal.hems_calendar_schedule_changes where event_id=p_request_id and request_id=p_request_id;
    if saved.created_by is distinct from actor or previous.actor_id is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if previous.action is distinct from 'created' or previous.payload_hash is distinct from fingerprint then raise exception 'This event request was already used with different details.' using errcode='40001'; end if;
    return public.hems_calendar_event_schedule(saved.id)||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
  end if;
  select min((row->>'date')::date),max((row->>'date')::date+case when (row->>'end_next_day')::boolean then 1 else 0 end),min((row->>'date')::date) filter(where row->>'phase'='show')
    into first_date,last_date,show_date_value from jsonb_array_elements(days) row;
  perform public.hems_create_calendar_event(p_request_id,p_title,p_venue,first_date,last_date,p_note);
  update hems_branch_internal.hems_calendar_events set event_type=p_event_type,show_date=show_date_value,schedule_mode='daily' where id=p_request_id returning * into saved;
  insert into public.hems_calendar_event_days(event_id,phase,event_date,start_time,end_time,end_next_day)
    select saved.id,row->>'phase',(row->>'date')::date,row->>'start_time',row->>'end_time',(row->>'end_next_day')::boolean from jsonb_array_elements(days) row;
  state:=public.hems_calendar_event_schedule(saved.id);
  insert into public.hems_calendar_schedule_changes(event_id,request_id,action,payload_hash,before_state,after_state,actor_id,actor_name)
    values(saved.id,p_request_id,'created',fingerprint,null,state,actor,saved.created_by_name);
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_create_switchable_item(p_subcategory_id uuid, p_name text, p_block text, p_description text, p_photo text, p_quantity integer, p_serialized boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result_id uuid; category_id uuid;
begin
  perform hems_branch_internal.assert_inventory_editor();
  category_id:=public.hems_assert_switchable_subcategory(p_subcategory_id);
  if p_name is null or btrim(p_name)='' or p_quantity is null or p_quantity<1 or p_quantity>10000 or p_serialized is null then
    raise exception 'Enter a name and a whole quantity between 1 and 10000.' using errcode='23514'; end if;
  if p_serialized then
    insert into public.items(subcategory_id,name,fixture_type,description,photo_url)
      values(p_subcategory_id,btrim(p_name),nullif(btrim(p_block),''),nullif(btrim(p_description),''),nullif(p_photo,'')) returning id into result_id;
    insert into public.units(item_id,unit_no,serial,status)
      select result_id,n,null,'available' from generate_series(1,p_quantity) n;
  else
    insert into public.matrix_models(category_id,subcategory_id,name,block_name,description,photo_data,item_type,total_qty,in_use_qty,maintenance_qty,in_ksa_qty,quantity_only)
      values(category_id,p_subcategory_id,btrim(p_name),nullif(btrim(p_block),''),nullif(btrim(p_description),''),nullif(p_photo,''),'unit',p_quantity,0,0,0,true) returning id into result_id;
  end if;
  return jsonb_build_object('id',result_id,'name',btrim(p_name),'description',nullif(btrim(p_description),''),
    'fixture_type',nullif(btrim(p_block),''),'photo_url',nullif(p_photo,''),'subcategory_id',p_subcategory_id,'serialized',p_serialized);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_create_switchable_item_with_packing(p_subcategory_id uuid, p_name text, p_block text, p_description text, p_photo text, p_quantity integer, p_serialized boolean, p_pcs_per_box integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare created jsonb;
begin
  perform hems_branch_internal.assert_inventory_editor();
  if p_pcs_per_box is not null and (p_pcs_per_box<1 or p_pcs_per_box>1000000) then
    raise exception 'Pcs per box must be a positive whole number, or leave it blank.' using errcode='23514';
  end if;
  created:=public.hems_create_switchable_item(p_subcategory_id,p_name,p_block,p_description,p_photo,p_quantity,p_serialized);
  if p_pcs_per_box is not null then
    perform public.hems_set_inventory_packing(case when p_serialized then 'item' else 'matrix_model' end,
      (created->>'id')::uuid,p_pcs_per_box);
  end if;
  return created || jsonb_build_object('pcs_per_box',p_pcs_per_box);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_create_typed_calendar_event(p_request_id uuid, p_title text, p_venue text, p_start_date date, p_end_date date, p_note text, p_event_type text, p_show_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype;
  title_value text:=btrim(coalesce(p_title,'')); venue_value text:=btrim(coalesce(p_venue,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and public.hems_current_user_role() in ('admin','project_manager')) then
    raise exception 'Sign in with an active HEMS account to add an event.' using errcode='42501';
  end if;
  if p_request_id is null or p_event_type is null or p_event_type not in ('local_event','dry_hire') then
    raise exception 'Choose Local Event or Dry Hire.' using errcode='23514';
  end if;
  if p_start_date is null or p_end_date is null or not isfinite(p_start_date) or not isfinite(p_end_date) or p_end_date<p_start_date then
    raise exception 'Choose valid event dates in order.' using errcode='23514';
  end if;
  if p_event_type='local_event' and (p_show_date is null or not isfinite(p_show_date) or p_show_date<p_start_date or p_show_date>p_end_date) then
    raise exception 'Show Date must be between Setup Date and Dismantling Date.' using errcode='23514';
  end if;
  if p_event_type='dry_hire' and p_show_date is not null then raise exception 'Dry Hire uses Collection Date and Return Date, not Show Date.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from hems_branch_internal.hems_calendar_events where id=p_request_id for update;
  if found then
    if saved.created_by is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if saved.title is distinct from title_value or saved.venue is distinct from venue_value or saved.start_date is distinct from p_start_date
      or saved.end_date is distinct from p_end_date or saved.note is distinct from note_value or saved.event_type is distinct from p_event_type
      or saved.show_date is distinct from p_show_date then
      raise exception 'This event request was already used with different details. Refresh before creating another event.' using errcode='40001';
    end if;
    return to_jsonb(saved);
  end if;
  -- Reuse the original attribution / text-validation path; both writes are in
  -- this same transaction. Any failure rolls back the entire Create.
  perform public.hems_create_calendar_event(p_request_id,p_title,p_venue,p_start_date,p_end_date,p_note);
  update hems_branch_internal.hems_calendar_events set event_type=p_event_type,show_date=p_show_date where id=p_request_id returning * into saved;
  return to_jsonb(saved);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_delete_quantity_only_item(p_record_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare model public.matrix_models%rowtype;
begin
  perform hems_branch_internal.assert_inventory_editor();
  perform set_config('lock_timeout','5s',true);
  lock table public.equipment_lists,public.equipment_list_items,public.matrix_models in share row exclusive mode;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into model from hems_branch_internal.matrix_models where id=p_record_id and quantity_only for update;
  if not found then raise exception 'This quantity-only item no longer exists.'; end if;
  perform public.hems_assert_switchable_subcategory(model.subcategory_id);
  perform public.hems_assert_serialization_unlinked(p_record_id,'{}'::uuid[]);
  perform public.hems_assert_quantity_no_dependencies(p_record_id);
  if coalesce(model.in_use_qty,0)>0 or coalesce(model.in_ksa_qty,0)>0 or coalesce(model.maintenance_qty,0)>0 then
    raise exception 'This item has Out, KSA or Maintenance stock. Review it before deleting.'; end if;
  delete from hems_branch_internal.matrix_models where id=p_record_id and quantity_only;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_edit_quantity_only_stock(p_record_id uuid, p_total integer, p_maintenance integer, p_ksa integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare model public.matrix_models%rowtype;
begin
  perform hems_branch_internal.assert_inventory_editor();
  perform set_config('lock_timeout','5s',true);
  lock table public.equipment_lists,public.equipment_list_items,public.matrix_models in share row exclusive mode;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into model from hems_branch_internal.matrix_models where id=p_record_id and quantity_only for update;
  if not found then raise exception 'This quantity-only item no longer exists.'; end if;
  perform public.hems_assert_switchable_subcategory(model.subcategory_id);
  perform public.hems_assert_serialization_unlinked(p_record_id,'{}'::uuid[]);
  if coalesce(model.in_use_qty,0)<>0 then raise exception 'Use Lists to receive dispatched equipment before editing stock.'; end if;
  if p_total is null or p_maintenance is null or p_ksa is null or least(p_total,p_maintenance,p_ksa)<0 or p_total<p_maintenance+p_ksa then
    raise exception 'Total Qty must cover Maintenance and In KSA. Enter non-negative whole quantities.' using errcode='23514'; end if;
  update hems_branch_internal.matrix_models set total_qty=p_total,maintenance_qty=p_maintenance,in_ksa_qty=p_ksa where id=p_record_id;
  return jsonb_build_object('id',p_record_id,'total',p_total);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_shared_draft_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := auth.uid();
  target_list uuid;
  target_record uuid;
  target_type text;
  parent public.equipment_lists%rowtype;
begin
  if current_setting('hems.branch_transfer_write',true)='1' and public.hems_account_role() in ('admin','warehouse_manager','technical_director') then
    if tg_op='DELETE' then return old;else return new;end if;
  end if;
  if caller is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' then
    target_list := old.list_id;
  else
    target_list := new.list_id;
  end if;
  select * into parent from hems_branch_internal.equipment_lists where id = target_list for no key update;
  if not found or parent.list_type::text not in ('dry_hire', 'local_event', 'transfer_out') then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  -- Pending creators may reorder only; all other item fields remain locked.
  if tg_op = 'UPDATE' and parent.status::text = 'pending' and caller = parent.created_by then
    if (to_jsonb(new) - 'draft_sort_order' - 'updated_at') is not distinct from
       (to_jsonb(old) - 'draft_sort_order' - 'updated_at') then return new; end if;
  end if;
  if parent.status::text = 'draft' then
    if caller is distinct from parent.created_by and not (parent.shared_with @> array[caller]) then
      raise exception 'This draft is not shared with you.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.list_id is distinct from old.list_id then
      raise exception 'Equipment lines cannot be moved to another list.' using errcode = '42501';
    end if;
    if tg_op <> 'DELETE' and caller is distinct from parent.created_by then
      if (tg_op = 'INSERT' and (coalesce(new.approved_quantity, 0) <> 0
        or coalesce(new.returned_ok_quantity, 0) <> 0
        or coalesce(new.returned_maintenance_quantity, 0) <> 0))
        or (tg_op = 'UPDATE' and (
          new.approved_quantity is distinct from old.approved_quantity
          or new.returned_ok_quantity is distinct from old.returned_ok_quantity
          or new.returned_maintenance_quantity is distinct from old.returned_maintenance_quantity)) then
        raise exception 'Shared draft editing cannot approve or return equipment.' using errcode = '42501';
      end if;
    end if;
    if tg_op <> 'DELETE' then
      target_record := new.inventory_record_id;
      target_type := new.inventory_record_type::text;
      if exists (
        select 1 from hems_branch_internal.equipment_list_items i
        where i.list_id = target_list and i.inventory_record_type::text = target_type
          and i.inventory_record_id = target_record and i.id is distinct from new.id
      ) then
        raise exception 'This equipment is already in the draft. Refresh the list.' using errcode = '23505';
      end if;
    end if;
  elsif not public.is_equipment_list_manager() then
    raise exception 'The draft has been submitted; equipment editing is closed.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_pending_reservation_labels(p_period daterange)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; today date:=(now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date;
begin
  if auth.uid() is null or coalesce(public.hems_current_user_role(),'')
    not in ('admin','warehouse_manager','head','viewer','project_manager','technical_director') then
    raise exception 'Sign in with a HEMS team account to read reservations.' using errcode='42501';
  end if;
  with candidates as materialized (
    select l.id,l.list_type::text as list_type,
      public.hems_reservation_period(to_jsonb(l),false) as span,
      case when l.list_type::text='dry_hire' then coalesce(nullif(btrim(l.client_company),''),'Dry Hire')
        when l.list_type::text='local_event' then coalesce(nullif(concat_ws(' · ',nullif(btrim(l.event_name),''),nullif(btrim(l.venue),'')),''),'Local Event')
        when l.list_type::text='transfer_out' then coalesce(nullif(btrim(l.destination_name),''),'Transfer Out')
        else coalesce(nullif(btrim(l.purpose),''),'Internal Use') end as label
    from hems_branch_internal.equipment_lists l where l.status::text='pending'
      and l.list_type::text in ('local_event','dry_hire','transfer_out','internal_use')
  ), facts as materialized (
    select i.inventory_record_type::text as record_type,i.inventory_record_id as record_id,
      case when i.inventory_record_type::text='unit' then u.item_id
        when i.inventory_record_type::text='matrix_row' then coalesce(m.item_id,m.model_id)
        else i.inventory_record_id end as parent_id,
      c.id as list_id,c.list_type,c.label,
      lower(c.span) as start_date,upper(c.span)-1 as end_date,
      greatest(0,coalesce(i.requested_quantity,0))::bigint as quantity
    from candidates c join hems_branch_internal.equipment_list_items i on i.list_id=c.id
    left join hems_branch_internal.units u on i.inventory_record_type::text='unit' and u.id=i.inventory_record_id
    left join hems_branch_internal.matrix_rows m on i.inventory_record_type::text='matrix_row' and m.id=i.inventory_record_id
    where i.inventory_record_type::text in ('unit','matrix_model','matrix_row')
      and (upper_inf(c.span) or upper(c.span)>today or c.span&&p_period)
  ), shown as (
    select record_type,record_id,parent_id,list_id,list_type,label,start_date,end_date,sum(quantity)::bigint as quantity
    from facts group by record_type,record_id,parent_id,list_id,list_type,label,start_date,end_date
  )
  select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(s)
      order by s.start_date nulls last,s.list_id,s.record_type,s.record_id) from shown s),'[]'::jsonb),
    'hidden','[]'::jsonb) into result;
  return result;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_set_inventory_packing(p_record_type text, p_record_id uuid, p_pcs_per_box integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare changed integer;
begin
  perform hems_branch_internal.assert_inventory_editor();
  if p_pcs_per_box is not null and (p_pcs_per_box<1 or p_pcs_per_box>1000000) then
    raise exception 'Pcs per box must be a positive whole number, or leave it blank.' using errcode='23514';
  end if;
  if p_record_type='item' then
    update hems_branch_internal.items set pcs_per_box=p_pcs_per_box where id=p_record_id;
  elsif p_record_type='matrix_model' then
    update hems_branch_internal.matrix_models set pcs_per_box=p_pcs_per_box where id=p_record_id;
  elsif p_record_type='matrix_row' then
    update hems_branch_internal.matrix_rows set pcs_per_box=p_pcs_per_box where id=p_record_id;
  else raise exception 'Unsupported packing record type.' using errcode='23514'; end if;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'This equipment no longer exists. Reopen the inventory page.' using errcode='23514'; end if;
  return jsonb_build_object('id',p_record_id,'pcs_per_box',p_pcs_per_box);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_set_led_report_testing_date(p_row_id uuid, p_testing_date date)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text;
  v_department text;
  v_date date;
begin
  if auth.uid() is null then raise exception 'Sign in to update this report.' using errcode = '42501'; end if;
  select public.hems_current_user_role(), public.hems_current_user_department()
    into v_role, v_department from public.profiles p where p.id = auth.uid();
  if not (coalesce(v_role, '') in ('admin','technical_director')
      or (coalesce(v_role, '') = 'head' and coalesce(v_department, '') = 'video')) then
    raise exception 'You do not have permission to edit this LED report.' using errcode = '42501';
  end if;
  if p_testing_date is null then raise exception 'Choose a testing date.'; end if;
  update hems_branch_internal.matrix_rows set testing_date = p_testing_date
    where id = p_row_id returning testing_date into v_date;
  if not found then raise exception 'LED report not found.'; end if;
  return v_date;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_sync_offline_draft(p_list_id uuid, p_sync_id uuid, p_expected_list jsonb, p_expected_items jsonb, p_header jsonb, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := auth.uid(); parent public.equipment_lists%rowtype;
  header public.equipment_lists%rowtype; entry public.equipment_list_items%rowtype;
  raw jsonb; current_items jsonb; expected_items jsonb; request jsonb; request_hash text; receipt public.hems_offline_sync_receipts%rowtype;
  result jsonb; role_name text; stock jsonb; equipment jsonb; cat text; subcat text; status_name text;
  ordinal integer := 0; changed boolean; actual_name text;
begin
  if caller is null then raise exception 'Sign in online before syncing.' using errcode='42501'; end if;
  if p_list_id is null or p_sync_id is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_typeof(p_expected_items) is distinct from 'array' or jsonb_array_length(p_items)>2000 then
    raise exception 'Invalid offline draft.';
  end if;
  request := jsonb_build_object('id',p_list_id,'expected',p_expected_list,'expected_items',p_expected_items,'header',p_header,'items',p_items);
  request_hash:=encode(sha256(convert_to(request::text,'UTF8')),'hex');
  -- Same lock used by dispatch / KSA reservations; acquire it before parent/unit locks.
  perform pg_advisory_xact_lock(742193,1);
  select * into receipt from hems_branch_internal.hems_offline_sync_receipts where actor_id=caller and sync_id=p_sync_id;
  if found then
    if receipt.request_hash is distinct from request_hash then raise exception 'This sync ID belongs to a different change.'; end if;
    if not public.hems_can_view_equipment_list(receipt.list_id) then raise exception 'List access has changed.' using errcode='42501'; end if;
    -- Replay never applies writes again, even if the first reply was lost.
    select * into parent from hems_branch_internal.equipment_lists where id=receipt.list_id for share;
    select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]'::jsonb) into current_items
      from hems_branch_internal.equipment_list_items i where i.list_id=receipt.list_id;
    return jsonb_build_object('list',to_jsonb(parent),'items',current_items,
      'can_edit',parent.status::text='draft' and public.hems_can_edit_equipment_list(parent.id));
  end if;
  select public.hems_current_user_role() into role_name from public.profiles p where p.id=caller;
  if role_name is null then raise exception 'Your user profile is unavailable.' using errcode='42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id for update;
  if found then
    if parent.status::text <> 'draft' or not public.hems_can_edit_equipment_list(parent.id) then
      raise exception 'This list is no longer an editable draft. Your local copy was kept.' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]'::jsonb) into current_items
      from hems_branch_internal.equipment_list_items i where i.list_id=p_list_id;
    select coalesce(jsonb_agg(value order by value->>'id'),'[]'::jsonb) into expected_items
      from jsonb_array_elements(p_expected_items);
    if p_expected_list is null or to_jsonb(parent) is distinct from p_expected_list or current_items is distinct from expected_items then
      raise exception 'Conflict: this draft changed online. Your local changes were kept. Compare the online list before syncing.' using errcode='40001';
    end if;
  else
    if p_expected_list is not null then raise exception 'This draft was deleted. Your local copy was kept.'; end if;
    header := jsonb_populate_record(null::public.equipment_lists,p_header);
    if header.list_type is null or header.list_type::text not in ('dry_hire','local_event','transfer_out','transfer_in','maintenance','internal_use')
      or (header.list_type::text='internal_use' and role_name not in ('admin','warehouse_manager','technical_director'))
      or (header.list_type::text='maintenance' and role_name not in ('admin','warehouse_manager','technical_director','head')) then
      raise exception 'You cannot create this list type.' using errcode='42501';
    end if;
    if (header.list_type::text='dry_hire' and (nullif(trim(header.client_company),'') is null or header.pickup_date is null or header.return_date is null))
      or (header.list_type::text='local_event' and (nullif(trim(header.event_name),'') is null or nullif(trim(header.venue),'') is null or header.setup_date is null or header.dismantling_date is null))
      or (header.list_type::text='transfer_out' and (nullif(trim(header.destination_name),'') is null or header.loading_date is null))
      or (header.list_type::text='transfer_in' and header.receiving_date is null)
      or (header.list_type::text='maintenance' and (nullif(trim(header.repair_company),'') is null or header.maintenance_sent_date is null)) then
      raise exception 'Complete the required draft details before syncing.';
    end if;
    insert into public.equipment_lists(id,list_type,status,created_by,created_by_name,
      client_company,event_name,venue,purpose,assigned_to,from_location_name,destination_name,
      pickup_date,return_date,setup_date,dismantling_date,loading_date,receiving_date,repair_company,maintenance_sent_date,notes)
    values(p_list_id,header.list_type,'draft',caller,
      (select p.full_name from public.profiles p where p.id=caller),
      header.client_company,header.event_name,header.venue,header.purpose,header.assigned_to,
      case when header.list_type::text='transfer_out' then 'Dubai Warehouse' when header.list_type::text='transfer_in' then 'KSA' else header.from_location_name end,
      case when header.list_type::text='transfer_in' then 'Dubai Warehouse' else header.destination_name end,
      header.pickup_date,header.return_date,header.setup_date,header.dismantling_date,header.loading_date,header.receiving_date,header.repair_company,header.maintenance_sent_date,header.notes)
    returning * into parent;
    if not public.hems_can_edit_equipment_list(parent.id) then raise exception 'Draft creation is not permitted.' using errcode='42501'; end if;
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) e group by e->>'id' having count(*)>1) then raise exception 'Duplicate draft line.'; end if;
  -- Atomic replacement. No stock tables are written. Existing item guards also
  -- recheck Matrix capacity, KSA reservations, maintenance and role permissions.
  delete from hems_branch_internal.equipment_list_items where list_id=p_list_id;
  for raw in select value from jsonb_array_elements(p_items) loop
    entry := jsonb_populate_record(null::public.equipment_list_items,raw);
    if entry.id is null or entry.inventory_record_id is null or entry.requested_quantity is null
      or entry.requested_quantity<=0 or entry.requested_quantity<>trunc(entry.requested_quantity)
      or entry.requested_quantity>1000000 or nullif(trim(entry.display_name),'') is null then raise exception 'Invalid equipment quantity or name.'; end if;
    entry.metadata := coalesce(entry.metadata,'{}'::jsonb);
    if entry.metadata->>'custom_item' = 'true' then
      if entry.inventory_record_type::text <> 'item' then raise exception 'Invalid custom item.'; end if;
      entry.parent_record_id:=null; entry.serial_number:=null;
    else
      equipment:=null; stock:=null; cat:=null; subcat:=null;
      if entry.inventory_record_type::text='unit' then
        select to_jsonb(u) into stock from hems_branch_internal.units u where u.id=entry.inventory_record_id for update;
        if stock is null then raise exception 'A selected serial no longer exists.'; end if;
        if entry.requested_quantity<>1 then raise exception 'A serial can only be selected once.'; end if;
        entry.parent_record_id:=(stock->>'item_id')::uuid;
        select to_jsonb(i) into equipment from hems_branch_internal.items i where i.id=entry.parent_record_id;
        entry.serial_number:=stock->>'serial'; entry.display_name:=coalesce(equipment->>'name',entry.display_name);
        status_name:=lower(replace(replace(stock->>'status',' ','_'),'-','_'));
        if (parent.list_type::text='maintenance' and status_name is distinct from 'maintenance')
          or (parent.list_type::text='transfer_in' and status_name is distinct from 'in_ksa')
          or (parent.list_type::text not in ('maintenance','transfer_in') and status_name is distinct from 'available') then
          raise exception 'Serial % is no longer available for this draft type.',coalesce(entry.serial_number,entry.inventory_record_id::text);
        end if;
        if parent.list_type::text not in ('maintenance','transfer_in') and exists (
          select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
          where i.inventory_record_type='unit' and i.inventory_record_id=entry.inventory_record_id
            and l.list_type::text<>'maintenance' and l.status::text in ('active','partially_returned')
            and greatest(i.approved_quantity,i.requested_quantity)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)
        ) then raise exception 'A selected serial has an active movement. Refresh its inventory report.'; end if;
        entry.metadata:=entry.metadata || jsonb_build_object('item_id',entry.parent_record_id,'unit_no',stock->'unit_no','fixture_type',equipment->'fixture_type');
        if exists(select 1 from hems_branch_internal.equipment_list_items i where i.list_id=p_list_id and i.inventory_record_type='unit' and i.inventory_record_id=entry.inventory_record_id) then
          raise exception 'A serial was selected twice.';
        end if;
      elsif entry.inventory_record_type::text='matrix_model' then
        select to_jsonb(m) into stock from hems_branch_internal.matrix_models m where m.id=entry.inventory_record_id for update;
        equipment:=stock; entry.metadata:=entry.metadata || jsonb_build_object('matrix_source','generic');
      elsif entry.inventory_record_type::text='matrix_row' then
        select to_jsonb(r) into stock from hems_branch_internal.matrix_rows r where r.id=entry.inventory_record_id for update;
        entry.parent_record_id:=coalesce(nullif(stock->>'item_id',''),nullif(stock->>'model_id',''))::uuid;
        select to_jsonb(m) into equipment from hems_branch_internal.matrix_models m where m.id=entry.parent_record_id;
        entry.metadata:=entry.metadata || jsonb_build_object('matrix_source',case when nullif(stock->>'item_id','') is null then 'led' else 'generic' end);
      else raise exception 'Select inventory units or Matrix stock.';
      end if;
      if stock is null or equipment is null then raise exception 'A selected stock record is unavailable.'; end if;
      select c.slug,s.slug into cat,subcat from public.subcategories s join public.categories c on c.id=s.category_id
        where s.id=(equipment->>'subcategory_id')::uuid;
      if cat is null then raise exception 'The equipment category is unavailable. Open its inventory page online.'; end if;
      entry.metadata:=entry.metadata || jsonb_build_object('category',cat,'subcategory',subcat);
    end if;
    if not public.hems_can_edit_list_item(p_list_id,entry.metadata) then
      raise exception 'You no longer have permission to edit this equipment.' using errcode='42501';
    end if;
    insert into public.equipment_list_items(id,list_id,inventory_record_type,inventory_record_id,parent_record_id,
      display_name,serial_number,block_name,requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity,
      metadata,draft_sort_order,draft_category)
    values(entry.id,p_list_id,entry.inventory_record_type,entry.inventory_record_id,entry.parent_record_id,
      trim(entry.display_name),entry.serial_number,entry.block_name,entry.requested_quantity,0,0,0,
      entry.metadata,case when parent.list_type::text='maintenance' then null else ordinal end,
      case when parent.list_type::text='maintenance' then null else entry.draft_category end);
    ordinal:=ordinal+1;
  end loop;
  result:=public.hems_offline_draft_snapshot(p_list_id);
  insert into public.hems_offline_sync_receipts(actor_id,sync_id,list_id,request_hash)
    values(caller,p_sync_id,p_list_id,request_hash);
  return result;
end;
$function$
;
alter policy "hems_lists_delete" on public.equipment_lists using (((status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type <> 'internal_use'::text) AND (created_by = auth.uid()) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'technical_director'::text, 'head'::text])))))));
alter policy "hems_lists_delete_guard" on public.equipment_lists using (((status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type <> 'internal_use'::text) AND (created_by = auth.uid()) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'technical_director'::text, 'head'::text])))))));
alter policy "hems_lists_insert" on public.equipment_lists with check (((created_by = auth.uid()) AND (status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type = 'maintenance'::text) AND (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'technical_director'::text, 'head'::text]))) OR (list_type <> ALL (ARRAY['internal_use'::text, 'maintenance'::text])))));
alter policy "hems_lists_insert_guard" on public.equipment_lists with check (((created_by = auth.uid()) AND (status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type = 'maintenance'::text) AND (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'technical_director'::text, 'head'::text]))) OR (list_type <> ALL (ARRAY['internal_use'::text, 'maintenance'::text])))));
alter policy "hems_lists_update" on public.equipment_lists using (hems_can_edit_equipment_list(id)) with check ((is_equipment_list_manager() OR ((created_by = auth.uid()) AND (list_type <> 'internal_use'::text) AND (status = ANY (ARRAY['draft'::text, 'pending'::text])) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'technical_director'::text, 'head'::text]))))));
alter policy "hems_lists_update_guard" on public.equipment_lists using (hems_can_edit_equipment_list(id)) with check ((is_equipment_list_manager() OR ((created_by = auth.uid()) AND (list_type <> 'internal_use'::text) AND (status = ANY (ARRAY['draft'::text, 'pending'::text])) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'technical_director'::text, 'head'::text]))))));
notify pgrst,'reload schema';
commit;
