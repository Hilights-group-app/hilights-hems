const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('assistant stock, quotas and existing write workflows on PostgreSQL',async t=>{
 const db=new PGlite();try{
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/branches-before.sql'),'utf8'));
  await db.exec("insert into auth.users values('"+id(3)+"');insert into public.profiles(id,full_name,role) values('"+id(3)+"','Tamer Oraby','viewer');");
  await db.exec("create schema storage;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,service_role;grant all on storage.objects to authenticated,service_role;");
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles']){const name=fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.includes(needle));await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8'));}
  await db.exec(fs.readFileSync(path.join(root,'supabase/assistant-chat.sql'),'utf8'));
  const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
  async function ctx(actor,branch='dubai'){await db.exec("reset role;set local request.jwt.claim.sub='"+id(actor)+"';set local request.headers='{\"x-hems-branch\":\""+branch+"\"}';set local role authenticated;");}
  async function denied(sql,args=[]){await db.exec('savepoint rejected');try{await assert.rejects(q(sql,args));}finally{await db.exec('rollback to rejected');}}
  async function scenario(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}});}
  await scenario('anonymous calls and direct access to quota rows are denied',async()=>{
   await db.exec("set local request.jwt.claim.sub='';set local role anon");await denied('select public.hems_assistant_stock(null,null)');await denied('select public.hems_assistant_take_quota()');
   await ctx(2);await denied('select * from hems_branch_internal.assistant_usage');
  });
  await scenario('availability is scoped to the selected branch and validates requested periods',async()=>{
   const groups=[];
   for(const branch of ['dubai','ksa']){await ctx(2,branch);const state=(await q("select public.hems_assistant_stock('2027-01-01','2027-01-03') result"))[0].result;
    assert.equal(state.branch,branch);assert.equal(state.version,1);assert.ok(state.rows.length>0);
    groups.push(new Set(state.rows.map(r=>r.record_id)));
    await denied("select public.hems_assistant_stock('2027-01-01',null)");await denied("select public.hems_assistant_stock('2027-01-03','2027-01-01')");await denied("select public.hems_assistant_stock('2027-01-01','2029-01-01')");
   }
   assert.ok([...groups[0]].every(record=>!groups[1].has(record)));
  });
  await scenario('Pending reservations reduce assistant availability only for overlapping dates',async()=>{
   await ctx(1);const row=(await q("select r.* from matrix_rows r join matrix_models m on m.id=r.model_id where m.name like '%FL 2.6%'"))[0];
   const stock=async()=>((await q("select public.hems_assistant_stock('2027-01-01','2027-01-03') result"))[0].result.rows.find(r=>r.record_type==='matrix_row'&&r.record_id===row.id)).available;
   const before=await stock();
   const l=(await q("insert into equipment_lists(list_type,status,created_by,client_company,pickup_date,return_date) values('dry_hire','draft',auth.uid(),'Reserved client','2027-01-01','2027-01-03') returning id"))[0];
   await q("insert into equipment_list_items(list_id,inventory_record_type,inventory_record_id,parent_record_id,display_name,requested_quantity,metadata) values($1,'matrix_row',$2,$3,'LED',12,$4)",[l.id,row.id,row.model_id,JSON.stringify({category:'video',subcategory:'led-screen',matrix_source:'led',model_id:row.model_id})]);
   await q("update equipment_lists set status='pending',submitted_by=auth.uid(),submitted_at=now() where id=$1",[l.id]);
   assert.equal(await stock(),before-12);
  });
  await scenario('ten questions per day are enforced per user across branches and rejection does not increment usage',async()=>{
   await ctx(2);for(let i=0;i<10;i++)await q('select public.hems_assistant_take_quota()');await denied('select public.hems_assistant_take_quota()');
   await ctx(2,'ksa');await denied('select public.hems_assistant_take_quota()');
   await db.exec('reset role');assert.equal((await q('select requests from hems_branch_internal.assistant_usage where user_id=$1',[id(2)]))[0].requests,10);
   await ctx(1);await q('select public.hems_assistant_take_quota()');
   await db.exec('reset role');assert.equal((await q('select requests from hems_branch_internal.assistant_usage where user_id=$1',[id(1)]))[0].requests,1);
   await db.exec("update hems_branch_internal.assistant_usage set requests=9,minute_start=now()-interval '2 minutes',minute_requests=1 where user_id='"+id(2)+"'");
   await ctx(2);await q('select public.hems_assistant_take_quota()');await denied('select public.hems_assistant_take_quota()');
  });
  await scenario('the daily allowance resets on a new UTC day and the minute guard remains enforced',async()=>{
   await ctx(2);await q('select public.hems_assistant_take_quota()');
   await db.exec("reset role;update hems_branch_internal.assistant_usage set usage_day=(now() at time zone 'UTC')::date-1,requests=10,minute_start=now()-interval '2 minutes',minute_requests=10 where user_id='"+id(2)+"'");
   await ctx(2);await q('select public.hems_assistant_take_quota()');
   await db.exec('reset role');const row=(await q('select * from hems_branch_internal.assistant_usage where user_id=$1',[id(2)]))[0];assert.equal(row.requests,1);assert.equal(row.minute_requests,1);
   await db.exec("update hems_branch_internal.assistant_usage set requests=1,minute_requests=12 where user_id='"+id(2)+"'");
   await ctx(2);await denied('select public.hems_assistant_take_quota()');
  });
  await scenario('Viewer can create an atomic draft and replay it without duplicates or stock changes',async()=>{
   await ctx(2);const row=(await q("select r.* from matrix_rows r join matrix_models m on m.id=r.model_id where m.name like '%FL 2.6%'"))[0],listId=id(900);
   const args=[listId,listId,null,JSON.stringify([]),JSON.stringify({list_type:'local_event',event_name:'Assistant test',venue:'Venue',setup_date:'2027-01-01',dismantling_date:'2027-01-03'}),JSON.stringify([{id:id(901),inventory_record_type:'matrix_row',inventory_record_id:row.id,parent_record_id:row.model_id,display_name:'LED',requested_quantity:5,metadata:{category:'video',subcategory:'led-screen',matrix_source:'led',model_id:row.model_id}}])];
   const run=async()=> (await q('select public.hems_sync_offline_draft($1,$2,$3,$4,$5,$6) result',args))[0].result;
   const result=await run();assert.equal(result.list.status,'draft');assert.equal(result.items[0].approved_quantity,0);
   await run();assert.equal((await q('select count(*)::int n from equipment_lists where id=$1',[listId]))[0].n,1);
   assert.deepEqual((await q('select * from matrix_rows where id=$1',[row.id]))[0],row);
   const bad=[id(902),id(902),null,'[]',args[4],JSON.stringify([{...JSON.parse(args[5])[0],id:id(903),inventory_record_id:id(9999)}])];
   await denied('select public.hems_sync_offline_draft($1,$2,$3,$4,$5,$6)',bad);
   assert.equal((await q('select count(*)::int n from equipment_lists where id=$1',[id(902)]))[0].n,0);
  });
 }finally{await db.close();}
});
