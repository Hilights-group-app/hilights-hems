const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('per-fixture report rows stay separate from inventory units and quantities on PostgreSQL',async t=>{
 const db=new PGlite();try{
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
  const ctx=async(n,branch='dubai')=>db.exec(`reset role;set request.jwt.claim.sub='${id(n)}';set request.headers='{"x-hems-branch":"${branch}"}';set role authenticated;`);
  const save=async(model,row,condition='ok',notes='',revision=0,total=model===102?20:40)=>(await db.query('select hems_save_quantity_fixture_row($1,$2,$3,$4,$5,$6) data',[id(model),row,condition,notes,revision,total])).rows[0].data;
  await ctx(1);await db.query('select hems_save_quantity_fixture_report($1,$2,0)',[id(101),'Existing general notes']);
  const before=await snapshot();
  const generalBefore=(await db.query('select * from quantity_fixture_reports')).rows;
  await db.exec(fs.readFileSync('supabase/quantity-fixture-report-rows.sql','utf8'));
  assert.deepEqual(await snapshot(),before);assert.deepEqual((await db.query('select * from quantity_fixture_reports')).rows,generalBefore);
  await t.test('installation creates no artificial units or per-fixture records',async()=>{assert.equal((await db.query('select count(*)::int n from quantity_fixture_report_rows')).rows[0].n,0);});
  await t.test('Admin and Lighting Head save independent conditions for the first and last fixture',async()=>{
    await ctx(1);let row=await save(101,1,'faulty','Fan does not turn');assert.equal(row.row_no,1);assert.equal(row.revision,1);
    await ctx(6);row=await save(101,40,'ok','Checked');assert.equal(row.row_no,40);
    assert.equal((await db.query('select count(*)::int n from quantity_fixture_report_rows')).rows[0].n,2);
    assert.deepEqual(await snapshot(),before);
  });
  await t.test('row revisions are independent; stale saves and duplicate first writes cannot overwrite notes',async()=>{
    await ctx(6);const row=await save(101,1,'needs_check','Recheck fan',1);assert.equal(row.revision,2);
    await assert.rejects(save(101,1,'ok','stale',1),/changed/);await assert.rejects(save(101,40,'faulty','duplicate',0),/changed/);
    assert.equal((await db.query('select notes from quantity_fixture_report_rows where row_no=1')).rows[0].notes,'Recheck fan');
  });
  await t.test('Viewer, Warehouse, Video Head and Project Manager can read rows but cannot save or bypass RPC',async()=>{
    for(const user of [2,4,5,7]){await ctx(user);assert.equal((await db.query('select * from quantity_fixture_report_rows')).rows.length,2);await assert.rejects(save(101,2),/permission/);await assert.rejects(db.query("update quantity_fixture_report_rows set condition='ok'"),/permission denied/);}
  });
  await t.test('branch roles and model type are enforced even when UUIDs are supplied directly',async()=>{
    await ctx(3,'ksa');assert.equal((await db.query('select * from quantity_fixture_report_rows')).rows.length,0);
    await assert.rejects(save(101,1),/this branch/);await save(102,2,'needs_check','KSA check');
    await ctx(3,'dubai');await assert.rejects(save(101,2),/permission/);
    await ctx(6,'ksa');await assert.rejects(save(102,3),/permission/);
    await ctx(1);await assert.rejects(save(103,1,'ok','',0,50),/quantity-only/);
  });
  await t.test('row boundaries, condition values, text limits and stale stock counts are rejected',async()=>{
    await ctx(1);for(const n of [0,-1,41])await assert.rejects(save(101,n),/valid fixture row|outside/);
    await assert.rejects(save(101,2,'available'),/valid fixture row/);await assert.rejects(save(101,2,'ok','x'.repeat(4001)),/4,000/);
    await assert.rejects(save(101,2,'ok','',0,39),/quantity changed/);
    await assert.rejects(save(101,2,'ok',null),/valid fixture row/);
  });
  await t.test('a reduced Qty never deletes earlier observations and restored Qty retains their revisions',async()=>{
    await ctx(1);await db.query('select hems_edit_quantity_only_stock($1,2,2,0)',[id(101)]);
    await ctx(6);const previous=(await db.query('select * from quantity_fixture_report_rows where row_no=40')).rows[0];assert.equal(previous.notes,'Checked');
    await assert.rejects(save(101,40,'ok','',1,2),/outside/);await assert.rejects(save(101,1,'ok','',2,40),/quantity changed/);
    await ctx(1);await db.query('select hems_edit_quantity_only_stock($1,40,2,0)',[id(101)]);
    await ctx(6);assert.deepEqual((await db.query('select * from quantity_fixture_report_rows where row_no=40')).rows[0],previous);
  });
  await t.test('direct inserts/deletes and anonymous API access are blocked; original stock and notes stay intact',async()=>{
    await ctx(1);await assert.rejects(db.query('delete from quantity_fixture_report_rows'),/permission denied/);
    await assert.rejects(db.query("insert into quantity_fixture_report_rows(model_id,row_no,branch_id,updated_by) values($1,2,'dubai',$2)",[id(101),id(1)]),/permission denied/);
    await db.exec("reset role;set request.jwt.claim.sub='';set role anon");await assert.rejects(save(101,2),/permission denied/);await assert.rejects(db.query('select * from quantity_fixture_report_rows'),/permission denied/);
    assert.deepEqual(await snapshot(),before);assert.deepEqual((await db.query('select * from quantity_fixture_reports')).rows,generalBefore);
  });
 }finally{await db.close();}
});
