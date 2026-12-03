-- Read-only installation verification. Expect 22 PM guards, 3 Calendar guards,
-- zero unprotected public tables, and both authenticated RPC grants true.
select
  (select count(*) from pg_catalog.pg_trigger where tgname='hems_project_manager_read_only' and not tgisinternal and tgenabled='O') as project_manager_guards,
  (select count(*) from pg_catalog.pg_trigger where tgname='hems_calendar_role_write_guard' and not tgisinternal and tgenabled='O') as calendar_write_guards,
  (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and not exists(select 1 from pg_catalog.pg_trigger t
      where t.tgrelid=c.oid and not t.tgisinternal and t.tgenabled='O'
      and t.tgname in ('hems_project_manager_read_only','hems_calendar_role_write_guard'))) as unprotected_public_tables,
  pg_catalog.has_function_privilege('authenticated','public.hems_calendar_access()','EXECUTE') as authenticated_calendar_access,
  pg_catalog.has_function_privilege('authenticated','public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text)','EXECUTE') as authenticated_calendar_save,
  pg_catalog.has_function_privilege('anon','public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text)','EXECUTE') as anon_calendar_save;
