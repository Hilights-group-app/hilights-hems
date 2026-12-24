const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader}=require('./helpers/assistant-harness.cjs');
const load=loader(),schedule=load('lib/eventSchedule.ts'),{calendarSelectedEntry,calendarSelectionLabel}=load('lib/calendarSelection.ts');
const event=(id='plan',more={})=>({id,title:'Event '+id,venue:'Venue',start_date:'2026-12-24',end_date:'2026-12-26',event_type:'local_event',schedule_revision:4,...more});
test('default selection handles ongoing, next, explicit past, invalid dates, midnight carryover and an empty season',()=>{
 const entries=schedule.mergeScheduleEvents([], [event('past',{start_date:'2026-12-01',end_date:'2026-12-03'}),event('next',{start_date:'2026-12-27',end_date:'2026-12-28'}),event('now')]);
 assert.equal(calendarSelectedEntry(entries,'','2026-12-24').id,'event:now');
 assert.equal(calendarSelectedEntry(entries,'','2026-12-26').id,'event:now');
 assert.equal(calendarSelectedEntry(entries,'','2026-12-27').id,'event:next');
 assert.equal(calendarSelectedEntry(entries,'event:past','2026-12-24').id,'event:past');
 assert.equal(calendarSelectedEntry(entries,'missing','2026-12-24').id,'event:now');
 assert.equal(calendarSelectedEntry(entries,'','2027-01-01'),null);
 const overnight={...entries[2],scheduleMode:'daily',scheduleRows:[{date:'2026-12-23',phase:'show',end_next_day:true}]};
 assert.equal(calendarSelectedEntry([overnight],'','2026-12-24').id,overnight.id);
 assert.equal(calendarSelectionLabel(overnight,'2026-12-24'),'Ongoing event');
 assert.equal(calendarSelectedEntry([{...entries[2],start:'2026-12-26',end:'2026-12-20'}],'','2026-12-24'),null);
});

function harness(){
 let cursor=0,destroyed=false;const values=[],effects=[],late=[];
 const react={useState(initial){const i=cursor++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],next=>{if(destroyed)late.push(i);values[i]=typeof next==='function'?next(values[i]):next;}];},
 useRef(initial){return values[cursor++]??={current:initial};},
 useMemo(fn,deps){const i=cursor++,old=values[i];if(!old||deps.some((v,n)=>v!==old.deps[n]))values[i]={deps,value:fn()};return values[i].value;},
 useEffect(fn,deps){const i=cursor++,old=values[i];if(!old||deps.some((v,n)=>v!==old.deps[n])){values[i]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();values[i].cleanup=fn();});}}};
 return{react,late,render(fn){cursor=0;const value=fn();effects.splice(0).forEach(fn=>fn());return value;},unmount(){destroyed=true;for(const value of values)value?.cleanup?.();}};
}
function app(options={}){
 const h=harness(),calls=[],deleted=[],events=[];let sequence=0,owner='owner',branch='dubai',allowed=options.allowed!==false,offline=false;
 const client={rpc(name,args){const call={name,args};calls.push(call);return{abortSignal(signal){call.signal=signal;return options.send?options.send(name,args,calls.length):Promise.resolve({data:name==='hems_calendar_event_schedule'?{event:event(args.p_event_id),can_edit:true,days:[]}:{deleted:true,event_id:args.p_event_id,request_id:args.p_request_id,branch},error:null});}};}};
 const hook=loader({react:h.react,'@/lib/supabase/client':{createClient:()=>client},'@/lib/browserId':{createBrowserId:()=>`delete-${++sequence}`},'@/lib/offline':{isOffline:()=>offline}},
  {window:{setTimeout,clearTimeout,dispatchEvent:event=>events.push(event.type)}})('lib/useCalendarEventDelete.ts').useCalendarEventDelete;
 const render=()=>h.render(()=>hook(owner,branch,allowed,event=>deleted.push(event)));
 render();
 return{calls,deleted,events,render,unmount:()=>h.unmount(),late:h.late,owner:next=>{owner=next;},branch:next=>{branch=next;},access:next=>{allowed=next;},offline:next=>{offline=next;}};
}
test('Delete first reads the latest event, Cancel sends no write, and Confirm uses that exact ID and revision',async()=>{
 const a=app();await a.render().prepare('chosen');let state=a.render();assert.equal(state.pending.event.id,'chosen');assert.equal(a.calls.length,1);assert.equal(a.calls[0].name,'hems_calendar_event_schedule');
 assert.equal(state.cancel(),true);await a.render().confirm();assert.equal(a.calls.length,1);
 await a.render().prepare('chosen');await a.render().confirm();
 assert.deepEqual(a.calls[2].args,{p_event_id:'chosen',p_expected_revision:4,p_request_id:'delete-2'});
 assert.equal(a.deleted.length,1);assert.equal(a.deleted[0].id,'chosen');assert.deepEqual(a.events,['hems:calendar-events-change']);assert.equal(a.render().pending,null);a.unmount();
});
test('an uncertain deletion blocks other actions and retries the same nonce instead of starting a second deletion',async()=>{
 let writes=0;const a=app({send:async(name,args)=>{
  if(name==='hems_calendar_event_schedule')return{data:{event:event(args.p_event_id),can_edit:true,days:[]},error:null};
  if(!writes++)throw new Error('Failed to fetch');
  return{data:{deleted:true,event_id:args.p_event_id,request_id:args.p_request_id,branch:'dubai'},error:null};
 }});
 await a.render().prepare('plan');await a.render().confirm();assert.equal(a.render().uncertain,true);assert.equal(a.render().cancel(),false);
 await a.render().prepare('other');assert.equal(a.calls.length,2);assert.equal(a.deleted.length,0);
 await a.render().confirm();assert.deepEqual(a.calls[2].args,a.calls[1].args);assert.equal(a.deleted.length,1);assert.equal(a.render().uncertain,false);a.unmount();
});
test('a stale confirmation requires a fresh read; a newer revision cannot be deleted by an old preview',async()=>{
 let revision=4,conflict=true;const a=app({send:async(name,args)=>name==='hems_calendar_event_schedule'?{data:{event:event(args.p_event_id,{schedule_revision:revision}),can_edit:true,days:[]},error:null}
  :conflict?{data:null,error:{code:'40001',message:'Another user changed this event.'}}:{data:{deleted:true,event_id:args.p_event_id,request_id:args.p_request_id,branch:'dubai'},error:null}});
 await a.render().prepare('plan');await a.render().confirm();assert.equal(a.render().blocked,true);assert.equal(a.render().uncertain,false);
 await a.render().confirm();assert.equal(a.calls.length,2);revision=5;conflict=false;
 await a.render().prepare('plan');await a.render().confirm();assert.equal(a.calls[3].args.p_expected_revision,5);assert.equal(a.calls[3].args.p_request_id,'delete-2');assert.equal(a.deleted.length,1);a.unmount();
});
test('permissions, offline state and a read-only server response prevent deletion',async()=>{
 const a=app({allowed:false});await a.render().prepare('plan');assert.equal(a.calls.length,0);a.access(true);a.render();a.offline(true);await a.render().prepare('plan');assert.equal(a.calls.length,0);
 a.offline(false);await a.render().prepare('plan');a.access(false);a.render();await a.render().confirm();assert.equal(a.calls.length,1);a.unmount();
 const denied=app({send:async()=>({data:{event:event(),days:[],can_edit:false},error:null})});await denied.render().prepare('plan');await denied.render().confirm();assert.equal(denied.calls.length,1);assert.equal(denied.render().pending,null);assert.match(denied.render().error,/Only Admin/);denied.unmount();
});
test('late reads and writes cannot populate another account/branch or an unmounted page',async()=>{
 for(const change of ['owner','branch','unmount']){
  let finish;const a=app({send:()=>new Promise(resolve=>{finish=()=>resolve({data:{event:event(),can_edit:true,days:[]},error:null});})});
  const pending=a.render().prepare('plan');if(change==='unmount')a.unmount();else{a[change](change==='branch'?'ksa':'other');a.render();}
  finish();await pending;assert.equal(a.calls[0].signal.aborted,true);assert.equal(a.late.length,0);assert.equal(a.deleted.length,0);if(change!=='unmount'){assert.equal(a.render().pending,null);a.unmount();}
 }
 let finish;const a=app({send:(name,args)=>name==='hems_calendar_event_schedule'?Promise.resolve({data:{event:event(),can_edit:true,days:[]},error:null}):new Promise(resolve=>{finish=()=>resolve({data:{deleted:true,event_id:args.p_event_id,request_id:args.p_request_id,branch:'dubai'},error:null});})});
 await a.render().prepare('plan');const write=a.render().confirm();a.owner('other');a.render();finish();await write;assert.equal(a.deleted.length,0);assert.equal(a.render().pending,null);a.unmount();
});

test('the confirmation names the exact event and requires a separate Confirm click; uncertain retries cannot be canceled',()=>{
 const jsx=(type,props)=>({type,props});
 const Component=loader({'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({},{get:(_,key)=>key})})('components/EventScheduleDeleteEvent.tsx').default;
 function nodes(tree,check){const out=[];function walk(node){if(Array.isArray(node))return node.forEach(walk);if(!node||typeof node!=='object')return;if(check(node))out.push(node);walk(node.props?.children);}walk(tree);return out;}
 let writes=0,canceled=0;const deletion={pending:{event:event('chosen'),revision:4,requestId:'same-request'},loading:false,saving:false,uncertain:false,blocked:false,error:'',confirm(){writes++;},cancel(){canceled++;}};
 let tree=Component({deletion,enabled:true});assert.match(JSON.stringify(tree),/Event chosen/);assert.equal(writes,0);
 const confirm=nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Confirm delete'))[0];assert.equal(confirm.props.disabled,false);confirm.props.onClick();assert.equal(writes,1);
 nodes(tree,n=>n.type==='button'&&n.props.children==='Cancel')[0].props.onClick();assert.equal(canceled,1);
 tree=Component({deletion:{...deletion,uncertain:true},enabled:true});assert.equal(nodes(tree,n=>n.type==='button'&&n.props.children==='Cancel').length,0);assert.match(JSON.stringify(tree),/Check \/ Retry deletion/);
 tree=Component({deletion,enabled:false});assert.equal(nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Confirm delete'))[0].props.disabled,true);
});
