const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader}=require('./helpers/assistant-harness.cjs');
const calendar=require('../lib/calendarEvents.ts');
const next=(id,branch='dubai',more={})=>({id,title:id,venue:'Venue',event_type:'local_event',start_date:'2026-12-27',end_date:'2027-01-01',branch_id:branch,...more});
const tick=()=>new Promise(setImmediate),jsx=(type,props)=>({type,props});
function nodes(tree,check){const out=[];function visit(n){if(Array.isArray(n))return n.forEach(visit);if(!n||typeof n!=='object')return;if(check(n))out.push(n);visit(n.props?.children);}visit(tree);return out;}
function picker(options={}){
 const values=[],effects=[],calls=[],changes=[],late=[],handlers=new Map();let cursor=0,destroyed=false,owner='owner',branch=options.branch||'dubai',now=options.now||'2026-12-24T08:00:00Z';
 let rows=options.rows||[next('past',branch,{start_date:'2026-12-01',end_date:'2026-12-23'}),next('ongoing',branch,{start_date:'2026-12-20',end_date:'2026-12-24'}),next('future',branch),next('hire',branch,{event_type:'dry_hire'}),next('other',branch==='dubai'?'ksa':'dubai')];
 const react={useState(initial){const i=cursor++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],next=>{if(destroyed)late.push(i);values[i]=typeof next==='function'?next(values[i]):next;}];},
  useRef(value){return values[cursor++]??={current:value};},useMemo(fn,deps){const i=cursor++,old=values[i];if(!old||deps.some((v,n)=>v!==old.deps[n]))values[i]={deps,value:fn()};return values[i].value;},
  useEffect(fn,deps){const i=cursor++,old=values[i];if(!old||deps.some((v,n)=>v!==old.deps[n])){values[i]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();values[i].cleanup=fn();});}}};
 const browser={setTimeout,clearTimeout,addEventListener(name,fn){if(!handlers.has(name))handlers.set(name,new Set());handlers.get(name).add(fn);},removeEventListener(name,fn){handlers.get(name)?.delete(fn);}};
 const client={from(table){assert.equal(table,'hems_calendar_events');const call={table,methods:[]};calls.push(call);let one=false;
  const query=new Proxy({},{get(_,name){return(...args)=>{call.methods.push([name,...args]);if(name==='maybeSingle')one=true;
   if(name==='abortSignal'){
    call.signal=args[0];if(options.read)return options.read(call,one);
    const id=call.methods.find(m=>m[0]==='eq'&&m[1]==='id')?.[2];
    return Promise.resolve({data:one?rows.find(row=>row.id===id)||null:rows,error:null});
   }return query;};}});return query;
 }};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}}
 const Component=loader({react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:(_,key)=>key}),'@/lib/supabase/client':{createClient:()=>client},'@/lib/authStore':{getUserId:()=>owner},'@/lib/offline':{isOffline:()=>false},'@/lib/branchScope':{workspaceBranch:()=>branch}},
  {window:browser,Date:Clock})('components/CalendarEventPicker.tsx').default;
 const app={calls,changes,late,render(){cursor=0;const tree=Component({owner:options.owner||'owner',listType:'local_event',upcomingOnly:true,required:true,value:options.value||null,onChange:e=>{changes.push(e);options.value=e;}});effects.splice(0).forEach(fn=>fn());return tree;},
  owner:value=>{owner=value;},rows:value=>{rows=value;},now:value=>{now=value;},emit:name=>{for(const fn of handlers.get(name)||[])fn();},unmount(){destroyed=true;for(const value of values)value?.cleanup?.();}};
 return app;
}
test('the required dropdown requests nearest ongoing/upcoming Local Events in its branch, never past events or Dry Hire',async()=>{
 for(const branch of ['dubai','ksa']){
  const app=picker({branch});app.render();await tick();const tree=app.render(),query=app.calls[0];
  assert.equal(query.methods.find(m=>m[0]==='select')[1],calendar.CALENDAR_BRANCH_EVENT_SELECT);
  assert.deepEqual(query.methods.find(m=>m[0]==='eq'),['eq','branch_id',branch]);assert.deepEqual(query.methods.find(m=>m[0]==='gte'),['gte','end_date','2026-12-24']);
  assert.deepEqual(query.methods.find(m=>m[0]==='order'&&m[1]==='start_date'),['order','start_date',{ascending:true}]);
  assert.deepEqual(nodes(tree,n=>n.type==='option'&&n.props.value).map(n=>n.props.value),['ongoing','future']);
  assert.equal(nodes(tree,n=>n.type==='select')[0].props.required,true);assert.equal(nodes(tree,n=>n.type==='option'&&n.props.value==='')[0].props.disabled,true);
  assert.ok(!JSON.stringify(tree).includes('manual entry'));app.unmount();
 }
});
test('the date cutoff uses the branch timezone and clears an event that finished before the new day',async()=>{
 for(const [branch,ids]of [['dubai',['future']],['ksa',['ongoing','future']]]){
  const app=picker({branch,now:'2026-12-24T20:30:00Z'});app.render();await tick();assert.deepEqual(nodes(app.render(),n=>n.type==='option'&&n.props.value).map(n=>n.props.value),ids);app.unmount();
 }
 const ongoing=next('ongoing','dubai',{start_date:'2026-12-20',end_date:'2026-12-24'}),app=picker({value:ongoing});app.render();await tick();app.render();
 app.now('2026-12-24T20:30:00Z');app.emit('focus');app.render();await tick();const tree=app.render();assert.equal(app.changes.at(-1),null);assert.ok(!nodes(tree,n=>n.type==='option'&&n.props.value==='ongoing').length);app.unmount();
});
test('calendar updates refresh a selected event and remove a deleted selection instead of keeping a stale option',async()=>{
 const selected=next('future'),app=picker({value:selected});app.render();await tick();app.render();
 app.rows([next('future','dubai',{title:'Updated name',start_date:'2026-12-28'})]);app.emit(calendar.CALENDAR_EVENTS_EVENT);app.render();await tick();app.render();assert.equal(app.changes.at(-1).title,'Updated name');
 app.rows([]);app.emit(calendar.CALENDAR_EVENTS_EVENT);app.render();await tick();const tree=app.render();assert.equal(app.changes.at(-1),null);assert.equal(nodes(tree,n=>n.type==='option'&&n.props.value).length,0);app.unmount();
});
test('a late response from another account or after unmount cannot populate event choices',async()=>{
 for(const change of ['owner','unmount']){
  let resolve;const app=picker({read:()=>new Promise(done=>{resolve=done;})});app.render();
  if(change==='owner')app.owner('different');else app.unmount();resolve({data:[next('future')],error:null});await tick();
  assert.equal(app.late.length,0);if(change==='owner'){assert.equal(nodes(app.render(),n=>n.type==='option'&&n.props.value).length,0);app.unmount();}
 }
});
