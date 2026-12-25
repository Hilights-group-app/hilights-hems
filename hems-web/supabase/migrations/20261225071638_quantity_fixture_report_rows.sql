-- Per-piece observations for quantity-only fixtures. Never creates inventory units.
begin;
create table public.quantity_fixture_report_rows (
  model_id uuid not null references public.matrix_models(id) on delete cascade,
  row_no integer not null check(row_no>0),
  branch_id text not null check(branch_id in ('dubai','ksa')),
  condition text not null default 'not_checked' check(condition in ('not_checked','ok','needs_check','faulty')),
  notes text not null default '' check(char_length(notes)<=4000),
  revision bigint not null default 1 check(revision>0),
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  primary key(model_id,row_no)
);
alter table public.quantity_fixture_report_rows enable row level security;
revoke all on public.quantity_fixture_report_rows from public,anon,authenticated;
grant select on public.quantity_fixture_report_rows to authenticated;
create policy quantity_fixture_report_rows_read on public.quantity_fixture_report_rows
for select to authenticated using (
  auth.uid() is not null
  and public.hems_account_role() in ('admin','head','technical_director','warehouse_manager','viewer','project_manager')
  and branch_id=(select public.hems_current_branch())
  and exists(select 1 from public.matrix_models m join public.subcategories s on s.id=m.subcategory_id
    join public.categories c on c.id=s.category_id
    where m.id=model_id and m.branch_id=quantity_fixture_report_rows.branch_id and m.quantity_only
      and c.slug='lighting' and s.slug='lighting-fixtures')
);
create function hems_branch_internal.save_quantity_fixture_row(p_model_id uuid,p_row_no integer,p_condition text,p_notes text,p_expected_revision bigint,p_expected_total integer)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare branch text:=public.hems_current_branch(); actor uuid:=auth.uid(); total integer; result public.quantity_fixture_report_rows%rowtype;
begin
  if actor is null or not (public.hems_current_user_role() in ('admin','technical_director')
    or(public.hems_current_user_role()='head' and public.hems_current_user_department()='lighting')) then
    raise exception 'You do not have permission to edit fixture reports in this branch.' using errcode='42501'; end if;
  if p_row_no is null or p_row_no<1 or p_condition is null or p_condition not in ('not_checked','ok','needs_check','faulty')
    or p_notes is null or char_length(p_notes)>4000 or p_expected_revision is null or p_expected_revision<0
    or p_expected_total is null or p_expected_total<0 then
    raise exception 'Choose a valid fixture row, condition and notes up to 4,000 characters.' using errcode='22023'; end if;
  select coalesce(m.total_qty,0) into total from public.matrix_models m
    join public.subcategories s on s.id=m.subcategory_id join public.categories c on c.id=s.category_id
    where m.id=p_model_id and m.branch_id=branch and m.quantity_only
      and c.slug='lighting' and s.slug='lighting-fixtures' for update of m;
  if not found then raise exception 'Choose a quantity-only Lighting Fixture in this branch.' using errcode='42501'; end if;
  if total<>p_expected_total then raise exception 'Fixture quantity changed. Reload the report before saving.' using errcode='40001'; end if;
  if p_row_no>total then raise exception 'This row is outside the current fixture quantity.' using errcode='23514'; end if;
  if p_expected_revision=0 then
    insert into public.quantity_fixture_report_rows(model_id,row_no,branch_id,condition,notes,updated_by)
      values(p_model_id,p_row_no,branch,p_condition,btrim(p_notes),actor)
      on conflict(model_id,row_no) do nothing returning * into result;
  else
    update public.quantity_fixture_report_rows set condition=p_condition,notes=btrim(p_notes),revision=revision+1,updated_at=now(),updated_by=actor
      where model_id=p_model_id and row_no=p_row_no and branch_id=branch and revision=p_expected_revision returning * into result;
  end if;
  if result.model_id is null then raise exception 'This fixture row changed. Reload the report before saving.' using errcode='40001'; end if;
  return jsonb_build_object('row_no',result.row_no,'condition',result.condition,'notes',result.notes,'revision',result.revision,'updated_at',result.updated_at);
end $function$;
revoke all on function hems_branch_internal.save_quantity_fixture_row(uuid,integer,text,text,bigint,integer) from public,anon,authenticated;
grant execute on function hems_branch_internal.save_quantity_fixture_row(uuid,integer,text,text,bigint,integer) to authenticated;
create function public.hems_save_quantity_fixture_row(p_model_id uuid,p_row_no integer,p_condition text,p_notes text,p_expected_revision bigint,p_expected_total integer)
returns jsonb language sql security invoker set search_path='' as $function$
  select hems_branch_internal.save_quantity_fixture_row(p_model_id,p_row_no,p_condition,p_notes,p_expected_revision,p_expected_total);
$function$;
revoke all on function public.hems_save_quantity_fixture_row(uuid,integer,text,text,bigint,integer) from public,anon,authenticated;
grant execute on function public.hems_save_quantity_fixture_row(uuid,integer,text,text,bigint,integer) to authenticated;
commit;
