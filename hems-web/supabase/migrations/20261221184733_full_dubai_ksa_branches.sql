begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
create schema if not exists hems_branch_internal;
revoke all on schema hems_branch_internal from public,anon;

do $preflight$
begin
 if to_regclass('hems_branch_internal.installation') is not null then
  raise exception 'Full branches are already installed. No stock was moved again.';
 end if;
 if exists(select 1 from public.equipment_lists where list_type in ('transfer_in','transfer_out') and status in ('draft','pending','active','partially_returned')) then
  raise exception 'Finish or cancel open transfers before branch migration. No stock changed.';
 end if;
 if exists(select 1 from public.units u where u.status='in_ksa' and (
  exists(select 1 from public.maintenance_requests r where r.inventory_record_type='unit' and r.inventory_record_id=u.id and r.status<>'resolved') or
  exists(select 1 from public.hems_missing_equipment m where m.inventory_record_type='unit' and m.inventory_record_id=u.id and m.remaining_quantity>0))) then
  raise exception 'Review KSA serials with open repair or Missing history first.';
 end if;
end $preflight$;
do $fingerprints$ begin
if md5(pg_get_functiondef(to_regprocedure('public.approve_and_dispatch_equipment_list(uuid)'))) is distinct from '81f1749127662447cb46c06bf4d92c67' then raise exception 'Live routine changed: approve_and_dispatch_equipment_list(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.can_complete_maintenance_request(text)'))) is distinct from '7dba63e9aaa948f753537b8a9275303c' then raise exception 'Live routine changed: can_complete_maintenance_request(text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.can_edit_equipment_list_items(uuid)'))) is distinct from '4ea92dde0c6c2c075623feaaa4aacc29' then raise exception 'Live routine changed: can_edit_equipment_list_items(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.can_view_equipment_list(uuid)'))) is distinct from 'cb84c3e43201937f7f9385768db62ee8' then raise exception 'Live routine changed: can_view_equipment_list(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.can_view_maintenance_request(text)'))) is distinct from '99060b23087b8df1934f2b34dffb5b2d' then raise exception 'Live routine changed: can_view_maintenance_request(text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_action_notifications()'))) is distinct from '64152325317326f3c7646028703bc63b' then raise exception 'Live routine changed: hems_action_notifications(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_add_active_matrix_quantity(uuid,text,uuid,integer,uuid,text,text,jsonb,bigint)'))) is distinct from '3161abb4b237ee00e51fdcbc56ed15fb' then raise exception 'Live routine changed: hems_add_active_matrix_quantity(uuid,text,uuid,integer,uuid,text,text,jsonb,bigint). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_add_ksa_item(uuid,text,uuid,integer)'))) is distinct from '350a880a19d20021acef2045056930b7' then raise exception 'Live routine changed: hems_add_ksa_item(uuid,text,uuid,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_add_ksa_units(uuid,uuid,uuid[])'))) is distinct from 'd9130a94ee79de58654ee6b9514f9ee7' then raise exception 'Live routine changed: hems_add_ksa_units(uuid,uuid,uuid[]). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_archive_transfer_out(uuid)'))) is distinct from '9fba73cacc070bca7dad165191d7cf1c' then raise exception 'Live routine changed: hems_archive_transfer_out(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_dispatch_reservation(text,uuid,bigint,uuid,text)'))) is distinct from '81b0bbf7c8ea195cdc1a8cd6a6559e2f' then raise exception 'Live routine changed: hems_assert_dispatch_reservation(text,uuid,bigint,uuid,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_outgoing_reservation(text,uuid,bigint,uuid,text)'))) is distinct from '63c22092fc25961e2eceeb138adb8882' then raise exception 'Live routine changed: hems_assert_outgoing_reservation(text,uuid,bigint,uuid,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_outgoing_window(text,uuid,bigint,uuid,text,daterange)'))) is distinct from 'd35efce5a517772658328a1da66c8bbd' then raise exception 'Live routine changed: hems_assert_outgoing_window(text,uuid,bigint,uuid,text,daterange). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_planned_outgoing_window(text,uuid,bigint,uuid,text,daterange)'))) is distinct from '64de3d875df278734173015215cfb837' then raise exception 'Live routine changed: hems_assert_planned_outgoing_window(text,uuid,bigint,uuid,text,daterange). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_quantity_no_dependencies(uuid)'))) is distinct from 'd3fbe5d06af335865560b7db04786f46' then raise exception 'Live routine changed: hems_assert_quantity_no_dependencies(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_serialization_unlinked(uuid,uuid[])'))) is distinct from '4b1f729994888376c75c0328a566434e' then raise exception 'Live routine changed: hems_assert_serialization_unlinked(uuid,uuid[]). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_assert_switchable_subcategory(uuid)'))) is distinct from 'c12e847d108d4176122d2e6402251265' then raise exception 'Live routine changed: hems_assert_switchable_subcategory(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_access()'))) is distinct from '531e4a5100cfc3f05dbfc2588ac64686' then raise exception 'Live routine changed: hems_calendar_access(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_details_payload(text,text,text,text)'))) is distinct from 'eaa204d31584490daa65b984e28718f7' then raise exception 'Live routine changed: hems_calendar_details_payload(text,text,text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_dry_hire_lists(date,date,integer,integer)'))) is distinct from '72c26f0aac976923a503896a153ba8b1' then raise exception 'Live routine changed: hems_calendar_dry_hire_lists(date,date,integer,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_event_schedule(uuid)'))) is distinct from '701abfae69e7ff34226723c6f0ad790d' then raise exception 'Live routine changed: hems_calendar_event_schedule(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_schedule_payload(text,jsonb)'))) is distinct from '7db4a8017f9dfc9d32da41fe87640170' then raise exception 'Live routine changed: hems_calendar_schedule_payload(text,jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_calendar_write_allowed()'))) is distinct from '9a7c1da108846d9acc6b899fd068640d' then raise exception 'Live routine changed: hems_calendar_write_allowed(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_edit_calendar_event(uuid)'))) is distinct from '3a68001b179f7aa2a254f3b509b66395' then raise exception 'Live routine changed: hems_can_edit_calendar_event(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_edit_equipment_list(uuid)'))) is distinct from 'bea75c5219463e11044eca67b76237c7' then raise exception 'Live routine changed: hems_can_edit_equipment_list(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_edit_list_item(uuid,jsonb)'))) is distinct from '0aa8953137bcda9e9a0a575180343722' then raise exception 'Live routine changed: hems_can_edit_list_item(uuid,jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_save_matrix_order()'))) is distinct from 'a0a6c0bbd5e9064ef1d75ab8d2cde4ef' then raise exception 'Live routine changed: hems_can_save_matrix_order(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_can_view_equipment_list(uuid)'))) is distinct from '578348351a927b507fd197d8c682fdd5' then raise exception 'Live routine changed: hems_can_view_equipment_list(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_cancel_pending_list(uuid)'))) is distinct from 'd40d226faa513043e140424956ec7a81' then raise exception 'Live routine changed: hems_cancel_pending_list(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_capture_led_report_repair_scope()'))) is distinct from '8b9ce3c706e5e56d4a8f6aae7f469e33' then raise exception 'Live routine changed: hems_capture_led_report_repair_scope(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_check_dry_hire_header_dates(jsonb)'))) is distinct from 'f5d24ad69d67302d11c80c41cc1b6bd6' then raise exception 'Live routine changed: hems_check_dry_hire_header_dates(jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_check_local_event_header_dates(jsonb)'))) is distinct from 'ba4caae9587e8a75d6788df9fc78df09' then raise exception 'Live routine changed: hems_check_local_event_header_dates(jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_check_maintenance_line(uuid,text,uuid,uuid,jsonb,bigint)'))) is distinct from '1f4790751e2688f530a83d81d24f83ee' then raise exception 'Live routine changed: hems_check_maintenance_line(uuid,text,uuid,uuid,jsonb,bigint). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_clear_unsubmitted_lines_before_delete()'))) is distinct from 'a8effc66c42d6967512657d8a7131776' then raise exception 'Live routine changed: hems_clear_unsubmitted_lines_before_delete(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_correct_received_ok_quantity(uuid,integer,integer,integer,integer,text)'))) is distinct from '345e699c50733c56a1e409ae1ed8e86f' then raise exception 'Live routine changed: hems_correct_received_ok_quantity(uuid,integer,integer,integer,integer,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text)'))) is distinct from '1d19992969428a68db72f0c64553397c' then raise exception 'Live routine changed: hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb)'))) is distinct from '83cec4d3612e47b16b05682f86fd6e90' then raise exception 'Live routine changed: hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event(uuid,text,text,date,date,text)'))) is distinct from '391e0b0af786d1f90fd3a1be331b42cd' then raise exception 'Live routine changed: hems_create_calendar_event(uuid,text,text,date,date,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_led_event_report(uuid,uuid,date)'))) is distinct from '987a8c4a6a717d6dcdbf8f936e27d8dc' then raise exception 'Live routine changed: hems_create_led_event_report(uuid,uuid,date). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_led_standalone_report(uuid,text,text,integer,date,uuid)'))) is distinct from '7eb87ef0c0b068c667bc0c8a20493ce5' then raise exception 'Live routine changed: hems_create_led_standalone_report(uuid,text,text,integer,date,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_switchable_item_with_packing(uuid,text,text,text,text,integer,boolean,integer)'))) is distinct from 'd17a80295a989c9f0dd4f5116ad0f14d' then raise exception 'Live routine changed: hems_create_switchable_item_with_packing(uuid,text,text,text,text,integer,boolean,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_switchable_item(uuid,text,text,text,text,integer,boolean)'))) is distinct from '5717a1b7bf66afd77d3d56e1ff7d7de2' then raise exception 'Live routine changed: hems_create_switchable_item(uuid,text,text,text,text,integer,boolean). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date)'))) is distinct from '8c3efe4d8b624d7e7b9d4c1fa3bff2d7' then raise exception 'Live routine changed: hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_current_user_department()'))) is distinct from 'c14fab8373dcdfee0f3054e6dd064404' then raise exception 'Live routine changed: hems_current_user_department(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_current_user_role()'))) is distinct from 'd84656cc589cbd6b66ae5b87d3380fab' then raise exception 'Live routine changed: hems_current_user_role(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_dated_pending_reservations(uuid)'))) is distinct from 'e8c8dcd48bce3140f83d2124361c7de1' then raise exception 'Live routine changed: hems_dated_pending_reservations(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_delete_quantity_only_item(uuid)'))) is distinct from 'f6921751830eab61656892f59c1fb145' then raise exception 'Live routine changed: hems_delete_quantity_only_item(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_dispatch_list_addition()'))) is distinct from 'f99bc066b3d16e62ddb737ba20e360f1' then raise exception 'Live routine changed: hems_dispatch_list_addition(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_draft_share_users(uuid)'))) is distinct from 'f6102173b919c3da8ce03f8753e108b5' then raise exception 'Live routine changed: hems_draft_share_users(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_edit_custom_draft_item(uuid,text,text)'))) is distinct from '6729690b89ebf7496b6ce4d4d4905488' then raise exception 'Live routine changed: hems_edit_custom_draft_item(uuid,text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_edit_dry_hire_header(uuid,text,date,date,text,date,date,text)'))) is distinct from '286092dfba6f56d5aa4bf1841a099d9b' then raise exception 'Live routine changed: hems_edit_dry_hire_header(uuid,text,date,date,text,date,date,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date)'))) is distinct from '3745eaea522fe42aac7083289b83fb7f' then raise exception 'Live routine changed: hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_edit_local_event_header(uuid,text,text,text,text,text)'))) is distinct from '0fca79ee22748148c9acb65f017a7fe9' then raise exception 'Live routine changed: hems_edit_local_event_header(uuid,text,text,text,text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_edit_quantity_only_stock(uuid,integer,integer,integer)'))) is distinct from '3865ff6d98aae6d46e4a7525de798510' then raise exception 'Live routine changed: hems_edit_quantity_only_stock(uuid,integer,integer,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_equipment_lists_before_insert()'))) is distinct from '404aa36cd287bdd8adcab3cb6014cd3a' then raise exception 'Live routine changed: hems_equipment_lists_before_insert(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_calendar_list_type()'))) is distinct from 'dc83af7d79f5681482cdad591e033c0b' then raise exception 'Live routine changed: hems_guard_calendar_list_type(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_calendar_write()'))) is distinct from 'fb42318630c33099f9eab807b88907b0' then raise exception 'Live routine changed: hems_guard_calendar_write(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_draft_item_order()'))) is distinct from 'd4121709035a5a0e9e22157a2e673bef' then raise exception 'Live routine changed: hems_guard_draft_item_order(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_draft_matrix_quantity()'))) is distinct from '485588b30547050b5610c73b336db845' then raise exception 'Live routine changed: hems_guard_draft_matrix_quantity(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_equipment_draft_sharing()'))) is distinct from '0f9e90781d6c4cc3308e14317877724d' then raise exception 'Live routine changed: hems_guard_equipment_draft_sharing(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_ksa_items()'))) is distinct from 'bc04f5f96e9597eded1377aec25958dd' then raise exception 'Live routine changed: hems_guard_ksa_items(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_ksa_reservation()'))) is distinct from '65c645ec93d7bfbef552968b95e6e5d4' then raise exception 'Live routine changed: hems_guard_ksa_reservation(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_led_event_issue()'))) is distinct from 'a4ee8917f8099209c7879309cf3b7e76' then raise exception 'Live routine changed: hems_guard_led_event_issue(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_maintenance_available_item()'))) is distinct from 'ad47b0f2859d26bf81b6278232e16be8' then raise exception 'Live routine changed: hems_guard_maintenance_available_item(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_missing_list_line()'))) is distinct from '78b9bfe9dd8376e20c57df3d7f192d1b' then raise exception 'Live routine changed: hems_guard_missing_list_line(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_missing_stock()'))) is distinct from 'f87fb27170ae1106cd4a0cc8b7dfeae8' then raise exception 'Live routine changed: hems_guard_missing_stock(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_open_repair_delete()'))) is distinct from '3d968dff4babfa0692a6c0ca3f49d9a3' then raise exception 'Live routine changed: hems_guard_open_repair_delete(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_pending_reservation()'))) is distinct from 'b782b2121af009095c30d6f444fc72b6' then raise exception 'Live routine changed: hems_guard_pending_reservation(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_project_manager_write()'))) is distinct from '79e1a485c07d7d01caa378630ef79f94' then raise exception 'Live routine changed: hems_guard_project_manager_write(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_repair_outgoing_item()'))) is distinct from 'd3eb97a09b701daf381bd45aa6acb1f1' then raise exception 'Live routine changed: hems_guard_repair_outgoing_item(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_repair_quantity()'))) is distinct from 'beae694fd7c29a39b6cd3440063a5b64' then raise exception 'Live routine changed: hems_guard_repair_quantity(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_repair_request_update()'))) is distinct from 'fe1510932efa6cf3aa1de0a7d6c7adde' then raise exception 'Live routine changed: hems_guard_repair_request_update(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_repair_unit_status()'))) is distinct from '673c5bbff736ad1c2b831d6f9fac7375' then raise exception 'Live routine changed: hems_guard_repair_unit_status(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_reserved_list_item()'))) is distinct from '2c6dd1274b4dbbe06151ee548cdae88b' then raise exception 'Live routine changed: hems_guard_reserved_list_item(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_shared_draft_items()'))) is distinct from '8de981c2d4d505d5635c99d5a48ce7e2' then raise exception 'Live routine changed: hems_guard_shared_draft_items(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_transfer_list_state()'))) is distinct from '816ada9ef38139a663cbace8a1ebfbd2' then raise exception 'Live routine changed: hems_guard_transfer_list_state(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_transfer_receipt_fields()'))) is distinct from 'd2620e0074362e18c73f3cffc9d24ee9' then raise exception 'Live routine changed: hems_guard_transfer_receipt_fields(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_guard_warehouse_inventory_write()'))) is distinct from '532125ae4c80fdadd75bad4a80735630' then raise exception 'Live routine changed: hems_guard_warehouse_inventory_write(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_inventory_department(text,text)'))) is distinct from '6dafd15d360b0f2dd4a7a0e811cb8301' then raise exception 'Live routine changed: hems_inventory_department(text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_ksa_cabinet_area(text)'))) is distinct from 'beadf49df8c7b61a112d5b48daff896b' then raise exception 'Live routine changed: hems_ksa_cabinet_area(text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_ksa_capacity(text,uuid)'))) is distinct from '40ef06bb5f8dd13918bdbd3bd4458203' then raise exception 'Live routine changed: hems_ksa_capacity(text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_ksa_inventory_groups(text,integer,integer)'))) is distinct from 'fda9832fd36d28418512c156f002d68b' then raise exception 'Live routine changed: hems_ksa_inventory_groups(text,integer,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_ksa_inventory(text,integer,integer)'))) is distinct from '9285d51009d4d6ca1ebe0d7177c0ceed' then raise exception 'Live routine changed: hems_ksa_inventory(text,integer,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_ksa_stock_records()'))) is distinct from 'd3abce3ad10817ca40aa4ec7acdc2e14' then raise exception 'Live routine changed: hems_ksa_stock_records(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_ksa_unit_choices(uuid)'))) is distinct from 'ff327380a1dce85f276702d3aa369e01' then raise exception 'Live routine changed: hems_ksa_unit_choices(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_led_event_options(uuid)'))) is distinct from 'baab67c119e2fe325c8d9bf0d088abf7' then raise exception 'Live routine changed: hems_led_event_options(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_led_event_workspace(uuid)'))) is distinct from '143d55f9f86d50192ec45d5281325738' then raise exception 'Live routine changed: hems_led_event_workspace(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_led_issue_has_independent_scope(uuid)'))) is distinct from '0818595f57432941066202ee4fa35eba' then raise exception 'Live routine changed: hems_led_issue_has_independent_scope(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_led_issue_stock()'))) is distinct from '8907130aa5d9cfa242c69e37249439cd' then raise exception 'Live routine changed: hems_led_issue_stock(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_led_local_repair_capacity(uuid)'))) is distinct from '5444d199e53c59b6e48a3ee3c099deb9' then raise exception 'Live routine changed: hems_led_local_repair_capacity(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_led_panel_summary(uuid)'))) is distinct from 'c0a4382b7c87e3f17f3e476b18895ad0' then raise exception 'Live routine changed: hems_led_panel_summary(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_lock_maintenance_stock(text,uuid)'))) is distinct from '4bc4d425249d3dbc7fd9b6ff46849ebb' then raise exception 'Live routine changed: hems_lock_maintenance_stock(text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_lock_repair_unit(uuid)'))) is distinct from 'c45bcbbaf3f44b0deb92a08a7669f8b4' then raise exception 'Live routine changed: hems_lock_repair_unit(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_maintenance_available(uuid,text,uuid,uuid)'))) is distinct from 'dc41b60452f684dfe4e1f7e0f907e7f2' then raise exception 'Live routine changed: hems_maintenance_available(uuid,text,uuid,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_maintenance_stock_rows(uuid,text,uuid,uuid)'))) is distinct from '0ad0dc75e03d22e344611a3ae915df63' then raise exception 'Live routine changed: hems_maintenance_stock_rows(uuid,text,uuid,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_maintenance_user_access()'))) is distinct from '28d4a80fd7248b307244931350b6f5a2' then raise exception 'Live routine changed: hems_maintenance_user_access(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_mark_missing(uuid,integer,integer,integer,integer,integer,text,uuid)'))) is distinct from '6735105c6ace33e0c8d27df673f3dd0a' then raise exception 'Live routine changed: hems_mark_missing(uuid,integer,integer,integer,integer,integer,text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_missing_expected_hold(text,uuid)'))) is distinct from 'b775916b604c7e756ccf40a3bf7d0df0' then raise exception 'Live routine changed: hems_missing_expected_hold(text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_notification_actor_guard()'))) is distinct from 'b8ce08804465cd88ebdb6a6ccef7203d' then raise exception 'Live routine changed: hems_notification_actor_guard(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_offline_draft_snapshot(uuid)'))) is distinct from '8fdebbfa79e81f2f55e9e3e5e2c2ca2a' then raise exception 'Live routine changed: hems_offline_draft_snapshot(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_offline_lock_draft_parent()'))) is distinct from 'de1741eb95ac77e212bceeffb2873a10' then raise exception 'Live routine changed: hems_offline_lock_draft_parent(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_open_repair_quantity(text,uuid)'))) is distinct from '6a6334e6ae72a06a626fb77450aab754' then raise exception 'Live routine changed: hems_open_repair_quantity(text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_outgoing_free_quantity(text,uuid)'))) is distinct from '24414202013cdaf04aae00b403f284c9' then raise exception 'Live routine changed: hems_outgoing_free_quantity(text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_pending_reservation_labels(daterange)'))) is distinct from '3d0a91acc86e310e95bb1e59281c3f45' then raise exception 'Live routine changed: hems_pending_reservation_labels(daterange). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_pending_reservations()'))) is distinct from '1e737c9ecbe6e5c3f455d8f1f1385e8f' then raise exception 'Live routine changed: hems_pending_reservations(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_pending_reserved_quantity(text,uuid,uuid)'))) is distinct from '8e94f38445d3b1f5af142c71c588385a' then raise exception 'Live routine changed: hems_pending_reserved_quantity(text,uuid,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_pending_window_totals(daterange,uuid,text,uuid)'))) is distinct from '4d6a0a0ba7daac7fff366ea196264224' then raise exception 'Live routine changed: hems_pending_window_totals(daterange,uuid,text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_planning_stock(daterange,uuid,text,uuid)'))) is distinct from '9f5dfa796f40fb02754844a54f22e482' then raise exception 'Live routine changed: hems_planning_stock(daterange,uuid,text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_preserve_inventory_packing()'))) is distinct from 'c6559c51e7e4f292acf721a6c8b38127' then raise exception 'Live routine changed: hems_preserve_inventory_packing(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_receive_serial_batch(uuid,jsonb)'))) is distinct from 'fa9771d6389ffd34f612378ccb1390a5' then raise exception 'Live routine changed: hems_receive_serial_batch(uuid,jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_receive_transfer_in_item(uuid,integer,integer)'))) is distinct from 'db3b07ff8a6c412b22ad0ab9208610bd' then raise exception 'Live routine changed: hems_receive_transfer_in_item(uuid,integer,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_receive_transfer_items(uuid,uuid[])'))) is distinct from 'c5472a17c287c289aff4440798d257eb' then raise exception 'Live routine changed: hems_receive_transfer_items(uuid,uuid[]). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_recover_missing(uuid,integer,integer,text,uuid)'))) is distinct from '764abe49ca84e9bc629ebb9099ea995a' then raise exception 'Live routine changed: hems_recover_missing(uuid,integer,integer,text,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_reorder_draft_items(uuid,uuid[],uuid[],text)'))) is distinct from '4f9be1caf8ec36542de3d99a79e3cdd4' then raise exception 'Live routine changed: hems_reorder_draft_items(uuid,uuid[],uuid[],text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_repair_led_issue(uuid,integer,integer,text)'))) is distinct from '8760d9b8db40c62ea56315cbd74d7434' then raise exception 'Live routine changed: hems_repair_led_issue(uuid,integer,integer,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_repair_status()'))) is distinct from '9824d5b18c8d29a465187e278f5affd5' then raise exception 'Live routine changed: hems_repair_status(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_repair_unit_is_consistent(uuid)'))) is distinct from 'd7ac741477547a10a2bf3a5fc03635a5' then raise exception 'Live routine changed: hems_repair_unit_is_consistent(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_reservation_period(jsonb,boolean)'))) is distinct from 'ead73961737c1dc44fe0275f8d048225' then raise exception 'Live routine changed: hems_reservation_period(jsonb,boolean). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_reservation_target_period(jsonb,boolean)'))) is distinct from 'a1bccba9fa4b054b2b3364d65e583ce5' then raise exception 'Live routine changed: hems_reservation_target_period(jsonb,boolean). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text)'))) is distinct from 'c276003479f8b7f4bf7a40683b85bc9e' then raise exception 'Live routine changed: hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text)'))) is distinct from '05017a167508e8dd0c2750017755434f' then raise exception 'Live routine changed: hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb)'))) is distinct from '8c620697cb2eb5cf62ecb094437946e4' then raise exception 'Live routine changed: hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)'))) is distinct from '817273992efd67bf536889c5d68021fd' then raise exception 'Live routine changed: hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_serialization_admin()'))) is distinct from 'b1fc506294ba59da4c2c1a33ae980c51' then raise exception 'Live routine changed: hems_serialization_admin(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_set_inventory_packing(text,uuid,integer)'))) is distinct from '8e52a8476ce71c29daeb3e057db344ae' then raise exception 'Live routine changed: hems_set_inventory_packing(text,uuid,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_set_item_serialized(uuid,boolean,boolean)'))) is distinct from '7192b19ee1122a83c50f3d158da309bf' then raise exception 'Live routine changed: hems_set_item_serialized(uuid,boolean,boolean). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_set_led_event_testing_date(uuid,date)'))) is distinct from '3bcf3892b4f50dabbff23682a9f0ba6e' then raise exception 'Live routine changed: hems_set_led_event_testing_date(uuid,date). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_set_led_report_testing_date(uuid,date)'))) is distinct from '50d604edd9c02cb0cb23b30ca884176b' then raise exception 'Live routine changed: hems_set_led_report_testing_date(uuid,date). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_sync_offline_draft(uuid,uuid,jsonb,jsonb,jsonb,jsonb)'))) is distinct from '98ad5c246bcc7295690c0a514bded3b1' then raise exception 'Live routine changed: hems_sync_offline_draft(uuid,uuid,jsonb,jsonb,jsonb,jsonb). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_touch_updated_at()'))) is distinct from 'b61e6799f9dba03a5be1b791c29bd723' then raise exception 'Live routine changed: hems_touch_updated_at(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.hems_unit_has_open_repair(uuid)'))) is distinct from 'a605fce43c9a7a2bd907af14f98d5db1' then raise exception 'Live routine changed: hems_unit_has_open_repair(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.is_equipment_list_manager()'))) is distinct from '938bc1cd8b66b8998896d0b48f277ea6' then raise exception 'Live routine changed: is_equipment_list_manager(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.mark_maintenance_request_reported(uuid)'))) is distinct from '8d33c5ace46f805146d6913e7de9a0d7' then raise exception 'Live routine changed: mark_maintenance_request_reported(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.next_equipment_list_reference(text)'))) is distinct from 'ba07a167be568bc2429ebb34494b9d0d' then raise exception 'Live routine changed: next_equipment_list_reference(text). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.receive_maintenance_list_item(uuid)'))) is distinct from '52339104a322bd63b1173aeb01ddf74a' then raise exception 'Live routine changed: receive_maintenance_list_item(uuid). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.return_equipment_list_item(uuid,integer,integer)'))) is distinct from '45f8e5d32a22cd9982847bfb1aef4b4d' then raise exception 'Live routine changed: return_equipment_list_item(uuid,integer,integer). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.rls_auto_enable()'))) is distinct from '6998ea6b4c2480f5d2e34b5dcf3f8d36' then raise exception 'Live routine changed: rls_auto_enable(). Export the current schema before migrating.';end if;
if md5(pg_get_functiondef(to_regprocedure('public.test_maintenance_list_item(uuid)'))) is distinct from '6f5dc703226cf6daa33fa67be0f549f8' then raise exception 'Live routine changed: test_maintenance_list_item(uuid). Export the current schema before migrating.';end if;
end $fingerprints$;
lock table public.items,public.units,public.matrix_models,public.matrix_rows,public.equipment_lists,public.equipment_list_items in share row exclusive mode;
do $locked_check$ begin if exists(select 1 from public.equipment_lists where list_type in ('transfer_in','transfer_out') and status in ('draft','pending','active','partially_returned')) then raise exception 'Finish open transfers before migration.';end if;end $locked_check$;
create table public.hems_branches(code text primary key check(code in ('dubai','ksa')),name text not null);
insert into public.hems_branches values('dubai','Dubai'),('ksa','KSA');
alter table public.hems_branches enable row level security;
revoke all on public.hems_branches from public,anon,authenticated;
grant select on public.hems_branches to authenticated;
create policy hems_branches_read on public.hems_branches for select to authenticated using((select auth.uid()) is not null);

create or replace function public.hems_current_branch() returns text language plpgsql stable set search_path='' as $$
declare selected text;
begin
 if nullif(current_setting('request.method',true),'') is not null and auth.uid() is null
  and coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')<>'service_role' then
  raise exception 'Sign in with an active HEMS account.' using errcode='42501';
 end if;
 selected:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-hems-branch','dubai');
 if selected not in ('dubai','ksa') then raise exception 'Choose a valid HEMS branch.' using errcode='22023'; end if;
 return selected;
end $$;
revoke all on function public.hems_current_branch() from public,anon;
grant execute on function public.hems_current_branch() to authenticated,service_role;

create table hems_branch_internal.installation(version integer primary key,installed_at timestamptz default now(),before_counts jsonb);
create table hems_branch_internal.original_routines(identity text primary key,definition text not null);
create table hems_branch_internal.original_stock(kind text,record_id uuid,data jsonb not null,primary key(kind,record_id));
create table hems_branch_internal.record_map(kind text,root_id uuid,branch_id text references public.hems_branches(code),record_id uuid not null,
 primary key(kind,root_id,branch_id),unique(kind,record_id));
alter table hems_branch_internal.installation enable row level security;
alter table hems_branch_internal.original_routines enable row level security;
alter table hems_branch_internal.original_stock enable row level security;
alter table hems_branch_internal.record_map enable row level security;
revoke all on all tables in schema hems_branch_internal from public,anon,authenticated;

alter table public.equipment_list_activity add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.equipment_list_activity alter column branch_id set default public.hems_current_branch();
create index hems_branch_equipment_list_activity_idx on public.equipment_list_activity(branch_id);
alter table public.equipment_list_activity enable row level security;
create policy hems_branch_scope on public.equipment_list_activity as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.equipment_list_items add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.equipment_list_items alter column branch_id set default public.hems_current_branch();
create index hems_branch_equipment_list_items_idx on public.equipment_list_items(branch_id);
alter table public.equipment_list_items enable row level security;
create policy hems_branch_scope on public.equipment_list_items as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.equipment_lists add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.equipment_lists alter column branch_id set default public.hems_current_branch();
create index hems_branch_equipment_lists_idx on public.equipment_lists(branch_id);
alter table public.equipment_lists enable row level security;
create policy hems_branch_scope on public.equipment_lists as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.hems_calendar_event_days add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.hems_calendar_event_days alter column branch_id set default public.hems_current_branch();
create index hems_branch_hems_calendar_event_days_idx on public.hems_calendar_event_days(branch_id);
alter table public.hems_calendar_event_days enable row level security;
create policy hems_branch_scope on public.hems_calendar_event_days as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.hems_calendar_events add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.hems_calendar_events alter column branch_id set default public.hems_current_branch();
create index hems_branch_hems_calendar_events_idx on public.hems_calendar_events(branch_id);
alter table public.hems_calendar_events enable row level security;
create policy hems_branch_scope on public.hems_calendar_events as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.hems_calendar_schedule_changes add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.hems_calendar_schedule_changes alter column branch_id set default public.hems_current_branch();
create index hems_branch_hems_calendar_schedule_changes_idx on public.hems_calendar_schedule_changes(branch_id);
alter table public.hems_calendar_schedule_changes enable row level security;
create policy hems_branch_scope on public.hems_calendar_schedule_changes as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.hems_missing_equipment add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.hems_missing_equipment alter column branch_id set default public.hems_current_branch();
create index hems_branch_hems_missing_equipment_idx on public.hems_missing_equipment(branch_id);
alter table public.hems_missing_equipment enable row level security;
create policy hems_branch_scope on public.hems_missing_equipment as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.hems_missing_recoveries add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.hems_missing_recoveries alter column branch_id set default public.hems_current_branch();
create index hems_branch_hems_missing_recoveries_idx on public.hems_missing_recoveries(branch_id);
alter table public.hems_missing_recoveries enable row level security;
create policy hems_branch_scope on public.hems_missing_recoveries as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.hems_offline_sync_receipts add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.hems_offline_sync_receipts alter column branch_id set default public.hems_current_branch();
create index hems_branch_hems_offline_sync_receipts_idx on public.hems_offline_sync_receipts(branch_id);
alter table public.hems_offline_sync_receipts enable row level security;
create policy hems_branch_scope on public.hems_offline_sync_receipts as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.items add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.items alter column branch_id set default public.hems_current_branch();
create index hems_branch_items_idx on public.items(branch_id);
alter table public.items enable row level security;
create policy hems_branch_scope on public.items as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.led_event_reports add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.led_event_reports alter column branch_id set default public.hems_current_branch();
create index hems_branch_led_event_reports_idx on public.led_event_reports(branch_id);
alter table public.led_event_reports enable row level security;
create policy hems_branch_scope on public.led_event_reports as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.led_issue_repairs add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.led_issue_repairs alter column branch_id set default public.hems_current_branch();
create index hems_branch_led_issue_repairs_idx on public.led_issue_repairs(branch_id);
alter table public.led_issue_repairs enable row level security;
create policy hems_branch_scope on public.led_issue_repairs as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.led_maintenance_logs add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.led_maintenance_logs alter column branch_id set default public.hems_current_branch();
create index hems_branch_led_maintenance_logs_idx on public.led_maintenance_logs(branch_id);
alter table public.led_maintenance_logs enable row level security;
create policy hems_branch_scope on public.led_maintenance_logs as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.led_report_summary_changes add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.led_report_summary_changes alter column branch_id set default public.hems_current_branch();
create index hems_branch_led_report_summary_changes_idx on public.led_report_summary_changes(branch_id);
alter table public.led_report_summary_changes enable row level security;
create policy hems_branch_scope on public.led_report_summary_changes as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.maintenance_requests add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.maintenance_requests alter column branch_id set default public.hems_current_branch();
create index hems_branch_maintenance_requests_idx on public.maintenance_requests(branch_id);
alter table public.maintenance_requests enable row level security;
create policy hems_branch_scope on public.maintenance_requests as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.matrix_manual_orders add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.matrix_manual_orders alter column branch_id set default public.hems_current_branch();
create index hems_branch_matrix_manual_orders_idx on public.matrix_manual_orders(branch_id);
alter table public.matrix_manual_orders enable row level security;
create policy hems_branch_scope on public.matrix_manual_orders as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.matrix_models add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.matrix_models alter column branch_id set default public.hems_current_branch();
create index hems_branch_matrix_models_idx on public.matrix_models(branch_id);
alter table public.matrix_models enable row level security;
create policy hems_branch_scope on public.matrix_models as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.matrix_rows add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.matrix_rows alter column branch_id set default public.hems_current_branch();
create index hems_branch_matrix_rows_idx on public.matrix_rows(branch_id);
alter table public.matrix_rows enable row level security;
create policy hems_branch_scope on public.matrix_rows as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.notifications add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.notifications alter column branch_id set default public.hems_current_branch();
create index hems_branch_notifications_idx on public.notifications(branch_id);
alter table public.notifications enable row level security;
create policy hems_branch_scope on public.notifications as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.units add column branch_id text not null default 'dubai' references public.hems_branches(code);
alter table public.units alter column branch_id set default public.hems_current_branch();
create index hems_branch_units_idx on public.units(branch_id);
alter table public.units enable row level security;
create policy hems_branch_scope on public.units as restrictive for all to authenticated using(branch_id=(select public.hems_current_branch())) with check(branch_id=(select public.hems_current_branch()));
alter table public.matrix_models drop constraint matrix_models_subcategory_id_legacy_local_id_key; alter table public.matrix_models add unique(branch_id,subcategory_id,legacy_local_id);
alter table public.equipment_lists add column branch_transfer_id uuid, add column peer_list_id uuid references public.equipment_lists(id);
alter table public.matrix_manual_orders drop constraint matrix_manual_orders_pkey; alter table public.matrix_manual_orders add primary key(branch_id,subcategory_id);
create view hems_branch_internal.equipment_list_activity with(security_invoker=true) as select * from public.equipment_list_activity where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.equipment_list_activity to authenticated;
create view hems_branch_internal.equipment_list_items with(security_invoker=true) as select * from public.equipment_list_items where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.equipment_list_items to authenticated;
create view hems_branch_internal.equipment_lists with(security_invoker=true) as select * from public.equipment_lists where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.equipment_lists to authenticated;
create view hems_branch_internal.hems_calendar_event_days with(security_invoker=true) as select * from public.hems_calendar_event_days where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.hems_calendar_event_days to authenticated;
create view hems_branch_internal.hems_calendar_events with(security_invoker=true) as select * from public.hems_calendar_events where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.hems_calendar_events to authenticated;
create view hems_branch_internal.hems_calendar_schedule_changes with(security_invoker=true) as select * from public.hems_calendar_schedule_changes where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.hems_calendar_schedule_changes to authenticated;
create view hems_branch_internal.hems_missing_equipment with(security_invoker=true) as select * from public.hems_missing_equipment where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.hems_missing_equipment to authenticated;
create view hems_branch_internal.hems_missing_recoveries with(security_invoker=true) as select * from public.hems_missing_recoveries where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.hems_missing_recoveries to authenticated;
create view hems_branch_internal.hems_offline_sync_receipts with(security_invoker=true) as select * from public.hems_offline_sync_receipts where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.hems_offline_sync_receipts to authenticated;
create view hems_branch_internal.items with(security_invoker=true) as select * from public.items where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.items to authenticated;
create view hems_branch_internal.led_event_reports with(security_invoker=true) as select * from public.led_event_reports where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.led_event_reports to authenticated;
create view hems_branch_internal.led_issue_repairs with(security_invoker=true) as select * from public.led_issue_repairs where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.led_issue_repairs to authenticated;
create view hems_branch_internal.led_maintenance_logs with(security_invoker=true) as select * from public.led_maintenance_logs where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.led_maintenance_logs to authenticated;
create view hems_branch_internal.led_report_summary_changes with(security_invoker=true) as select * from public.led_report_summary_changes where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.led_report_summary_changes to authenticated;
create view hems_branch_internal.maintenance_requests with(security_invoker=true) as select * from public.maintenance_requests where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.maintenance_requests to authenticated;
create view hems_branch_internal.matrix_manual_orders with(security_invoker=true) as select * from public.matrix_manual_orders where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.matrix_manual_orders to authenticated;
create view hems_branch_internal.matrix_models with(security_invoker=true) as select * from public.matrix_models where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.matrix_models to authenticated;
create view hems_branch_internal.matrix_rows with(security_invoker=true) as select * from public.matrix_rows where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.matrix_rows to authenticated;
create view hems_branch_internal.notifications with(security_invoker=true) as select * from public.notifications where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.notifications to authenticated;
create view hems_branch_internal.units with(security_invoker=true) as select * from public.units where branch_id=public.hems_current_branch() with cascaded check option;
grant select,insert,update,delete on hems_branch_internal.units to authenticated;
grant usage on schema hems_branch_internal to authenticated;
insert into hems_branch_internal.original_routines values('approve_and_dispatch_equipment_list(uuid)',pg_get_functiondef(to_regprocedure('public.approve_and_dispatch_equipment_list(uuid)')));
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
 if exists(select 1 from hems_branch_internal.equipment_lists l where l.id=p_list_id and l.list_type='transfer_out' and (l.destination_name in ('KSA','Dubai','Dubai Warehouse') or l.destination_location_id in(select id from public.inventory_locations where code in ('DUBAI','KSA')))) then return public.hems_dispatch_branch_transfer(p_list_id);end if;
  if auth.uid() is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  if not public.is_equipment_list_manager() then
    raise exception 'Only a Warehouse Manager or Admin can approve this list.'
      using errcode = '42501';
  end if;

  select * into v_list
  from hems_branch_internal.equipment_lists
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
  from hems_branch_internal.equipment_list_items
  where list_id = p_list_id;

  if v_item_lines = 0 then
    raise exception 'Add at least one equipment item before approval.';
  end if;

  if exists (
    select inventory_record_type, inventory_record_id
    from hems_branch_internal.equipment_list_items
    where list_id = p_list_id
    group by inventory_record_type, inventory_record_id
    having count(*) > 1
  ) then
    raise exception 'The list contains a duplicated inventory record.';
  end if;

  select nullif(btrim(full_name), '') into v_actor_name
  from public.profiles where id = auth.uid();

  if v_list.list_type::text = 'transfer_in' then
    for v_line in select * from hems_branch_internal.equipment_list_items where list_id=p_list_id order by inventory_record_type,inventory_record_id loop
      if v_line.inventory_record_type::text='item' then
        if coalesce(v_line.metadata->>'custom_item','false')='true' and v_line.requested_quantity>=1 then continue; end if;
        raise exception 'Only custom items may be outside registered KSA stock.' using errcode='23514';
      end if;
      if coalesce(v_line.metadata->>'custom_item','false')='true' then raise exception 'Inventory equipment cannot be marked as custom.' using errcode='23514'; end if;
      v_capacity := public.hems_ksa_capacity(v_line.inventory_record_type::text,v_line.inventory_record_id);
      select coalesce(sum(greatest(0,i.requested_quantity-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)::integer
        into v_active_quantity from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
        where l.list_type::text='transfer_in' and l.status::text in ('draft','pending','active','partially_returned')
        and i.inventory_record_type=v_line.inventory_record_type and i.inventory_record_id=v_line.inventory_record_id and i.id<>v_line.id;
      if v_line.requested_quantity<1 or v_line.requested_quantity>greatest(0,v_capacity-v_active_quantity)
        or (v_line.inventory_record_type::text='unit' and v_line.requested_quantity<>1) then
        raise exception 'KSA quantity changed for %. Review and try again.',v_line.display_name using errcode='23514';
      end if;
    end loop;
    update hems_branch_internal.equipment_list_items set approved_quantity=requested_quantity,updated_at=v_approved_at where list_id=p_list_id;
    if exists (select 1 from hems_branch_internal.equipment_list_items where list_id=p_list_id and inventory_record_type::text<>'item') then
      update hems_branch_internal.equipment_lists set status='active',approved_by=auth.uid(),approved_at=v_approved_at,updated_at=v_approved_at where id=p_list_id;
    else
      update hems_branch_internal.equipment_lists set status='closed',closed_at=v_approved_at,approved_by=auth.uid(),approved_at=v_approved_at,updated_at=v_approved_at where id=p_list_id;
    end if;
    insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
      values(p_list_id,'transfer_in_approved',v_list.reference || ' returning from KSA',auth.uid(),coalesce(v_actor_name,'Warehouse'),jsonb_build_object('approved_quantity',v_requested_quantity));
    return jsonb_build_object('id',p_list_id,'status',(select status from hems_branch_internal.equipment_lists where id=p_list_id),'approved_at',v_approved_at,'approved_by',auth.uid());
  end if;

  -- HEMS_MAINTENANCE_AVAILABLE_V1: use unassigned Maintenance first, then Available.
  -- Conversion happens atomically at approval; In Use/KSA/Total never change.
  if v_list.list_type = 'maintenance' then
    if exists (
      select 1 from hems_branch_internal.equipment_list_items
      where list_id = p_list_id
        and inventory_record_type not in ('unit', 'matrix_model', 'matrix_row')
    ) then
      raise exception 'A maintenance list can contain only registered inventory.';
    end if;

    for v_line in
      select * from hems_branch_internal.equipment_list_items where list_id=p_list_id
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
          update hems_branch_internal.units set status='maintenance' where id=v_line.inventory_record_id;
        elsif v_line.inventory_record_type='matrix_model' then
          update hems_branch_internal.matrix_models set maintenance_qty=coalesce(maintenance_qty,0)+v_from_available
            where id=v_line.inventory_record_id;
        else
          update hems_branch_internal.matrix_rows set maintenance_qty=coalesce(maintenance_qty,0)+v_from_available,
            available_qty=case when item_id is not null then available_qty
              else greatest(0,qty-in_use_qty-in_ksa_qty-maintenance_qty-v_from_available) end
            where id=v_line.inventory_record_id;
        end if;
      end if;
    end loop;

    update hems_branch_internal.equipment_list_items
    set approved_quantity = requested_quantity, updated_at = v_approved_at
    where list_id = p_list_id;

    v_source_summary := case
      when nullif(btrim(v_list.repair_company), '') is not null
        then 'At ' || btrim(v_list.repair_company) || ' for Repair'
      else 'External Repair'
    end;

    for v_line in
      select *
      from hems_branch_internal.equipment_list_items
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

    update hems_branch_internal.equipment_lists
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
    select 1 from hems_branch_internal.equipment_list_items
    where list_id = p_list_id
      and inventory_record_type not in ('unit', 'item', 'matrix_model', 'matrix_row')
  ) then
    raise exception 'This approval step does not support one selected record type.';
  end if;

  -- Own Pending reservation is excluded; physical counters are changed only
  -- by the original dispatch below. Other Pending lists remain protected.
  for v_line in select inventory_record_type::text as kind,inventory_record_id,
      sum(requested_quantity)::bigint as quantity,min(display_name) as name
    from hems_branch_internal.equipment_list_items where list_id=p_list_id and inventory_record_type::text<>'item'
    group by inventory_record_type,inventory_record_id order by inventory_record_type,inventory_record_id
  loop
    perform public.hems_assert_dispatch_reservation(v_line.kind,v_line.inventory_record_id,v_line.quantity,p_list_id,v_line.name);
  end loop;

  for v_line in
    select inventory_record_type, inventory_record_id, metadata,
      sum(requested_quantity)::integer as requested_quantity
    from hems_branch_internal.equipment_list_items
    where list_id = p_list_id
      and inventory_record_type in ('matrix_model', 'matrix_row')
    group by inventory_record_type, inventory_record_id, metadata
  loop
    if v_line.inventory_record_type = 'matrix_model' then
      select
        greatest(0, coalesce(total_qty, 0) - coalesce(maintenance_qty, 0)),
        greatest(0, coalesce(in_use_qty, 0) + coalesce(in_ksa_qty, 0))
      into v_capacity, v_legacy_quantity
      from hems_branch_internal.matrix_models
      where id = v_line.inventory_record_id
      for update;
    elsif coalesce(v_line.metadata ->> 'matrix_source', '') = 'generic' then
      select
        greatest(0, coalesce(total_qty, 0) - coalesce(maintenance_qty, 0)),
        greatest(0, coalesce(in_use_qty, 0) + coalesce(in_ksa_qty, 0))
      into v_capacity, v_legacy_quantity
      from hems_branch_internal.matrix_rows
      where id = v_line.inventory_record_id
      for update;
    else
      select
        greatest(0, coalesce(qty, 0) - coalesce(maintenance_qty, 0)),
        greatest(0, coalesce(in_use_qty, 0) + coalesce(in_ksa_qty, 0))
      into v_capacity, v_legacy_quantity
      from hems_branch_internal.matrix_rows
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
    from hems_branch_internal.equipment_list_items item
    join hems_branch_internal.equipment_lists active_list on active_list.id = item.list_id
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

  update hems_branch_internal.units unit_row
  set status = 'in_use'
  where unit_row.id in (
    select inventory_record_id from hems_branch_internal.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'unit'
  )
    and coalesce(unit_row.status, 'available') = 'available';

  get diagnostics v_updated_units = row_count;
  if v_updated_units <> v_unit_lines then
    raise exception 'One or more selected serial numbers are no longer available. Review the list and try again.';
  end if;

  update hems_branch_internal.equipment_list_items
  set approved_quantity = requested_quantity, updated_at = v_approved_at
  where list_id = p_list_id;

  with dispatched as (
    select inventory_record_id, sum(requested_quantity)::integer quantity
    from hems_branch_internal.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'matrix_model'
    group by inventory_record_id
  )
  update hems_branch_internal.matrix_models model
  set in_use_qty = coalesce(model.in_use_qty, 0) + dispatched.quantity
  from dispatched where model.id = dispatched.inventory_record_id;

  with dispatched as (
    select inventory_record_id, sum(requested_quantity)::integer quantity
    from hems_branch_internal.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'matrix_row'
      and coalesce(metadata ->> 'matrix_source', '') = 'generic'
    group by inventory_record_id
  )
  update hems_branch_internal.matrix_rows matrix_row
  set in_use_qty = coalesce(matrix_row.in_use_qty, 0) + dispatched.quantity
  from dispatched where matrix_row.id = dispatched.inventory_record_id;

  with dispatched as (
    select inventory_record_id, sum(requested_quantity)::integer quantity
    from hems_branch_internal.equipment_list_items
    where list_id = p_list_id and inventory_record_type = 'matrix_row'
      and coalesce(metadata ->> 'matrix_source', '') <> 'generic'
    group by inventory_record_id
  )
  update hems_branch_internal.matrix_rows matrix_row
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

  update hems_branch_internal.equipment_lists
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
$function$
;
insert into hems_branch_internal.original_routines values('can_edit_equipment_list_items(uuid)',pg_get_functiondef(to_regprocedure('public.can_edit_equipment_list_items(uuid)')));
CREATE OR REPLACE FUNCTION public.can_edit_equipment_list_items(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from hems_branch_internal.equipment_lists as l
    where l.id = p_list_id
      and (
        (
          l.created_by = auth.uid()
          and l.status = 'draft'
        )
        or (
          public.is_equipment_list_manager()
          and l.status in ('pending', 'active', 'partially_returned')
        )
      )
  );
$function$
;
insert into hems_branch_internal.original_routines values('can_view_equipment_list(uuid)',pg_get_functiondef(to_regprocedure('public.can_view_equipment_list(uuid)')));
CREATE OR REPLACE FUNCTION public.can_view_equipment_list(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from hems_branch_internal.equipment_lists as l
    where l.id = p_list_id
      and (
        l.created_by = auth.uid()
        or (
          l.status <> 'draft'
          and public.is_equipment_list_manager()
        )
      )
  );
$function$
;
insert into hems_branch_internal.original_routines values('hems_action_notifications()',pg_get_functiondef(to_regprocedure('public.hems_action_notifications()')));
CREATE OR REPLACE FUNCTION public.hems_action_notifications()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  with tasks as (
    select 'approval:' || l.id::text as id,'approval'::text as kind,
      'LIST SUBMITTED - APPROVAL REQUIRED'::text as title,
      l.reference || ' - ' || coalesce(nullif(btrim(p.full_name),''),'A team member') || ' submitted this list' as message,
      '/inventory/lists/' || l.id::text as href,coalesce(l.submitted_at,l.updated_at,l.created_at) as created_at
    from hems_branch_internal.equipment_lists l left join public.profiles p on p.id=l.created_by
    where public.is_equipment_list_manager() is true and l.status='pending'
      and l.list_type::text<>'internal_use' and l.created_by is distinct from auth.uid()
    union all
    select 'testing:' || r.id::text,'testing',
      'RECEIVED - TESTING REQUIRED',
      r.source_reference || ' - ' || r.display_name ||
        case when nullif(btrim(r.serial_number),'') is not null then ' - SN ' || r.serial_number else '' end ||
        ' - ' || (r.received_quantity-r.tested_quantity)::text || ' pcs waiting to be tested',
      '/inventory/lists/' || r.list_id::text,coalesce(r.received_at,r.updated_at,r.created_at)
    from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
    where public.can_complete_maintenance_request(r.department) is true
      and r.source_type='maintenance' and r.status='received' and l.status::text='active'
      and r.received_quantity>r.tested_quantity and r.received_by is distinct from auth.uid()
  )
  select coalesce(jsonb_agg(to_jsonb(page)),'[]'::jsonb) into result
  from (select * from tasks order by created_at desc,id limit 100) page;
  return result;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_add_active_matrix_quantity(uuid,text,uuid,integer,uuid,text,text,jsonb,bigint)',pg_get_functiondef(to_regprocedure('public.hems_add_active_matrix_quantity(uuid,text,uuid,integer,uuid,text,text,jsonb,bigint)')));
CREATE OR REPLACE FUNCTION public.hems_add_active_matrix_quantity(p_list_id uuid, p_record_type text, p_record_id uuid, p_quantity integer, p_parent_id uuid, p_display_name text, p_block_name text, p_metadata jsonb, p_expected_requested bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; line public.equipment_list_items%rowtype;
  record_type public.equipment_list_items.inventory_record_type%type;
  previous_requested integer; previous_approved integer; target_id uuid; result jsonb;
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then
    raise exception 'Only Warehouse Manager or Admin can add dispatched equipment.' using errcode='42501'; end if;
  if p_record_type is null or p_record_type not in ('matrix_model','matrix_row') or p_record_id is null or p_quantity is null or p_quantity<1 then
    raise exception 'Choose registered Matrix equipment and a positive additional quantity.' using errcode='23514'; end if;
  record_type:=p_record_type;
  -- Lock an existing line before its parent, matching Received/Correction.
  select * into line from hems_branch_internal.equipment_list_items where list_id=p_list_id
    and inventory_record_type=record_type and inventory_record_id=p_record_id order by created_at,id limit 1 for update;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id for update;
  if not found or parent.list_type::text not in ('local_event','dry_hire','transfer_out')
    or not (parent.status::text in ('active','partially_returned') or (parent.list_type::text='transfer_out' and parent.status::text='closed')) then
    raise exception 'This list is no longer eligible for additional dispatch. Reopen the list to review its status.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  -- A line may have been added while waiting for the parent lock.
  select * into line from hems_branch_internal.equipment_list_items where list_id=p_list_id
    and inventory_record_type=record_type and inventory_record_id=p_record_id order by created_at,id limit 1 for update;
  if p_record_type='matrix_row' and not exists(select 1 from hems_branch_internal.matrix_rows where id=p_record_id and item_id is not null) then
    raise exception 'Use the LED cabinet picker for this inventory row.' using errcode='23514'; end if;
  -- A stale screen (including a lost success response) must not dispatch twice.
  if p_expected_requested is null or p_expected_requested is distinct from
    (select coalesce(sum(requested_quantity),0)::bigint from hems_branch_internal.equipment_list_items
      where list_id=parent.id and inventory_record_type=record_type and inventory_record_id=p_record_id) then
    raise exception 'This list quantity changed. Refresh the list and review the additional dispatch before trying again.' using errcode='40001'; end if;
  perform public.hems_assert_outgoing_reservation(p_record_type,p_record_id,p_quantity,parent.id,p_display_name);
  previous_requested:=coalesce(line.requested_quantity,0); previous_approved:=coalesce(line.approved_quantity,0);
  if line.id is not null then
    update hems_branch_internal.equipment_list_items set requested_quantity=previous_requested+p_quantity,updated_at=now()
      where id=line.id returning id into target_id;
  else
    if nullif(btrim(p_display_name),'') is null then raise exception 'Equipment name is required.'; end if;
    insert into public.equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,
      display_name,serial_number,block_name,requested_quantity,approved_quantity,metadata)
      values(parent.id,record_type,p_record_id,p_parent_id,btrim(p_display_name),null,p_block_name,p_quantity,0,
        coalesce(p_metadata,'{}'::jsonb) || jsonb_build_object('matrix_source','generic','custom_item',false)) returning id into target_id;
  end if;
  -- The existing addition trigger must perform dispatch and audit atomically.
  select * into line from hems_branch_internal.equipment_list_items where id=target_id;
  if line.approved_quantity is distinct from previous_approved+p_quantity
    or line.requested_quantity is distinct from previous_requested+p_quantity then
    raise exception 'The active dispatch trigger is not configured. No addition was saved.' using errcode='23514'; end if;
  select jsonb_build_object('id',target_id,'requested_quantity',sum(requested_quantity),'approved_quantity',sum(approved_quantity),
    'returned_ok_quantity',sum(coalesce(returned_ok_quantity,0)),'returned_maintenance_quantity',sum(coalesce(returned_maintenance_quantity,0)))
    into result from hems_branch_internal.equipment_list_items where list_id=parent.id and inventory_record_type=record_type and inventory_record_id=p_record_id;
  update hems_branch_internal.equipment_lists set updated_at=now() where id=parent.id;
  return result;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_add_ksa_item(uuid,text,uuid,integer)',pg_get_functiondef(to_regprocedure('public.hems_add_ksa_item(uuid,text,uuid,integer)')));
CREATE OR REPLACE FUNCTION public.hems_add_ksa_item(p_list_id uuid, p_record_type text, p_record_id uuid, p_quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; stock record; existing public.equipment_list_items%rowtype; item_id uuid; area numeric; line_metadata jsonb; new_quantity integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id for no key update;
  if not found or parent.list_type::text <> 'transfer_in' or parent.status::text not in ('draft','pending')
    or not public.hems_can_edit_equipment_list(p_list_id) then raise exception 'Choose your Transfer In draft or a Pending list you can manage.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  perform public.hems_ksa_capacity(p_record_type,p_record_id);
  select * into stock from public.hems_ksa_stock_records() where record_type=p_record_type and record_id=p_record_id;
  if not found or p_quantity is null or p_quantity<1 or p_quantity>stock.selectable_quantity then raise exception 'This KSA quantity is no longer available. Refresh and try again.' using errcode='23514'; end if;
  select * into existing from hems_branch_internal.equipment_list_items where list_id=p_list_id and inventory_record_type::text=p_record_type and inventory_record_id=p_record_id for update;
  if found then
    if p_record_type='unit' then raise exception 'This serial number is already selected.'; end if;
    new_quantity:=existing.requested_quantity+p_quantity;
    line_metadata:=existing.metadata;
    area:=coalesce((stock.metadata->>'cabinet_area_sqm')::numeric,0);
    if area>0 then line_metadata:=coalesce(line_metadata,'{}'::jsonb) || jsonb_build_object('requested_sqm',new_quantity*area,'actual_sqm',new_quantity*area,'cabinet_area_sqm',area); end if;
    update hems_branch_internal.equipment_list_items set requested_quantity=new_quantity,metadata=line_metadata,updated_at=now() where id=existing.id returning id into item_id;
  else
    line_metadata:=stock.metadata;
    area:=coalesce((stock.metadata->>'cabinet_area_sqm')::numeric,0);
    if area>0 then line_metadata:=line_metadata || jsonb_build_object('requested_sqm',p_quantity*area,'actual_sqm',p_quantity*area); end if;
    insert into public.equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,serial_number,block_name,requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity,metadata)
      values(p_list_id,(jsonb_populate_record(null::public.equipment_list_items,jsonb_build_object('inventory_record_type',p_record_type))).inventory_record_type,p_record_id,stock.parent_record_id,stock.display_name,stock.serial_number,stock.block_name,p_quantity,0,0,0,line_metadata) returning id into item_id;
  end if;
  return jsonb_build_object('id',item_id,'list_id',p_list_id);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_add_ksa_units(uuid,uuid,uuid[])',pg_get_functiondef(to_regprocedure('public.hems_add_ksa_units(uuid,uuid,uuid[])')));
CREATE OR REPLACE FUNCTION public.hems_add_ksa_units(p_list_id uuid, p_item_id uuid, p_unit_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; valid_count integer; added_count integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id for no key update;
  if not found or parent.list_type::text<>'transfer_in' or parent.status::text not in ('draft','pending')
    or not public.hems_can_edit_equipment_list(p_list_id) then raise exception 'Choose an editable Transfer In draft.' using errcode='42501'; end if;
  if p_unit_ids is null or cardinality(p_unit_ids)<1 or cardinality(p_unit_ids)>1000 or array_position(p_unit_ids,null) is not null
    or (select count(distinct id) from unnest(p_unit_ids) as targets(id))<>cardinality(p_unit_ids) then
    raise exception 'Choose between 1 and 1000 distinct serial units.' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  perform 1 from hems_branch_internal.units where id=any(p_unit_ids) order by id for update;
  select count(*) into valid_count from hems_branch_internal.units where id=any(p_unit_ids) and item_id=p_item_id and status::text='in_ksa';
  if valid_count<>cardinality(p_unit_ids) then raise exception 'One selected serial is no longer in KSA. Refresh the serial list.' using errcode='40001'; end if;
  if exists (select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
    where i.inventory_record_type::text='unit' and i.inventory_record_id=any(p_unit_ids) and l.list_type::text='transfer_in'
      and l.status::text in ('draft','pending','active','partially_returned')
      and i.requested_quantity>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then
    raise exception 'One selected serial is already reserved for return. Refresh the serial list.' using errcode='23514';
  end if;
  insert into public.equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,serial_number,
    requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity,metadata)
    select p_list_id,'unit',u.id,item.id,item.name,nullif(btrim(u.serial),''),1,0,0,0,
      jsonb_strip_nulls(jsonb_build_object('category',category.slug,'subcategory',subcategory.slug,'item_id',item.id,'item_name',item.name,
        'unit_no',u.unit_no,'fixture_type',item.fixture_type,'photo_url',item.photo_url,'transfer_source','ksa'))
    from hems_branch_internal.units u join hems_branch_internal.items item on item.id=u.item_id
      join public.subcategories subcategory on subcategory.id=item.subcategory_id join public.categories category on category.id=subcategory.category_id
    where u.id=any(p_unit_ids) and u.item_id=p_item_id and u.status::text='in_ksa';
  get diagnostics added_count=row_count;
  if added_count<>cardinality(p_unit_ids) then raise exception 'The equipment model changed. Refresh before adding.' using errcode='40001'; end if;
  return jsonb_build_object('list_id',p_list_id,'added_quantity',added_count);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_archive_transfer_out(uuid)',pg_get_functiondef(to_regprocedure('public.hems_archive_transfer_out(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_archive_transfer_out(p_list_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; line public.equipment_list_items%rowtype;
  required integer; delta integer; changed integer; ksa boolean;
begin
 if exists(select 1 from hems_branch_internal.equipment_lists where id=p_list_id and branch_transfer_id is not null) then raise exception 'Receive this shipment in the destination branch.';end if;
  if auth.uid() is null or not public.is_equipment_list_manager() then raise exception 'Only Warehouse or Admin can sync dispatched transfers.' using errcode = '42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id = p_list_id for no key update;
  if not found or parent.list_type::text <> 'transfer_out' or parent.status::text not in ('active','partially_returned','closed') then raise exception 'Choose a dispatched Transfer Out.' using errcode = '42501'; end if;
  if parent.status::text = 'closed' then return jsonb_build_object('status','closed','id',p_list_id); end if;
  perform pg_catalog.pg_advisory_xact_lock(742193, 1);
  ksa := coalesce(parent.destination_name,'') ~* '\m(ksa|saudi|riyadh|jeddah|dammam)\M';
  for line in select * from hems_branch_internal.equipment_list_items where list_id = p_list_id order by inventory_record_type,inventory_record_id for update loop
    if line.inventory_record_type::text = 'item' or coalesce(line.metadata->>'custom_item','false') = 'true' then continue; end if;
    required := greatest(0,line.approved_quantity-coalesce(line.returned_ok_quantity,0)-coalesce(line.returned_maintenance_quantity,0));
    delta := greatest(0, required-coalesce(line.transfer_received_quantity,0));
    if ksa and delta > 0 then
      if line.inventory_record_type::text = 'unit' then
        if required <> 1 or exists (select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
          where i.inventory_record_type::text='unit' and i.inventory_record_id=line.inventory_record_id and i.list_id<>p_list_id
          and l.status::text in ('active','partially_returned') and l.list_type::text <> 'transfer_in'
          and i.approved_quantity > coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then
          raise exception 'Review overlapping active serial % before syncing.',line.serial_number using errcode='23514';
        end if;
        update hems_branch_internal.units set status='in_ksa' where id=line.inventory_record_id and status::text in ('in_use','in_ksa');
      elsif line.inventory_record_type::text='matrix_model' then
        update hems_branch_internal.matrix_models set in_use_qty=coalesce(in_use_qty,0)-delta,in_ksa_qty=coalesce(in_ksa_qty,0)+delta
          where id=line.inventory_record_id and coalesce(in_use_qty,0)>=delta;
      elsif line.inventory_record_type::text='matrix_row' then
        update hems_branch_internal.matrix_rows set in_use_qty=coalesce(in_use_qty,0)-delta,in_ksa_qty=coalesce(in_ksa_qty,0)+delta
          where id=line.inventory_record_id and coalesce(in_use_qty,0)>=delta;
      else raise exception 'Unsupported stock type.' using errcode='23514'; end if;
      get diagnostics changed=row_count;
      if changed<>1 then raise exception 'Stock changed for %. Review this delivery note before syncing.',line.display_name using errcode='40001'; end if;
    end if;
    update hems_branch_internal.equipment_list_items set transfer_received_quantity=required,transfer_received_at=now(),transfer_received_by=auth.uid() where id=line.id;
  end loop;
  update hems_branch_internal.equipment_lists set status='closed',closed_at=now(),updated_at=now() where id=p_list_id;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(p_list_id,'transfer_archived',parent.reference || ' saved as delivery note',auth.uid(),coalesce((select full_name from public.profiles where id=auth.uid()),'Warehouse'),jsonb_build_object('destination',parent.destination_name,'ksa',ksa));
  return jsonb_build_object('id',p_list_id,'status','closed');
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_assert_dispatch_reservation(text,uuid,bigint,uuid,text)',pg_get_functiondef(to_regprocedure('public.hems_assert_dispatch_reservation(text,uuid,bigint,uuid,text)')));
CREATE OR REPLACE FUNCTION public.hems_assert_dispatch_reservation(p_type text, p_record_id uuid, p_quantity bigint, p_list_id uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb;
begin
  select to_jsonb(l) into target from hems_branch_internal.equipment_lists l where id=p_list_id;
  if target is null then raise exception 'Equipment list not found.' using errcode='23514'; end if;
  perform public.hems_assert_outgoing_window(p_type,p_record_id,p_quantity,p_list_id,p_name,
    public.hems_reservation_target_period(jsonb_set(target,'{status}','"active"'::jsonb),true));
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_assert_outgoing_reservation(text,uuid,bigint,uuid,text)',pg_get_functiondef(to_regprocedure('public.hems_assert_outgoing_reservation(text,uuid,bigint,uuid,text)')));
CREATE OR REPLACE FUNCTION public.hems_assert_outgoing_reservation(p_type text, p_record_id uuid, p_quantity bigint, p_exclude_list uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; span daterange:=daterange(null,null,'[]');
begin
  if p_exclude_list is not null then
    select to_jsonb(l) into target from hems_branch_internal.equipment_lists l where id=p_exclude_list;
    if target is null then raise exception 'Equipment list not found.' using errcode='23514'; end if;
    span:=public.hems_reservation_target_period(target,true);
  end if;
  perform public.hems_assert_planned_outgoing_window(p_type,p_record_id,p_quantity,p_exclude_list,p_name,span);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_assert_outgoing_window(text,uuid,bigint,uuid,text,daterange)',pg_get_functiondef(to_regprocedure('public.hems_assert_outgoing_window(text,uuid,bigint,uuid,text,daterange)')));
CREATE OR REPLACE FUNCTION public.hems_assert_outgoing_window(p_type text, p_record_id uuid, p_quantity bigint, p_exclude_list uuid, p_name text, p_period daterange)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare free bigint; reserved bigint; usable bigint; label text;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Reservation changes require Read Committed isolation. Retry through the app.' using errcode='40001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  free:=public.hems_outgoing_free_quantity(p_type,p_record_id);
  select quantity into reserved from public.hems_pending_window_totals(p_period,p_exclude_list,p_type,p_record_id)
    where record_type=p_type and record_id=p_record_id;
  reserved:=coalesce(reserved,0); usable:=greatest(0,free-reserved); label:=coalesce(p_name,p_record_id::text);
  if p_type='unit' then
    select label || ' · ID ' || coalesce(u.unit_no::text,u.id::text)
      || case when nullif(btrim(u.serial),'') is null then '' else ' · Serial ' || u.serial end
      into label from hems_branch_internal.units u where u.id=p_record_id;
  end if;
  if p_quantity is null or p_quantity<1 or p_quantity>usable or (p_type='unit' and p_quantity<>1) then
    raise exception 'Only % available for %. Requested: %. Reserved in overlapping Pending lists: %.',usable,coalesce(label,p_name,p_record_id::text),p_quantity,reserved
      using errcode='23514',detail=jsonb_build_object('record_type',p_type,'record_id',p_record_id,
        'available',usable,'requested',p_quantity,'reserved',reserved,'period',p_period::text)::text;
  end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_assert_planned_outgoing_window(text,uuid,bigint,uuid,text,daterange)',pg_get_functiondef(to_regprocedure('public.hems_assert_planned_outgoing_window(text,uuid,bigint,uuid,text,daterange)')));
CREATE OR REPLACE FUNCTION public.hems_assert_planned_outgoing_window(p_type text, p_record_id uuid, p_quantity bigint, p_exclude_list uuid, p_name text, p_period daterange)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; free bigint; capacity bigint; label text:=coalesce(p_name,p_record_id::text);
begin
  select to_jsonb(l) into target from hems_branch_internal.equipment_lists l where id=p_exclude_list;
  if target is null or target->>'list_type' not in ('local_event','dry_hire')
    or target->>'status' not in ('draft','pending') then
    perform public.hems_assert_outgoing_window(p_type,p_record_id,p_quantity,p_exclude_list,p_name,p_period);
    return;
  end if;
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Reservation changes require Read Committed isolation. Retry through the app.' using errcode='40001';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  -- Locks/validates the stock row without changing it. Unknown in-use stock
  -- without an Active allocation remains unavailable, never forecast as free.
  free:=public.hems_outgoing_free_quantity(p_type,p_record_id);
  select s.available into capacity from public.hems_planning_stock(p_period,p_exclude_list,p_type,p_record_id) s;
  if capacity is null then
    select greatest(0,free-coalesce((select quantity from public.hems_pending_window_totals(
      p_period,p_exclude_list,p_type,p_record_id)),0)) into capacity;
  end if;
  if p_type='unit' then
    select label || ' · ID ' || coalesce(u.unit_no::text,u.id::text)
      || case when nullif(btrim(u.serial),'') is null then '' else ' · Serial ' || u.serial end
      into label from hems_branch_internal.units u where u.id=p_record_id;
  end if;
  if p_quantity is null or p_quantity<1 or p_quantity>capacity or (p_type='unit' and p_quantity<>1) then
    raise exception 'Only % unit(s) are available for % on these dates. Requested: %.',capacity,label,p_quantity using errcode='23514';
  end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_assert_serialization_unlinked(uuid,uuid[])',pg_get_functiondef(to_regprocedure('public.hems_assert_serialization_unlinked(uuid,uuid[])')));
CREATE OR REPLACE FUNCTION public.hems_assert_serialization_unlinked(p_record uuid, p_units uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare conflict text;
begin
  select l.reference into conflict from hems_branch_internal.equipment_list_items i
    join hems_branch_internal.equipment_lists l on l.id=i.list_id
    where l.status::text in ('draft','pending','active','partially_returned')
      and ((i.inventory_record_type::text='unit' and (i.parent_record_id=p_record or i.inventory_record_id=any(p_units)))
        or (i.inventory_record_type::text='matrix_model' and i.inventory_record_id=p_record)
        or (i.inventory_record_type::text='item' and i.inventory_record_id=p_record))
    order by l.created_at limit 1;
  if found then raise exception 'This item is linked to open list %. Finish/receive or remove its draft selection before changing serialization or stock.',conflict using errcode='23514'; end if;
  if exists(select 1 from hems_branch_internal.maintenance_requests r where
      (r.parent_record_id=p_record or r.inventory_record_id=p_record or r.inventory_record_id=any(p_units))
      and coalesce(r.status::text,'') not in ('reported','resolved')) then
    raise exception 'This item has an open repair/testing request. Finish that workflow first.' using errcode='23514';
  end if;
  -- Even recovered Missing history must keep its physical inventory references.
  if exists(select 1 from hems_branch_internal.hems_missing_equipment m where
      m.inventory_record_id=p_record or m.inventory_record_id=any(p_units)) then
    raise exception 'This item has Missing history. Keep its existing inventory records.' using errcode='23514';
  end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_calendar_dry_hire_lists(date,date,integer,integer)',pg_get_functiondef(to_regprocedure('public.hems_calendar_dry_hire_lists(date,date,integer,integer)')));
CREATE OR REPLACE FUNCTION public.hems_calendar_dry_hire_lists(p_start_date date, p_end_date date, p_offset integer DEFAULT 0, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, reference text, list_type text, status text, event_name text, venue text, client_company text, setup_date date, dismantling_date date, pickup_date date, return_date date, created_by_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid()
    and p.role::text in ('admin','warehouse_manager','head','viewer','project_manager')) then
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
insert into hems_branch_internal.original_routines values('hems_calendar_event_schedule(uuid)',pg_get_functiondef(to_regprocedure('public.hems_calendar_event_schedule(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_calendar_event_schedule(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('event',to_jsonb(e),'can_edit',public.hems_can_edit_calendar_event(e.id),
    'days',coalesce((select jsonb_agg(jsonb_build_object('phase',d.phase,'date',d.event_date,'start_time',d.start_time,'end_time',d.end_time,'end_next_day',d.end_next_day)
      order by d.event_date,case d.phase when 'setup' then 1 when 'rehearsal' then 2 when 'show' then 3 when 'dismantling' then 4 when 'collection' then 5 else 6 end)
      from hems_branch_internal.hems_calendar_event_days d where d.event_id=e.id),'[]'::jsonb))
  from hems_branch_internal.hems_calendar_events e where e.id=p_event_id and auth.uid() is not null;
$function$
;
insert into hems_branch_internal.original_routines values('hems_can_edit_calendar_event(uuid)',pg_get_functiondef(to_regprocedure('public.hems_can_edit_calendar_event(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_can_edit_calendar_event(p_event_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.hems_calendar_write_allowed() and exists(select 1 from hems_branch_internal.hems_calendar_events where id=p_event_id);
$function$
;
insert into hems_branch_internal.original_routines values('hems_can_edit_equipment_list(uuid)',pg_get_functiondef(to_regprocedure('public.hems_can_edit_equipment_list(uuid)')));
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
          or public.hems_current_user_role() in ('admin', 'warehouse_manager', 'head')))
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
insert into hems_branch_internal.original_routines values('hems_can_edit_list_item(uuid,jsonb)',pg_get_functiondef(to_regprocedure('public.hems_can_edit_list_item(uuid,jsonb)')));
CREATE OR REPLACE FUNCTION public.hems_can_edit_list_item(p_list_id uuid, p_metadata jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.hems_can_edit_equipment_list(p_list_id)
    and exists (
      select 1
      from hems_branch_internal.equipment_lists l
      where l.id = p_list_id
        and (
          l.list_type::text <> 'maintenance'
          or public.is_equipment_list_manager()
          or (
            public.hems_current_user_role() = 'head'
            and l.status::text = 'draft'
            and l.created_by = auth.uid()
            and public.hems_inventory_department(
              p_metadata ->> 'category',
              p_metadata ->> 'subcategory'
            ) = public.hems_current_user_department()
          )
        )
    );
$function$
;
insert into hems_branch_internal.original_routines values('hems_can_view_equipment_list(uuid)',pg_get_functiondef(to_regprocedure('public.hems_can_view_equipment_list(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_can_view_equipment_list(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists (
    select 1 from hems_branch_internal.equipment_lists l where l.id = p_list_id and (
      l.list_type::text = 'internal_use'
      or (l.status::text = 'draft' and (
        l.created_by = auth.uid()
        or (l.list_type::text in ('dry_hire', 'local_event', 'transfer_out')
          and l.shared_with @> array[auth.uid()])
      ))
      or (l.status::text = 'pending' and (
        l.created_by = auth.uid() or public.is_equipment_list_manager()))
      or l.status::text in ('active', 'partially_returned', 'closed')
      or (l.status::text = 'cancelled' and (
        l.created_by = auth.uid() or public.is_equipment_list_manager()))
    )
  );
$function$
;
insert into hems_branch_internal.original_routines values('hems_cancel_pending_list(uuid)',pg_get_functiondef(to_regprocedure('public.hems_cancel_pending_list(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_cancel_pending_list(p_list_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  parent public.equipment_lists%rowtype;
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then
    raise exception 'Only Warehouse or Admin can cancel a submitted list.'
      using errcode = '42501';
  end if;

  -- Same parent lock as approval and item edits: cancellation and dispatch
  -- cannot change the same list concurrently.
  select * into parent from hems_branch_internal.equipment_lists
    where id = p_list_id for update;
  if not found then
    return jsonb_build_object('id', p_list_id, 'status', 'deleted');
  end if;

  if parent.list_type::text = 'internal_use' then
    raise exception 'Submitted list not found.' using errcode = '42501';
  end if;
  if parent.status::text is distinct from 'pending'
    or parent.approved_at is not null
    or exists (
      select 1 from hems_branch_internal.equipment_list_items
      where list_id = p_list_id and coalesce(approved_quantity, 0) > 0
    ) then
    raise exception 'Only a Pending list can be cancelled. Approved equipment must follow its receipt or return workflow.'
      using errcode = '42501';
  end if;

  -- IMPORTANT: delete the lines WHILE their Pending parent still exists.
  -- Deleting the parent first makes the cascading DELETE reach the dispatch
  -- guard without a parent row, causing its missing-parent NULL check to
  -- reject this legitimate cancellation as dispatched equipment.
  -- All existing item guards stay installed and can check the real status.
  delete from hems_branch_internal.equipment_list_items where list_id = p_list_id;
  delete from hems_branch_internal.equipment_list_activity where list_id = p_list_id;
  delete from hems_branch_internal.equipment_lists where id = p_list_id;

  -- No cancelled/archive record is kept. Existing dependent-row foreign keys
  -- keep their normal cascade behavior. An error rolls back the whole call.
  return jsonb_build_object('id', p_list_id, 'status', 'deleted');
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_capture_led_report_repair_scope()',pg_get_functiondef(to_regprocedure('public.hems_capture_led_report_repair_scope()')));
CREATE OR REPLACE FUNCTION public.hems_capture_led_report_repair_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op='UPDATE' then
    if new.prior_external_repair_ids is distinct from old.prior_external_repair_ids then
      raise exception 'The report external-repair snapshot is immutable.' using errcode='42501';
    end if;
  else
    new.prior_external_repair_ids:='{}'::uuid[];
    if new.is_report_summary and new.event_report_id is not null then
      select coalesce(array_agg(r.id order by r.id),'{}'::uuid[]) into new.prior_external_repair_ids
      from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
      where r.inventory_record_type='matrix_row' and r.inventory_record_id=new.matrix_row_id
        and r.source_type='maintenance' and r.status in ('sent','received')
        and r.quantity>r.tested_quantity and l.list_type='maintenance' and l.status='active';
    end if;
  end if;
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_check_dry_hire_header_dates(jsonb)',pg_get_functiondef(to_regprocedure('public.hems_check_dry_hire_header_dates(jsonb)')));
CREATE OR REPLACE FUNCTION public.hems_check_dry_hire_header_dates(p_list jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare span daterange; line record; free bigint; reserved bigint; target_list_id uuid:=(p_list->>'id')::uuid;
begin
  if p_list->>'list_type' is distinct from 'dry_hire' then raise exception 'Choose a Dry Hire list.' using errcode='23514'; end if;
  span:=public.hems_reservation_target_period(p_list,true);
  if p_list->>'status' not in ('active','partially_returned') then return; end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Retry through the app using Read Committed isolation.' using errcode='40001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  for line in select i.inventory_record_type::text as kind,i.inventory_record_id,min(i.display_name) as name
    from hems_branch_internal.equipment_list_items i where i.list_id=target_list_id and i.inventory_record_type::text<>'item'
      and coalesce(i.approved_quantity,0)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)
    group by i.inventory_record_type,i.inventory_record_id order by i.inventory_record_type,i.inventory_record_id
  loop
    -- Own dispatched equipment is ALREADY deducted from physical free stock.
    -- Other overlapping Pending demand must fit the remaining physical stock.
    free:=public.hems_outgoing_free_quantity(line.kind,line.inventory_record_id);
    select t.quantity into reserved from public.hems_pending_window_totals(span,target_list_id,line.kind,line.inventory_record_id) t;
    if coalesce(reserved,0)>free then
      raise exception 'These dates conflict with another Pending reservation for %. Only % free; % reserved in the new period.',line.name,free,reserved using errcode='23514';
    end if;
  end loop;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_check_local_event_header_dates(jsonb)',pg_get_functiondef(to_regprocedure('public.hems_check_local_event_header_dates(jsonb)')));
CREATE OR REPLACE FUNCTION public.hems_check_local_event_header_dates(p_list jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare span daterange; line record; free bigint; reserved bigint; target_list_id uuid:=(p_list->>'id')::uuid;
begin
  if p_list->>'list_type' is distinct from 'local_event' then raise exception 'Choose a Local Event list.' using errcode='23514'; end if;
  span:=public.hems_reservation_target_period(p_list,true);
  if p_list->>'status' not in ('active','partially_returned') then return; end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Retry using Read Committed isolation.' using errcode='40001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  for line in select i.inventory_record_type::text as kind,i.inventory_record_id,min(i.display_name) as name
    from hems_branch_internal.equipment_list_items i where i.list_id=target_list_id and i.inventory_record_type::text<>'item'
      and coalesce(i.approved_quantity,0)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)
    group by i.inventory_record_type,i.inventory_record_id order by i.inventory_record_type,i.inventory_record_id
  loop
    free:=public.hems_outgoing_free_quantity(line.kind,line.inventory_record_id);
    select t.quantity into reserved from public.hems_pending_window_totals(span,target_list_id,line.kind,line.inventory_record_id) t;
    if coalesce(reserved,0)>free then
      raise exception 'These dates conflict with another Pending reservation for %. Only % free; % reserved in the new period.',line.name,free,reserved using errcode='23514';
    end if;
  end loop;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_check_maintenance_line(uuid,text,uuid,uuid,jsonb,bigint)',pg_get_functiondef(to_regprocedure('public.hems_check_maintenance_line(uuid,text,uuid,uuid,jsonb,bigint)')));
CREATE OR REPLACE FUNCTION public.hems_check_maintenance_line(p_list_id uuid, p_type text, p_id uuid, p_parent uuid, p_metadata jsonb, p_quantity bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare stock jsonb; capacity bigint; actual_parent uuid;
begin
  if auth.uid() is null or public.hems_can_edit_list_item(p_list_id,p_metadata) is not true then
    raise exception 'You cannot edit this Maintenance list item.' using errcode='42501'; end if;
  if p_quantity is null or p_quantity<1 or p_type is null or p_type not in ('unit','matrix_model','matrix_row')
    or coalesce(p_metadata->>'custom_item','false')='true' or (p_type='unit' and p_quantity<>1) then
    raise exception 'Use a positive whole quantity of registered maintenance stock.' using errcode='23514'; end if;
  perform public.hems_lock_maintenance_stock(p_type,p_id);
  if p_type='unit' then
    select to_jsonb(u),u.item_id into stock,actual_parent from hems_branch_internal.units u where id=p_id;
  elsif p_type='matrix_row' then
    select to_jsonb(r),coalesce(r.item_id,r.model_id) into stock,actual_parent from hems_branch_internal.matrix_rows r where id=p_id;
    if (nullif(stock->>'item_id','') is not null) is distinct from (coalesce(p_metadata->>'matrix_source','')='generic') then
      raise exception 'Inventory source changed. Reopen the item and try again.' using errcode='23514'; end if;
  else
    select to_jsonb(m) into stock from hems_branch_internal.matrix_models m where id=p_id;
  end if;
  if p_parent is not null and actual_parent is not null and p_parent<>actual_parent then
    raise exception 'Inventory identity changed. Reopen the item and try again.' using errcode='23514'; end if;
  select s.selectable_quantity into capacity from public.hems_maintenance_stock_rows(p_list_id,p_type,p_id,null) s;
  if capacity is null or p_quantity>capacity then
    raise exception 'Only % unit(s) can be sent for repair. Review available stock, bookings and active repairs. Requested: %.',
      coalesce(capacity,0),p_quantity using errcode='23514'; end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_clear_unsubmitted_lines_before_delete()',pg_get_functiondef(to_regprocedure('public.hems_clear_unsubmitted_lines_before_delete()')));
CREATE OR REPLACE FUNCTION public.hems_clear_unsubmitted_lines_before_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if old.status::text in ('draft','pending') then
    -- Refuse corrupt/stale statuses that still carry dispatch/receipt history.
    if nullif(to_jsonb(old)->>'approved_at','') is not null
      or exists (
        select 1 from hems_branch_internal.equipment_list_items i where i.list_id=old.id
          and (coalesce(i.approved_quantity,0)>0
            or coalesce(i.returned_ok_quantity,0)>0
            or coalesce(i.returned_maintenance_quantity,0)>0
            or coalesce(i.transfer_received_quantity,0)>0
            or coalesce(i.missing_quantity,0)>0)
      ) then
      raise exception 'This list has dispatch or receipt history. Refresh and review it before deleting.' using errcode='23514';
    end if;
    delete from hems_branch_internal.equipment_list_items where list_id=old.id;
  end if;
  -- Active/closed lists still reach the original protection unchanged.
  return old;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_correct_received_ok_quantity(uuid,integer,integer,integer,integer,text)',pg_get_functiondef(to_regprocedure('public.hems_correct_received_ok_quantity(uuid,integer,integer,integer,integer,text)')));
CREATE OR REPLACE FUNCTION public.hems_correct_received_ok_quantity(p_list_item_id uuid, p_expected_ok integer, p_expected_maintenance integer, p_expected_approved integer, p_corrected_ok integer, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare line public.equipment_list_items%rowtype; parent public.equipment_lists%rowtype;
  delta integer; active_qty bigint; occupied bigint; new_status public.equipment_lists.status%type;
  list_remaining bigint; list_received bigint; generic_row boolean; stock_parent uuid;
  actor text; reason text:=btrim(coalesce(p_reason,'')); at_time timestamptz:=now();
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then
    raise exception 'Only Warehouse Manager or Admin can correct Received quantities.' using errcode='42501';
  end if;
  if length(reason)<5 or length(reason)>1000 then
    raise exception 'Enter a correction reason (5 to 1000 characters).' using errcode='23514';
  end if;
  -- Same line -> parent order as the supplied receive function.
  select * into line from hems_branch_internal.equipment_list_items where id=p_list_item_id for update;
  if not found then raise exception 'List item not found.' using errcode='P0002'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=line.list_id for update;
  if not found or parent.list_type::text not in ('local_event','dry_hire')
    or parent.status::text not in ('active','partially_returned') then
    raise exception 'Correct Received is available only for active Local Event or Dry Hire lists.' using errcode='23514';
  end if;
  if line.inventory_record_type::text not in ('unit','matrix_model','matrix_row')
    or coalesce(line.metadata->>'custom_item','false')='true' then
    raise exception 'Only registered dispatched equipment can be corrected here.' using errcode='23514';
  end if;
  if p_expected_ok is distinct from line.returned_ok_quantity
    or p_expected_maintenance is distinct from line.returned_maintenance_quantity
    or p_expected_approved is distinct from line.approved_quantity then
    raise exception 'This receipt changed while the correction was open. Refresh the list and review it again.' using errcode='40001';
  end if;
  if p_corrected_ok is null or p_corrected_ok<0 or p_corrected_ok>=coalesce(line.returned_ok_quantity,0)
    or coalesce(line.returned_ok_quantity,0)+coalesce(line.returned_maintenance_quantity,0)>coalesce(line.approved_quantity,0) then
    raise exception 'Enter a lower Received OK total. Use Received for additional equipment that actually returned.' using errcode='23514';
  end if;
  delta:=line.returned_ok_quantity-p_corrected_ok;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  -- Requires enough still-Available, unreserved stock to undo this false receipt.
  perform public.hems_assert_outgoing_reservation(line.inventory_record_type::text,line.inventory_record_id,delta,parent.id,line.display_name);

  if line.inventory_record_type::text='unit' then
    if line.approved_quantity<>1 or line.returned_ok_quantity<>1 or delta<>1 or coalesce(line.returned_maintenance_quantity,0)<>0 then
      raise exception 'Review this serialized receipt before correcting it.' using errcode='23514';
    end if;
    update hems_branch_internal.units set status='in_use' where id=line.inventory_record_id and coalesce(status::text,'available')='available';
    if not found then raise exception 'This serial is no longer Available.' using errcode='23514'; end if;
  else
    select coalesce(sum(greatest(0,(case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
      -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)
      into active_qty from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type=line.inventory_record_type and i.inventory_record_id=line.inventory_record_id
        and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in');
    if line.inventory_record_type::text='matrix_model' then
      select coalesce(in_use_qty,0) into occupied from hems_branch_internal.matrix_models where id=line.inventory_record_id for update;
    else
      select coalesce(in_use_qty,0),item_id into occupied,stock_parent
        from hems_branch_internal.matrix_rows where id=line.inventory_record_id for update;
      generic_row:=stock_parent is not null;
      if generic_row is distinct from (coalesce(line.metadata->>'matrix_source','')='generic') then
        raise exception 'The inventory source does not match this receipt. Review the item first.' using errcode='23514';
      end if;
    end if;
    if occupied is null or occupied<active_qty then
      raise exception 'Stock counters do not match active movements. Review stock before correcting this receipt.' using errcode='23514';
    end if;
    if line.inventory_record_type::text='matrix_model' then
      update hems_branch_internal.matrix_models set in_use_qty=coalesce(in_use_qty,0)+delta where id=line.inventory_record_id;
    else
      update hems_branch_internal.matrix_rows set in_use_qty=coalesce(in_use_qty,0)+delta where id=line.inventory_record_id;
      if not generic_row then
        update hems_branch_internal.matrix_rows set available_qty=greatest(0,coalesce(qty,0)-coalesce(maintenance_qty,0)
          -coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)) where id=line.inventory_record_id;
      end if;
    end if;
  end if;
  -- Requested/Approved quantities and every Maintenance receipt stay unchanged.
  update hems_branch_internal.equipment_list_items set returned_ok_quantity=p_corrected_ok,updated_at=at_time where id=line.id;
  select coalesce(sum(greatest(0,approved_quantity-coalesce(returned_ok_quantity,0)-coalesce(returned_maintenance_quantity,0)-missing_quantity)),0),
    coalesce(sum(coalesce(returned_ok_quantity,0)+coalesce(returned_maintenance_quantity,0)),0)
    into list_remaining,list_received from hems_branch_internal.equipment_list_items where list_id=parent.id;
  if list_remaining<1 then raise exception 'The corrected list must still have equipment outside.' using errcode='23514'; end if;
  new_status:=case when list_received>0 then 'partially_returned' else 'active' end;
  update hems_branch_internal.equipment_lists set status=new_status,closed_at=null,updated_at=at_time where id=parent.id;
  select nullif(btrim(full_name),'') into actor from public.profiles where id=auth.uid();
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'received_quantity_corrected',line.display_name || ' Received OK corrected from ' || line.returned_ok_quantity || ' to ' || p_corrected_ok,
      auth.uid(),coalesce(actor,'Warehouse Manager'),jsonb_build_object('list_item_id',line.id,'inventory_record_id',line.inventory_record_id,
        'old_returned_ok_quantity',line.returned_ok_quantity,'new_returned_ok_quantity',p_corrected_ok,
        'returned_maintenance_quantity_unchanged',line.returned_maintenance_quantity,'reinstated_outside_quantity',delta,
        'sent_quantity',line.approved_quantity,'remaining_line_quantity',line.approved_quantity-p_corrected_ok-coalesce(line.returned_maintenance_quantity,0)-line.missing_quantity,'reason',reason));
  return jsonb_build_object('list_id',parent.id,'list_item_id',line.id,'list_status',new_status,
    'received_ok',p_corrected_ok,'reinstated',delta,'outside',line.approved_quantity-p_corrected_ok-coalesce(line.returned_maintenance_quantity,0)-line.missing_quantity);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text)',pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event_details(uuid,text,text,text,text,jsonb,text,text)')));
CREATE OR REPLACE FUNCTION public.hems_create_calendar_event_details(p_request_id uuid, p_title text, p_venue text, p_note text, p_event_type text, p_days jsonb, p_client_name text, p_location_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and role::text in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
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
insert into hems_branch_internal.original_routines values('hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb)',pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event_schedule(uuid,text,text,text,text,jsonb)')));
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
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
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
insert into hems_branch_internal.original_routines values('hems_create_calendar_event(uuid,text,text,date,date,text)',pg_get_functiondef(to_regprocedure('public.hems_create_calendar_event(uuid,text,text,date,date,text)')));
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
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then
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
insert into hems_branch_internal.original_routines values('hems_create_led_event_report(uuid,uuid,date)',pg_get_functiondef(to_regprocedure('public.hems_create_led_event_report(uuid,uuid,date)')));
CREATE OR REPLACE FUNCTION public.hems_create_led_event_report(p_row_id uuid, p_list_id uuid, p_testing_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare source record; saved public.led_event_reports%rowtype;
begin
  if auth.uid() is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can create LED reports.' using errcode='42501';
  end if;
  if p_testing_date is null then raise exception 'Choose a testing date.' using errcode='23514'; end if;
  select * into source from public.hems_led_event_options(p_row_id) candidate where candidate.id=p_list_id;
  if not found then raise exception 'Choose an Active or Closed Local Event / Dry Hire containing this LED cabinet.' using errcode='23514'; end if;
  insert into public.led_event_reports(matrix_row_id,equipment_list_id,list_reference,list_type,event_name,location,event_start_date,event_end_date,event_quantity,testing_date,created_by,created_by_name)
    values(p_row_id,p_list_id,source.reference,source.list_type,source.event_name,source.location,source.start_date,source.end_date,source.event_quantity,p_testing_date,auth.uid(),
      coalesce((select nullif(btrim(full_name),'') from public.profiles where id=auth.uid()),'Unknown User'))
    on conflict(matrix_row_id,equipment_list_id,testing_date) do nothing returning * into saved;
  if not found then select * into saved from hems_branch_internal.led_event_reports where matrix_row_id=p_row_id and equipment_list_id=p_list_id and testing_date=p_testing_date; end if;
  return to_jsonb(saved);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_create_led_standalone_report(uuid,text,text,integer,date,uuid)',pg_get_functiondef(to_regprocedure('public.hems_create_led_standalone_report(uuid,text,text,integer,date,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_create_led_standalone_report(p_row_id uuid, p_report_type text, p_title text, p_total_cabinets integer, p_testing_date date, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  saved public.led_event_reports%rowtype;
  actor_id uuid := auth.uid();
  title_value text := btrim(coalesce(p_title, ''));
  total_cabinets integer;
  reference_value text;
begin
  if actor_id is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can create LED reports.' using errcode = '42501';
  end if;
  if p_report_type is null or p_report_type not in ('warehouse_inspection','handling_damage','transport_damage') then
    raise exception 'Choose Warehouse Inspection, Handling Damage or Transport Damage.' using errcode = '23514';
  end if;
  if p_request_id is null or p_row_id is null or p_testing_date is null then
    raise exception 'Choose a cabinet and testing date, then refresh if needed.' using errcode = '23514';
  end if;
  if title_value = '' or length(title_value) > 160 then
    raise exception 'Enter a report title up to 160 characters.' using errcode = '23514';
  end if;
  if p_total_cabinets is null or p_total_cabinets <= 0 then
    raise exception 'Total Qty tested must be a positive whole number of cabinets.' using errcode = '23514';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(742193, 1);
  -- The client reuses this UUID after an uncertain response. Never create a
  -- second report for a retry or let another owner reuse the request.
  select * into saved from hems_branch_internal.led_event_reports where id = p_request_id for update;
  if found then
    if saved.created_by is distinct from actor_id then
      raise exception 'This report request cannot be reused. Refresh and try again.' using errcode = '42501';
    end if;
    if saved.matrix_row_id is distinct from p_row_id or saved.list_type is distinct from p_report_type
      or saved.event_name is distinct from title_value or saved.event_quantity is distinct from p_total_cabinets
      or saved.testing_date is distinct from p_testing_date or saved.equipment_list_id is not null then
      raise exception 'This create request was already used with different details. Refresh and try again.' using errcode = '40001';
    end if;
    return to_jsonb(saved);
  end if;

  select r.qty into total_cabinets from hems_branch_internal.matrix_rows r
    join hems_branch_internal.matrix_models m on m.id = r.model_id
    join public.subcategories s on s.id = m.subcategory_id
    where r.id = p_row_id and s.type::text = 'led_screen_units' for key share of r;
  if not found then raise exception 'This LED cabinet no longer exists.' using errcode = '23514'; end if;
  if p_total_cabinets > coalesce(total_cabinets, 0) then
    raise exception 'Total Qty tested cannot exceed this cabinet stock (% cabinets).', coalesce(total_cabinets, 0) using errcode = '23514';
  end if;
  reference_value := 'LR-' || to_char(p_testing_date, 'YYYY') || '-' || upper(right(replace(p_request_id::text, '-', ''), 12));
  insert into public.led_event_reports (
    id, matrix_row_id, equipment_list_id, list_reference, list_type, event_name,
    location, event_start_date, event_end_date, event_quantity, testing_date,
    created_by, created_by_name, stock_mode, faulty_cabinets, summary_revision
  ) values (
    p_request_id, p_row_id, null, reference_value, p_report_type, title_value,
    '', null, null, p_total_cabinets, p_testing_date, actor_id,
    coalesce((select nullif(btrim(full_name), '') from public.profiles where id = actor_id), 'Unknown User'),
    'panel_summary', 0, 0
  ) returning * into saved;
  -- Create only stores report metadata. The existing Save Report RPC is still
  -- the sole source of unique affected-panel stock, including all its guards.
  return to_jsonb(saved);
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date)',pg_get_functiondef(to_regprocedure('public.hems_create_typed_calendar_event(uuid,text,text,date,date,text,text,date)')));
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
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then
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
insert into hems_branch_internal.original_routines values('hems_dated_pending_reservations(uuid)',pg_get_functiondef(to_regprocedure('public.hems_dated_pending_reservations(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_dated_pending_reservations(p_list_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; span daterange; result jsonb; planning jsonb:='{"enabled":false,"rows":[]}'::jsonb; today date:=(now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date;
begin
  if auth.uid() is null then raise exception 'Sign in to read availability.' using errcode='42501'; end if;
  if p_list_id is not null then
    select to_jsonb(l) into target from hems_branch_internal.equipment_lists l where id=p_list_id and public.hems_can_view_equipment_list(l.id);
    if target is null then raise exception 'This list is no longer available to you.' using errcode='42501'; end if;
    span:=public.hems_reservation_target_period(target,true);
  else span:=daterange(today,today,'[]'); end if;
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from (
    select p.record_type,p.record_id,
      case when p.record_type='unit' then u.item_id when p.record_type='matrix_row' then coalesce(m.item_id,m.model_id) else p.record_id end as parent_id,
      p.quantity,case when p.record_type<>'unit' or coalesce(u.status::text,'available')='available' then p.quantity else 0 end as available_quantity
    from public.hems_pending_window_totals(span,null) p
    left join hems_branch_internal.units u on p.record_type='unit' and u.id=p.record_id
    left join hems_branch_internal.matrix_rows m on p.record_type='matrix_row' and m.id=p.record_id
    where p.quantity>0
  ) t;
  if target->>'list_type' in ('local_event','dry_hire') and target->>'status' in ('draft','pending') then
    select jsonb_build_object('enabled',true,'rows',coalesce(jsonb_agg(jsonb_build_object(
      'record_type',a.record_type,'record_id',a.record_id,'parent_id',a.parent_id,
      'available',a.available,'own_available',b.available,'physical_available',a.physical_available)),'[]'::jsonb))
      into planning
      from public.hems_planning_stock(span,null) a
      join public.hems_planning_stock(span,p_list_id) b using(record_type,record_id);
  end if;
  return jsonb_build_object('planning',planning,'version',1,'rows',result,'period',jsonb_build_object('start',lower(span),'end',upper(span)-1),'labels',public.hems_pending_reservation_labels(span));
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_delete_quantity_only_item(uuid)',pg_get_functiondef(to_regprocedure('public.hems_delete_quantity_only_item(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_delete_quantity_only_item(p_record_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare model public.matrix_models%rowtype;
begin
  perform public.hems_serialization_admin();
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
insert into hems_branch_internal.original_routines values('hems_dispatch_list_addition()',pg_get_functiondef(to_regprocedure('public.hems_dispatch_list_addition()')));
CREATE OR REPLACE FUNCTION public.hems_dispatch_list_addition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  parent public.equipment_lists%rowtype;
  stock jsonb;
  delta integer;
  previous integer := 0;
  occupied integer;
  capacity integer;
  active_qty integer;
  ksa boolean;
  generic_row boolean;
  changed integer;
begin
  if tg_op = 'DELETE' then
    select * into parent from hems_branch_internal.equipment_lists where id=old.list_id for no key update;
  else
    select * into parent from hems_branch_internal.equipment_lists where id=new.list_id for no key update;
  end if;
  if parent.list_type::text not in ('local_event','dry_hire','transfer_out')
    or not (parent.status::text in ('active','partially_returned')
      or (parent.list_type::text='transfer_out' and parent.status::text='closed')) then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if tg_op='DELETE' then raise exception 'Receive dispatched equipment instead of deleting it.'; end if;
  if tg_op='UPDATE' then
    if new.inventory_record_id is distinct from old.inventory_record_id
      or new.inventory_record_type is distinct from old.inventory_record_type
      or new.list_id is distinct from old.list_id then raise exception 'Dispatched inventory cannot be replaced.'; end if;
    if new.requested_quantity is not distinct from old.requested_quantity then return new; end if;
    previous := old.requested_quantity;
  end if;
  if auth.uid() is null or not public.is_equipment_list_manager() then
    raise exception 'Only Admin or Warehouse Manager can add dispatched equipment.' using errcode='42501';
  end if;
  delta := new.requested_quantity-previous;
  if delta is null or delta<=0 then raise exception 'Add a positive quantity. Use Received for returns.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  if new.inventory_record_type::text in ('unit','matrix_model','matrix_row') then
    perform public.hems_assert_outgoing_reservation(new.inventory_record_type::text,new.inventory_record_id,delta,parent.id,new.display_name);
  end if;
  ksa := parent.list_type::text='transfer_out' and coalesce(parent.destination_name,'') ~* '\m(ksa|saudi|riyadh|jeddah|dammam)\M';
  if new.inventory_record_type::text='unit' then
    if delta<>1 or previous<>0 then raise exception 'Select a different available serial number.'; end if;
    if exists (select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type::text='unit' and i.inventory_record_id=new.inventory_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in')
      and i.approved_quantity>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then
      raise exception 'This serial is already dispatched.';
    end if;
    if ksa then
      update hems_branch_internal.units set status='in_ksa' where id=new.inventory_record_id and coalesce(status,'available')='available';
    else
      update hems_branch_internal.units set status='in_use' where id=new.inventory_record_id and coalesce(status,'available')='available';
    end if;
    get diagnostics changed=row_count;
    if changed<>1 then raise exception 'This serial is no longer available.' using errcode='23514'; end if;
  elsif new.inventory_record_type::text in ('matrix_model','matrix_row') then
    if new.inventory_record_type::text='matrix_model' then
      select to_jsonb(m) into stock from hems_branch_internal.matrix_models m where id=new.inventory_record_id for update;
      generic_row := true;
    else
      select to_jsonb(m) into stock from hems_branch_internal.matrix_rows m where id=new.inventory_record_id for update;
      generic_row := nullif(stock->>'item_id','') is not null;
      if generic_row is distinct from (coalesce(new.metadata->>'matrix_source','')='generic') then
        raise exception 'Inventory source changed. Reopen the item and try again.';
      end if;
    end if;
    if stock is null then raise exception 'Inventory item no longer exists.'; end if;
    capacity := greatest(0,coalesce((case when generic_row then stock->>'total_qty' else stock->>'qty' end)::integer,0)
      -coalesce((stock->>'maintenance_qty')::integer,0));
    occupied := coalesce((stock->>'in_use_qty')::integer,0)+coalesce((stock->>'in_ksa_qty')::integer,0);
    select coalesce(sum(greatest(0,i.approved_quantity-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)::integer
      into active_qty from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type=new.inventory_record_type and i.inventory_record_id=new.inventory_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in');
    if delta>greatest(0,capacity-greatest(occupied,active_qty)) then
      raise exception 'Only % available. Requested addition: %.',greatest(0,capacity-greatest(occupied,active_qty)),delta using errcode='23514';
    end if;
    if new.inventory_record_type::text='matrix_model' then
      update hems_branch_internal.matrix_models set in_use_qty=coalesce(in_use_qty,0)+case when ksa then 0 else delta end,
        in_ksa_qty=coalesce(in_ksa_qty,0)+case when ksa then delta else 0 end where id=new.inventory_record_id;
    else
      update hems_branch_internal.matrix_rows set in_use_qty=coalesce(in_use_qty,0)+case when ksa then 0 else delta end,
        in_ksa_qty=coalesce(in_ksa_qty,0)+case when ksa then delta else 0 end where id=new.inventory_record_id;
      if not generic_row then
        update hems_branch_internal.matrix_rows set available_qty=greatest(0,coalesce(qty,0)-coalesce(maintenance_qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)) where id=new.inventory_record_id;
      end if;
    end if;
  elsif new.inventory_record_type::text='item' and coalesce(new.metadata->>'custom_item','false')='true' then
    null;
  else raise exception 'Unsupported inventory type.'; end if;
  new.approved_quantity := case when tg_op='UPDATE' then old.approved_quantity else 0 end + delta;
  if parent.list_type::text='transfer_out' then
    new.transfer_received_quantity := case when tg_op='UPDATE' then coalesce(old.transfer_received_quantity,0) else 0 end+delta;
    new.transfer_received_at:=now(); new.transfer_received_by:=auth.uid();
  end if;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'approved_and_dispatched',parent.reference || ' additional equipment dispatched',auth.uid(),
      coalesce((select full_name from public.profiles where id=auth.uid()),'Warehouse'),
      jsonb_build_object('supplemental',true,'record_id',new.inventory_record_id,'quantity',delta,'ksa',ksa));
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_draft_share_users(uuid)',pg_get_functiondef(to_regprocedure('public.hems_draft_share_users(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_draft_share_users(p_list_id uuid)
 RETURNS TABLE(id uuid, full_name text, role text, department text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists (
    select 1 from hems_branch_internal.equipment_lists l where l.id = p_list_id
      and l.created_by = auth.uid() and l.status::text = 'draft'
      and l.list_type::text in ('dry_hire', 'local_event', 'transfer_out')
  ) then
    raise exception 'Only the draft creator can manage sharing.' using errcode = '42501';
  end if;
  return query select p.id, coalesce(p.full_name, '')::text,
    coalesce(p.role::text, '')::text, coalesce(p.department::text, '')::text
  from public.profiles p where p.id <> auth.uid()
  order by lower(coalesce(p.full_name, '')), p.id;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_edit_custom_draft_item(uuid,text,text)',pg_get_functiondef(to_regprocedure('public.hems_edit_custom_draft_item(uuid,text,text)')));
CREATE OR REPLACE FUNCTION public.hems_edit_custom_draft_item(p_item_id uuid, p_name text, p_notes text)
 RETURNS SETOF equipment_list_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  target_list_id uuid;
  parent public.equipment_lists%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in to edit a custom item.' using errcode = '42501';
  end if;
  select i.list_id into target_list_id from hems_branch_internal.equipment_list_items i where i.id = p_item_id;
  if not found then raise exception 'Custom item not found.' using errcode = '42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id = target_list_id for no key update;
  if not found or parent.status::text <> 'draft' or parent.list_type::text = 'maintenance'
    or not public.hems_can_edit_equipment_list(target_list_id) then
    raise exception 'You cannot edit this draft.' using errcode = '42501';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception 'Enter an item name.' using errcode = '23514';
  end if;
  return query update hems_branch_internal.equipment_list_items as i
    set display_name = btrim(p_name),
      metadata = coalesce(i.metadata, '{}'::jsonb) || jsonb_build_object('notes', nullif(btrim(p_notes), ''))
    where i.id = p_item_id and i.list_id = target_list_id
      and i.inventory_record_type::text = 'item' and i.metadata ->> 'custom_item' = 'true'
    returning i.*;
  if not found then
    raise exception 'Only custom items can be edited here.' using errcode = '42501';
  end if;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_edit_dry_hire_header(uuid,text,date,date,text,date,date,text)',pg_get_functiondef(to_regprocedure('public.hems_edit_dry_hire_header(uuid,text,date,date,text,date,date,text)')));
CREATE OR REPLACE FUNCTION public.hems_edit_dry_hire_header(p_list_id uuid, p_client_company text, p_pickup_date date, p_return_date date, p_expected_name text, p_expected_pickup date, p_expected_return date, p_expected_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; caller uuid:=auth.uid(); actor text;
  company text:=btrim(coalesce(p_client_company,''));
begin
  if caller is null or public.hems_current_user_role() is distinct from 'admin' then
    raise exception 'Only Admin can edit submitted Dry Hire name or dates.' using errcode='42501'; end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Retry through the app using Read Committed isolation.' using errcode='40001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
  if not found or parent.list_type::text<>'dry_hire' then raise exception 'This Dry Hire list is unavailable.' using errcode='42501'; end if;
  if parent.status::text not in ('pending','active','partially_returned','closed') then
    raise exception 'Edit this header only after Submit.' using errcode='23514'; end if;
  if parent.status::text is distinct from p_expected_status or parent.client_company is distinct from p_expected_name
    or parent.pickup_date is distinct from p_expected_pickup or parent.return_date is distinct from p_expected_return then
    raise exception 'Name, dates or status changed. Refresh the list before editing.' using errcode='40001'; end if;
  if length(company)<1 or length(company)>200 then raise exception 'Enter a client/company name from 1 to 200 characters.' using errcode='23514'; end if;
  if p_pickup_date is null or p_return_date is null or not isfinite(p_pickup_date) or not isfinite(p_return_date) or p_return_date<p_pickup_date then
    raise exception 'Enter valid Pickup and Return dates (Return on or after Pickup).' using errcode='22007'; end if;
  if parent.client_company is distinct from company or parent.pickup_date is distinct from p_pickup_date or parent.return_date is distinct from p_return_date then
    -- Pending date edits are checked using NEW dates by the existing guard;
    -- Active date edits are checked by the private helper above.
    update hems_branch_internal.equipment_lists set client_company=company,pickup_date=p_pickup_date,return_date=p_return_date,updated_at=now() where id=parent.id;
    select nullif(btrim(full_name),'') into actor from public.profiles where id=caller;
    insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
      values(parent.id,'dry_hire_details_updated',parent.reference || ' Dry Hire name/dates updated',caller,coalesce(actor,'Admin'),
        jsonb_build_object('old_client_company',parent.client_company,'new_client_company',company,
          'old_pickup_date',parent.pickup_date,'new_pickup_date',p_pickup_date,'old_return_date',parent.return_date,'new_return_date',p_return_date));
  end if;
  return jsonb_build_object('id',parent.id,'client_company',company,'pickup_date',p_pickup_date,'return_date',p_return_date,'status',parent.status);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date)',pg_get_functiondef(to_regprocedure('public.hems_edit_local_event_details(uuid,text,text,date,date,text,text,text,date,date)')));
CREATE OR REPLACE FUNCTION public.hems_edit_local_event_details(p_list_id uuid, p_event_name text, p_venue text, p_setup_date date, p_dismantling_date date, p_expected_name text, p_expected_venue text, p_expected_status text, p_expected_setup date, p_expected_dismantling date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; caller uuid:=auth.uid(); role_name text; actor text;
  event_title text:=btrim(coalesce(p_event_name,'')); location_name text:=btrim(coalesce(p_venue,''));
begin
  role_name:=public.hems_current_user_role();
  if caller is null or role_name='project_manager' then raise exception 'You cannot edit this equipment list.' using errcode='42501'; end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Retry using Read Committed isolation.' using errcode='40001'; end if;
  -- Use the existing global stock lock BEFORE the list lock, like dispatch/date edits.
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
  if not found or parent.list_type::text<>'local_event' then raise exception 'This Local Event is unavailable.' using errcode='42501'; end if;
  if parent.status::text='draft' then
    if (parent.created_by=caller or coalesce(parent.shared_with @> array[caller],false) or role_name='admin') is not true then
      raise exception 'This draft is not shared with you.' using errcode='42501'; end if;
  elsif parent.status::text in ('pending','active','partially_returned','closed') then
    if role_name is distinct from 'admin' then raise exception 'Only Admin can edit a submitted Local Event.' using errcode='42501'; end if;
  else raise exception 'This event cannot be edited.' using errcode='23514'; end if;
  if parent.status::text is distinct from p_expected_status or parent.event_name is distinct from p_expected_name
    or parent.venue is distinct from p_expected_venue or parent.setup_date is distinct from p_expected_setup
    or parent.dismantling_date is distinct from p_expected_dismantling then
    raise exception 'Event name, location, dates or status changed. Refresh before editing.' using errcode='40001';
  end if;
  if length(event_title) not between 1 and 200 or length(location_name) not between 1 and 300 then
    raise exception 'Enter an event name up to 200 characters and a location up to 300.' using errcode='23514'; end if;
  if p_setup_date is null or p_dismantling_date is null or not isfinite(p_setup_date) or not isfinite(p_dismantling_date) or p_dismantling_date<p_setup_date then
    raise exception 'Enter valid Setup and Dismantling dates (Dismantling on or after Setup).' using errcode='22007'; end if;
  if parent.event_name is distinct from event_title or parent.venue is distinct from location_name
    or parent.setup_date is distinct from p_setup_date or parent.dismantling_date is distinct from p_dismantling_date then
    update hems_branch_internal.equipment_lists set event_name=event_title,venue=location_name,setup_date=p_setup_date,dismantling_date=p_dismantling_date,updated_at=now() where id=parent.id;
    select nullif(btrim(full_name),'') into actor from public.profiles where id=caller;
    insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
      values(parent.id,'event_details_updated',parent.reference || ' event details updated',caller,coalesce(actor,'Team member'),
        jsonb_build_object('old_event_name',parent.event_name,'new_event_name',event_title,'old_location',parent.venue,'new_location',location_name,
          'old_setup_date',parent.setup_date,'new_setup_date',p_setup_date,'old_dismantling_date',parent.dismantling_date,'new_dismantling_date',p_dismantling_date));
  end if;
  return jsonb_build_object('id',parent.id,'event_name',event_title,'venue',location_name,'setup_date',p_setup_date,'dismantling_date',p_dismantling_date,'status',parent.status);
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_edit_local_event_header(uuid,text,text,text,text,text)',pg_get_functiondef(to_regprocedure('public.hems_edit_local_event_header(uuid,text,text,text,text,text)')));
CREATE OR REPLACE FUNCTION public.hems_edit_local_event_header(p_list_id uuid, p_event_name text, p_venue text, p_expected_name text, p_expected_venue text, p_expected_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; caller uuid:=auth.uid(); role_name text;
  event_title text:=btrim(coalesce(p_event_name,'')); location_name text; actor text;
begin
  if caller is null then raise exception 'Sign in before editing the event.' using errcode='42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
  if not found or parent.list_type::text<>'local_event' then raise exception 'This local event is unavailable.' using errcode='42501'; end if;
  role_name:=public.hems_current_user_role();
  if parent.status::text='draft' then
    if (parent.created_by=caller or coalesce(parent.shared_with @> array[caller],false) or role_name='admin') is not true then
      raise exception 'This draft is not shared with you.' using errcode='42501'; end if;
    location_name:=btrim(coalesce(p_venue,''));
    if length(location_name)<1 or length(location_name)>300 then raise exception 'Enter a location from 1 to 300 characters.' using errcode='23514'; end if;
  elsif parent.status::text in ('pending','active','partially_returned','closed') then
    if role_name is distinct from 'admin' then raise exception 'Only Admin can rename a submitted event.' using errcode='42501'; end if;
    if p_venue is distinct from parent.venue then raise exception 'Location cannot be changed after Submit.' using errcode='42501'; end if;
    location_name:=parent.venue;
  else raise exception 'This event cannot be edited.' using errcode='23514'; end if;
  if parent.status::text is distinct from p_expected_status
    or parent.event_name is distinct from p_expected_name or parent.venue is distinct from p_expected_venue then
    raise exception 'The event details or status changed. Refresh the list before editing.' using errcode='40001'; end if;
  if length(event_title)<1 or length(event_title)>200 then raise exception 'Enter an event name from 1 to 200 characters.' using errcode='23514'; end if;
  if parent.event_name is not distinct from event_title and parent.venue is not distinct from location_name then
    return jsonb_build_object('id',parent.id,'already_saved',true);
  end if;
  update hems_branch_internal.equipment_lists set event_name=event_title,venue=location_name,updated_at=now() where id=parent.id;
  select nullif(btrim(full_name),'') into actor from public.profiles where id=caller;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'event_details_updated',parent.reference || ' event details updated',caller,coalesce(actor,'Team member'),
      jsonb_build_object('old_event_name',parent.event_name,'new_event_name',event_title,'old_location',parent.venue,'new_location',location_name));
  return jsonb_build_object('id',parent.id,'event_name',event_title,'venue',location_name,'status',parent.status);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_edit_quantity_only_stock(uuid,integer,integer,integer)',pg_get_functiondef(to_regprocedure('public.hems_edit_quantity_only_stock(uuid,integer,integer,integer)')));
CREATE OR REPLACE FUNCTION public.hems_edit_quantity_only_stock(p_record_id uuid, p_total integer, p_maintenance integer, p_ksa integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare model public.matrix_models%rowtype;
begin
  perform public.hems_serialization_admin();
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
insert into hems_branch_internal.original_routines values('hems_guard_calendar_list_type()',pg_get_functiondef(to_regprocedure('public.hems_guard_calendar_list_type()')));
CREATE OR REPLACE FUNCTION public.hems_guard_calendar_list_type()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare kind text;
begin
  if new.calendar_event_id is null then return new; end if;
  select event_type into kind from hems_branch_internal.hems_calendar_events where id=new.calendar_event_id;
  if found and kind is not null and kind is distinct from new.list_type::text then
    raise exception 'Choose an agenda event matching this list type (Local Event / Dry Hire).' using errcode='23514';
  end if;
  return new;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_guard_draft_item_order()',pg_get_functiondef(to_regprocedure('public.hems_guard_draft_item_order()')));
CREATE OR REPLACE FUNCTION public.hems_guard_draft_item_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  parent public.equipment_lists%rowtype;
begin
  if tg_op = 'UPDATE' then
    if new.draft_sort_order is not distinct from old.draft_sort_order
      and new.draft_category is not distinct from old.draft_category then return new; end if;
  elsif new.draft_sort_order is null and new.draft_category is null then return new;
  end if;
  select * into parent from hems_branch_internal.equipment_lists where id = new.list_id for no key update;
  if auth.uid() is not null and (
    not found or parent.list_type::text = 'maintenance'
    or parent.status::text not in ('draft', 'pending')
    or (parent.status::text = 'draft' and not public.hems_can_edit_equipment_list(new.list_id))
    or (parent.status::text = 'pending' and parent.created_by is distinct from auth.uid()
      and not public.is_equipment_list_manager())
  ) then
    raise exception 'Only draft editors can change the equipment order.' using errcode = '42501';
  end if;
  if parent.status::text = 'pending' then
    if tg_op <> 'UPDATE' then
      raise exception 'After Submit, only equipment order can be changed.' using errcode = '42501';
    end if;
    if (to_jsonb(new) - 'draft_sort_order' - 'updated_at') is distinct from
       (to_jsonb(old) - 'draft_sort_order' - 'updated_at') then
      raise exception 'After Submit, only equipment order can be changed.' using errcode = '42501';
    end if;
  end if;
  if new.draft_category is not null and (
    new.draft_category not in ('lighting', 'video', 'rigging', 'audio', 'power', 'other')
    or new.inventory_record_type::text <> 'item'
    or coalesce(new.metadata ->> 'custom_item', 'false') <> 'true'
  ) then
    raise exception 'Only custom items can use a draft category.' using errcode = '42501';
  end if;
  if new.draft_sort_order < 0 then
    raise exception 'Equipment order must be non-negative.' using errcode = '23514';
  end if;
  return new;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_guard_draft_matrix_quantity()',pg_get_functiondef(to_regprocedure('public.hems_guard_draft_matrix_quantity()')));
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
  select * into parent from hems_branch_internal.equipment_lists where id = new.list_id for no key update;
  if not found then raise exception 'Equipment list not found.'; end if;
  -- Transfer In has its own KSA reservation guard in ksa-transfer-workflow.sql.
  if parent.list_type::text = 'transfer_in' then return new; end if;
  if parent.status::text not in ('draft', 'pending') then return new; end if;
  -- The dedicated Maintenance guard validates units AND quantity stock atomically.
  if parent.list_type::text='maintenance' then return new; end if;
  if parent.list_type::text in ('local_event','dry_hire') then
    select coalesce(sum(i.requested_quantity),0)+coalesce(new.requested_quantity,0) into requested_quantity
      from hems_branch_internal.equipment_list_items i where i.list_id=new.list_id
        and i.inventory_record_type=new.inventory_record_type and i.inventory_record_id=new.inventory_record_id
        and i.id is distinct from new.id;
    perform public.hems_assert_planned_outgoing_window(new.inventory_record_type::text,new.inventory_record_id,
      requested_quantity::bigint,new.list_id,new.display_name,public.hems_reservation_period(to_jsonb(parent),true));
    return new;
  end if;
  if parent.list_type::text<>'maintenance' then perform pg_catalog.pg_advisory_xact_lock(742193,1); end if;
  if new.inventory_record_type::text = 'matrix_model' then
    select to_jsonb(m) into stock from hems_branch_internal.matrix_models m where m.id = new.inventory_record_id for share;
  else
    select to_jsonb(m) into stock from hems_branch_internal.matrix_rows m where m.id = new.inventory_record_id for share;
  end if;
  if stock is null then raise exception 'This Matrix item no longer exists.' using errcode = '23514'; end if;
  if parent.list_type::text = 'maintenance' then
    capacity := greatest(0, coalesce((stock ->> 'maintenance_qty')::numeric, 0));
    select coalesce(sum(greatest(0, request.quantity - request.tested_quantity)), 0)
      into occupied from hems_branch_internal.maintenance_requests request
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
      from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id = i.list_id
      where i.inventory_record_type = new.inventory_record_type and i.inventory_record_id = new.inventory_record_id
        and l.status::text in ('active', 'partially_returned') and l.list_type::text not in ('maintenance','transfer_in')
        and i.list_id <> new.list_id;
    occupied := greatest(occupied, active_quantity);
  end if;
  available_quantity := greatest(0, capacity - occupied - case when parent.list_type::text='maintenance' then 0
    else public.hems_pending_reserved_quantity(new.inventory_record_type::text,new.inventory_record_id,new.list_id) end);
  select coalesce(sum(i.requested_quantity), 0) into sibling_quantity
    from hems_branch_internal.equipment_list_items i where i.list_id = new.list_id
      and i.inventory_record_type = new.inventory_record_type and i.inventory_record_id = new.inventory_record_id
      and i.id is distinct from new.id;
  requested_quantity := coalesce(new.requested_quantity, 0) + sibling_quantity;
  if requested_quantity > available_quantity then
    raise exception 'Only % unit(s) are available for %. Requested: %.', available_quantity, new.display_name, requested_quantity
      using errcode = '23514';
  end if;
  return new;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_guard_ksa_items()',pg_get_functiondef(to_regprocedure('public.hems_guard_ksa_items()')));
CREATE OR REPLACE FUNCTION public.hems_guard_ksa_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; owner_name name;
begin
  select * into parent from hems_branch_internal.equipment_lists where id = (case when tg_op = 'DELETE' then old.list_id else new.list_id end);
  if tg_op = 'UPDATE' and new.list_id is distinct from old.list_id and exists
    (select 1 from hems_branch_internal.equipment_lists where id = old.list_id and list_type::text = 'transfer_in') then
    raise exception 'Transfer In items cannot be moved to another list.' using errcode = '42501';
  end if;
  -- Even older SECURITY DEFINER return endpoints must not return KSA stock
  -- using their In Use workflow. A Dubai receipt writes matching receipt fields.
  if parent.list_type::text='transfer_in' and tg_op='UPDATE' and
    (new.returned_ok_quantity is distinct from old.returned_ok_quantity or new.returned_maintenance_quantity is distinct from old.returned_maintenance_quantity) then
    if (coalesce(new.returned_ok_quantity,0)+coalesce(new.returned_maintenance_quantity,0)) <=
       (coalesce(old.returned_ok_quantity,0)+coalesce(old.returned_maintenance_quantity,0))
      or new.transfer_received_quantity is distinct from (coalesce(old.transfer_received_quantity,0)
        + coalesce(new.returned_ok_quantity,0)+coalesce(new.returned_maintenance_quantity,0)
        - coalesce(old.returned_ok_quantity,0)-coalesce(old.returned_maintenance_quantity,0))
      or new.transfer_received_by is distinct from auth.uid() or new.transfer_received_at is null then
      raise exception 'Use the Transfer In Received action for KSA equipment.' using errcode='42501';
    end if;
  end if;
  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc
    where oid = 'public.approve_and_dispatch_equipment_list(uuid)'::regprocedure;
  if current_user = owner_name then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if parent.list_type::text = 'transfer_out' and parent.status::text not in ('draft','pending') then
    raise exception 'A saved Transfer Out delivery note cannot be edited.' using errcode='42501';
  end if;
  if parent.list_type::text <> 'transfer_in' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if parent.status::text not in ('draft', 'pending') then
    raise exception 'Receive incoming equipment using its Received action.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and (coalesce(new.approved_quantity,0) <> 0 or coalesce(new.returned_ok_quantity,0) <> 0 or coalesce(new.returned_maintenance_quantity,0) <> 0) then
    raise exception 'Transfer In quantities must be approved and received through the workflow.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.approved_quantity is distinct from old.approved_quantity or new.returned_ok_quantity is distinct from old.returned_ok_quantity or new.returned_maintenance_quantity is distinct from old.returned_maintenance_quantity) then
    raise exception 'Transfer In quantities must be approved and received through the workflow.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_ksa_reservation()',pg_get_functiondef(to_regprocedure('public.hems_guard_ksa_reservation()')));
CREATE OR REPLACE FUNCTION public.hems_guard_ksa_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; capacity integer; reserved bigint;
begin
  select * into parent from hems_branch_internal.equipment_lists where id = new.list_id for no key update;
  if parent.list_type::text <> 'transfer_in' then return new; end if;
  if new.inventory_record_type::text = 'item' then
    if coalesce(new.metadata->>'custom_item','false') = 'true' and new.requested_quantity >= 1 then return new; end if;
    raise exception 'Only custom items can be added without KSA inventory.' using errcode='23514';
  end if;
  if coalesce(new.metadata->>'custom_item','false') = 'true' then
    raise exception 'Inventory equipment cannot be marked as custom.' using errcode='23514';
  end if;
  if parent.status::text not in ('draft','pending') then return new; end if;
  if tg_op = 'UPDATE' and new.requested_quantity is not distinct from old.requested_quantity
    and new.inventory_record_id is not distinct from old.inventory_record_id
    and new.inventory_record_type is not distinct from old.inventory_record_type
    and new.list_id is not distinct from old.list_id then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193, 1);
  capacity := public.hems_ksa_capacity(new.inventory_record_type::text, new.inventory_record_id);
  select coalesce(sum(greatest(0, i.requested_quantity - coalesce(i.returned_ok_quantity,0) - coalesce(i.returned_maintenance_quantity,0))),0)
    into reserved from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id = i.list_id
    where l.list_type::text = 'transfer_in' and l.status::text in ('draft','pending','active','partially_returned')
      and i.inventory_record_type = new.inventory_record_type and i.inventory_record_id = new.inventory_record_id and i.id is distinct from new.id;
  if new.requested_quantity < 1 or new.requested_quantity > greatest(0, capacity - reserved) then
    raise exception 'Only % unreserved KSA unit(s) remain for %.', greatest(0, capacity-reserved), new.display_name using errcode = '23514';
  end if;
  if new.inventory_record_type::text = 'unit' and new.requested_quantity <> 1 then raise exception 'A serial number has quantity 1.' using errcode = '23514'; end if;
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_led_event_issue()',pg_get_functiondef(to_regprocedure('public.hems_guard_led_event_issue()')));
CREATE OR REPLACE FUNCTION public.hems_guard_led_event_issue()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select * into report from hems_branch_internal.led_event_reports where id=record_row.event_report_id and matrix_row_id=record_row.matrix_row_id for key share;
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
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_maintenance_available_item()',pg_get_functiondef(to_regprocedure('public.hems_guard_maintenance_available_item()')));
CREATE OR REPLACE FUNCTION public.hems_guard_maintenance_available_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; wanted bigint;
begin
  if tg_op='UPDATE' and new.list_id is not distinct from old.list_id
    and new.inventory_record_type is not distinct from old.inventory_record_type
    and new.inventory_record_id is not distinct from old.inventory_record_id
    and new.parent_record_id is not distinct from old.parent_record_id
    and new.requested_quantity is not distinct from old.requested_quantity
    and new.metadata is not distinct from old.metadata then return new; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=new.list_id for no key update;
  if not found then raise exception 'Equipment list not found.' using errcode='23514'; end if;
  if parent.list_type<>'maintenance' or parent.status not in ('draft','pending') then return new; end if;
  select coalesce(sum(i.requested_quantity),0)+coalesce(new.requested_quantity,0) into wanted
    from hems_branch_internal.equipment_list_items i where i.list_id=new.list_id
      and i.inventory_record_type=new.inventory_record_type and i.inventory_record_id=new.inventory_record_id
      and i.id is distinct from new.id;
  perform public.hems_check_maintenance_line(new.list_id,new.inventory_record_type,new.inventory_record_id,
    new.parent_record_id,new.metadata,wanted);
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_missing_list_line()',pg_get_functiondef(to_regprocedure('public.hems_guard_missing_list_line()')));
CREATE OR REPLACE FUNCTION public.hems_guard_missing_list_line()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare held bigint;
begin
  if tg_op='DELETE' then
    if exists(select 1 from hems_branch_internal.hems_missing_equipment where list_item_id=old.id) then
      raise exception 'This event has Missing history. Keep its equipment records.' using errcode='23514';
    end if;
    return old;
  end if;
  if tg_op='INSERT' then
    if new.missing_quantity<>0 then raise exception 'Use Mark Missing.' using errcode='42501'; end if;
    return new;
  end if;
  if old.missing_quantity>0 or new.missing_quantity is distinct from old.missing_quantity then
    select coalesce(sum(quantity-recovered_quantity),0) into held from hems_branch_internal.hems_missing_equipment where list_item_id=old.id;
    if new.missing_quantity<0 or new.missing_quantity is distinct from held then
      raise exception 'Missing quantities must match the authorized Missing ledger.' using errcode='23514';
    end if;
    if new.list_id is distinct from old.list_id or new.inventory_record_id is distinct from old.inventory_record_id
      or new.inventory_record_type is distinct from old.inventory_record_type then
      raise exception 'Missing equipment cannot be replaced.' using errcode='23514';
    end if;
    if coalesce(new.returned_ok_quantity,0)+coalesce(new.returned_maintenance_quantity,0)+new.missing_quantity>coalesce(new.approved_quantity,0) then
      raise exception 'Missing equipment cannot also be Received. Use Recovered in Missing Equipment.' using errcode='23514';
    end if;
  end if;
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_missing_stock()',pg_get_functiondef(to_regprocedure('public.hems_guard_missing_stock()')));
CREATE OR REPLACE FUNCTION public.hems_guard_missing_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare kind text; record_id uuid; held bigint;
begin
  kind:=case tg_table_name when 'units' then 'unit' when 'matrix_models' then 'matrix_model' else 'matrix_row' end;
  record_id:=old.id;
  select coalesce(sum(quantity-recovered_quantity),0) into held from hems_branch_internal.hems_missing_equipment
    where inventory_record_type=kind and inventory_record_id=record_id and recovered_quantity<quantity;
  if held>0 then
    if tg_op='DELETE' then raise exception 'Recover Missing equipment before deleting this stock record.' using errcode='23514'; end if;
    if new.id is distinct from old.id then raise exception 'Missing stock cannot be relinked.' using errcode='23514'; end if;
    if kind='unit' then
      if new.status::text is distinct from 'in_use' then raise exception 'This serial is Missing; use Recovered first.' using errcode='23514'; end if;
    elsif coalesce(new.in_use_qty,0)<held then
      raise exception 'This stock includes % Missing. Use Recovered first.',held using errcode='23514';
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_open_repair_delete()',pg_get_functiondef(to_regprocedure('public.hems_guard_open_repair_delete()')));
CREATE OR REPLACE FUNCTION public.hems_guard_open_repair_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if exists(select 1 from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
   where r.source_type='maintenance' and r.status in ('sent','received') and r.quantity>r.tested_quantity
    and l.status='active' and l.list_type='maintenance'
    and ((tg_table_name='units' and r.inventory_record_type='unit' and r.inventory_record_id=old.id)
      or (tg_table_name='matrix_rows' and r.inventory_record_type='matrix_row' and r.inventory_record_id=old.id)
      or (tg_table_name='matrix_models' and (r.parent_record_id=old.id or (r.inventory_record_type='matrix_model' and r.inventory_record_id=old.id)))
      or (tg_table_name='items' and r.inventory_record_type='unit' and r.parent_record_id=old.id))) then
  raise exception 'This equipment has an active repair. Receive and test it before deleting its stock record.';
 end if;
 return old;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_guard_pending_reservation()',pg_get_functiondef(to_regprocedure('public.hems_guard_pending_reservation()')));
CREATE OR REPLACE FUNCTION public.hems_guard_pending_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare line record; span daterange;
begin
  if new.status::text<>'pending' or new.list_type::text not in ('local_event','dry_hire','transfer_out','internal_use') then return new; end if;
  if tg_op='INSERT' then raise exception 'Create a Draft before submitting equipment.' using errcode='23514'; end if;
  if old.list_type::text='dry_hire' and old.status::text='pending' and new.status::text='pending'
    and (to_jsonb(new)-'client_company'-'updated_at') is not distinct from (to_jsonb(old)-'client_company'-'updated_at') then
    return new;
  end if;
  if old.list_type::text='local_event' and old.status::text='pending' and new.status::text='pending'
    and (to_jsonb(new)-'event_name'-'venue'-'updated_at') is not distinct from (to_jsonb(old)-'event_name'-'venue'-'updated_at') then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  -- A BEFORE trigger must use NEW dates, not the old row still in the table.
  span:=public.hems_reservation_period(to_jsonb(new),true);
  if not exists(select 1 from hems_branch_internal.equipment_list_items where list_id=new.id) then
    raise exception 'Add at least one item before submitting.' using errcode='23514'; end if;
  if exists(select 1 from hems_branch_internal.equipment_list_items where list_id=new.id and (
    requested_quantity is null or requested_quantity<1 or
    (inventory_record_type::text='item' and coalesce(metadata->>'custom_item','false')<>'true') or
    (inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')='true')
  )) then raise exception 'Review invalid or incorrectly marked custom equipment before submitting.' using errcode='23514'; end if;
  for line in select inventory_record_type::text as kind,inventory_record_id,min(display_name) as name,sum(requested_quantity)::bigint as quantity
    from hems_branch_internal.equipment_list_items where list_id=new.id and inventory_record_type::text<>'item'
    group by inventory_record_type,inventory_record_id order by inventory_record_type,inventory_record_id
  loop
    perform public.hems_assert_planned_outgoing_window(line.kind,line.inventory_record_id,line.quantity,new.id,line.name,span);
  end loop;
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_repair_outgoing_item()',pg_get_functiondef(to_regprocedure('public.hems_guard_repair_outgoing_item()')));
CREATE OR REPLACE FUNCTION public.hems_guard_repair_outgoing_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_type text;
begin
 if tg_op='UPDATE' then
  if new.inventory_record_type is not distinct from old.inventory_record_type
    and new.inventory_record_id is not distinct from old.inventory_record_id
    and new.list_id is not distinct from old.list_id
    and new.requested_quantity is not distinct from old.requested_quantity then return new; end if;
 end if;
 select list_type::text into v_type from hems_branch_internal.equipment_lists where id=new.list_id;
 if new.inventory_record_type='unit' and v_type not in ('maintenance','transfer_in') then
  perform 1 from hems_branch_internal.units where id=new.inventory_record_id for update;
  if public.hems_unit_has_open_repair(new.inventory_record_id) then
   raise exception 'This unit is at repair or awaiting testing. It cannot be added to an outgoing list.';
  end if;
 end if;
 return new;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_guard_reserved_list_item()',pg_get_functiondef(to_regprocedure('public.hems_guard_reserved_list_item()')));
CREATE OR REPLACE FUNCTION public.hems_guard_reserved_list_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; wanted bigint;
begin
  if tg_op='UPDATE' and new.requested_quantity is not distinct from old.requested_quantity
    and new.inventory_record_id is not distinct from old.inventory_record_id
    and new.inventory_record_type is not distinct from old.inventory_record_type
    and new.list_id is not distinct from old.list_id
    and new.metadata->>'custom_item' is not distinct from old.metadata->>'custom_item' then return new; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=new.list_id for no key update;
  if not found then raise exception 'Equipment list not found.' using errcode='23514'; end if;
  if parent.list_type::text not in ('local_event','dry_hire','transfer_out','internal_use')
    or parent.status::text not in ('draft','pending') then return new; end if;
  if new.inventory_record_type::text='item' then return new; end if;
  if coalesce(new.metadata->>'custom_item','false')='true' then
    raise exception 'Inventory equipment cannot be marked as custom.' using errcode='23514'; end if;
  -- Matrix draft edits already use the existing, updated quantity guard.
  if parent.status::text='draft' and new.inventory_record_type::text<>'unit' then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select coalesce(sum(requested_quantity),0)+coalesce(new.requested_quantity,0) into wanted
    from hems_branch_internal.equipment_list_items where list_id=new.list_id
      and inventory_record_type=new.inventory_record_type and inventory_record_id=new.inventory_record_id
      and id is distinct from new.id;
  perform public.hems_assert_outgoing_reservation(new.inventory_record_type::text,new.inventory_record_id,wanted,new.list_id,new.display_name);
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_guard_shared_draft_items()',pg_get_functiondef(to_regprocedure('public.hems_guard_shared_draft_items()')));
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
insert into hems_branch_internal.original_routines values('hems_ksa_capacity(text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_ksa_capacity(text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_ksa_capacity(p_type text, p_record uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare stock integer;
begin
  if p_type = 'unit' then
    select case when status::text = 'in_ksa' then 1 else 0 end into stock from hems_branch_internal.units where id = p_record for update;
  elsif p_type = 'matrix_model' then
    select coalesce(in_ksa_qty, 0) into stock from hems_branch_internal.matrix_models where id = p_record for update;
  elsif p_type = 'matrix_row' then
    select coalesce(in_ksa_qty, 0) into stock from hems_branch_internal.matrix_rows where id = p_record for update;
  else raise exception 'Transfer In supports inventory equipment only.' using errcode = '23514';
  end if;
  if not found then raise exception 'This equipment no longer exists.' using errcode = '23514'; end if;
  return greatest(0, stock);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_ksa_stock_records()',pg_get_functiondef(to_regprocedure('public.hems_ksa_stock_records()')));
CREATE OR REPLACE FUNCTION public.hems_ksa_stock_records()
 RETURNS TABLE(record_type text, record_id uuid, parent_record_id uuid, display_name text, serial_number text, block_name text, metadata jsonb, in_ksa_quantity integer, reserved_quantity bigint, selectable_quantity bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with raw as (
    select 'unit'::text as kind,u.id as rid,u.item_id as pid,jsonb_build_object('serial_number',u.serial,'unit_no',u.unit_no) as row_data,jsonb_build_object('name',i.name,'subcategory_id',i.subcategory_id,'photo_url',i.photo_url) as model_data,1 as quantity
      from hems_branch_internal.units u join hems_branch_internal.items i on i.id=u.item_id where u.status::text='in_ksa'
    union all
    select 'matrix_model',m.id,m.id,'{}'::jsonb,jsonb_build_object('name',m.name,'subcategory_id',m.subcategory_id,'item_type',m.item_type,'photo_data',m.photo_data),coalesce(m.in_ksa_qty,0)
      from hems_branch_internal.matrix_models m where coalesce(m.in_ksa_qty,0)>0
    union all
    select 'matrix_row',r.id,m.id,jsonb_build_object('item_id',r.item_id,'model_id',r.model_id,'cable_length',r.cable_length,'size',r.size,'cabinet_model',r.cabinet_model,'photo_data',r.photo_data),jsonb_build_object('name',m.name,'subcategory_id',m.subcategory_id,'item_type',m.item_type,'photo_data',m.photo_data),coalesce(r.in_ksa_qty,0)
      from hems_branch_internal.matrix_rows r join hems_branch_internal.matrix_models m on m.id=coalesce(r.item_id,r.model_id)
      where coalesce(r.in_ksa_qty,0)>0
  ), reservations as (
    select i.inventory_record_type::text as kind,i.inventory_record_id as rid,
      sum(greatest(0,i.requested_quantity-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))) as quantity
      from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      where l.list_type::text='transfer_in' and l.status::text in ('draft','pending','active','partially_returned') group by 1,2
  )
  select r.kind,r.rid,r.pid,
    coalesce(nullif(r.model_data->>'name',''),'Equipment') || case when r.kind='matrix_row' then coalesce(' · ' || nullif(coalesce(r.row_data->>'cable_length',r.row_data->>'size'),''),'') else '' end,
    case when r.kind='unit' then r.row_data->>'serial_number' else null end,
    coalesce(r.model_data->>'block_name',history.block_name),
    (coalesce(history.metadata,'{}'::jsonb) - 'requested_sqm' - 'actual_sqm') || jsonb_strip_nulls(jsonb_build_object(
      'category',c.slug,'subcategory',s.slug,'item_id',r.pid,'unit_no',r.row_data->>'unit_no','item_name',r.model_data->>'name',
      'item_type',r.model_data->>'item_type','matrix_source',case when r.kind like 'matrix_%' then case when r.kind='matrix_row' and nullif(r.row_data->>'item_id','') is null then 'led' else 'generic' end else null end,
      'cable_length',r.row_data->>'cable_length','size',r.row_data->>'size','cabinet_size',r.row_data->>'size',
      'cabinet_area_sqm',case when r.kind='matrix_row' and nullif(r.row_data->>'item_id','') is null then public.hems_ksa_cabinet_area(r.row_data->>'size') else null end,'photo_url',coalesce(nullif(r.row_data->>'photo_data',''),nullif(r.model_data->>'photo_data',''),nullif(r.model_data->>'photo_url',''),history.metadata->>'photo_url'),
      'cabinet_model',r.row_data->>'cabinet_model','transfer_source','ksa','source_list_id',history.list_id,'source_reference',history.reference)),
    r.quantity,coalesce(v.quantity,0),greatest(0,r.quantity-coalesce(v.quantity,0))
  from raw r left join reservations v on v.kind=r.kind and v.rid=r.rid
    left join public.subcategories s on s.id=nullif(r.model_data->>'subcategory_id','')::uuid
    left join public.categories c on c.id=s.category_id
    left join lateral (select i.metadata,i.block_name,l.id as list_id,l.reference from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type::text=r.kind and i.inventory_record_id=r.rid and l.list_type::text='transfer_out' and l.status::text in ('active','partially_returned','closed')
      order by l.created_at desc,i.created_at desc limit 1) history on true
  where auth.uid() is not null;
$function$
;
insert into hems_branch_internal.original_routines values('hems_ksa_unit_choices(uuid)',pg_get_functiondef(to_regprocedure('public.hems_ksa_unit_choices(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_ksa_unit_choices(p_item_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(choice)),'[]'::jsonb) into result from (
    select u.id,u.unit_no,u.serial,
      not exists (select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
        where i.inventory_record_type::text='unit' and i.inventory_record_id=u.id and l.list_type::text='transfer_in'
          and l.status::text in ('draft','pending','active','partially_returned')
          and i.requested_quantity>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) as selectable
    from hems_branch_internal.units u where u.item_id=p_item_id and u.status::text='in_ksa'
      order by u.unit_no nulls last,u.serial nulls last,u.id
  ) choice;
  return jsonb_build_object('units',result);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_led_event_options(uuid)',pg_get_functiondef(to_regprocedure('public.hems_led_event_options(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_led_event_options(p_row_id uuid)
 RETURNS TABLE(id uuid, reference text, list_type text, event_name text, location text, start_date date, end_date date, event_quantity integer, list_status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can create LED reports.' using errcode='42501';
  end if;
  return query
    select l.id,l.reference,l.list_type::text,
      coalesce(nullif(btrim(case when l.list_type::text='local_event' then l.event_name else l.client_company end),''),l.reference),
      coalesce(l.venue,''),
      case when l.list_type::text='local_event' then l.setup_date else l.pickup_date end,
      case when l.list_type::text='local_event' then l.dismantling_date else l.return_date end,
      sum(greatest(0,coalesce(i.approved_quantity,0)))::integer,l.status::text
    from hems_branch_internal.equipment_lists l join hems_branch_internal.equipment_list_items i on i.list_id=l.id
      join hems_branch_internal.matrix_rows r on r.id=i.inventory_record_id
      join hems_branch_internal.matrix_models m on m.id=r.model_id
      join public.subcategories s on s.id=m.subcategory_id
    where i.inventory_record_type::text='matrix_row' and i.inventory_record_id=p_row_id
      and coalesce(i.metadata->>'custom_item','false')<>'true'
      and s.type::text='led_screen_units'
      and l.list_type::text in ('local_event','dry_hire') and l.status::text in ('active','partially_returned','closed')
    group by l.id,l.reference,l.list_type,l.event_name,l.client_company,l.venue,l.setup_date,l.pickup_date,l.dismantling_date,l.return_date,l.status,l.created_at
    having sum(greatest(0,coalesce(i.approved_quantity,0)))>0
    order by l.created_at desc,l.id;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_led_event_workspace(uuid)',pg_get_functiondef(to_regprocedure('public.hems_led_event_workspace(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_led_event_workspace(p_row_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cabinet jsonb; reports jsonb; old_count integer;
begin
  if auth.uid() is null then raise exception 'Sign in to view LED reports.' using errcode='42501'; end if;
  select jsonb_build_object('id',r.id,'model_id',m.id,'model_name',m.name,'size',r.size,'cabinet_model',r.cabinet_model)
    into cabinet from hems_branch_internal.matrix_rows r join hems_branch_internal.matrix_models m on m.id=r.model_id
      join public.subcategories s on s.id=m.subcategory_id where r.id=p_row_id and s.type::text='led_screen_units';
  if not found then raise exception 'This LED cabinet no longer exists.' using errcode='23514'; end if;
  with totals as (
    select event_report_id,count(*) filter(where not is_report_summary)::integer as issue_count,
      sum(qty) filter(where counts_stock) as issue_quantity,
      sum(case when not counts_stock then 0 when problem_type in ('damaged_housing','hub_card_problem') then greatest(0,qty-coalesce(repaired_quantity,0)) else greatest(0,stock_quantity) end) as remaining_quantity
    from hems_branch_internal.led_maintenance_logs where matrix_row_id=p_row_id and event_report_id is not null group by event_report_id
  ) select coalesce(jsonb_agg((to_jsonb(r)-'summary_note'-'summary_photos') || jsonb_build_object(
    'issue_count',case when r.stock_mode='panel_summary' then (select count(*) from jsonb_each(r.fault_counts) kv where (kv.value::text)::numeric>0) else coalesce(t.issue_count,0) end,
    'issue_quantity',case when r.stock_mode='panel_summary' then r.faulty_cabinets else coalesce(t.issue_quantity,0) end,
    'remaining_quantity',coalesce(t.remaining_quantity,0)) order by r.testing_date desc,r.created_at desc),'[]'::jsonb)
    into reports from hems_branch_internal.led_event_reports r left join totals t on t.event_report_id=r.id where r.matrix_row_id=p_row_id;
  select count(*)::integer into old_count from hems_branch_internal.led_maintenance_logs where matrix_row_id=p_row_id and event_report_id is null;
  return jsonb_build_object('row',cabinet,'reports',reports,'legacy_issue_count',old_count);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_led_issue_has_independent_scope(uuid)',pg_get_functiondef(to_regprocedure('public.hems_led_issue_has_independent_scope(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_led_issue_has_independent_scope(p_issue_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from hems_branch_internal.led_maintenance_logs x
    where x.id=p_issue_id and x.is_report_summary and x.counts_stock and x.event_report_id is not null
      and not exists(select 1 from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
        where r.inventory_record_type='matrix_row' and r.inventory_record_id=x.matrix_row_id
          and r.source_type='maintenance' and r.status in ('sent','received') and r.quantity>r.tested_quantity
          and l.list_type='maintenance' and l.status='active' and not (r.id=any(x.prior_external_repair_ids))));
$function$
;
insert into hems_branch_internal.original_routines values('hems_led_issue_stock()',pg_get_functiondef(to_regprocedure('public.hems_led_issue_stock()')));
CREATE OR REPLACE FUNCTION public.hems_led_issue_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_row uuid; v_old integer:=0;v_new integer:=0;v_delta integer;v_floor integer;
 v_stock public.matrix_rows%rowtype;v_old_qty integer:=0;v_new_qty integer:=0;
begin
 if tg_op<>'INSERT' then v_row:=old.matrix_row_id;v_old:=old.stock_quantity;
  if old.counts_stock and old.problem_type not in ('damaged_housing','hub_card_problem') then v_old_qty:=greatest(0,old.qty); end if;
 end if;
 if tg_op<>'DELETE' then
  if tg_op='UPDATE' and new.matrix_row_id is distinct from old.matrix_row_id then
   raise exception 'An LED issue cannot be moved to a different stock row.';
  end if;
  if tg_op='UPDATE' and current_setting('hems.testing_led_stock',true)='on'
    and current_setting('hems.led_repair_action',true)='repaired'
    and old.problem_type in ('damaged_housing','hub_card_problem') then return new; end if;
  v_row:=new.matrix_row_id;
  if new.counts_stock and new.problem_type not in ('damaged_housing','hub_card_problem') then v_new_qty:=greatest(0,new.qty); end if;
  -- Internal Tested updates only stock_quantity, never historical problem qty.
  if tg_op='UPDATE' and new.stock_quantity is distinct from old.stock_quantity then
   if current_setting('hems.testing_led_stock',true)='on' then
    if new.stock_quantity<old.stock_quantity then
     v_delta:=old.stock_quantity-new.stock_quantity;
     new.repaired_quantity:=old.repaired_quantity+v_delta;
     new.repaired_at:=now();new.repaired_by:=auth.uid();
     insert into public.led_issue_repairs(issue_id,matrix_row_id,quantity,released_quantity,action,actor_id,actor_name,note)
     values(old.id,old.matrix_row_id,v_delta,v_delta,
       case when current_setting('hems.led_repair_action',true)='repaired' then 'repaired' else 'tested' end,
       auth.uid(),coalesce((select nullif(btrim(full_name),'') from public.profiles where id=auth.uid()),'Unknown User'),
       case when current_setting('hems.led_repair_action',true)='repaired' then coalesce(current_setting('hems.led_repair_note',true),'') else '' end);
    end if;
    return new;
   end if;
  end if;
  if tg_op='UPDATE' then
   if new.qty<old.repaired_quantity then raise exception 'Original quantity cannot be lower than the already repaired quantity.'; end if;
   new.repaired_quantity:=old.repaired_quantity;
   new.repaired_at:=old.repaired_at;new.repaired_by:=old.repaired_by;
  else
   new.repaired_quantity:=0;new.repaired_at:=null;new.repaired_by:=null;
  end if;
  v_new:=greatest(0,v_old+v_new_qty-v_old_qty);
  new.stock_quantity:=v_new;
 end if;
 v_delta:=v_new-v_old;
 if v_delta<>0 then
  select * into v_stock from hems_branch_internal.matrix_rows where id=v_row for update;
  if not found then
   if tg_op='DELETE' then return old; end if;
   raise exception 'The LED stock row no longer exists.';
  end if;
  select coalesce(sum(r.quantity-r.tested_quantity),0)::integer into v_floor
   from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
   where r.inventory_record_type='matrix_row' and r.inventory_record_id=v_row
    and r.source_type='maintenance' and r.status in ('sent','received') and l.status='active';
  if coalesce(v_stock.maintenance_qty,0)+v_delta<v_floor then
   raise exception 'This LED quantity is in an active repair. Use Received, then Tested.';
  end if;
  if v_delta>0 and v_delta>greatest(0,coalesce(v_stock.qty,0)-coalesce(v_stock.in_use_qty,0)-coalesce(v_stock.in_ksa_qty,0)-coalesce(v_stock.maintenance_qty,0)) then
   raise exception 'The report quantity exceeds the available LED stock.';
  end if;
  update hems_branch_internal.matrix_rows set maintenance_qty=greatest(0,coalesce(maintenance_qty,0)+v_delta),
    available_qty=greatest(0,coalesce(qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)-greatest(0,coalesce(maintenance_qty,0)+v_delta))
  where id=v_row;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_led_local_repair_capacity(uuid)',pg_get_functiondef(to_regprocedure('public.hems_led_local_repair_capacity(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_led_local_repair_capacity(p_issue_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select greatest(0,least(x.stock_quantity,coalesce(c.maintenance_qty,0)-public.hems_open_repair_quantity('matrix_row',c.id)))
    from hems_branch_internal.led_maintenance_logs x join hems_branch_internal.matrix_rows c on c.id=x.matrix_row_id
    where x.id=p_issue_id and public.hems_led_issue_has_independent_scope(x.id)),0);
$function$
;
insert into hems_branch_internal.original_routines values('hems_led_panel_summary(uuid)',pg_get_functiondef(to_regprocedure('public.hems_led_panel_summary(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_led_panel_summary(p_report_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare report public.led_event_reports%rowtype; cabinet jsonb; ledger jsonb; legacy jsonb; repairs jsonb; changes jsonb; blocked boolean;
begin
  if auth.uid() is null then raise exception 'Sign in to view LED reports.' using errcode='42501'; end if;
  select * into report from hems_branch_internal.led_event_reports where id=p_report_id;
  if not found then raise exception 'This event report no longer exists.' using errcode='23514'; end if;
  select jsonb_build_object('id',r.id,'size',r.size,'cabinet_model',r.cabinet_model,'model_name',m.name,
    'available_qty',r.available_qty,'maintenance_qty',r.maintenance_qty)
    into cabinet from hems_branch_internal.matrix_rows r join hems_branch_internal.matrix_models m on m.id=r.model_id where r.id=report.matrix_row_id;
  select to_jsonb(x) into ledger from hems_branch_internal.led_maintenance_logs x where x.event_report_id=p_report_id and x.is_report_summary;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into legacy
    from hems_branch_internal.led_maintenance_logs x where x.event_report_id=p_report_id and not x.is_report_summary;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id),'[]'::jsonb) into repairs
    from hems_branch_internal.led_issue_repairs h join hems_branch_internal.led_maintenance_logs x on x.id=h.issue_id where x.event_report_id=p_report_id;
  select coalesce(jsonb_agg(to_jsonb(h)-'payload_hash' order by h.created_at desc,h.id),'[]'::jsonb) into changes
    from hems_branch_internal.led_report_summary_changes h where h.report_id=p_report_id;
  blocked:=report.stock_mode='legacy_issues' and exists(select 1 from hems_branch_internal.led_maintenance_logs x
    where x.event_report_id=p_report_id and (x.repaired_quantity>0 or exists(select 1 from hems_branch_internal.led_issue_repairs h where h.issue_id=x.id)));
  return jsonb_build_object('report',to_jsonb(report),'row',cabinet,'ledger',ledger,'previous_issues',legacy,'repairs',repairs,'changes',changes,
    -- HEMS_LED_INDEPENDENT_REPORTS_V1: server-derived capacity; never inferred from client totals.
    'conversion_blocked',blocked,'external_repair_quantity',public.hems_open_repair_quantity('matrix_row',report.matrix_row_id),
    'external_repair_isolated',report.stock_mode='panel_summary' and (ledger is null or public.hems_led_issue_has_independent_scope((ledger->>'id')::uuid)),
    'local_repair_quantity',public.hems_led_local_repair_capacity((ledger->>'id')::uuid));
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_lock_maintenance_stock(text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_lock_maintenance_stock(text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_lock_maintenance_stock(p_type text, p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Maintenance changes require Read Committed isolation. Retry through the app.' using errcode='40001';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  if p_type='unit' then
    perform 1 from hems_branch_internal.units where id=p_id for update;
  elsif p_type='matrix_model' then
    perform 1 from hems_branch_internal.matrix_models where id=p_id for update;
  elsif p_type='matrix_row' then
    perform 1 from hems_branch_internal.led_maintenance_logs where matrix_row_id=p_id order by created_at,id for update;
    perform 1 from hems_branch_internal.matrix_rows where id=p_id for update;
  else raise exception 'Maintenance supports registered inventory only.' using errcode='23514'; end if;
  if not found then raise exception 'This maintenance stock record no longer exists.' using errcode='23514'; end if;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_lock_repair_unit(uuid)',pg_get_functiondef(to_regprocedure('public.hems_lock_repair_unit(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_lock_repair_unit(p_request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
 select inventory_record_id into v_id from hems_branch_internal.maintenance_requests where id=p_request_id;
 perform 1 from hems_branch_internal.units where id=v_id for update;
 if not found then raise exception 'The repair unit no longer exists. Please review this list.'; end if;
 if public.hems_repair_unit_is_consistent(p_request_id) is not true then
  raise exception 'Repair / stock mismatch. Check the serial and other active movements before receiving or testing this unit.';
 end if;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_maintenance_available(uuid,text,uuid,uuid)',pg_get_functiondef(to_regprocedure('public.hems_maintenance_available(uuid,text,uuid,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_maintenance_available(p_list_id uuid, p_record_type text, p_record_id uuid DEFAULT NULL::uuid, p_parent_record_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; rows jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to read maintenance stock.' using errcode='42501'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id;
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
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_maintenance_stock_rows(uuid,text,uuid,uuid)',pg_get_functiondef(to_regprocedure('public.hems_maintenance_stock_rows(uuid,text,uuid,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_maintenance_stock_rows(p_list_id uuid, p_record_type text, p_record_id uuid, p_parent_record_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(record_id uuid, available_quantity bigint, maintenance_quantity bigint, selectable_quantity bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with records as materialized (
    select u.id, 'unit'::text as kind, coalesce(u.status,'available') as state,
      1::bigint as total, 0::bigint as in_use, 0::bigint as ksa, 0::bigint as maintenance
    from hems_branch_internal.units u where p_record_type='unit'
      and (p_record_id is not null and u.id=p_record_id
        or p_record_id is null and p_parent_record_id is not null and u.item_id=p_parent_record_id)
    union all
    select m.id, 'matrix_model', null, coalesce(m.total_qty,0)::bigint,
      coalesce(m.in_use_qty,0), coalesce(m.in_ksa_qty,0), coalesce(m.maintenance_qty,0)
    from hems_branch_internal.matrix_models m where p_record_type='matrix_model' and m.id=p_record_id
    union all
    select r.id, 'matrix_row', null,
      (case when r.item_id is not null then coalesce(r.total_qty,0) else coalesce(r.qty,0) end)::bigint,
      coalesce(r.in_use_qty,0), coalesce(r.in_ksa_qty,0), coalesce(r.maintenance_qty,0)
    from hems_branch_internal.matrix_rows r where p_record_type='matrix_row' and r.id=p_record_id
  ), repair as (
    select r.inventory_record_id as id,
      sum(greatest(0,r.quantity-coalesce(r.tested_quantity,0)))::bigint as quantity
    from hems_branch_internal.maintenance_requests r join records s
      on s.kind=r.inventory_record_type and s.id=r.inventory_record_id
    where r.source_type='maintenance' and r.status in ('sent','received') group by 1
  ), movement as (
    select i.inventory_record_id as id,
      sum(greatest(0,(case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
        -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0)))::bigint as quantity
    from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      join records s on s.kind=i.inventory_record_type and s.id=i.inventory_record_id
    where l.status in ('active','partially_returned') and l.list_type not in ('maintenance','transfer_in')
    group by 1
  ), pending as (
    select v.record_id as id, v.quantity
    from public.hems_pending_window_totals(
      daterange((now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date,null,'[)'),p_list_id,p_record_type,p_record_id) v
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
$function$
;
insert into hems_branch_internal.original_routines values('hems_mark_missing(uuid,integer,integer,integer,integer,integer,text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_mark_missing(uuid,integer,integer,integer,integer,integer,text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_mark_missing(p_list_item_id uuid, p_quantity integer, p_expected_approved integer, p_expected_ok integer, p_expected_maintenance integer, p_expected_missing integer, p_note text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare line public.equipment_list_items%rowtype; parent public.equipment_lists%rowtype;
  entry public.hems_missing_equipment%rowtype; actor text; outside integer; remaining bigint; next_status public.equipment_lists.status%type;
  held bigint; occupied bigint; source_parent uuid;
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then raise exception 'Only Admin or Warehouse Manager can mark Missing.' using errcode='42501'; end if;
  if p_request_id is null or p_quantity is null or p_quantity<1 or length(coalesce(p_note,''))>1000 then raise exception 'Choose a positive whole Missing quantity and a note of at most 1000 characters.' using errcode='23514'; end if;
  select * into line from hems_branch_internal.equipment_list_items where id=p_list_item_id for update;
  if not found then raise exception 'Equipment line not found.' using errcode='P0002'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=line.list_id for update;
  if not found then raise exception 'Event not found.' using errcode='P0002'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into entry from hems_branch_internal.hems_missing_equipment where id=p_request_id;
  if found then
    if entry.list_item_id<>line.id or entry.quantity<>p_quantity or entry.reported_by<>auth.uid() or entry.note<>btrim(coalesce(p_note,'')) then
      raise exception 'This request was already used. Refresh Missing Equipment.' using errcode='40001'; end if;
    return jsonb_build_object('id',entry.id,'list_id',parent.id,'list_status',parent.status,'already_saved',true);
  end if;
  if parent.list_type::text not in ('local_event','dry_hire') or parent.status::text not in ('active','partially_returned') then
    raise exception 'Mark Missing is available only for active Local Event or Dry Hire equipment.' using errcode='23514'; end if;
  if line.inventory_record_type::text not in ('unit','matrix_model','matrix_row') or coalesce(line.metadata->>'custom_item','false')='true' then
    raise exception 'Choose registered dispatched equipment, not a custom item.' using errcode='23514'; end if;
  if p_expected_approved is distinct from line.approved_quantity or p_expected_ok is distinct from line.returned_ok_quantity
    or p_expected_maintenance is distinct from line.returned_maintenance_quantity or p_expected_missing is distinct from line.missing_quantity then
    raise exception 'This equipment changed. Refresh the list before marking Missing.' using errcode='40001'; end if;
  if coalesce(line.approved_quantity,0)<1 or coalesce(line.returned_ok_quantity,0)<0 or coalesce(line.returned_maintenance_quantity,0)<0
    or line.missing_quantity<0 or coalesce(line.returned_ok_quantity,0)+coalesce(line.returned_maintenance_quantity,0)+line.missing_quantity>line.approved_quantity then
    raise exception 'Review invalid dispatched/received counters before marking Missing.' using errcode='23514'; end if;
  outside:=coalesce(line.approved_quantity,0)-coalesce(line.returned_ok_quantity,0)-coalesce(line.returned_maintenance_quantity,0)-line.missing_quantity;
  if p_quantity>outside then raise exception 'Only % remain outside. Do not mark returned equipment Missing.',outside using errcode='23514'; end if;
  select coalesce(sum(quantity-recovered_quantity),0) into held from hems_branch_internal.hems_missing_equipment
    where inventory_record_type=line.inventory_record_type::text and inventory_record_id=line.inventory_record_id and recovered_quantity<quantity;
  if line.inventory_record_type::text='unit' then
    if p_quantity<>1 or line.approved_quantity<>1 or held<>0 or public.hems_missing_expected_hold('unit',line.inventory_record_id)<>1 then raise exception 'Choose one exact outstanding serial without overlapping events.' using errcode='23514'; end if;
    perform 1 from hems_branch_internal.units where id=line.inventory_record_id and status::text='in_use' for update;
    if not found then raise exception 'This serial no longer matches dispatched stock.' using errcode='40001'; end if;
  elsif line.inventory_record_type::text='matrix_model' then
    select in_use_qty into occupied from hems_branch_internal.matrix_models where id=line.inventory_record_id for update;
  else
    select in_use_qty,item_id into occupied,source_parent from hems_branch_internal.matrix_rows where id=line.inventory_record_id for update;
    if (source_parent is not null) is distinct from (coalesce(line.metadata->>'matrix_source','')='generic') then raise exception 'Inventory source changed.' using errcode='40001'; end if;
  end if;
  if line.inventory_record_type::text<>'unit' and (occupied is null or occupied<held+p_quantity or occupied<public.hems_missing_expected_hold(line.inventory_record_type::text,line.inventory_record_id)) then raise exception 'Stock counters do not cover the active and Missing quantities. Review stock first.' using errcode='23514'; end if;
  select coalesce(nullif(btrim(full_name),''),'Warehouse Manager') into actor from public.profiles where id=auth.uid();
  insert into public.hems_missing_equipment(id,list_id,list_item_id,inventory_record_type,inventory_record_id,display_name,serial_number,metadata,
    list_reference,list_type,event_name,location,list_created_at,list_created_by,list_created_by_name,quantity,note,reported_by,reported_by_name)
  values(p_request_id,parent.id,line.id,line.inventory_record_type::text,line.inventory_record_id,line.display_name,line.serial_number,
    jsonb_strip_nulls(jsonb_build_object('unit_no',line.metadata->'unit_no','row_label',line.metadata->'row_label',
      'matrix_source',line.metadata->'matrix_source','cabinet_area_sqm',line.metadata->'cabinet_area_sqm','cabinet_size',line.metadata->'cabinet_size',
      'photo_url',case when coalesce(line.metadata->>'photo_url','') ~ '^https?://' and length(line.metadata->>'photo_url')<=2048 then line.metadata->>'photo_url' else null end)),
    parent.reference,parent.list_type::text,coalesce(nullif(parent.event_name,''),nullif(parent.client_company,''),parent.reference),coalesce(parent.venue,''),
    parent.created_at,parent.created_by,coalesce(nullif(btrim(parent.created_by_name),''),(select nullif(btrim(full_name),'') from public.profiles where id=parent.created_by),'Unknown'),p_quantity,btrim(coalesce(p_note,'')),auth.uid(),coalesce(actor,'Warehouse Manager'));
  update hems_branch_internal.equipment_list_items set missing_quantity=missing_quantity+p_quantity,updated_at=now() where id=line.id;
  select coalesce(sum(greatest(0,coalesce(approved_quantity,0)-coalesce(returned_ok_quantity,0)-coalesce(returned_maintenance_quantity,0)-missing_quantity)),0)
    into remaining from hems_branch_internal.equipment_list_items where list_id=parent.id and inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')<>'true';
  next_status:=case when remaining=0 then 'closed' else 'partially_returned' end;
  update hems_branch_internal.equipment_lists set status=next_status,closed_at=case when remaining=0 then now() else null end,updated_at=now() where id=parent.id;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'equipment_missing',line.display_name || ' · ' || p_quantity || ' Missing',auth.uid(),coalesce(actor,'Warehouse Manager'),
      jsonb_build_object('missing_id',p_request_id,'list_item_id',line.id,'quantity',p_quantity,'note',btrim(coalesce(p_note,'')),'stock_still_unavailable',true));
  return jsonb_build_object('id',p_request_id,'list_id',parent.id,'list_status',next_status,'missing_quantity',line.missing_quantity+p_quantity);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_missing_expected_hold(text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_missing_expected_hold(text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_missing_expected_hold(p_kind text, p_record_id uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select sum(greatest(0,coalesce(i.approved_quantity,0)-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0)-i.missing_quantity))
    from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
    where i.inventory_record_type::text=p_kind and i.inventory_record_id=p_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in')),0)
    + coalesce((select sum(quantity-recovered_quantity) from hems_branch_internal.hems_missing_equipment where inventory_record_type=p_kind and inventory_record_id=p_record_id and recovered_quantity<quantity),0);
$function$
;
insert into hems_branch_internal.original_routines values('hems_offline_draft_snapshot(uuid)',pg_get_functiondef(to_regprocedure('public.hems_offline_draft_snapshot(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_offline_draft_snapshot(p_list_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; entries jsonb;
begin
  if auth.uid() is null or not public.hems_can_view_equipment_list(p_list_id) then
    raise exception 'Draft is no longer shared with you or is unavailable.' using errcode='42501';
  end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id for share;
  if not found or parent.status::text <> 'draft' then return null; end if;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb) into entries
    from hems_branch_internal.equipment_list_items i where i.list_id=p_list_id;
  return jsonb_build_object('list',to_jsonb(parent),'items',entries,
    'can_edit',public.hems_can_edit_equipment_list(p_list_id));
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_offline_lock_draft_parent()',pg_get_functiondef(to_regprocedure('public.hems_offline_lock_draft_parent()')));
CREATE OR REPLACE FUNCTION public.hems_offline_lock_draft_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid;
begin
  target := case when tg_op = 'DELETE' then old.list_id else new.list_id end;
  perform 1 from hems_branch_internal.equipment_lists where id=target for no key update;
  if tg_op='UPDATE' and old.list_id is distinct from new.list_id then
    raise exception 'Move an item by removing and adding it to the other list.';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_open_repair_quantity(text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_open_repair_quantity(text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_open_repair_quantity(p_type text, p_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(sum(r.quantity-r.tested_quantity),0)::integer
 from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
 where r.inventory_record_type=p_type and r.inventory_record_id=p_id
  and r.source_type='maintenance' and r.status in ('sent','received')
  and r.quantity>r.tested_quantity and l.status='active' and l.list_type='maintenance';
$function$
;
insert into hems_branch_internal.original_routines values('hems_outgoing_free_quantity(text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_outgoing_free_quantity(text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_outgoing_free_quantity(p_type text, p_record_id uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare stock jsonb; total bigint; occupied bigint; movements bigint;
begin
  if p_type='unit' then
    select jsonb_build_object('status',u.status) into stock from hems_branch_internal.units u where id=p_record_id for update;
    if stock is null then raise exception 'Selected unit no longer exists.' using errcode='23514'; end if;
    if coalesce(stock->>'status','available')<>'available' then return 0; end if;
    if exists(select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type::text='unit' and i.inventory_record_id=p_record_id
        and l.status::text in ('active','partially_returned')
        and l.list_type::text not in ('maintenance','transfer_in')
        and (case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then return 0; end if;
    return 1;
  elsif p_type='matrix_model' then
    select jsonb_build_object('total_qty',m.total_qty,'maintenance_qty',m.maintenance_qty,
      'in_use_qty',m.in_use_qty,'in_ksa_qty',m.in_ksa_qty) into stock
      from hems_branch_internal.matrix_models m where id=p_record_id for update;
  elsif p_type='matrix_row' then
    select jsonb_build_object('item_id',m.item_id,'qty',m.qty,'total_qty',m.total_qty,
      'maintenance_qty',m.maintenance_qty,'in_use_qty',m.in_use_qty,'in_ksa_qty',m.in_ksa_qty) into stock
      from hems_branch_internal.matrix_rows m where id=p_record_id for update;
  else raise exception 'Unsupported outgoing inventory type.' using errcode='23514'; end if;
  if stock is null then raise exception 'Selected stock record no longer exists.' using errcode='23514'; end if;
  total:=greatest(0,coalesce((case when p_type='matrix_model' or nullif(stock->>'item_id','') is not null
    then stock->>'total_qty' else stock->>'qty' end)::bigint,0)-coalesce((stock->>'maintenance_qty')::bigint,0));
  occupied:=greatest(0,coalesce((stock->>'in_use_qty')::bigint,0)+coalesce((stock->>'in_ksa_qty')::bigint,0));
  select coalesce(sum(greatest(0,
    (case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
    -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)::bigint
    into movements from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
    where i.inventory_record_type::text=p_type and i.inventory_record_id=p_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in');
  return greatest(0,total-greatest(occupied,movements));
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_pending_reservation_labels(daterange)',pg_get_functiondef(to_regprocedure('public.hems_pending_reservation_labels(daterange)')));
CREATE OR REPLACE FUNCTION public.hems_pending_reservation_labels(p_period daterange)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; today date:=(now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date;
begin
  if auth.uid() is null or coalesce(public.hems_current_user_role(),'')
    not in ('admin','warehouse_manager','head','viewer','project_manager') then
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
insert into hems_branch_internal.original_routines values('hems_pending_reserved_quantity(text,uuid,uuid)',pg_get_functiondef(to_regprocedure('public.hems_pending_reserved_quantity(text,uuid,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_pending_reserved_quantity(p_type text, p_record_id uuid, p_exclude_list uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; span daterange:=daterange(null,null,'[]'); result bigint;
begin
  if p_exclude_list is not null then
    select to_jsonb(l) into target from hems_branch_internal.equipment_lists l where id=p_exclude_list;
    if target is null then raise exception 'Equipment list not found.' using errcode='23514'; end if;
    span:=public.hems_reservation_target_period(target,true);
  end if;
  select quantity into result from public.hems_pending_window_totals(span,p_exclude_list,p_type,p_record_id)
    where record_type=p_type and record_id=p_record_id;
  return coalesce(result,0);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_pending_window_totals(daterange,uuid,text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_pending_window_totals(daterange,uuid,text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_pending_window_totals(p_period daterange, p_exclude_list uuid DEFAULT NULL::uuid, p_type text DEFAULT NULL::text, p_record uuid DEFAULT NULL::uuid)
 RETURNS TABLE(record_type text, record_id uuid, quantity bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with clipped as (
    select i.inventory_record_type::text as kind,i.inventory_record_id as rid,
      i.requested_quantity::bigint as qty,
      public.hems_reservation_period(to_jsonb(l),false)*p_period as span
    from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
    where l.status::text='pending' and l.list_type::text in ('local_event','dry_hire','transfer_out','internal_use')
      and i.inventory_record_type::text in ('unit','matrix_model','matrix_row')
      and (p_exclude_list is null or i.list_id<>p_exclude_list)
      and (p_type is null or i.inventory_record_type::text=p_type)
      and (p_record is null or i.inventory_record_id=p_record)
      and public.hems_reservation_period(to_jsonb(l),false)&&p_period
  ), events as (
    select kind,rid,coalesce(lower(span),'-infinity'::date) as day,qty as delta from clipped where not isempty(span)
    union all
    select kind,rid,coalesce(upper(span),'infinity'::date),-qty from clipped where not isempty(span)
  ), daily as (
    select kind,rid,day,sum(delta) as delta from events group by kind,rid,day
  ), running as (
    select kind,rid,sum(delta) over(partition by kind,rid order by day rows unbounded preceding) as used from daily
  )
  select kind,rid,greatest(0,max(used))::bigint from running group by kind,rid;
$function$
;
insert into hems_branch_internal.original_routines values('hems_planning_stock(daterange,uuid,text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_planning_stock(daterange,uuid,text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_planning_stock(p_period daterange, p_exclude_pending uuid DEFAULT NULL::uuid, p_type text DEFAULT NULL::text, p_record uuid DEFAULT NULL::uuid)
 RETURNS TABLE(record_type text, record_id uuid, parent_id uuid, available bigint, physical_available bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with allocations as materialized (
    select i.inventory_record_type::text as kind,i.inventory_record_id as rid,l.status::text as state,
      l.id as list_id,
      case when l.status::text='pending' then greatest(0,i.requested_quantity)
        else greatest(0,(case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
          -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0)) end::bigint as qty,
      case when l.status::text='pending' then 0 else greatest(0,coalesce(i.missing_quantity,0)) end::bigint as missing,
      case when l.status::text='pending' then public.hems_reservation_period(to_jsonb(l),false)
        else public.hems_reservation_target_period(to_jsonb(l),false) end as span
    from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id
    where (l.status::text='pending' and l.list_type::text in ('local_event','dry_hire','transfer_out','internal_use')
      or l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in'))
      and i.inventory_record_type::text in ('unit','matrix_model','matrix_row')
      and coalesce(i.metadata->>'custom_item','false')<>'true'
      and (p_type is null or i.inventory_record_type::text=p_type)
      and (p_record is null or i.inventory_record_id=p_record)
  ), keys as (select distinct kind,rid from allocations), holdings as (
    select kind,rid,sum(qty) as occupied,sum(least(qty,missing)) as lost
      from allocations where state<>'pending' group by kind,rid
  ), stock as (
    select k.kind,k.rid,u.item_id as pid,
      case when coalesce(h.occupied,0)>1 then 0
        when u.expiry_date is not null and u.expiry_date < greatest(
          (now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date,
          coalesce(upper(p_period)-1,(now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date)) then 0
        when coalesce(u.status,'available')='available'
        or u.status='in_use' and coalesce(h.occupied,0)=1 then 1 else 0 end::bigint as capacity,
      case when coalesce(u.status,'available')='available'
        and (u.expiry_date is null or u.expiry_date >= (now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date)
        then 1 else 0 end::bigint as physical,
      coalesce(h.lost,0) as lost
      from keys k join hems_branch_internal.units u on k.kind='unit' and u.id=k.rid
      left join holdings h on h.kind=k.kind and h.rid=k.rid
    union all
    select k.kind,k.rid,m.id,
      greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_ksa_qty,0)
        -greatest(0,coalesce(m.in_use_qty,0)-coalesce(h.occupied,0)))::bigint,
      greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_ksa_qty,0)-coalesce(m.in_use_qty,0))::bigint,
      coalesce(h.lost,0)
      from keys k join hems_branch_internal.matrix_models m on k.kind='matrix_model' and m.id=k.rid
      left join holdings h on h.kind=k.kind and h.rid=k.rid
    union all
    select k.kind,k.rid,coalesce(r.item_id,r.model_id),
      greatest(0,(case when r.item_id is not null then coalesce(r.total_qty,0) else coalesce(r.qty,0) end)-coalesce(r.maintenance_qty,0)-coalesce(r.in_ksa_qty,0)
        -greatest(0,coalesce(r.in_use_qty,0)-coalesce(h.occupied,0)))::bigint,
      greatest(0,(case when r.item_id is not null then coalesce(r.total_qty,0) else coalesce(r.qty,0) end)-coalesce(r.maintenance_qty,0)-coalesce(r.in_ksa_qty,0)-coalesce(r.in_use_qty,0))::bigint,
      coalesce(h.lost,0)
      from keys k join hems_branch_internal.matrix_rows r on k.kind='matrix_row' and r.id=k.rid
      left join holdings h on h.kind=k.kind and h.rid=k.rid
  ), clipped as (
    select kind,rid,span*p_period as span,
      case when state='pending' then qty else qty-least(qty,missing) end as qty
    from allocations where (state<>'pending' or p_exclude_pending is null or list_id<>p_exclude_pending)
      and span&&p_period
  ), events as (
    select kind,rid,coalesce(lower(span),'-infinity'::date) as day,qty as delta from clipped where not isempty(span)
    union all
    select kind,rid,coalesce(upper(span),'infinity'::date),-qty from clipped where not isempty(span)
  ), daily as (
    select kind,rid,day,sum(delta) as delta from events group by kind,rid,day
  ), running as (
    select kind,rid,sum(delta) over(partition by kind,rid order by day rows unbounded preceding) as used from daily
  ), peaks as (select kind,rid,greatest(0,max(used)) as used from running group by kind,rid)
  select s.kind,s.rid,s.pid,greatest(0,s.capacity-s.lost-coalesce(p.used,0))::bigint,s.physical
    from stock s left join peaks p on p.kind=s.kind and p.rid=s.rid;
$function$
;
insert into hems_branch_internal.original_routines values('hems_preserve_inventory_packing()',pg_get_functiondef(to_regprocedure('public.hems_preserve_inventory_packing()')));
CREATE OR REPLACE FUNCTION public.hems_preserve_inventory_packing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.pcs_per_box is not null then return new; end if;
  if tg_table_name='items' then
    select m.pcs_per_box into new.pcs_per_box from hems_branch_internal.matrix_models m
      where m.id=new.id and m.quantity_only;
  elsif tg_table_name='matrix_models' and new.quantity_only then
    select i.pcs_per_box into new.pcs_per_box from hems_branch_internal.items i where i.id=new.id;
  end if;
  return new;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_receive_serial_batch(uuid,jsonb)',pg_get_functiondef(to_regprocedure('public.hems_receive_serial_batch(uuid,jsonb)')));
CREATE OR REPLACE FUNCTION public.hems_receive_serial_batch(p_list_id uuid, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ids uuid[]; total integer; distinct_lines integer; locked integer; distinct_units integer; models integer;
  parent public.equipment_lists%rowtype; line public.equipment_list_items%rowtype; result jsonb; final_status text; conflict_name text;
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then
    raise exception 'Only Admin or Warehouse Manager can receive serial units.' using errcode='42501'; end if;
  if p_lines is null or jsonb_typeof(p_lines)<>'array' then
    raise exception 'Choose outstanding serial units.' using errcode='23514'; end if;
  total:=jsonb_array_length(p_lines);
  if total<1 or total>1000 then raise exception 'Select between 1 and 1000 serial units.' using errcode='23514'; end if;
  select array_agg(e.id order by e.id),count(distinct e.id)::integer into ids,distinct_lines
    from jsonb_to_recordset(p_lines) as e(id uuid,approved integer,ok integer,maintenance integer,missing integer);
  if distinct_lines<>total then raise exception 'Choose each serial once; every selected line must have an ID.' using errcode='23514'; end if;

  -- Deterministic line -> parent -> advisory -> stock lock order, matching Receive.
  perform i.id from hems_branch_internal.equipment_list_items i where i.list_id=p_list_id and i.id=any(ids) order by i.id for update;
  get diagnostics locked=row_count;
  if locked<>total then raise exception 'Some selected equipment is no longer on this list. Refresh before receiving.' using errcode='40001'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=p_list_id for update;
  if not found or parent.list_type::text<>'local_event' or parent.status::text not in ('active','partially_returned') then
    raise exception 'Bulk Receive is available only for an active Local Event.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);

  -- Validate EVERY selected line before the first call to the existing Receive RPC.
  select i.display_name || ' · ID ' || coalesce(i.metadata->>'unit_no',left(i.inventory_record_id::text,8))
    || ' · Serial ' || coalesce(nullif(i.serial_number,''),'—') into conflict_name from hems_branch_internal.equipment_list_items i
    join jsonb_to_recordset(p_lines) as e(id uuid,approved integer,ok integer,maintenance integer,missing integer) on e.id=i.id
    where i.list_id=p_list_id and (
      i.inventory_record_type::text<>'unit' or coalesce(i.metadata->>'custom_item','false')='true'
      or i.approved_quantity is distinct from 1 or i.returned_ok_quantity is distinct from 0
      or i.returned_maintenance_quantity is distinct from 0 or i.missing_quantity is distinct from 0
      or e.approved is distinct from i.approved_quantity or e.ok is distinct from i.returned_ok_quantity
      or e.maintenance is distinct from i.returned_maintenance_quantity or e.missing is distinct from i.missing_quantity)
    order by i.id limit 1;
  if found then
    raise exception 'Selected serial changed: %. Refresh the list; no batch receipt was saved.',conflict_name using errcode='40001';
  end if;
  select count(distinct inventory_record_id)::integer into distinct_units from hems_branch_internal.equipment_list_items where id=any(ids);
  if distinct_units<>total then raise exception 'Duplicate physical serials were found. Review this list.' using errcode='23514'; end if;
  perform u.id from hems_branch_internal.units u join hems_branch_internal.equipment_list_items i on i.inventory_record_id=u.id
    where i.id=any(ids) order by u.id for update of u;
  get diagnostics locked=row_count;
  if locked<>total then raise exception 'A selected inventory unit no longer exists.' using errcode='40001'; end if;
  select count(distinct u.item_id)::integer into models from hems_branch_internal.units u join hems_branch_internal.equipment_list_items i on i.inventory_record_id=u.id where i.id=any(ids);
  if models<>1 or exists(select 1 from hems_branch_internal.units u join hems_branch_internal.equipment_list_items i on i.inventory_record_id=u.id where i.id=any(ids) and u.item_id is null) then
    raise exception 'Select serials from one equipment model per receipt.' using errcode='23514'; end if;
  select i.display_name || ' · ID ' || coalesce(i.metadata->>'unit_no',left(i.inventory_record_id::text,8))
    || ' · Serial ' || coalesce(nullif(i.serial_number,''),'—') || ' (' || coalesce(u.status::text,'unknown') || ')'
    into conflict_name from hems_branch_internal.units u join hems_branch_internal.equipment_list_items i on i.inventory_record_id=u.id
    where i.id=any(ids) and u.status::text is distinct from 'in_use' order by i.id limit 1;
  if found then raise exception 'Selected unit is no longer dispatched: %. Review inventory; nothing was received.',conflict_name using errcode='40001'; end if;
  if exists(select 1 from hems_branch_internal.equipment_list_items other_line join hems_branch_internal.equipment_lists other_list on other_list.id=other_line.list_id
      where other_line.inventory_record_type::text='unit' and other_line.inventory_record_id in
        (select inventory_record_id from hems_branch_internal.equipment_list_items where id=any(ids))
        and other_line.list_id<>p_list_id and other_list.status::text in ('active','partially_returned')
        and other_list.list_type::text not in ('maintenance','transfer_in')
        and other_line.approved_quantity>coalesce(other_line.returned_ok_quantity,0)+coalesce(other_line.returned_maintenance_quantity,0)) then
    raise exception 'A selected serial overlaps another dispatched list. Review the movement before receiving.' using errcode='23514'; end if;
  if exists(select 1 from hems_branch_internal.hems_missing_equipment m where m.inventory_record_type='unit' and m.remaining_quantity>0
      and m.inventory_record_id in (select inventory_record_id from hems_branch_internal.equipment_list_items where id=any(ids))) then
    raise exception 'A selected serial has a Missing hold. Use Recovered for Missing equipment.' using errcode='23514'; end if;

  -- One Postgres transaction: any error on ANY unit rolls back ALL selected units.
  -- Do not catch and continue; do not replace existing stock/maintenance/audit logic.
  for line in select * from hems_branch_internal.equipment_list_items where id=any(ids) order by id loop
    result:=public.return_equipment_list_item(line.id,1,0);
  end loop;
  select status::text into final_status from hems_branch_internal.equipment_lists where id=p_list_id;
  return jsonb_build_object('list_id',p_list_id,'received',total,'list_status',final_status);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_receive_transfer_in_item(uuid,integer,integer)',pg_get_functiondef(to_regprocedure('public.hems_receive_transfer_in_item(uuid,integer,integer)')));
CREATE OR REPLACE FUNCTION public.hems_receive_transfer_in_item(p_list_item_id uuid, p_return_ok_quantity integer, p_return_maintenance_quantity integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; line public.equipment_list_items%rowtype; parent_id uuid;
  capacity integer; remaining integer; amount integer; changed integer; unfinished integer;
begin
 if exists(select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id where i.id=p_list_item_id and l.branch_transfer_id is not null) then return public.hems_receive_branch_transfer(p_list_item_id,p_return_ok_quantity,p_return_maintenance_quantity);end if;
  if auth.uid() is null or not public.is_equipment_list_manager() then raise exception 'Only Warehouse or Admin can receive equipment in Dubai.' using errcode='42501'; end if;
  select list_id into parent_id from hems_branch_internal.equipment_list_items where id=p_list_item_id;
  select * into parent from hems_branch_internal.equipment_lists where id=parent_id for no key update;
  if not found or parent.list_type::text <> 'transfer_in' or parent.status::text not in ('active','partially_returned') then raise exception 'This Transfer In is not awaiting receipt.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into line from hems_branch_internal.equipment_list_items where id=p_list_item_id and list_id=parent.id for update;
  if not found then raise exception 'Incoming item no longer exists.'; end if;
  if p_return_ok_quantity is null or p_return_maintenance_quantity is null or p_return_ok_quantity<0 or p_return_maintenance_quantity<0 then raise exception 'Enter valid received quantities.'; end if;
  amount := p_return_ok_quantity+p_return_maintenance_quantity;
  remaining := greatest(0,line.approved_quantity-coalesce(line.returned_ok_quantity,0)-coalesce(line.returned_maintenance_quantity,0));
  if amount<1 or amount>remaining then raise exception 'Only % incoming unit(s) remain.',remaining using errcode='23514'; end if;
  capacity := public.hems_ksa_capacity(line.inventory_record_type::text,line.inventory_record_id);
  if amount>capacity then raise exception 'KSA stock changed. Review this incoming item.' using errcode='40001'; end if;
  if line.inventory_record_type::text='unit' then
    if amount<>1 then raise exception 'A serial number has quantity 1.'; end if;
    if p_return_maintenance_quantity=1 then
      update hems_branch_internal.units set status='maintenance' where id=line.inventory_record_id and status::text='in_ksa';
    else
      update hems_branch_internal.units set status='available' where id=line.inventory_record_id and status::text='in_ksa';
    end if;
  elsif line.inventory_record_type::text='matrix_model' then
    update hems_branch_internal.matrix_models set in_ksa_qty=coalesce(in_ksa_qty,0)-amount,maintenance_qty=coalesce(maintenance_qty,0)+p_return_maintenance_quantity where id=line.inventory_record_id and coalesce(in_ksa_qty,0)>=amount;
  elsif line.inventory_record_type::text='matrix_row' then
    update hems_branch_internal.matrix_rows set in_ksa_qty=coalesce(in_ksa_qty,0)-amount,maintenance_qty=coalesce(maintenance_qty,0)+p_return_maintenance_quantity,
      available_qty=case when coalesce(line.metadata->>'matrix_source','')<>'generic' then greatest(0,coalesce(qty,0)-coalesce(in_ksa_qty,0)+amount-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)-p_return_maintenance_quantity) else available_qty end
      where id=line.inventory_record_id and coalesce(in_ksa_qty,0)>=amount;
  else raise exception 'Only inventory equipment can be received.'; end if;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'Stock changed. Refresh before receiving.' using errcode='40001'; end if;
  update hems_branch_internal.equipment_list_items set returned_ok_quantity=coalesce(returned_ok_quantity,0)+p_return_ok_quantity,
    returned_maintenance_quantity=coalesce(returned_maintenance_quantity,0)+p_return_maintenance_quantity,
    transfer_received_quantity=coalesce(transfer_received_quantity,0)+amount,transfer_received_at=now(),transfer_received_by=auth.uid(),updated_at=now() where id=line.id;
  select count(*) into unfinished from hems_branch_internal.equipment_list_items where list_id=parent.id
    and inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')<>'true'
    and approved_quantity>coalesce(returned_ok_quantity,0)+coalesce(returned_maintenance_quantity,0);
  if unfinished=0 then
    update hems_branch_internal.equipment_lists set status='closed',closed_at=now(),updated_at=now() where id=parent.id;
  else update hems_branch_internal.equipment_lists set status='partially_returned',updated_at=now() where id=parent.id; end if;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'transfer_in_received',line.display_name || ' received in Dubai',auth.uid(),coalesce((select full_name from public.profiles where id=auth.uid()),'Warehouse'),jsonb_build_object('list_item_id',line.id,'ok_quantity',p_return_ok_quantity,'maintenance_quantity',p_return_maintenance_quantity));
  return jsonb_build_object('id',parent.id,'complete',unfinished=0);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_recover_missing(uuid,integer,integer,text,uuid)',pg_get_functiondef(to_regprocedure('public.hems_recover_missing(uuid,integer,integer,text,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_recover_missing(p_missing_id uuid, p_quantity integer, p_expected_recovered integer, p_note text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare entry public.hems_missing_equipment%rowtype; line public.equipment_list_items%rowtype;
  parent public.equipment_lists%rowtype; receipt public.hems_missing_recoveries%rowtype; actor text; source_parent uuid; changed integer;
  expected_hold bigint;
begin
  if auth.uid() is null or public.is_equipment_list_manager() is not true then raise exception 'Only Admin or Warehouse Manager can recover Missing equipment.' using errcode='42501'; end if;
  if p_request_id is null or p_quantity is null or p_quantity<1 or length(coalesce(p_note,''))>1000 then raise exception 'Enter a positive whole Recovered quantity and a note of at most 1000 characters.' using errcode='23514'; end if;
  -- Nonlocking lookup only; actual checks are repeated after line -> parent locks.
  select * into entry from hems_branch_internal.hems_missing_equipment where id=p_missing_id;
  if not found then raise exception 'Missing record not found.' using errcode='P0002'; end if;
  select * into line from hems_branch_internal.equipment_list_items where id=entry.list_item_id for update;
  if not found then raise exception 'The original equipment line is unavailable.' using errcode='23514'; end if;
  select * into parent from hems_branch_internal.equipment_lists where id=line.list_id for update;
  if not found or parent.list_type::text not in ('local_event','dry_hire') or parent.status::text not in ('active','partially_returned','closed') then raise exception 'The source event is unavailable.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into entry from hems_branch_internal.hems_missing_equipment where id=p_missing_id for update;
  select * into receipt from hems_branch_internal.hems_missing_recoveries where id=p_request_id;
  if found then
    if receipt.missing_id<>entry.id or receipt.quantity<>p_quantity or receipt.recovered_by<>auth.uid() or receipt.note<>btrim(coalesce(p_note,'')) then raise exception 'This recovery request was already used.' using errcode='40001'; end if;
    return jsonb_build_object('id',entry.id,'list_id',parent.id,'already_saved',true);
  end if;
  if p_expected_recovered is distinct from entry.recovered_quantity or p_quantity>entry.quantity-entry.recovered_quantity or p_quantity>line.missing_quantity then raise exception 'Missing quantity changed. Refresh Missing Equipment.' using errcode='40001'; end if;
  expected_hold:=public.hems_missing_expected_hold(line.inventory_record_type::text,line.inventory_record_id);
  if line.inventory_record_type::text='unit' and expected_hold<>1 then raise exception 'Review overlapping unit movements before recovery.' using errcode='23514'; end if;
  select coalesce(nullif(btrim(full_name),''),'Warehouse Manager') into actor from public.profiles where id=auth.uid();
  -- Release the ledger hold first, in this same transaction. Stock triggers still
  -- protect every other unresolved Missing incident for this inventory record.
  update hems_branch_internal.hems_missing_equipment set recovered_quantity=recovered_quantity+p_quantity,recovered_at=now(),
    recovered_by=auth.uid(),recovered_by_name=coalesce(actor,'Warehouse Manager') where id=entry.id;
  if line.inventory_record_type::text='unit' then
    if p_quantity<>1 or line.approved_quantity<>1 then raise exception 'Recover the exact missing serial once.' using errcode='23514'; end if;
    update hems_branch_internal.units set status='available' where id=line.inventory_record_id and status::text='in_use';
  elsif line.inventory_record_type::text='matrix_model' then
    update hems_branch_internal.matrix_models set in_use_qty=in_use_qty-p_quantity where id=line.inventory_record_id and in_use_qty>=greatest(p_quantity,expected_hold);
  elsif line.inventory_record_type::text='matrix_row' then
    select item_id into source_parent from hems_branch_internal.matrix_rows where id=line.inventory_record_id for update;
    if (source_parent is not null) is distinct from (coalesce(line.metadata->>'matrix_source','')='generic') then raise exception 'Inventory source changed.' using errcode='40001'; end if;
    update hems_branch_internal.matrix_rows set in_use_qty=in_use_qty-p_quantity where id=line.inventory_record_id and in_use_qty>=greatest(p_quantity,expected_hold);
  else raise exception 'Unsupported missing stock.' using errcode='23514'; end if;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'Stock counters changed. Recovery was not saved.' using errcode='40001'; end if;
  if line.inventory_record_type::text='matrix_row' and source_parent is null then
    update hems_branch_internal.matrix_rows set available_qty=greatest(0,coalesce(qty,0)-coalesce(maintenance_qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)) where id=line.inventory_record_id;
  end if;
  update hems_branch_internal.equipment_list_items set missing_quantity=missing_quantity-p_quantity,returned_ok_quantity=coalesce(returned_ok_quantity,0)+p_quantity,updated_at=now() where id=line.id;
  insert into public.hems_missing_recoveries(id,missing_id,quantity,note,recovered_by,recovered_by_name)
    values(p_request_id,entry.id,p_quantity,btrim(coalesce(p_note,'')),auth.uid(),coalesce(actor,'Warehouse Manager'));
  update hems_branch_internal.equipment_lists set updated_at=now() where id=parent.id;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'missing_equipment_recovered',line.display_name || ' · ' || p_quantity || ' Recovered',auth.uid(),coalesce(actor,'Warehouse Manager'),
      jsonb_build_object('missing_id',entry.id,'recovery_id',p_request_id,'quantity',p_quantity,'note',btrim(coalesce(p_note,''))));
  return jsonb_build_object('id',entry.id,'list_id',parent.id,'recovered_quantity',entry.recovered_quantity+p_quantity);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_reorder_draft_items(uuid,uuid[],uuid[],text)',pg_get_functiondef(to_regprocedure('public.hems_reorder_draft_items(uuid,uuid[],uuid[],text)')));
CREATE OR REPLACE FUNCTION public.hems_reorder_draft_items(p_list_id uuid, p_item_ids uuid[], p_custom_item_ids uuid[] DEFAULT '{}'::uuid[], p_category text DEFAULT NULL::text)
 RETURNS SETOF equipment_list_items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  parent public.equipment_lists%rowtype;
  actual_count bigint;
  changed_count bigint;
begin
  if auth.uid() is null then
    raise exception 'Sign in to reorder a draft.' using errcode = '42501';
  end if;
  -- Same lock as shared-draft item edits; Submit cannot race this operation.
  select * into parent from hems_branch_internal.equipment_lists where id = p_list_id for no key update;
  if not found or parent.list_type::text = 'maintenance'
    or parent.status::text not in ('draft', 'pending')
    or (parent.status::text = 'draft' and not public.hems_can_edit_equipment_list(p_list_id))
    or (parent.status::text = 'pending' and parent.created_by is distinct from auth.uid()
      and not public.is_equipment_list_manager()) then
    raise exception 'You cannot reorder this draft.' using errcode = '42501';
  end if;
  select count(*) into actual_count from hems_branch_internal.equipment_list_items where list_id = p_list_id;
  if p_item_ids is null or cardinality(p_item_ids) = 0
    or cardinality(p_item_ids) <> actual_count
    or array_position(p_item_ids, null) is not null
    or (select count(distinct id) from unnest(p_item_ids) as requested(id)) <> actual_count
    or exists (
      select 1 from unnest(p_item_ids) as requested(id)
      where not exists (
        select 1 from hems_branch_internal.equipment_list_items i where i.id = requested.id and i.list_id = p_list_id
      )
    ) then
    raise exception 'The draft items changed. Refresh the list and try again.' using errcode = '40001';
  end if;
  if parent.status::text <> 'draft' and coalesce(cardinality(p_custom_item_ids), 0) > 0 then
    raise exception 'After Submit, only equipment order can be changed.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_custom_item_ids), 0) > 0 then
    if p_category is null or p_category not in ('lighting', 'video', 'rigging', 'audio', 'power', 'other')
      or array_position(p_custom_item_ids, null) is not null
      or exists (
        select 1 from unnest(p_custom_item_ids) as requested(id)
        where not exists (
          select 1 from hems_branch_internal.equipment_list_items i where i.id = requested.id
          and i.list_id = p_list_id and i.inventory_record_type::text = 'item' and i.metadata ->> 'custom_item' = 'true'
        )
      ) then
      raise exception 'Only custom items can be moved into another category.' using errcode = '42501';
    end if;
  end if;
  update hems_branch_internal.equipment_list_items as i
    set draft_sort_order = (requested.rank - 1)::integer,
      draft_category = case when i.id = any(coalesce(p_custom_item_ids, '{}'::uuid[])) then p_category else i.draft_category end
    from unnest(p_item_ids) with ordinality as requested(id, rank)
    where i.id = requested.id and i.list_id = p_list_id;
  get diagnostics changed_count = row_count;
  if changed_count <> actual_count then
    raise exception 'The order could not be saved for all draft items.' using errcode = '42501';
  end if;
  return query select i.* from hems_branch_internal.equipment_list_items i
    where i.list_id = p_list_id order by i.draft_sort_order;
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_repair_led_issue(uuid,integer,integer,text)',pg_get_functiondef(to_regprocedure('public.hems_repair_led_issue(uuid,integer,integer,text)')));
CREATE OR REPLACE FUNCTION public.hems_repair_led_issue(p_issue_id uuid, p_quantity integer, p_expected_remaining integer, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_issue public.led_maintenance_logs%rowtype;v_row public.matrix_rows%rowtype;
 v_row_id uuid;v_remaining integer;v_stock_tracked boolean;v_released integer:=0;v_name text;v_note text:=btrim(coalesce(p_note,''));
begin
 if auth.uid() is null or public.can_complete_maintenance_request('video') is not true then
  raise exception 'Only Admin or Head of Video can confirm an LED repair.' using errcode='42501';
 end if;
 if p_quantity is null or p_quantity<=0 or p_expected_remaining is null then
  raise exception 'Enter a positive whole number of cabinets.';
 end if;
 if length(v_note)>2000 then raise exception 'Repair note must be 2000 characters or fewer.'; end if;
 -- Same advisory lock as dispatch. Lock issue logs before the stock row, as Tested does.
 perform pg_catalog.pg_advisory_xact_lock(742193,1);
 select matrix_row_id into v_row_id from hems_branch_internal.led_maintenance_logs where id=p_issue_id;
 if not found then raise exception 'The issue no longer exists.'; end if;
 perform 1 from hems_branch_internal.led_maintenance_logs where matrix_row_id=v_row_id order by created_at,id for update;
 select * into v_issue from hems_branch_internal.led_maintenance_logs where id=p_issue_id and matrix_row_id=v_row_id;
 if not found then raise exception 'The issue changed. Reopen the report and try again.'; end if;
 select * into v_row from hems_branch_internal.matrix_rows where id=v_row_id for update;
 if not found then raise exception 'The LED stock row no longer exists.'; end if;
 v_stock_tracked:=v_issue.problem_type not in ('damaged_housing','hub_card_problem');
 v_remaining:=case when v_stock_tracked then v_issue.stock_quantity else greatest(0,v_issue.qty-v_issue.repaired_quantity) end;
 if v_remaining=0 then
  return jsonb_build_object('issue',to_jsonb(v_issue),'row',to_jsonb(v_row),'released_quantity',0,'already_repaired',true);
 end if;
 if v_remaining<>p_expected_remaining then
  raise exception 'This issue was updated by another user. Refresh it before confirming another repair.';
 end if;
 if p_quantity>v_remaining then raise exception 'Repaired quantity exceeds the remaining issue quantity.'; end if;
 -- Cabinet repair requests identify a stock row, not the individual issue/panel.
 -- Avoid guessing which panels are external: finish Received/Tested for this row first.
 -- HEMS_LED_INDEPENDENT_REPORTS_V1: only an independently-created summary can bypass the old row-wide block.
 if public.hems_open_repair_quantity('matrix_row',v_row_id)>0 and
   public.hems_led_issue_has_independent_scope(v_issue.id) is not true then
  raise exception 'This report may include panels assigned to an external repair. Complete Received / Tested for those panels first.';
 end if;
 if v_stock_tracked and coalesce(v_row.maintenance_qty,0)-p_quantity<public.hems_open_repair_quantity('matrix_row',v_row_id) then
  raise exception 'Repair / stock mismatch. External repair quantities must remain in Maintenance.';
 end if;
 if v_stock_tracked then
  if coalesce(v_row.maintenance_qty,0)<p_quantity then
   raise exception 'Repair / stock mismatch. Review Maintenance stock before confirming repair.';
  end if;
  v_released:=p_quantity;
 end if;
 select coalesce(nullif(btrim(full_name),''),'Unknown User') into v_name from public.profiles where id=auth.uid();
 perform pg_catalog.set_config('hems.testing_led_stock','on',true);
 perform pg_catalog.set_config('hems.led_repair_action','repaired',true);
 perform pg_catalog.set_config('hems.led_repair_note',v_note,true);
 if v_stock_tracked then
  -- Trigger records repaired counters/history. This RPC applies the physical stock delta once.
  update hems_branch_internal.led_maintenance_logs set stock_quantity=stock_quantity-p_quantity
   where id=p_issue_id returning * into v_issue;
  update hems_branch_internal.matrix_rows set maintenance_qty=maintenance_qty-p_quantity,
   available_qty=greatest(0,coalesce(qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)-(maintenance_qty-p_quantity))
   where id=v_row_id returning * into v_row;
 else
  update hems_branch_internal.led_maintenance_logs set repaired_quantity=repaired_quantity+p_quantity,
   repaired_at=now(),repaired_by=auth.uid() where id=p_issue_id returning * into v_issue;
  insert into public.led_issue_repairs(issue_id,matrix_row_id,quantity,released_quantity,action,actor_id,actor_name,note)
   values(p_issue_id,v_row_id,p_quantity,0,'repaired',auth.uid(),coalesce(v_name,'Unknown User'),v_note);
 end if;
 perform pg_catalog.set_config('hems.testing_led_stock','off',true);
 perform pg_catalog.set_config('hems.led_repair_action','',true);
 perform pg_catalog.set_config('hems.led_repair_note','',true);
 return jsonb_build_object('issue',to_jsonb(v_issue),'row',to_jsonb(v_row),'released_quantity',v_released,'already_repaired',false);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_repair_status()',pg_get_functiondef(to_regprocedure('public.hems_repair_status()')));
CREATE OR REPLACE FUNCTION public.hems_repair_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null then raise exception 'You must be signed in.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
   'id',r.id,'list_id',r.list_id,'parent_record_id',r.parent_record_id,
   'inventory_record_type',r.inventory_record_type,'inventory_record_id',r.inventory_record_id,
   'reference',l.reference,'quantity',r.quantity-r.tested_quantity,
   'phase',case when r.status='received' and r.received_quantity>r.tested_quantity then 'received' else 'sent' end,
   'label',case when r.status='received' and r.received_quantity>r.tested_quantity
     then 'Received · Awaiting Testing'
     else 'At '||coalesce(nullif(btrim(l.repair_company),''),nullif(btrim(r.metadata->>'repair_company'),''),'External Company')||' for Repair' end,
   'stock_conflict',case when r.inventory_record_type='unit' then
     not public.hems_repair_unit_is_consistent(r.id)
     or not exists(select 1 from hems_branch_internal.units u where u.id=r.inventory_record_id and u.status='maintenance')
     when r.inventory_record_type='matrix_model' then not exists(select 1 from hems_branch_internal.matrix_models m
       where m.id=r.inventory_record_id and coalesce(m.maintenance_qty,0)>=public.hems_open_repair_quantity('matrix_model',m.id))
     else not exists(select 1 from hems_branch_internal.matrix_rows mr
       where mr.id=r.inventory_record_id and coalesce(mr.maintenance_qty,0)>=public.hems_open_repair_quantity('matrix_row',mr.id)) end
 ) order by r.created_at,r.id)
 from hems_branch_internal.maintenance_requests r join hems_branch_internal.equipment_lists l on l.id=r.list_id
 where r.source_type='maintenance' and r.status in ('sent','received')
   and r.quantity>r.tested_quantity and l.status='active' and l.list_type='maintenance'),'[]'::jsonb);
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_repair_unit_is_consistent(uuid)',pg_get_functiondef(to_regprocedure('public.hems_repair_unit_is_consistent(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_repair_unit_is_consistent(p_request_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from hems_branch_internal.maintenance_requests r
  join hems_branch_internal.units u on u.id=r.inventory_record_id
  join hems_branch_internal.equipment_list_items i on i.id=r.list_item_id
  where r.id=p_request_id and r.inventory_record_type='unit' and r.quantity=1
    and i.list_id=r.list_id and i.inventory_record_type='unit'
    and i.inventory_record_id=u.id
    and (r.parent_record_id is null or r.parent_record_id=u.item_id)
    and (nullif(btrim(r.serial_number),'') is null or btrim(r.serial_number)=btrim(u.serial))
    and u.status in ('available','maintenance')
    and not exists (
      select 1 from hems_branch_internal.maintenance_requests other
      join hems_branch_internal.equipment_lists ol on ol.id=other.list_id
      where other.id<>r.id and other.inventory_record_type='unit'
        and other.inventory_record_id=u.id and other.source_type='maintenance'
        and other.status in ('sent','received') and other.quantity>other.tested_quantity
        and ol.status='active' and ol.list_type='maintenance'
    )
    and not exists (
      select 1 from hems_branch_internal.equipment_list_items mi
      join hems_branch_internal.equipment_lists ml on ml.id=mi.list_id
      where mi.inventory_record_type='unit' and mi.inventory_record_id=u.id
        and ml.list_type<>'maintenance' and ml.status in ('active','partially_returned')
        and coalesce(mi.approved_quantity,0)>
          coalesce(mi.returned_ok_quantity,0)+coalesce(mi.returned_maintenance_quantity,0)
    )
 );
$function$
;
insert into hems_branch_internal.original_routines values('hems_reservation_target_period(jsonb,boolean)',pg_get_functiondef(to_regprocedure('public.hems_reservation_target_period(jsonb,boolean)')));
CREATE OR REPLACE FUNCTION public.hems_reservation_target_period(p_list jsonb, p_require_dates boolean DEFAULT false)
 RETURNS daterange
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare span daterange:=public.hems_reservation_period(p_list,p_require_dates);
  today date:=(now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date;
begin
  if p_list->>'status' in ('active','partially_returned') and not lower_inf(span) and not upper_inf(span) then
    span:=daterange(least(lower(span),today),greatest(upper(span),today+1),'[)');
  end if;
  return span;
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text)',pg_get_functiondef(to_regprocedure('public.hems_save_calendar_event_details(uuid,integer,uuid,text,jsonb,text,text,text)')));
CREATE OR REPLACE FUNCTION public.hems_save_calendar_event_details(p_event_id uuid, p_expected_revision integer, p_request_id uuid, p_event_type text, p_days jsonb, p_client_name text, p_venue text, p_location_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
begin
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Only the event creator or Admin can edit this event.' using errcode='42501'; end if;
  if p_request_id is null or p_expected_revision is null then raise exception 'Reload the event before saving.' using errcode='23514'; end if;
  details:=public.hems_calendar_details_payload(p_event_type,p_client_name,p_venue,p_location_url);fingerprint:=md5(details::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select details_hash into prior_hash from hems_branch_internal.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;had_request:=found;
  -- The original daily Save owns row locking, permission recheck, revision,
  -- request identity, phase validation, history and legacy conversion checks.
  result:=public.hems_save_calendar_event_schedule(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This save request was already used with different client or location details.' using errcode='40001'; end if;
    return result;
  end if;
  update hems_branch_internal.hems_calendar_events set client_name=details->>'client_name',venue=details->>'venue',location_url=details->>'location_url' where id=p_event_id;
  state:=public.hems_calendar_event_schedule(p_event_id);
  update hems_branch_internal.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_event_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',(result->>'saved_revision')::integer);
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text)',pg_get_functiondef(to_regprocedure('public.hems_save_calendar_event_full_details(uuid,integer,uuid,text,jsonb,text,text,text,text,text)')));
CREATE OR REPLACE FUNCTION public.hems_save_calendar_event_full_details(p_event_id uuid, p_expected_revision integer, p_request_id uuid, p_event_type text, p_days jsonb, p_client_name text, p_venue text, p_location_url text, p_title text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare details jsonb; fingerprint text; prior_hash text; had_request boolean; result jsonb; state jsonb;
  title_value text:=btrim(coalesce(p_title,'')); note_value text:=btrim(coalesce(p_note,''));
begin
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Only Admin or Project Manager can edit this event.' using errcode='42501'; end if;
  if p_request_id is null or p_expected_revision is null or p_expected_revision<0 then raise exception 'Reload the event before saving.' using errcode='23514'; end if;
  if length(title_value) not between 1 and 160 or length(note_value)>2000 then raise exception 'Enter a name up to 160 characters and notes up to 2000.' using errcode='23514'; end if;
  details:=public.hems_calendar_details_payload(p_event_type,p_client_name,p_venue,p_location_url)||jsonb_build_object('title',title_value,'note',note_value);
  fingerprint:=md5(details::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select details_hash into prior_hash from hems_branch_internal.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;had_request:=found;
  -- Existing Save validates every phase/date, actor, revision, request identity,
  -- event type, legacy links and before/after audit. No equipment stock is written.
  result:=public.hems_save_calendar_event_schedule(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This save request was used with different event details. Reload before saving.' using errcode='40001'; end if;
    return result;
  end if;
  update hems_branch_internal.hems_calendar_events set title=title_value,note=note_value,client_name=details->>'client_name',venue=details->>'venue',location_url=details->>'location_url' where id=p_event_id;
  state:=public.hems_calendar_event_schedule(p_event_id);
  update hems_branch_internal.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_event_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',(result->>'saved_revision')::integer);
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb)',pg_get_functiondef(to_regprocedure('public.hems_save_calendar_event_schedule(uuid,integer,uuid,text,jsonb)')));
CREATE OR REPLACE FUNCTION public.hems_save_calendar_event_schedule(p_event_id uuid, p_expected_revision integer, p_request_id uuid, p_event_type text, p_days jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=auth.uid(); saved public.hems_calendar_events%rowtype; previous public.hems_calendar_schedule_changes%rowtype;
  days jsonb; fingerprint text; first_date date; last_date date; show_date_value date; before_state jsonb; after_state jsonb; actor_name text;
begin
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Only the event creator or Admin can edit this schedule.' using errcode='42501'; end if;
  if p_request_id is null or p_expected_revision is null or p_expected_revision<0 then raise exception 'Refresh the schedule before saving.' using errcode='23514'; end if;
  days:=public.hems_calendar_schedule_payload(p_event_type,p_days);
  fingerprint:=md5(jsonb_build_object('type',p_event_type,'days',days,'expected_revision',p_expected_revision)::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar-edit:'||p_event_id::text,0));
  select * into saved from hems_branch_internal.hems_calendar_events where id=p_event_id for update;
  if not found then raise exception 'This event no longer exists.' using errcode='23514'; end if;
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Your schedule access changed. Reload before saving.' using errcode='42501'; end if;
  select * into previous from hems_branch_internal.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;
  if found then
    if previous.actor_id is distinct from actor then raise exception 'This save request belongs to another user.' using errcode='42501'; end if;
    if previous.action<>'schedule_saved' or previous.payload_hash<>fingerprint then raise exception 'This save request was used with different details.' using errcode='40001'; end if;
    return public.hems_calendar_event_schedule(saved.id)||jsonb_build_object('request_id',p_request_id,'saved_revision',(previous.after_state->'event'->>'schedule_revision')::integer);
  end if;
  if saved.schedule_revision<>p_expected_revision then raise exception 'Another user changed this schedule. Reload before saving.' using errcode='40001'; end if;
  if saved.event_type is not null and saved.event_type<>p_event_type then raise exception 'Keep the existing event type.' using errcode='23514'; end if;
  if exists(select 1 from hems_branch_internal.equipment_lists where calendar_event_id=saved.id and list_type::text<>p_event_type) then raise exception 'Linked equipment lists use another type. Keep this event unchanged and review its links.' using errcode='23514'; end if;
  before_state:=public.hems_calendar_event_schedule(saved.id);
  select min((row->>'date')::date),max((row->>'date')::date+case when (row->>'end_next_day')::boolean then 1 else 0 end),min((row->>'date')::date) filter(where row->>'phase'='show')
    into first_date,last_date,show_date_value from jsonb_array_elements(days) row;
  -- Replace only this authorized event's planning rows. Full before/after data
  -- is retained below. No equipment-list dates or inventory counters are touched.
  delete from hems_branch_internal.hems_calendar_event_days where event_id=saved.id;
  update hems_branch_internal.hems_calendar_events set event_type=p_event_type,show_date=show_date_value,start_date=first_date,end_date=last_date,schedule_mode='daily',schedule_revision=schedule_revision+1
    where id=saved.id returning * into saved;
  insert into public.hems_calendar_event_days(event_id,phase,event_date,start_time,end_time,end_next_day)
    select saved.id,row->>'phase',(row->>'date')::date,row->>'start_time',row->>'end_time',(row->>'end_next_day')::boolean from jsonb_array_elements(days) row;
  after_state:=public.hems_calendar_event_schedule(saved.id);
  select coalesce(nullif(btrim(full_name),''),'A team member') into actor_name from public.profiles where id=actor;
  insert into public.hems_calendar_schedule_changes(event_id,request_id,action,payload_hash,before_state,after_state,actor_id,actor_name)
    values(saved.id,p_request_id,'schedule_saved',fingerprint,before_state,after_state,actor,coalesce(actor_name,'A team member'));
  return after_state||jsonb_build_object('request_id',p_request_id,'saved_revision',saved.schedule_revision);
end;
$function$
;
insert into hems_branch_internal.original_routines values('hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)',pg_get_functiondef(to_regprocedure('public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)')));
CREATE OR REPLACE FUNCTION public.hems_save_led_panel_summary(p_report_id uuid, p_faulty_cabinets integer, p_fault_counts jsonb, p_note text, p_photos text[], p_expected_revision integer, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if length(note_value)>4000 or cardinality(photos)>24 or coalesce(array_ndims(photos),1)>1 then raise exception 'Use a note up to 4000 characters and at most 24 photos.'; end if;
  if exists(select 1 from unnest(photos) photo where photo is null or length(photo)>1500 or photo !~ '^https://') then
    raise exception 'Report photos must be uploaded image links.';
  end if;
  fingerprint:=md5(jsonb_build_object('faulty',p_faulty_cabinets,'counts',counts,'note',note_value,'photos',to_jsonb(photos))::text);
  -- Same serialization and lock ordering as dispatch, repair and external Tested.
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select matrix_row_id into row_id from hems_branch_internal.led_event_reports where id=p_report_id;
  if not found then raise exception 'This event report no longer exists.'; end if;
  perform 1 from hems_branch_internal.led_maintenance_logs where matrix_row_id=row_id order by created_at,id for update;
  select * into report from hems_branch_internal.led_event_reports where id=p_report_id for update;
  select * into stock from hems_branch_internal.matrix_rows where id=row_id for update;
  if not found then raise exception 'The LED stock row no longer exists.'; end if;
  select * into previous_request from hems_branch_internal.led_report_summary_changes where report_id=p_report_id and request_id=p_request_id;
  if found then
    if previous_request.payload_hash<>fingerprint then raise exception 'This save request was already used. Refresh the report.' using errcode='40001'; end if;
    return public.hems_led_panel_summary(p_report_id);
  end if;
  if report.summary_revision<>p_expected_revision then raise exception 'Another user changed this report. Refresh before saving.' using errcode='40001'; end if;
  if p_faulty_cabinets>report.event_quantity then raise exception 'Faulty panels cannot exceed the cabinets sent to this event.' using errcode='23514'; end if;
  select * into ledger from hems_branch_internal.led_maintenance_logs where event_report_id=p_report_id and is_report_summary;
  if p_faulty_cabinets<coalesce(ledger.repaired_quantity,0) then raise exception 'Faulty total cannot be less than the already repaired panels. Repair history is kept.'; end if;
  if report.stock_mode='legacy_issues' and exists(select 1 from hems_branch_internal.led_maintenance_logs x where x.event_report_id=p_report_id
    and (x.repaired_quantity>0 or exists(select 1 from hems_branch_internal.led_issue_repairs h where h.issue_id=x.id))) then
    raise exception 'This previous report already has repair/Tested history. Keep it unchanged and review its unique panels before conversion.';
  end if;
  -- HEMS_LED_INDEPENDENT_REPORTS_V1: a new summary adds separate stock; old repair requests stay protected.
  if public.hems_open_repair_quantity('matrix_row',row_id)>0 and (
    report.stock_mode='legacy_issues' or
    (p_faulty_cabinets<>report.faulty_cabinets and ledger.id is not null
      and public.hems_led_issue_has_independent_scope(ledger.id) is not true)
  ) then
    raise exception 'This report may include panels assigned to an external repair. Complete Received / Tested before changing its affected total.';
  end if;
  select coalesce(sum(stock_quantity),0)::integer,coalesce(jsonb_agg(jsonb_build_object('id',id,'stock_quantity',stock_quantity,'qty',qty,'problem_type',problem_type)),'[]'::jsonb)
    into old_reserved,old_logs from hems_branch_internal.led_maintenance_logs where event_report_id=p_report_id;
  before_state:=jsonb_build_object('stock_mode',report.stock_mode,'faulty_cabinets',report.faulty_cabinets,'reserved',old_reserved,
    'fault_counts',report.fault_counts,'note',report.summary_note,'photos',to_jsonb(report.summary_photos),'logs',old_logs);
  select coalesce(nullif(btrim(full_name),''),'Unknown User') into actor from public.profiles where id=auth.uid();
  perform pg_catalog.set_config('hems.led_summary_save','on',true);
  if report.stock_mode='legacy_issues' then
    -- Explicit user-confirmed unique total. Release duplicate old stock without
    -- deleting/retyping old issues or fabricating Repaired events.
    update hems_branch_internal.led_maintenance_logs set counts_stock=false where event_report_id=p_report_id and not is_report_summary;
  end if;
  if ledger.id is null and p_faulty_cabinets>0 then
    insert into public.led_maintenance_logs(matrix_row_id,event_report_id,problem_type,qty,is_report_summary,created_by,note)
      values(row_id,p_report_id,'dead_pixels',p_faulty_cabinets,true,coalesce(actor,'Unknown User'),'Unique faulty panels (report summary; not a Dead Pixels count)');
  elsif ledger.id is not null and p_faulty_cabinets=0 then
    -- Only an un-repaired, mistaken summary may be cleared; audit retains it.
    if exists(select 1 from hems_branch_internal.led_issue_repairs where issue_id=ledger.id) then raise exception 'A summary with repair history cannot be cleared.'; end if;
    delete from hems_branch_internal.led_maintenance_logs where id=ledger.id;
  elsif ledger.id is not null and p_faulty_cabinets<>ledger.qty then
    update hems_branch_internal.led_maintenance_logs set qty=p_faulty_cabinets where id=ledger.id;
  end if;
  update hems_branch_internal.led_event_reports set stock_mode='panel_summary',faulty_cabinets=p_faulty_cabinets,fault_counts=counts,
    summary_note=note_value,summary_photos=photos,summary_revision=summary_revision+1 where id=p_report_id returning * into report;
  perform pg_catalog.set_config('hems.led_summary_save','off',true);
  select coalesce(sum(stock_quantity),0)::integer into new_reserved from hems_branch_internal.led_maintenance_logs where event_report_id=p_report_id;
  after_state:=jsonb_build_object('stock_mode',report.stock_mode,'faulty_cabinets',report.faulty_cabinets,'reserved',new_reserved,
    'fault_counts',counts,'note',note_value,'photos',to_jsonb(photos),'revision',report.summary_revision);
  insert into public.led_report_summary_changes(report_id,request_id,payload_hash,before_state,after_state,actor_id,actor_name)
    values(p_report_id,p_request_id,fingerprint,before_state,after_state,auth.uid(),coalesce(actor,'Unknown User'));
  return public.hems_led_panel_summary(p_report_id);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_set_inventory_packing(text,uuid,integer)',pg_get_functiondef(to_regprocedure('public.hems_set_inventory_packing(text,uuid,integer)')));
CREATE OR REPLACE FUNCTION public.hems_set_inventory_packing(p_record_type text, p_record_id uuid, p_pcs_per_box integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare changed integer;
begin
  perform public.hems_serialization_admin();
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
insert into hems_branch_internal.original_routines values('hems_set_item_serialized(uuid,boolean,boolean)',pg_get_functiondef(to_regprocedure('public.hems_set_item_serialized(uuid,boolean,boolean)')));
CREATE OR REPLACE FUNCTION public.hems_set_item_serialized(p_record_id uuid, p_serialized boolean, p_confirm_delete boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare original public.items%rowtype; model public.matrix_models%rowtype;
  unit_ids uuid[]; category_id uuid; total integer; maintenance integer; ksa integer;
  fk record; referenced boolean;
begin
  perform public.hems_serialization_admin();
  if p_serialized is null then raise exception 'Choose Serialized or quantity only.'; end if;
  -- Rare administrative conversion: serialize it against list inserts/dispatch,
  -- including stale clients. No browser can select a unit between check and delete.
  perform set_config('lock_timeout','5s',true);
  lock table public.equipment_lists,public.equipment_list_items,public.items,public.units,public.matrix_models in share row exclusive mode;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into original from hems_branch_internal.items where id=p_record_id for update;
  if found then
    perform public.hems_assert_switchable_subcategory(original.subcategory_id);
    if p_serialized then return jsonb_build_object('id',p_record_id,'serialized',true); end if;
    if p_confirm_delete is not true then raise exception 'Confirm permanent deletion of serial numbers and report data first.' using errcode='23514'; end if;
    if exists(select 1 from hems_branch_internal.matrix_models where id=p_record_id) then raise exception 'Inventory ID conflict. Nothing was converted.'; end if;
    select coalesce(array_agg(id),'{}'::uuid[]),count(*)::integer,
      count(*) filter(where status::text='maintenance')::integer,
      count(*) filter(where status::text='in_ksa')::integer
      into unit_ids,total,maintenance,ksa from hems_branch_internal.units where item_id=p_record_id;
    perform public.hems_assert_serialization_unlinked(p_record_id,unit_ids);
    if exists(select 1 from hems_branch_internal.units where item_id=p_record_id and coalesce(status::text,'available') not in ('available','maintenance','in_ksa')) then
      raise exception 'Some units are dispatched or have an unsupported stock status. Resolve them before converting.' using errcode='23514'; end if;
    -- Never cascade-delete unknown report/audit dependencies. Known units are
    -- the only child records we intentionally delete from the original item.
    for fk in select c.conrelid::regclass as relation,a.attname as column_name,c.confrelid,
        cardinality(c.conkey) as keys
      from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
      where c.contype='f' and c.confrelid in ('public.items'::regclass,'public.units'::regclass)
        and not(c.conrelid='public.units'::regclass and c.confrelid='public.items'::regclass)
    loop
      if fk.keys<>1 then raise exception 'A custom inventory dependency needs review before conversion.'; end if;
      if fk.confrelid='public.units'::regclass then
        execute format('select exists(select 1 from %s where %I=any($1))',fk.relation,fk.column_name) into referenced using unit_ids;
      else
        execute format('select exists(select 1 from %s where %I=$1)',fk.relation,fk.column_name) into referenced using p_record_id;
      end if;
      if referenced then raise exception 'Inventory history in % still references this item. Nothing was deleted.',fk.relation using errcode='23514'; end if;
    end loop;
    category_id:=public.hems_assert_switchable_subcategory(original.subcategory_id);
    insert into public.matrix_models(id,category_id,subcategory_id,name,block_name,description,photo_data,item_type,total_qty,in_use_qty,maintenance_qty,in_ksa_qty,quantity_only)
      values(original.id,category_id,original.subcategory_id,original.name,original.fixture_type,original.description,original.photo_url,'unit',total,0,maintenance,ksa,true);
    delete from hems_branch_internal.units where item_id=p_record_id;
    delete from hems_branch_internal.items where id=p_record_id;
    -- Existing closed list snapshots are intentionally NOT edited or deleted.
    return jsonb_build_object('id',p_record_id,'serialized',false,'quantity',total);
  end if;
  select * into model from hems_branch_internal.matrix_models where id=p_record_id and quantity_only for update;
  if not found then raise exception 'This item no longer exists or is not switchable.' using errcode='23514'; end if;
  perform public.hems_assert_switchable_subcategory(model.subcategory_id);
  if not p_serialized then return jsonb_build_object('id',p_record_id,'serialized',false); end if;
  perform public.hems_assert_serialization_unlinked(p_record_id,'{}'::uuid[]);
  if model.item_type::text<>'unit' or coalesce(model.in_use_qty,0)<>0
    or exists(select 1 from hems_branch_internal.matrix_rows where item_id=p_record_id or model_id=p_record_id) then
    raise exception 'This item has dispatched stock or child rows. Nothing was converted.' using errcode='23514'; end if;
  perform public.hems_assert_quantity_no_dependencies(p_record_id);
  total:=coalesce(model.total_qty,0); maintenance:=coalesce(model.maintenance_qty,0); ksa:=coalesce(model.in_ksa_qty,0);
  if total<0 or maintenance<0 or ksa<0 or total<maintenance+ksa or total>10000 then raise exception 'Review this item''s stock counts before converting.'; end if;
  insert into public.items(id,subcategory_id,name,fixture_type,description,photo_url)
    values(model.id,model.subcategory_id,model.name,model.block_name,model.description,model.photo_data);
  insert into public.units(item_id,unit_no,serial,status)
    select p_record_id,n,null,case when n<=maintenance then 'maintenance' when n<=maintenance+ksa then 'in_ksa' else 'available' end
      from generate_series(1,total) n;
  delete from hems_branch_internal.matrix_models where id=p_record_id and quantity_only;
  return jsonb_build_object('id',p_record_id,'serialized',true,'quantity',total);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_set_led_event_testing_date(uuid,date)',pg_get_functiondef(to_regprocedure('public.hems_set_led_event_testing_date(uuid,date)')));
CREATE OR REPLACE FUNCTION public.hems_set_led_event_testing_date(p_report_id uuid, p_testing_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare saved public.led_event_reports%rowtype;
begin
  if auth.uid() is null or public.can_complete_maintenance_request('video') is not true then
    raise exception 'Only Admin or Head of Video can edit LED testing dates.' using errcode='42501';
  end if;
  if p_testing_date is null then raise exception 'Choose a testing date.' using errcode='23514'; end if;
  update hems_branch_internal.led_event_reports set testing_date=p_testing_date where id=p_report_id returning * into saved;
  if not found then raise exception 'This event report no longer exists.' using errcode='23514'; end if;
  return to_jsonb(saved);
end; $function$
;
insert into hems_branch_internal.original_routines values('hems_set_led_report_testing_date(uuid,date)',pg_get_functiondef(to_regprocedure('public.hems_set_led_report_testing_date(uuid,date)')));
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
  select lower(btrim(coalesce(p.role::text, ''))), lower(btrim(coalesce(p.department::text, '')))
    into v_role, v_department from public.profiles p where p.id = auth.uid();
  if not (coalesce(v_role, '') = 'admin'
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
insert into hems_branch_internal.original_routines values('hems_sync_offline_draft(uuid,uuid,jsonb,jsonb,jsonb,jsonb)',pg_get_functiondef(to_regprocedure('public.hems_sync_offline_draft(uuid,uuid,jsonb,jsonb,jsonb,jsonb)')));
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
  select lower(trim(p.role::text)) into role_name from public.profiles p where p.id=caller;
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
      or (header.list_type::text='internal_use' and role_name not in ('admin','warehouse_manager'))
      or (header.list_type::text='maintenance' and role_name not in ('admin','warehouse_manager','head')) then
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
insert into hems_branch_internal.original_routines values('hems_unit_has_open_repair(uuid)',pg_get_functiondef(to_regprocedure('public.hems_unit_has_open_repair(uuid)')));
CREATE OR REPLACE FUNCTION public.hems_unit_has_open_repair(p_unit_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from hems_branch_internal.maintenance_requests r
    join hems_branch_internal.equipment_lists l on l.id=r.list_id
    where r.inventory_record_type='unit' and r.inventory_record_id=p_unit_id
      and r.source_type='maintenance' and r.status in ('sent','received')
      and r.quantity>r.tested_quantity and l.list_type='maintenance' and l.status='active'
  );
$function$
;
insert into hems_branch_internal.original_routines values('mark_maintenance_request_reported(uuid)',pg_get_functiondef(to_regprocedure('public.mark_maintenance_request_reported(uuid)')));
CREATE OR REPLACE FUNCTION public.mark_maintenance_request_reported(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_request public.maintenance_requests%rowtype;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select *
  into v_request
  from hems_branch_internal.maintenance_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Maintenance request not found.' using errcode = 'P0002';
  end if;

  if not public.can_complete_maintenance_request(v_request.department) then
    raise exception 'You cannot update this department alert.' using errcode = '42501';
  end if;

  update hems_branch_internal.maintenance_requests
  set
    status = 'reported',
    reported_by = auth.uid(),
    reported_at = v_now,
    updated_at = v_now
  where id = p_request_id;

  return jsonb_build_object(
    'id', p_request_id,
    'status', 'reported',
    'reported_at', v_now
  );
end;
$function$
;
insert into hems_branch_internal.original_routines values('next_equipment_list_reference(text)',pg_get_functiondef(to_regprocedure('public.next_equipment_list_reference(text)')));
CREATE OR REPLACE FUNCTION public.next_equipment_list_reference(p_list_type text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_prefix text;
  v_year integer;
  v_number integer;
begin
  v_prefix := case p_list_type
    when 'dry_hire' then 'DH'
    when 'local_event' then 'EV'
    when 'transfer_out' then 'TO'
    when 'transfer_in' then 'TI'
    when 'internal_use' then 'IU'
    when 'maintenance' then 'MR'
    else null
  end;

  if v_prefix is null then
    raise exception 'Unsupported equipment list type: %', p_list_type;
  end if;

  v_year := extract(year from timezone((case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end), now()))::integer;

  insert into public.equipment_list_reference_counters as reference_counter (
    prefix, reference_year, last_number
  )
  values (v_prefix, v_year, 1)
  on conflict (prefix, reference_year)
  do update set last_number = reference_counter.last_number + 1
  returning last_number into v_number;

  return v_prefix || '-' || v_year::text || '-' || lpad(v_number::text, 4, '0');
end;
$function$
;
insert into hems_branch_internal.original_routines values('receive_maintenance_list_item(uuid)',pg_get_functiondef(to_regprocedure('public.receive_maintenance_list_item(uuid)')));
CREATE OR REPLACE FUNCTION public.receive_maintenance_list_item(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.maintenance_requests%rowtype;l public.equipment_lists%rowtype;
 v_list_id uuid;v_now timestamptz:=now();v_name text;
begin
 if auth.uid() is null then raise exception 'You must be signed in.' using errcode='42501'; end if;
 if public.is_equipment_list_manager() is not true then
  raise exception 'Only Warehouse or Admin can receive repaired equipment.' using errcode='42501'; end if;
 select list_id into v_list_id from hems_branch_internal.maintenance_requests where id=p_request_id and source_type='maintenance';
 if not found then raise exception 'Maintenance request not found.' using errcode='P0002'; end if;
 -- Parent before request: sibling Receive/Test operations serialize without opposite lock order.
 select * into l from hems_branch_internal.equipment_lists where id=v_list_id for update;
 select * into r from hems_branch_internal.maintenance_requests where id=p_request_id and list_id=v_list_id for update;
 if not found then raise exception 'Maintenance request not found.'; end if;
 if r.status='resolved' then return jsonb_build_object('request_id',r.id,'status',r.status,'received_quantity',r.received_quantity); end if;
 if l.list_type<>'maintenance' or l.status<>'active' or r.status not in ('sent','received') then
  raise exception 'This maintenance list is not Active.'; end if;
 if r.inventory_record_type='unit' then
  perform public.hems_lock_repair_unit(r.id);
  update hems_branch_internal.units set status='maintenance' where id=r.inventory_record_id and status='available';
 end if;
 if r.status='received' and r.received_quantity=r.quantity then
  return jsonb_build_object('request_id',r.id,'status',r.status,'received_quantity',r.received_quantity);
 end if;
 update hems_branch_internal.maintenance_requests set received_quantity=quantity,received_at=coalesce(received_at,v_now),
  received_by=auth.uid(),status='received',updated_at=v_now where id=r.id;
 select nullif(btrim(full_name),'') into v_name from public.profiles where id=auth.uid();
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
 values(l.id,'maintenance_received',r.display_name||' received from repair; awaiting test',auth.uid(),coalesce(v_name,'Warehouse Manager'),
  jsonb_build_object('maintenance_request_id',r.id,'quantity',r.quantity));
 return jsonb_build_object('request_id',r.id,'status','received','received_quantity',r.quantity);
end;
$function$
;
insert into hems_branch_internal.original_routines values('return_equipment_list_item(uuid,integer,integer)',pg_get_functiondef(to_regprocedure('public.return_equipment_list_item(uuid,integer,integer)')));
CREATE OR REPLACE FUNCTION public.return_equipment_list_item(p_list_item_id uuid, p_return_ok_quantity integer DEFAULT 0, p_return_maintenance_quantity integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_line public.equipment_list_items%rowtype;
  v_list public.equipment_lists%rowtype;
  v_ok integer := greatest(coalesce(p_return_ok_quantity, 0), 0);
  v_maintenance integer := greatest(coalesce(p_return_maintenance_quantity, 0), 0);
  v_returned integer;
  v_approved integer;
  v_remaining integer;
  v_remaining_after integer;
  v_list_remaining integer;
  v_actor_name text;
  v_category text;
  v_department text;
  v_source_summary text;
  v_report_href text;
  v_request_id uuid;
  v_next_status text;
  v_now timestamptz := now();
begin
 if exists(select 1 from hems_branch_internal.equipment_list_items i join hems_branch_internal.equipment_lists l on l.id=i.list_id where i.id=p_list_item_id and l.branch_transfer_id is not null) then raise exception 'Receive this shipment in the destination branch.';end if;
  if auth.uid() is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  if not public.is_equipment_list_manager() then
    raise exception 'Only a Warehouse Manager or Admin can receive returned equipment.'
      using errcode = '42501';
  end if;

  if v_ok + v_maintenance < 1 then
    raise exception 'Enter at least one returned item.';
  end if;

  select * into v_line
  from hems_branch_internal.equipment_list_items
  where id = p_list_item_id
  for update;

  if not found then
    raise exception 'Equipment list item not found.' using errcode = 'P0002';
  end if;

  select * into v_list
  from hems_branch_internal.equipment_lists
  where id = v_line.list_id
  for update;

  if not found then
    raise exception 'Equipment list not found.' using errcode = 'P0002';
  end if;

  if v_list.status not in ('active', 'partially_returned') then
    raise exception 'Returns are only allowed for Active or Partially Returned lists.';
  end if;

  if v_line.inventory_record_type not in ('unit', 'item', 'matrix_model', 'matrix_row') then
    raise exception 'This inventory record cannot be returned from this screen.';
  end if;

  v_approved := greatest(coalesce(v_line.approved_quantity, 0), 0);
  v_returned := greatest(coalesce(v_line.returned_ok_quantity, 0), 0)
    + greatest(coalesce(v_line.returned_maintenance_quantity, 0), 0);
  v_remaining := greatest(0, v_approved - v_returned - coalesce(v_line.missing_quantity,0));

  if v_ok + v_maintenance > v_remaining then
    raise exception
      'Only % item(s) remain outside the warehouse. Requested return: %.',
      v_remaining,
      v_ok + v_maintenance;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(742193,1);

  if v_line.inventory_record_type = 'item' then
    if v_maintenance > 0 then
      raise exception 'A custom item can only be returned OK.';
    end if;
    -- Custom items are tracked on the list only. They do not mutate Inventory.
  elsif v_line.inventory_record_type = 'unit' then
    if v_remaining <> 1 or v_ok + v_maintenance <> 1 then
      raise exception 'A serialized unit must be returned once as OK or Maintenance.';
    end if;

    update hems_branch_internal.units
    set status = case when v_maintenance = 1 then 'maintenance' else 'available' end
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The serialized inventory unit no longer exists.';
    end if;
  elsif v_line.inventory_record_type = 'matrix_model' then
    update hems_branch_internal.matrix_models
    set
      in_use_qty = greatest(0, coalesce(in_use_qty, 0) - v_ok - v_maintenance),
      maintenance_qty = coalesce(maintenance_qty, 0) + v_maintenance
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The Matrix item no longer exists.';
    end if;
  elsif coalesce(v_line.metadata ->> 'matrix_source', '') = 'generic' then
    update hems_branch_internal.matrix_rows
    set
      in_use_qty = greatest(0, coalesce(in_use_qty, 0) - v_ok - v_maintenance),
      maintenance_qty = coalesce(maintenance_qty, 0) + v_maintenance
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The Matrix row no longer exists.';
    end if;
  else
    update hems_branch_internal.matrix_rows
    set
      in_use_qty = greatest(0, coalesce(in_use_qty, 0) - v_ok - v_maintenance),
      maintenance_qty = coalesce(maintenance_qty, 0) + v_maintenance,
      available_qty = greatest(
        0,
        least(
          greatest(
            0,
            coalesce(qty, 0)
              - coalesce(maintenance_qty, 0)
              - v_maintenance
              - coalesce(in_ksa_qty, 0)
          ),
          coalesce(available_qty, 0) + v_ok
        )
      )
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The LED cabinet row no longer exists.';
    end if;
  end if;

  update hems_branch_internal.equipment_list_items
  set
    returned_ok_quantity = returned_ok_quantity + v_ok,
    returned_maintenance_quantity = returned_maintenance_quantity + v_maintenance,
    updated_at = v_now
  where id = v_line.id;

  v_remaining_after := v_remaining - v_ok - v_maintenance;

  select nullif(btrim(full_name), '') into v_actor_name
  from public.profiles
  where id = auth.uid();

  v_category := lower(coalesce(v_line.metadata ->> 'category', ''));
  v_department := case
    when v_category ~ '(lighting|light)' then 'lighting'
    when v_category ~ '(truss|rigg|hoist|motor)' then 'rigging'
    when v_category ~ '(led|video|project|lens|matrix)' then 'video'
    else 'general'
  end;

  v_source_summary := case v_list.list_type
    when 'dry_hire' then coalesce(nullif(btrim(v_list.client_company), ''), 'Dry Hire')
    when 'local_event' then coalesce(
      nullif(concat_ws(' · ', nullif(btrim(v_list.event_name), ''), nullif(btrim(v_list.venue), '')), ''),
      'Local Event'
    )
    when 'transfer_out' then coalesce(
      nullif(concat_ws(' → ', nullif(btrim(v_list.from_location_name), ''), nullif(btrim(v_list.destination_name), '')), ''),
      'Transfer Out'
    )
    when 'transfer_in' then coalesce(
      nullif(concat_ws(' → ', nullif(btrim(v_list.from_location_name), ''), nullif(btrim(v_list.destination_name), '')), ''),
      'Transfer In'
    )
    else coalesce(
      nullif(concat_ws(' · ', nullif(btrim(v_list.purpose), ''), nullif(btrim(v_list.assigned_to), '')), ''),
      'Internal Use'
    )
  end;

  if v_line.inventory_record_type = 'matrix_row'
    and coalesce(v_line.metadata ->> 'matrix_source', '') <> 'generic' then
    if coalesce(v_line.metadata ->> 'category', '') <> ''
      and coalesce(v_line.metadata ->> 'subcategory', '') <> '' then
      v_report_href := '/inventory/'
        || (v_line.metadata ->> 'category')
        || '/'
        || (v_line.metadata ->> 'subcategory')
        || '/led-report/'
        || v_line.inventory_record_id::text;
    end if;
  elsif v_line.inventory_record_type = 'unit'
    and coalesce(v_line.metadata ->> 'category', '') <> ''
    and coalesce(v_line.metadata ->> 'subcategory', '') <> ''
    and coalesce(v_line.metadata ->> 'item_id', '') <> '' then
    v_report_href := '/inventory/'
      || (v_line.metadata ->> 'category')
      || '/'
      || (v_line.metadata ->> 'subcategory')
      || '/'
      || (v_line.metadata ->> 'item_id');
  elsif coalesce(v_line.metadata ->> 'category', '') <> ''
    and coalesce(v_line.metadata ->> 'subcategory', '') <> '' then
    v_report_href := '/inventory/'
      || (v_line.metadata ->> 'category')
      || '/'
      || (v_line.metadata ->> 'subcategory');
  end if;

  if v_maintenance > 0 then
    insert into public.maintenance_requests (
      list_id, list_item_id, inventory_record_type, inventory_record_id,
      parent_record_id, display_name, serial_number, quantity, department,
      source_reference, source_type, source_summary, report_href, created_by,
      created_by_name, metadata
    )
    values (
      v_list.id, v_line.id, v_line.inventory_record_type,
      v_line.inventory_record_id, v_line.parent_record_id,
      v_line.display_name, v_line.serial_number, v_maintenance, v_department,
      v_list.reference, v_list.list_type, v_source_summary, v_report_href,
      auth.uid(), coalesce(v_actor_name, 'Warehouse Manager'),
      jsonb_build_object(
        'list_reference', v_list.reference,
        'list_type', v_list.list_type,
        'source_summary', v_source_summary,
        'equipment_metadata', v_line.metadata
      )
    )
    returning id into v_request_id;
  end if;

  select coalesce(
    sum(
      greatest(
        0,
        approved_quantity - returned_ok_quantity - returned_maintenance_quantity - missing_quantity
      )
    ),
    0
  )::integer
  into v_list_remaining
  from hems_branch_internal.equipment_list_items
  where list_id = v_list.id and inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')<>'true';

  v_next_status := case
    when v_list_remaining = 0 then 'closed'
    else 'partially_returned'
  end;

  update hems_branch_internal.equipment_lists
  set
    status = v_next_status,
    closed_at = case when v_next_status = 'closed' then v_now else null end,
    updated_at = v_now
  where id = v_list.id;

  insert into public.equipment_list_activity (
    list_id, action, message, actor_id, actor_name, details
  )
  values (
    v_list.id,
    case when v_maintenance > 0 then 'returned_to_maintenance' else 'returned_ok' end,
    case
      when v_maintenance > 0 then
        v_line.display_name || ' returned to Maintenance from ' || v_list.reference
      else
        v_line.display_name || ' returned OK from ' || v_list.reference
    end,
    auth.uid(),
    coalesce(v_actor_name, 'Warehouse Manager'),
    jsonb_build_object(
      'list_item_id', v_line.id,
      'inventory_record_id', v_line.inventory_record_id,
      'returned_ok_quantity', v_ok,
      'returned_maintenance_quantity', v_maintenance,
      'remaining_line_quantity', v_remaining_after,
      'maintenance_request_id', v_request_id
    )
  );

  return jsonb_build_object(
    'list_id', v_list.id,
    'list_item_id', v_line.id,
    'list_status', v_next_status,
    'returned_ok_quantity', v_line.returned_ok_quantity + v_ok,
    'returned_maintenance_quantity',
      v_line.returned_maintenance_quantity + v_maintenance,
    'remaining_line_quantity', v_remaining_after,
    'remaining_list_quantity', v_list_remaining,
    'maintenance_request_id', v_request_id
  );
end;
$function$
;
insert into hems_branch_internal.original_routines values('test_maintenance_list_item(uuid)',pg_get_functiondef(to_regprocedure('public.test_maintenance_list_item(uuid)')));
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
 select list_id into v_list_id from hems_branch_internal.maintenance_requests where id=p_request_id and source_type='maintenance';
 if not found then raise exception 'Maintenance request not found.' using errcode='P0002'; end if;
 select * into l from hems_branch_internal.equipment_lists where id=v_list_id for update;
 select * into r from hems_branch_internal.maintenance_requests where id=p_request_id and list_id=v_list_id for update;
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
  update hems_branch_internal.units set status='available' where id=r.inventory_record_id and status='maintenance';
 else
  if r.inventory_record_type='matrix_model' then
   select * into v_model from hems_branch_internal.matrix_models where id=r.inventory_record_id for update;
   if not found then raise exception 'The Matrix item no longer exists.'; end if;
  else
   -- Issue edits lock their log before the stock row; use the same order here.
   perform 1 from hems_branch_internal.led_maintenance_logs where matrix_row_id=r.inventory_record_id order by created_at,id for update;
   select * into v_row from hems_branch_internal.matrix_rows where id=r.inventory_record_id for update;
   if not found then raise exception 'The Matrix row no longer exists.'; end if;
  end if;
  select coalesce(sum(m.quantity-m.tested_quantity),0)::integer into v_floor
   from hems_branch_internal.maintenance_requests m join hems_branch_internal.equipment_lists ml on ml.id=m.list_id
   where m.source_type='maintenance' and m.status in ('sent','received') and ml.status='active'
    and m.inventory_record_type=r.inventory_record_type and m.inventory_record_id=r.inventory_record_id;
  if (case when r.inventory_record_type='matrix_model' then coalesce(v_model.maintenance_qty,0) else coalesce(v_row.maintenance_qty,0) end)<v_floor then
   raise exception 'Repair / stock mismatch. Maintenance quantity is lower than outstanding repair quantities. Please review the stock.';
  end if;
  if r.inventory_record_type='matrix_model' then
   update hems_branch_internal.matrix_models set maintenance_qty=maintenance_qty-v_qty where id=r.inventory_record_id;
  else
   update hems_branch_internal.matrix_rows set maintenance_qty=maintenance_qty-v_qty,
    available_qty=case when coalesce(r.metadata#>>'{equipment_metadata,matrix_source}','')='generic' then available_qty
      else greatest(0,coalesce(qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)-(maintenance_qty-v_qty)) end
   where id=r.inventory_record_id;
   -- Historical LED issues remain visible; only their unresolved stock portion is consumed.
   -- HEMS_MAINTENANCE_AVAILABLE_V1: fresh Available panels do not repair old report issues.
   -- Untagged historical requests retain their exact original ledger behavior.
   v_left:=least(v_qty,greatest(0,coalesce((r.metadata#>>'{maintenance_available_v1,from_maintenance}')::integer,r.quantity)-r.tested_quantity));
   perform pg_catalog.set_config('hems.testing_led_stock','on',true);
   for v_log in select id,stock_quantity from hems_branch_internal.led_maintenance_logs
     -- HEMS_LED_INDEPENDENT_REPORTS_V1: this older request must not consume a later independent report.
     where matrix_row_id=r.inventory_record_id and stock_quantity>0
       and not (r.id=any(prior_external_repair_ids))
     order by created_at,id for update
   loop
    exit when v_left<=0;
    v_take:=least(v_left,v_log.stock_quantity);
    update hems_branch_internal.led_maintenance_logs set stock_quantity=stock_quantity-v_take where id=v_log.id;
    v_left:=v_left-v_take;
   end loop;
   perform pg_catalog.set_config('hems.testing_led_stock','off',true);
  end if;
 end if;
 v_status:=case when r.received_quantity>=r.quantity then 'resolved' else 'sent' end;
 update hems_branch_internal.maintenance_requests set tested_quantity=received_quantity,tested_at=v_now,tested_by=auth.uid(),
  status=v_status,resolved_at=case when v_status='resolved' then v_now else null end,updated_at=v_now where id=r.id;
 select exists(select 1 from hems_branch_internal.maintenance_requests where list_id=l.id and source_type='maintenance' and status<>'resolved') into v_remaining;
 if not v_remaining then update hems_branch_internal.equipment_lists set status='closed',closed_at=v_now,updated_at=v_now where id=l.id; end if;
 select nullif(btrim(full_name),'') into v_name from public.profiles where id=auth.uid();
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
 values(l.id,'maintenance_tested',r.display_name||' tested and returned to Available',auth.uid(),coalesce(v_name,'Department Head'),
  jsonb_build_object('maintenance_request_id',r.id,'quantity',v_qty,'list_closed',not v_remaining));
 return jsonb_build_object('request_id',r.id,'status',v_status,'tested_quantity',r.received_quantity,'list_status',case when v_remaining then 'active' else 'closed' end);
end;
$function$
;
create or replace function hems_branch_internal.clone_record(kind text,source_id uuid,target_branch text) returns uuid
language plpgsql security definer set search_path='' as $$
declare root uuid; saved uuid; original_branch text; copy_item public.items%rowtype; copy_model public.matrix_models%rowtype; copy_row public.matrix_rows%rowtype; content public.matrix_rows%rowtype;
begin
 if target_branch not in ('dubai','ksa') then raise exception 'Invalid branch.'; end if;
 if kind='item' then select * into copy_item from public.items where id=source_id for update;original_branch:=copy_item.branch_id;
 elsif kind='matrix_model' then select * into copy_model from public.matrix_models where id=source_id for update;original_branch:=copy_model.branch_id;
 elsif kind='matrix_row' then select * into copy_row from public.matrix_rows where id=source_id for update;original_branch:=copy_row.branch_id;
 else raise exception 'Unknown inventory type.'; end if;
 if original_branch is null then raise exception 'Source inventory no longer exists.'; end if;
 if original_branch=target_branch then return source_id; end if;
 select m.root_id into root from hems_branch_internal.record_map m where m.kind=clone_record.kind and m.record_id=source_id;
 root:=coalesce(root,source_id);
 insert into hems_branch_internal.record_map values(kind,root,original_branch,source_id) on conflict do nothing;
 select m.record_id into saved from hems_branch_internal.record_map m where m.kind=clone_record.kind and m.root_id=root and m.branch_id=target_branch;
 if found then
  if (kind='item' and exists(select 1 from public.items where id=saved and branch_id=target_branch))
   or (kind='matrix_model' and exists(select 1 from public.matrix_models where id=saved and branch_id=target_branch))
   or (kind='matrix_row' and exists(select 1 from public.matrix_rows where id=saved and branch_id=target_branch)) then return saved;end if;
  delete from hems_branch_internal.record_map m where m.kind=clone_record.kind and m.root_id=root and m.branch_id=target_branch;
 end if;
 saved:=gen_random_uuid();
 if kind='item' then
  copy_item.id:=saved;copy_item.branch_id:=target_branch;copy_item.legacy_local_id:=null;
  insert into public.items select copy_item.*;
 elsif kind='matrix_model' then
  copy_model.id:=saved;copy_model.branch_id:=target_branch;copy_model.legacy_local_id:=null;
  copy_model.total_qty:=0;copy_model.in_use_qty:=0;copy_model.maintenance_qty:=0;copy_model.in_ksa_qty:=0;
  insert into public.matrix_models select copy_model.*;
  if copy_model.item_type='rack' then
   for content in select * from public.matrix_rows where item_id=source_id loop
    content.id:=gen_random_uuid();content.item_id:=saved;content.model_id:=saved;content.branch_id:=target_branch;
    content.in_use_qty:=0;content.maintenance_qty:=0;content.in_ksa_qty:=0;
    insert into public.matrix_rows select content.*;
   end loop;
  end if;
 else
  copy_row.id:=saved;copy_row.branch_id:=target_branch;
  if copy_row.item_id is not null then copy_row.item_id:=hems_branch_internal.clone_record('matrix_model',copy_row.item_id,target_branch); end if;
  if copy_row.model_id is not null then copy_row.model_id:=hems_branch_internal.clone_record('matrix_model',copy_row.model_id,target_branch); end if;
  copy_row.qty:=0;copy_row.total_qty:=0;copy_row.available_qty:=0;copy_row.in_use_qty:=0;copy_row.maintenance_qty:=0;copy_row.in_ksa_qty:=0;
  insert into public.matrix_rows select copy_row.*;
 end if;
 insert into hems_branch_internal.record_map values(kind,root,target_branch,saved);
 return saved;
end $$;
revoke all on function hems_branch_internal.clone_record(text,uuid,text) from public,anon,authenticated;

-- Split the CURRENT balance; keep historical delivery notes and receipts untouched.
insert into hems_branch_internal.original_stock select 'unit',id,to_jsonb(u) from public.units u where status='in_ksa';
insert into hems_branch_internal.original_stock select 'matrix_model',id,to_jsonb(m) from public.matrix_models m where coalesce(in_ksa_qty,0)<>0;
insert into hems_branch_internal.original_stock select 'matrix_row',id,to_jsonb(r) from public.matrix_rows r where coalesce(in_ksa_qty,0)<>0;

do $stock$
declare r record; dest uuid; amount integer; before_units integer; before_models bigint; before_rows bigint;after_rows bigint;
begin
 select count(*) into before_units from public.units;
 select coalesce(sum(total_qty),0) into before_models from public.matrix_models;
 select coalesce(sum(case when stock_row.item_id is null then stock_row.qty else stock_row.total_qty end),0) into before_rows from public.matrix_rows stock_row left join public.matrix_models m on m.id=stock_row.item_id where stock_row.item_id is null or m.item_type is distinct from 'rack';
 for r in select * from public.units where status='in_ksa' order by id for update loop
  dest:=hems_branch_internal.clone_record('item',r.item_id,'ksa');
  update public.units set branch_id='ksa',item_id=dest,status='available' where id=r.id;
 end loop;
 for r in select * from public.matrix_models where coalesce(in_ksa_qty,0)<>0 order by id for update loop
  amount:=r.in_ksa_qty;
  if amount<0 or r.total_qty<amount or r.total_qty-amount<coalesce(r.in_use_qty,0)+coalesce(r.maintenance_qty,0) then raise exception 'Review KSA balance for model % before migrating.',r.id;end if;
  dest:=hems_branch_internal.clone_record('matrix_model',r.id,'ksa');
  update public.matrix_models set total_qty=amount where id=dest;
  update public.matrix_models set total_qty=total_qty-amount,in_ksa_qty=0 where id=r.id;
 end loop;
 for r in select * from public.matrix_rows where coalesce(in_ksa_qty,0)<>0 order by id for update loop
  amount:=r.in_ksa_qty;
  if amount<0 or (case when r.item_id is null then r.qty else r.total_qty end)<amount then raise exception 'Review KSA balance for row % before migrating.',r.id;end if;
  dest:=hems_branch_internal.clone_record('matrix_row',r.id,'ksa');
  if r.item_id is null then
   if r.qty-amount<coalesce(r.in_use_qty,0)+coalesce(r.maintenance_qty,0) then raise exception 'Review occupied row %.',r.id;end if;
   update public.matrix_rows set qty=amount,available_qty=amount where id=dest;
   update public.matrix_rows set qty=qty-amount,in_ksa_qty=0,
    available_qty=greatest(0,qty-amount-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)) where id=r.id;
  else
   if r.total_qty-amount<coalesce(r.in_use_qty,0)+coalesce(r.maintenance_qty,0) then raise exception 'Review occupied cable %.',r.id;end if;
   update public.matrix_rows set total_qty=amount,available_qty=amount where id=dest;
   update public.matrix_rows set total_qty=total_qty-amount,in_ksa_qty=0 where id=r.id;
  end if;
 end loop;
 if before_units<>(select count(*) from public.units) or before_models<>(select coalesce(sum(total_qty),0) from public.matrix_models) then raise exception 'Branch conservation check failed.';end if;
 select coalesce(sum(case when stock_row.item_id is null then stock_row.qty else stock_row.total_qty end),0) into after_rows from public.matrix_rows stock_row left join public.matrix_models m on m.id=stock_row.item_id where stock_row.item_id is null or m.item_type is distinct from 'rack';
 if before_rows<>after_rows then raise exception 'Cable/cabinet conservation check failed.';end if;
 -- Rack content rows are specification quantities, not independent physical stock.
 if exists(select 1 from public.units where status='in_ksa') or exists(select 1 from public.matrix_models where coalesce(in_ksa_qty,0)<>0) or exists(select 1 from public.matrix_rows where coalesce(in_ksa_qty,0)<>0) then raise exception 'Some KSA stock was not migrated.';end if;
 insert into hems_branch_internal.installation values(1,now(),jsonb_build_object('units',before_units,'matrix_models',before_models,'matrix_rows',before_rows));
end $stock$;

create or replace function hems_branch_internal.record_branch(kind text,record_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare result text;
begin
 if kind='unit' then select branch_id into result from public.units where id=record_id;
 elsif kind='matrix_model' then select branch_id into result from public.matrix_models where id=record_id;
 elsif kind='matrix_row' then select branch_id into result from public.matrix_rows where id=record_id;
 elsif kind='item' then select branch_id into result from public.items where id=record_id;
 end if;
 return result;
end $$;
revoke all on function hems_branch_internal.record_branch(text,uuid) from public,anon,authenticated;

create or replace function hems_branch_internal.guard_branch() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb; parent_branch text; parent_id uuid; lookup_table text; lookup_column text:='id'; actor uuid:=auth.uid();fk record;pair record;predicate text;complete_key boolean;
begin
 if actor is null then
  if nullif(current_setting('request.method',true),'') is null and session_user in ('postgres','supabase_admin') then
   if tg_op='DELETE' then return old;else return new;end if;
  end if;
  raise exception 'Sign in before changing branch data.' using errcode='42501';
 end if;
 if current_setting('hems.branch_transfer_write',true)='1' and public.is_equipment_list_manager() then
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
end $$;
revoke all on function hems_branch_internal.guard_branch() from public,anon,authenticated;

create or replace function public.hems_branch_workspace() returns jsonb language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then null else jsonb_build_object('version',1,'branch',public.hems_current_branch(),'name',case public.hems_current_branch() when 'ksa' then 'KSA' else 'Dubai' end) end;
$$;
revoke all on function public.hems_branch_workspace() from public,anon;
grant execute on function public.hems_branch_workspace() to authenticated;

-- Preserve globally unique existing references; KSA gets its own counter namespace.
create or replace function public.next_equipment_list_reference(p_list_type text) returns text language plpgsql security definer set search_path='' as $$
declare prefix_value text;year_value integer;number_value integer;
begin
 prefix_value:=case p_list_type when 'dry_hire' then 'DH' when 'local_event' then 'EV' when 'transfer_out' then 'TO' when 'transfer_in' then 'TI' when 'internal_use' then 'IU' when 'maintenance' then 'MR' end;
 if prefix_value is null then raise exception 'Unsupported list type.';end if;
 if public.hems_current_branch()='ksa' then prefix_value:='KSA-'||prefix_value;end if;
 year_value:=extract(year from now() at time zone case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end)::integer;
 insert into public.equipment_list_reference_counters as counters(prefix,reference_year,last_number) values(prefix_value,year_value,1)
 on conflict(prefix,reference_year) do update set last_number=counters.last_number+1 returning last_number into number_value;
 return prefix_value||'-'||year_value||'-'||lpad(number_value::text,4,'0');
end $$;

create trigger "000_hems_branch_scope" before insert or update or delete on public.equipment_list_activity for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.equipment_list_items for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.equipment_lists for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.hems_calendar_event_days for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.hems_calendar_events for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.hems_calendar_schedule_changes for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.hems_missing_equipment for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.hems_missing_recoveries for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.hems_offline_sync_receipts for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.items for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.led_event_reports for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.led_issue_repairs for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.led_maintenance_logs for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.led_report_summary_changes for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.maintenance_requests for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.matrix_manual_orders for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.matrix_models for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.matrix_rows for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.notifications for each row execute function hems_branch_internal.guard_branch();

create trigger "000_hems_branch_scope" before insert or update or delete on public.units for each row execute function hems_branch_internal.guard_branch();

alter table public.units add constraint hems_units_no_legacy_ksa check(status<>'in_ksa');
alter table public.matrix_models add constraint hems_no_legacy_ksa check(coalesce(in_ksa_qty,0)=0);
alter table public.matrix_rows add constraint hems_no_legacy_ksa check(coalesce(in_ksa_qty,0)=0);
alter view public.items_with_unit_stats set(security_invoker=true);

create table hems_branch_internal.transfers(
 id uuid primary key default gen_random_uuid(),source_branch text not null references public.hems_branches(code),destination_branch text not null references public.hems_branches(code),
 source_list_id uuid not null unique references public.equipment_lists(id),destination_list_id uuid unique references public.equipment_lists(id),
 status text not null check(status in ('in_transit','partially_received','received')),created_by uuid not null,created_at timestamptz not null default now(),received_at timestamptz,
 check(source_branch<>destination_branch));
create table hems_branch_internal.transfer_lines(
 id uuid primary key default gen_random_uuid(),transfer_id uuid not null references hems_branch_internal.transfers(id),
 source_line_id uuid not null unique references public.equipment_list_items(id),destination_line_id uuid not null unique references public.equipment_list_items(id),
 kind text not null,source_record_id uuid not null,destination_record_id uuid not null,
 quantity integer not null check(quantity>0),received_quantity integer not null default 0 check(received_quantity>=0 and received_quantity<=quantity));
alter table hems_branch_internal.transfers enable row level security;
alter table hems_branch_internal.transfer_lines enable row level security;
revoke all on hems_branch_internal.transfers,hems_branch_internal.transfer_lines from public,anon,authenticated;
alter table public.equipment_lists add constraint hems_branch_transfer_fk foreign key(branch_transfer_id) references hems_branch_internal.transfers(id);

create or replace function public.hems_dispatch_branch_transfer(p_list_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare source public.equipment_lists%rowtype;line public.equipment_list_items%rowtype;incoming public.equipment_lists%rowtype;
 transfer uuid;target_branch text;target_record uuid;target_parent uuid;dest_line uuid;details jsonb;changed integer;inventory_lines integer:=0;
 headers text:=current_setting('request.headers',true);previous_flag text:=current_setting('hems.branch_transfer_write',true);actor_name text;
begin
 if auth.uid() is null or not public.is_equipment_list_manager() then raise exception 'Only Warehouse or Admin can dispatch a branch transfer.' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(742193,1);
 select * into source from public.equipment_lists where id=p_list_id and branch_id=public.hems_current_branch() for update;
 if not found or source.list_type<>'transfer_out' or source.status<>'pending' or source.branch_transfer_id is not null then raise exception 'Choose a Pending Transfer Out in the current branch.';end if;
 target_branch:=case when source.destination_location_id=(select id from public.inventory_locations where code='KSA') or source.destination_name='KSA' then 'ksa'
  when source.destination_location_id=(select id from public.inventory_locations where code='DUBAI') or source.destination_name in ('Dubai','Dubai Warehouse') then 'dubai' end;
 if target_branch is null or target_branch=source.branch_id then raise exception 'Choose the other branch as destination.';end if;
 perform pg_catalog.pg_advisory_xact_lock(742193,1);
 if not exists(select 1 from public.equipment_list_items where list_id=source.id) then raise exception 'Add equipment first.';end if;
 if exists(select 1 from public.equipment_list_items where list_id=source.id group by inventory_record_type,inventory_record_id having count(*)>1) then raise exception 'Duplicated inventory line.';end if;
 select coalesce(full_name,'Warehouse') into actor_name from public.profiles where id=auth.uid();
 perform set_config('hems.branch_transfer_write','1',true);
 insert into hems_branch_internal.transfers(source_branch,destination_branch,source_list_id,status,created_by) values(source.branch_id,target_branch,source.id,'in_transit',auth.uid()) returning id into transfer;
 perform set_config('request.headers',(coalesce(nullif(headers,'')::jsonb,'{}')||jsonb_build_object('x-hems-branch',target_branch))::text,true);
 insert into public.equipment_lists(branch_id,list_type,status,from_location_id,destination_location_id,from_location_name,destination_name,notes,created_by,created_by_name,submitted_by,submitted_at,approved_by,approved_at,branch_transfer_id,peer_list_id)
 values(target_branch,'transfer_in','active',source.from_location_id,source.destination_location_id,case source.branch_id when 'ksa' then 'KSA' else 'Dubai Warehouse' end,case target_branch when 'ksa' then 'KSA' else 'Dubai Warehouse' end,source.notes,auth.uid(),actor_name,auth.uid(),now(),auth.uid(),now(),transfer,source.id) returning * into incoming;
 perform set_config('request.headers',coalesce(headers,'{}'),true);
 for line in select * from public.equipment_list_items where list_id=source.id order by inventory_record_type,inventory_record_id for update loop
  if line.requested_quantity<1 then raise exception 'Enter a positive quantity.';end if;
  if line.inventory_record_type='item' then
   if coalesce(line.metadata->>'custom_item','false')<>'true' then raise exception 'Unregistered inventory line.';end if;
   target_record:=line.inventory_record_id;target_parent:=line.parent_record_id;
  else
   if coalesce(line.metadata->>'custom_item','false')='true' or hems_branch_internal.record_branch(line.inventory_record_type,line.inventory_record_id) is distinct from source.branch_id then raise exception 'Equipment belongs to another branch.';end if;
   perform public.hems_assert_dispatch_reservation(line.inventory_record_type,line.inventory_record_id,line.requested_quantity,source.id,line.display_name);
   if line.inventory_record_type='unit' then
    if line.requested_quantity<>1 then raise exception 'A serial number has quantity 1.';end if;
    update public.units set status='in_use' where id=line.inventory_record_id and branch_id=source.branch_id and status='available';
    get diagnostics changed=row_count;if changed<>1 then raise exception 'This serial is no longer Available.';end if;
    target_record:=line.inventory_record_id;
    select hems_branch_internal.clone_record('item',item_id,target_branch) into target_parent from public.units where id=line.inventory_record_id;
   elsif line.inventory_record_type='matrix_model' then
    update public.matrix_models set in_use_qty=coalesce(in_use_qty,0)+line.requested_quantity where id=line.inventory_record_id and total_qty-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)>=line.requested_quantity;
    get diagnostics changed=row_count;if changed<>1 then raise exception 'Available quantity changed.';end if;
    target_record:=hems_branch_internal.clone_record('matrix_model',line.inventory_record_id,target_branch);target_parent:=target_record;
   elsif line.inventory_record_type='matrix_row' then
    update public.matrix_rows set in_use_qty=coalesce(in_use_qty,0)+line.requested_quantity,
     available_qty=case when item_id is null then greatest(0,qty-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)-line.requested_quantity) else available_qty end
     where id=line.inventory_record_id and (case when item_id is null then qty else total_qty end)-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)>=line.requested_quantity;
    get diagnostics changed=row_count;if changed<>1 then raise exception 'Available cable/cabinet quantity changed.';end if;
    target_record:=hems_branch_internal.clone_record('matrix_row',line.inventory_record_id,target_branch);
    select coalesce(item_id,model_id) into target_parent from public.matrix_rows where id=target_record;
   else raise exception 'Unsupported transfer equipment.';end if;
   inventory_lines:=inventory_lines+1;
  end if;
  update public.equipment_list_items set approved_quantity=requested_quantity,updated_at=now() where id=line.id;
  details:=coalesce(line.metadata,'{}')||jsonb_build_object('item_id',target_parent,'source_list_id',source.id,'source_reference',source.reference,'transfer_source',source.branch_id);
  if line.inventory_record_type='matrix_row' then details:=details||jsonb_build_object('row_id',target_record,'matrix_row_id',target_record,'model_id',target_parent);end if;
  perform set_config('request.headers',(coalesce(nullif(headers,'')::jsonb,'{}')||jsonb_build_object('x-hems-branch',target_branch))::text,true);
  insert into public.equipment_list_items(branch_id,list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,serial_number,block_name,requested_quantity,approved_quantity,metadata,draft_sort_order)
   values(target_branch,incoming.id,line.inventory_record_type,target_record,target_parent,line.display_name,line.serial_number,line.block_name,line.requested_quantity,line.requested_quantity,details,line.draft_sort_order) returning id into dest_line;
  if line.inventory_record_type<>'item' then
   insert into hems_branch_internal.transfer_lines(transfer_id,source_line_id,destination_line_id,kind,source_record_id,destination_record_id,quantity)
    values(transfer,line.id,dest_line,line.inventory_record_type,line.inventory_record_id,target_record,line.requested_quantity);
  end if;
  perform set_config('request.headers',coalesce(headers,'{}'),true);
 end loop;
 update public.equipment_lists set status=case when inventory_lines>0 then 'active' else 'closed' end,closed_at=case when inventory_lines=0 then now() else null end,
  branch_transfer_id=transfer,peer_list_id=incoming.id,approved_by=auth.uid(),approved_at=now(),updated_at=now() where id=source.id;
 update hems_branch_internal.transfers set destination_list_id=incoming.id,status=case when inventory_lines>0 then 'in_transit' else 'received' end where id=transfer;
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details) values(source.id,'branch_transfer_dispatched',source.reference||' dispatched to '||target_branch,auth.uid(),actor_name,jsonb_build_object('transfer_id',transfer,'destination_list_id',incoming.id));
 perform set_config('request.headers',(coalesce(nullif(headers,'')::jsonb,'{}')||jsonb_build_object('x-hems-branch',target_branch))::text,true);
 if inventory_lines=0 then update public.equipment_lists set status='closed',closed_at=now() where id=incoming.id;end if;
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details) values(incoming.id,'branch_transfer_incoming',incoming.reference||' incoming from '||source.branch_id,auth.uid(),actor_name,jsonb_build_object('transfer_id',transfer,'source_list_id',source.id));
 perform set_config('request.headers',coalesce(headers,'{}'),true);perform set_config('hems.branch_transfer_write',coalesce(previous_flag,''),true);
 return jsonb_build_object('id',source.id,'status',case when inventory_lines>0 then 'active' else 'closed' end,'destination_list_id',incoming.id,'transfer_id',transfer);
end $$;
revoke all on function public.hems_dispatch_branch_transfer(uuid) from public,anon;
grant execute on function public.hems_dispatch_branch_transfer(uuid) to authenticated;

create or replace function public.hems_receive_branch_transfer(p_list_item_id uuid,p_return_ok_quantity integer,p_return_maintenance_quantity integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare transfer hems_branch_internal.transfers%rowtype;delivery hems_branch_internal.transfer_lines%rowtype;incoming public.equipment_list_items%rowtype;destination public.equipment_lists%rowtype;
 amount integer;changed integer;unfinished integer;actor_name text;headers text:=current_setting('request.headers',true);previous_flag text:=current_setting('hems.branch_transfer_write',true);
begin
 if auth.uid() is null or not public.is_equipment_list_manager() then raise exception 'Only Warehouse or Admin can receive equipment.' using errcode='42501';end if;
 select * into incoming from public.equipment_list_items where id=p_list_item_id and branch_id=public.hems_current_branch();
 if not found then raise exception 'Incoming line not found in this branch.';end if;
 perform pg_catalog.pg_advisory_xact_lock(742193,1);
 select * into destination from public.equipment_lists where id=incoming.list_id and branch_id=public.hems_current_branch() for update;
 if destination.list_type<>'transfer_in' or destination.branch_transfer_id is null or destination.status not in ('active','partially_returned') then raise exception 'This incoming transfer is not awaiting receipt.';end if;
 perform pg_catalog.pg_advisory_xact_lock(742193,1);
 select * into transfer from hems_branch_internal.transfers where id=destination.branch_transfer_id and destination_list_id=destination.id and destination_branch=public.hems_current_branch() for update;
 if not found then raise exception 'Transfer linkage is invalid.';end if;
 select * into delivery from hems_branch_internal.transfer_lines where transfer_id=transfer.id and destination_line_id=incoming.id for update;
 if not found then raise exception 'This line is not registered transfer stock.';end if;
 select * into incoming from public.equipment_list_items where id=p_list_item_id for update;
 amount:=p_return_ok_quantity+p_return_maintenance_quantity;
 if p_return_ok_quantity is null or p_return_maintenance_quantity is null or p_return_ok_quantity<0 or p_return_maintenance_quantity<0 or amount<1 or amount>delivery.quantity-delivery.received_quantity then raise exception 'Enter a quantity within the outstanding delivery.';end if;
 perform set_config('hems.branch_transfer_write','1',true);
 perform set_config('request.headers',(coalesce(nullif(headers,'')::jsonb,'{}')||jsonb_build_object('x-hems-branch',transfer.source_branch))::text,true);
 if delivery.kind='unit' then
  if amount<>1 then raise exception 'Receive one serial at a time.';end if;
  update public.units set branch_id=transfer.destination_branch,item_id=incoming.parent_record_id,status=case when p_return_maintenance_quantity=1 then 'maintenance' else 'available' end
   where id=delivery.source_record_id and branch_id=transfer.source_branch and status='in_use';
 elsif delivery.kind='matrix_model' then
  update public.matrix_models set total_qty=total_qty-amount,in_use_qty=in_use_qty-amount where id=delivery.source_record_id and branch_id=transfer.source_branch and total_qty>=amount and in_use_qty>=amount;
 elsif delivery.kind='matrix_row' then
  update public.matrix_rows set qty=case when item_id is null then qty-amount else qty end,total_qty=case when item_id is not null then total_qty-amount else total_qty end,in_use_qty=in_use_qty-amount
   where id=delivery.source_record_id and branch_id=transfer.source_branch and in_use_qty>=amount and (case when item_id is null then qty else total_qty end)>=amount;
 else raise exception 'Unsupported transfer stock.';end if;
 get diagnostics changed=row_count;if changed<>1 then raise exception 'Source transfer stock changed. Nothing was received.';end if;
 update public.equipment_list_items set transfer_received_quantity=coalesce(transfer_received_quantity,0)+amount,returned_ok_quantity=coalesce(returned_ok_quantity,0)+amount,transfer_received_at=now(),transfer_received_by=auth.uid(),updated_at=now() where id=delivery.source_line_id and list_id=transfer.source_list_id;
 perform set_config('request.headers',coalesce(headers,'{}'),true);
 if delivery.kind='matrix_model' then
  update public.matrix_models set total_qty=total_qty+amount,maintenance_qty=coalesce(maintenance_qty,0)+p_return_maintenance_quantity where id=delivery.destination_record_id and branch_id=transfer.destination_branch;
 elsif delivery.kind='matrix_row' then
  update public.matrix_rows set qty=case when item_id is null then qty+amount else qty end,total_qty=case when item_id is not null then total_qty+amount else total_qty end,
   maintenance_qty=coalesce(maintenance_qty,0)+p_return_maintenance_quantity,
   available_qty=case when item_id is null then greatest(0,qty+amount-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)-p_return_maintenance_quantity) else available_qty end
   where id=delivery.destination_record_id and branch_id=transfer.destination_branch;
 end if;
 if delivery.kind<>'unit' then get diagnostics changed=row_count;if changed<>1 then raise exception 'Destination stock missing. Nothing was received.';end if;end if;
 update public.equipment_list_items set returned_ok_quantity=returned_ok_quantity+p_return_ok_quantity,returned_maintenance_quantity=returned_maintenance_quantity+p_return_maintenance_quantity,
  transfer_received_quantity=coalesce(transfer_received_quantity,0)+amount,transfer_received_at=now(),transfer_received_by=auth.uid(),updated_at=now() where id=incoming.id;
 update hems_branch_internal.transfer_lines set received_quantity=received_quantity+amount where id=delivery.id;
 select count(*) into unfinished from hems_branch_internal.transfer_lines where transfer_id=transfer.id and received_quantity<quantity;
 update public.equipment_lists set status=case when unfinished=0 then 'closed' else 'partially_returned' end,closed_at=case when unfinished=0 then now() else null end,updated_at=now() where id=destination.id;
 update hems_branch_internal.transfers set status=case when unfinished=0 then 'received' else 'partially_received' end,received_at=case when unfinished=0 then now() else null end where id=transfer.id;
 select coalesce(full_name,'Warehouse') into actor_name from public.profiles where id=auth.uid();
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details) values(destination.id,'branch_transfer_received',incoming.display_name||' received',auth.uid(),actor_name,jsonb_build_object('list_item_id',incoming.id,'ok_quantity',p_return_ok_quantity,'maintenance_quantity',p_return_maintenance_quantity));
 perform set_config('request.headers',(coalesce(nullif(headers,'')::jsonb,'{}')||jsonb_build_object('x-hems-branch',transfer.source_branch))::text,true);
 if unfinished=0 then update public.equipment_lists set status='closed',closed_at=now(),updated_at=now() where id=transfer.source_list_id;end if;
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details) values(transfer.source_list_id,'branch_transfer_receipt_confirmed',incoming.display_name||' receipt confirmed in '||transfer.destination_branch,auth.uid(),actor_name,jsonb_build_object('quantity',amount));
 perform set_config('request.headers',coalesce(headers,'{}'),true);perform set_config('hems.branch_transfer_write',coalesce(previous_flag,''),true);
 return jsonb_build_object('id',destination.id,'complete',unfinished=0);
end $$;
revoke all on function public.hems_receive_branch_transfer(uuid,integer,integer) from public,anon;
grant execute on function public.hems_receive_branch_transfer(uuid,integer,integer) to authenticated;

notify pgrst,'reload schema';
commit;