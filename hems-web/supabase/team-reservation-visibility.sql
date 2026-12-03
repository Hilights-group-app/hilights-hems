-- Submitted reservation badges are visible to every HEMS team role.
-- Run this file ONLY, after the existing dated reservations/labels setup.
-- Display-only: no stock, dates, list permissions or booking math is changed.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

do $guard$
declare actual text; rpc_definition text;
begin
  select md5(btrim(replace(p.prosrc,chr(13),''),E' \n\t')) into actual
    from pg_proc p where p.oid=to_regprocedure('public.hems_pending_reservation_labels(daterange)');
  if actual is null or actual not in (
    '6a4c603d22211137bc3e2007186910d0', -- Original permission-filtered labels.
    'b2dbbf92e0b2ebab364868c0f8afb20f' -- This patch, so running it again is safe.
  ) then
    raise exception 'Reservation labels are missing or changed. Stop and export hems_pending_reservation_labels(daterange); do not bypass this guard.';
  end if;
  if to_regprocedure('public.hems_current_user_role()') is null
    or to_regprocedure('public.hems_dated_pending_reservations(uuid)') is null then
    raise exception 'Install the existing dated reservation setup before this display-only patch.';
  end if;
  select pg_get_functiondef(to_regprocedure('public.hems_dated_pending_reservations(uuid)')) into rpc_definition;
  if position('public.hems_pending_reservation_labels(span)' in rpc_definition)=0 then
    raise exception 'The dated reservation response no longer includes labels. Stop and export hems_dated_pending_reservations(uuid).';
  end if;
end; $guard$;

-- Private projection, used only inside the existing authenticated RPC.
-- Share submitted booking labels, not permission to open/edit their lists.
create or replace function public.hems_pending_reservation_labels(p_period daterange)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; today date:=(now() at time zone 'Asia/Dubai')::date;
begin
  if auth.uid() is null or coalesce(public.hems_current_user_role(),'')
    not in ('admin','warehouse_manager','head','viewer') then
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
end; $$;
revoke all on function public.hems_pending_reservation_labels(daterange) from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
