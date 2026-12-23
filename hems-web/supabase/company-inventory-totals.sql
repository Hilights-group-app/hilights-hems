-- Read-only display totals. Does not move or edit stock or change RLS.
begin;
create or replace function public.hems_inventory_company_totals()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; branch text:=public.hems_current_branch();
begin
 if auth.uid() is null or not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role::text in ('admin','warehouse_manager','head','viewer','project_manager','technical_director')) then
  raise exception 'Sign in to read inventory totals.' using errcode='42501';
 end if;
 with model_keys as (
  select m.*,s.type as sub_type,jsonb_build_array(m.subcategory_id,lower(btrim(m.name)),coalesce(m.block_name,''))::text identity
  from public.matrix_models m left join public.subcategories s on s.id=m.subcategory_id
 ), stock as (
  select 'item'::text kind,i.id,i.branch_id,jsonb_build_array(i.subcategory_id,lower(btrim(i.name)),coalesce(i.fixture_type,''))::text identity,
   (select count(*) from public.units u where u.item_id=i.id and u.branch_id=i.branch_id)::bigint quantity,'equipment'::text family
  from public.items i
  union all
  select 'matrix_model',m.id,m.branch_id,m.identity,
   case when m.sub_type='led_screen_units' or m.item_type='cable' then
    coalesce((select sum(case when m.sub_type='led_screen_units' then coalesce(r.qty,0) else coalesce(r.total_qty,0) end)
      from public.matrix_rows r where coalesce(r.item_id,r.model_id)=m.id and r.branch_id=m.branch_id),0)::bigint
   else greatest(0,coalesce(m.total_qty,0))::bigint end,
   case when m.sub_type='led_screen_units' then 'led_model' when m.item_type='unit' and m.quantity_only then 'equipment' else 'matrix_model:'||coalesce(m.item_type,'') end
  from model_keys m
  union all
  select 'matrix_row',r.id,r.branch_id,jsonb_build_array(m.identity,lower(btrim(coalesce(r.cabinet_model,''))),lower(regexp_replace(coalesce(r.size,''),'[[:space:]]','','g')),lower(regexp_replace(coalesce(r.cable_length,''),'[[:space:]]','','g')))::text,
   greatest(0,case when m.sub_type='led_screen_units' then coalesce(r.qty,0) else coalesce(r.total_qty,0) end)::bigint,'matrix_row'
  from public.matrix_rows r join model_keys m on m.id=coalesce(r.item_id,r.model_id) and m.branch_id=r.branch_id
  where m.item_type is distinct from 'rack'
 ), catalog as (
  select s.*,maps.root_id,count(*) filter(where s.quantity>0) over(partition by s.family,s.branch_id,s.identity) duplicates
  from stock s left join hems_branch_internal.record_map maps on maps.kind=s.kind and maps.record_id=s.id and maps.branch_id=s.branch_id
 ), totals as (
  select local.kind,local.id,local.quantity local_total,coalesce(peer.quantity,0) peer_total,
   (coalesce(peer.quantity,0)>0 or not exists(select 1 from catalog candidate where candidate.branch_id<>local.branch_id and candidate.family=local.family and candidate.identity=local.identity and candidate.quantity>0)) shared_verified
  from catalog local left join lateral (
   select p.quantity from catalog p where p.branch_id<>local.branch_id and
    ((p.kind=local.kind and local.root_id is not null and p.root_id=local.root_id) or
     (local.family=p.family and local.identity=p.identity and local.duplicates<=1 and p.duplicates<=1 and p.quantity>0 and
      not exists(select 1 from catalog linked where linked.kind=local.kind and linked.branch_id<>local.branch_id and local.root_id is not null and linked.root_id=local.root_id and linked.quantity>0)))
   order by (p.quantity>0) desc,(p.kind=local.kind and p.root_id=local.root_id) desc nulls last limit 1
  ) peer on true
  where local.branch_id=branch
 ) select jsonb_build_object('version',1,'branch',branch,'rows',coalesce(jsonb_agg(jsonb_build_object(
   'record_type',kind,'record_id',id,'local_total',local_total,'peer_total',peer_total,'total',local_total+peer_total,'shared_verified',shared_verified)), '[]'::jsonb)) into result from totals;
 return result;
end $$;
revoke all on function public.hems_inventory_company_totals() from public,anon;
grant execute on function public.hems_inventory_company_totals() to authenticated;
notify pgrst,'reload schema';
commit;
