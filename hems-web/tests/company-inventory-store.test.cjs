const {test}=require('node:test'),assert=require('node:assert/strict'),{loader}=require('./helpers/assistant-harness.cjs');
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
function environment(){
 let owner='alice',branch='dubai',resolve,calls=0,unsubscribe=[];const window=new EventTarget(),document=new EventTarget();document.visibilityState='visible';
 const load=loader({react:{useSyncExternalStore:(subscribe,get)=>{unsubscribe.push(subscribe(()=>{}));return get();}},'@/lib/authStore':{getUserId:()=>owner},'@/lib/branchScope':{workspaceBranch:()=>branch},'@/lib/supabase/client':{createClient:()=>({rpc:()=>{calls++;return{abortSignal:()=>new Promise(done=>resolve=done)}}})}}, {window,document,navigator:{onLine:true},setInterval:()=>1,clearInterval(){}});
 const api=load('lib/useCompanyInventoryTotals.ts');return{api,get calls(){return calls;},owner(value){owner=value;},branch(value){branch=value;},reply(value){resolve({data:{version:1,branch,rows:value},error:null});},stop(){unsubscribe.forEach(fn=>fn());}};
}
const row={record_type:'item',record_id:'fixture',local_total:70,peer_total:0,total:70};
test('many mounted cards share one read; account switches reject in-flight stock from the prior account',async()=>{
 const e=environment();for(let i=0;i<30;i++)e.api.useCompanyInventoryTotals('item','fixture');assert.equal(e.calls,1);
 e.reply([row]);await flush();assert.deepEqual(e.api.useCompanyInventoryTotals('item','fixture'),row);assert.equal(e.calls,1);
 const check=e.api.refreshCompanyInventoryTotals();e.owner('bob');e.api.useCompanyInventoryTotals('item','fixture');e.reply([row]);await check;await flush();
 assert.equal(e.api.useCompanyInventoryTotals('item','fixture'),undefined);assert.equal(e.calls,3);
 e.reply([{...row,local_total:0,peer_total:0,total:0}]);await flush();assert.equal(e.api.useCompanyInventoryTotals('item','fixture').local_total,0);e.stop();
});
test('invalid totals do not become fake zero peer quantities or keep obsolete global counts',async()=>{
 const e=environment();e.api.useCompanyInventoryTotals('item','fixture');e.reply([row]);await flush();
 const check=e.api.refreshCompanyInventoryTotals();e.reply([{...row,total:999}]);await check;
 assert.equal(e.api.useCompanyInventoryTotals('item','fixture'),undefined);e.stop();
});
test('a post-write refresh waits for an older in-flight read, then reads the new cable quantity',async()=>{
 const e=environment();e.branch('ksa');e.api.useCompanyInventoryTotals('matrix_model','cable');
 const zero={record_type:'matrix_model',record_id:'cable',local_total:0,peer_total:0,total:0};
 const done=e.api.refreshCompanyInventoryTotalsAfterWrite();assert.equal(e.calls,1);
 e.reply([zero]);await flush();assert.equal(e.calls,2);
 e.reply([{...zero,local_total:10,total:10}]);await done;
 assert.equal(e.api.useCompanyInventoryTotals('matrix_model','cable').local_total,10);e.stop();
});
