const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('inventory-backed quantity-fixture statuses, baseline and photos on PostgreSQL',async t=>{const db=new PGlite();try{
  await db.exec(fs.readFileSync('tests/fixtures/branches-before.sql','utf8'));
  for(const [n,role,department]of [[3,'viewer',''],[4,'warehouse_manager',''],[5,'head','video'],[6,'head','lighting'],[7,'project_manager','']]){
    await db.query('insert into auth.users values($1)',[id(n)]);await db.query('insert into profiles(id,full_name,role,department) values($1,$2,$3,$4)',[id(n),n===3?'Tamer Oraby':'User '+n,role,department]);
  }
  await db.exec('create schema storage;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,service_role;grant all on storage.objects to authenticated,service_role;');
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles'])await db.exec(fs.readFileSync('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(n=>n.includes(needle)),'utf8'));
  await db.exec("update profiles set role='technical_director',branch_id='ksa' where id='"+id(3)+"';insert into categories(id,name,slug) values('"+id(90)+"','Lighting','lighting');insert into subcategories(id,category_id,name,slug,type) values('"+id(91)+"','"+id(90)+"','Lighting Fixtures','lighting-fixtures','lighting');");
  for(const [n,branch,qty,only]of [[101,'dubai',40,true],[102,'ksa',20,true],[103,'dubai',50,false]])await db.query("insert into matrix_models(id,name,category_id,subcategory_id,item_type,total_qty,maintenance_qty,quantity_only,branch_id) values($1,'PAR', $2,$3,'unit',$4,2,$5,$6)",[id(n),id(90),id(91),qty,only,branch]);
  const snapshot=async()=>{await db.exec('reset role');return(await db.query("select jsonb_build_object('models',(select jsonb_agg(to_jsonb(t) order by id) from matrix_models t),'rows',(select jsonb_agg(to_jsonb(t) order by id) from matrix_rows t),'units',(select jsonb_agg(to_jsonb(t) order by id) from units t),'lists',(select jsonb_agg(to_jsonb(t) order by id) from equipment_lists t)) data")).rows[0].data;};

 await db.exec(fs.readFileSync('supabase/quantity-fixture-reports.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/quantity-fixture-report-rows.sql','utf8'));
 const ctx=async(n,branch='dubai')=>db.exec(`reset role;set request.jwt.claim.sub='${id(n)}';set request.headers='{"x-hems-branch":"${branch}"}';set role authenticated;`);
 await ctx(1);await db.query('select hems_save_quantity_fixture_row($1,5,$2,$3,0,40)',[id(101),'faulty','Existing State']);
 const before=await snapshot();await db.exec(fs.readFileSync('supabase/quantity-fixture-stock-status.sql','utf8'));assert.deepEqual(await snapshot(),before);
 const get=async(model=101)=>(await db.query('select hems_prepare_quantity_fixture_report($1) data',[id(model)])).rows[0].data;
 const save=async(s,n,status,more={})=>{const row=s.rows.find(r=>r.row_no===n);return(await db.query('select hems_save_quantity_fixture_stock_row($1,$2,$3,$4,$5,$6,$7) data',[s.model_id,n,status,more.notes??row.notes,more.photos??row.photos,more.revision??row.revision,JSON.stringify(more.stock??s.stock)])).rows[0].data;};
 const denied=async(fn,pattern)=>{await db.exec('savepoint rejected');try{await assert.rejects(fn,pattern);}finally{await db.exec('rollback to rejected;release savepoint rejected');}};
 const scenario=async(name,fn)=>t.test(name,async()=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}});
 const photo=branch=>`https://example.supabase.co/storage/v1/object/public/equipment-photos/unit-reports/${branch}/thumbs/${id(700)}.webp`;
 await scenario('baseline gives one fixed report ID per fixture, preserves State, and matches existing Maintenance without stock changes',async()=>{
  await ctx(2);const s=await get();assert.equal(s.version,2);assert.equal(s.rows.length,40);assert.deepEqual(s.rows.map(r=>r.row_no),Array.from({length:40},(_,n)=>n+1));assert.equal(s.rows.filter(r=>r.stock_status==='maintenance').length,2);assert.equal(s.stock.maintenance,2);assert.equal(s.rows[4].notes,'Existing State');assert.equal(s.rows[4].condition,'faulty');assert.deepEqual(await snapshot(),before);
 });
 await scenario('Lighting Head changes Available / Maintenance atomically, keeps fixed IDs and saves photos and State',async()=>{
  await ctx(6);let s=await get();const unitsBefore=(await db.query('select count(*)::int n from units')).rows[0].n;
  s=await save(s,3,'maintenance',{notes:'Fan issue',photos:[photo('dubai')]});assert.equal(s.stock.maintenance,3);assert.equal(s.stock.available,37);assert.equal(s.stock.total,40);assert.equal(s.rows[2].stock_status,'maintenance');
  s=await save(s,3,'available');assert.equal(s.stock.maintenance,2);assert.equal(s.stock.available,38);assert.equal(s.rows[2].row_no,3);assert.equal(s.rows[2].notes,'Fan issue');assert.deepEqual(s.rows[2].photos,[photo('dubai')]);assert.equal((await db.query('select count(*)::int n from units')).rows[0].n,unitsBefore);
 });
 await scenario('Viewer, Warehouse, Video Head and PM read but cannot change stock; branch directors stay scoped',async()=>{
  for(const user of [2,4,5,7]){await ctx(user);const s=await get();await denied(()=>save(s,3,'maintenance'),/permission/);}
  await ctx(3,'ksa');let s=await get(102);s=await save(s,3,'maintenance');assert.equal(s.stock.maintenance,3);assert.equal(s.branch,'ksa');await denied(()=>get(101),/this branch/);
  await ctx(3,'dubai');const local=await get();await denied(()=>save(local,3,'maintenance'),/permission/);
  await ctx(1);await denied(()=>get(103),/quantity-only/);
 });
 await scenario('stock conflicts, stale revisions and repeated status retries never double count',async()=>{
  await ctx(1);const old=await get();let next=await save(old,3,'maintenance');await denied(()=>save(old,4,'maintenance'),/Inventory changed/);await denied(()=>save(old,3,'maintenance'),/Inventory changed/);
  const stale=structuredClone(next);stale.rows[2].revision--;await denied(()=>save(stale,3,'available'),/fixture changed/);
  next=await save(next,3,'maintenance',{notes:'State-only update'});assert.equal(next.stock.maintenance,3);assert.equal(next.stock.available,37);
 });
 await scenario('dispatched stock cannot be pulled into Maintenance',async()=>{
  await ctx(1);await db.exec('reset role');await db.query('update matrix_models set in_use_qty=38 where id=$1',[id(101)]);await ctx(6);const s=await get();assert.equal(s.stock.available,0);await denied(()=>save(s,3,'maintenance'),/available|dispatched|stock|capacity/i);
 });
 await scenario('pending reservations are preserved when a fixture is marked Maintenance',async()=>{
  await ctx(1);await db.exec('reset role');const list=(await db.query("insert into equipment_lists(list_type,status,setup_date,dismantling_date,created_by,created_by_name) values('local_event','draft',current_date,current_date,auth.uid(),'Admin') returning *")).rows[0];
  await db.query("insert into equipment_list_items(list_id,inventory_record_type,inventory_record_id,display_name,requested_quantity,metadata) values($1,'matrix_model',$2,'PAR',38,'{\"matrix_source\":\"generic\",\"item_type\":\"unit\"}')",[list.id,id(101)]);
  await db.query("update equipment_lists set status='pending',submitted_by=auth.uid(),submitted_at=now() where id=$1",[list.id]);
  await ctx(6);const s=await get();await denied(()=>save(s,3,'maintenance'),/available|reserved|capacity|stock/i);
 });
 await scenario('active repair quantities cannot be released from the report but their State can be edited',async()=>{
  await ctx(1);await db.exec('reset role');const list=(await db.query("insert into equipment_lists(list_type,status,repair_company,created_by,created_by_name) values('maintenance','active','Lab',auth.uid(),'Admin') returning *")).rows[0];
  const line=(await db.query("insert into equipment_list_items(list_id,inventory_record_type,inventory_record_id,display_name,requested_quantity,approved_quantity,metadata) values($1,'matrix_model',$2,'PAR',2,2,'{\"matrix_source\":\"generic\",\"category\":\"lighting\"}') returning id",[list.id,id(101)])).rows[0];
  await db.query("insert into maintenance_requests(list_id,list_item_id,inventory_record_type,inventory_record_id,display_name,quantity,department,source_reference,source_type,status) values($1,$2,'matrix_model',$3,'PAR',2,'lighting',$4,'maintenance','sent')",[list.id,line.id,id(101),list.reference]);
  await ctx(6);assert.equal((await db.query("select hems_open_repair_quantity('matrix_model',$1) n",[id(101)])).rows[0].n,2);let s=await get();await denied(()=>save(s,1,'available'),/Received, then Tested/);s=await save(s,1,'maintenance',{notes:'At repair company'});assert.equal(s.stock.maintenance,2);
 });
 await scenario('photo paths, payload limits and direct or anonymous writes are rejected',async()=>{
  await ctx(1);const s=await get();await denied(()=>save(s,3,'available',{photos:[photo('ksa')]}),/this branch/);await denied(()=>save(s,3,'available',{photos:['javascript:alert(1)']}),/this branch/);await denied(()=>save(s,3,'available',{photos:[photo('dubai'),photo('dubai'),photo('dubai'),photo('dubai')]}),/three photos/);await denied(()=>save(s,3,'available',{notes:'x'.repeat(4001)}),/valid fixture status/);
  await denied(()=>db.query("update quantity_fixture_report_rows set stock_status='maintenance'"),/permission denied/);await db.exec("reset role;set request.jwt.claim.sub='';set role anon");await denied(()=>get(),/permission denied/);await denied(()=>save(s,3,'maintenance'),/permission denied/);
 });
 await scenario('later quantity-based maintenance changes reconcile report statuses without deleting notes/photos',async()=>{
  await ctx(1);let s=await get();s=await save(s,3,'maintenance',{notes:'Preserve this State',photos:[photo('dubai')]});
  await db.exec('reset role');await db.query('update matrix_models set maintenance_qty=1 where id=$1',[id(101)]);await ctx(2);s=await get();assert.equal(s.rows.filter(r=>r.stock_status==='maintenance').length,1);assert.equal(s.stock.maintenance,1);assert.equal(s.rows[2].notes,'Preserve this State');assert.deepEqual(s.rows[2].photos,[photo('dubai')]);
 });
}finally{await db.close();}});
