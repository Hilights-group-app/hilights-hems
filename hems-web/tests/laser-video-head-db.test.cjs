const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('Laser access adds Video Head without widening inventory or branch permissions',async t=>{
 const db=new PGlite();try{
  await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/branches-before.sql'),'utf8'));
  await db.exec(`insert into auth.users values('${id(3)}'),('${id(4)}'),('${id(5)}'),('${id(6)}'),('${id(7)}'),('${id(8)}');
   insert into public.profiles(id,full_name,role,department) values('${id(3)}','Tamer Oraby','viewer',null),('${id(4)}','UAE Warehouse','warehouse_manager',null),('${id(5)}','UAE Video Head','head','video'),('${id(6)}','UAE Lighting Head','head','lighting'),('${id(7)}','UAE Project Manager','project_manager',null),('${id(8)}','KSA Warehouse','warehouse_manager',null);
   create schema storage;grant usage on schema storage to authenticated,service_role;create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
   alter table storage.objects enable row level security;grant all on storage.objects to authenticated,service_role;create policy base_storage_access on storage.objects for all to authenticated using(true) with check(true);`);
  for(const needle of ['full_dubai_ksa_branches','branch_user_roles']){const name=fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.includes(needle));await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8'));if(needle==='full_dubai_ksa_branches')await db.exec('revoke all on function public.hems_calendar_write_allowed() from public,anon,authenticated');}
  await db.exec(`update public.profiles set branch_id='ksa' where id='${id(8)}'`);
  const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
  async function ctx(actor,branch){await db.exec(`reset role;set local request.jwt.claim.sub='${id(actor)}';set local request.jwt.claims='{"sub":"${id(actor)}","role":"authenticated"}';set local request.headers='{"x-hems-branch":"${branch}"}';set local role authenticated;`);}
  async function denied(sql,args=[]){await db.exec('savepoint rejected');try{await assert.rejects(q(sql,args));}finally{await db.exec('rollback to rejected');}}
  async function scenario(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}});}

  await db.exec(fs.readFileSync(path.join(root,'supabase/laser-video-head.sql'),'utf8'));
  await db.exec(`insert into public.categories(id,name,slug) values('${id(50)}','Lighting','lighting');
   insert into public.subcategories(id,category_id,name,slug,type) values('${id(51)}','${id(50)}','Laser','laser','fixture_units'),('${id(52)}','${id(50)}','Lighting fixtures','lighting-fixtures','fixture_units');
   insert into public.items(id,subcategory_id,name,branch_id) values('${id(60)}','${id(51)}','Test Laser','dubai'),('${id(61)}','${id(51)}','KSA Test Laser','ksa'),('${id(62)}','${id(52)}','Other light','dubai');
   insert into public.units(id,item_id,unit_no,status,branch_id) values('${id(70)}','${id(60)}',1,'available','dubai'),('${id(71)}','${id(61)}',1,'available','ksa'),('${id(72)}','${id(62)}',1,'available','dubai');`);
  await scenario('Video Head edits Laser report and existing Video reports',async()=>{
   await ctx(5,'dubai');await q('update public.units set notes=$2,testing_date=$3 where id=$1',[id(70),'Laser tested','2026-12-23']);
   assert.equal((await q('select notes from public.units where id=$1',[id(70)]))[0].notes,'Laser tested');
   await q('update public.units set notes=$2 where id=$1',[id(42),'Video report']);
  });
  await scenario('Lighting Head keeps Laser report editing',async()=>{
   await ctx(6,'dubai');await q('update public.units set notes=$2 where id=$1',[id(70),'Lighting review']);
   assert.equal((await q('select notes from public.units where id=$1',[id(70)]))[0].notes,'Lighting review');
  });
  await scenario('Viewer and cross-branch Head remain denied',async()=>{
   await ctx(2,'dubai');await denied('update public.units set notes=$2 where id=$1',[id(70),'No']);
   await ctx(5,'ksa');await denied('update public.units set notes=$2 where id=$1',[id(71),'No']);
  });
  await scenario('Other Lighting reports, equipment changes and report relinking stay denied',async()=>{
   await ctx(5,'dubai');await denied('update public.units set notes=$2 where id=$1',[id(72),'No']);
   await denied('update public.items set name=$2 where id=$1',[id(60),'Forbidden rename']);
   await denied('update public.units set item_id=$2 where id=$1',[id(70),id(62)]);
  });
 }finally{await db.close();}
});
