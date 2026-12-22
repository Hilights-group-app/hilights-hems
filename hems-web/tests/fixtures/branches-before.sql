create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; grant usage on schema auth to anon,authenticated,service_role; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
create function public.uuid_generate_v4() returns uuid language sql volatile as $$ select gen_random_uuid() $$;
set check_function_bodies=off;
create table public.categories ("id" uuid default gen_random_uuid() not null,"name" text not null,"slug" text not null,"created_at" timestamp with time zone default now());
create table public.equipment_list_activity ("id" uuid default gen_random_uuid() not null,"list_id" uuid not null,"action" text not null,"message" text,"actor_id" uuid,"actor_name" text,"details" jsonb default '{}'::jsonb not null,"created_at" timestamp with time zone default now() not null);
create table public.equipment_list_items ("id" uuid default gen_random_uuid() not null,"list_id" uuid not null,"inventory_record_type" text not null,"inventory_record_id" uuid not null,"parent_record_id" uuid,"display_name" text not null,"serial_number" text,"block_name" text,"requested_quantity" integer default 1 not null,"approved_quantity" integer default 0 not null,"returned_ok_quantity" integer default 0 not null,"returned_maintenance_quantity" integer default 0 not null,"notes" text,"metadata" jsonb default '{}'::jsonb not null,"created_at" timestamp with time zone default now() not null,"updated_at" timestamp with time zone default now() not null,"draft_sort_order" integer,"draft_category" text,"transfer_received_quantity" integer default 0 not null,"transfer_received_at" timestamp with time zone,"transfer_received_by" uuid,"missing_quantity" integer default 0 not null);
create table public.equipment_list_reference_counters ("prefix" text not null,"reference_year" integer not null,"last_number" integer default 0 not null);
create table public.equipment_lists ("id" uuid default gen_random_uuid() not null,"reference" text not null,"list_type" text not null,"status" text default 'draft'::text not null,"client_company" text,"event_name" text,"venue" text,"purpose" text,"assigned_to" text,"from_location_id" uuid,"destination_location_id" uuid,"from_location_name" text,"destination_name" text,"pickup_date" date,"return_date" date,"setup_date" date,"dismantling_date" date,"loading_date" date,"receiving_date" date,"notes" text,"created_by" uuid,"created_by_name" text,"submitted_by" uuid,"approved_by" uuid,"cancelled_by" uuid,"created_at" timestamp with time zone default now() not null,"updated_at" timestamp with time zone default now() not null,"submitted_at" timestamp with time zone,"approved_at" timestamp with time zone,"closed_at" timestamp with time zone,"cancelled_at" timestamp with time zone,"repair_company" text,"maintenance_sent_date" date,"shared_with" uuid[] default '{}'::uuid[] not null,"calendar_event_id" uuid);
create table public.hems_calendar_event_days ("event_id" uuid not null,"phase" text not null,"event_date" date not null,"start_time" text,"end_time" text,"end_next_day" boolean default false not null);
create table public.hems_calendar_events ("id" uuid not null,"title" text not null,"venue" text default ''::text not null,"start_date" date not null,"end_date" date not null,"note" text default ''::text not null,"created_by" uuid not null,"created_by_name" text not null,"created_at" timestamp with time zone default now() not null,"event_type" text,"show_date" date,"schedule_mode" text default 'single_dates'::text not null,"schedule_revision" integer default 0 not null,"client_name" text default ''::text not null,"location_url" text default ''::text not null);
create table public.hems_calendar_schedule_changes ("event_id" uuid not null,"request_id" uuid not null,"action" text not null,"payload_hash" text not null,"before_state" jsonb,"after_state" jsonb not null,"actor_id" uuid not null,"actor_name" text not null,"saved_at" timestamp with time zone default now() not null,"details_hash" text);
create table public.hems_missing_equipment ("id" uuid default gen_random_uuid() not null,"list_id" uuid not null,"list_item_id" uuid not null,"inventory_record_type" text not null,"inventory_record_id" uuid not null,"display_name" text not null,"serial_number" text,"metadata" jsonb default '{}'::jsonb not null,"list_reference" text not null,"list_type" text not null,"event_name" text not null,"location" text default ''::text not null,"list_created_at" timestamp with time zone not null,"list_created_by" uuid,"list_created_by_name" text not null,"quantity" integer not null,"recovered_quantity" integer default 0 not null,"remaining_quantity" integer generated always as ((quantity - recovered_quantity)) stored,"note" text default ''::text not null,"reported_by" uuid not null,"reported_by_name" text not null,"reported_at" timestamp with time zone default now() not null,"recovered_at" timestamp with time zone,"recovered_by" uuid,"recovered_by_name" text,"search_text" text generated always as (((((((((((display_name || ' '::text) || COALESCE(serial_number, ''::text)) || ' '::text) || event_name) || ' '::text) || location) || ' '::text) || list_reference) || ' '::text) || list_created_by_name)) stored);
create table public.hems_missing_recoveries ("id" uuid not null,"missing_id" uuid not null,"quantity" integer not null,"note" text not null,"recovered_by" uuid not null,"recovered_by_name" text not null,"recovered_at" timestamp with time zone default now() not null);
create table public.hems_offline_sync_receipts ("actor_id" uuid not null,"sync_id" uuid not null,"list_id" uuid not null,"request_hash" text not null,"created_at" timestamp with time zone default now() not null);
create table public.inventory_locations ("id" uuid default gen_random_uuid() not null,"code" text not null,"name" text not null,"location_type" text default 'external'::text not null,"enabled" boolean default true not null,"created_at" timestamp with time zone default now() not null,"updated_at" timestamp with time zone default now() not null);
create table public.items ("id" uuid default gen_random_uuid() not null,"subcategory_id" uuid,"name" text not null,"photo_url" text,"created_at" timestamp with time zone default now(),"legacy_local_id" text,"fixture_type" text,"sort_order" integer default 0,"description" text,"pcs_per_box" integer);
create table public.led_event_reports ("id" uuid default gen_random_uuid() not null,"matrix_row_id" uuid not null,"equipment_list_id" uuid,"list_reference" text not null,"list_type" text not null,"event_name" text not null,"location" text default ''::text not null,"event_start_date" date,"event_end_date" date,"event_quantity" integer not null,"testing_date" date not null,"created_at" timestamp with time zone default now() not null,"created_by" uuid,"created_by_name" text not null,"stock_mode" text default 'panel_summary'::text not null,"faulty_cabinets" integer default 0 not null,"fault_counts" jsonb default '{}'::jsonb not null,"summary_note" text default ''::text not null,"summary_photos" text[] default '{}'::text[] not null,"summary_revision" integer default 0 not null);
create table public.led_issue_repairs ("id" uuid default gen_random_uuid() not null,"issue_id" uuid not null,"matrix_row_id" uuid not null,"quantity" integer not null,"released_quantity" integer not null,"action" text not null,"note" text default ''::text not null,"actor_id" uuid,"actor_name" text not null,"created_at" timestamp with time zone default now() not null);
create table public.led_maintenance_logs ("id" uuid default gen_random_uuid() not null,"matrix_row_id" uuid not null,"qty" integer default 1 not null,"team_name" text,"event_name" text,"event_date" date,"note" text,"photo_data" text,"created_at" timestamp with time zone default now() not null,"problem_type" text,"created_by" text,"photo_data_list" jsonb default '[]'::jsonb,"stock_quantity" integer default 0 not null,"repaired_quantity" integer default 0 not null,"repaired_at" timestamp with time zone,"repaired_by" uuid,"event_report_id" uuid,"counts_stock" boolean default true not null,"is_report_summary" boolean default false not null,"prior_external_repair_ids" uuid[] default '{}'::uuid[] not null);
create table public.led_report_summary_changes ("id" uuid default gen_random_uuid() not null,"report_id" uuid not null,"request_id" uuid not null,"payload_hash" text not null,"before_state" jsonb not null,"after_state" jsonb not null,"actor_id" uuid,"actor_name" text not null,"created_at" timestamp with time zone default now() not null);
create table public.maintenance_requests ("id" uuid default gen_random_uuid() not null,"list_id" uuid not null,"list_item_id" uuid not null,"inventory_record_type" text not null,"inventory_record_id" uuid not null,"parent_record_id" uuid,"display_name" text not null,"serial_number" text,"quantity" integer default 1 not null,"department" text not null,"source_reference" text not null,"source_type" text not null,"source_summary" text,"report_href" text,"status" text default 'pending_report'::text not null,"created_by" uuid,"created_by_name" text,"reported_by" uuid,"created_at" timestamp with time zone default now() not null,"reported_at" timestamp with time zone,"resolved_at" timestamp with time zone,"metadata" jsonb default '{}'::jsonb not null,"updated_at" timestamp with time zone default now() not null,"received_quantity" integer default 0 not null,"tested_quantity" integer default 0 not null,"received_at" timestamp with time zone,"received_by" uuid,"tested_at" timestamp with time zone,"tested_by" uuid);
create table public.matrix_manual_orders ("subcategory_id" uuid not null,"block_order" jsonb default '[]'::jsonb not null,"item_order_by_block" jsonb default '{}'::jsonb not null);
create table public.matrix_models ("id" uuid default uuid_generate_v4() not null,"category_id" uuid not null,"subcategory_id" uuid not null,"name" text not null,"photo_data" text,"legacy_local_id" text,"created_at" timestamp with time zone default now() not null,"model_type" text default 'length_based'::text,"total_qty" integer default 0,"in_use_qty" integer default 0,"maintenance_qty" integer default 0,"in_ksa_qty" integer default 0,"item_type" text default 'unit'::text,"block_name" text,"sort_order" integer,"description" text,"quantity_only" boolean default false not null,"pcs_per_box" integer);
create table public.matrix_rows ("id" uuid default uuid_generate_v4() not null,"model_id" uuid not null,"size" text,"qty" integer default 0 not null,"created_at" timestamp with time zone default now() not null,"available_qty" integer default 0 not null,"in_use_qty" integer default 0 not null,"maintenance_qty" integer default 0 not null,"in_ksa_qty" integer default 0 not null,"photo_data" text,"item_type" text default 'item'::text,"total_qty" integer default 0,"cable_length" text,"item_id" uuid,"sort_order" integer default 0,"cabinet_model" text,"testing_date" date,"pcs_per_box" integer);
create table public.notifications ("id" uuid default gen_random_uuid() not null,"actor_id" uuid default auth.uid(),"actor_name" text,"title" text not null,"message" text,"link" text,"is_read" boolean default false not null,"created_at" timestamp with time zone default now() not null);
create table public.profiles ("id" uuid not null,"full_name" text,"role" text default 'viewer'::text not null,"department" text,"created_at" timestamp with time zone default now() not null,"avatar_url" text);
create table public.subcategories ("id" uuid default gen_random_uuid() not null,"category_id" uuid,"name" text not null,"slug" text not null,"type" text not null,"created_at" timestamp with time zone default now());
create table public.units ("id" uuid default gen_random_uuid() not null,"item_id" uuid,"unit_no" integer not null,"serial" text,"status" text default 'available'::text,"lamp_hours" integer,"cert_date" date,"expiry_date" date,"notes" text,"created_at" timestamp with time zone default now(),"testing_date" date,"damage_photo_url" text,"damage_photos" text[],"capacity" text,"chain_length" integer,"updated_by" text,"updated_at" timestamp with time zone);
alter table public.categories add constraint "categories_pkey" PRIMARY KEY (id);
alter table public.categories add constraint "categories_slug_key" UNIQUE (slug);
alter table public.equipment_list_activity add constraint "equipment_list_activity_pkey" PRIMARY KEY (id);
alter table public.equipment_list_items add constraint "equipment_list_items_pkey" PRIMARY KEY (id);
alter table public.equipment_list_reference_counters add constraint "equipment_list_reference_counters_pkey" PRIMARY KEY (prefix, reference_year);
alter table public.equipment_lists add constraint "equipment_lists_pkey" PRIMARY KEY (id);
alter table public.equipment_lists add constraint "equipment_lists_reference_key" UNIQUE (reference);
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_pkey" PRIMARY KEY (event_id, event_date, phase);
alter table public.hems_calendar_events add constraint "hems_calendar_events_pkey" PRIMARY KEY (id);
alter table public.hems_calendar_schedule_changes add constraint "hems_calendar_schedule_changes_pkey" PRIMARY KEY (event_id, request_id);
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_pkey" PRIMARY KEY (id);
alter table public.hems_missing_recoveries add constraint "hems_missing_recoveries_pkey" PRIMARY KEY (id);
alter table public.hems_offline_sync_receipts add constraint "hems_offline_sync_receipts_pkey" PRIMARY KEY (actor_id, sync_id);
alter table public.inventory_locations add constraint "inventory_locations_code_key" UNIQUE (code);
alter table public.inventory_locations add constraint "inventory_locations_pkey" PRIMARY KEY (id);
alter table public.items add constraint "items_pkey" PRIMARY KEY (id);
alter table public.led_event_reports add constraint "led_event_reports_id_matrix_row_id_key" UNIQUE (id, matrix_row_id);
alter table public.led_event_reports add constraint "led_event_reports_matrix_row_id_equipment_list_id_testing_d_key" UNIQUE (matrix_row_id, equipment_list_id, testing_date);
alter table public.led_event_reports add constraint "led_event_reports_pkey" PRIMARY KEY (id);
alter table public.led_issue_repairs add constraint "led_issue_repairs_pkey" PRIMARY KEY (id);
alter table public.led_maintenance_logs add constraint "led_maintenance_logs_pkey" PRIMARY KEY (id);
alter table public.led_report_summary_changes add constraint "led_report_summary_changes_pkey" PRIMARY KEY (id);
alter table public.led_report_summary_changes add constraint "led_report_summary_changes_report_id_request_id_key" UNIQUE (report_id, request_id);
alter table public.maintenance_requests add constraint "maintenance_requests_pkey" PRIMARY KEY (id);
alter table public.matrix_manual_orders add constraint "matrix_manual_orders_pkey" PRIMARY KEY (subcategory_id);
alter table public.matrix_models add constraint "matrix_models_pkey" PRIMARY KEY (id);
alter table public.matrix_models add constraint "matrix_models_subcategory_id_legacy_local_id_key" UNIQUE (subcategory_id, legacy_local_id);
alter table public.matrix_rows add constraint "matrix_rows_pkey" PRIMARY KEY (id);
alter table public.notifications add constraint "notifications_pkey" PRIMARY KEY (id);
alter table public.profiles add constraint "profiles_pkey" PRIMARY KEY (id);
alter table public.subcategories add constraint "subcategories_category_id_slug_key" UNIQUE (category_id, slug);
alter table public.subcategories add constraint "subcategories_pkey" PRIMARY KEY (id);
alter table public.units add constraint "units_pkey" PRIMARY KEY (id);
alter table public.equipment_list_activity add constraint "equipment_list_activity_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.equipment_list_activity add constraint "equipment_list_activity_list_id_fkey" FOREIGN KEY (list_id) REFERENCES equipment_lists(id) ON DELETE CASCADE;
alter table public.equipment_list_items add constraint "equipment_list_items_approved_quantity_check" CHECK ((approved_quantity >= 0));
alter table public.equipment_list_items add constraint "equipment_list_items_check" CHECK ((approved_quantity <= requested_quantity));
alter table public.equipment_list_items add constraint "equipment_list_items_check1" CHECK (((returned_ok_quantity + returned_maintenance_quantity) <= approved_quantity));
alter table public.equipment_list_items add constraint "equipment_list_items_inventory_record_type_check" CHECK ((inventory_record_type = ANY (ARRAY['item'::text, 'unit'::text, 'matrix_model'::text, 'matrix_row'::text])));
alter table public.equipment_list_items add constraint "equipment_list_items_list_id_fkey" FOREIGN KEY (list_id) REFERENCES equipment_lists(id) ON DELETE CASCADE;
alter table public.equipment_list_items add constraint "equipment_list_items_requested_quantity_check" CHECK ((requested_quantity > 0));
alter table public.equipment_list_items add constraint "equipment_list_items_returned_maintenance_quantity_check" CHECK ((returned_maintenance_quantity >= 0));
alter table public.equipment_list_items add constraint "equipment_list_items_returned_ok_quantity_check" CHECK ((returned_ok_quantity >= 0));
alter table public.equipment_lists add constraint "equipment_lists_approved_by_fkey" FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "equipment_lists_cancelled_by_fkey" FOREIGN KEY (cancelled_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "equipment_lists_check" CHECK (((return_date IS NULL) OR (pickup_date IS NULL) OR (return_date >= pickup_date)));
alter table public.equipment_lists add constraint "equipment_lists_check1" CHECK (((dismantling_date IS NULL) OR (setup_date IS NULL) OR (dismantling_date >= setup_date)));
alter table public.equipment_lists add constraint "equipment_lists_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "equipment_lists_destination_location_id_fkey" FOREIGN KEY (destination_location_id) REFERENCES inventory_locations(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "equipment_lists_from_location_id_fkey" FOREIGN KEY (from_location_id) REFERENCES inventory_locations(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "equipment_lists_list_type_check" CHECK ((list_type = ANY (ARRAY['dry_hire'::text, 'local_event'::text, 'transfer_out'::text, 'transfer_in'::text, 'internal_use'::text, 'maintenance'::text])));
alter table public.equipment_lists add constraint "equipment_lists_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'pending'::text, 'active'::text, 'partially_returned'::text, 'closed'::text, 'cancelled'::text])));
alter table public.equipment_lists add constraint "equipment_lists_submitted_by_fkey" FOREIGN KEY (submitted_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "hems_list_calendar_event_fk" FOREIGN KEY (calendar_event_id) REFERENCES hems_calendar_events(id) ON DELETE SET NULL;
alter table public.equipment_lists add constraint "hems_list_calendar_type_check" CHECK (((calendar_event_id IS NULL) OR (list_type = ANY (ARRAY['local_event'::text, 'dry_hire'::text]))));
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_check" CHECK ((end_next_day OR (start_time IS NULL) OR (end_time IS NULL) OR (end_time >= start_time)));
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_end_time_check" CHECK ((end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text));
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_event_date_check" CHECK (isfinite(event_date));
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_event_id_fkey" FOREIGN KEY (event_id) REFERENCES hems_calendar_events(id) ON DELETE CASCADE;
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_phase_check" CHECK ((phase = ANY (ARRAY['setup'::text, 'rehearsal'::text, 'show'::text, 'dismantling'::text, 'collection'::text, 'return'::text])));
alter table public.hems_calendar_event_days add constraint "hems_calendar_event_days_start_time_check" CHECK ((start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text));
alter table public.hems_calendar_events add constraint "hems_calendar_client_name_check" CHECK (((client_name = btrim(client_name)) AND (length(client_name) <= 160) AND ((event_type IS DISTINCT FROM 'dry_hire'::text) OR (client_name = ''::text))));
alter table public.hems_calendar_events add constraint "hems_calendar_event_dates_check" CHECK (
CASE
    WHEN (schedule_mode = 'daily'::text) THEN (((event_type = 'local_event'::text) OR (event_type = 'dry_hire'::text)) AND ((show_date IS NULL) OR (isfinite(show_date) AND (show_date >= start_date) AND (show_date <= end_date))) AND ((event_type <> 'dry_hire'::text) OR (show_date IS NULL)))
    ELSE
    CASE
        WHEN (event_type IS NULL) THEN (show_date IS NULL)
        WHEN (event_type = 'local_event'::text) THEN ((show_date IS NOT NULL) AND isfinite(show_date) AND (show_date >= start_date) AND (show_date <= end_date))
        WHEN (event_type = 'dry_hire'::text) THEN (show_date IS NULL)
        ELSE false
    END
END);
alter table public.hems_calendar_events add constraint "hems_calendar_events_check" CHECK ((isfinite(end_date) AND (end_date >= start_date)));
alter table public.hems_calendar_events add constraint "hems_calendar_events_note_check" CHECK ((length(note) <= 2000));
alter table public.hems_calendar_events add constraint "hems_calendar_events_start_date_check" CHECK (isfinite(start_date));
alter table public.hems_calendar_events add constraint "hems_calendar_events_title_check" CHECK (((title = btrim(title)) AND ((length(title) >= 1) AND (length(title) <= 160))));
alter table public.hems_calendar_events add constraint "hems_calendar_events_venue_check" CHECK ((length(venue) <= 200));
alter table public.hems_calendar_events add constraint "hems_calendar_maps_link_check" CHECK (((location_url = ''::text) OR ((location_url = btrim(location_url)) AND (length(location_url) <= 2048) AND (location_url !~ '[[:space:]<>]'::text) AND (strpos(location_url, chr(92)) = 0) AND (location_url ~* '^https://((www\.)?google\.com/maps([/?#]|$)|maps\.google\.com([/?#]|$)|maps\.app\.goo\.gl/[^/?#]|goo\.gl/maps/[^/?#]|maps\.apple\.com([/?#]|$)|(www\.)?bing\.com/maps([/?#]|$)|(www\.)?openstreetmap\.org([/?#]|$))'::text))));
alter table public.hems_calendar_events add constraint "hems_calendar_schedule_mode_check" CHECK (((schedule_mode = ANY (ARRAY['single_dates'::text, 'daily'::text])) AND (schedule_revision >= 0)));
alter table public.hems_calendar_schedule_changes add constraint "hems_calendar_schedule_changes_action_check" CHECK ((action = ANY (ARRAY['created'::text, 'schedule_saved'::text])));
alter table public.hems_calendar_schedule_changes add constraint "hems_calendar_schedule_changes_event_id_fkey" FOREIGN KEY (event_id) REFERENCES hems_calendar_events(id) ON DELETE CASCADE;
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_check" CHECK (((recovered_quantity >= 0) AND (recovered_quantity <= quantity)));
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_inventory_record_type_check" CHECK ((inventory_record_type = ANY (ARRAY['unit'::text, 'matrix_model'::text, 'matrix_row'::text])));
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_list_id_fkey" FOREIGN KEY (list_id) REFERENCES equipment_lists(id) ON DELETE RESTRICT;
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_list_item_id_fkey" FOREIGN KEY (list_item_id) REFERENCES equipment_list_items(id) ON DELETE RESTRICT;
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_note_check" CHECK ((length(note) <= 1000));
alter table public.hems_missing_equipment add constraint "hems_missing_equipment_quantity_check" CHECK ((quantity > 0));
alter table public.hems_missing_recoveries add constraint "hems_missing_recoveries_missing_id_fkey" FOREIGN KEY (missing_id) REFERENCES hems_missing_equipment(id) ON DELETE RESTRICT;
alter table public.hems_missing_recoveries add constraint "hems_missing_recoveries_note_check" CHECK ((length(note) <= 1000));
alter table public.hems_missing_recoveries add constraint "hems_missing_recoveries_quantity_check" CHECK ((quantity > 0));
alter table public.hems_offline_sync_receipts add constraint "hems_offline_sync_receipts_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.inventory_locations add constraint "inventory_locations_location_type_check" CHECK ((location_type = ANY (ARRAY['warehouse'::text, 'external'::text])));
alter table public.items add constraint "hems_pcs_per_box_valid" CHECK (((pcs_per_box IS NULL) OR ((pcs_per_box >= 1) AND (pcs_per_box <= 1000000))));
alter table public.items add constraint "items_subcategory_id_fkey" FOREIGN KEY (subcategory_id) REFERENCES subcategories(id) ON DELETE CASCADE;
alter table public.led_event_reports add constraint "led_event_reports_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.led_event_reports add constraint "led_event_reports_equipment_list_id_fkey" FOREIGN KEY (equipment_list_id) REFERENCES equipment_lists(id) ON DELETE SET NULL;
alter table public.led_event_reports add constraint "led_event_reports_event_quantity_check" CHECK ((event_quantity > 0));
alter table public.led_event_reports add constraint "led_event_reports_faulty_cabinets_check" CHECK ((faulty_cabinets >= 0));
alter table public.led_event_reports add constraint "led_event_reports_list_type_check" CHECK ((list_type = ANY (ARRAY['local_event'::text, 'dry_hire'::text, 'warehouse_inspection'::text, 'handling_damage'::text, 'transport_damage'::text])));
alter table public.led_event_reports add constraint "led_event_reports_matrix_row_id_fkey" FOREIGN KEY (matrix_row_id) REFERENCES matrix_rows(id) ON DELETE CASCADE;
alter table public.led_event_reports add constraint "led_event_reports_stock_mode_check" CHECK ((stock_mode = ANY (ARRAY['legacy_issues'::text, 'panel_summary'::text])));
alter table public.led_event_reports add constraint "led_standalone_report_source_check" CHECK (((list_type = ANY (ARRAY['local_event'::text, 'dry_hire'::text])) OR ((equipment_list_id IS NULL) AND (stock_mode = 'panel_summary'::text) AND (event_start_date IS NULL) AND (event_end_date IS NULL))));
alter table public.led_issue_repairs add constraint "led_issue_repairs_action_check" CHECK ((action = ANY (ARRAY['repaired'::text, 'tested'::text])));
alter table public.led_issue_repairs add constraint "led_issue_repairs_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.led_issue_repairs add constraint "led_issue_repairs_check" CHECK (((released_quantity >= 0) AND (released_quantity <= quantity)));
alter table public.led_issue_repairs add constraint "led_issue_repairs_issue_id_fkey" FOREIGN KEY (issue_id) REFERENCES led_maintenance_logs(id) ON DELETE CASCADE;
alter table public.led_issue_repairs add constraint "led_issue_repairs_matrix_row_id_fkey" FOREIGN KEY (matrix_row_id) REFERENCES matrix_rows(id) ON DELETE CASCADE;
alter table public.led_issue_repairs add constraint "led_issue_repairs_quantity_check" CHECK ((quantity > 0));
alter table public.led_maintenance_logs add constraint "led_issue_event_report_row_fk" FOREIGN KEY (event_report_id, matrix_row_id) REFERENCES led_event_reports(id, matrix_row_id) ON DELETE RESTRICT;
alter table public.led_maintenance_logs add constraint "led_maintenance_logs_matrix_row_id_fkey" FOREIGN KEY (matrix_row_id) REFERENCES matrix_rows(id) ON DELETE CASCADE;
alter table public.led_maintenance_logs add constraint "led_maintenance_logs_photo_data_list_max_3" CHECK (((photo_data_list IS NULL) OR ((jsonb_typeof(photo_data_list) = 'array'::text) AND (jsonb_array_length(photo_data_list) <= 3))));
alter table public.led_maintenance_logs add constraint "led_maintenance_logs_repaired_by_fkey" FOREIGN KEY (repaired_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.led_report_summary_changes add constraint "led_report_summary_changes_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.led_report_summary_changes add constraint "led_report_summary_changes_report_id_fkey" FOREIGN KEY (report_id) REFERENCES led_event_reports(id) ON DELETE RESTRICT;
alter table public.maintenance_requests add constraint "maintenance_requests_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.maintenance_requests add constraint "maintenance_requests_department_check" CHECK ((department = ANY (ARRAY['lighting'::text, 'video'::text, 'rigging'::text, 'general'::text])));
alter table public.maintenance_requests add constraint "maintenance_requests_inventory_record_type_check" CHECK ((inventory_record_type = ANY (ARRAY['unit'::text, 'matrix_model'::text, 'matrix_row'::text])));
alter table public.maintenance_requests add constraint "maintenance_requests_list_id_fkey" FOREIGN KEY (list_id) REFERENCES equipment_lists(id) ON DELETE CASCADE;
alter table public.maintenance_requests add constraint "maintenance_requests_list_item_id_fkey" FOREIGN KEY (list_item_id) REFERENCES equipment_list_items(id) ON DELETE CASCADE;
alter table public.maintenance_requests add constraint "maintenance_requests_quantity_check" CHECK ((quantity > 0));
alter table public.maintenance_requests add constraint "maintenance_requests_received_by_fkey" FOREIGN KEY (received_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.maintenance_requests add constraint "maintenance_requests_received_quantity_check" CHECK (((received_quantity >= 0) AND (received_quantity <= quantity)));
alter table public.maintenance_requests add constraint "maintenance_requests_reported_by_fkey" FOREIGN KEY (reported_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.maintenance_requests add constraint "maintenance_requests_status_check" CHECK ((status = ANY (ARRAY['pending_report'::text, 'reported'::text, 'sent'::text, 'received'::text, 'resolved'::text])));
alter table public.maintenance_requests add constraint "maintenance_requests_tested_by_fkey" FOREIGN KEY (tested_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.maintenance_requests add constraint "maintenance_requests_tested_quantity_check" CHECK (((tested_quantity >= 0) AND (tested_quantity <= received_quantity)));
alter table public.matrix_manual_orders add constraint "matrix_manual_orders_block_order_check" CHECK ((jsonb_typeof(block_order) = 'array'::text));
alter table public.matrix_manual_orders add constraint "matrix_manual_orders_item_order_by_block_check" CHECK ((jsonb_typeof(item_order_by_block) = 'object'::text));
alter table public.matrix_manual_orders add constraint "matrix_manual_orders_subcategory_id_fkey" FOREIGN KEY (subcategory_id) REFERENCES subcategories(id) ON DELETE CASCADE;
alter table public.matrix_models add constraint "hems_pcs_per_box_valid" CHECK (((pcs_per_box IS NULL) OR ((pcs_per_box >= 1) AND (pcs_per_box <= 1000000))));
alter table public.matrix_models add constraint "matrix_models_category_id_fkey" FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE;
alter table public.matrix_models add constraint "matrix_models_model_type_check" CHECK ((model_type = ANY (ARRAY['length_based'::text, 'component'::text, 'rack'::text])));
alter table public.matrix_models add constraint "matrix_models_subcategory_id_fkey" FOREIGN KEY (subcategory_id) REFERENCES subcategories(id) ON DELETE CASCADE;
alter table public.matrix_rows add constraint "hems_pcs_per_box_valid" CHECK (((pcs_per_box IS NULL) OR ((pcs_per_box >= 1) AND (pcs_per_box <= 1000000))));
alter table public.matrix_rows add constraint "matrix_rows_model_id_fkey" FOREIGN KEY (model_id) REFERENCES matrix_models(id) ON DELETE CASCADE;
alter table public.notifications add constraint "notifications_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.profiles add constraint "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.subcategories add constraint "subcategories_category_id_fkey" FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE;
alter table public.units add constraint "units_item_id_fkey" FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE;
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
$function$
;
CREATE OR REPLACE FUNCTION public.can_complete_maintenance_request(p_department text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and (
    public.hems_current_user_role()='admin' or (
      public.hems_current_user_role()='head'
      and lower(btrim(coalesce(p_department,''))) in ('lighting','video','rigging')
      and public.hems_current_user_department()=lower(btrim(p_department))
    ));
$function$
;
CREATE OR REPLACE FUNCTION public.can_edit_equipment_list_items(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.equipment_lists as l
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
CREATE OR REPLACE FUNCTION public.can_view_equipment_list(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.equipment_lists as l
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
CREATE OR REPLACE FUNCTION public.can_view_maintenance_request(p_department text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and (public.is_equipment_list_manager() is true
    or public.can_complete_maintenance_request(p_department) is true);
$function$
;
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
    from public.equipment_lists l left join public.profiles p on p.id=l.created_by
    where public.is_equipment_list_manager() is true and l.status='pending'
      and l.list_type::text<>'internal_use' and l.created_by is distinct from auth.uid()
    union all
    select 'testing:' || r.id::text,'testing',
      'RECEIVED - TESTING REQUIRED',
      r.source_reference || ' - ' || r.display_name ||
        case when nullif(btrim(r.serial_number),'') is not null then ' - SN ' || r.serial_number else '' end ||
        ' - ' || (r.received_quantity-r.tested_quantity)::text || ' pcs waiting to be tested',
      '/inventory/lists/' || r.list_id::text,coalesce(r.received_at,r.updated_at,r.created_at)
    from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
    where public.can_complete_maintenance_request(r.department) is true
      and r.source_type='maintenance' and r.status='received' and l.status::text='active'
      and r.received_quantity>r.tested_quantity and r.received_by is distinct from auth.uid()
  )
  select coalesce(jsonb_agg(to_jsonb(page)),'[]'::jsonb) into result
  from (select * from tasks order by created_at desc,id limit 100) page;
  return result;
end; $function$
;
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
  select * into line from public.equipment_list_items where list_id=p_list_id
    and inventory_record_type=record_type and inventory_record_id=p_record_id order by created_at,id limit 1 for update;
  select * into parent from public.equipment_lists where id=p_list_id for update;
  if not found or parent.list_type::text not in ('local_event','dry_hire','transfer_out')
    or not (parent.status::text in ('active','partially_returned') or (parent.list_type::text='transfer_out' and parent.status::text='closed')) then
    raise exception 'This list is no longer eligible for additional dispatch. Reopen the list to review its status.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  -- A line may have been added while waiting for the parent lock.
  select * into line from public.equipment_list_items where list_id=p_list_id
    and inventory_record_type=record_type and inventory_record_id=p_record_id order by created_at,id limit 1 for update;
  if p_record_type='matrix_row' and not exists(select 1 from public.matrix_rows where id=p_record_id and item_id is not null) then
    raise exception 'Use the LED cabinet picker for this inventory row.' using errcode='23514'; end if;
  -- A stale screen (including a lost success response) must not dispatch twice.
  if p_expected_requested is null or p_expected_requested is distinct from
    (select coalesce(sum(requested_quantity),0)::bigint from public.equipment_list_items
      where list_id=parent.id and inventory_record_type=record_type and inventory_record_id=p_record_id) then
    raise exception 'This list quantity changed. Refresh the list and review the additional dispatch before trying again.' using errcode='40001'; end if;
  perform public.hems_assert_outgoing_reservation(p_record_type,p_record_id,p_quantity,parent.id,p_display_name);
  previous_requested:=coalesce(line.requested_quantity,0); previous_approved:=coalesce(line.approved_quantity,0);
  if line.id is not null then
    update public.equipment_list_items set requested_quantity=previous_requested+p_quantity,updated_at=now()
      where id=line.id returning id into target_id;
  else
    if nullif(btrim(p_display_name),'') is null then raise exception 'Equipment name is required.'; end if;
    insert into public.equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,
      display_name,serial_number,block_name,requested_quantity,approved_quantity,metadata)
      values(parent.id,record_type,p_record_id,p_parent_id,btrim(p_display_name),null,p_block_name,p_quantity,0,
        coalesce(p_metadata,'{}'::jsonb) || jsonb_build_object('matrix_source','generic','custom_item',false)) returning id into target_id;
  end if;
  -- The existing addition trigger must perform dispatch and audit atomically.
  select * into line from public.equipment_list_items where id=target_id;
  if line.approved_quantity is distinct from previous_approved+p_quantity
    or line.requested_quantity is distinct from previous_requested+p_quantity then
    raise exception 'The active dispatch trigger is not configured. No addition was saved.' using errcode='23514'; end if;
  select jsonb_build_object('id',target_id,'requested_quantity',sum(requested_quantity),'approved_quantity',sum(approved_quantity),
    'returned_ok_quantity',sum(coalesce(returned_ok_quantity,0)),'returned_maintenance_quantity',sum(coalesce(returned_maintenance_quantity,0)))
    into result from public.equipment_list_items where list_id=parent.id and inventory_record_type=record_type and inventory_record_id=p_record_id;
  update public.equipment_lists set updated_at=now() where id=parent.id;
  return result;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_add_ksa_item(p_list_id uuid, p_record_type text, p_record_id uuid, p_quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; stock record; existing public.equipment_list_items%rowtype; item_id uuid; area numeric; line_metadata jsonb; new_quantity integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  select * into parent from public.equipment_lists where id=p_list_id for no key update;
  if not found or parent.list_type::text <> 'transfer_in' or parent.status::text not in ('draft','pending')
    or not public.hems_can_edit_equipment_list(p_list_id) then raise exception 'Choose your Transfer In draft or a Pending list you can manage.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  perform public.hems_ksa_capacity(p_record_type,p_record_id);
  select * into stock from public.hems_ksa_stock_records() where record_type=p_record_type and record_id=p_record_id;
  if not found or p_quantity is null or p_quantity<1 or p_quantity>stock.selectable_quantity then raise exception 'This KSA quantity is no longer available. Refresh and try again.' using errcode='23514'; end if;
  select * into existing from public.equipment_list_items where list_id=p_list_id and inventory_record_type::text=p_record_type and inventory_record_id=p_record_id for update;
  if found then
    if p_record_type='unit' then raise exception 'This serial number is already selected.'; end if;
    new_quantity:=existing.requested_quantity+p_quantity;
    line_metadata:=existing.metadata;
    area:=coalesce((stock.metadata->>'cabinet_area_sqm')::numeric,0);
    if area>0 then line_metadata:=coalesce(line_metadata,'{}'::jsonb) || jsonb_build_object('requested_sqm',new_quantity*area,'actual_sqm',new_quantity*area,'cabinet_area_sqm',area); end if;
    update public.equipment_list_items set requested_quantity=new_quantity,metadata=line_metadata,updated_at=now() where id=existing.id returning id into item_id;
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
CREATE OR REPLACE FUNCTION public.hems_add_ksa_units(p_list_id uuid, p_item_id uuid, p_unit_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; valid_count integer; added_count integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  select * into parent from public.equipment_lists where id=p_list_id for no key update;
  if not found or parent.list_type::text<>'transfer_in' or parent.status::text not in ('draft','pending')
    or not public.hems_can_edit_equipment_list(p_list_id) then raise exception 'Choose an editable Transfer In draft.' using errcode='42501'; end if;
  if p_unit_ids is null or cardinality(p_unit_ids)<1 or cardinality(p_unit_ids)>1000 or array_position(p_unit_ids,null) is not null
    or (select count(distinct id) from unnest(p_unit_ids) as targets(id))<>cardinality(p_unit_ids) then
    raise exception 'Choose between 1 and 1000 distinct serial units.' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  perform 1 from public.units where id=any(p_unit_ids) order by id for update;
  select count(*) into valid_count from public.units where id=any(p_unit_ids) and item_id=p_item_id and status::text='in_ksa';
  if valid_count<>cardinality(p_unit_ids) then raise exception 'One selected serial is no longer in KSA. Refresh the serial list.' using errcode='40001'; end if;
  if exists (select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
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
    from public.units u join public.items item on item.id=u.item_id
      join public.subcategories subcategory on subcategory.id=item.subcategory_id join public.categories category on category.id=subcategory.category_id
    where u.id=any(p_unit_ids) and u.item_id=p_item_id and u.status::text='in_ksa';
  get diagnostics added_count=row_count;
  if added_count<>cardinality(p_unit_ids) then raise exception 'The equipment model changed. Refresh before adding.' using errcode='40001'; end if;
  return jsonb_build_object('list_id',p_list_id,'added_quantity',added_count);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_archive_transfer_out(p_list_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; line public.equipment_list_items%rowtype;
  required integer; delta integer; changed integer; ksa boolean;
begin
  if auth.uid() is null or not public.is_equipment_list_manager() then raise exception 'Only Warehouse or Admin can sync dispatched transfers.' using errcode = '42501'; end if;
  select * into parent from public.equipment_lists where id = p_list_id for no key update;
  if not found or parent.list_type::text <> 'transfer_out' or parent.status::text not in ('active','partially_returned','closed') then raise exception 'Choose a dispatched Transfer Out.' using errcode = '42501'; end if;
  if parent.status::text = 'closed' then return jsonb_build_object('status','closed','id',p_list_id); end if;
  perform pg_catalog.pg_advisory_xact_lock(742193, 1);
  ksa := coalesce(parent.destination_name,'') ~* '\m(ksa|saudi|riyadh|jeddah|dammam)\M';
  for line in select * from public.equipment_list_items where list_id = p_list_id order by inventory_record_type,inventory_record_id for update loop
    if line.inventory_record_type::text = 'item' or coalesce(line.metadata->>'custom_item','false') = 'true' then continue; end if;
    required := greatest(0,line.approved_quantity-coalesce(line.returned_ok_quantity,0)-coalesce(line.returned_maintenance_quantity,0));
    delta := greatest(0, required-coalesce(line.transfer_received_quantity,0));
    if ksa and delta > 0 then
      if line.inventory_record_type::text = 'unit' then
        if required <> 1 or exists (select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
          where i.inventory_record_type::text='unit' and i.inventory_record_id=line.inventory_record_id and i.list_id<>p_list_id
          and l.status::text in ('active','partially_returned') and l.list_type::text <> 'transfer_in'
          and i.approved_quantity > coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then
          raise exception 'Review overlapping active serial % before syncing.',line.serial_number using errcode='23514';
        end if;
        update public.units set status='in_ksa' where id=line.inventory_record_id and status::text in ('in_use','in_ksa');
      elsif line.inventory_record_type::text='matrix_model' then
        update public.matrix_models set in_use_qty=coalesce(in_use_qty,0)-delta,in_ksa_qty=coalesce(in_ksa_qty,0)+delta
          where id=line.inventory_record_id and coalesce(in_use_qty,0)>=delta;
      elsif line.inventory_record_type::text='matrix_row' then
        update public.matrix_rows set in_use_qty=coalesce(in_use_qty,0)-delta,in_ksa_qty=coalesce(in_ksa_qty,0)+delta
          where id=line.inventory_record_id and coalesce(in_use_qty,0)>=delta;
      else raise exception 'Unsupported stock type.' using errcode='23514'; end if;
      get diagnostics changed=row_count;
      if changed<>1 then raise exception 'Stock changed for %. Review this delivery note before syncing.',line.display_name using errcode='40001'; end if;
    end if;
    update public.equipment_list_items set transfer_received_quantity=required,transfer_received_at=now(),transfer_received_by=auth.uid() where id=line.id;
  end loop;
  update public.equipment_lists set status='closed',closed_at=now(),updated_at=now() where id=p_list_id;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(p_list_id,'transfer_archived',parent.reference || ' saved as delivery note',auth.uid(),coalesce((select full_name from public.profiles where id=auth.uid()),'Warehouse'),jsonb_build_object('destination',parent.destination_name,'ksa',ksa));
  return jsonb_build_object('id',p_list_id,'status','closed');
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_assert_dispatch_reservation(p_type text, p_record_id uuid, p_quantity bigint, p_list_id uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb;
begin
  select to_jsonb(l) into target from public.equipment_lists l where id=p_list_id;
  if target is null then raise exception 'Equipment list not found.' using errcode='23514'; end if;
  perform public.hems_assert_outgoing_window(p_type,p_record_id,p_quantity,p_list_id,p_name,
    public.hems_reservation_target_period(jsonb_set(target,'{status}','"active"'::jsonb),true));
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_assert_outgoing_reservation(p_type text, p_record_id uuid, p_quantity bigint, p_exclude_list uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; span daterange:=daterange(null,null,'[]');
begin
  if p_exclude_list is not null then
    select to_jsonb(l) into target from public.equipment_lists l where id=p_exclude_list;
    if target is null then raise exception 'Equipment list not found.' using errcode='23514'; end if;
    span:=public.hems_reservation_target_period(target,true);
  end if;
  perform public.hems_assert_planned_outgoing_window(p_type,p_record_id,p_quantity,p_exclude_list,p_name,span);
end; $function$
;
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
      into label from public.units u where u.id=p_record_id;
  end if;
  if p_quantity is null or p_quantity<1 or p_quantity>usable or (p_type='unit' and p_quantity<>1) then
    raise exception 'Only % available for %. Requested: %. Reserved in overlapping Pending lists: %.',usable,coalesce(label,p_name,p_record_id::text),p_quantity,reserved
      using errcode='23514',detail=jsonb_build_object('record_type',p_type,'record_id',p_record_id,
        'available',usable,'requested',p_quantity,'reserved',reserved,'period',p_period::text)::text;
  end if;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_assert_planned_outgoing_window(p_type text, p_record_id uuid, p_quantity bigint, p_exclude_list uuid, p_name text, p_period daterange)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; free bigint; capacity bigint; label text:=coalesce(p_name,p_record_id::text);
begin
  select to_jsonb(l) into target from public.equipment_lists l where id=p_exclude_list;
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
      into label from public.units u where u.id=p_record_id;
  end if;
  if p_quantity is null or p_quantity<1 or p_quantity>capacity or (p_type='unit' and p_quantity<>1) then
    raise exception 'Only % unit(s) are available for % on these dates. Requested: %.',capacity,label,p_quantity using errcode='23514';
  end if;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_assert_quantity_no_dependencies(p_record uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare fk record; referenced boolean;
begin
  for fk in select c.conrelid::regclass as relation,a.attname as column_name,cardinality(c.conkey) as keys
    from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='public.matrix_models'::regclass
  loop
    if fk.keys<>1 then raise exception 'A custom inventory dependency needs review before conversion.'; end if;
    execute format('select exists(select 1 from %s where %I=$1)',fk.relation,fk.column_name) into referenced using p_record;
    if referenced then raise exception 'Inventory history in % still references this item. Nothing was deleted.',fk.relation using errcode='23514'; end if;
  end loop;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_assert_serialization_unlinked(p_record uuid, p_units uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare conflict text;
begin
  select l.reference into conflict from public.equipment_list_items i
    join public.equipment_lists l on l.id=i.list_id
    where l.status::text in ('draft','pending','active','partially_returned')
      and ((i.inventory_record_type::text='unit' and (i.parent_record_id=p_record or i.inventory_record_id=any(p_units)))
        or (i.inventory_record_type::text='matrix_model' and i.inventory_record_id=p_record)
        or (i.inventory_record_type::text='item' and i.inventory_record_id=p_record))
    order by l.created_at limit 1;
  if found then raise exception 'This item is linked to open list %. Finish/receive or remove its draft selection before changing serialization or stock.',conflict using errcode='23514'; end if;
  if exists(select 1 from public.maintenance_requests r where
      (r.parent_record_id=p_record or r.inventory_record_id=p_record or r.inventory_record_id=any(p_units))
      and coalesce(r.status::text,'') not in ('reported','resolved')) then
    raise exception 'This item has an open repair/testing request. Finish that workflow first.' using errcode='23514';
  end if;
  -- Even recovered Missing history must keep its physical inventory references.
  if exists(select 1 from public.hems_missing_equipment m where
      m.inventory_record_id=p_record or m.inventory_record_id=any(p_units)) then
    raise exception 'This item has Missing history. Keep its existing inventory records.' using errcode='23514';
  end if;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_assert_switchable_subcategory(p_subcategory uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare category_id uuid;
begin
  select s.category_id into category_id from public.subcategories s
    where s.id=p_subcategory and s.type::text in ('fixture_units','lighting','lens_units');
  if not found then
    raise exception 'Serialization can be changed only on Lighting Fixture and Serialized inventory pages.' using errcode='23514';
  end if;
  return category_id;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_calendar_access()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('user_id',auth.uid(),'role',public.hems_current_user_role(),'can_edit',public.hems_calendar_write_allowed());
$function$
;
CREATE OR REPLACE FUNCTION public.hems_calendar_details_payload(p_type text, p_client_name text, p_venue text, p_location_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare client_value text:=btrim(coalesce(p_client_name,'')); venue_value text:=btrim(coalesce(p_venue,'')); url_value text:=btrim(coalesce(p_location_url,''));
begin
  if p_type is null or p_type not in ('local_event','dry_hire') or length(client_value)>160 or length(venue_value)>200 then raise exception 'Choose an event type, client name up to 160 characters and location up to 200.' using errcode='23514'; end if;
  if p_type='dry_hire' and client_value<>'' then raise exception 'Client name is for Local Event planning. Dry Hire keeps its existing company field.' using errcode='23514'; end if;
  if url_value<>'' and (length(url_value)>2048 or url_value ~ '[[:space:]<>]' or strpos(url_value,chr(92))>0 or
    url_value !~* '^https://((www\.)?google\.com/maps([/?#]|$)|maps\.google\.com([/?#]|$)|maps\.app\.goo\.gl/[^/?#]|goo\.gl/maps/[^/?#]|maps\.apple\.com([/?#]|$)|(www\.)?bing\.com/maps([/?#]|$)|(www\.)?openstreetmap\.org([/?#]|$))') then
    raise exception 'Use a valid https Google Maps, Apple Maps, Bing Maps or OpenStreetMap link (up to 2048 characters).' using errcode='23514';
  end if;
  return jsonb_build_object('client_name',client_value,'venue',venue_value,'location_url',url_value);
end;
$function$
;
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
    from public.equipment_lists l
    where l.list_type::text='dry_hire' and l.status::text in ('pending','active','partially_returned','closed')
      and l.pickup_date is not null and l.return_date is not null and l.return_date>=l.pickup_date
      and l.pickup_date<=p_end_date and l.return_date>=p_start_date
    order by l.id limit p_limit offset p_offset;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_calendar_event_schedule(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('event',to_jsonb(e),'can_edit',public.hems_can_edit_calendar_event(e.id),
    'days',coalesce((select jsonb_agg(jsonb_build_object('phase',d.phase,'date',d.event_date,'start_time',d.start_time,'end_time',d.end_time,'end_next_day',d.end_next_day)
      order by d.event_date,case d.phase when 'setup' then 1 when 'rehearsal' then 2 when 'show' then 3 when 'dismantling' then 4 when 'collection' then 5 else 6 end)
      from public.hems_calendar_event_days d where d.event_id=e.id),'[]'::jsonb))
  from public.hems_calendar_events e where e.id=p_event_id and auth.uid() is not null;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_calendar_schedule_payload(p_type text, p_days jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare row jsonb; phase text; date_value date; start_value text; end_value text; next_day boolean; result jsonb:='[]';
begin
  if p_type is null or p_type not in ('local_event','dry_hire') or jsonb_typeof(p_days) is distinct from 'array' then raise exception 'Choose an event type and schedule entries.' using errcode='23514'; end if;
  if jsonb_array_length(p_days)<1 or jsonb_array_length(p_days)>366 then raise exception 'Add 1 to 366 schedule entries.' using errcode='23514'; end if;
  for row in select value from jsonb_array_elements(p_days) loop
    if jsonb_typeof(row) is distinct from 'object' then raise exception 'Invalid schedule entry.' using errcode='23514'; end if;
    if exists(select 1 from jsonb_object_keys(row) key where key not in ('phase','date','start_time','end_time','end_next_day')) then raise exception 'Invalid schedule entry.' using errcode='23514'; end if;
    phase:=row->>'phase';
    if phase is null or (p_type='local_event' and phase not in ('setup','rehearsal','show','dismantling'))
      or (p_type='dry_hire' and phase not in ('collection','return')) then raise exception 'Choose phases matching the event type.' using errcode='23514'; end if;
    if jsonb_typeof(row->'date') is distinct from 'string' or (row->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Choose a date for each entry.' using errcode='23514'; end if;
    begin date_value:=(row->>'date')::date; exception when others then raise exception 'Choose a valid schedule date.' using errcode='23514'; end;
    start_value:=row->>'start_time';end_value:=row->>'end_time';
    if (start_value is not null and (jsonb_typeof(row->'start_time')<>'string' or start_value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      or (end_value is not null and (jsonb_typeof(row->'end_time')<>'string' or end_value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')) then raise exception 'Choose valid times or leave them TBC.' using errcode='23514'; end if;
    if row ? 'end_next_day' and jsonb_typeof(row->'end_next_day')<>'boolean' then raise exception 'Choose whether the end is next day.' using errcode='23514'; end if;
    next_day:=coalesce((row->>'end_next_day')::boolean,false);
    if not next_day and start_value is not null and end_value is not null and end_value<start_value then raise exception 'For overnight timing select End next day.' using errcode='23514'; end if;
    result:=result||jsonb_build_array(jsonb_build_object('phase',phase,'date',date_value,'start_time',start_value,'end_time',end_value,'end_next_day',next_day));
  end loop;
  if exists(select 1 from jsonb_array_elements(result) as entries(value) group by value->>'date',value->>'phase' having count(*)>1) then raise exception 'This phase is already added on that date.' using errcode='23514'; end if;
  select jsonb_agg(value order by value->>'date',case value->>'phase' when 'setup' then 1 when 'rehearsal' then 2 when 'show' then 3 when 'dismantling' then 4 when 'collection' then 5 else 6 end)
    into result from jsonb_array_elements(result) as entries(value);
  return result;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_calendar_write_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists(select 1 from public.profiles where id=auth.uid() and role::text in ('admin','project_manager'));
$function$
;
CREATE OR REPLACE FUNCTION public.hems_can_edit_calendar_event(p_event_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.hems_calendar_write_allowed() and exists(select 1 from public.hems_calendar_events where id=p_event_id);
$function$
;
CREATE OR REPLACE FUNCTION public.hems_can_edit_equipment_list(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists (
    select 1 from public.equipment_lists l where l.id = p_list_id and (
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
CREATE OR REPLACE FUNCTION public.hems_can_edit_list_item(p_list_id uuid, p_metadata jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.hems_can_edit_equipment_list(p_list_id)
    and exists (
      select 1
      from public.equipment_lists l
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
CREATE OR REPLACE FUNCTION public.hems_can_save_matrix_order()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role::text in ('admin', 'warehouse_manager')
  );
$function$
;
CREATE OR REPLACE FUNCTION public.hems_can_view_equipment_list(p_list_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists (
    select 1 from public.equipment_lists l where l.id = p_list_id and (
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
  select * into parent from public.equipment_lists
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
      select 1 from public.equipment_list_items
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
  delete from public.equipment_list_items where list_id = p_list_id;
  delete from public.equipment_list_activity where list_id = p_list_id;
  delete from public.equipment_lists where id = p_list_id;

  -- No cancelled/archive record is kept. Existing dependent-row foreign keys
  -- keep their normal cascade behavior. An error rolls back the whole call.
  return jsonb_build_object('id', p_list_id, 'status', 'deleted');
end;
$function$
;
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
      from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
      where r.inventory_record_type='matrix_row' and r.inventory_record_id=new.matrix_row_id
        and r.source_type='maintenance' and r.status in ('sent','received')
        and r.quantity>r.tested_quantity and l.list_type='maintenance' and l.status='active';
    end if;
  end if;
  return new;
end; $function$
;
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
    from public.equipment_list_items i where i.list_id=target_list_id and i.inventory_record_type::text<>'item'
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
    from public.equipment_list_items i where i.list_id=target_list_id and i.inventory_record_type::text<>'item'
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
end; $function$
;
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
        select 1 from public.equipment_list_items i where i.list_id=old.id
          and (coalesce(i.approved_quantity,0)>0
            or coalesce(i.returned_ok_quantity,0)>0
            or coalesce(i.returned_maintenance_quantity,0)>0
            or coalesce(i.transfer_received_quantity,0)>0
            or coalesce(i.missing_quantity,0)>0)
      ) then
      raise exception 'This list has dispatch or receipt history. Refresh and review it before deleting.' using errcode='23514';
    end if;
    delete from public.equipment_list_items where list_id=old.id;
  end if;
  -- Active/closed lists still reach the original protection unchanged.
  return old;
end;
$function$
;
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
  select * into line from public.equipment_list_items where id=p_list_item_id for update;
  if not found then raise exception 'List item not found.' using errcode='P0002'; end if;
  select * into parent from public.equipment_lists where id=line.list_id for update;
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
    update public.units set status='in_use' where id=line.inventory_record_id and coalesce(status::text,'available')='available';
    if not found then raise exception 'This serial is no longer Available.' using errcode='23514'; end if;
  else
    select coalesce(sum(greatest(0,(case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
      -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)
      into active_qty from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type=line.inventory_record_type and i.inventory_record_id=line.inventory_record_id
        and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in');
    if line.inventory_record_type::text='matrix_model' then
      select coalesce(in_use_qty,0) into occupied from public.matrix_models where id=line.inventory_record_id for update;
    else
      select coalesce(in_use_qty,0),item_id into occupied,stock_parent
        from public.matrix_rows where id=line.inventory_record_id for update;
      generic_row:=stock_parent is not null;
      if generic_row is distinct from (coalesce(line.metadata->>'matrix_source','')='generic') then
        raise exception 'The inventory source does not match this receipt. Review the item first.' using errcode='23514';
      end if;
    end if;
    if occupied is null or occupied<active_qty then
      raise exception 'Stock counters do not match active movements. Review stock before correcting this receipt.' using errcode='23514';
    end if;
    if line.inventory_record_type::text='matrix_model' then
      update public.matrix_models set in_use_qty=coalesce(in_use_qty,0)+delta where id=line.inventory_record_id;
    else
      update public.matrix_rows set in_use_qty=coalesce(in_use_qty,0)+delta where id=line.inventory_record_id;
      if not generic_row then
        update public.matrix_rows set available_qty=greatest(0,coalesce(qty,0)-coalesce(maintenance_qty,0)
          -coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)) where id=line.inventory_record_id;
      end if;
    end if;
  end if;
  -- Requested/Approved quantities and every Maintenance receipt stay unchanged.
  update public.equipment_list_items set returned_ok_quantity=p_corrected_ok,updated_at=at_time where id=line.id;
  select coalesce(sum(greatest(0,approved_quantity-coalesce(returned_ok_quantity,0)-coalesce(returned_maintenance_quantity,0)-missing_quantity)),0),
    coalesce(sum(coalesce(returned_ok_quantity,0)+coalesce(returned_maintenance_quantity,0)),0)
    into list_remaining,list_received from public.equipment_list_items where list_id=parent.id;
  if list_remaining<1 then raise exception 'The corrected list must still have equipment outside.' using errcode='23514'; end if;
  new_status:=case when list_received>0 then 'partially_returned' else 'active' end;
  update public.equipment_lists set status=new_status,closed_at=null,updated_at=at_time where id=parent.id;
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
  select details_hash into prior_hash from public.hems_calendar_schedule_changes where event_id=p_request_id and request_id=p_request_id;had_request:=found;
  -- Original daily validation checks actor, full schedule and Create identity.
  result:=public.hems_create_calendar_event_schedule(p_request_id,p_title,p_venue,p_note,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This event request was already used with different client or location details.' using errcode='40001'; end if;
    return result;
  end if;
  update public.hems_calendar_events set client_name=details->>'client_name',location_url=details->>'location_url' where id=p_request_id;
  state:=public.hems_calendar_event_schedule(p_request_id);
  update public.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_request_id and request_id=p_request_id;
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
  if actor is null or not exists(select 1 from public.profiles where id=actor and role::text in ('admin','project_manager')) then raise exception 'Sign in with an active HEMS account.' using errcode='42501'; end if;
  if p_request_id is null then raise exception 'Refresh before creating an event.' using errcode='23514'; end if;
  days:=public.hems_calendar_schedule_payload(p_event_type,p_days);
  fingerprint:=md5(jsonb_build_object('title',btrim(coalesce(p_title,'')),'venue',btrim(coalesce(p_venue,'')),'note',btrim(coalesce(p_note,'')),'type',p_event_type,'days',days)::text);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hems-calendar:'||p_request_id::text,0));
  select * into saved from public.hems_calendar_events where id=p_request_id for update;
  if found then
    select * into previous from public.hems_calendar_schedule_changes where event_id=p_request_id and request_id=p_request_id;
    if saved.created_by is distinct from actor or previous.actor_id is distinct from actor then raise exception 'This event request belongs to another user.' using errcode='42501'; end if;
    if previous.action is distinct from 'created' or previous.payload_hash is distinct from fingerprint then raise exception 'This event request was already used with different details.' using errcode='40001'; end if;
    return public.hems_calendar_event_schedule(saved.id)||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
  end if;
  select min((row->>'date')::date),max((row->>'date')::date+case when (row->>'end_next_day')::boolean then 1 else 0 end),min((row->>'date')::date) filter(where row->>'phase'='show')
    into first_date,last_date,show_date_value from jsonb_array_elements(days) row;
  perform public.hems_create_calendar_event(p_request_id,p_title,p_venue,first_date,last_date,p_note);
  update public.hems_calendar_events set event_type=p_event_type,show_date=show_date_value,schedule_mode='daily' where id=p_request_id returning * into saved;
  insert into public.hems_calendar_event_days(event_id,phase,event_date,start_time,end_time,end_next_day)
    select saved.id,row->>'phase',(row->>'date')::date,row->>'start_time',row->>'end_time',(row->>'end_next_day')::boolean from jsonb_array_elements(days) row;
  state:=public.hems_calendar_event_schedule(saved.id);
  insert into public.hems_calendar_schedule_changes(event_id,request_id,action,payload_hash,before_state,after_state,actor_id,actor_name)
    values(saved.id,p_request_id,'created',fingerprint,null,state,actor,saved.created_by_name);
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',0);
end;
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
  select * into saved from public.hems_calendar_events where id=p_request_id for update;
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
  if not found then select * into saved from public.led_event_reports where matrix_row_id=p_row_id and equipment_list_id=p_list_id and testing_date=p_testing_date; end if;
  return to_jsonb(saved);
end; $function$
;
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
  select * into saved from public.led_event_reports where id = p_request_id for update;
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

  select r.qty into total_cabinets from public.matrix_rows r
    join public.matrix_models m on m.id = r.model_id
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
CREATE OR REPLACE FUNCTION public.hems_create_switchable_item_with_packing(p_subcategory_id uuid, p_name text, p_block text, p_description text, p_photo text, p_quantity integer, p_serialized boolean, p_pcs_per_box integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare created jsonb;
begin
  perform public.hems_serialization_admin();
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
CREATE OR REPLACE FUNCTION public.hems_create_switchable_item(p_subcategory_id uuid, p_name text, p_block text, p_description text, p_photo text, p_quantity integer, p_serialized boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result_id uuid; category_id uuid;
begin
  perform public.hems_serialization_admin();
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
  select * into saved from public.hems_calendar_events where id=p_request_id for update;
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
  update public.hems_calendar_events set event_type=p_event_type,show_date=p_show_date where id=p_request_id returning * into saved;
  return to_jsonb(saved);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_current_user_department()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select lower(btrim(coalesce((select department::text from public.profiles where id=auth.uid()),'')));
$function$
;
CREATE OR REPLACE FUNCTION public.hems_current_user_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select lower(btrim(coalesce((select role::text from public.profiles where id=auth.uid()),'')));
$function$
;
CREATE OR REPLACE FUNCTION public.hems_dated_pending_reservations(p_list_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; span daterange; result jsonb; planning jsonb:='{"enabled":false,"rows":[]}'::jsonb; today date:=(now() at time zone 'Asia/Dubai')::date;
begin
  if auth.uid() is null then raise exception 'Sign in to read availability.' using errcode='42501'; end if;
  if p_list_id is not null then
    select to_jsonb(l) into target from public.equipment_lists l where id=p_list_id and public.hems_can_view_equipment_list(l.id);
    if target is null then raise exception 'This list is no longer available to you.' using errcode='42501'; end if;
    span:=public.hems_reservation_target_period(target,true);
  else span:=daterange(today,today,'[]'); end if;
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into result from (
    select p.record_type,p.record_id,
      case when p.record_type='unit' then u.item_id when p.record_type='matrix_row' then coalesce(m.item_id,m.model_id) else p.record_id end as parent_id,
      p.quantity,case when p.record_type<>'unit' or coalesce(u.status::text,'available')='available' then p.quantity else 0 end as available_quantity
    from public.hems_pending_window_totals(span,null) p
    left join public.units u on p.record_type='unit' and u.id=p.record_id
    left join public.matrix_rows m on p.record_type='matrix_row' and m.id=p.record_id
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
  select * into model from public.matrix_models where id=p_record_id and quantity_only for update;
  if not found then raise exception 'This quantity-only item no longer exists.'; end if;
  perform public.hems_assert_switchable_subcategory(model.subcategory_id);
  perform public.hems_assert_serialization_unlinked(p_record_id,'{}'::uuid[]);
  perform public.hems_assert_quantity_no_dependencies(p_record_id);
  if coalesce(model.in_use_qty,0)>0 or coalesce(model.in_ksa_qty,0)>0 or coalesce(model.maintenance_qty,0)>0 then
    raise exception 'This item has Out, KSA or Maintenance stock. Review it before deleting.'; end if;
  delete from public.matrix_models where id=p_record_id and quantity_only;
end; $function$
;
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
    select * into parent from public.equipment_lists where id=old.list_id for no key update;
  else
    select * into parent from public.equipment_lists where id=new.list_id for no key update;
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
    if exists (select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type::text='unit' and i.inventory_record_id=new.inventory_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in')
      and i.approved_quantity>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then
      raise exception 'This serial is already dispatched.';
    end if;
    if ksa then
      update public.units set status='in_ksa' where id=new.inventory_record_id and coalesce(status,'available')='available';
    else
      update public.units set status='in_use' where id=new.inventory_record_id and coalesce(status,'available')='available';
    end if;
    get diagnostics changed=row_count;
    if changed<>1 then raise exception 'This serial is no longer available.' using errcode='23514'; end if;
  elsif new.inventory_record_type::text in ('matrix_model','matrix_row') then
    if new.inventory_record_type::text='matrix_model' then
      select to_jsonb(m) into stock from public.matrix_models m where id=new.inventory_record_id for update;
      generic_row := true;
    else
      select to_jsonb(m) into stock from public.matrix_rows m where id=new.inventory_record_id for update;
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
      into active_qty from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type=new.inventory_record_type and i.inventory_record_id=new.inventory_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in');
    if delta>greatest(0,capacity-greatest(occupied,active_qty)) then
      raise exception 'Only % available. Requested addition: %.',greatest(0,capacity-greatest(occupied,active_qty)),delta using errcode='23514';
    end if;
    if new.inventory_record_type::text='matrix_model' then
      update public.matrix_models set in_use_qty=coalesce(in_use_qty,0)+case when ksa then 0 else delta end,
        in_ksa_qty=coalesce(in_ksa_qty,0)+case when ksa then delta else 0 end where id=new.inventory_record_id;
    else
      update public.matrix_rows set in_use_qty=coalesce(in_use_qty,0)+case when ksa then 0 else delta end,
        in_ksa_qty=coalesce(in_ksa_qty,0)+case when ksa then delta else 0 end where id=new.inventory_record_id;
      if not generic_row then
        update public.matrix_rows set available_qty=greatest(0,coalesce(qty,0)-coalesce(maintenance_qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)) where id=new.inventory_record_id;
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
CREATE OR REPLACE FUNCTION public.hems_draft_share_users(p_list_id uuid)
 RETURNS TABLE(id uuid, full_name text, role text, department text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.equipment_lists l where l.id = p_list_id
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
  select i.list_id into target_list_id from public.equipment_list_items i where i.id = p_item_id;
  if not found then raise exception 'Custom item not found.' using errcode = '42501'; end if;
  select * into parent from public.equipment_lists where id = target_list_id for no key update;
  if not found or parent.status::text <> 'draft' or parent.list_type::text = 'maintenance'
    or not public.hems_can_edit_equipment_list(target_list_id) then
    raise exception 'You cannot edit this draft.' using errcode = '42501';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception 'Enter an item name.' using errcode = '23514';
  end if;
  return query update public.equipment_list_items as i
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
  select * into parent from public.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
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
    update public.equipment_lists set client_company=company,pickup_date=p_pickup_date,return_date=p_return_date,updated_at=now() where id=parent.id;
    select nullif(btrim(full_name),'') into actor from public.profiles where id=caller;
    insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
      values(parent.id,'dry_hire_details_updated',parent.reference || ' Dry Hire name/dates updated',caller,coalesce(actor,'Admin'),
        jsonb_build_object('old_client_company',parent.client_company,'new_client_company',company,
          'old_pickup_date',parent.pickup_date,'new_pickup_date',p_pickup_date,'old_return_date',parent.return_date,'new_return_date',p_return_date));
  end if;
  return jsonb_build_object('id',parent.id,'client_company',company,'pickup_date',p_pickup_date,'return_date',p_return_date,'status',parent.status);
end; $function$
;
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
  select * into parent from public.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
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
    update public.equipment_lists set event_name=event_title,venue=location_name,setup_date=p_setup_date,dismantling_date=p_dismantling_date,updated_at=now() where id=parent.id;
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
  select * into parent from public.equipment_lists where id=p_list_id and public.hems_can_view_equipment_list(id) for update;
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
  update public.equipment_lists set event_name=event_title,venue=location_name,updated_at=now() where id=parent.id;
  select nullif(btrim(full_name),'') into actor from public.profiles where id=caller;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'event_details_updated',parent.reference || ' event details updated',caller,coalesce(actor,'Team member'),
      jsonb_build_object('old_event_name',parent.event_name,'new_event_name',event_title,'old_location',parent.venue,'new_location',location_name));
  return jsonb_build_object('id',parent.id,'event_name',event_title,'venue',location_name,'status',parent.status);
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
  perform public.hems_serialization_admin();
  perform set_config('lock_timeout','5s',true);
  lock table public.equipment_lists,public.equipment_list_items,public.matrix_models in share row exclusive mode;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into model from public.matrix_models where id=p_record_id and quantity_only for update;
  if not found then raise exception 'This quantity-only item no longer exists.'; end if;
  perform public.hems_assert_switchable_subcategory(model.subcategory_id);
  perform public.hems_assert_serialization_unlinked(p_record_id,'{}'::uuid[]);
  if coalesce(model.in_use_qty,0)<>0 then raise exception 'Use Lists to receive dispatched equipment before editing stock.'; end if;
  if p_total is null or p_maintenance is null or p_ksa is null or least(p_total,p_maintenance,p_ksa)<0 or p_total<p_maintenance+p_ksa then
    raise exception 'Total Qty must cover Maintenance and In KSA. Enter non-negative whole quantities.' using errcode='23514'; end if;
  update public.matrix_models set total_qty=p_total,maintenance_qty=p_maintenance,in_ksa_qty=p_ksa where id=p_record_id;
  return jsonb_build_object('id',p_record_id,'total',p_total);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_equipment_lists_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.reference is null or btrim(new.reference) = '' then
    new.reference := public.next_equipment_list_reference(new.list_type);
  end if;

  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_calendar_list_type()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare kind text;
begin
  if new.calendar_event_id is null then return new; end if;
  select event_type into kind from public.hems_calendar_events where id=new.calendar_event_id;
  if found and kind is not null and kind is distinct from new.list_type::text then
    raise exception 'Choose an agenda event matching this list type (Local Event / Dry Hire).' using errcode='23514';
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_calendar_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Null identity is retained for trusted SQL/service-role maintenance; anonymous
  -- clients have no calendar write grants and all write RPCs reject null identity.
  if auth.uid() is not null and public.hems_calendar_write_allowed() is not true then
    raise exception 'Only Admin or Project Manager can change Event Schedule.' using errcode='42501';
  end if;
  return null;
end;
$function$
;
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
  select * into parent from public.equipment_lists where id = new.list_id for no key update;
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
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_equipment_draft_sharing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := auth.uid();
begin
  if caller is null then return new; end if;

  if tg_op = 'UPDATE' then
    -- Submitted Dry Hire header: only Admin, including direct API updates.
    if old.list_type::text='dry_hire' and old.status::text<>'draft'
      and (new.client_company is distinct from old.client_company
        or new.pickup_date is distinct from old.pickup_date or new.return_date is distinct from old.return_date) then
      if public.hems_current_user_role() is distinct from 'admin' then
        raise exception 'Only Admin can edit submitted Dry Hire name or dates.' using errcode='42501'; end if;
      if new.pickup_date is distinct from old.pickup_date or new.return_date is distinct from old.return_date then
        perform public.hems_check_dry_hire_header_dates(to_jsonb(new));
      end if;
    end if;

    -- Scoped metadata-only exception; Submit and Share remain creator-only.
    if old.list_type::text='local_event' and old.status::text='draft' and new.status::text='draft'
      and (to_jsonb(new)-'event_name'-'venue'-'setup_date'-'dismantling_date'-'updated_at') is not distinct from
        (to_jsonb(old)-'event_name'-'venue'-'setup_date'-'dismantling_date'-'updated_at') then
      if public.hems_can_view_equipment_list(old.id) is not true
        or public.hems_current_user_role()='project_manager'
        or (caller=old.created_by or coalesce(old.shared_with @> array[caller],false) or public.hems_current_user_role()='admin') is not true then
        raise exception 'This draft is not shared with you.' using errcode='42501'; end if;
      perform public.hems_check_local_event_header_dates(to_jsonb(new));
      return new;
    end if;
    if old.list_type::text='local_event' and old.status::text<>'draft'
      and (new.event_name is distinct from old.event_name or new.venue is distinct from old.venue
        or new.setup_date is distinct from old.setup_date or new.dismantling_date is distinct from old.dismantling_date) then
      if public.hems_current_user_role() is distinct from 'admin' then
        raise exception 'Only Admin can edit a submitted Local Event name, location or dates.' using errcode='42501'; end if;
      if new.setup_date is distinct from old.setup_date or new.dismantling_date is distinct from old.dismantling_date then
        perform public.hems_check_local_event_header_dates(to_jsonb(new));
      end if;
    end if;
    if old.list_type::text in ('dry_hire', 'local_event', 'transfer_out') then
      if new.created_by is distinct from old.created_by
        or new.list_type is distinct from old.list_type then
        raise exception 'The draft creator and list type cannot be changed.' using errcode = '42501';
      end if;
      if old.status::text = 'draft' then
        if caller is distinct from old.created_by then
          raise exception 'Only the draft creator can change or submit this draft.' using errcode = '42501';
        end if;
        if new.status::text not in ('draft', 'pending') then
          raise exception 'Submit the draft for approval before dispatch.' using errcode = '42501';
        end if;
        if new.status::text = 'pending' then
          new.submitted_by := caller;
        end if;
      end if;
    end if;
    if new.shared_with is not distinct from old.shared_with then return new; end if;
    if old.status::text <> 'draft' or caller is distinct from old.created_by then
      raise exception 'Only the creator can share a draft.' using errcode = '42501';
    end if;
  end if;

  new.shared_with := array(
    select distinct recipient from unnest(coalesce(new.shared_with, '{}'::uuid[])) as shares(recipient)
    where recipient is distinct from new.created_by order by recipient
  );
  if cardinality(new.shared_with) > 0 then
    if new.status::text <> 'draft'
      or new.list_type::text not in ('dry_hire', 'local_event', 'transfer_out')
      or caller is distinct from new.created_by then
      raise exception 'This list cannot be shared.' using errcode = '42501';
    end if;
    if exists (
      select 1 from unnest(new.shared_with) as shares(recipient)
      where recipient is null or not exists (
        select 1 from public.profiles p where p.id = recipient
      )
    ) then
      raise exception 'Choose an existing HEMS user.' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_ksa_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; owner_name name;
begin
  select * into parent from public.equipment_lists where id = (case when tg_op = 'DELETE' then old.list_id else new.list_id end);
  if tg_op = 'UPDATE' and new.list_id is distinct from old.list_id and exists
    (select 1 from public.equipment_lists where id = old.list_id and list_type::text = 'transfer_in') then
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
CREATE OR REPLACE FUNCTION public.hems_guard_ksa_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; capacity integer; reserved bigint;
begin
  select * into parent from public.equipment_lists where id = new.list_id for no key update;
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
    into reserved from public.equipment_list_items i join public.equipment_lists l on l.id = i.list_id
    where l.list_type::text = 'transfer_in' and l.status::text in ('draft','pending','active','partially_returned')
      and i.inventory_record_type = new.inventory_record_type and i.inventory_record_id = new.inventory_record_id and i.id is distinct from new.id;
  if new.requested_quantity < 1 or new.requested_quantity > greatest(0, capacity - reserved) then
    raise exception 'Only % unreserved KSA unit(s) remain for %.', greatest(0, capacity-reserved), new.display_name using errcode = '23514';
  end if;
  if new.inventory_record_type::text = 'unit' and new.requested_quantity <> 1 then raise exception 'A serial number has quantity 1.' using errcode = '23514'; end if;
  return new;
end; $function$
;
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
  select * into report from public.led_event_reports where id=record_row.event_report_id and matrix_row_id=record_row.matrix_row_id for key share;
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
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_missing_list_line()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare held bigint;
begin
  if tg_op='DELETE' then
    if exists(select 1 from public.hems_missing_equipment where list_item_id=old.id) then
      raise exception 'This event has Missing history. Keep its equipment records.' using errcode='23514';
    end if;
    return old;
  end if;
  if tg_op='INSERT' then
    if new.missing_quantity<>0 then raise exception 'Use Mark Missing.' using errcode='42501'; end if;
    return new;
  end if;
  if old.missing_quantity>0 or new.missing_quantity is distinct from old.missing_quantity then
    select coalesce(sum(quantity-recovered_quantity),0) into held from public.hems_missing_equipment where list_item_id=old.id;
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
  select coalesce(sum(quantity-recovered_quantity),0) into held from public.hems_missing_equipment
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
CREATE OR REPLACE FUNCTION public.hems_guard_open_repair_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if exists(select 1 from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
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
  if not exists(select 1 from public.equipment_list_items where list_id=new.id) then
    raise exception 'Add at least one item before submitting.' using errcode='23514'; end if;
  if exists(select 1 from public.equipment_list_items where list_id=new.id and (
    requested_quantity is null or requested_quantity<1 or
    (inventory_record_type::text='item' and coalesce(metadata->>'custom_item','false')<>'true') or
    (inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')='true')
  )) then raise exception 'Review invalid or incorrectly marked custom equipment before submitting.' using errcode='23514'; end if;
  for line in select inventory_record_type::text as kind,inventory_record_id,min(display_name) as name,sum(requested_quantity)::bigint as quantity
    from public.equipment_list_items where list_id=new.id and inventory_record_type::text<>'item'
    group by inventory_record_type,inventory_record_id order by inventory_record_type,inventory_record_id
  loop
    perform public.hems_assert_planned_outgoing_window(line.kind,line.inventory_record_id,line.quantity,new.id,line.name,span);
  end loop;
  return new;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_project_manager_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is not null and public.hems_current_user_role()='project_manager' then
    raise exception 'Project Manager is read-only outside Event Schedule.' using errcode='42501';
  end if;
  return null;
end;
$function$
;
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
 select list_type::text into v_type from public.equipment_lists where id=new.list_id;
 if new.inventory_record_type='unit' and v_type not in ('maintenance','transfer_in') then
  perform 1 from public.units where id=new.inventory_record_id for update;
  if public.hems_unit_has_open_repair(new.inventory_record_id) then
   raise exception 'This unit is at repair or awaiting testing. It cannot be added to an outgoing list.';
  end if;
 end if;
 return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_repair_quantity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_type text;
begin
 if current_user in ('authenticated','anon') then
  v_type:=case when tg_table_name='matrix_models' then 'matrix_model' else 'matrix_row' end;
  if coalesce(new.maintenance_qty,0)<public.hems_open_repair_quantity(v_type,old.id) then
   raise exception 'This quantity is in an active repair. Use Received, then Tested.';
  end if;
 end if;
 return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_repair_request_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if current_user in ('authenticated','anon') and (old.source_type='maintenance' or new.source_type='maintenance') then
  raise exception 'Use the maintenance Received/Tested actions to update this repair request.';
 end if;
 return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_repair_unit_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if current_user in ('authenticated','anon') and new.status is distinct from old.status
    and public.hems_unit_has_open_repair(old.id) then
   raise exception 'This unit has an active repair. Use Received, then Tested, to change its status.';
 end if;
 return new;
end;
$function$
;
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
  select * into parent from public.equipment_lists where id=new.list_id for no key update;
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
    from public.equipment_list_items where list_id=new.list_id
      and inventory_record_type=new.inventory_record_type and inventory_record_id=new.inventory_record_id
      and id is distinct from new.id;
  perform public.hems_assert_outgoing_reservation(new.inventory_record_type::text,new.inventory_record_id,wanted,new.list_id,new.display_name);
  return new;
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
  if caller is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' then
    target_list := old.list_id;
  else
    target_list := new.list_id;
  end if;
  select * into parent from public.equipment_lists where id = target_list for no key update;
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
        select 1 from public.equipment_list_items i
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
CREATE OR REPLACE FUNCTION public.hems_guard_transfer_list_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare owner_name name;
begin
  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc
    where oid = 'public.approve_and_dispatch_equipment_list(uuid)'::regprocedure;
  if current_user = owner_name then return new; end if;
  if tg_op = 'INSERT' then
    if new.list_type::text = 'transfer_in' and new.status::text <> 'draft' then raise exception 'Create a Transfer In draft first.' using errcode = '42501'; end if;
  else
    if (old.list_type::text = 'transfer_in' or new.list_type::text = 'transfer_in') and new.list_type is distinct from old.list_type then raise exception 'Transfer In type cannot be changed.' using errcode = '42501'; end if;
    if new.list_type::text = 'transfer_in' and old.status::text = 'draft' and new.status::text='pending' and auth.uid() is distinct from old.created_by then
      raise exception 'Only the creator can submit this Transfer In draft.' using errcode='42501';
    end if;
    if new.list_type::text = 'transfer_in' and (new.status is distinct from old.status) then
      if not ((old.status::text = 'draft' and new.status::text in ('pending','cancelled')) or (old.status::text = 'pending' and new.status::text = 'cancelled')) then
        raise exception 'Use Transfer In approval or Received to change its status.' using errcode = '42501';
      end if;
    end if;
  end if;
  if new.list_type::text = 'transfer_in' and not (coalesce(new.from_location_name,'') ~* '\m(ksa|saudi|riyadh|jeddah|dammam)\M') then
    raise exception 'This Transfer In workflow is for KSA equipment.' using errcode = '23514';
  end if;
  return new;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_transfer_receipt_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare owner_name name;
begin
  if tg_op='UPDATE' then
    if new.transfer_received_quantity is not distinct from old.transfer_received_quantity and new.transfer_received_at is not distinct from old.transfer_received_at and new.transfer_received_by is not distinct from old.transfer_received_by then return new; end if;
  elsif coalesce(new.transfer_received_quantity,0)=0 and new.transfer_received_at is null and new.transfer_received_by is null then return new; end if;
  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid='public.approve_and_dispatch_equipment_list(uuid)'::regprocedure;
  if current_user is distinct from owner_name then raise exception 'Transfer stock fields are managed by the dispatch workflow.' using errcode='42501'; end if;
  return new;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_guard_warehouse_inventory_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('authenticated', 'anon')
    and lower(btrim(coalesce(public.hems_current_user_role(), ''))) = 'warehouse_manager' then
    raise exception 'Warehouse Manager has view-only access to Inventory. Use Lists for dispatch and receipt.'
      using errcode = '42501';
  end if;
  return null; -- Statement triggers do not return a row.
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_inventory_department(p_category text, p_subcategory text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare route text;
begin
  foreach route in array array[lower(coalesce(p_category,'')),lower(coalesce(p_subcategory,''))] loop
    if route ~ '\m(video|led|screens?|projectors?|projection|media|servers?|network|processors?|cameras?|lenses?|lens)\M' then return 'video';
    elsif route ~ '\m(rigging|truss|trusses|hoists?|motors?|lifting)\M' then return 'rigging';
    elsif route ~ '\m(lighting|lights?|fixtures?|dimmers?|consoles?)\M' then return 'lighting'; end if;
  end loop;
  return 'general';
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_ksa_cabinet_area(p_size text)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare dimensions text[]; width numeric; height numeric; width_unit text; height_unit text;
  normalized text:=lower(replace(replace(replace(coalesce(p_size,''),',','.'),'×','x'),'*','x'));
begin
  dimensions:=regexp_match(normalized,'([0-9]+[.]?[0-9]*)\s*(mm|cm|m)?\s*x\s*([0-9]+[.]?[0-9]*)\s*(mm|cm|m)?');
  if dimensions is null then return 0; end if;
  width:=dimensions[1]::numeric;height:=dimensions[3]::numeric;
  width_unit:=coalesce(nullif(dimensions[2],''),nullif(dimensions[4],''),'');
  height_unit:=coalesce(nullif(dimensions[4],''),nullif(dimensions[2],''),'');
  if width_unit='mm' or (width_unit='' and width>100) then width:=width/1000;
  elsif width_unit='cm' or (width_unit='' and width>2) then width:=width/100; end if;
  if height_unit='mm' or (height_unit='' and height>100) then height:=height/1000;
  elsif height_unit='cm' or (height_unit='' and height>2) then height:=height/100; end if;
  return greatest(0,width*height);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_ksa_capacity(p_type text, p_record uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare stock integer;
begin
  if p_type = 'unit' then
    select case when status::text = 'in_ksa' then 1 else 0 end into stock from public.units where id = p_record for update;
  elsif p_type = 'matrix_model' then
    select coalesce(in_ksa_qty, 0) into stock from public.matrix_models where id = p_record for update;
  elsif p_type = 'matrix_row' then
    select coalesce(in_ksa_qty, 0) into stock from public.matrix_rows where id = p_record for update;
  else raise exception 'Transfer In supports inventory equipment only.' using errcode = '23514';
  end if;
  if not found then raise exception 'This equipment no longer exists.' using errcode = '23514'; end if;
  return greatest(0, stock);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_ksa_inventory_groups(p_search text DEFAULT ''::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; page_size integer:=least(100,greatest(1,coalesce(p_limit,100)));
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  with stock as materialized (select * from public.hems_ksa_stock_records()),
  totals as (
    select record_type,case when record_type='unit' then parent_record_id else record_id end as group_id,
      sum(in_ksa_quantity) as in_ksa_quantity,sum(reserved_quantity) as reserved_quantity,sum(selectable_quantity) as selectable_quantity,
      bool_or(concat_ws(' ',display_name,serial_number,block_name,metadata->>'category') ilike '%' || coalesce(p_search,'') || '%') as matches
    from stock group by 1,2
  ), sample as (
    select distinct on(record_type,case when record_type='unit' then parent_record_id else record_id end)
      record_type,case when record_type='unit' then parent_record_id else record_id end as group_id,
      parent_record_id,display_name,block_name,metadata
    from stock order by record_type,case when record_type='unit' then parent_record_id else record_id end,record_id
  )
  select coalesce(jsonb_agg(to_jsonb(page)),'[]'::jsonb) into result from (
    select t.record_type,t.group_id as record_id,s.parent_record_id,s.display_name,null::text as serial_number,s.block_name,s.metadata,
      t.in_ksa_quantity,t.reserved_quantity,t.selectable_quantity
    from totals t join sample s on s.record_type=t.record_type and s.group_id=t.group_id where t.matches
      order by lower(coalesce(s.metadata->>'category','')),lower(s.display_name),t.record_type,t.group_id
      offset greatest(0,coalesce(p_offset,0)) limit page_size+1
  ) page;
  return jsonb_build_object('items',case when jsonb_array_length(result)>page_size then result-page_size else result end,'has_more',jsonb_array_length(result)>page_size);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_ksa_inventory(p_search text DEFAULT ''::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; page_size integer := least(100,greatest(1,coalesce(p_limit,100)));
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) into result from (
    select * from public.hems_ksa_stock_records() where concat_ws(' ',display_name,serial_number,block_name,metadata->>'category') ilike '%' || coalesce(p_search,'') || '%'
      order by lower(coalesce(metadata->>'category','')),lower(display_name),serial_number nulls last,record_type,record_id
      offset greatest(0,coalesce(p_offset,0)) limit page_size+1
  ) r;
  return jsonb_build_object('items',case when jsonb_array_length(result)>page_size then result- page_size else result end,'has_more',jsonb_array_length(result)>page_size);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_ksa_stock_records()
 RETURNS TABLE(record_type text, record_id uuid, parent_record_id uuid, display_name text, serial_number text, block_name text, metadata jsonb, in_ksa_quantity integer, reserved_quantity bigint, selectable_quantity bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with raw as (
    select 'unit'::text as kind,u.id as rid,u.item_id as pid,jsonb_build_object('serial_number',u.serial,'unit_no',u.unit_no) as row_data,jsonb_build_object('name',i.name,'subcategory_id',i.subcategory_id,'photo_url',i.photo_url) as model_data,1 as quantity
      from public.units u join public.items i on i.id=u.item_id where u.status::text='in_ksa'
    union all
    select 'matrix_model',m.id,m.id,'{}'::jsonb,jsonb_build_object('name',m.name,'subcategory_id',m.subcategory_id,'item_type',m.item_type,'photo_data',m.photo_data),coalesce(m.in_ksa_qty,0)
      from public.matrix_models m where coalesce(m.in_ksa_qty,0)>0
    union all
    select 'matrix_row',r.id,m.id,jsonb_build_object('item_id',r.item_id,'model_id',r.model_id,'cable_length',r.cable_length,'size',r.size,'cabinet_model',r.cabinet_model,'photo_data',r.photo_data),jsonb_build_object('name',m.name,'subcategory_id',m.subcategory_id,'item_type',m.item_type,'photo_data',m.photo_data),coalesce(r.in_ksa_qty,0)
      from public.matrix_rows r join public.matrix_models m on m.id=coalesce(r.item_id,r.model_id)
      where coalesce(r.in_ksa_qty,0)>0
  ), reservations as (
    select i.inventory_record_type::text as kind,i.inventory_record_id as rid,
      sum(greatest(0,i.requested_quantity-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))) as quantity
      from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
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
    left join lateral (select i.metadata,i.block_name,l.id as list_id,l.reference from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type::text=r.kind and i.inventory_record_id=r.rid and l.list_type::text='transfer_out' and l.status::text in ('active','partially_returned','closed')
      order by l.created_at desc,i.created_at desc limit 1) history on true
  where auth.uid() is not null;
$function$
;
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
      not exists (select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
        where i.inventory_record_type::text='unit' and i.inventory_record_id=u.id and l.list_type::text='transfer_in'
          and l.status::text in ('draft','pending','active','partially_returned')
          and i.requested_quantity>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) as selectable
    from public.units u where u.item_id=p_item_id and u.status::text='in_ksa'
      order by u.unit_no nulls last,u.serial nulls last,u.id
  ) choice;
  return jsonb_build_object('units',result);
end; $function$
;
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
    from public.equipment_lists l join public.equipment_list_items i on i.list_id=l.id
      join public.matrix_rows r on r.id=i.inventory_record_id
      join public.matrix_models m on m.id=r.model_id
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
    into cabinet from public.matrix_rows r join public.matrix_models m on m.id=r.model_id
      join public.subcategories s on s.id=m.subcategory_id where r.id=p_row_id and s.type::text='led_screen_units';
  if not found then raise exception 'This LED cabinet no longer exists.' using errcode='23514'; end if;
  with totals as (
    select event_report_id,count(*) filter(where not is_report_summary)::integer as issue_count,
      sum(qty) filter(where counts_stock) as issue_quantity,
      sum(case when not counts_stock then 0 when problem_type in ('damaged_housing','hub_card_problem') then greatest(0,qty-coalesce(repaired_quantity,0)) else greatest(0,stock_quantity) end) as remaining_quantity
    from public.led_maintenance_logs where matrix_row_id=p_row_id and event_report_id is not null group by event_report_id
  ) select coalesce(jsonb_agg((to_jsonb(r)-'summary_note'-'summary_photos') || jsonb_build_object(
    'issue_count',case when r.stock_mode='panel_summary' then (select count(*) from jsonb_each(r.fault_counts) kv where (kv.value::text)::numeric>0) else coalesce(t.issue_count,0) end,
    'issue_quantity',case when r.stock_mode='panel_summary' then r.faulty_cabinets else coalesce(t.issue_quantity,0) end,
    'remaining_quantity',coalesce(t.remaining_quantity,0)) order by r.testing_date desc,r.created_at desc),'[]'::jsonb)
    into reports from public.led_event_reports r left join totals t on t.event_report_id=r.id where r.matrix_row_id=p_row_id;
  select count(*)::integer into old_count from public.led_maintenance_logs where matrix_row_id=p_row_id and event_report_id is null;
  return jsonb_build_object('row',cabinet,'reports',reports,'legacy_issue_count',old_count);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_led_issue_has_independent_scope(p_issue_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.led_maintenance_logs x
    where x.id=p_issue_id and x.is_report_summary and x.counts_stock and x.event_report_id is not null
      and not exists(select 1 from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
        where r.inventory_record_type='matrix_row' and r.inventory_record_id=x.matrix_row_id
          and r.source_type='maintenance' and r.status in ('sent','received') and r.quantity>r.tested_quantity
          and l.list_type='maintenance' and l.status='active' and not (r.id=any(x.prior_external_repair_ids))));
$function$
;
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
  select * into v_stock from public.matrix_rows where id=v_row for update;
  if not found then
   if tg_op='DELETE' then return old; end if;
   raise exception 'The LED stock row no longer exists.';
  end if;
  select coalesce(sum(r.quantity-r.tested_quantity),0)::integer into v_floor
   from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
   where r.inventory_record_type='matrix_row' and r.inventory_record_id=v_row
    and r.source_type='maintenance' and r.status in ('sent','received') and l.status='active';
  if coalesce(v_stock.maintenance_qty,0)+v_delta<v_floor then
   raise exception 'This LED quantity is in an active repair. Use Received, then Tested.';
  end if;
  if v_delta>0 and v_delta>greatest(0,coalesce(v_stock.qty,0)-coalesce(v_stock.in_use_qty,0)-coalesce(v_stock.in_ksa_qty,0)-coalesce(v_stock.maintenance_qty,0)) then
   raise exception 'The report quantity exceeds the available LED stock.';
  end if;
  update public.matrix_rows set maintenance_qty=greatest(0,coalesce(maintenance_qty,0)+v_delta),
    available_qty=greatest(0,coalesce(qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)-greatest(0,coalesce(maintenance_qty,0)+v_delta))
  where id=v_row;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_led_local_repair_capacity(p_issue_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select greatest(0,least(x.stock_quantity,coalesce(c.maintenance_qty,0)-public.hems_open_repair_quantity('matrix_row',c.id)))
    from public.led_maintenance_logs x join public.matrix_rows c on c.id=x.matrix_row_id
    where x.id=p_issue_id and public.hems_led_issue_has_independent_scope(x.id)),0);
$function$
;
CREATE OR REPLACE FUNCTION public.hems_led_panel_summary(p_report_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare report public.led_event_reports%rowtype; cabinet jsonb; ledger jsonb; legacy jsonb; repairs jsonb; changes jsonb; blocked boolean;
begin
  if auth.uid() is null then raise exception 'Sign in to view LED reports.' using errcode='42501'; end if;
  select * into report from public.led_event_reports where id=p_report_id;
  if not found then raise exception 'This event report no longer exists.' using errcode='23514'; end if;
  select jsonb_build_object('id',r.id,'size',r.size,'cabinet_model',r.cabinet_model,'model_name',m.name,
    'available_qty',r.available_qty,'maintenance_qty',r.maintenance_qty)
    into cabinet from public.matrix_rows r join public.matrix_models m on m.id=r.model_id where r.id=report.matrix_row_id;
  select to_jsonb(x) into ledger from public.led_maintenance_logs x where x.event_report_id=p_report_id and x.is_report_summary;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into legacy
    from public.led_maintenance_logs x where x.event_report_id=p_report_id and not x.is_report_summary;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id),'[]'::jsonb) into repairs
    from public.led_issue_repairs h join public.led_maintenance_logs x on x.id=h.issue_id where x.event_report_id=p_report_id;
  select coalesce(jsonb_agg(to_jsonb(h)-'payload_hash' order by h.created_at desc,h.id),'[]'::jsonb) into changes
    from public.led_report_summary_changes h where h.report_id=p_report_id;
  blocked:=report.stock_mode='legacy_issues' and exists(select 1 from public.led_maintenance_logs x
    where x.event_report_id=p_report_id and (x.repaired_quantity>0 or exists(select 1 from public.led_issue_repairs h where h.issue_id=x.id)));
  return jsonb_build_object('report',to_jsonb(report),'row',cabinet,'ledger',ledger,'previous_issues',legacy,'repairs',repairs,'changes',changes,
    -- HEMS_LED_INDEPENDENT_REPORTS_V1: server-derived capacity; never inferred from client totals.
    'conversion_blocked',blocked,'external_repair_quantity',public.hems_open_repair_quantity('matrix_row',report.matrix_row_id),
    'external_repair_isolated',report.stock_mode='panel_summary' and (ledger is null or public.hems_led_issue_has_independent_scope((ledger->>'id')::uuid)),
    'local_repair_quantity',public.hems_led_local_repair_capacity((ledger->>'id')::uuid));
end; $function$
;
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
    perform 1 from public.units where id=p_id for update;
  elsif p_type='matrix_model' then
    perform 1 from public.matrix_models where id=p_id for update;
  elsif p_type='matrix_row' then
    perform 1 from public.led_maintenance_logs where matrix_row_id=p_id order by created_at,id for update;
    perform 1 from public.matrix_rows where id=p_id for update;
  else raise exception 'Maintenance supports registered inventory only.' using errcode='23514'; end if;
  if not found then raise exception 'This maintenance stock record no longer exists.' using errcode='23514'; end if;
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_lock_repair_unit(p_request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
 select inventory_record_id into v_id from public.maintenance_requests where id=p_request_id;
 perform 1 from public.units where id=v_id for update;
 if not found then raise exception 'The repair unit no longer exists. Please review this list.'; end if;
 if public.hems_repair_unit_is_consistent(p_request_id) is not true then
  raise exception 'Repair / stock mismatch. Check the serial and other active movements before receiving or testing this unit.';
 end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_maintenance_available(p_list_id uuid, p_record_type text, p_record_id uuid DEFAULT NULL::uuid, p_parent_record_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_maintenance_stock_rows(p_list_id uuid, p_record_type text, p_record_id uuid, p_parent_record_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(record_id uuid, available_quantity bigint, maintenance_quantity bigint, selectable_quantity bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.hems_maintenance_user_access()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('role',public.hems_current_user_role(),'department',public.hems_current_user_department());
$function$
;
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
  select * into line from public.equipment_list_items where id=p_list_item_id for update;
  if not found then raise exception 'Equipment line not found.' using errcode='P0002'; end if;
  select * into parent from public.equipment_lists where id=line.list_id for update;
  if not found then raise exception 'Event not found.' using errcode='P0002'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into entry from public.hems_missing_equipment where id=p_request_id;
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
  select coalesce(sum(quantity-recovered_quantity),0) into held from public.hems_missing_equipment
    where inventory_record_type=line.inventory_record_type::text and inventory_record_id=line.inventory_record_id and recovered_quantity<quantity;
  if line.inventory_record_type::text='unit' then
    if p_quantity<>1 or line.approved_quantity<>1 or held<>0 or public.hems_missing_expected_hold('unit',line.inventory_record_id)<>1 then raise exception 'Choose one exact outstanding serial without overlapping events.' using errcode='23514'; end if;
    perform 1 from public.units where id=line.inventory_record_id and status::text='in_use' for update;
    if not found then raise exception 'This serial no longer matches dispatched stock.' using errcode='40001'; end if;
  elsif line.inventory_record_type::text='matrix_model' then
    select in_use_qty into occupied from public.matrix_models where id=line.inventory_record_id for update;
  else
    select in_use_qty,item_id into occupied,source_parent from public.matrix_rows where id=line.inventory_record_id for update;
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
  update public.equipment_list_items set missing_quantity=missing_quantity+p_quantity,updated_at=now() where id=line.id;
  select coalesce(sum(greatest(0,coalesce(approved_quantity,0)-coalesce(returned_ok_quantity,0)-coalesce(returned_maintenance_quantity,0)-missing_quantity)),0)
    into remaining from public.equipment_list_items where list_id=parent.id and inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')<>'true';
  next_status:=case when remaining=0 then 'closed' else 'partially_returned' end;
  update public.equipment_lists set status=next_status,closed_at=case when remaining=0 then now() else null end,updated_at=now() where id=parent.id;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'equipment_missing',line.display_name || ' · ' || p_quantity || ' Missing',auth.uid(),coalesce(actor,'Warehouse Manager'),
      jsonb_build_object('missing_id',p_request_id,'list_item_id',line.id,'quantity',p_quantity,'note',btrim(coalesce(p_note,'')),'stock_still_unavailable',true));
  return jsonb_build_object('id',p_request_id,'list_id',parent.id,'list_status',next_status,'missing_quantity',line.missing_quantity+p_quantity);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_missing_expected_hold(p_kind text, p_record_id uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select sum(greatest(0,coalesce(i.approved_quantity,0)-coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0)-i.missing_quantity))
    from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
    where i.inventory_record_type::text=p_kind and i.inventory_record_id=p_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in')),0)
    + coalesce((select sum(quantity-recovered_quantity) from public.hems_missing_equipment where inventory_record_type=p_kind and inventory_record_id=p_record_id and recovered_quantity<quantity),0);
$function$
;
CREATE OR REPLACE FUNCTION public.hems_notification_actor_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op='INSERT' and auth.uid() is not null then
    new.actor_id:=auth.uid();
    new.actor_name:=coalesce((select nullif(btrim(full_name),'') from public.profiles where id=auth.uid()),nullif(btrim(new.actor_name),''),'A team member');
  elsif tg_op='UPDATE' and auth.uid() is not null and new.actor_id is distinct from old.actor_id then
    raise exception 'Notification authors cannot be changed.' using errcode='42501';
  end if;
  return new;
end; $function$
;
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
  select * into parent from public.equipment_lists where id=p_list_id for share;
  if not found or parent.status::text <> 'draft' then return null; end if;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb) into entries
    from public.equipment_list_items i where i.list_id=p_list_id;
  return jsonb_build_object('list',to_jsonb(parent),'items',entries,
    'can_edit',public.hems_can_edit_equipment_list(p_list_id));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_offline_lock_draft_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid;
begin
  target := case when tg_op = 'DELETE' then old.list_id else new.list_id end;
  perform 1 from public.equipment_lists where id=target for no key update;
  if tg_op='UPDATE' and old.list_id is distinct from new.list_id then
    raise exception 'Move an item by removing and adding it to the other list.';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_open_repair_quantity(p_type text, p_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(sum(r.quantity-r.tested_quantity),0)::integer
 from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
 where r.inventory_record_type=p_type and r.inventory_record_id=p_id
  and r.source_type='maintenance' and r.status in ('sent','received')
  and r.quantity>r.tested_quantity and l.status='active' and l.list_type='maintenance';
$function$
;
CREATE OR REPLACE FUNCTION public.hems_outgoing_free_quantity(p_type text, p_record_id uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare stock jsonb; total bigint; occupied bigint; movements bigint;
begin
  if p_type='unit' then
    select jsonb_build_object('status',u.status) into stock from public.units u where id=p_record_id for update;
    if stock is null then raise exception 'Selected unit no longer exists.' using errcode='23514'; end if;
    if coalesce(stock->>'status','available')<>'available' then return 0; end if;
    if exists(select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
      where i.inventory_record_type::text='unit' and i.inventory_record_id=p_record_id
        and l.status::text in ('active','partially_returned')
        and l.list_type::text not in ('maintenance','transfer_in')
        and (case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)) then return 0; end if;
    return 1;
  elsif p_type='matrix_model' then
    select jsonb_build_object('total_qty',m.total_qty,'maintenance_qty',m.maintenance_qty,
      'in_use_qty',m.in_use_qty,'in_ksa_qty',m.in_ksa_qty) into stock
      from public.matrix_models m where id=p_record_id for update;
  elsif p_type='matrix_row' then
    select jsonb_build_object('item_id',m.item_id,'qty',m.qty,'total_qty',m.total_qty,
      'maintenance_qty',m.maintenance_qty,'in_use_qty',m.in_use_qty,'in_ksa_qty',m.in_ksa_qty) into stock
      from public.matrix_rows m where id=p_record_id for update;
  else raise exception 'Unsupported outgoing inventory type.' using errcode='23514'; end if;
  if stock is null then raise exception 'Selected stock record no longer exists.' using errcode='23514'; end if;
  total:=greatest(0,coalesce((case when p_type='matrix_model' or nullif(stock->>'item_id','') is not null
    then stock->>'total_qty' else stock->>'qty' end)::bigint,0)-coalesce((stock->>'maintenance_qty')::bigint,0));
  occupied:=greatest(0,coalesce((stock->>'in_use_qty')::bigint,0)+coalesce((stock->>'in_ksa_qty')::bigint,0));
  select coalesce(sum(greatest(0,
    (case when i.approved_quantity>0 then i.approved_quantity else i.requested_quantity end)
    -coalesce(i.returned_ok_quantity,0)-coalesce(i.returned_maintenance_quantity,0))),0)::bigint
    into movements from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
    where i.inventory_record_type::text=p_type and i.inventory_record_id=p_record_id
      and l.status::text in ('active','partially_returned') and l.list_type::text not in ('maintenance','transfer_in');
  return greatest(0,total-greatest(occupied,movements));
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_pending_reservation_labels(p_period daterange)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; today date:=(now() at time zone 'Asia/Dubai')::date;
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
    from public.equipment_lists l where l.status::text='pending'
      and l.list_type::text in ('local_event','dry_hire','transfer_out','internal_use')
  ), facts as materialized (
    select i.inventory_record_type::text as record_type,i.inventory_record_id as record_id,
      case when i.inventory_record_type::text='unit' then u.item_id
        when i.inventory_record_type::text='matrix_row' then coalesce(m.item_id,m.model_id)
        else i.inventory_record_id end as parent_id,
      c.id as list_id,c.list_type,c.label,
      lower(c.span) as start_date,upper(c.span)-1 as end_date,
      greatest(0,coalesce(i.requested_quantity,0))::bigint as quantity
    from candidates c join public.equipment_list_items i on i.list_id=c.id
    left join public.units u on i.inventory_record_type::text='unit' and u.id=i.inventory_record_id
    left join public.matrix_rows m on i.inventory_record_type::text='matrix_row' and m.id=i.inventory_record_id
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
CREATE OR REPLACE FUNCTION public.hems_pending_reservations()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.hems_dated_pending_reservations(null)->'rows';
$function$
;
CREATE OR REPLACE FUNCTION public.hems_pending_reserved_quantity(p_type text, p_record_id uuid, p_exclude_list uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target jsonb; span daterange:=daterange(null,null,'[]'); result bigint;
begin
  if p_exclude_list is not null then
    select to_jsonb(l) into target from public.equipment_lists l where id=p_exclude_list;
    if target is null then raise exception 'Equipment list not found.' using errcode='23514'; end if;
    span:=public.hems_reservation_target_period(target,true);
  end if;
  select quantity into result from public.hems_pending_window_totals(span,p_exclude_list,p_type,p_record_id)
    where record_type=p_type and record_id=p_record_id;
  return coalesce(result,0);
end; $function$
;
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
    from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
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
    from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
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
          (now() at time zone 'Asia/Dubai')::date,
          coalesce(upper(p_period)-1,(now() at time zone 'Asia/Dubai')::date)) then 0
        when coalesce(u.status,'available')='available'
        or u.status='in_use' and coalesce(h.occupied,0)=1 then 1 else 0 end::bigint as capacity,
      case when coalesce(u.status,'available')='available'
        and (u.expiry_date is null or u.expiry_date >= (now() at time zone 'Asia/Dubai')::date)
        then 1 else 0 end::bigint as physical,
      coalesce(h.lost,0) as lost
      from keys k join public.units u on k.kind='unit' and u.id=k.rid
      left join holdings h on h.kind=k.kind and h.rid=k.rid
    union all
    select k.kind,k.rid,m.id,
      greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_ksa_qty,0)
        -greatest(0,coalesce(m.in_use_qty,0)-coalesce(h.occupied,0)))::bigint,
      greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_ksa_qty,0)-coalesce(m.in_use_qty,0))::bigint,
      coalesce(h.lost,0)
      from keys k join public.matrix_models m on k.kind='matrix_model' and m.id=k.rid
      left join holdings h on h.kind=k.kind and h.rid=k.rid
    union all
    select k.kind,k.rid,coalesce(r.item_id,r.model_id),
      greatest(0,(case when r.item_id is not null then coalesce(r.total_qty,0) else coalesce(r.qty,0) end)-coalesce(r.maintenance_qty,0)-coalesce(r.in_ksa_qty,0)
        -greatest(0,coalesce(r.in_use_qty,0)-coalesce(h.occupied,0)))::bigint,
      greatest(0,(case when r.item_id is not null then coalesce(r.total_qty,0) else coalesce(r.qty,0) end)-coalesce(r.maintenance_qty,0)-coalesce(r.in_ksa_qty,0)-coalesce(r.in_use_qty,0))::bigint,
      coalesce(h.lost,0)
      from keys k join public.matrix_rows r on k.kind='matrix_row' and r.id=k.rid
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
CREATE OR REPLACE FUNCTION public.hems_preserve_inventory_packing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.pcs_per_box is not null then return new; end if;
  if tg_table_name='items' then
    select m.pcs_per_box into new.pcs_per_box from public.matrix_models m
      where m.id=new.id and m.quantity_only;
  elsif tg_table_name='matrix_models' and new.quantity_only then
    select i.pcs_per_box into new.pcs_per_box from public.items i where i.id=new.id;
  end if;
  return new;
end; $function$
;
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
  perform i.id from public.equipment_list_items i where i.list_id=p_list_id and i.id=any(ids) order by i.id for update;
  get diagnostics locked=row_count;
  if locked<>total then raise exception 'Some selected equipment is no longer on this list. Refresh before receiving.' using errcode='40001'; end if;
  select * into parent from public.equipment_lists where id=p_list_id for update;
  if not found or parent.list_type::text<>'local_event' or parent.status::text not in ('active','partially_returned') then
    raise exception 'Bulk Receive is available only for an active Local Event.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);

  -- Validate EVERY selected line before the first call to the existing Receive RPC.
  select i.display_name || ' · ID ' || coalesce(i.metadata->>'unit_no',left(i.inventory_record_id::text,8))
    || ' · Serial ' || coalesce(nullif(i.serial_number,''),'—') into conflict_name from public.equipment_list_items i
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
  select count(distinct inventory_record_id)::integer into distinct_units from public.equipment_list_items where id=any(ids);
  if distinct_units<>total then raise exception 'Duplicate physical serials were found. Review this list.' using errcode='23514'; end if;
  perform u.id from public.units u join public.equipment_list_items i on i.inventory_record_id=u.id
    where i.id=any(ids) order by u.id for update of u;
  get diagnostics locked=row_count;
  if locked<>total then raise exception 'A selected inventory unit no longer exists.' using errcode='40001'; end if;
  select count(distinct u.item_id)::integer into models from public.units u join public.equipment_list_items i on i.inventory_record_id=u.id where i.id=any(ids);
  if models<>1 or exists(select 1 from public.units u join public.equipment_list_items i on i.inventory_record_id=u.id where i.id=any(ids) and u.item_id is null) then
    raise exception 'Select serials from one equipment model per receipt.' using errcode='23514'; end if;
  select i.display_name || ' · ID ' || coalesce(i.metadata->>'unit_no',left(i.inventory_record_id::text,8))
    || ' · Serial ' || coalesce(nullif(i.serial_number,''),'—') || ' (' || coalesce(u.status::text,'unknown') || ')'
    into conflict_name from public.units u join public.equipment_list_items i on i.inventory_record_id=u.id
    where i.id=any(ids) and u.status::text is distinct from 'in_use' order by i.id limit 1;
  if found then raise exception 'Selected unit is no longer dispatched: %. Review inventory; nothing was received.',conflict_name using errcode='40001'; end if;
  if exists(select 1 from public.equipment_list_items other_line join public.equipment_lists other_list on other_list.id=other_line.list_id
      where other_line.inventory_record_type::text='unit' and other_line.inventory_record_id in
        (select inventory_record_id from public.equipment_list_items where id=any(ids))
        and other_line.list_id<>p_list_id and other_list.status::text in ('active','partially_returned')
        and other_list.list_type::text not in ('maintenance','transfer_in')
        and other_line.approved_quantity>coalesce(other_line.returned_ok_quantity,0)+coalesce(other_line.returned_maintenance_quantity,0)) then
    raise exception 'A selected serial overlaps another dispatched list. Review the movement before receiving.' using errcode='23514'; end if;
  if exists(select 1 from public.hems_missing_equipment m where m.inventory_record_type='unit' and m.remaining_quantity>0
      and m.inventory_record_id in (select inventory_record_id from public.equipment_list_items where id=any(ids))) then
    raise exception 'A selected serial has a Missing hold. Use Recovered for Missing equipment.' using errcode='23514'; end if;

  -- One Postgres transaction: any error on ANY unit rolls back ALL selected units.
  -- Do not catch and continue; do not replace existing stock/maintenance/audit logic.
  for line in select * from public.equipment_list_items where id=any(ids) order by id loop
    result:=public.return_equipment_list_item(line.id,1,0);
  end loop;
  select status::text into final_status from public.equipment_lists where id=p_list_id;
  return jsonb_build_object('list_id',p_list_id,'received',total,'list_status',final_status);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_receive_transfer_in_item(p_list_item_id uuid, p_return_ok_quantity integer, p_return_maintenance_quantity integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare parent public.equipment_lists%rowtype; line public.equipment_list_items%rowtype; parent_id uuid;
  capacity integer; remaining integer; amount integer; changed integer; unfinished integer;
begin
  if auth.uid() is null or not public.is_equipment_list_manager() then raise exception 'Only Warehouse or Admin can receive equipment in Dubai.' using errcode='42501'; end if;
  select list_id into parent_id from public.equipment_list_items where id=p_list_item_id;
  select * into parent from public.equipment_lists where id=parent_id for no key update;
  if not found or parent.list_type::text <> 'transfer_in' or parent.status::text not in ('active','partially_returned') then raise exception 'This Transfer In is not awaiting receipt.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into line from public.equipment_list_items where id=p_list_item_id and list_id=parent.id for update;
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
      update public.units set status='maintenance' where id=line.inventory_record_id and status::text='in_ksa';
    else
      update public.units set status='available' where id=line.inventory_record_id and status::text='in_ksa';
    end if;
  elsif line.inventory_record_type::text='matrix_model' then
    update public.matrix_models set in_ksa_qty=coalesce(in_ksa_qty,0)-amount,maintenance_qty=coalesce(maintenance_qty,0)+p_return_maintenance_quantity where id=line.inventory_record_id and coalesce(in_ksa_qty,0)>=amount;
  elsif line.inventory_record_type::text='matrix_row' then
    update public.matrix_rows set in_ksa_qty=coalesce(in_ksa_qty,0)-amount,maintenance_qty=coalesce(maintenance_qty,0)+p_return_maintenance_quantity,
      available_qty=case when coalesce(line.metadata->>'matrix_source','')<>'generic' then greatest(0,coalesce(qty,0)-coalesce(in_ksa_qty,0)+amount-coalesce(in_use_qty,0)-coalesce(maintenance_qty,0)-p_return_maintenance_quantity) else available_qty end
      where id=line.inventory_record_id and coalesce(in_ksa_qty,0)>=amount;
  else raise exception 'Only inventory equipment can be received.'; end if;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'Stock changed. Refresh before receiving.' using errcode='40001'; end if;
  update public.equipment_list_items set returned_ok_quantity=coalesce(returned_ok_quantity,0)+p_return_ok_quantity,
    returned_maintenance_quantity=coalesce(returned_maintenance_quantity,0)+p_return_maintenance_quantity,
    transfer_received_quantity=coalesce(transfer_received_quantity,0)+amount,transfer_received_at=now(),transfer_received_by=auth.uid(),updated_at=now() where id=line.id;
  select count(*) into unfinished from public.equipment_list_items where list_id=parent.id
    and inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')<>'true'
    and approved_quantity>coalesce(returned_ok_quantity,0)+coalesce(returned_maintenance_quantity,0);
  if unfinished=0 then
    update public.equipment_lists set status='closed',closed_at=now(),updated_at=now() where id=parent.id;
  else update public.equipment_lists set status='partially_returned',updated_at=now() where id=parent.id; end if;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'transfer_in_received',line.display_name || ' received in Dubai',auth.uid(),coalesce((select full_name from public.profiles where id=auth.uid()),'Warehouse'),jsonb_build_object('list_item_id',line.id,'ok_quantity',p_return_ok_quantity,'maintenance_quantity',p_return_maintenance_quantity));
  return jsonb_build_object('id',parent.id,'complete',unfinished=0);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_receive_transfer_items(p_list_id uuid, p_item_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin raise exception 'Transfer Out is a delivery note. Use Transfer In for equipment returning to Dubai.' using errcode='42501'; end; $function$
;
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
  select * into entry from public.hems_missing_equipment where id=p_missing_id;
  if not found then raise exception 'Missing record not found.' using errcode='P0002'; end if;
  select * into line from public.equipment_list_items where id=entry.list_item_id for update;
  if not found then raise exception 'The original equipment line is unavailable.' using errcode='23514'; end if;
  select * into parent from public.equipment_lists where id=line.list_id for update;
  if not found or parent.list_type::text not in ('local_event','dry_hire') or parent.status::text not in ('active','partially_returned','closed') then raise exception 'The source event is unavailable.' using errcode='23514'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select * into entry from public.hems_missing_equipment where id=p_missing_id for update;
  select * into receipt from public.hems_missing_recoveries where id=p_request_id;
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
  update public.hems_missing_equipment set recovered_quantity=recovered_quantity+p_quantity,recovered_at=now(),
    recovered_by=auth.uid(),recovered_by_name=coalesce(actor,'Warehouse Manager') where id=entry.id;
  if line.inventory_record_type::text='unit' then
    if p_quantity<>1 or line.approved_quantity<>1 then raise exception 'Recover the exact missing serial once.' using errcode='23514'; end if;
    update public.units set status='available' where id=line.inventory_record_id and status::text='in_use';
  elsif line.inventory_record_type::text='matrix_model' then
    update public.matrix_models set in_use_qty=in_use_qty-p_quantity where id=line.inventory_record_id and in_use_qty>=greatest(p_quantity,expected_hold);
  elsif line.inventory_record_type::text='matrix_row' then
    select item_id into source_parent from public.matrix_rows where id=line.inventory_record_id for update;
    if (source_parent is not null) is distinct from (coalesce(line.metadata->>'matrix_source','')='generic') then raise exception 'Inventory source changed.' using errcode='40001'; end if;
    update public.matrix_rows set in_use_qty=in_use_qty-p_quantity where id=line.inventory_record_id and in_use_qty>=greatest(p_quantity,expected_hold);
  else raise exception 'Unsupported missing stock.' using errcode='23514'; end if;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'Stock counters changed. Recovery was not saved.' using errcode='40001'; end if;
  if line.inventory_record_type::text='matrix_row' and source_parent is null then
    update public.matrix_rows set available_qty=greatest(0,coalesce(qty,0)-coalesce(maintenance_qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)) where id=line.inventory_record_id;
  end if;
  update public.equipment_list_items set missing_quantity=missing_quantity-p_quantity,returned_ok_quantity=coalesce(returned_ok_quantity,0)+p_quantity,updated_at=now() where id=line.id;
  insert into public.hems_missing_recoveries(id,missing_id,quantity,note,recovered_by,recovered_by_name)
    values(p_request_id,entry.id,p_quantity,btrim(coalesce(p_note,'')),auth.uid(),coalesce(actor,'Warehouse Manager'));
  update public.equipment_lists set updated_at=now() where id=parent.id;
  insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
    values(parent.id,'missing_equipment_recovered',line.display_name || ' · ' || p_quantity || ' Recovered',auth.uid(),coalesce(actor,'Warehouse Manager'),
      jsonb_build_object('missing_id',entry.id,'recovery_id',p_request_id,'quantity',p_quantity,'note',btrim(coalesce(p_note,''))));
  return jsonb_build_object('id',entry.id,'list_id',parent.id,'recovered_quantity',entry.recovered_quantity+p_quantity);
end; $function$
;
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
  select * into parent from public.equipment_lists where id = p_list_id for no key update;
  if not found or parent.list_type::text = 'maintenance'
    or parent.status::text not in ('draft', 'pending')
    or (parent.status::text = 'draft' and not public.hems_can_edit_equipment_list(p_list_id))
    or (parent.status::text = 'pending' and parent.created_by is distinct from auth.uid()
      and not public.is_equipment_list_manager()) then
    raise exception 'You cannot reorder this draft.' using errcode = '42501';
  end if;
  select count(*) into actual_count from public.equipment_list_items where list_id = p_list_id;
  if p_item_ids is null or cardinality(p_item_ids) = 0
    or cardinality(p_item_ids) <> actual_count
    or array_position(p_item_ids, null) is not null
    or (select count(distinct id) from unnest(p_item_ids) as requested(id)) <> actual_count
    or exists (
      select 1 from unnest(p_item_ids) as requested(id)
      where not exists (
        select 1 from public.equipment_list_items i where i.id = requested.id and i.list_id = p_list_id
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
          select 1 from public.equipment_list_items i where i.id = requested.id
          and i.list_id = p_list_id and i.inventory_record_type::text = 'item' and i.metadata ->> 'custom_item' = 'true'
        )
      ) then
      raise exception 'Only custom items can be moved into another category.' using errcode = '42501';
    end if;
  end if;
  update public.equipment_list_items as i
    set draft_sort_order = (requested.rank - 1)::integer,
      draft_category = case when i.id = any(coalesce(p_custom_item_ids, '{}'::uuid[])) then p_category else i.draft_category end
    from unnest(p_item_ids) with ordinality as requested(id, rank)
    where i.id = requested.id and i.list_id = p_list_id;
  get diagnostics changed_count = row_count;
  if changed_count <> actual_count then
    raise exception 'The order could not be saved for all draft items.' using errcode = '42501';
  end if;
  return query select i.* from public.equipment_list_items i
    where i.list_id = p_list_id order by i.draft_sort_order;
end;
$function$
;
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
 select matrix_row_id into v_row_id from public.led_maintenance_logs where id=p_issue_id;
 if not found then raise exception 'The issue no longer exists.'; end if;
 perform 1 from public.led_maintenance_logs where matrix_row_id=v_row_id order by created_at,id for update;
 select * into v_issue from public.led_maintenance_logs where id=p_issue_id and matrix_row_id=v_row_id;
 if not found then raise exception 'The issue changed. Reopen the report and try again.'; end if;
 select * into v_row from public.matrix_rows where id=v_row_id for update;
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
  update public.led_maintenance_logs set stock_quantity=stock_quantity-p_quantity
   where id=p_issue_id returning * into v_issue;
  update public.matrix_rows set maintenance_qty=maintenance_qty-p_quantity,
   available_qty=greatest(0,coalesce(qty,0)-coalesce(in_use_qty,0)-coalesce(in_ksa_qty,0)-(maintenance_qty-p_quantity))
   where id=v_row_id returning * into v_row;
 else
  update public.led_maintenance_logs set repaired_quantity=repaired_quantity+p_quantity,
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
     or not exists(select 1 from public.units u where u.id=r.inventory_record_id and u.status='maintenance')
     when r.inventory_record_type='matrix_model' then not exists(select 1 from public.matrix_models m
       where m.id=r.inventory_record_id and coalesce(m.maintenance_qty,0)>=public.hems_open_repair_quantity('matrix_model',m.id))
     else not exists(select 1 from public.matrix_rows mr
       where mr.id=r.inventory_record_id and coalesce(mr.maintenance_qty,0)>=public.hems_open_repair_quantity('matrix_row',mr.id)) end
 ) order by r.created_at,r.id)
 from public.maintenance_requests r join public.equipment_lists l on l.id=r.list_id
 where r.source_type='maintenance' and r.status in ('sent','received')
   and r.quantity>r.tested_quantity and l.status='active' and l.list_type='maintenance'),'[]'::jsonb);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_repair_unit_is_consistent(p_request_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from public.maintenance_requests r
  join public.units u on u.id=r.inventory_record_id
  join public.equipment_list_items i on i.id=r.list_item_id
  where r.id=p_request_id and r.inventory_record_type='unit' and r.quantity=1
    and i.list_id=r.list_id and i.inventory_record_type='unit'
    and i.inventory_record_id=u.id
    and (r.parent_record_id is null or r.parent_record_id=u.item_id)
    and (nullif(btrim(r.serial_number),'') is null or btrim(r.serial_number)=btrim(u.serial))
    and u.status in ('available','maintenance')
    and not exists (
      select 1 from public.maintenance_requests other
      join public.equipment_lists ol on ol.id=other.list_id
      where other.id<>r.id and other.inventory_record_type='unit'
        and other.inventory_record_id=u.id and other.source_type='maintenance'
        and other.status in ('sent','received') and other.quantity>other.tested_quantity
        and ol.status='active' and ol.list_type='maintenance'
    )
    and not exists (
      select 1 from public.equipment_list_items mi
      join public.equipment_lists ml on ml.id=mi.list_id
      where mi.inventory_record_type='unit' and mi.inventory_record_id=u.id
        and ml.list_type<>'maintenance' and ml.status in ('active','partially_returned')
        and coalesce(mi.approved_quantity,0)>
          coalesce(mi.returned_ok_quantity,0)+coalesce(mi.returned_maintenance_quantity,0)
    )
 );
$function$
;
CREATE OR REPLACE FUNCTION public.hems_reservation_period(p_list jsonb, p_require_dates boolean DEFAULT false)
 RETURNS daterange
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare first_day date; last_day date; kind text:=p_list->>'list_type';
begin
  if kind not in ('local_event','dry_hire') or kind is null then return daterange(null,null,'[]'); end if;
  if kind='local_event' then
    first_day:=nullif(p_list->>'setup_date','')::date; last_day:=nullif(p_list->>'dismantling_date','')::date;
  else
    first_day:=nullif(p_list->>'pickup_date','')::date; last_day:=nullif(p_list->>'return_date','')::date;
  end if;
  if first_day is null or last_day is null or last_day<first_day
    or not isfinite(first_day) or not isfinite(last_day) then
    if p_require_dates then raise exception 'Enter valid start and end dates (end on or after start) before reserving equipment.' using errcode='22007'; end if;
    return daterange(null,null,'[]');
  end if;
  return daterange(first_day,last_day,'[]');
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_reservation_target_period(p_list jsonb, p_require_dates boolean DEFAULT false)
 RETURNS daterange
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare span daterange:=public.hems_reservation_period(p_list,p_require_dates);
  today date:=(now() at time zone 'Asia/Dubai')::date;
begin
  if p_list->>'status' in ('active','partially_returned') and not lower_inf(span) and not upper_inf(span) then
    span:=daterange(least(lower(span),today),greatest(upper(span),today+1),'[)');
  end if;
  return span;
end; $function$
;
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
  select details_hash into prior_hash from public.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;had_request:=found;
  -- The original daily Save owns row locking, permission recheck, revision,
  -- request identity, phase validation, history and legacy conversion checks.
  result:=public.hems_save_calendar_event_schedule(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This save request was already used with different client or location details.' using errcode='40001'; end if;
    return result;
  end if;
  update public.hems_calendar_events set client_name=details->>'client_name',venue=details->>'venue',location_url=details->>'location_url' where id=p_event_id;
  state:=public.hems_calendar_event_schedule(p_event_id);
  update public.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_event_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',(result->>'saved_revision')::integer);
end;
$function$
;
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
  select details_hash into prior_hash from public.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;had_request:=found;
  -- Existing Save validates every phase/date, actor, revision, request identity,
  -- event type, legacy links and before/after audit. No equipment stock is written.
  result:=public.hems_save_calendar_event_schedule(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days);
  if had_request then
    if prior_hash is distinct from fingerprint then raise exception 'This save request was used with different event details. Reload before saving.' using errcode='40001'; end if;
    return result;
  end if;
  update public.hems_calendar_events set title=title_value,note=note_value,client_name=details->>'client_name',venue=details->>'venue',location_url=details->>'location_url' where id=p_event_id;
  state:=public.hems_calendar_event_schedule(p_event_id);
  update public.hems_calendar_schedule_changes set details_hash=fingerprint,after_state=state where event_id=p_event_id and request_id=p_request_id;
  return state||jsonb_build_object('request_id',p_request_id,'saved_revision',(result->>'saved_revision')::integer);
end;
$function$
;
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
  select * into saved from public.hems_calendar_events where id=p_event_id for update;
  if not found then raise exception 'This event no longer exists.' using errcode='23514'; end if;
  if public.hems_can_edit_calendar_event(p_event_id) is not true then raise exception 'Your schedule access changed. Reload before saving.' using errcode='42501'; end if;
  select * into previous from public.hems_calendar_schedule_changes where event_id=p_event_id and request_id=p_request_id;
  if found then
    if previous.actor_id is distinct from actor then raise exception 'This save request belongs to another user.' using errcode='42501'; end if;
    if previous.action<>'schedule_saved' or previous.payload_hash<>fingerprint then raise exception 'This save request was used with different details.' using errcode='40001'; end if;
    return public.hems_calendar_event_schedule(saved.id)||jsonb_build_object('request_id',p_request_id,'saved_revision',(previous.after_state->'event'->>'schedule_revision')::integer);
  end if;
  if saved.schedule_revision<>p_expected_revision then raise exception 'Another user changed this schedule. Reload before saving.' using errcode='40001'; end if;
  if saved.event_type is not null and saved.event_type<>p_event_type then raise exception 'Keep the existing event type.' using errcode='23514'; end if;
  if exists(select 1 from public.equipment_lists where calendar_event_id=saved.id and list_type::text<>p_event_type) then raise exception 'Linked equipment lists use another type. Keep this event unchanged and review its links.' using errcode='23514'; end if;
  before_state:=public.hems_calendar_event_schedule(saved.id);
  select min((row->>'date')::date),max((row->>'date')::date+case when (row->>'end_next_day')::boolean then 1 else 0 end),min((row->>'date')::date) filter(where row->>'phase'='show')
    into first_date,last_date,show_date_value from jsonb_array_elements(days) row;
  -- Replace only this authorized event's planning rows. Full before/after data
  -- is retained below. No equipment-list dates or inventory counters are touched.
  delete from public.hems_calendar_event_days where event_id=saved.id;
  update public.hems_calendar_events set event_type=p_event_type,show_date=show_date_value,start_date=first_date,end_date=last_date,schedule_mode='daily',schedule_revision=schedule_revision+1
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
  select matrix_row_id into row_id from public.led_event_reports where id=p_report_id;
  if not found then raise exception 'This event report no longer exists.'; end if;
  perform 1 from public.led_maintenance_logs where matrix_row_id=row_id order by created_at,id for update;
  select * into report from public.led_event_reports where id=p_report_id for update;
  select * into stock from public.matrix_rows where id=row_id for update;
  if not found then raise exception 'The LED stock row no longer exists.'; end if;
  select * into previous_request from public.led_report_summary_changes where report_id=p_report_id and request_id=p_request_id;
  if found then
    if previous_request.payload_hash<>fingerprint then raise exception 'This save request was already used. Refresh the report.' using errcode='40001'; end if;
    return public.hems_led_panel_summary(p_report_id);
  end if;
  if report.summary_revision<>p_expected_revision then raise exception 'Another user changed this report. Refresh before saving.' using errcode='40001'; end if;
  if p_faulty_cabinets>report.event_quantity then raise exception 'Faulty panels cannot exceed the cabinets sent to this event.' using errcode='23514'; end if;
  select * into ledger from public.led_maintenance_logs where event_report_id=p_report_id and is_report_summary;
  if p_faulty_cabinets<coalesce(ledger.repaired_quantity,0) then raise exception 'Faulty total cannot be less than the already repaired panels. Repair history is kept.'; end if;
  if report.stock_mode='legacy_issues' and exists(select 1 from public.led_maintenance_logs x where x.event_report_id=p_report_id
    and (x.repaired_quantity>0 or exists(select 1 from public.led_issue_repairs h where h.issue_id=x.id))) then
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
    into old_reserved,old_logs from public.led_maintenance_logs where event_report_id=p_report_id;
  before_state:=jsonb_build_object('stock_mode',report.stock_mode,'faulty_cabinets',report.faulty_cabinets,'reserved',old_reserved,
    'fault_counts',report.fault_counts,'note',report.summary_note,'photos',to_jsonb(report.summary_photos),'logs',old_logs);
  select coalesce(nullif(btrim(full_name),''),'Unknown User') into actor from public.profiles where id=auth.uid();
  perform pg_catalog.set_config('hems.led_summary_save','on',true);
  if report.stock_mode='legacy_issues' then
    -- Explicit user-confirmed unique total. Release duplicate old stock without
    -- deleting/retyping old issues or fabricating Repaired events.
    update public.led_maintenance_logs set counts_stock=false where event_report_id=p_report_id and not is_report_summary;
  end if;
  if ledger.id is null and p_faulty_cabinets>0 then
    insert into public.led_maintenance_logs(matrix_row_id,event_report_id,problem_type,qty,is_report_summary,created_by,note)
      values(row_id,p_report_id,'dead_pixels',p_faulty_cabinets,true,coalesce(actor,'Unknown User'),'Unique faulty panels (report summary; not a Dead Pixels count)');
  elsif ledger.id is not null and p_faulty_cabinets=0 then
    -- Only an un-repaired, mistaken summary may be cleared; audit retains it.
    if exists(select 1 from public.led_issue_repairs where issue_id=ledger.id) then raise exception 'A summary with repair history cannot be cleared.'; end if;
    delete from public.led_maintenance_logs where id=ledger.id;
  elsif ledger.id is not null and p_faulty_cabinets<>ledger.qty then
    update public.led_maintenance_logs set qty=p_faulty_cabinets where id=ledger.id;
  end if;
  update public.led_event_reports set stock_mode='panel_summary',faulty_cabinets=p_faulty_cabinets,fault_counts=counts,
    summary_note=note_value,summary_photos=photos,summary_revision=summary_revision+1 where id=p_report_id returning * into report;
  perform pg_catalog.set_config('hems.led_summary_save','off',true);
  select coalesce(sum(stock_quantity),0)::integer into new_reserved from public.led_maintenance_logs where event_report_id=p_report_id;
  after_state:=jsonb_build_object('stock_mode',report.stock_mode,'faulty_cabinets',report.faulty_cabinets,'reserved',new_reserved,
    'fault_counts',counts,'note',note_value,'photos',to_jsonb(photos),'revision',report.summary_revision);
  insert into public.led_report_summary_changes(report_id,request_id,payload_hash,before_state,after_state,actor_id,actor_name)
    values(p_report_id,p_request_id,fingerprint,before_state,after_state,auth.uid(),coalesce(actor,'Unknown User'));
  return public.hems_led_panel_summary(p_report_id);
end; $function$
;
CREATE OR REPLACE FUNCTION public.hems_serialization_admin()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and role::text='admin') then
    raise exception 'Only Admin can change inventory serialization or stock.' using errcode='42501';
  end if;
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
  perform public.hems_serialization_admin();
  if p_pcs_per_box is not null and (p_pcs_per_box<1 or p_pcs_per_box>1000000) then
    raise exception 'Pcs per box must be a positive whole number, or leave it blank.' using errcode='23514';
  end if;
  if p_record_type='item' then
    update public.items set pcs_per_box=p_pcs_per_box where id=p_record_id;
  elsif p_record_type='matrix_model' then
    update public.matrix_models set pcs_per_box=p_pcs_per_box where id=p_record_id;
  elsif p_record_type='matrix_row' then
    update public.matrix_rows set pcs_per_box=p_pcs_per_box where id=p_record_id;
  else raise exception 'Unsupported packing record type.' using errcode='23514'; end if;
  get diagnostics changed=row_count;
  if changed<>1 then raise exception 'This equipment no longer exists. Reopen the inventory page.' using errcode='23514'; end if;
  return jsonb_build_object('id',p_record_id,'pcs_per_box',p_pcs_per_box);
end; $function$
;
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
  select * into original from public.items where id=p_record_id for update;
  if found then
    perform public.hems_assert_switchable_subcategory(original.subcategory_id);
    if p_serialized then return jsonb_build_object('id',p_record_id,'serialized',true); end if;
    if p_confirm_delete is not true then raise exception 'Confirm permanent deletion of serial numbers and report data first.' using errcode='23514'; end if;
    if exists(select 1 from public.matrix_models where id=p_record_id) then raise exception 'Inventory ID conflict. Nothing was converted.'; end if;
    select coalesce(array_agg(id),'{}'::uuid[]),count(*)::integer,
      count(*) filter(where status::text='maintenance')::integer,
      count(*) filter(where status::text='in_ksa')::integer
      into unit_ids,total,maintenance,ksa from public.units where item_id=p_record_id;
    perform public.hems_assert_serialization_unlinked(p_record_id,unit_ids);
    if exists(select 1 from public.units where item_id=p_record_id and coalesce(status::text,'available') not in ('available','maintenance','in_ksa')) then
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
    delete from public.units where item_id=p_record_id;
    delete from public.items where id=p_record_id;
    -- Existing closed list snapshots are intentionally NOT edited or deleted.
    return jsonb_build_object('id',p_record_id,'serialized',false,'quantity',total);
  end if;
  select * into model from public.matrix_models where id=p_record_id and quantity_only for update;
  if not found then raise exception 'This item no longer exists or is not switchable.' using errcode='23514'; end if;
  perform public.hems_assert_switchable_subcategory(model.subcategory_id);
  if not p_serialized then return jsonb_build_object('id',p_record_id,'serialized',false); end if;
  perform public.hems_assert_serialization_unlinked(p_record_id,'{}'::uuid[]);
  if model.item_type::text<>'unit' or coalesce(model.in_use_qty,0)<>0
    or exists(select 1 from public.matrix_rows where item_id=p_record_id or model_id=p_record_id) then
    raise exception 'This item has dispatched stock or child rows. Nothing was converted.' using errcode='23514'; end if;
  perform public.hems_assert_quantity_no_dependencies(p_record_id);
  total:=coalesce(model.total_qty,0); maintenance:=coalesce(model.maintenance_qty,0); ksa:=coalesce(model.in_ksa_qty,0);
  if total<0 or maintenance<0 or ksa<0 or total<maintenance+ksa or total>10000 then raise exception 'Review this item''s stock counts before converting.'; end if;
  insert into public.items(id,subcategory_id,name,fixture_type,description,photo_url)
    values(model.id,model.subcategory_id,model.name,model.block_name,model.description,model.photo_data);
  insert into public.units(item_id,unit_no,serial,status)
    select p_record_id,n,null,case when n<=maintenance then 'maintenance' when n<=maintenance+ksa then 'in_ksa' else 'available' end
      from generate_series(1,total) n;
  delete from public.matrix_models where id=p_record_id and quantity_only;
  return jsonb_build_object('id',p_record_id,'serialized',true,'quantity',total);
end; $function$
;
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
  update public.led_event_reports set testing_date=p_testing_date where id=p_report_id returning * into saved;
  if not found then raise exception 'This event report no longer exists.' using errcode='23514'; end if;
  return to_jsonb(saved);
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
  select lower(btrim(coalesce(p.role::text, ''))), lower(btrim(coalesce(p.department::text, '')))
    into v_role, v_department from public.profiles p where p.id = auth.uid();
  if not (coalesce(v_role, '') = 'admin'
      or (coalesce(v_role, '') = 'head' and coalesce(v_department, '') = 'video')) then
    raise exception 'You do not have permission to edit this LED report.' using errcode = '42501';
  end if;
  if p_testing_date is null then raise exception 'Choose a testing date.'; end if;
  update public.matrix_rows set testing_date = p_testing_date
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
  select * into receipt from public.hems_offline_sync_receipts where actor_id=caller and sync_id=p_sync_id;
  if found then
    if receipt.request_hash is distinct from request_hash then raise exception 'This sync ID belongs to a different change.'; end if;
    if not public.hems_can_view_equipment_list(receipt.list_id) then raise exception 'List access has changed.' using errcode='42501'; end if;
    -- Replay never applies writes again, even if the first reply was lost.
    select * into parent from public.equipment_lists where id=receipt.list_id for share;
    select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]'::jsonb) into current_items
      from public.equipment_list_items i where i.list_id=receipt.list_id;
    return jsonb_build_object('list',to_jsonb(parent),'items',current_items,
      'can_edit',parent.status::text='draft' and public.hems_can_edit_equipment_list(parent.id));
  end if;
  select lower(trim(p.role::text)) into role_name from public.profiles p where p.id=caller;
  if role_name is null then raise exception 'Your user profile is unavailable.' using errcode='42501'; end if;
  select * into parent from public.equipment_lists where id=p_list_id for update;
  if found then
    if parent.status::text <> 'draft' or not public.hems_can_edit_equipment_list(parent.id) then
      raise exception 'This list is no longer an editable draft. Your local copy was kept.' using errcode='42501';
    end if;
    select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]'::jsonb) into current_items
      from public.equipment_list_items i where i.list_id=p_list_id;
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
  delete from public.equipment_list_items where list_id=p_list_id;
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
        select to_jsonb(u) into stock from public.units u where u.id=entry.inventory_record_id for update;
        if stock is null then raise exception 'A selected serial no longer exists.'; end if;
        if entry.requested_quantity<>1 then raise exception 'A serial can only be selected once.'; end if;
        entry.parent_record_id:=(stock->>'item_id')::uuid;
        select to_jsonb(i) into equipment from public.items i where i.id=entry.parent_record_id;
        entry.serial_number:=stock->>'serial'; entry.display_name:=coalesce(equipment->>'name',entry.display_name);
        status_name:=lower(replace(replace(stock->>'status',' ','_'),'-','_'));
        if (parent.list_type::text='maintenance' and status_name is distinct from 'maintenance')
          or (parent.list_type::text='transfer_in' and status_name is distinct from 'in_ksa')
          or (parent.list_type::text not in ('maintenance','transfer_in') and status_name is distinct from 'available') then
          raise exception 'Serial % is no longer available for this draft type.',coalesce(entry.serial_number,entry.inventory_record_id::text);
        end if;
        if parent.list_type::text not in ('maintenance','transfer_in') and exists (
          select 1 from public.equipment_list_items i join public.equipment_lists l on l.id=i.list_id
          where i.inventory_record_type='unit' and i.inventory_record_id=entry.inventory_record_id
            and l.list_type::text<>'maintenance' and l.status::text in ('active','partially_returned')
            and greatest(i.approved_quantity,i.requested_quantity)>coalesce(i.returned_ok_quantity,0)+coalesce(i.returned_maintenance_quantity,0)
        ) then raise exception 'A selected serial has an active movement. Refresh its inventory report.'; end if;
        entry.metadata:=entry.metadata || jsonb_build_object('item_id',entry.parent_record_id,'unit_no',stock->'unit_no','fixture_type',equipment->'fixture_type');
        if exists(select 1 from public.equipment_list_items i where i.list_id=p_list_id and i.inventory_record_type='unit' and i.inventory_record_id=entry.inventory_record_id) then
          raise exception 'A serial was selected twice.';
        end if;
      elsif entry.inventory_record_type::text='matrix_model' then
        select to_jsonb(m) into stock from public.matrix_models m where m.id=entry.inventory_record_id for update;
        equipment:=stock; entry.metadata:=entry.metadata || jsonb_build_object('matrix_source','generic');
      elsif entry.inventory_record_type::text='matrix_row' then
        select to_jsonb(r) into stock from public.matrix_rows r where r.id=entry.inventory_record_id for update;
        entry.parent_record_id:=coalesce(nullif(stock->>'item_id',''),nullif(stock->>'model_id',''))::uuid;
        select to_jsonb(m) into equipment from public.matrix_models m where m.id=entry.parent_record_id;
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
CREATE OR REPLACE FUNCTION public.hems_touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.updated_at := now();
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.hems_unit_has_open_repair(p_unit_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.maintenance_requests r
    join public.equipment_lists l on l.id=r.list_id
    where r.inventory_record_type='unit' and r.inventory_record_id=p_unit_id
      and r.source_type='maintenance' and r.status in ('sent','received')
      and r.quantity>r.tested_quantity and l.list_type='maintenance' and l.status='active'
  );
$function$
;
CREATE OR REPLACE FUNCTION public.is_equipment_list_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.hems_current_user_role() in ('admin', 'warehouse_manager');
$function$
;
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
  from public.maintenance_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Maintenance request not found.' using errcode = 'P0002';
  end if;

  if not public.can_complete_maintenance_request(v_request.department) then
    raise exception 'You cannot update this department alert.' using errcode = '42501';
  end if;

  update public.maintenance_requests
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

  v_year := extract(year from timezone('Asia/Dubai', now()))::integer;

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
 select list_id into v_list_id from public.maintenance_requests where id=p_request_id and source_type='maintenance';
 if not found then raise exception 'Maintenance request not found.' using errcode='P0002'; end if;
 -- Parent before request: sibling Receive/Test operations serialize without opposite lock order.
 select * into l from public.equipment_lists where id=v_list_id for update;
 select * into r from public.maintenance_requests where id=p_request_id and list_id=v_list_id for update;
 if not found then raise exception 'Maintenance request not found.'; end if;
 if r.status='resolved' then return jsonb_build_object('request_id',r.id,'status',r.status,'received_quantity',r.received_quantity); end if;
 if l.list_type<>'maintenance' or l.status<>'active' or r.status not in ('sent','received') then
  raise exception 'This maintenance list is not Active.'; end if;
 if r.inventory_record_type='unit' then
  perform public.hems_lock_repair_unit(r.id);
  update public.units set status='maintenance' where id=r.inventory_record_id and status='available';
 end if;
 if r.status='received' and r.received_quantity=r.quantity then
  return jsonb_build_object('request_id',r.id,'status',r.status,'received_quantity',r.received_quantity);
 end if;
 update public.maintenance_requests set received_quantity=quantity,received_at=coalesce(received_at,v_now),
  received_by=auth.uid(),status='received',updated_at=v_now where id=r.id;
 select nullif(btrim(full_name),'') into v_name from public.profiles where id=auth.uid();
 insert into public.equipment_list_activity(list_id,action,message,actor_id,actor_name,details)
 values(l.id,'maintenance_received',r.display_name||' received from repair; awaiting test',auth.uid(),coalesce(v_name,'Warehouse Manager'),
  jsonb_build_object('maintenance_request_id',r.id,'quantity',r.quantity));
 return jsonb_build_object('request_id',r.id,'status','received','received_quantity',r.quantity);
end;
$function$
;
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
  from public.equipment_list_items
  where id = p_list_item_id
  for update;

  if not found then
    raise exception 'Equipment list item not found.' using errcode = 'P0002';
  end if;

  select * into v_list
  from public.equipment_lists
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

    update public.units
    set status = case when v_maintenance = 1 then 'maintenance' else 'available' end
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The serialized inventory unit no longer exists.';
    end if;
  elsif v_line.inventory_record_type = 'matrix_model' then
    update public.matrix_models
    set
      in_use_qty = greatest(0, coalesce(in_use_qty, 0) - v_ok - v_maintenance),
      maintenance_qty = coalesce(maintenance_qty, 0) + v_maintenance
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The Matrix item no longer exists.';
    end if;
  elsif coalesce(v_line.metadata ->> 'matrix_source', '') = 'generic' then
    update public.matrix_rows
    set
      in_use_qty = greatest(0, coalesce(in_use_qty, 0) - v_ok - v_maintenance),
      maintenance_qty = coalesce(maintenance_qty, 0) + v_maintenance
    where id = v_line.inventory_record_id;

    if not found then
      raise exception 'The Matrix row no longer exists.';
    end if;
  else
    update public.matrix_rows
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

  update public.equipment_list_items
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
  from public.equipment_list_items
  where list_id = v_list.id and inventory_record_type::text<>'item' and coalesce(metadata->>'custom_item','false')<>'true';

  v_next_status := case
    when v_list_remaining = 0 then 'closed'
    else 'partially_returned'
  end;

  update public.equipment_lists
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
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$
;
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
$function$
;
create view public.items_with_unit_stats as  SELECT i.id,
    i.subcategory_id,
    i.name,
    i.photo_url,
    i.created_at,
    count(u.id)::integer AS total,
    count(*) FILTER (WHERE u.status = 'available'::text)::integer AS available,
    count(*) FILTER (WHERE u.status = 'in_use'::text)::integer AS in_use,
    count(*) FILTER (WHERE u.status = 'maintenance'::text)::integer AS maintenance,
    count(*) FILTER (WHERE u.status = 'in_ksa'::text)::integer AS in_ksa
   FROM items i
     LEFT JOIN units u ON u.item_id = i.id
  GROUP BY i.id;;
create policy "allow all" on public.categories as permissive for all to authenticated using (true) with check (true);
create policy "read categories" on public.categories as permissive for select to authenticated using (true);
create policy "equipment list activity inserted by workflow" on public.equipment_list_activity as permissive for insert to authenticated with check ((can_view_equipment_list(list_id) AND ((actor_id IS NULL) OR (actor_id = auth.uid()))));
create policy "equipment list activity visible by workflow" on public.equipment_list_activity as permissive for select to authenticated using (can_view_equipment_list(list_id));
create policy "hems_list_activity_insert" on public.equipment_list_activity as permissive for insert to authenticated with check ((hems_can_view_equipment_list(list_id) AND (is_equipment_list_manager() OR (EXISTS ( SELECT 1
   FROM equipment_lists l
  WHERE ((l.id = equipment_list_activity.list_id) AND (l.created_by = auth.uid())))) OR ((actor_id = auth.uid()) AND hems_can_edit_equipment_list(list_id)))));
create policy "hems_list_activity_insert_guard" on public.equipment_list_activity as restrictive for insert to authenticated with check ((hems_can_view_equipment_list(list_id) AND (is_equipment_list_manager() OR (EXISTS ( SELECT 1
   FROM equipment_lists l
  WHERE ((l.id = equipment_list_activity.list_id) AND (l.created_by = auth.uid())))) OR ((actor_id = auth.uid()) AND hems_can_edit_equipment_list(list_id)))));
create policy "hems_list_activity_select" on public.equipment_list_activity as permissive for select to authenticated using (hems_can_view_equipment_list(list_id));
create policy "hems_list_activity_select_guard" on public.equipment_list_activity as restrictive for select to authenticated using (hems_can_view_equipment_list(list_id));
create policy "authenticated users can view internal use list items" on public.equipment_list_items as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM equipment_lists equipment_list
  WHERE ((equipment_list.id = equipment_list_items.list_id) AND (equipment_list.list_type = 'internal_use'::text)))));
create policy "equipment list items deleted by workflow" on public.equipment_list_items as permissive for delete to authenticated using (can_edit_equipment_list_items(list_id));
create policy "equipment list items inserted by workflow" on public.equipment_list_items as permissive for insert to authenticated with check (can_edit_equipment_list_items(list_id));
create policy "equipment list items updated by workflow" on public.equipment_list_items as permissive for update to authenticated using (can_edit_equipment_list_items(list_id)) with check (can_edit_equipment_list_items(list_id));
create policy "equipment list items visible by workflow" on public.equipment_list_items as permissive for select to authenticated using (can_view_equipment_list(list_id));
create policy "hems_list_items_delete" on public.equipment_list_items as permissive for delete to authenticated using (hems_can_edit_equipment_list(list_id));
create policy "hems_list_items_delete_guard" on public.equipment_list_items as restrictive for delete to authenticated using (hems_can_edit_equipment_list(list_id));
create policy "hems_list_items_insert" on public.equipment_list_items as permissive for insert to authenticated with check (hems_can_edit_list_item(list_id, metadata));
create policy "hems_list_items_insert_guard" on public.equipment_list_items as restrictive for insert to authenticated with check (hems_can_edit_list_item(list_id, metadata));
create policy "hems_list_items_select" on public.equipment_list_items as permissive for select to authenticated using (hems_can_view_equipment_list(list_id));
create policy "hems_list_items_select_guard" on public.equipment_list_items as restrictive for select to authenticated using (hems_can_view_equipment_list(list_id));
create policy "hems_list_items_update" on public.equipment_list_items as permissive for update to authenticated using (hems_can_edit_equipment_list(list_id)) with check (hems_can_edit_list_item(list_id, metadata));
create policy "hems_list_items_update_guard" on public.equipment_list_items as restrictive for update to authenticated using (hems_can_edit_equipment_list(list_id)) with check (hems_can_edit_list_item(list_id, metadata));
create policy "authenticated users can view internal use lists" on public.equipment_lists as permissive for select to authenticated using ((list_type = 'internal_use'::text));
create policy "equipment lists created by owner" on public.equipment_lists as permissive for insert to authenticated with check (((created_by = auth.uid()) AND (status = 'draft'::text)));
create policy "equipment lists deleted by draft owner" on public.equipment_lists as permissive for delete to authenticated using (((created_by = auth.uid()) AND (status = 'draft'::text)));
create policy "equipment lists updated by workflow" on public.equipment_lists as permissive for update to authenticated using ((((created_by = auth.uid()) AND (status = 'draft'::text)) OR (is_equipment_list_manager() AND (status = ANY (ARRAY['pending'::text, 'active'::text, 'partially_returned'::text]))))) with check ((((created_by = auth.uid()) AND (status = ANY (ARRAY['draft'::text, 'pending'::text]))) OR (is_equipment_list_manager() AND (status = ANY (ARRAY['pending'::text, 'active'::text, 'partially_returned'::text, 'closed'::text, 'cancelled'::text])))));
create policy "equipment lists visible by workflow" on public.equipment_lists as permissive for select to authenticated using (((created_by = auth.uid()) OR ((status <> 'draft'::text) AND is_equipment_list_manager())));
create policy "hems_lists_delete" on public.equipment_lists as permissive for delete to authenticated using (((status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type <> 'internal_use'::text) AND (created_by = auth.uid()) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'head'::text])))))));
create policy "hems_lists_delete_guard" on public.equipment_lists as restrictive for delete to authenticated using (((status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type <> 'internal_use'::text) AND (created_by = auth.uid()) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'head'::text])))))));
create policy "hems_lists_insert" on public.equipment_lists as permissive for insert to authenticated with check (((created_by = auth.uid()) AND (status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type = 'maintenance'::text) AND (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'head'::text]))) OR (list_type <> ALL (ARRAY['internal_use'::text, 'maintenance'::text])))));
create policy "hems_lists_insert_guard" on public.equipment_lists as restrictive for insert to authenticated with check (((created_by = auth.uid()) AND (status = 'draft'::text) AND (((list_type = 'internal_use'::text) AND is_equipment_list_manager()) OR ((list_type = 'maintenance'::text) AND (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'head'::text]))) OR (list_type <> ALL (ARRAY['internal_use'::text, 'maintenance'::text])))));
create policy "hems_lists_select" on public.equipment_lists as permissive for select to authenticated using (((auth.uid() IS NOT NULL) AND ((list_type = 'internal_use'::text) OR ((status = 'draft'::text) AND ((created_by = auth.uid()) OR ((list_type = ANY (ARRAY['dry_hire'::text, 'local_event'::text, 'transfer_out'::text])) AND (shared_with @> ARRAY[auth.uid()])))) OR ((status = 'pending'::text) AND ((created_by = auth.uid()) OR is_equipment_list_manager())) OR (status = ANY (ARRAY['active'::text, 'partially_returned'::text, 'closed'::text])) OR ((status = 'cancelled'::text) AND ((created_by = auth.uid()) OR is_equipment_list_manager())))));
create policy "hems_lists_select_guard" on public.equipment_lists as restrictive for select to authenticated using (((auth.uid() IS NOT NULL) AND ((list_type = 'internal_use'::text) OR ((status = 'draft'::text) AND ((created_by = auth.uid()) OR ((list_type = ANY (ARRAY['dry_hire'::text, 'local_event'::text, 'transfer_out'::text])) AND (shared_with @> ARRAY[auth.uid()])))) OR ((status = 'pending'::text) AND ((created_by = auth.uid()) OR is_equipment_list_manager())) OR (status = ANY (ARRAY['active'::text, 'partially_returned'::text, 'closed'::text])) OR ((status = 'cancelled'::text) AND ((created_by = auth.uid()) OR is_equipment_list_manager())))));
create policy "hems_lists_update" on public.equipment_lists as permissive for update to authenticated using (hems_can_edit_equipment_list(id)) with check ((is_equipment_list_manager() OR ((created_by = auth.uid()) AND (list_type <> 'internal_use'::text) AND (status = ANY (ARRAY['draft'::text, 'pending'::text])) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'head'::text]))))));
create policy "hems_lists_update_guard" on public.equipment_lists as restrictive for update to authenticated using (hems_can_edit_equipment_list(id)) with check ((is_equipment_list_manager() OR ((created_by = auth.uid()) AND (list_type <> 'internal_use'::text) AND (status = ANY (ARRAY['draft'::text, 'pending'::text])) AND ((list_type <> 'maintenance'::text) OR (hems_current_user_role() = ANY (ARRAY['admin'::text, 'warehouse_manager'::text, 'head'::text]))))));
create policy "hems_shared_draft_header_guard" on public.equipment_lists as restrictive for update to authenticated using (((status <> 'draft'::text) OR (list_type <> ALL (ARRAY['dry_hire'::text, 'local_event'::text, 'transfer_out'::text])) OR (created_by = ( SELECT auth.uid() AS uid)))) with check (true);
create policy "hems_calendar_days_team_read" on public.hems_calendar_event_days as permissive for select to authenticated using ((( SELECT auth.uid() AS uid) IS NOT NULL));
create policy "hems_calendar_team_read" on public.hems_calendar_events as permissive for select to authenticated using ((( SELECT auth.uid() AS uid) IS NOT NULL));
create policy "hems_missing_read" on public.hems_missing_equipment as permissive for select to authenticated using (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE (p.id = ( SELECT auth.uid() AS uid))))));
create policy "hems_missing_recovery_read" on public.hems_missing_recoveries as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM hems_missing_equipment m
  WHERE (m.id = hems_missing_recoveries.missing_id))));
create policy "equipment locations readable by authenticated users" on public.inventory_locations as permissive for select to authenticated using (true);
create policy "allow all" on public.items as permissive for all to authenticated using (true) with check (true);
create policy "read items" on public.items as permissive for select to authenticated using (true);
create policy "LED event reports authenticated read" on public.led_event_reports as permissive for select to authenticated using ((auth.uid() IS NOT NULL));
create policy "led repair history readable with issue" on public.led_issue_repairs as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM led_maintenance_logs issue
  WHERE (issue.id = led_issue_repairs.issue_id))));
create policy "Allow update led maintenance logs" on public.led_maintenance_logs as permissive for update to authenticated using (true) with check (true);
create policy "allow delete led maintenance logs" on public.led_maintenance_logs as permissive for delete to authenticated using (true);
create policy "allow insert led maintenance logs" on public.led_maintenance_logs as permissive for insert to authenticated with check (true);
create policy "allow select led maintenance logs" on public.led_maintenance_logs as permissive for select to authenticated using (true);
create policy "read led logs" on public.led_maintenance_logs as permissive for select to authenticated using (true);
create policy "LED report summary audit read" on public.led_report_summary_changes as permissive for select to authenticated using ((auth.uid() IS NOT NULL));
create policy "hems_maintenance_requests_select" on public.maintenance_requests as permissive for select to authenticated using (((source_type = 'maintenance'::text) OR can_view_maintenance_request(department)));
create policy "hems_maintenance_requests_update" on public.maintenance_requests as permissive for update to authenticated using (can_complete_maintenance_request(department)) with check (can_complete_maintenance_request(department));
create policy "matrix_order_insert" on public.matrix_manual_orders as permissive for insert to authenticated with check (( SELECT hems_can_save_matrix_order() AS hems_can_save_matrix_order));
create policy "matrix_order_read" on public.matrix_manual_orders as permissive for select to authenticated using (true);
create policy "matrix_order_update" on public.matrix_manual_orders as permissive for update to authenticated using (( SELECT hems_can_save_matrix_order() AS hems_can_save_matrix_order)) with check (( SELECT hems_can_save_matrix_order() AS hems_can_save_matrix_order));
create policy "Allow authenticated delete matrix models" on public.matrix_models as permissive for delete to authenticated using (true);
create policy "Allow authenticated insert matrix models" on public.matrix_models as permissive for insert to authenticated with check (true);
create policy "Allow authenticated update matrix models" on public.matrix_models as permissive for update to authenticated using (true) with check (true);
create policy "read matrix models" on public.matrix_models as permissive for select to authenticated using (true);
create policy "Allow authenticated delete matrix rows" on public.matrix_rows as permissive for delete to authenticated using (true);
create policy "Allow authenticated insert matrix rows" on public.matrix_rows as permissive for insert to authenticated with check (true);
create policy "Allow authenticated update matrix rows" on public.matrix_rows as permissive for update to authenticated using (true) with check (true);
create policy "read matrix rows" on public.matrix_rows as permissive for select to authenticated using (true);
create policy "hems_notifications_hide_own" on public.notifications as restrictive for select to authenticated using (((auth.uid() IS NOT NULL) AND ((actor_id IS NULL) OR (actor_id <> auth.uid()))));
create policy "insert notifications authenticated" on public.notifications as permissive for insert to authenticated with check (true);
create policy "read notifications authenticated" on public.notifications as permissive for select to authenticated using (true);
create policy "Users can read own profile" on public.profiles as permissive for select to authenticated using ((auth.uid() = id));
create policy "read profiles own" on public.profiles as permissive for select to authenticated using ((id = auth.uid()));
create policy "allow all" on public.subcategories as permissive for all to authenticated using (true) with check (true);
create policy "read subcategories" on public.subcategories as permissive for select to authenticated using (true);
create policy "allow all" on public.units as permissive for all to authenticated using (true) with check (true);
create policy "read units" on public.units as permissive for select to authenticated using (true);
alter table public.categories enable row level security;
alter table public.equipment_list_activity enable row level security;
alter table public.equipment_list_items enable row level security;
alter table public.equipment_list_reference_counters enable row level security;
alter table public.equipment_lists enable row level security;
alter table public.hems_calendar_event_days enable row level security;
alter table public.hems_calendar_events enable row level security;
alter table public.hems_calendar_schedule_changes enable row level security;
alter table public.hems_missing_equipment enable row level security;
alter table public.hems_missing_recoveries enable row level security;
alter table public.hems_offline_sync_receipts enable row level security;
alter table public.inventory_locations enable row level security;
alter table public.items enable row level security;
alter table public.led_event_reports enable row level security;
alter table public.led_issue_repairs enable row level security;
alter table public.led_maintenance_logs enable row level security;
alter table public.led_report_summary_changes enable row level security;
alter table public.maintenance_requests enable row level security;
alter table public.matrix_manual_orders enable row level security;
alter table public.matrix_models enable row level security;
alter table public.matrix_rows enable row level security;
alter table public.notifications enable row level security;
alter table public.profiles enable row level security;
alter table public.subcategories enable row level security;
alter table public.units enable row level security;
grant DELETE on public.categories to anon;
grant INSERT on public.categories to anon;
grant REFERENCES on public.categories to anon;
grant SELECT on public.categories to anon;
grant TRIGGER on public.categories to anon;
grant TRUNCATE on public.categories to anon;
grant UPDATE on public.categories to anon;
grant DELETE on public.categories to authenticated;
grant INSERT on public.categories to authenticated;
grant REFERENCES on public.categories to authenticated;
grant SELECT on public.categories to authenticated;
grant TRIGGER on public.categories to authenticated;
grant TRUNCATE on public.categories to authenticated;
grant UPDATE on public.categories to authenticated;
grant DELETE on public.categories to service_role;
grant INSERT on public.categories to service_role;
grant REFERENCES on public.categories to service_role;
grant SELECT on public.categories to service_role;
grant TRIGGER on public.categories to service_role;
grant TRUNCATE on public.categories to service_role;
grant UPDATE on public.categories to service_role;
grant DELETE on public.equipment_list_activity to anon;
grant INSERT on public.equipment_list_activity to anon;
grant REFERENCES on public.equipment_list_activity to anon;
grant SELECT on public.equipment_list_activity to anon;
grant TRIGGER on public.equipment_list_activity to anon;
grant TRUNCATE on public.equipment_list_activity to anon;
grant UPDATE on public.equipment_list_activity to anon;
grant DELETE on public.equipment_list_activity to authenticated;
grant INSERT on public.equipment_list_activity to authenticated;
grant REFERENCES on public.equipment_list_activity to authenticated;
grant SELECT on public.equipment_list_activity to authenticated;
grant TRIGGER on public.equipment_list_activity to authenticated;
grant TRUNCATE on public.equipment_list_activity to authenticated;
grant UPDATE on public.equipment_list_activity to authenticated;
grant DELETE on public.equipment_list_activity to service_role;
grant INSERT on public.equipment_list_activity to service_role;
grant REFERENCES on public.equipment_list_activity to service_role;
grant SELECT on public.equipment_list_activity to service_role;
grant TRIGGER on public.equipment_list_activity to service_role;
grant TRUNCATE on public.equipment_list_activity to service_role;
grant UPDATE on public.equipment_list_activity to service_role;
grant DELETE on public.equipment_list_items to anon;
grant INSERT on public.equipment_list_items to anon;
grant REFERENCES on public.equipment_list_items to anon;
grant SELECT on public.equipment_list_items to anon;
grant TRIGGER on public.equipment_list_items to anon;
grant TRUNCATE on public.equipment_list_items to anon;
grant UPDATE on public.equipment_list_items to anon;
grant DELETE on public.equipment_list_items to authenticated;
grant INSERT on public.equipment_list_items to authenticated;
grant REFERENCES on public.equipment_list_items to authenticated;
grant SELECT on public.equipment_list_items to authenticated;
grant TRIGGER on public.equipment_list_items to authenticated;
grant TRUNCATE on public.equipment_list_items to authenticated;
grant UPDATE on public.equipment_list_items to authenticated;
grant DELETE on public.equipment_list_items to service_role;
grant INSERT on public.equipment_list_items to service_role;
grant REFERENCES on public.equipment_list_items to service_role;
grant SELECT on public.equipment_list_items to service_role;
grant TRIGGER on public.equipment_list_items to service_role;
grant TRUNCATE on public.equipment_list_items to service_role;
grant UPDATE on public.equipment_list_items to service_role;
grant DELETE on public.equipment_list_reference_counters to service_role;
grant INSERT on public.equipment_list_reference_counters to service_role;
grant REFERENCES on public.equipment_list_reference_counters to service_role;
grant SELECT on public.equipment_list_reference_counters to service_role;
grant TRIGGER on public.equipment_list_reference_counters to service_role;
grant TRUNCATE on public.equipment_list_reference_counters to service_role;
grant UPDATE on public.equipment_list_reference_counters to service_role;
grant DELETE on public.equipment_lists to anon;
grant INSERT on public.equipment_lists to anon;
grant REFERENCES on public.equipment_lists to anon;
grant SELECT on public.equipment_lists to anon;
grant TRIGGER on public.equipment_lists to anon;
grant TRUNCATE on public.equipment_lists to anon;
grant UPDATE on public.equipment_lists to anon;
grant DELETE on public.equipment_lists to authenticated;
grant INSERT on public.equipment_lists to authenticated;
grant REFERENCES on public.equipment_lists to authenticated;
grant SELECT on public.equipment_lists to authenticated;
grant TRIGGER on public.equipment_lists to authenticated;
grant TRUNCATE on public.equipment_lists to authenticated;
grant UPDATE on public.equipment_lists to authenticated;
grant DELETE on public.equipment_lists to service_role;
grant INSERT on public.equipment_lists to service_role;
grant REFERENCES on public.equipment_lists to service_role;
grant SELECT on public.equipment_lists to service_role;
grant TRIGGER on public.equipment_lists to service_role;
grant TRUNCATE on public.equipment_lists to service_role;
grant UPDATE on public.equipment_lists to service_role;
grant SELECT on public.hems_calendar_event_days to authenticated;
grant DELETE on public.hems_calendar_event_days to service_role;
grant INSERT on public.hems_calendar_event_days to service_role;
grant REFERENCES on public.hems_calendar_event_days to service_role;
grant SELECT on public.hems_calendar_event_days to service_role;
grant TRIGGER on public.hems_calendar_event_days to service_role;
grant TRUNCATE on public.hems_calendar_event_days to service_role;
grant UPDATE on public.hems_calendar_event_days to service_role;
grant SELECT on public.hems_calendar_events to authenticated;
grant DELETE on public.hems_calendar_events to service_role;
grant INSERT on public.hems_calendar_events to service_role;
grant REFERENCES on public.hems_calendar_events to service_role;
grant SELECT on public.hems_calendar_events to service_role;
grant TRIGGER on public.hems_calendar_events to service_role;
grant TRUNCATE on public.hems_calendar_events to service_role;
grant UPDATE on public.hems_calendar_events to service_role;
grant DELETE on public.hems_calendar_schedule_changes to service_role;
grant INSERT on public.hems_calendar_schedule_changes to service_role;
grant REFERENCES on public.hems_calendar_schedule_changes to service_role;
grant SELECT on public.hems_calendar_schedule_changes to service_role;
grant TRIGGER on public.hems_calendar_schedule_changes to service_role;
grant TRUNCATE on public.hems_calendar_schedule_changes to service_role;
grant UPDATE on public.hems_calendar_schedule_changes to service_role;
grant SELECT on public.hems_missing_equipment to authenticated;
grant DELETE on public.hems_missing_equipment to service_role;
grant INSERT on public.hems_missing_equipment to service_role;
grant REFERENCES on public.hems_missing_equipment to service_role;
grant SELECT on public.hems_missing_equipment to service_role;
grant TRIGGER on public.hems_missing_equipment to service_role;
grant TRUNCATE on public.hems_missing_equipment to service_role;
grant UPDATE on public.hems_missing_equipment to service_role;
grant SELECT on public.hems_missing_recoveries to authenticated;
grant DELETE on public.hems_missing_recoveries to service_role;
grant INSERT on public.hems_missing_recoveries to service_role;
grant REFERENCES on public.hems_missing_recoveries to service_role;
grant SELECT on public.hems_missing_recoveries to service_role;
grant TRIGGER on public.hems_missing_recoveries to service_role;
grant TRUNCATE on public.hems_missing_recoveries to service_role;
grant UPDATE on public.hems_missing_recoveries to service_role;
grant DELETE on public.hems_offline_sync_receipts to service_role;
grant INSERT on public.hems_offline_sync_receipts to service_role;
grant REFERENCES on public.hems_offline_sync_receipts to service_role;
grant SELECT on public.hems_offline_sync_receipts to service_role;
grant TRIGGER on public.hems_offline_sync_receipts to service_role;
grant TRUNCATE on public.hems_offline_sync_receipts to service_role;
grant UPDATE on public.hems_offline_sync_receipts to service_role;
grant DELETE on public.inventory_locations to anon;
grant INSERT on public.inventory_locations to anon;
grant REFERENCES on public.inventory_locations to anon;
grant SELECT on public.inventory_locations to anon;
grant TRIGGER on public.inventory_locations to anon;
grant TRUNCATE on public.inventory_locations to anon;
grant UPDATE on public.inventory_locations to anon;
grant DELETE on public.inventory_locations to authenticated;
grant INSERT on public.inventory_locations to authenticated;
grant REFERENCES on public.inventory_locations to authenticated;
grant SELECT on public.inventory_locations to authenticated;
grant TRIGGER on public.inventory_locations to authenticated;
grant TRUNCATE on public.inventory_locations to authenticated;
grant UPDATE on public.inventory_locations to authenticated;
grant DELETE on public.inventory_locations to service_role;
grant INSERT on public.inventory_locations to service_role;
grant REFERENCES on public.inventory_locations to service_role;
grant SELECT on public.inventory_locations to service_role;
grant TRIGGER on public.inventory_locations to service_role;
grant TRUNCATE on public.inventory_locations to service_role;
grant UPDATE on public.inventory_locations to service_role;
grant DELETE on public.items to anon;
grant INSERT on public.items to anon;
grant REFERENCES on public.items to anon;
grant SELECT on public.items to anon;
grant TRIGGER on public.items to anon;
grant TRUNCATE on public.items to anon;
grant UPDATE on public.items to anon;
grant DELETE on public.items to authenticated;
grant INSERT on public.items to authenticated;
grant REFERENCES on public.items to authenticated;
grant SELECT on public.items to authenticated;
grant TRIGGER on public.items to authenticated;
grant TRUNCATE on public.items to authenticated;
grant UPDATE on public.items to authenticated;
grant DELETE on public.items to service_role;
grant INSERT on public.items to service_role;
grant REFERENCES on public.items to service_role;
grant SELECT on public.items to service_role;
grant TRIGGER on public.items to service_role;
grant TRUNCATE on public.items to service_role;
grant UPDATE on public.items to service_role;
grant DELETE on public.items_with_unit_stats to anon;
grant INSERT on public.items_with_unit_stats to anon;
grant REFERENCES on public.items_with_unit_stats to anon;
grant SELECT on public.items_with_unit_stats to anon;
grant TRIGGER on public.items_with_unit_stats to anon;
grant TRUNCATE on public.items_with_unit_stats to anon;
grant UPDATE on public.items_with_unit_stats to anon;
grant DELETE on public.items_with_unit_stats to authenticated;
grant INSERT on public.items_with_unit_stats to authenticated;
grant REFERENCES on public.items_with_unit_stats to authenticated;
grant SELECT on public.items_with_unit_stats to authenticated;
grant TRIGGER on public.items_with_unit_stats to authenticated;
grant TRUNCATE on public.items_with_unit_stats to authenticated;
grant UPDATE on public.items_with_unit_stats to authenticated;
grant DELETE on public.items_with_unit_stats to service_role;
grant INSERT on public.items_with_unit_stats to service_role;
grant REFERENCES on public.items_with_unit_stats to service_role;
grant SELECT on public.items_with_unit_stats to service_role;
grant TRIGGER on public.items_with_unit_stats to service_role;
grant TRUNCATE on public.items_with_unit_stats to service_role;
grant UPDATE on public.items_with_unit_stats to service_role;
grant SELECT on public.led_event_reports to authenticated;
grant DELETE on public.led_event_reports to service_role;
grant INSERT on public.led_event_reports to service_role;
grant REFERENCES on public.led_event_reports to service_role;
grant SELECT on public.led_event_reports to service_role;
grant TRIGGER on public.led_event_reports to service_role;
grant TRUNCATE on public.led_event_reports to service_role;
grant UPDATE on public.led_event_reports to service_role;
grant SELECT on public.led_issue_repairs to authenticated;
grant DELETE on public.led_issue_repairs to service_role;
grant INSERT on public.led_issue_repairs to service_role;
grant REFERENCES on public.led_issue_repairs to service_role;
grant SELECT on public.led_issue_repairs to service_role;
grant TRIGGER on public.led_issue_repairs to service_role;
grant TRUNCATE on public.led_issue_repairs to service_role;
grant UPDATE on public.led_issue_repairs to service_role;
grant DELETE on public.led_maintenance_logs to anon;
grant INSERT on public.led_maintenance_logs to anon;
grant REFERENCES on public.led_maintenance_logs to anon;
grant SELECT on public.led_maintenance_logs to anon;
grant TRIGGER on public.led_maintenance_logs to anon;
grant TRUNCATE on public.led_maintenance_logs to anon;
grant UPDATE on public.led_maintenance_logs to anon;
grant DELETE on public.led_maintenance_logs to authenticated;
grant INSERT on public.led_maintenance_logs to authenticated;
grant REFERENCES on public.led_maintenance_logs to authenticated;
grant SELECT on public.led_maintenance_logs to authenticated;
grant TRIGGER on public.led_maintenance_logs to authenticated;
grant TRUNCATE on public.led_maintenance_logs to authenticated;
grant UPDATE on public.led_maintenance_logs to authenticated;
grant DELETE on public.led_maintenance_logs to service_role;
grant INSERT on public.led_maintenance_logs to service_role;
grant REFERENCES on public.led_maintenance_logs to service_role;
grant SELECT on public.led_maintenance_logs to service_role;
grant TRIGGER on public.led_maintenance_logs to service_role;
grant TRUNCATE on public.led_maintenance_logs to service_role;
grant UPDATE on public.led_maintenance_logs to service_role;
grant SELECT on public.led_report_summary_changes to authenticated;
grant DELETE on public.led_report_summary_changes to service_role;
grant INSERT on public.led_report_summary_changes to service_role;
grant REFERENCES on public.led_report_summary_changes to service_role;
grant SELECT on public.led_report_summary_changes to service_role;
grant TRIGGER on public.led_report_summary_changes to service_role;
grant TRUNCATE on public.led_report_summary_changes to service_role;
grant UPDATE on public.led_report_summary_changes to service_role;
grant DELETE on public.maintenance_requests to anon;
grant INSERT on public.maintenance_requests to anon;
grant REFERENCES on public.maintenance_requests to anon;
grant SELECT on public.maintenance_requests to anon;
grant TRIGGER on public.maintenance_requests to anon;
grant TRUNCATE on public.maintenance_requests to anon;
grant UPDATE on public.maintenance_requests to anon;
grant REFERENCES on public.maintenance_requests to authenticated;
grant SELECT on public.maintenance_requests to authenticated;
grant TRIGGER on public.maintenance_requests to authenticated;
grant TRUNCATE on public.maintenance_requests to authenticated;
grant UPDATE on public.maintenance_requests to authenticated;
grant DELETE on public.maintenance_requests to service_role;
grant INSERT on public.maintenance_requests to service_role;
grant REFERENCES on public.maintenance_requests to service_role;
grant SELECT on public.maintenance_requests to service_role;
grant TRIGGER on public.maintenance_requests to service_role;
grant TRUNCATE on public.maintenance_requests to service_role;
grant UPDATE on public.maintenance_requests to service_role;
grant INSERT on public.matrix_manual_orders to authenticated;
grant SELECT on public.matrix_manual_orders to authenticated;
grant UPDATE on public.matrix_manual_orders to authenticated;
grant DELETE on public.matrix_manual_orders to service_role;
grant INSERT on public.matrix_manual_orders to service_role;
grant REFERENCES on public.matrix_manual_orders to service_role;
grant SELECT on public.matrix_manual_orders to service_role;
grant TRIGGER on public.matrix_manual_orders to service_role;
grant TRUNCATE on public.matrix_manual_orders to service_role;
grant UPDATE on public.matrix_manual_orders to service_role;
grant DELETE on public.matrix_models to anon;
grant INSERT on public.matrix_models to anon;
grant REFERENCES on public.matrix_models to anon;
grant SELECT on public.matrix_models to anon;
grant TRIGGER on public.matrix_models to anon;
grant TRUNCATE on public.matrix_models to anon;
grant UPDATE on public.matrix_models to anon;
grant DELETE on public.matrix_models to authenticated;
grant INSERT on public.matrix_models to authenticated;
grant REFERENCES on public.matrix_models to authenticated;
grant SELECT on public.matrix_models to authenticated;
grant TRIGGER on public.matrix_models to authenticated;
grant TRUNCATE on public.matrix_models to authenticated;
grant UPDATE on public.matrix_models to authenticated;
grant DELETE on public.matrix_models to service_role;
grant INSERT on public.matrix_models to service_role;
grant REFERENCES on public.matrix_models to service_role;
grant SELECT on public.matrix_models to service_role;
grant TRIGGER on public.matrix_models to service_role;
grant TRUNCATE on public.matrix_models to service_role;
grant UPDATE on public.matrix_models to service_role;
grant DELETE on public.matrix_rows to anon;
grant INSERT on public.matrix_rows to anon;
grant REFERENCES on public.matrix_rows to anon;
grant SELECT on public.matrix_rows to anon;
grant TRIGGER on public.matrix_rows to anon;
grant TRUNCATE on public.matrix_rows to anon;
grant UPDATE on public.matrix_rows to anon;
grant DELETE on public.matrix_rows to authenticated;
grant INSERT on public.matrix_rows to authenticated;
grant REFERENCES on public.matrix_rows to authenticated;
grant SELECT on public.matrix_rows to authenticated;
grant TRIGGER on public.matrix_rows to authenticated;
grant TRUNCATE on public.matrix_rows to authenticated;
grant UPDATE on public.matrix_rows to authenticated;
grant DELETE on public.matrix_rows to service_role;
grant INSERT on public.matrix_rows to service_role;
grant REFERENCES on public.matrix_rows to service_role;
grant SELECT on public.matrix_rows to service_role;
grant TRIGGER on public.matrix_rows to service_role;
grant TRUNCATE on public.matrix_rows to service_role;
grant UPDATE on public.matrix_rows to service_role;
grant DELETE on public.notifications to anon;
grant INSERT on public.notifications to anon;
grant REFERENCES on public.notifications to anon;
grant SELECT on public.notifications to anon;
grant TRIGGER on public.notifications to anon;
grant TRUNCATE on public.notifications to anon;
grant UPDATE on public.notifications to anon;
grant DELETE on public.notifications to authenticated;
grant INSERT on public.notifications to authenticated;
grant REFERENCES on public.notifications to authenticated;
grant SELECT on public.notifications to authenticated;
grant TRIGGER on public.notifications to authenticated;
grant TRUNCATE on public.notifications to authenticated;
grant UPDATE on public.notifications to authenticated;
grant DELETE on public.notifications to service_role;
grant INSERT on public.notifications to service_role;
grant REFERENCES on public.notifications to service_role;
grant SELECT on public.notifications to service_role;
grant TRIGGER on public.notifications to service_role;
grant TRUNCATE on public.notifications to service_role;
grant UPDATE on public.notifications to service_role;
grant DELETE on public.profiles to anon;
grant INSERT on public.profiles to anon;
grant REFERENCES on public.profiles to anon;
grant SELECT on public.profiles to anon;
grant TRIGGER on public.profiles to anon;
grant TRUNCATE on public.profiles to anon;
grant UPDATE on public.profiles to anon;
grant DELETE on public.profiles to authenticated;
grant INSERT on public.profiles to authenticated;
grant REFERENCES on public.profiles to authenticated;
grant SELECT on public.profiles to authenticated;
grant TRIGGER on public.profiles to authenticated;
grant TRUNCATE on public.profiles to authenticated;
grant UPDATE on public.profiles to authenticated;
grant DELETE on public.profiles to service_role;
grant INSERT on public.profiles to service_role;
grant REFERENCES on public.profiles to service_role;
grant SELECT on public.profiles to service_role;
grant TRIGGER on public.profiles to service_role;
grant TRUNCATE on public.profiles to service_role;
grant UPDATE on public.profiles to service_role;
grant DELETE on public.subcategories to anon;
grant INSERT on public.subcategories to anon;
grant REFERENCES on public.subcategories to anon;
grant SELECT on public.subcategories to anon;
grant TRIGGER on public.subcategories to anon;
grant TRUNCATE on public.subcategories to anon;
grant UPDATE on public.subcategories to anon;
grant DELETE on public.subcategories to authenticated;
grant INSERT on public.subcategories to authenticated;
grant REFERENCES on public.subcategories to authenticated;
grant SELECT on public.subcategories to authenticated;
grant TRIGGER on public.subcategories to authenticated;
grant TRUNCATE on public.subcategories to authenticated;
grant UPDATE on public.subcategories to authenticated;
grant DELETE on public.subcategories to service_role;
grant INSERT on public.subcategories to service_role;
grant REFERENCES on public.subcategories to service_role;
grant SELECT on public.subcategories to service_role;
grant TRIGGER on public.subcategories to service_role;
grant TRUNCATE on public.subcategories to service_role;
grant UPDATE on public.subcategories to service_role;
grant DELETE on public.units to anon;
grant INSERT on public.units to anon;
grant REFERENCES on public.units to anon;
grant SELECT on public.units to anon;
grant TRIGGER on public.units to anon;
grant TRUNCATE on public.units to anon;
grant UPDATE on public.units to anon;
grant DELETE on public.units to authenticated;
grant INSERT on public.units to authenticated;
grant REFERENCES on public.units to authenticated;
grant SELECT on public.units to authenticated;
grant TRIGGER on public.units to authenticated;
grant TRUNCATE on public.units to authenticated;
grant UPDATE on public.units to authenticated;
grant DELETE on public.units to service_role;
grant INSERT on public.units to service_role;
grant REFERENCES on public.units to service_role;
grant SELECT on public.units to service_role;
grant TRIGGER on public.units to service_role;
grant TRUNCATE on public.units to service_role;
grant UPDATE on public.units to service_role;
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.categories FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.categories FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.equipment_list_activity FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER aaa_hems_offline_parent_lock BEFORE INSERT OR DELETE OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_offline_lock_draft_parent();
CREATE TRIGGER equipment_list_items_touch_updated_at BEFORE UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_touch_updated_at();
CREATE TRIGGER hems_dispatch_list_addition BEFORE INSERT OR DELETE OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_dispatch_list_addition();
CREATE TRIGGER hems_draft_item_order_guard BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_draft_item_order();
CREATE TRIGGER hems_draft_matrix_quantity_guard BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_draft_matrix_quantity();
CREATE TRIGGER hems_guard_repair_outgoing_item BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_repair_outgoing_item();
CREATE TRIGGER hems_ksa_items_write_guard BEFORE INSERT OR DELETE OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_ksa_items();
CREATE TRIGGER hems_ksa_reservation_guard BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_ksa_reservation();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.equipment_list_items FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_shared_draft_items_guard BEFORE INSERT OR DELETE OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_shared_draft_items();
CREATE TRIGGER hems_transfer_receipt_fields_guard BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_transfer_receipt_fields();
CREATE TRIGGER zz_hems_maintenance_available_item BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_maintenance_available_item();
CREATE TRIGGER zz_hems_reserved_list_item BEFORE INSERT OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_reserved_list_item();
CREATE TRIGGER zzzz_hems_missing_line BEFORE INSERT OR DELETE OR UPDATE ON public.equipment_list_items FOR EACH ROW EXECUTE FUNCTION hems_guard_missing_list_line();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.equipment_list_reference_counters FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER aaa_hems_clear_unsubmitted_lines_before_delete BEFORE DELETE ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_clear_unsubmitted_lines_before_delete();
CREATE TRIGGER equipment_lists_before_insert BEFORE INSERT ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_equipment_lists_before_insert();
CREATE TRIGGER equipment_lists_touch_updated_at BEFORE UPDATE ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_touch_updated_at();
CREATE TRIGGER hems_calendar_list_kind_guard BEFORE INSERT OR UPDATE OF calendar_event_id, list_type ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_guard_calendar_list_type();
CREATE TRIGGER hems_equipment_draft_sharing_guard BEFORE INSERT OR UPDATE ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_guard_equipment_draft_sharing();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.equipment_lists FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_transfer_list_state_guard BEFORE INSERT OR UPDATE ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_guard_transfer_list_state();
CREATE TRIGGER zz_hems_pending_reservation BEFORE INSERT OR UPDATE ON public.equipment_lists FOR EACH ROW EXECUTE FUNCTION hems_guard_pending_reservation();
CREATE TRIGGER hems_calendar_role_write_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.hems_calendar_event_days FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_calendar_write();
CREATE TRIGGER hems_calendar_role_write_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.hems_calendar_events FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_calendar_write();
CREATE TRIGGER hems_calendar_role_write_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.hems_calendar_schedule_changes FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_calendar_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.hems_missing_equipment FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.hems_missing_recoveries FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.hems_offline_sync_receipts FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.inventory_locations FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.inventory_locations FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER inventory_locations_touch_updated_at BEFORE UPDATE ON public.inventory_locations FOR EACH ROW EXECUTE FUNCTION hems_touch_updated_at();
CREATE TRIGGER hems_guard_open_repair_delete BEFORE DELETE ON public.items FOR EACH ROW EXECUTE FUNCTION hems_guard_open_repair_delete();
CREATE TRIGGER hems_preserve_inventory_packing BEFORE INSERT ON public.items FOR EACH ROW EXECUTE FUNCTION hems_preserve_inventory_packing();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.items FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.items FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.led_event_reports FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.led_issue_repairs FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.led_issue_repairs FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER hems_led_event_issue_guard BEFORE INSERT OR DELETE OR UPDATE ON public.led_maintenance_logs FOR EACH ROW EXECUTE FUNCTION hems_guard_led_event_issue();
CREATE TRIGGER hems_led_issue_scope BEFORE INSERT OR UPDATE ON public.led_maintenance_logs FOR EACH ROW EXECUTE FUNCTION hems_capture_led_report_repair_scope();
CREATE TRIGGER hems_led_issue_stock BEFORE INSERT OR DELETE OR UPDATE ON public.led_maintenance_logs FOR EACH ROW EXECUTE FUNCTION hems_led_issue_stock();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.led_maintenance_logs FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.led_maintenance_logs FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.led_report_summary_changes FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_guard_repair_request_update BEFORE UPDATE ON public.maintenance_requests FOR EACH ROW EXECUTE FUNCTION hems_guard_repair_request_update();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.maintenance_requests FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER maintenance_requests_touch_updated_at BEFORE UPDATE ON public.maintenance_requests FOR EACH ROW EXECUTE FUNCTION hems_touch_updated_at();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.matrix_manual_orders FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.matrix_manual_orders FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER hems_guard_open_repair_delete BEFORE DELETE ON public.matrix_models FOR EACH ROW EXECUTE FUNCTION hems_guard_open_repair_delete();
CREATE TRIGGER hems_guard_repair_quantity BEFORE UPDATE OF maintenance_qty ON public.matrix_models FOR EACH ROW EXECUTE FUNCTION hems_guard_repair_quantity();
CREATE TRIGGER hems_preserve_inventory_packing BEFORE INSERT ON public.matrix_models FOR EACH ROW EXECUTE FUNCTION hems_preserve_inventory_packing();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.matrix_models FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.matrix_models FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER zzzz_hems_missing_stock BEFORE DELETE OR UPDATE OF id, in_use_qty ON public.matrix_models FOR EACH ROW EXECUTE FUNCTION hems_guard_missing_stock();
CREATE TRIGGER hems_guard_open_repair_delete BEFORE DELETE ON public.matrix_rows FOR EACH ROW EXECUTE FUNCTION hems_guard_open_repair_delete();
CREATE TRIGGER hems_guard_repair_quantity BEFORE UPDATE OF maintenance_qty ON public.matrix_rows FOR EACH ROW EXECUTE FUNCTION hems_guard_repair_quantity();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.matrix_rows FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.matrix_rows FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER zzzz_hems_missing_stock BEFORE DELETE OR UPDATE OF id, in_use_qty ON public.matrix_rows FOR EACH ROW EXECUTE FUNCTION hems_guard_missing_stock();
CREATE TRIGGER hems_notification_actor_guard BEFORE INSERT OR UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION hems_notification_actor_guard();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.notifications FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.profiles FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.subcategories FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.subcategories FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER hems_guard_open_repair_delete BEFORE DELETE ON public.units FOR EACH ROW EXECUTE FUNCTION hems_guard_open_repair_delete();
CREATE TRIGGER hems_guard_repair_unit_status BEFORE UPDATE OF status ON public.units FOR EACH ROW EXECUTE FUNCTION hems_guard_repair_unit_status();
CREATE TRIGGER hems_project_manager_read_only BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.units FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_project_manager_write();
CREATE TRIGGER hems_warehouse_inventory_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.units FOR EACH STATEMENT EXECUTE FUNCTION hems_guard_warehouse_inventory_write();
CREATE TRIGGER zzzz_hems_missing_stock BEFORE DELETE OR UPDATE OF id, status ON public.units FOR EACH ROW EXECUTE FUNCTION hems_guard_missing_stock();
-- Synthetic fixtures only. No production users or serials.
insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.profiles(id,full_name,role) values ('00000000-0000-4000-8000-000000000001','Test Admin','admin'),('00000000-0000-4000-8000-000000000002','Test Viewer','viewer');
insert into public.categories(id,name,slug) values ('00000000-0000-4000-8000-000000000010','Video','video');
insert into public.subcategories(id,category_id,name,slug,type) values ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000010','LED Screen','led-screen','led_screen_units'),('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000010','Cables','cables','matrix'),('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000010','Fixtures','fixtures','fixture_units');
insert into public.inventory_locations(code,name,location_type) values ('DUBAI','Dubai Warehouse','warehouse'),('KSA','KSA','warehouse');
insert into public.matrix_models(id,category_id,subcategory_id,name,item_type,total_qty,in_ksa_qty) values ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000011','Test FL 2.6','unit',0,0),('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','DMX cable','cable',0,0),('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','Quantity item','unit',100,30);
insert into public.matrix_rows(id,model_id,size,qty,in_ksa_qty,available_qty,maintenance_qty,cabinet_model) values ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000020','500x500',800,120,669,11,'Flexible');
insert into public.matrix_rows(id,model_id,item_id,cable_length,total_qty,in_ksa_qty) values ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000021','5m',50,10),('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000021','10m',70,15);
insert into public.items(id,subcategory_id,name) values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000013','Test fixture');
insert into public.units(id,item_id,unit_no,serial,status) values ('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000040',1,'SYNTHETIC-KSA-1','in_ksa'),('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000040',2,'SYNTHETIC-DUBAI-2','available');
