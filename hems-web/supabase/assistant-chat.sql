-- Authenticated, branch-scoped stock planning and shared assistant usage limits.
create table if not exists hems_branch_internal.assistant_usage (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  usage_day date not null,
  requests integer not null check (requests > 0),
  minute_start timestamptz not null,
  minute_requests integer not null check (minute_requests > 0)
);
alter table hems_branch_internal.assistant_usage enable row level security;
revoke all on hems_branch_internal.assistant_usage from public,anon,authenticated;
do $private_policy$
begin
  if not exists(select 1 from pg_catalog.pg_policy where polrelid='hems_branch_internal.assistant_usage'::regclass and polname='assistant_usage_private') then
    create policy assistant_usage_private on hems_branch_internal.assistant_usage for all to public using(false) with check(false);
  end if;
end;
$private_policy$;

create or replace function public.hems_assistant_take_quota()
returns void language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); accepted uuid; stamp timestamptz:=date_trunc('minute',now());
begin
  if caller is null or not exists(select 1 from public.profiles where id=caller and role::text in ('admin','viewer','head','warehouse_manager','project_manager','technical_director')) then
    raise exception 'Sign in to use the assistant.' using errcode='42501';
  end if;
  insert into hems_branch_internal.assistant_usage(user_id,usage_day,requests,minute_start,minute_requests)
    values(caller,(now() at time zone 'UTC')::date,1,stamp,1)
  on conflict(user_id) do update
    set usage_day=excluded.usage_day,
        requests=case when assistant_usage.usage_day=excluded.usage_day then assistant_usage.requests+1 else 1 end,
        minute_start=excluded.minute_start,
        minute_requests=case when assistant_usage.minute_start=excluded.minute_start then assistant_usage.minute_requests+1 else 1 end
    where (assistant_usage.usage_day<>excluded.usage_day or assistant_usage.requests<10)
      and (assistant_usage.minute_start<>excluded.minute_start or assistant_usage.minute_requests<12)
  returning user_id into accepted;
  if accepted is null then raise exception 'Assistant usage limit reached. Try again later.' using errcode='54000';end if;
end;
$$;
revoke all on function public.hems_assistant_take_quota() from public,anon;
grant execute on function public.hems_assistant_take_quota() to authenticated;

create or replace function public.hems_assistant_stock(p_start date default null,p_end date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone (case public.hems_current_branch() when 'ksa' then 'Asia/Riyadh' else 'Asia/Dubai' end))::date;
  first_date date;last_date date;rows jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid()) then
    raise exception 'Sign in to read availability.' using errcode='42501';
  end if;
  if (p_start is null)<>(p_end is null) then raise exception 'Choose both start and end dates.' using errcode='22007';end if;
  first_date:=coalesce(p_start,today);last_date:=coalesce(p_end,today);
  if not isfinite(first_date) or not isfinite(last_date) or last_date<first_date or last_date-first_date>365 then
    raise exception 'Choose a valid period of at most 366 days.' using errcode='22007';
  end if;
  -- The planner overrides records with bookings; never-used records need their
  -- physical baseline too. This is the same fallback used by Inventory.
  with base as (
    select 'unit'::text record_type,u.id record_id,u.item_id parent_id,
      case when coalesce(u.status::text,'available')='available'
        and (u.expiry_date is null or u.expiry_date>=greatest(today,last_date)) then 1 else 0 end::bigint available,
      case when coalesce(u.status::text,'available')='available'
        and (u.expiry_date is null or u.expiry_date>=today) then 1 else 0 end::bigint physical_available
      from hems_branch_internal.units u
    union all
    select 'matrix_model',m.id,m.id,
      greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_use_qty,0)-coalesce(m.in_ksa_qty,0))::bigint,
      greatest(0,coalesce(m.total_qty,0)-coalesce(m.maintenance_qty,0)-coalesce(m.in_use_qty,0)-coalesce(m.in_ksa_qty,0))::bigint
      from hems_branch_internal.matrix_models m
    union all
    select 'matrix_row',r.id,coalesce(r.item_id,r.model_id),
      greatest(0,(case when r.item_id is null then coalesce(r.qty,0) else coalesce(r.total_qty,0) end)
        -coalesce(r.maintenance_qty,0)-coalesce(r.in_use_qty,0)-coalesce(r.in_ksa_qty,0))::bigint,
      greatest(0,(case when r.item_id is null then coalesce(r.qty,0) else coalesce(r.total_qty,0) end)
        -coalesce(r.maintenance_qty,0)-coalesce(r.in_use_qty,0)-coalesce(r.in_ksa_qty,0))::bigint
      from hems_branch_internal.matrix_rows r
      join hems_branch_internal.matrix_models m on m.id=coalesce(r.item_id,r.model_id)
      where coalesce(m.item_type,'')<>'rack'
  ), planning as materialized (
    select * from public.hems_planning_stock(daterange(first_date,last_date,'[]'),null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('record_type',b.record_type,'record_id',b.record_id,'parent_id',b.parent_id,
    'available',coalesce(p.available,b.available),'physical_available',coalesce(p.physical_available,b.physical_available))
    order by b.record_type,b.record_id),'[]'::jsonb) into rows
    from base b left join planning p using(record_type,record_id);
  return jsonb_build_object('version',1,'branch',public.hems_current_branch(),'start',first_date,'end',last_date,'rows',rows);
end;
$$;
revoke all on function public.hems_assistant_stock(date,date) from public,anon;
grant execute on function public.hems_assistant_stock(date,date) to authenticated;
notify pgrst,'reload schema';
