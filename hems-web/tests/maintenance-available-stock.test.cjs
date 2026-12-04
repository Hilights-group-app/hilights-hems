const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {stripTypeScriptTypes}=require('node:module');
const ts=require('typescript');
const {maintenanceScopeKey,readMaintenanceChoices}=require('../lib/maintenanceStock.ts');
const source=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const live=require('./fixtures/maintenance-live-preflight.json');
const sql=source('supabase/maintenance-available-stock.sql');
const scope={listId:'list',recordType:'unit',parentId:'fixture'};
const response=(s=scope,rows=[{record_id:'one',available_quantity:1,maintenance_quantity:0,selectable_quantity:1}])=>({
  version:1,list_id:s.listId,record_type:s.recordType,record_id:s.recordId||null,parent_record_id:s.parentId||null,rows});
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(ok=>{resolve=ok});return {promise,resolve};};

function hooks(){
  let cursor=0,slots=[],jobs=[];
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  return {
    useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},
    useMemo(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn(),deps};return slots[i].value;},
    useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){jobs.push(()=>{slots[i]?.stop?.();slots[i]={deps,stop:fn()};});}},
    render(fn){cursor=0;const result=fn();const current=jobs;jobs=[];current.forEach(job=>job());return result;},
    unmount(){slots.forEach(s=>s?.stop?.());slots=[];},
  };
}
function stockHook(){
  const h=hooks(),win=new EventTarget(),queue=[],calls=[],timers=new Map();let owner='alice',sequence=0;
  const client={rpc(name,args){const next=queue.shift()||Promise.resolve({data:response(),error:null});
    const call={name,args};calls.push(call);return {abortSignal(signal){call.signal=signal;return next;}};}};
  const code=stripTypeScriptTypes(source('lib/useMaintenanceStock.ts'),{mode:'strip'})
    .replace(/^import [^\n]*;\n/gm,'').replace(/\bexport /g,'');
  const hook=new Function('useEffect','useMemo','useState','createClient','getUserId','maintenanceScopeKey','readMaintenanceChoices','window',
    'setTimeout','clearTimeout','EQUIPMENT_LIST_ITEMS_EVENT','EQUIPMENT_LISTS_EVENT',`${code};return useMaintenanceStock;`)
    (h.useEffect,h.useMemo,h.useState,()=>client,()=>owner,maintenanceScopeKey,readMaintenanceChoices,win,
      (fn,delay)=>{const id=++sequence;if(delay<1000)timers.set(id,fn);return id;},id=>timers.delete(id),'items','lists');
  let currentScope=scope,enabled=true;
  return {calls,win,read:()=>h.render(()=>hook(currentScope,enabled)),respond:r=>queue.push(Promise.resolve(r)),pending:p=>queue.push(p),
    scope:s=>{currentScope=s;},enabled:v=>{enabled=v;},owner:v=>{owner=v;},unmount:h.unmount,
    async timers(){const jobs=[...timers.values()];timers.clear();jobs.forEach(fn=>fn());await flush();}};
}

test('maintenance choices validate scope, integer counts, duplicates and unit maximum',()=>{
  assert.equal(readMaintenanceChoices(response(),scope).get('one').selectable_quantity,1);
  for(const mutate of [v=>v.version=0,v=>v.list_id='other',v=>v.record_type='matrix_row',v=>v.parent_record_id='other',
    v=>v.rows[0].selectable_quantity=-1,v=>v.rows[0].available_quantity='1',v=>v.rows[0].available_quantity=NaN,
    v=>v.rows[0].maintenance_quantity=1,v=>v.rows.push(v.rows[0]),
    v=>{v.rows[0].available_quantity=2;v.rows[0].selectable_quantity=2;}]){
    const value=response();mutate(value);assert.throws(()=>readMaintenanceChoices(value,scope));
  }
  const target={listId:'l',recordType:'matrix_row',recordId:'led'};
  assert.throws(()=>readMaintenanceChoices(response(target),target),/record/);
  assert.equal(readMaintenanceChoices(response(target,[{record_id:'led',available_quantity:40,maintenance_quantity:5,selectable_quantity:45}]),target).get('led').selectable_quantity,45);
});
test('closed matrix pickers make no stock RPC, even with many rendered inventory rows',async()=>{
  const s=stockHook();s.enabled(false);for(let i=0;i<100;i++)s.read();await flush();assert.equal(s.calls.length,0);
  s.enabled(true);s.read();await flush();assert.equal(s.read().ready,true);assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].name,'hems_maintenance_available');
  assert.deepEqual(s.calls[0].args,{p_list_id:'list',p_record_type:'unit',p_record_id:null,p_parent_record_id:'fixture'});
});
test('read errors and missing SQL fail closed and can be retried',async()=>{
  for(const result of [{data:null,error:{message:'not installed'}},{data:{version:0},error:null}]){
    const s=stockHook();s.respond(result);s.read();await flush();let state=s.read();assert.equal(state.ready,false);assert.match(state.error,/maintenance-available-stock.sql/);
    s.respond({data:response(),error:null});state.refresh();s.read();await flush();assert.equal(s.read().ready,true);
  }
});
test('owner/list changes and unmount suppress stale stock results',async()=>{
  for(const change of ['owner','list','unmount']){
    const s=stockHook(),old=deferred();s.pending(old.promise);s.read();
    if(change==='owner'){s.owner('bob');s.respond({data:response(scope,[]),error:null});s.read();}
    if(change==='list'){const next={...scope,listId:'new'};s.scope(next);s.respond({data:response(next,[]),error:null});s.read();}
    if(change==='unmount')s.unmount();
    old.resolve({data:response(),error:null});await flush();
    assert.equal(s.calls[0].signal.aborted,true);
    if(change!=='unmount')assert.equal(s.read().rows.size,0);
  }
});
test('focus and a burst of list/repair events block saves until one fresh read finishes',async()=>{
  const s=stockHook();s.read();await flush();assert.equal(s.read().ready,true);
  for(let i=0;i<30;i++)s.win.dispatchEvent(new Event(i%2?'items':'hems:maintenance-requests-change'));
  assert.equal(s.read().ready,false);await s.timers();assert.equal(s.calls.length,2);assert.equal(s.read().ready,true);
  s.unmount();s.win.dispatchEvent(new Event('focus'));await s.timers();assert.equal(s.calls.length,2);
});
test('reopening a picker never reuses a previous verified snapshot',async()=>{
  const s=stockHook();s.read();await flush();assert.equal(s.read().ready,true);
  s.enabled(false);s.read();s.enabled(true);const waiting=deferred();s.pending(waiting.promise);
  assert.equal(s.read().ready,false);waiting.resolve({data:response(),error:null});await flush();assert.equal(s.read().ready,true);
});

function component(file,deps,h){
  const code=ts.transpileModule(source(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const jsx=(type,props,key)=>({type,props:props||{},key});const exports={};
  const require=name=>{
    if(name==='react')return h;
    if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'fragment'};
    if(name==='lucide-react')return new Proxy({},{get:(_,key)=>key});
    if(name in deps)return deps[name];
    throw Error('Unexpected import '+name);
  };
  new Function('require','exports',code)(require,exports);return exports.default;
}
function nodes(root){if(!root||typeof root!=='object')return [];return [root,...Object.values(root.props||{}).flatMap(v=>Array.isArray(v)?v.flatMap(nodes):nodes(v))];}
test('real serial picker shows both statuses, preserves fixture order and adds exact IDs',async()=>{
  const h=hooks(),win=new EventTarget(),doc=new EventTarget(),inserted=[];
  const units=[{id:'a',unit_no:1,serial:'AAA',status:'available'},{id:'m',unit_no:2,serial:'MMM',status:'maintenance'}];
  const client={from(table){const q={select(){return q;},eq(){return q;},or(value){assert.equal(value,'status.eq.available,status.is.null,status.eq.maintenance');return q;},
    in(){return q;},order(){return Promise.resolve({data:units,error:null});},
    then(resolve){return Promise.resolve({data:[],error:null}).then(resolve);},insert(rows){inserted.push(...rows);return Promise.resolve({error:null});}};return q;}};
  const oldDoc=global.document,oldWin=global.window;global.document=doc;global.window=win;
  let ready=true;
  try{
    const Comp=component('components/EquipmentListUnitPicker.tsx',{
      '@/components/EquipmentListPickerOverlay':{default:'overlay'},
      '@/lib/equipmentLists':{canAppendDispatchedList:()=>false,equipmentListSummary:()=>'',EQUIPMENT_LIST_ITEMS_EVENT:'items'},
      '@/lib/usePendingReservations':{usePendingReservations:()=>({ready:false,index:{}}),refreshPendingReservations:async()=>{}},
      '@/components/ReservedStockBadge':{ReservationReadStatus:'reservation'},
      '@/lib/authStore':{canManageEquipmentLists:()=>true},
      '@/lib/equipmentListOrder':{sortByFixtureId:rows=>rows.sort((a,b)=>a.unit_no-b.unit_no)},
      '@/lib/useMaintenanceStock':{useMaintenanceStock:()=>({ready,loading:false,error:'',rows:readMaintenanceChoices(response(scope,[
        {record_id:'a',available_quantity:1,maintenance_quantity:0,selectable_quantity:1},
        {record_id:'m',available_quantity:0,maintenance_quantity:1,selectable_quantity:1},
      ]),scope)})},
      '@/lib/supabase/client':{createClient:()=>client},
    },h);
    const props={list:{id:'list',reference:'MR',list_type:'maintenance',status:'draft'},item:{id:'fixture',name:'PAR LED'},category:'lighting',subcategory:'lighting-fixtures',onClose(){},onAdded(){}};
    const render=()=>h.render(()=>Comp(props));render();await flush();let tree=render();
    const options=nodes(tree).filter(n=>n.type==='button'&&['a','m'].includes(n.key));
    assert.deepEqual(options.map(n=>n.key),['a','m']);assert(options.every(n=>!n.props.disabled));
    options[0].props.onClick();tree=render();ready=false;tree=render();
    let add=nodes(tree).find(n=>n.type==='button'&&String(n.props.children).includes('Add 1 unit'));
    assert.equal(add.props.disabled,true);await add.props.onClick();assert.equal(inserted.length,0);
    ready=true;tree=render();add=nodes(tree).find(n=>n.type==='button'&&String(n.props.children).includes('Add 1 unit'));
    assert.equal(add.props.disabled,false);await add.props.onClick();await flush();assert.equal(inserted[0].inventory_record_id,'a');
  }finally{h.unmount();global.document=oldDoc;global.window=oldWin;}
});

test('real LED picker accepts Available sqm, saves whole cabinets, and blocks an unverified save',async()=>{
  const h=hooks(),doc=new EventTarget(),win=new EventTarget(),writes=[];let ready=true;
  const oldDoc=global.document,oldWin=global.window;global.document=doc;global.window=win;
  const client={from(){const q={select(){return q;},eq(){return q;},order(){return q;},limit(){return Promise.resolve({data:[],error:null});},
    insert(payload){writes.push(payload);return Promise.resolve({error:null});}};return q;}};
  try{
    const Comp=component('components/EquipmentListQuantityPicker.tsx',{
      '@/components/EquipmentListPickerOverlay':{default:'overlay'},
      '@/lib/equipmentLists':{canAppendDispatchedList:()=>false,equipmentListSummary:()=>'',EQUIPMENT_LIST_ITEMS_EVENT:'items'},
      '@/lib/usePendingReservations':{usePendingReservations:()=>({ready:false,index:{}}),refreshPendingReservations:async()=>{}},
      '@/lib/pendingReservations':{availableAfterReservations:()=>0},
      '@/components/ReservedStockBadge':{ReservationReadStatus:'reservation'},
      '@/lib/authStore':{canManageEquipmentLists:()=>true},
      '@/lib/useMaintenanceStock':{useMaintenanceStock:()=>({ready,loading:false,error:'',rows:new Map([['led',{
        record_id:'led',available_quantity:40,maintenance_quantity:0,selectable_quantity:40}]])})},
      '@/lib/supabase/client':{createClient:()=>client},
    },h);
    const props={list:{id:'list',reference:'MR',list_type:'maintenance',status:'draft'},
      row:{id:'led',model_id:'model',size:'500x500',qty:40,maintenance_qty:0},modelName:'Absen',
      category:'led-screen',subcategory:'led-screen',activeAllocatedQuantity:0,onClose(){},onAdded(){}};
    const render=()=>h.render(()=>Comp(props));render();await flush();let tree=render();
    const input=nodes(tree).find(n=>n.type==='input'&&n.props.type==='number');
    assert.equal(input.props.max,10);assert.equal(input.props.disabled,false);input.props.onChange({target:{value:'1'}});
    ready=false;tree=render();let add=nodes(tree).find(n=>n.type==='button'&&String(n.props.children).includes('SQM (4 cabinets)'));
    assert(add);assert.equal(add.props.disabled,true);await add.props.onClick();await flush();assert.equal(writes.length,0);
    ready=true;tree=render();add=nodes(tree).find(n=>n.type==='button'&&String(n.props.children).includes('SQM (4 cabinets)'));
    assert.equal(add.props.disabled,false);await add.props.onClick();await flush();
    assert.equal(writes[0].requested_quantity,4);assert.equal(writes[0].metadata.actual_sqm,1);
  }finally{h.unmount();global.document=oldDoc;global.window=oldWin;}
});

test('all three picker paths use verified repair stock without trusting old Maintenance-only counters',()=>{
  for(const name of ['EquipmentListUnitPicker','EquipmentListQuantityPicker','EquipmentListMatrixQuantityAction']){
    const code=source('components/'+name+'.tsx');assert.match(code,/useMaintenanceStock/);assert.match(code,/stockReady/);assert.match(code,/maintenanceStock\.error/);
  }
  assert.match(source('components/EquipmentListMatrixQuantityAction.tsx'),/maintenanceList && open/);
  assert.doesNotMatch(source('lib/useMaintenanceStock.ts'),/setInterval|\.channel\(/);
});
test('SQL is transactional, private by default, guarded and does not rewrite existing stock at install time',()=>{
  assert.match(sql,/begin;/);assert.match(sql,/commit;/);assert.match(sql,/md5\(p.prosrc\)/);
  assert.match(sql,/can_edit_list_item/);assert.match(sql,/is_equipment_list_manager/);
  assert.match(sql,/from public,anon,authenticated/);assert.match(sql,/revoke all on function public.hems_maintenance_available\(uuid,text,uuid,uuid\) from public,anon/);
  assert.match(sql,/daterange\(\(now\(\) at time zone 'Asia\/Dubai'\)::date,null,'\[\)'\)/);assert.match(sql,/pg_advisory_xact_lock\(742193,1\)/);
  assert.doesNotMatch(sql,/disable trigger|disable row level|drop policy|alter policy|session_replication_role/i);
  assert.doesNotMatch(sql,/create or replace function public\.(hems_pending_window_totals|hems_repair_led_issue|hems_save_led_panel_summary|receive_maintenance_list_item)/i);
  assert.match(sql,/maintenance_available_v1/);assert.match(sql,/from_maintenance/);
});
function patched(name){const start=sql.indexOf('CREATE OR REPLACE FUNCTION public.'+name+'(');assert(start>=0,name);
  const a=sql.indexOf('AS $function$',start)+'AS $function$'.length,b=sql.indexOf('$function$',a);return sql.slice(a,b);}
test('only the maintenance branch changes: other dispatch logic, roles, KSA and reservations are byte-preserved',()=>{
  const original=live.functions.find(f=>f.name==='approve_and_dispatch_equipment_list(uuid)').definition;
  const old=original.slice(original.indexOf('AS $function$')+'AS $function$'.length,original.lastIndexOf('$function$'));
  const now=patched('approve_and_dispatch_equipment_list');
  const marker="  if exists (\n    select 1 from public.equipment_list_items\n    where list_id = p_list_id\n      and inventory_record_type not in ('unit', 'item', 'matrix_model', 'matrix_row')";
  assert.equal(now.slice(now.indexOf(marker)),old.slice(old.indexOf(marker)));
  const begin=old.indexOf('  -- Maintenance dispatch tracks');
  assert.equal(now.slice(0,now.indexOf('  -- HEMS_MAINTENANCE_AVAILABLE_V1')).replace(
    "  v_maintenance_origins jsonb := '{}'::jsonb;\n  v_repair_choice record;\n  v_from_available integer;\n",''),old.slice(0,begin));
});
test('Tested retains the original auth/stock/history code; only old-report release budget changes',()=>{
  const original=live.functions.find(f=>f.name==='test_maintenance_list_item(uuid)').definition;
  const old=original.slice(original.indexOf('AS $function$')+'AS $function$'.length,original.lastIndexOf('$function$'));
  const replacement="   -- HEMS_MAINTENANCE_AVAILABLE_V1: fresh Available panels do not repair old report issues.\n   -- Untagged historical requests retain their exact original ledger behavior.\n   v_left:=least(v_qty,greatest(0,coalesce((r.metadata#>>'{maintenance_available_v1,from_maintenance}')::integer,r.quantity)-r.tested_quantity));";
  assert.equal(patched('test_maintenance_list_item').replace(replacement,'   v_left:=v_qty;'),old);
  assert.equal(crypto.createHash('md5').update(old).digest('hex'),live.functions.find(f=>f.name==='test_maintenance_list_item(uuid)').source_md5);
});
