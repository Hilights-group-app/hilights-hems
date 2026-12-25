-- Condition notes for quantity-only Lighting Fixtures; no stock writes.
begin;
create table public.quantity_fixture_reports (
  model_id uuid primary key references public.matrix_models(id) on delete cascade,
  branch_id text not null check (branch_id in ('dubai','ksa')),
  condition_notes text not null default '' check (char_length(condition_notes)<=20000),
  revision bigint not null default 1 check (revision>0),
  updated_at timestamptz not null default now(),
  updated_by uuid not null
);
alter table public.quantity_fixture_reports enable row level security;
revoke all on public.quantity_fixture_reports from public,anon,authenticated;
grant select on public.quantity_fixture_reports to authenticated;
create policy quantity_fixture_reports_read on public.quantity_fixture_reports
for select to authenticated using (
  auth.uid() is not null and public.hems_account_role() in ('admin','head','technical_director','warehouse_manager','viewer','project_manager') and branch_id=(select public.hems_current_branch())
  and exists(select 1 from public.matrix_models m
    join public.subcategories s on s.id=m.subcategory_id
    join public.categories c on c.id=s.category_id
    where m.id=model_id and m.branch_id=quantity_fixture_reports.branch_id and m.quantity_only
      and c.slug='lighting' and s.slug='lighting-fixtures')
);

create function hems_branch_internal.save_quantity_fixture_report(p_model_id uuid,p_notes text,p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare branch text:=public.hems_current_branch(); actor uuid:=auth.uid(); result public.quantity_fixture_reports%rowtype;
begin
  if actor is null or not (
    public.hems_current_user_role() in ('admin','technical_director')
    or (public.hems_current_user_role()='head' and public.hems_current_user_department()='lighting')
  ) then raise exception 'You do not have permission to edit fixture reports in this branch.' using errcode='42501'; end if;
  if p_expected_revision is null or p_expected_revision<0 or p_notes is null or char_length(p_notes)>20000 then
    raise exception 'Enter condition notes up to 20,000 characters and reload the report before saving.' using errcode='22023'; end if;
  perform 1 from public.matrix_models m
    join public.subcategories s on s.id=m.subcategory_id join public.categories c on c.id=s.category_id
    where m.id=p_model_id and m.branch_id=branch and m.quantity_only
      and c.slug='lighting' and s.slug='lighting-fixtures' for update of m;
  if not found then raise exception 'Choose a quantity-only Lighting Fixture in this branch.' using errcode='42501'; end if;
  -- Optimistic revision check stops another editor or retry overwriting newer notes.
  if p_expected_revision=0 then
    insert into public.quantity_fixture_reports(model_id,branch_id,condition_notes,updated_by)
      values(p_model_id,branch,btrim(p_notes),actor)
      on conflict(model_id) do nothing returning * into result;
  else
    update public.quantity_fixture_reports set condition_notes=btrim(p_notes),revision=revision+1,updated_at=now(),updated_by=actor
      where model_id=p_model_id and branch_id=branch and revision=p_expected_revision returning * into result;
  end if;
  if result.model_id is null then raise exception 'This report changed. Reload it before saving your notes.' using errcode='40001'; end if;
  return jsonb_build_object('condition_notes',result.condition_notes,'revision',result.revision,'updated_at',result.updated_at);
end $function$;
revoke all on function hems_branch_internal.save_quantity_fixture_report(uuid,text,bigint) from public,anon,authenticated;
grant execute on function hems_branch_internal.save_quantity_fixture_report(uuid,text,bigint) to authenticated;
create function public.hems_save_quantity_fixture_report(p_model_id uuid,p_notes text,p_expected_revision bigint)
returns jsonb language sql security invoker set search_path='' as $function$
  select hems_branch_internal.save_quantity_fixture_report(p_model_id,p_notes,p_expected_revision);
$function$;
revoke all on function public.hems_save_quantity_fixture_report(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.hems_save_quantity_fixture_report(uuid,text,bigint) to authenticated;

-- Read only: RLS and explicit branch predicates keep this snapshot branch-local.
-- The older company-totals endpoint is retained for already deployed clients.
create function public.hems_inventory_local_totals()
returns jsonb language sql stable security invoker set search_path='' as $function$
  with stock as (
    select 'item'::text kind,i.id,(select count(*) from public.units u where u.item_id=i.id and u.branch_id=i.branch_id)::bigint quantity
      from public.items i where i.branch_id=public.hems_current_branch()
    union all
    select 'matrix_model',m.id,case when s.type='led_screen_units' or m.item_type='cable' then
      coalesce((select sum(case when s.type='led_screen_units' then coalesce(r.qty,0) else coalesce(r.total_qty,0) end)
        from public.matrix_rows r where coalesce(r.item_id,r.model_id)=m.id and r.branch_id=m.branch_id),0)::bigint
      else greatest(0,coalesce(m.total_qty,0))::bigint end
      from public.matrix_models m left join public.subcategories s on s.id=m.subcategory_id where m.branch_id=public.hems_current_branch()
    union all
    select 'matrix_row',r.id,greatest(0,case when s.type='led_screen_units' then coalesce(r.qty,0) else coalesce(r.total_qty,0) end)::bigint
      from public.matrix_rows r join public.matrix_models m on m.id=coalesce(r.item_id,r.model_id) and m.branch_id=r.branch_id
      left join public.subcategories s on s.id=m.subcategory_id where r.branch_id=public.hems_current_branch() and m.item_type is distinct from 'rack'
  ) select jsonb_build_object('version',1,'branch',public.hems_current_branch(),'rows',coalesce(jsonb_agg(jsonb_build_object(
    'record_type',kind,'record_id',id,'local_total',quantity,'peer_total',0,'total',quantity,'shared_verified',true)), '[]'::jsonb))
    from stock where auth.uid() is not null and public.hems_account_role() in ('admin','head','technical_director','warehouse_manager','viewer','project_manager');
$function$;
revoke all on function public.hems_inventory_local_totals() from public,anon,authenticated;
grant execute on function public.hems_inventory_local_totals() to authenticated;
commit;
