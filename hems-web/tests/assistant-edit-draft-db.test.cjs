const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('assistant Draft patches preserve data and enforce ownership, branch and concurrency',async t=>{
 const db=new PGlite();try{
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/branches-before.sql'),'utf8'));
  await db.exec("insert into auth.users values('"+id(3)+"');insert into public.profiles(id,full_name,role) values('"+id(3)+"','Tamer Oraby','viewer');");
  await db.exec("create schema storage;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,service_role;grant all on storage.objects to authenticated,service_role;");
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles']){const name=fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.includes(needle));await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8'));}
  await db.exec(fs.readFileSync(path.join(root,'supabase/assistant-chat.sql'),'utf8'));
  await db.exec(fs.readFileSync(path.join(root,'supabase/assistant-edit-draft.sql'),'utf8'));
  const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
  async function ctx(actor,branch='dubai'){await db.exec("reset role;set local request.jwt.claim.sub='"+id(actor)+"';set local request.headers='{\"x-hems-branch\":\""+branch+"\"}';set local role authenticated;");}
  async function denied(sql,args=[]){await db.exec('savepoint rejected');try{await assert.rejects(q(sql,args));}finally{await db.exec('rollback to rejected');}}
  async function scenario(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}});}

  async function seed() {
   await ctx(2);const row=(await q("select r.* from matrix_rows r join matrix_models m on m.id=r.model_id where m.name like '%FL 2.6%'"))[0];
   const cable=(await q("select r.* from matrix_rows r where cable_length='5m'"))[0];
   const other=(await q("select r.* from matrix_rows r where cable_length='10m'"))[0];
   const listId=id(900),lines=[{id:id(901),inventory_record_type:'matrix_row',inventory_record_id:row.id,parent_record_id:row.model_id,display_name:'LED',requested_quantity:5,metadata:{category:'video',subcategory:'led-screen',matrix_source:'led'}},
    {id:id(902),inventory_record_type:'matrix_row',inventory_record_id:other.id,parent_record_id:other.item_id,display_name:'Untouched cable',requested_quantity:2,metadata:{category:'video',subcategory:'cables',matrix_source:'generic'}}];
   await q('select public.hems_sync_offline_draft($1,$1,null,$2,$3,$4)',[listId,'[]',JSON.stringify({list_type:'local_event',event_name:'Existing event',venue:'Venue',setup_date:'2027-01-01',dismantling_date:'2027-01-03',notes:'Keep header'}),JSON.stringify(lines)]);
   await q("update public.equipment_list_items set notes='Keep line notes' where id=$1",[id(902)]);
   const snapshot=(await q('select public.hems_offline_draft_snapshot($1) result',[listId]))[0].result;
   return {row,cable,other,listId,snapshot,changes:[{...lines[0],requested_quantity:7},{id:id(903),inventory_record_type:'matrix_row',inventory_record_id:cable.id,parent_record_id:cable.item_id,display_name:'New 5m cable',requested_quantity:3,metadata:{category:'video',subcategory:'cables',matrix_source:'generic'}}]};
  }
  function args(state,sync=id(910),changes=state.changes){return[state.listId,sync,JSON.stringify(state.snapshot.list),JSON.stringify(state.snapshot.items),JSON.stringify(changes)];}
  async function run(values){return(await q('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5) result',values))[0].result;}
  await scenario('absolute quantity update and additions preserve all other rows, header and stock',async()=>{
   const state=await seed(),before=(await q('select * from matrix_rows where id=$1',[state.row.id]))[0];
   const stockSql="select jsonb_build_object('rows',(select jsonb_agg(to_jsonb(r) order by id) from public.matrix_rows r),'models',(select jsonb_agg(to_jsonb(m) order by id) from public.matrix_models m),'units',(select jsonb_agg(to_jsonb(u) order by id) from public.units u)) state";
   const allStock=(await q(stockSql))[0].state;
   const result=await run(args(state));assert.equal(result.list.id,state.listId);assert.equal(result.list.reference,state.snapshot.list.reference);
   assert.deepEqual(result.list,state.snapshot.list);assert.equal(result.items.find(i=>i.id===id(901)).requested_quantity,7);
   assert.deepEqual(result.items.find(i=>i.id===id(902)),state.snapshot.items.find(i=>i.id===id(902)));
   assert.equal(result.items.find(i=>i.id===id(903)).requested_quantity,3);assert.equal(result.items.length,3);
   assert.deepEqual((await q('select * from matrix_rows where id=$1',[state.row.id]))[0],before);
   assert.deepEqual((await q(stockSql))[0].state,allStock,'Draft edits must not change any inventory quantity or equipment record');
   await run(args(state));assert.equal((await q('select count(*)::int n from equipment_list_items where list_id=$1',[state.listId]))[0].n,3);
   await q("update equipment_list_items set notes='Later edit' where id=$1",[id(902)]);
   await run(args(state));assert.equal((await q('select notes from equipment_list_items where id=$1',[id(902)]))[0].notes,'Later edit');
  });
  await scenario('stale preview conflicts roll back every requested change',async()=>{
   const state=await seed();await q("update equipment_list_items set notes='Changed elsewhere' where id=$1",[id(902)]);
   await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',args(state));
   assert.equal((await q('select requested_quantity from equipment_list_items where id=$1',[id(901)]))[0].requested_quantity,5);
  });
  await scenario('non-owner Admin, other branch, submitted and anonymous callers are denied',async()=>{
   const state=await seed(),values=args(state);
   await ctx(1);await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',values);
   await ctx(2,'ksa');await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',values);
   await ctx(2);await q("update equipment_lists set status='pending',submitted_by=auth.uid(),submitted_at=now() where id=$1",[state.listId]);
   await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',values);
   await db.exec("reset role;set local request.jwt.claim.sub='';set local role anon");await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',values);
  });
  await scenario('missing cross-branch stock, shortages and duplicate rows fail atomically',async()=>{
   const state=await seed();
   for(const changes of [[state.changes[0],{...state.changes[1],inventory_record_id:id(9999)}],
     [state.changes[0],{...state.changes[1],requested_quantity:99999}],[state.changes[0],state.changes[0]]]){
    await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',args(state,id(911),changes));
    assert.equal((await q('select requested_quantity from equipment_list_items where id=$1',[id(901)]))[0].requested_quantity,5);
   }
  });
  await scenario('explicit removal deletes only the named line',async()=>{
   const state=await seed();const result=await run(args(state,id(912),[{...state.changes[0],requested_quantity:0}]));
   assert.equal(result.items.length,1);assert.equal(result.items[0].id,id(902));assert.deepEqual(result.items[0],state.snapshot.items.find(i=>i.id===id(902)));
  });
  await scenario('serial additions/removals preserve stock status and reject reused confirmation IDs',async()=>{
   const state=await seed();const serial=(await q("select u.* from units u where status='available' order by id limit 1"))[0];
   const change={id:id(920),inventory_record_type:'unit',inventory_record_id:serial.id,parent_record_id:serial.item_id,
    display_name:'Test fixture',requested_quantity:1,metadata:{category:'video',subcategory:'fixtures'}};
   const values=args(state,id(921),[change]);const result=await run(values);
   assert.equal(result.items.find(i=>i.id===id(920)).metadata.item_id,serial.item_id);
   assert.deepEqual((await q('select * from units where id=$1',[serial.id]))[0],serial);
   await denied('select public.hems_assistant_patch_draft($1,$2,$3,$4,$5)',args(state,id(921),[{...change,requested_quantity:0}]));
   state.snapshot=result;const removed=await run(args(state,id(922),[{...change,requested_quantity:0}]));
   assert.equal(removed.items.length,state.snapshot.items.length-1);
   assert.deepEqual((await q('select * from units where id=$1',[serial.id]))[0],serial);
  });
  await scenario('photo-only patches copy the real stock photo and preserve quantities, notes and unrelated rows',async()=>{
   const state=await seed();await db.exec("reset role;set local request.jwt.claim.sub=''");
   await q("update public.matrix_rows set photo_data=$2 where id=$1",[state.row.id,'https://example.com/source.jpg']);
   await ctx(2);const initial=state.snapshot.items.find(i=>i.id===id(901));
   const result=await run(args(state,id(930),[{...state.changes[0],requested_quantity:initial.requested_quantity,metadata:{photo_url:'https://example.com/forged.jpg'}}]));
   const actual=result.items.find(i=>i.id===id(901));assert.equal(actual.requested_quantity,5);assert.equal(actual.metadata.photo_url,'https://example.com/source.jpg');
   assert.equal(actual.id,initial.id);assert.equal(actual.created_at,initial.created_at);assert.equal(actual.notes,initial.notes);
   assert.deepEqual(result.items.find(i=>i.id===id(902)),state.snapshot.items.find(i=>i.id===id(902)));
   await q("update public.equipment_list_items set metadata=metadata || jsonb_build_object('photo_url','https://example.com/custom.jpg') where id=$1",[id(901)]);
   state.snapshot=(await q('select public.hems_offline_draft_snapshot($1) result',[state.listId]))[0].result;
   const next=await run(args(state,id(931),[{...state.changes[0],requested_quantity:5}]));
   assert.equal(next.items.find(i=>i.id===id(901)).metadata.photo_url,'https://example.com/custom.jpg');
  });
 }finally{await db.close();}
});
