const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
test('company totals preserve ownership, include unique shared models and do not duplicate cabinet sizes or cable lengths',async()=>{
 const db=new PGlite();try{
 await db.exec(fs.readFileSync('tests/fixtures/branches-before.sql','utf8'));
 const migration=fs.readdirSync('supabase/migrations').find(n=>n.includes('full_dubai'));
 await db.exec(fs.readFileSync('supabase/migrations/'+migration,'utf8'));
 await db.exec(fs.readFileSync('supabase/company-inventory-totals.sql','utf8'));
 const actor='00000000-0000-4000-8000-000000000001';
 const ctx=async branch=>db.exec(`reset role;set request.jwt.claim.sub='${actor}';set request.headers='{"x-hems-branch":"${branch}"}';set role authenticated;`);
 const snapshot=async()=> (await db.query('select public.hems_inventory_company_totals() data')).rows[0].data;
 await ctx('dubai');const dubai=await snapshot();assert.equal(dubai.branch,'dubai');
 const led=dubai.rows.find(r=>r.record_type==='matrix_row'&&r.local_total===680);assert.ok(led);assert.equal(led.peer_total,120);assert.equal(led.total,800);
 await ctx('ksa');const ksa=await snapshot();const peer=ksa.rows.find(r=>r.record_type==='matrix_row'&&r.local_total===120);assert.equal(peer.peer_total,680);assert.equal(peer.total,800);
 const cable=ksa.rows.find(r=>r.record_type==='matrix_row'&&r.local_total===10);assert.equal(cable.peer_total,40);assert.equal(cable.total,50);
 await db.exec('reset role');
 const fixture=(await db.query("select i.*,s.category_id from public.items i join public.subcategories s on s.id=i.subcategory_id where i.branch_id='dubai' limit 1")).rows[0];
 await db.exec("delete from public.units where branch_id='ksa'");
 const quantity=(await db.query("insert into public.matrix_models(name,subcategory_id,category_id,block_name,item_type,total_qty,quantity_only,branch_id) values($1,$2,$3,$4,'unit',10,true,'ksa') returning id",[fixture.name,fixture.subcategory_id,fixture.category_id,fixture.fixture_type])).rows[0];
 await ctx('dubai');const cross=(await snapshot()).rows.find(r=>r.record_type==='item'&&r.record_id===fixture.id);assert.equal(cross.peer_total,10);assert.equal(cross.total,cross.local_total+10);
 await ctx('ksa');const mixed=(await snapshot()).rows.find(r=>r.record_type==='matrix_model'&&r.record_id===quantity.id);assert.equal(mixed.peer_total,cross.local_total);assert.equal(mixed.total,cross.total);
 await db.exec('reset role');
 const ids=(await db.query("select id,branch_id from public.matrix_models where name like '%FL 2.6%'")).rows;
 // A model can move completely out of one branch without deleting its identity.
 await db.query('update public.matrix_rows set qty=0 where model_id=$1',[ids.find(r=>r.branch_id==='ksa').id]);
 await ctx('ksa');const zero=(await snapshot()).rows.find(r=>r.record_type==='matrix_row'&&r.record_id===peer.record_id);assert.equal(zero.local_total,0);assert.equal(zero.peer_total,680);
 await db.exec("reset role;set request.jwt.claim.sub='';set role authenticated");await assert.rejects(snapshot(),/Sign in/);
 await db.exec('reset role;set role anon');await assert.rejects(snapshot(),/permission denied/);
 }finally{await db.close();}
});
