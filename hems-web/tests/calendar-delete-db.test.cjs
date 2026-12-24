const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const migration=()=>fs.readFileSync(path.join(root,'supabase/migrations',fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.endsWith('_calendar_event_delete.sql'))),'utf8');

test('calendar deletion on PostgreSQL preserves lists and stock, checks roles/branch/revision and supports receipt retries',async t=>{
 const db=new PGlite();try{
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/branches-before.sql'),'utf8'));
  for(const [n,name,role]of [[3,'Tamer Oraby','viewer'],[4,'Warehouse','warehouse_manager'],[5,'Head','head'],[7,'PM UAE','project_manager'],[8,'PM KSA','project_manager']]){
   await db.query('insert into auth.users values($1)',[id(n)]);await db.query('insert into profiles(id,full_name,role) values($1,$2,$3)',[id(n),name,role]);
  }
  await db.exec('create schema storage;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,service_role;grant all on storage.objects to authenticated,service_role;');
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles']){
   const name=fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.includes(needle));await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8'));
  }
  await db.query("update profiles set branch_id='ksa' where id=$1",[id(8)]);
  await db.exec(migration());
  const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
  async function ctx(actor,branch='dubai'){
   await db.exec("reset role;set local request.jwt.claim.sub='"+id(actor)+"';set local request.jwt.claims='{\"sub\":\""+id(actor)+"\",\"role\":\"authenticated\"}';set local request.headers='{\"x-hems-branch\":\""+branch+"\"}';set local role authenticated;");
  }
  async function denied(sql,args=[]){await db.exec('savepoint denied');try{await assert.rejects(q(sql,args));}finally{await db.exec('rollback to denied');}}
  async function scenario(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}});}
  async function seed(n=700,branch='dubai'){
   await ctx(1,branch);await db.exec('reset role');
   await q("insert into public.hems_calendar_events(id,title,venue,start_date,end_date,note,created_by,created_by_name,event_type,schedule_mode,schedule_revision) values($1,'Calendar test','Venue','2026-12-24','2026-12-26','Keep history',auth.uid(),'Admin','local_event','daily',4)",[id(n)]);
   await q("insert into public.hems_calendar_event_days(event_id,phase,event_date,start_time) values($1,'show','2026-12-25','18:00')",[id(n)]);await ctx(1,branch);return id(n);
  }
  const run=async(event,nonce=id(800),revision=4)=>(await q('select public.hems_delete_calendar_event($1,$2,$3) result',[event,revision,nonce]))[0].result;
  const snapshotSql="select jsonb_build_object('lists',(select jsonb_agg(to_jsonb(l) order by id) from equipment_lists l),'lines',(select jsonb_agg(to_jsonb(i) order by id) from equipment_list_items i),'items',(select jsonb_agg(to_jsonb(i) order by id) from items i),'units',(select jsonb_agg(to_jsonb(u) order by id) from units u),'models',(select jsonb_agg(to_jsonb(m) order by id) from matrix_models m),'rows',(select jsonb_agg(to_jsonb(r) order by id) from matrix_rows r)) state";
  await scenario('a linked event disappears from both read paths while its original rows, links and all inventory remain identical',async()=>{
   const event=await seed();
   await q("insert into equipment_lists(list_type,status,created_by,event_name,venue,setup_date,dismantling_date,calendar_event_id) values('local_event','draft',auth.uid(),'Linked list','Venue','2026-12-24','2026-12-26',$1)",[event]);
   await db.exec('reset role');const before=(await q(snapshotSql))[0].state,original=(await q('select to_jsonb(e) event from hems_calendar_events e where id=$1',[event]))[0].event;
   await ctx(7);const result=await run(event);assert.deepEqual(result,{deleted:true,event_id:event,request_id:id(800),branch:'dubai'});
   assert.equal((await q('select * from public.hems_calendar_events where id=$1',[event])).length,0);
   assert.equal((await q('select * from hems_branch_internal.hems_calendar_events where id=$1',[event])).length,0);
   assert.equal((await q('select public.hems_calendar_event_schedule($1) state',[event]))[0].state,null);
   assert.equal((await q('select public.hems_can_edit_calendar_event($1) allowed',[event]))[0].allowed,false);
   await denied("select public.hems_save_calendar_event_schedule($1,4,$2,'local_event',$3)",[event,id(899),JSON.stringify([{phase:'show',date:'2026-12-25',start_time:null,end_time:null,end_next_day:false}])]);
   await db.exec('reset role');assert.deepEqual((await q(snapshotSql))[0].state,before);
   assert.deepEqual((await q('select to_jsonb(e) event from hems_calendar_events e where id=$1',[event]))[0].event,original);
   assert.equal((await q('select count(*)::int n from hems_calendar_event_days where event_id=$1',[event]))[0].n,1);
  });
  await scenario('Viewer, Head, Warehouse and Technical Director cannot delete or insert deletion receipts directly',async()=>{
   const event=await seed();
   for(const actor of [2,3,4,5]){await ctx(actor);await denied('select public.hems_delete_calendar_event($1,4,$2)',[event,id(800)]);}
   await ctx(1);await denied('insert into hems_branch_internal.calendar_event_deletions(event_id,branch_id,request_id,expected_revision,actor_id) values($1,\'dubai\',$2,4,auth.uid())',[event,id(800)]);
   await db.exec("reset role;set local request.jwt.claim.sub='';set local request.jwt.claims='{}';set local role anon");
   await denied('select public.hems_delete_calendar_event($1,4,$2)',[event,id(800)]);
   await denied('select hems_branch_internal.delete_calendar_event($1,4,$2)',[event,id(800)]);
  });
  await scenario('Admin can act in either branch; Project Manager stays within their home branch and the chosen event branch',async()=>{
   const uae=await seed(700),ksa=await seed(701,'ksa');
   await ctx(1,'ksa');await denied('select public.hems_delete_calendar_event($1,4,$2)',[uae,id(800)]);
   await ctx(7,'ksa');await denied('select public.hems_delete_calendar_event($1,4,$2)',[ksa,id(800)]);
   await ctx(8,'ksa');await run(ksa);assert.equal((await q('select count(*)::int n from hems_branch_internal.calendar_event_deletions'))[0].n,1);
   await ctx(8,'dubai');await denied('select public.hems_delete_calendar_event($1,4,$2)',[uae,id(801)]);
   await ctx(1,'dubai');await run(uae,id(801));
   await ctx(1,'ksa');assert.equal((await q('select count(*)::int n from hems_branch_internal.calendar_event_deletions'))[0].n,1);
  });
  await scenario('a changed event version, reused nonce or another actor cannot authorize a different deletion',async()=>{
   const first=await seed(700),second=await seed(701);
   await denied('select public.hems_delete_calendar_event($1,3,$2)',[first,id(800)]);
   await run(first);assert.deepEqual(await run(first),{deleted:true,event_id:first,request_id:id(800),branch:'dubai'});
   assert.equal((await q('select count(*)::int n from hems_branch_internal.calendar_event_deletions'))[0].n,1);
   await denied('select public.hems_delete_calendar_event($1,4,$2)',[second,id(800)]);
   await denied('select public.hems_delete_calendar_event($1,4,$2)',[first,id(801)]);
   await ctx(7);await denied('select public.hems_delete_calendar_event($1,4,$2)',[first,id(800)]);
   assert.equal((await q('select id from hems_calendar_events where id=$1',[second])).length,1);
  });
  await scenario('normal calendar Create and Save still work through their existing RPCs after a deletion',async()=>{
   const old=await seed();await ctx(7);await run(old);
   const days=JSON.stringify([{phase:'show',date:'2026-12-25',start_time:null,end_time:null,end_next_day:false}]);
   const created=(await q("select public.hems_create_calendar_event_details(p_request_id=>$1,p_title=>'New calendar event',p_venue=>'Venue',p_note=>'',p_event_type=>'local_event',p_days=>$2,p_client_name=>'Client',p_location_url=>'') result",[id(950),days]))[0].result;
   assert.equal(created.event.id,id(950));assert.equal(created.event.schedule_revision,0);
   const saved=(await q("select public.hems_save_calendar_event_full_details(p_event_id=>$1,p_expected_revision=>0,p_request_id=>$2,p_event_type=>'local_event',p_days=>$3,p_client_name=>'Client',p_venue=>'Venue',p_location_url=>'',p_title=>'Updated title',p_note=>'Note') result",[id(950),id(951),days]))[0].result;
   assert.equal(saved.event.title,'Updated title');assert.equal(saved.event.schedule_revision,1);
   assert.equal((await q('select count(*)::int n from hems_branch_internal.calendar_event_deletions'))[0].n,1);
  });
 }finally{await db.close();}
});
