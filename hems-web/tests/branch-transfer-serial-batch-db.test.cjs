const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('atomic incoming branch shipment serial receipt on PostgreSQL',async t=>{
 const db=new PGlite();try{
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/branches-before.sql'),'utf8'));
  await db.exec(`insert into auth.users values('${id(3)}'),('${id(4)}'),('${id(8)}');
   insert into public.profiles(id,full_name,role,department) values('${id(3)}','Tamer Oraby','viewer',null),('${id(4)}','UAE Warehouse','warehouse_manager',null),('${id(8)}','KSA Warehouse','warehouse_manager',null);
   create schema storage;grant usage on schema storage to authenticated,service_role;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
   alter table storage.objects enable row level security;grant all on storage.objects to authenticated,service_role;create policy base_storage_access on storage.objects for all to authenticated using(true) with check(true);`);
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles']){
   const filename=fs.readdirSync(root+'/supabase/migrations').find(n=>n.includes(needle));await db.exec(fs.readFileSync(root+'/supabase/migrations/'+filename,'utf8'));
  }
  await db.exec(`update public.profiles set branch_id='ksa' where id='${id(8)}'`);
  const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
  const snapshot=async()=> (await q(`select jsonb_build_object('units',(select jsonb_agg(to_jsonb(u) order by id) from public.units u),'lists',(select jsonb_agg(to_jsonb(l) order by id) from public.equipment_lists l),'items',(select jsonb_agg(to_jsonb(i) order by id) from public.equipment_list_items i),'ledger',(select jsonb_agg(to_jsonb(d) order by id) from hems_branch_internal.transfer_lines d),'activity',(select jsonb_agg(to_jsonb(a) order by id) from public.equipment_list_activity a)) as state`))[0].state;
  const initial=await snapshot();await db.exec(fs.readFileSync(root+'/supabase/branch-transfer-serial-batch.sql','utf8'));assert.deepEqual(await snapshot(),initial,'Installing definitions must not change inventory or receipts');
  async function ctx(actor,branch){await db.exec(`reset role;set local request.jwt.claim.sub='${id(actor)}';set local request.jwt.claims='{"sub":"${id(actor)}","role":"authenticated"}';set local request.headers='{"x-hems-branch":"${branch}"}';set local role authenticated;`);}
  async function owner(){await db.exec('reset role');}
  async function scenario(name,run){await t.test(name,async()=>{await db.exec('begin');try{await run();}finally{await db.exec('rollback');}});}
  async function reject(run,pattern){await db.exec('savepoint refused');try{await assert.rejects(run,pattern);}finally{await db.exec('rollback to refused');}}
  function payload(lines){return lines.map(i=>({id:i.id,approved:1,ok:0,maintenance:0,missing:0}));}
  async function receive(list,lines){return(await q('select public.hems_receive_branch_serial_batch($1,$2::jsonb) as result',[list.id,JSON.stringify(payload(lines))]))[0].result;}
  async function shipment({source='dubai',withMatrix=false}={}){
   const destination=source==='dubai'?'ksa':'dubai';await ctx(1,source);
   const models=[];for(const name of ['Synthetic fixture A','Synthetic fixture B'])models.push((await q(`insert into public.items(subcategory_id,name) values($1,$2) returning *`,[id(13),name]))[0]);
   const units=[];for(let n=0;n<4;n++)units.push((await q(`insert into public.units(item_id,unit_no,serial,status,notes,damage_photo_url) values($1,$2,$3,'available','Keep report notes','https://test.invalid/report.webp') returning *`,[models[n%2].id,n+100,'V33-'+crypto.randomUUID()]))[0]);
   await ctx(source==='dubai'?4:3,source);
   const list=(await q(`insert into public.equipment_lists(list_type,status,created_by,from_location_name,destination_name) values('transfer_out','draft',auth.uid(),$1,$2) returning *`,[source==='dubai'?'Dubai Warehouse':'KSA',destination==='ksa'?'KSA':'Dubai Warehouse']))[0];
   for(const unit of units)await q(`insert into public.equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,serial_number,requested_quantity,metadata) values($1,'unit',$2,$3,'Lighting fixture',$4,1,$5)`,[list.id,unit.id,unit.item_id,unit.serial,JSON.stringify({category:'lighting',subcategory:'lighting-fixtures',unit_no:unit.unit_no})]);
   if(withMatrix){const row=(await q("select * from public.matrix_rows where model_id is not null limit 1"))[0];await q(`insert into public.equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,requested_quantity,metadata) values($1,'matrix_row',$2,$3,'Other cabinet',2,$4)`,[list.id,row.id,row.model_id,JSON.stringify({matrix_source:'led',category:'led-screen',subcategory:'led-screen',cabinet_area_sqm:.25})]);}
   await q("update public.equipment_lists set status='pending',submitted_by=auth.uid(),submitted_at=now() where id=$1",[list.id]);
   const dispatched=(await q('select public.approve_and_dispatch_equipment_list($1) result',[list.id]))[0].result;
   await ctx(destination==='ksa'?3:4,destination);
   const incoming=(await q('select * from public.equipment_lists where id=$1',[dispatched.destination_list_id]))[0];
   const lines=await q("select * from public.equipment_list_items where list_id=$1 and inventory_record_type='unit' order by id",[incoming.id]);
   return{list,incoming,lines,units,source,destination};
  }
  await scenario('only the invoker wrapper is exposed; anonymous execution is denied',async()=>{
   const permissions=(await q(`select (select prosecdef from pg_proc where oid='public.hems_receive_branch_serial_batch(uuid,jsonb)'::regprocedure) as public_definer,(select prosecdef from pg_proc where oid='private.hems_receive_branch_serial_batch(uuid,jsonb)'::regprocedure) as private_definer,has_function_privilege('anon','public.hems_receive_branch_serial_batch(uuid,jsonb)','execute') as anon,has_function_privilege('authenticated','public.hems_receive_branch_serial_batch(uuid,jsonb)','execute') as authenticated`))[0];
   assert.deepEqual(permissions,{public_definer:false,private_definer:true,anon:false,authenticated:true});
  });
  await scenario('Tamer receives every selected fixture across multiple models into KSA, retaining original IDs, serials and reports',async()=>{
   const s=await shipment();const result=await receive(s.incoming,s.lines);assert.equal(result.received,4);assert.equal(result.list_status,'closed');assert.equal((await q('select public.hems_current_branch() branch'))[0].branch,'ksa');
   const units=await q('select * from public.units where id=any($1::uuid[])',[s.units.map(u=>u.id)]);assert.equal(units.length,4);
   for(const before of s.units){const after=units.find(u=>u.id===before.id);assert.equal(after.serial,before.serial);assert.equal(after.unit_no,before.unit_no);assert.equal(after.notes,before.notes);assert.equal(after.damage_photo_url,before.damage_photo_url);assert.equal(after.branch_id,'ksa');assert.equal(after.status,'available');assert.notEqual(after.item_id,before.item_id);}
   await ctx(4,'dubai');assert.equal((await q('select count(*)::int n from public.units where id=any($1::uuid[])',[s.units.map(u=>u.id)]))[0].n,0);assert.equal((await q('select status from public.equipment_lists where id=$1',[s.list.id]))[0].status,'closed');
  });
  await scenario('partial fixture receipt and other equipment keep the shipment open without receiving unselected stock',async()=>{
   const s=await shipment({withMatrix:true});assert.equal((await receive(s.incoming,s.lines.slice(0,2))).list_status,'partially_returned');assert.equal((await q('select count(*)::int n from public.units where id=any($1::uuid[])',[s.units.map(u=>u.id)]))[0].n,2);
   const result=await receive(s.incoming,s.lines.slice(2));assert.equal(result.received,2);assert.equal(result.list_status,'partially_returned');const matrix=(await q("select * from public.equipment_list_items where list_id=$1 and inventory_record_type='matrix_row'",[s.incoming.id]))[0];assert.equal(matrix.returned_ok_quantity,0);await ctx(4,'dubai');assert.equal((await q('select status from public.equipment_lists where id=$1',[s.list.id]))[0].status,'active');
  });
  await scenario('viewer, UAE Warehouse in KSA and source branch cannot receive the destination shipment',async()=>{
   const s=await shipment();for(const [actor,branch]of [[2,'ksa'],[4,'ksa'],[4,'dubai'],[3,'dubai']]){await ctx(actor,branch);await reject(()=>receive(s.incoming,s.lines));}
   await ctx(8,'ksa');assert.equal((await receive(s.incoming,s.lines)).received,4);
  });
  await scenario('duplicate, foreign, stale snapshot and oversized requests change nothing',async()=>{
   const s=await shipment();await owner();const before=await snapshot();await ctx(3,'ksa');
   await reject(()=>receive(s.incoming,[s.lines[0],s.lines[0]]),/once/);
   await reject(()=>receive(s.incoming,[s.lines[0],{...s.lines[1],id:crypto.randomUUID()}]),/no longer/);
   const stale=payload(s.lines);stale[1].ok=1;await reject(()=>q('select public.hems_receive_branch_serial_batch($1,$2)',[s.incoming.id,JSON.stringify(stale)]),/changed/);
   await reject(()=>q('select public.hems_receive_branch_serial_batch($1,$2)',[s.incoming.id,JSON.stringify(Array.from({length:1001},()=>payload(s.lines)[0]))]),/1000/);
   await owner();assert.deepEqual(await snapshot(),before);
  });
  await scenario('already received selection aborts the complete request and cannot receive another fixture twice',async()=>{
   const s=await shipment();await receive(s.incoming,[s.lines[0]]);await owner();const before=await snapshot();await ctx(3,'ksa');await reject(()=>receive(s.incoming,s.lines.slice(0,2)),/already received|changed/);await owner();assert.deepEqual(await snapshot(),before);
  });
  await scenario('a late single-unit failure rolls back every selected unit, both list states, ledger and audit records',async()=>{
   const s=await shipment(),bad=s.lines.at(-1).inventory_record_id;await owner();
   await db.exec(`create function public.v33_fail_receipt() returns trigger language plpgsql as $$ begin if new.id='${bad}'::uuid and new.branch_id='ksa' then raise exception 'Synthetic last fixture failure';end if;return new;end $$;create trigger v33_fail_receipt before update of branch_id on public.units for each row execute function public.v33_fail_receipt();`);
   const before=await snapshot();await ctx(3,'ksa');await reject(()=>receive(s.incoming,s.lines),/Synthetic last fixture failure/);await owner();assert.deepEqual(await snapshot(),before);
  });
  await scenario('KSA to UAE batch receipts use the same original unit identities',async()=>{
   const s=await shipment({source:'ksa'});assert.equal((await receive(s.incoming,s.lines)).received,4);const units=await q('select * from public.units where id=any($1::uuid[])',[s.units.map(u=>u.id)]);assert.equal(units.length,4);assert.ok(units.every(u=>u.branch_id==='dubai'&&u.status==='available'));
  });
 }finally{await db.close();}
});
