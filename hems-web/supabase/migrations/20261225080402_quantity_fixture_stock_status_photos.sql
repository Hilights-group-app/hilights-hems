-- Fixed report IDs with inventory-backed Available/Maintenance and report photos.
begin;
alter table public.quantity_fixture_report_rows
  add column stock_status text not null default 'available' check(stock_status in ('available','maintenance')),
  add column photos text[] not null default '{}'::text[] check(cardinality(photos)<=3 and array_position(photos,null) is null and (array_ndims(photos) is null or array_ndims(photos)=1));

create function hems_branch_internal.sync_quantity_fixture_rows(p_model_id uuid,p_branch text)
returns void language plpgsql security definer set search_path='' as $function$
declare model public.matrix_models%rowtype;
begin
  select m.* into model from public.matrix_models m join public.subcategories s on s.id=m.subcategory_id
    join public.categories c on c.id=s.category_id where m.id=p_model_id and m.branch_id=p_branch and m.quantity_only
      and c.slug='lighting' and s.slug='lighting-fixtures' for update of m;
  if not found then raise exception 'Choose a quantity-only Lighting Fixture in this branch.' using errcode='42501'; end if;
  if least(coalesce(model.total_qty,0),coalesce(model.maintenance_qty,0),coalesce(model.in_use_qty,0),coalesce(model.in_ksa_qty,0))<0
    or coalesce(model.maintenance_qty,0)+coalesce(model.in_use_qty,0)+coalesce(model.in_ksa_qty,0)>coalesce(model.total_qty,0) then
    raise exception 'Inventory counts need review before editing this report.' using errcode='23514'; end if;
  -- These are report positions only, never rows in public.units. Nil actor means auto-created baseline.
  insert into public.quantity_fixture_report_rows(model_id,row_no,branch_id,updated_by)
    select model.id,n,p_branch,'00000000-0000-0000-0000-000000000000'::uuid
      from generate_series(1,coalesce(model.total_qty,0)) n on conflict(model_id,row_no) do nothing;
  -- Preserve existing Maintenance IDs first; reconcile counts after quantity-based workflows.
  -- Notes, photos and fixed IDs are kept, including archived positions above current Total.
  with ranked as (
    select row_no,row_number() over(order by (stock_status='maintenance') desc,row_no) rank
      from public.quantity_fixture_report_rows where model_id=model.id and branch_id=p_branch and row_no<=coalesce(model.total_qty,0)
  ) update public.quantity_fixture_report_rows r set stock_status=case when ranked.rank<=coalesce(model.maintenance_qty,0) then 'maintenance' else 'available' end,
      revision=r.revision+1
    from ranked where r.model_id=model.id and r.row_no=ranked.row_no
      and r.stock_status is distinct from case when ranked.rank<=coalesce(model.maintenance_qty,0) then 'maintenance' else 'available' end;
end $function$;
revoke all on function hems_branch_internal.sync_quantity_fixture_rows(uuid,text) from public,anon,authenticated;

create function hems_branch_internal.quantity_fixture_snapshot(p_model_id uuid,p_branch text)
returns jsonb language sql security definer set search_path='' as $function$
 select jsonb_build_object('version',2,'model_id',m.id,'branch',m.branch_id,'stock',jsonb_build_object(
   'total',coalesce(m.total_qty,0),'maintenance',coalesce(m.maintenance_qty,0),'inUse',coalesce(m.in_use_qty,0),'inKsa',coalesce(m.in_ksa_qty,0),
   'available',greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_use_qty,0)-coalesce(m.in_ksa_qty,0))),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('row_no',r.row_no,'condition',r.condition,'stock_status',r.stock_status,'notes',r.notes,'photos',r.photos,'revision',r.revision,'updated_at',r.updated_at) order by r.row_no)
     from public.quantity_fixture_report_rows r where r.model_id=m.id and r.branch_id=p_branch),'[]'::jsonb))
 from public.matrix_models m where m.id=p_model_id and m.branch_id=p_branch and m.quantity_only;
$function$;
revoke all on function hems_branch_internal.quantity_fixture_snapshot(uuid,text) from public,anon,authenticated;

create function hems_branch_internal.prepare_quantity_fixture_report(p_model_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare branch text:=public.hems_current_branch();
begin
  if auth.uid() is null or public.hems_account_role() not in ('admin','head','technical_director','warehouse_manager','viewer','project_manager') then
    raise exception 'Sign in to read fixture reports.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  perform hems_branch_internal.sync_quantity_fixture_rows(p_model_id,branch);
  return hems_branch_internal.quantity_fixture_snapshot(p_model_id,branch);
end $function$;
revoke all on function hems_branch_internal.prepare_quantity_fixture_report(uuid) from public,anon,authenticated;
grant execute on function hems_branch_internal.prepare_quantity_fixture_report(uuid) to authenticated;
create function public.hems_prepare_quantity_fixture_report(p_model_id uuid)
returns jsonb language sql security invoker set search_path='' as $function$
 select hems_branch_internal.prepare_quantity_fixture_report(p_model_id);
$function$;
revoke all on function public.hems_prepare_quantity_fixture_report(uuid) from public,anon,authenticated;
grant execute on function public.hems_prepare_quantity_fixture_report(uuid) to authenticated;

create function hems_branch_internal.save_quantity_fixture_stock_row(p_model_id uuid,p_row_no integer,p_status text,p_notes text,p_photos text[],p_expected_revision bigint,p_expected_stock jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare branch text:=public.hems_current_branch(); actor uuid:=auth.uid(); model public.matrix_models%rowtype;
  line public.quantity_fixture_report_rows%rowtype; expected jsonb; delta integer; next_maintenance integer;
begin
  if actor is null or not(public.hems_current_user_role() in ('admin','technical_director')
    or(public.hems_current_user_role()='head' and public.hems_current_user_department()='lighting')) then
    raise exception 'You do not have permission to edit fixture reports in this branch.' using errcode='42501'; end if;
  if p_row_no is null or p_row_no<1 or p_status is null or p_status not in ('available','maintenance') or p_notes is null or char_length(p_notes)>4000
    or p_expected_revision is null or p_expected_revision<1 or p_photos is null or cardinality(p_photos)>3 or array_position(p_photos,null) is not null or coalesce(array_ndims(p_photos),1)<>1 then
    raise exception 'Enter a valid fixture status, state and up to three photos.' using errcode='22023'; end if;
  if exists(select 1 from unnest(p_photos) photo where char_length(photo)>2000 or photo !~ ('^https://[a-z0-9.-]+/storage/v1/object/public/equipment-photos/unit-reports/'||branch||'/thumbs/[0-9a-f-]{36}[.](webp|jpg)$')) then
    raise exception 'Choose report photos uploaded in this branch.' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(742193,1);
  select m.* into model from public.matrix_models m join public.subcategories s on s.id=m.subcategory_id join public.categories c on c.id=s.category_id
    where m.id=p_model_id and m.branch_id=branch and m.quantity_only and c.slug='lighting' and s.slug='lighting-fixtures' for update of m;
  if not found then raise exception 'Choose a quantity-only Lighting Fixture in this branch.' using errcode='42501'; end if;
  expected:=jsonb_build_object('total',coalesce(model.total_qty,0),'maintenance',coalesce(model.maintenance_qty,0),'inUse',coalesce(model.in_use_qty,0),'inKsa',coalesce(model.in_ksa_qty,0),
    'available',greatest(0,coalesce(model.total_qty,0)-coalesce(model.maintenance_qty,0)-coalesce(model.in_use_qty,0)-coalesce(model.in_ksa_qty,0)));
  if p_expected_stock is distinct from expected then raise exception 'Inventory changed. Reload the fixture report before saving.' using errcode='40001'; end if;
  perform hems_branch_internal.sync_quantity_fixture_rows(p_model_id,branch);
  select * into line from public.quantity_fixture_report_rows where model_id=p_model_id and branch_id=branch and row_no=p_row_no and row_no<=coalesce(model.total_qty,0) for update;
  if not found then raise exception 'This ID is outside the current fixture quantity.' using errcode='23514'; end if;
  if line.revision<>p_expected_revision then raise exception 'This fixture changed. Reload the report before saving.' using errcode='40001'; end if;
  delta:=case when p_status='maintenance' then 1 else 0 end-case when line.stock_status='maintenance' then 1 else 0 end;
  next_maintenance:=coalesce(model.maintenance_qty,0)+delta;
  if delta>0 then
    perform public.hems_assert_outgoing_reservation('matrix_model',p_model_id,1,null,model.name);
    if next_maintenance+coalesce(model.in_use_qty,0)+coalesce(model.in_ksa_qty,0)>coalesce(model.total_qty,0) then
      raise exception 'Receive dispatched equipment or release its reservation before marking another fixture Maintenance.' using errcode='23514'; end if;
  elsif delta<0 then
    if next_maintenance<public.hems_open_repair_quantity('matrix_model',p_model_id) then
      raise exception 'This quantity is in an active repair. Use Received, then Tested before returning it to Available.' using errcode='23514'; end if;
  end if;
  if delta<>0 then update public.matrix_models set maintenance_qty=next_maintenance where id=p_model_id and branch_id=branch; end if;
  update public.quantity_fixture_report_rows set stock_status=p_status,notes=btrim(p_notes),photos=p_photos,revision=revision+1,updated_at=now(),updated_by=actor
    where model_id=p_model_id and row_no=p_row_no and branch_id=branch;
  return hems_branch_internal.quantity_fixture_snapshot(p_model_id,branch);
end $function$;
revoke all on function hems_branch_internal.save_quantity_fixture_stock_row(uuid,integer,text,text,text[],bigint,jsonb) from public,anon,authenticated;
grant execute on function hems_branch_internal.save_quantity_fixture_stock_row(uuid,integer,text,text,text[],bigint,jsonb) to authenticated;
create function public.hems_save_quantity_fixture_stock_row(p_model_id uuid,p_row_no integer,p_status text,p_notes text,p_photos text[],p_expected_revision bigint,p_expected_stock jsonb)
returns jsonb language sql security invoker set search_path='' as $function$
 select hems_branch_internal.save_quantity_fixture_stock_row(p_model_id,p_row_no,p_status,p_notes,p_photos,p_expected_revision,p_expected_stock);
$function$;
revoke all on function public.hems_save_quantity_fixture_stock_row(uuid,integer,text,text,text[],bigint,jsonb) from public,anon,authenticated;
grant execute on function public.hems_save_quantity_fixture_stock_row(uuid,integer,text,text,text[],bigint,jsonb) to authenticated;

-- Align existing report IDs with the current inventory counts; no inventory UPDATE.
do $baseline$
declare model record;
begin
 for model in select m.id,m.branch_id from public.matrix_models m join public.subcategories s on s.id=m.subcategory_id join public.categories c on c.id=s.category_id
   where m.quantity_only and c.slug='lighting' and s.slug='lighting-fixtures' order by m.id loop
   perform hems_branch_internal.sync_quantity_fixture_rows(model.id,model.branch_id);
 end loop;
end $baseline$;
commit;
