const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const migration=()=>fs.readFileSync(path.join(root,'supabase/migrations',fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.endsWith('_maintenance_partial_receipts.sql'))),'utf8');

test('partial maintenance receipts and persistent testing tasks on real PostgreSQL',async t=>{
 const db=new PGlite();try{
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/branches-before.sql'),'utf8'));
  for(const [n,name,role,department]of [[3,'Tamer Oraby','viewer','video'],[4,'Warehouse UAE','warehouse_manager',''],[5,'Video Head','head','video'],[6,'Lighting Head','head','lighting'],[7,'PM','project_manager',''],[8,'KSA Head','head','video'],[9,'Warehouse KSA','warehouse_manager',''],[10,'Other Admin','admin',''],[11,'Viewer','viewer','video']]){
   await db.query('insert into auth.users values($1)',[id(n)]);await db.query('insert into profiles(id,full_name,role,department) values($1,$2,$3,$4)',[id(n),name,role,department]);
  }
  await db.exec('create schema storage;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,service_role;grant all on storage.objects to authenticated,service_role;');
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles']){
   const name=fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.includes(needle));await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8'));
  }
  await db.query("update profiles set branch_id='ksa' where id=any($1::uuid[])",[[id(8),id(9)]]);
  const unchangedNames=['public.receive_maintenance_list_item(uuid)','public.test_maintenance_list_item(uuid)','public.approve_and_dispatch_equipment_list(uuid)'];
  const routineSnapshot=async()=> (await db.query('select pg_get_functiondef(name::regprocedure) definition from unnest($1::text[]) name',[unchangedNames])).rows;
  const originalRoutines=await routineSnapshot();await db.exec(migration());assert.deepEqual(await routineSnapshot(),originalRoutines);
  const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
  async function ctx(actor=1,branch='dubai'){
   await db.exec(`reset role;set local request.jwt.claim.sub='${id(actor)}';set local request.jwt.claims='{"sub":"${id(actor)}","role":"authenticated"}';set local request.headers='{"x-hems-branch":"${branch}"}';set local role authenticated;`);
  }
  async function rejected(sql,args=[],pattern){await db.exec('savepoint rejected');try{await assert.rejects(q(sql,args),pattern);}finally{await db.exec('rollback to rejected');}}
  async function scenario(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}});}
  async function seed(branch='ksa',qty=10,type='matrix_row'){
   await ctx(1,branch);
   const stock=(await q(`select r.* from matrix_rows r join matrix_models m on m.id=r.model_id where m.name like '%FL 2.6%'`))[0];
   const list=(await q("insert into equipment_lists(list_type,status,repair_company,maintenance_sent_date,created_by,created_by_name) values('maintenance','draft','Repair Lab','2026-12-24',auth.uid(),'Admin') returning *"))[0];
   let record=stock,metadata={matrix_source:'led',category:'led-screen',subcategory:'led-screen'};
   if(type==='matrix_model'){record=(await q("insert into matrix_models(name,item_type,total_qty,maintenance_qty,category_id,subcategory_id) select 'Model repair','item',30,0,category_id,id from subcategories limit 1 returning *"))[0];metadata={category:'video',subcategory:'video'};}
   if(type==='generic'){const model=(await q("insert into matrix_models(name,item_type,total_qty,category_id,subcategory_id) select 'Cable repair','cable',0,category_id,id from subcategories limit 1 returning *"))[0];record=(await q("insert into matrix_rows(item_id,model_id,item_type,cable_length,total_qty,qty,maintenance_qty) values($1,$1,'cable','5m',30,0,0) returning *",[model.id]))[0];metadata={matrix_source:'generic',category:'video',subcategory:'cable'};type='matrix_row';}
   if(type==='unit'){record=(await q('select * from units limit 1'))[0];metadata={category:'lighting',subcategory:'fixtures'};qty=1;}
   await q("insert into equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,serial_number,requested_quantity,metadata) values($1,$2,$3,$4,'Repair equipment',$5,$6,$7)",[list.id,type,record.id,type==='unit'?record.item_id:type==='matrix_row'?(record.item_id||record.model_id):null,type==='unit'?record.serial:null,qty,JSON.stringify(metadata)]);
   await q("update equipment_lists set status='pending',submitted_by=auth.uid(),submitted_at=now() where id=$1",[list.id]);await q('select approve_and_dispatch_equipment_list($1)',[list.id]);
   const request=(await q("select * from maintenance_requests where list_id=$1 and source_type='maintenance'",[list.id]))[0];
   return{list,request,record,type,branch};
  }
  const receive=async(s,n,expected=0,tested=0,nonce=800)=>(await q('select public.hems_receive_maintenance_quantity($1,$2,$3,$4,$5) result',[s.request.id,n,expected,tested,id(nonce)]))[0].result;
  const row=async s=>(await q(`select * from ${s.type==='unit'?'units':s.type==='matrix_model'?'matrix_models':'matrix_rows'} where id=$1`,[s.record.id]))[0];
  const request=async s=>(await q('select * from maintenance_requests where id=$1',[s.request.id]))[0];
  const tested=async s=>{const r=await request(s);return q('select hems_test_received_maintenance($1,$2,$3)',[s.request.id,r.received_quantity,r.tested_quantity]);};
  const tasks=async()=>(await q('select hems_action_notifications() result'))[0].result.filter(task=>task.kind==='testing');

  await scenario('Received accepts several batches before Testing, keeps stock unavailable, and records only the chosen quantities',async()=>{
   const s=await seed();const before=await row(s);await ctx(9,'ksa');
   const first=await receive(s,3);assert.equal(first.outstanding_quantity,7);assert.equal(first.received_quantity,3);
   assert.deepEqual(await row(s),before,'physical receipt does not release inventory');
   await receive(s,2,3,0,801);assert.equal((await request(s)).received_quantity,5);
   const status=(await q('select hems_repair_status() result'))[0].result.filter(r=>r.id===s.request.id);
   assert.deepEqual(Object.fromEntries(status.map(r=>[r.phase,r.quantity])),{received:5,sent:5});
   await ctx(8,'ksa');assert.match((await tasks())[0].message,/5 pcs waiting/);await tested(s);
   assert.equal((await request(s)).status,'sent');assert.equal((await request(s)).tested_quantity,5);assert.equal((await tasks()).length,0);
   assert.equal((await q('select status from equipment_lists where id=$1',[s.list.id]))[0].status,'active');
   await ctx(9,'ksa');await receive(s,5,5,5,802);await ctx(8,'ksa');assert.equal((await tasks()).length,1);await tested(s);
   assert.equal((await request(s)).status,'resolved');assert.equal((await q('select status from equipment_lists where id=$1',[s.list.id]))[0].status,'closed');
   assert.equal((await tasks()).length,0);assert.equal((await row(s)).maintenance_qty,0);assert.equal((await row(s)).available_qty,120);
   assert.deepEqual((await q("select (details->>'quantity')::int quantity from equipment_list_activity where list_id=$1 and action='maintenance_received' order by created_at,id",[s.list.id])).map(r=>r.quantity).sort((a,b)=>a-b),[2,3,5]);
  });
  await scenario('receipt retries remain idempotent even after testing or list closure; changed actors and payloads cannot reuse them',async()=>{
   const s=await seed('ksa',2);const saved=await receive(s,2);assert.deepEqual(await receive(s,2),saved);
   await tested(s);assert.deepEqual(await receive(s,2),saved);
   assert.equal((await q('select count(*)::int n from equipment_list_activity where list_id=$1 and action=\'maintenance_received\'',[s.list.id]))[0].n,1);
   await rejected('select hems_receive_maintenance_quantity($1,1,0,0,$2)',[s.request.id,id(800)]);
   await ctx(3,'ksa');await rejected('select hems_receive_maintenance_quantity($1,2,0,0,$2)',[s.request.id,id(800)]);
  });
  await scenario('stale counters, over-receipts and invalid quantities never create a second receipt',async()=>{
   const s=await seed();await receive(s,3);await rejected('select hems_receive_maintenance_quantity($1,2,0,0,$2)',[s.request.id,id(801)],/changed/);
   for(const amount of [0,-1,8])await rejected('select hems_receive_maintenance_quantity($1,$2,3,0,$3)',[s.request.id,amount,id(802)]);
   await tested(s);await rejected('select hems_receive_maintenance_quantity($1,1,3,0,$2)',[s.request.id,id(803)],/changed/);
   assert.equal((await request(s)).received_quantity,3);assert.equal((await request(s)).tested_quantity,3);
  });
  await scenario('branch roles and departments restrict receipt and testing tasks, including Technical Director receiving their own batch',async()=>{
   const s=await seed();await ctx(4,'ksa');await rejected('select hems_receive_maintenance_quantity($1,1,0,0,$2)',[s.request.id,id(800)]);
   for(const actor of [5,7,11]){await ctx(actor,'dubai');await rejected('select hems_receive_maintenance_quantity($1,1,0,0,$2)',[s.request.id,id(800)]);}
   await ctx(1,'dubai');await rejected('select hems_receive_maintenance_quantity($1,1,0,0,$2)',[s.request.id,id(800)]);
   await ctx(3,'ksa');await receive(s,2);assert.equal((await tasks()).length,1,'Technical Director sees a testing task even if they received it');
   await ctx(8,'ksa');assert.equal((await tasks()).length,1);
   await ctx(5,'dubai');assert.equal((await tasks()).length,0);
   await ctx(6,'ksa');assert.equal((await tasks()).length,0);
   await ctx(9,'ksa');assert.equal((await tasks()).length,0);
   await rejected('select * from hems_branch_internal.maintenance_receipts');
   await db.exec("reset role;set local request.jwt.claim.sub='';set local request.jwt.claims='{}';set local role anon");
   await rejected('select hems_receive_maintenance_quantity($1,1,2,0,$2)',[s.request.id,id(801)]);
  });
  await scenario('a later received batch cannot be silently included in an older Tested confirmation or retry',async()=>{
   const s=await seed();await ctx(9,'ksa');await receive(s,3);await receive(s,2,3,0,801);
   await ctx(8,'ksa');await rejected('select hems_test_received_maintenance($1,3,0)',[s.request.id],/changed/);assert.equal((await request(s)).tested_quantity,0);
   await q('select hems_test_received_maintenance($1,5,0)',[s.request.id]);assert.equal((await request(s)).tested_quantity,5);
   await ctx(9,'ksa');await receive(s,2,5,5,802);await ctx(8,'ksa');await q('select hems_test_received_maintenance($1,5,0)',[s.request.id]);
   assert.equal((await request(s)).tested_quantity,5);assert.match((await tasks())[0].message,/2 pcs waiting/);
  });
  await scenario('serialized equipment stays in Maintenance until Tested, and legacy Receive remains compatible',async()=>{
   const s=await seed('ksa',1,'unit');const before=await row(s);await receive(s,1);assert.deepEqual(await row(s),before);
   await tested(s);assert.equal((await row(s)).status,'available');
   const other=await seed('ksa',4);await receive(other,1,0,0,801);await q('select receive_maintenance_list_item($1)',[other.request.id]);assert.equal((await request(other)).received_quantity,4);await tested(other);assert.equal((await request(other)).status,'resolved');
  });
  await scenario('matrix models and generic cable rows release only tested batch quantities',async()=>{
   for(const type of ['matrix_model','generic']){
    const s=await seed('ksa',4,type);const before=await row(s);await receive(s,1,0,0,type==='matrix_model'?800:801);assert.deepEqual(await row(s),before);
    await tested(s);assert.equal((await row(s)).maintenance_qty,3);assert.equal((await request(s)).status,'sent');
   }
  });
  await scenario('LED old-maintenance and fresh Available portions are consumed across batches without repairing a later independent issue',async()=>{
   await ctx(1,'ksa');const model=(await q("select id from matrix_models where name like '%FL 2.6%'"))[0];
   const record=(await q("insert into matrix_rows(model_id,cabinet_model,size,qty,available_qty) values($1,'Batch test','500x500',20,20) returning *",[model.id]))[0];
   const log=(await q("insert into led_maintenance_logs(matrix_row_id,qty,problem_type) values($1,5,'dead_pixels') returning *",[record.id]))[0];
   const list=(await q("insert into equipment_lists(list_type,status,repair_company,created_by) values('maintenance','draft','Repair Lab',auth.uid()) returning *"))[0];
   await q("insert into equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,requested_quantity,metadata) values($1,'matrix_row',$2,$3,'LED batch test',10,$4)",[list.id,record.id,model.id,JSON.stringify({matrix_source:'led',category:'led-screen',subcategory:'led-screen'})]);
   await q("update equipment_lists set status='pending' where id=$1",[list.id]);await q('select approve_and_dispatch_equipment_list($1)',[list.id]);
   const s={list,record,type:'matrix_row',request:(await q('select * from maintenance_requests where list_id=$1',[list.id]))[0]};
   assert.equal(s.request.metadata.maintenance_available_v1.from_maintenance,5);
   await db.exec("reset role;select set_config('hems.led_summary_save','on',true)");
   const report=(await q("insert into led_event_reports(matrix_row_id,list_reference,list_type,event_name,event_quantity,testing_date,created_by,created_by_name,stock_mode,faulty_cabinets) values($1,'TEST-REPORT','warehouse_inspection','Independent report',20,'2026-12-24',auth.uid(),'Admin','panel_summary',2) returning *",[record.id]))[0];
   const independent=(await q("insert into led_maintenance_logs(matrix_row_id,qty,problem_type,event_report_id,is_report_summary) values($1,2,'power',$2,true) returning *",[record.id,report.id]))[0];
   assert.ok(independent.prior_external_repair_ids.includes(s.request.id));
   await db.exec("select set_config('hems.led_summary_save','off',true)");await ctx(1,'ksa');
   await receive(s,3);await tested(s);assert.equal((await q('select stock_quantity from led_maintenance_logs where id=$1',[log.id]))[0].stock_quantity,2);
   await receive(s,2,3,3,801);await tested(s);await receive(s,5,5,5,802);await tested(s);
   assert.equal((await q('select stock_quantity from led_maintenance_logs where id=$1',[independent.id]))[0].stock_quantity,2);
   assert.equal((await row(s)).maintenance_qty,2);assert.equal((await row(s)).available_qty,18);
  });
  await scenario('public endpoints are invoker-only, private receipts cannot be written, and installation is DDL-only',async()=>{
   await ctx(1);await rejected('insert into hems_branch_internal.maintenance_receipts default values');
   const flags=await q("select proname,prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname in ('hems_receive_maintenance_quantity','hems_repair_status','hems_action_notifications')");assert.ok(flags.every(r=>!r.prosecdef));
   assert.doesNotMatch(migration(),/^\s*(?:update|delete from|insert into)\s+(?:public\.)?(?:units|matrix_rows|matrix_models|maintenance_requests)\b/im);
  });
 }finally{await db.close();}
});
