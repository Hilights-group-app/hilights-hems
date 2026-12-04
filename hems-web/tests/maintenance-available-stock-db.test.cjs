// Optional real PostgreSQL/WASM workflow tests. No live Supabase connection.
// Install @electric-sql/pglite outside the app and set HEMS_PGLITE_MODULE to its path.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const live=require('./fixtures/maintenance-live-preflight.json');
let PGlite;
try { ({PGlite}=require(process.env.HEMS_PGLITE_MODULE||'@electric-sql/pglite')); } catch {}
const sql=fs.readFileSync(path.join(__dirname,'../supabase/maintenance-available-stock.sql'),'utf8');
const uuid=()=>crypto.randomUUID();
const admin=uuid(),head=uuid(),warehouse=uuid(),viewer=uuid(),pm=uuid();
const quote=s=>'"'+s.replaceAll('"','""')+'"';
const fn=name=>{const value=live.functions.find(f=>f.name===name);assert(value,name);return value.definition.trimEnd()+';';};

async function database(){
  const db=new PGlite(); await db.waitReady;
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.profiles(id uuid primary key,full_name text,role text,department text);
    create table public.equipment_list_activity(id uuid default gen_random_uuid(),list_id uuid,action text,message text,
      actor_id uuid,actor_name text,details jsonb);
    create function public.hems_current_user_role() returns text language sql stable security definer as $$select role from public.profiles where id=auth.uid()$$;
    create function public.hems_current_user_department() returns text language sql stable security definer as $$select department from public.profiles where id=auth.uid()$$;
    create function public.hems_inventory_department(text,text default '') returns text language sql immutable as $$
      select case when $1 ilike '%light%' then 'lighting' else 'video' end$$;`);
  for(const table of live.columns){
    const columns=table.columns.map(c=>quote(c.name)+' '+c.type+(c.not_null?' not null':'')
      +(c.default?' default '+c.default.replace(/uuid_generate_v4\(\)/g,'gen_random_uuid()'):''));
    await db.exec(`create table public.${quote(table.table)}(${columns.join(',')});`);
  }
  // Exact exported check/primary-key constraints; unrelated foreign-table/RLS setup is not simulated.
  for(const c of live.constraints.filter(c=>/^(CHECK|PRIMARY KEY)/.test(c.details.definition))){
    const [table,name]=c.object_name.split('.');
    await db.exec(`alter table public.${quote(table)} add constraint ${quote(name)} ${c.details.definition};`);
  }
  for(const [id,role] of [[admin,'admin'],[head,'head'],[warehouse,'warehouse_manager'],[viewer,'viewer'],[pm,'project_manager']])
    await db.query('insert into profiles values($1,$2,$3,$4)',[id,role,role,'video']);
  const names=[
    'is_equipment_list_manager()','can_complete_maintenance_request(text)',
    'hems_can_edit_equipment_list(uuid)','hems_can_edit_list_item(uuid,jsonb)',
    'hems_reservation_period(jsonb,boolean)','hems_reservation_target_period(jsonb,boolean)',
    'hems_pending_window_totals(daterange,uuid,text,uuid)','hems_pending_reserved_quantity(text,uuid,uuid)',
    'hems_open_repair_quantity(text,uuid)','hems_outgoing_free_quantity(text,uuid)',
    'hems_repair_unit_is_consistent(uuid)','hems_lock_repair_unit(uuid)',
    'hems_unit_has_open_repair(uuid)','hems_guard_draft_matrix_quantity()',
    'hems_led_issue_stock()','hems_capture_led_report_repair_scope()',
    'receive_maintenance_list_item(uuid)','test_maintenance_list_item(uuid)',
    'approve_and_dispatch_equipment_list(uuid)',
    'hems_guard_repair_request_update()','hems_guard_repair_quantity()',
    'hems_guard_repair_unit_status()','hems_guard_project_manager_write()',
    'hems_guard_warehouse_inventory_write()',
  ];
  for(const name of names)await db.exec(fn(name));
  // Retained dated-planning functions are fixture dependencies only, not patched by this update.
  const planning=fs.readFileSync(path.join(__dirname,'../supabase/dated-active-booking-availability.sql'),'utf8');
  await db.exec(fn('hems_assert_outgoing_window(text,uuid,bigint,uuid,text,daterange)'));
  for(const name of ['hems_planning_stock','hems_assert_planned_outgoing_window']){
    const match=planning.match(new RegExp('create or replace function public\\.'+name+'\\([\\s\\S]*?\\$\\$;','i'));
    assert(match,name);await db.exec(match[0]);
  }
  for(const t of live.triggers.filter(t=>/hems_draft_matrix_quantity_guard|hems_guard_repair_request_update|hems_guard_repair_quantity|hems_guard_repair_unit_status|hems_led_issue_scope|hems_led_issue_stock|hems_project_manager_read_only|hems_warehouse_inventory_read_only/.test(t.object_name)))
    await db.exec(t.details.definition+';');
  await db.exec(sql);
  const actor=async id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);
  await actor(admin);
  async function seed(table,row){
    row={...row}; row.id ||= uuid();
    const schema=live.columns.find(c=>c.table===table);
    for(const c of schema?.columns||[])if(c.not_null&&!c.default&&row[c.name]===undefined)
      row[c.name]=c.type==='uuid'?uuid():c.type==='integer'?1:c.type==='date'?'2026-12-04':c.type==='boolean'?false:'';
    const keys=Object.keys(row);
    await db.query(`insert into ${quote(table)}(${keys.map(quote)}) values(${keys.map((_,i)=>'$'+(i+1))})`,
      Object.values(row).map(v=>v&&typeof v==='object'&&!Array.isArray(v)?JSON.stringify(v):v));
    return row.id;
  }
  const list=(extra={})=>seed('equipment_lists',{reference:'MR-'+uuid(),list_type:'maintenance',created_by:admin,status:'draft',...extra});
  const line=(listId,type,recordId,qty=1,extra={})=>seed('equipment_list_items',{
    list_id:listId,inventory_record_type:type,inventory_record_id:recordId,requested_quantity:qty,
    metadata:{category:'led-screen',subcategory:'led-screen',...(extra.metadata||{})},...extra});
  const model=(extra={})=>seed('matrix_models',{name:'Fixture',...extra});
  const led=(extra={})=>seed('matrix_rows',{model_id:uuid(),cabinet_model:'Straight',size:'500x500',...extra});
  const unit=(extra={})=>seed('units',{item_id:uuid(),unit_no:1,...extra});
  const choices=async(listId,type,id,parent=null)=>(await db.query('select public.hems_maintenance_available($1,$2,$3,$4) as value',[listId,type,id,parent])).rows[0].value;
  const dispatch=async id=>{await db.query("update equipment_lists set status='pending' where id=$1",[id]);
    return (await db.query('select approve_and_dispatch_equipment_list($1) as value',[id])).rows[0].value;};
  const row=async(table,id)=>(await db.query(`select * from ${quote(table)} where id=$1`,[id])).rows[0];
  const request=async listId=>(await db.query('select * from maintenance_requests where list_id=$1',[listId])).rows[0];
  const receive=async id=>db.query('select receive_maintenance_list_item($1)',[id]);
  const tested=async id=>db.query('select test_maintenance_list_item($1)',[id]);
  return {db,actor,seed,list,line,model,led,unit,choices,dispatch,row,request,receive,tested};
}

test('Available maintenance stock - real PostgreSQL workflow', {skip:!PGlite}, async t=>{
  const s=await database(); t.after(()=>s.db.close());
  await t.test('serial picker includes Available + Maintenance, but not In Use/KSA/open repairs',async()=>{
    const l=await s.list(),parent=uuid();
    const a=await s.unit({item_id:parent,status:'available'}),m=await s.unit({item_id:parent,status:'maintenance'});
    const used=await s.unit({item_id:parent,status:'in_use'}),ksa=await s.unit({item_id:parent,status:'in_ksa'});
    const open=await s.unit({item_id:parent,status:'maintenance'}),oldList=await s.list({status:'active'});
    const oldLine=await s.line(oldList,'unit',open);
    await s.seed('maintenance_requests',{list_id:oldList,list_item_id:oldLine,inventory_record_type:'unit',inventory_record_id:open,
      department:'video',source_reference:'MR-OLD',source_type:'maintenance',status:'sent',quantity:1});
    const rows=(await s.choices(l,'unit',null,parent)).rows;
    assert.equal(rows.find(r=>r.record_id===a).selectable_quantity,1);
    assert.equal(rows.find(r=>r.record_id===m).selectable_quantity,1);
    for(const id of [used,ksa,open])assert.equal(rows.find(r=>r.record_id===id).selectable_quantity,0);
    await assert.rejects(s.line(l,'unit',used),/Only 0/);
    await assert.rejects(s.line(l,'unit',open),/Only 0/);
  });
  await t.test('Draft/cancel are stock-neutral; approval converts Available once; Received waits for Tested',async()=>{
    const l=await s.list(),u=await s.unit({status:'available'});
    await s.line(l,'unit',u);
    assert.equal((await s.row('units',u)).status,'available');
    await s.dispatch(l); assert.equal((await s.row('units',u)).status,'maintenance');
    const req=await s.request(l); assert.equal(req.metadata.maintenance_available_v1.from_available,1);
    await assert.rejects(s.db.query('select approve_and_dispatch_equipment_list($1)',[l]),/Only a Pending/);
    await s.receive(req.id); assert.equal((await s.row('units',u)).status,'maintenance');
    await s.tested(req.id); assert.equal((await s.row('units',u)).status,'available');
    await s.tested(req.id); assert.equal((await s.row('units',u)).status,'available');
    const draft=await s.list(),other=await s.unit(); await s.line(draft,'unit',other);
    await s.db.query('delete from equipment_list_items where list_id=$1',[draft]);
    await s.db.query('delete from equipment_lists where id=$1',[draft]);
    assert.equal((await s.row('units',other)).status,'available');
  });
  await t.test('quantity stock uses unassigned Maintenance first; Total/In Use/KSA are preserved',async()=>{
    const l=await s.list(),m=await s.model({total_qty:100,in_use_qty:20,in_ksa_qty:30,maintenance_qty:5});
    assert.equal((await s.choices(l,'matrix_model',m)).rows[0].selectable_quantity,50);
    await s.line(l,'matrix_model',m,12); await s.dispatch(l);
    let stock=await s.row('matrix_models',m);
    assert.deepEqual([stock.total_qty,stock.in_use_qty,stock.in_ksa_qty,stock.maintenance_qty],[100,20,30,12]);
    const req=await s.request(l);assert.deepEqual(req.metadata.maintenance_available_v1,{version:1,from_available:7,from_maintenance:5});
    await s.receive(req.id); await s.tested(req.id);stock=await s.row('matrix_models',m);
    assert.deepEqual([stock.total_qty,stock.in_use_qty,stock.in_ksa_qty,stock.maintenance_qty],[100,20,30,0]);
  });
  await t.test('all-Available LED repairs do not consume an unrelated old report',async()=>{
    const l=await s.list(),r=await s.led({qty:100,available_qty:90,maintenance_qty:10});
    const log=await s.seed('led_maintenance_logs',{matrix_row_id:r,qty:10,problem_type:'dead_pixels',stock_quantity:10});
    // INSERT trigger counted the old issue, so capture its actual starting reserve.
    const before=await s.row('matrix_rows',r),old=await s.row('led_maintenance_logs',log);
    // With Maintenance available, first consume it in a separate outstanding repair.
    const oldList=await s.list({status:'active'}),oldLine=await s.line(oldList,'matrix_row',r,20);
    await s.seed('maintenance_requests',{list_id:oldList,list_item_id:oldLine,inventory_record_type:'matrix_row',inventory_record_id:r,
      department:'video',source_reference:'OLD',source_type:'maintenance',status:'sent',quantity:before.maintenance_qty});
    await s.line(l,'matrix_row',r,4);await s.dispatch(l);
    const req=await s.request(l);assert.equal(req.metadata.maintenance_available_v1.from_available,4);
    await s.receive(req.id);await s.tested(req.id);
    assert.equal((await s.row('led_maintenance_logs',log)).stock_quantity,old.stock_quantity);
    assert.equal((await s.row('led_maintenance_logs',log)).repaired_quantity,old.repaired_quantity);
    const after=await s.row('matrix_rows',r);assert.equal(after.maintenance_qty,before.maintenance_qty);
    assert.equal(after.available_qty,100-before.maintenance_qty);
  });
  await t.test('generic matrix rows use total_qty, LED uses cabinets, and identity mismatches fail',async()=>{
    const l=await s.list(),parent=uuid(),r=await s.led({item_id:parent,total_qty:40,qty:0,in_ksa_qty:10});
    assert.equal((await s.choices(l,'matrix_row',r)).rows[0].selectable_quantity,30);
    await assert.rejects(s.line(l,'matrix_row',r,5),/Inventory source/);
    await s.line(l,'matrix_row',r,5,{parent_record_id:parent,metadata:{matrix_source:'generic',category:'power',subcategory:'cable'}});
    await s.dispatch(l); assert.equal((await s.row('matrix_rows',r)).maintenance_qty,5);
    const req=await s.request(l);await s.receive(req.id);await s.tested(req.id);
    assert.equal((await s.row('matrix_rows',r)).maintenance_qty,0);
  });
  await t.test('mixed LED repair releases only its old Maintenance portion from the report ledger',async()=>{
    const l=await s.list(),r=await s.led({qty:100,available_qty:100});
    const log=await s.seed('led_maintenance_logs',{matrix_row_id:r,qty:5,problem_type:'dead_pixels'});
    assert.equal((await s.row('matrix_rows',r)).maintenance_qty,5);
    await s.line(l,'matrix_row',r,12);await s.dispatch(l);
    const req=await s.request(l);assert.deepEqual(req.metadata.maintenance_available_v1,{version:1,from_available:7,from_maintenance:5});
    await s.receive(req.id);await s.tested(req.id);
    const stock=await s.row('matrix_rows',r),issue=await s.row('led_maintenance_logs',log);
    assert.deepEqual([stock.qty,stock.available_qty,stock.maintenance_qty],[100,100,0]);
    assert.deepEqual([issue.qty,issue.stock_quantity,issue.repaired_quantity],[5,0,5]);
  });
  await t.test('untagged historical requests keep their existing Tested report behavior',async()=>{
    const l=await s.list({status:'active'}),r=await s.led({qty:30,available_qty:30});
    const log=await s.seed('led_maintenance_logs',{matrix_row_id:r,qty:2,problem_type:'dead_pixels'});
    const line=await s.line(l,'matrix_row',r,2);
    const req=await s.seed('maintenance_requests',{list_id:l,list_item_id:line,inventory_record_type:'matrix_row',inventory_record_id:r,
      department:'video',source_reference:'LEGACY',source_type:'maintenance',status:'sent',quantity:2});
    await s.receive(req);await s.tested(req);
    assert.equal((await s.row('matrix_rows',r)).maintenance_qty,0);
    assert.equal((await s.row('led_maintenance_logs',log)).repaired_quantity,2);
  });
  await t.test('future Pending bookings stay protected and overlapping quantities use their peak',async()=>{
    const l=await s.list(),m=await s.model({total_qty:20});
    const a=await s.list({list_type:'dry_hire',status:'pending',pickup_date:'2030-01-01',return_date:'2030-01-02'});
    const b=await s.list({list_type:'local_event',status:'pending',setup_date:'2030-02-01',dismantling_date:'2030-02-02'});
    const past=await s.list({list_type:'dry_hire',status:'pending',pickup_date:'2020-01-01',return_date:'2020-01-02'});
    await s.line(a,'matrix_model',m,8);await s.line(b,'matrix_model',m,10);await s.line(past,'matrix_model',m,15);
    assert.equal((await s.choices(l,'matrix_model',m)).rows[0].selectable_quantity,10);
    await assert.rejects(s.line(l,'matrix_model',m,11),/Only 10/);
    await s.line(l,'matrix_model',m,10);await s.dispatch(l);
    assert.equal((await s.row('matrix_models',m)).maintenance_qty,10);
  });
  await t.test('approval rechecks changed stock; a later bad line rolls all conversions back',async()=>{
    const l=await s.list(),a=await s.unit(),b=await s.unit();
    await s.line(l,'unit',a);await s.line(l,'unit',b);
    await s.db.query("update units set status='in_use' where id=$1",[b]);
    await assert.rejects(s.dispatch(l),/Only 0/);
    assert.equal((await s.row('units',a)).status,'available');
    assert.equal((await s.db.query('select count(*)::int as count from maintenance_requests where list_id=$1',[l])).rows[0].count,0);
  });
  await t.test('invalid/custom/duplicate unit selections and corrupt quantity counters cannot inflate capacity',async()=>{
    const l=await s.list(),u=await s.unit();
    await assert.rejects(s.line(l,'unit',u,2),/positive whole/);
    await assert.rejects(s.line(l,'unit',u,1,{metadata:{custom_item:true}}),/positive whole/);
    await s.line(l,'unit',u);await assert.rejects(s.line(l,'unit',u),/positive whole/);
    for(const patch of [{total_qty:10,maintenance_qty:-1},{total_qty:10,in_use_qty:11},{total_qty:10,in_ksa_qty:11}]){
      const m=await s.model(patch);assert.equal((await s.choices(l,'matrix_model',m)).rows[0].selectable_quantity,0);
    }
  });
  await t.test('Warehouse approval/Received and department Head Tested retain their existing permissions',async()=>{
    await s.actor(admin);const l=await s.list({created_by:warehouse}),u=await s.unit();
    await s.actor(warehouse);await s.line(l,'unit',u);await s.dispatch(l);const req=await s.request(l);
    await assert.rejects(s.tested(req.id),/Only Admin/);
    await s.actor(head);await assert.rejects(s.receive(req.id),/Only Warehouse/);
    await s.actor(warehouse);await s.receive(req.id);
    await s.actor(head);await s.tested(req.id);assert.equal((await s.row('units',u)).status,'available');
    await s.actor(admin);
  });
  await t.test('Viewer/Project Manager cannot edit or approve; Head can add but not approve/receive',async()=>{
    const l=await s.list(),u=await s.unit();
    for(const id of [viewer,pm]){
      await s.actor(id);await assert.rejects(s.choices(l,'unit',u),/editable/);
      await assert.rejects(s.line(l,'unit',u),/cannot edit|Project Manager/);
      await assert.rejects(s.db.query('select approve_and_dispatch_equipment_list($1)',[l]),/Only a Warehouse/);
    }
    await s.actor(admin);const own=await s.list({created_by:head});await s.actor(head);await s.line(own,'unit',u);
    await assert.rejects(s.db.query('select approve_and_dispatch_equipment_list($1)',[own]),/Only a Warehouse/);
    await s.actor(admin);
    assert.equal((await s.db.query("select has_function_privilege('anon','public.hems_maintenance_available(uuid,text,uuid,uuid)','execute') as ok")).rows[0].ok,false);
    assert.equal((await s.db.query("select has_function_privilege('authenticated','public.hems_maintenance_stock_rows(uuid,text,uuid,uuid)','execute') as ok")).rows[0].ok,false);
  });
  await t.test('installer is atomic and refuses a repeated run',async()=>{
    const verification=fs.readFileSync(path.join(__dirname,'../supabase/maintenance-available-stock-verify.sql'),'utf8');
    const check=(await s.db.query(verification)).rows[0];
    assert.deepEqual(Object.values(check),[true,true,true,false,true]);
    await assert.rejects(s.db.exec(sql),/Live function|already installed/);
    await s.db.exec('rollback');
  });
});
