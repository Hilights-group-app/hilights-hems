-- Read-only installation check. Expected values: true, true, true, false, true.
select
  exists(select 1 from pg_catalog.pg_trigger
    where tgrelid='public.equipment_list_items'::regclass
      and tgname='zz_hems_maintenance_available_item' and tgenabled='O') as maintenance_guard_installed,
  coalesce((select position('HEMS_MAINTENANCE_AVAILABLE_V1' in p.prosrc)>0
    from pg_catalog.pg_proc p where p.oid=pg_catalog.to_regprocedure('public.approve_and_dispatch_equipment_list(uuid)')),false) as approval_patch_installed,
  coalesce(pg_catalog.has_function_privilege('authenticated',
    pg_catalog.to_regprocedure('public.hems_maintenance_available(uuid,text,uuid,uuid)'),'execute'),false) as authenticated_can_read_stock,
  coalesce(pg_catalog.has_function_privilege('anon',
    pg_catalog.to_regprocedure('public.hems_maintenance_available(uuid,text,uuid,uuid)'),'execute'),false) as anonymous_can_read_stock,
  not coalesce(pg_catalog.has_function_privilege('authenticated',
    pg_catalog.to_regprocedure('public.hems_check_maintenance_line(uuid,text,uuid,uuid,jsonb,bigint)'),'execute'),true) as internal_validation_is_private;
