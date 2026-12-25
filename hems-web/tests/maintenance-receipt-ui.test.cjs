const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const rules=require('../lib/maintenanceReceipt.ts'),reminders=require('../lib/maintenanceReminder.ts');
const root=path.resolve(__dirname,'..'),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const request=(more={})=>({id:id(100),list_id:id(101),display_name:'Absen PL2.9',serial_number:null,quantity:10,received_quantity:0,tested_quantity:0,status:'sent',...more});
function nodes(tree,predicate){const out=[];function visit(n){if(Array.isArray(n))return n.forEach(visit);if(!n||typeof n!=='object')return;if(predicate(n))out.push(n);visit(n.props?.children);}visit(tree);return out;}
const settle=async()=>{for(let n=0;n<20;n++)await Promise.resolve();await new Promise(setImmediate);};
function harness(file,options={}){
 const ctx={owner:id(1),branch:'dubai',role:'head',allowed:true,visible:true,offline:false,anotherDialog:false,now:Date.parse('2026-12-24T10:00:00Z'),...options.ctx};
 const state=[],effects=[],cleanup=[],calls=[],signals=[],intervals=new Map(),storage=options.storage||new Map();let cursor=0,sequence=0,nonce=0,saved=0,closed=0,refreshed=0;
 const react={useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v;}];},useRef(value){const i=cursor++;return state[i]??={current:value};},
  useEffect(fn,deps){const i=cursor++,old=state[i];if(!old||!deps||deps.some((v,n)=>v!==old[n])){state[i]=deps;effects.push(()=>{cleanup[i]?.();cleanup[i]=fn();});}},useMemo:fn=>fn()};
 const browser={setTimeout,clearTimeout,setInterval(fn){const i=++sequence;intervals.set(i,fn);return i;},clearInterval:i=>intervals.delete(i),addEventListener(){},removeEventListener(){},dispatchEvent:event=>{signals.push(event.type);}};
 const document={body:{},get visibilityState(){return ctx.visible?'visible':'hidden';},querySelector:()=>ctx.anotherDialog?{}:null,addEventListener(){},removeEventListener(){}};
 const globals={window:browser,document,sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},Date:class extends Date{static now(){return ctx.now;}},Event};
 const req=options.request||request(),inbox={tasks:[],revision:0,scope:{owner:ctx.owner,branch:ctx.branch,checkedAt:ctx.now},...options.inbox};
 const receipt=p=>({version:1,receipt_id:p.p_receipt_id,request_id:p.p_request_id,list_id:req.list_id,branch:ctx.branch,quantity:p.p_quantity,received_quantity:p.p_expected_received+p.p_quantity,tested_quantity:p.p_expected_tested,outstanding_quantity:req.quantity-p.p_expected_received-p.p_quantity,status:'received'});
 const imports={react,'react/jsx-runtime':{jsx:(type,props,key)=>({type,props,key}),jsxs:(type,props,key)=>({type,props,key})},'react-dom':{createPortal:children=>children},'next/link':{__esModule:true,default:'Link'},'lucide-react':new Proxy({},{get:(_,name)=>name}),
  '@/lib/authStore':{getUserId:()=>ctx.owner,getUserRole:()=>ctx.role,canManageEquipmentLists:()=>ctx.allowed},'@/lib/branchScope':{workspaceBranch:()=>ctx.branch},'@/lib/offline':{isOffline:()=>ctx.offline},'@/lib/browserId':{createBrowserId:()=>id(700+ ++nonce)},
  '@/lib/maintenanceReceipt':rules,'@/lib/maintenanceReminder':reminders,'@/lib/useModalFocus':{useModalFocus(){}},'@/components/ActionNotificationsProvider':{useActionNotifications:()=>inbox},
  '@/lib/supabase/client':{createClient:()=>({rpc(name,payload){calls.push({name,payload:{...payload}});return{abortSignal:async()=>options.rpc?options.rpc(payload,calls.length):{data:receipt(payload),error:null}};}})}
 };
 const exports={},source=fs.readFileSync(path.join(root,file),'utf8')+(options.expose?'\nexport {ScopedTestingReminder,TestingReminderWindow};':'');
 new Function('require','exports',...Object.keys(globals),ts.transpileModule(source,{compilerOptions:{module:1,target:9,jsx:4}}).outputText)(name=>imports[name]??assert.fail(name),exports,...Object.values(globals));
 const Component=exports[options.name||'default'];
 const props=options.props||{request:req,reference:'MR-TEST',allowed:options.allowed!==false,onClose(){closed++;},async onSaved(){saved++;return false;},async onRefresh(){refreshed++;return true;}};
 const app={ctx,inbox,props,storage,calls,signals,receipt,render(){let tree;for(let n=0;n<3;n++){cursor=0;tree=Component(props);for(const effect of effects.splice(0))effect();}return tree;},input(value){nodes(app.render(),n=>n.type==='input')[0].props.onChange({target:{value}});},submit(){nodes(app.render(),n=>n.type==='form')[0].props.onSubmit({preventDefault(){}});},advance(ms){ctx.now+=ms;for(const fn of intervals.values())fn();},cleanup(){for(const fn of cleanup)fn?.();},get saved(){return saved;},get closed(){return closed;},get refreshed(){return refreshed;}};
 return app;
}
const testing=(n=100,quantity=3)=>({id:'testing:'+id(n),kind:'testing',title:'RECEIVED - TESTING REQUIRED',message:`MR-TEST - Absen PL2.9 - ${quantity} pcs waiting to be tested`,href:'/inventory/lists/'+id(101),created_at:'2026-12-24'});

test('maintenance counts distinguish supplier stock, cumulative receipts and quantities awaiting test',()=>{
 assert.deepEqual(rules.maintenanceReceiptCounts(request({received_quantity:5,tested_quantity:2})),{total:10,received:5,tested:2,atRepair:5,awaitingTest:3});
 for(const input of ['','0','-1','2.5','1e2','11'])assert.throws(()=>rules.maintenanceReceiptAmount(request(),input));
 assert.equal(rules.maintenanceReceiptAmount(request({received_quantity:6}),'4'),4);
 assert.throws(()=>rules.maintenanceReceiptCounts(request({received_quantity:2,tested_quantity:3})));
 assert.deepEqual(rules.maintenanceTestPayload(request({received_quantity:4,tested_quantity:2})),{p_request_id:id(100),p_expected_received:4,p_expected_tested:2});
});
test('the real Received form requires the batch quantity, sends expected counters and never calls the old receive-all RPC',async()=>{
 const app=harness('components/MaintenanceReceiptDialog.tsx');app.render();app.submit();await settle();assert.equal(app.calls.length,0);
 app.input('3');assert.equal(nodes(app.render(),n=>n.props?.['aria-live']==='polite')[0].props.children.join(''),'3/10 received · 7 still at repair company');app.submit();await settle();
 assert.equal(app.calls.length,1);assert.equal(app.calls[0].name,'hems_receive_maintenance_quantity');
 assert.deepEqual(app.calls[0].payload,{p_request_id:id(100),p_quantity:3,p_expected_received:0,p_expected_tested:0,p_receipt_id:id(702)});
 assert.equal(app.saved,1);app.submit();await settle();assert.equal(app.calls.length,1,'a confirmed receipt cannot be sent again');app.cleanup();
});
test('an already partly tested repair receives a new batch against its exact current totals',async()=>{
 const app=harness('components/MaintenanceReceiptDialog.tsx',{request:request({received_quantity:4,tested_quantity:4})});app.render();app.input('2');app.submit();await settle();
 assert.equal(app.calls[0].payload.p_expected_received,4);assert.equal(app.calls[0].payload.p_expected_tested,4);assert.equal(app.calls[0].payload.p_quantity,2);app.cleanup();
});
test('double clicks share one receipt and an uncertain retry keeps the same nonce and quantity',async()=>{
 let resolve;const slow=harness('components/MaintenanceReceiptDialog.tsx',{rpc:p=>new Promise(yes=>{resolve=()=>yes({data:slow.receipt(p),error:null});})});slow.render();slow.input('2');slow.submit();slow.submit();assert.equal(slow.calls.length,1);resolve();await settle();assert.equal(slow.saved,1);slow.cleanup();
 const app=harness('components/MaintenanceReceiptDialog.tsx',{rpc:(p,n)=>n===1?Promise.reject(new TypeError('Failed to fetch')):{data:app.receipt(p),error:null}});app.render();app.input('2');app.submit();await settle();
 assert.match(JSON.stringify(app.render()),/Check \/ Retry receipt/);assert.equal(nodes(app.render(),n=>n.type==='input')[0].props.disabled,true);
 app.submit();await settle();assert.equal(app.saved,1);assert.deepEqual(app.calls[0],app.calls[1]);app.cleanup();
});
test('conflicts require refresh, missing SQL never falls back to receiving all, and lost access/offline sends no receipt',async()=>{
 for(const code of ['40001','PGRST202']){
  const app=harness('components/MaintenanceReceiptDialog.tsx',{rpc:async()=>({data:null,error:{code,message:'Changed'}})});app.render();app.input('2');app.submit();await settle();
  assert.equal(app.saved,0);assert.equal(app.calls.length,1);assert.equal(app.calls[0].name,'hems_receive_maintenance_quantity');
  if(code==='40001'){nodes(app.render(),n=>n.type==='button'&&n.props.children==='Refresh repair progress')[0].props.onClick();await settle();assert.equal(app.refreshed,1);assert.equal(app.closed,1);}
  app.cleanup();
 }
 for(const option of [{allowed:false},{ctx:{offline:true}},{ctx:{allowed:false}}]){const app=harness('components/MaintenanceReceiptDialog.tsx',option);app.render();app.input('1');app.submit();await settle();assert.equal(app.calls.length,0);app.cleanup();}
});
test('late replies after a different account or unmount do not acknowledge another user’s receipt',async()=>{
 for(const unmount of [false,true]){let resolve;const app=harness('components/MaintenanceReceiptDialog.tsx',{rpc:p=>new Promise(yes=>{resolve=()=>yes({data:app.receipt(p),error:null});})});app.render();app.input('2');app.submit();if(unmount)app.cleanup();else app.ctx.owner=id(2);resolve();await settle();assert.equal(app.saved,0);app.cleanup();}
});
test('reminder dismissal is scoped, bounded to five minutes and a new pending batch bypasses an older dismissal',()=>{
 const tasks=[testing()],now=1000000,dismiss={signature:reminders.maintenanceReminderSignature(tasks),until:now+reminders.MAINTENANCE_REMINDER_DELAY};
 assert.equal(reminders.maintenanceReminderDue(tasks,dismiss,now),false);assert.equal(reminders.maintenanceReminderDue(tasks,dismiss,dismiss.until),true);
 assert.equal(reminders.maintenanceReminderDue([testing(100,4)],dismiss,now),true);assert.equal(reminders.maintenanceReminderDue([],dismiss,now),false);
 assert.equal(reminders.maintenanceReminderDue([{...testing(),created_at:'2026-12-25'}],dismiss,now),true,'a later equal-size batch is a new reminder');
 assert.equal(reminders.readMaintenanceReminderDismissal('{broken',now),null);assert.equal(reminders.readMaintenanceReminderDismissal(JSON.stringify({...dismiss,until:now+999999999}),now),null);
 assert.equal(reminders.maintenanceTestingTasks([{...testing(),kind:'approval'},{...testing(),href:'javascript:alert(1)'},testing()]).length,1);
});
test('the rendered reminder reappears after a fresh server check, vanishes after Tested, and never writes a dismissal to the database',()=>{
 const props={scope:{owner:id(1),branch:'dubai',checkedAt:Date.parse('2026-12-24T10:00:00Z')},tasks:[testing()]};
 const app=harness('components/MaintenanceTestingReminder.tsx',{expose:true,name:'ScopedTestingReminder',props});let tree=app.render();assert.equal(tree.type.name,'TestingReminderWindow');tree.props.onClose();assert.equal(app.render(),null);
 app.advance(299999);assert.equal(app.render(),null);assert.equal(app.signals.length,0);
 app.advance(1);assert.equal(app.render(),null,'stale inbox must be rechecked before reopening');assert.deepEqual(app.signals,['hems:maintenance-requests-change']);
 props.scope.checkedAt=app.ctx.now;tree=app.render();assert.equal(tree.type.name,'TestingReminderWindow');props.tasks=[];assert.equal(app.render(),null);assert.equal(app.calls.length,0);app.cleanup();
});
test('the reminder targets authorized testers in the correct owner/branch, and its window links to the list without marking Tested',()=>{
 const app=harness('components/MaintenanceTestingReminder.tsx',{inbox:{tasks:[testing()]}});assert.ok(app.render());
 for(const role of ['viewer','warehouse_manager','project_manager']){app.ctx.role=role;assert.equal(app.render(),null);}app.ctx.role='head';
 app.inbox.scope.branch='ksa';assert.equal(app.render(),null);app.inbox.scope.branch='dubai';app.inbox.scope.owner=id(2);assert.equal(app.render(),null);
 const window=harness('components/MaintenanceTestingReminder.tsx',{expose:true,name:'TestingReminderWindow',props:{branch:'dubai',tasks:[testing()],onClose(){}}});
 const tree=window.render();assert.match(JSON.stringify(tree),/3 pcs waiting/);assert.equal(nodes(tree,n=>n.type==='Link')[0].props.href,'/inventory/lists/'+id(101));
 assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Close').length,1);assert.equal(window.calls.length,0);app.cleanup();window.cleanup();
});
test('hidden/offline views and another modal defer the popup; a newer batch can open without waiting five minutes',()=>{
 const props={scope:{owner:id(1),branch:'ksa',checkedAt:Date.parse('2026-12-24T10:00:00Z')},tasks:[testing()]};
 const app=harness('components/MaintenanceTestingReminder.tsx',{expose:true,name:'ScopedTestingReminder',props,ctx:{branch:'ksa'}});
 app.ctx.offline=true;assert.equal(app.render(),null);app.ctx.offline=false;app.ctx.visible=false;assert.equal(app.render(),null);app.ctx.visible=true;app.ctx.anotherDialog=true;assert.equal(app.render(),null);app.ctx.anotherDialog=false;
 app.render().props.onClose();assert.equal(app.render(),null);props.tasks=[testing(100,5)];assert.ok(app.render());app.cleanup();
});
