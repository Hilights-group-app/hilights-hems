// Standalone planning and legacy compatibility. No credentials, network or live DB writes.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {stripTypeScriptTypes}=require('node:module');
const events=require('../lib/calendarEvents.ts'),schedule=require('../lib/eventSchedule.ts');
const daily=require('../lib/calendarDailySchedule.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const tick=()=>new Promise(setImmediate);
const event=(id='plan',more={})=>({id,title:'DWTC Event',venue:'Hall 1',start_date:'2026-12-07',end_date:'2026-12-12',note:'',created_by:'owner',created_by_name:'Bechir',created_at:'2026-12-01T10:00:00Z',...more});
const list=(id='list',more={})=>({id,reference:'EV-'+id,list_type:'local_event',status:'draft',event_name:'DWTC Event',venue:'Hall 1',client_company:null,setup_date:'2026-12-06',dismantling_date:'2026-12-13',pickup_date:null,return_date:null,created_by_name:'Bechir',calendar_event_id:null,...more});
const range={start:'2026-11-30',end:'2027-01-10'};
function compile(file,imports,globals={}){
 if(file==='components/EventScheduleAddEvent.tsx'&&!imports.react)imports={react:{useState:()=>[null,()=>{}],useEffect(){}},...imports};
 const exports={};const code=ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports',...Object.keys(globals),code)(name=>imports[name]??assert.fail('Unexpected import '+name),exports,...Object.values(globals));return exports;
}
function harness(){
 let cursor=0,destroyed=false;const values=[],effects=[],late=[];
 const react={useState(initial){const at=cursor++;if(!(at in values))values[at]=typeof initial==='function'?initial():initial;return[values[at],next=>{if(destroyed)late.push(at);values[at]=typeof next==='function'?next(values[at]):next;}];},
 useRef(initial){const at=cursor++;return values[at]??={current:initial};},
 useMemo(fn,deps){const at=cursor++;if(!values[at]||deps.some((v,i)=>v!==values[at].deps[i]))values[at]={deps,value:fn()};return values[at].value;},
 useEffect(fn,deps){const at=cursor++,old=values[at];if(!old||deps.some((v,i)=>v!==old.deps[i])){values[at]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();values[at].cleanup=fn();});}}};
 return{react,late,render(fn){cursor=0;const result=fn();for(const fn of effects.splice(0))fn();return result;},unmount(){destroyed=true;for(const value of values)value?.cleanup?.();}};
}
function emitter(){const handlers=new Map();return{addEventListener(type,fn){if(!handlers.has(type))handlers.set(type,new Set());handlers.get(type).add(fn);},removeEventListener(type,fn){handlers.get(type)?.delete(fn);},dispatchEvent(event){for(const fn of handlers.get(event.type)||[])fn(event);}};}
function nodes(tree,check){const found=[];const visit=node=>{if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(check(node))found.push(node);visit(node.props?.children);};visit(tree);return found;}
const text=node=>Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):typeof node==='string'||typeof node==='number'?String(node):'';
const jsx=(type,props)=>({type,props});

test('planning payload trims input and validates real inclusive dates and bounded text',()=>{
 assert.deepEqual(events.calendarEventPayload({type:'local_event',title:' DWTC ',venue:' Hall 1 ',start:'2026-12-07',show:'2026-12-07',end:'2026-12-12',note:' Note '}),{p_title:'DWTC',p_venue:'Hall 1',p_start_date:'2026-12-07',p_end_date:'2026-12-12',p_note:'Note',p_event_type:'local_event',p_show_date:'2026-12-07'});
 for(const patch of [{title:''},{title:'x'.repeat(161)},{venue:'x'.repeat(201)},{note:'x'.repeat(2001)},{start:'2026-02-29'},{end:'2026-12-01'},{start:'12/07/2026'}])assert.throws(()=>events.calendarEventPayload({type:'local_event',title:'AIM',venue:'',start:'2026-12-07',show:'2026-12-07',end:'2026-12-12',note:'',...patch}));
 assert.ok(events.calendarEventPayload({type:'local_event',title:'AIM',venue:'',start:'2026-12-07',show:'2026-12-07',end:'2026-12-07',note:''}));
});
test('prefill is type-specific: Dry Hire company stays independent and other list types get no calendar fields',()=>{
 assert.deepEqual(events.calendarEventListFields('local_event',event()),{eventName:'DWTC Event',venue:'Hall 1',setupDate:'2026-12-07',dismantlingDate:'2026-12-12'});
 assert.deepEqual(events.calendarEventListFields('dry_hire',event()),{pickupDate:'2026-12-07',returnDate:'2026-12-12'});
 for(const type of ['transfer_out','transfer_in','internal_use','maintenance'])assert.deepEqual(events.calendarEventListFields(type,event()),{});
});
test('only explicit event IDs group lists; repeated names remain separate and missing event links remain visible',()=>{
 const lists=[list('one',{calendar_event_id:'plan'}),list('two',{list_type:'dry_hire',calendar_event_id:'plan',client_company:'Eventum',pickup_date:'2026-12-01',return_date:'2026-12-15'}),list('same-name'),list('orphan',{calendar_event_id:'unknown'})];
 const before=JSON.stringify(lists),merged=schedule.mergeScheduleEvents(lists,[event(),event('different-id')]);
 assert.equal(merged.length,4);const grouped=merged.find(entry=>entry.calendar_event_id==='plan');
 assert.equal(grouped.linkedLists.length,2);assert.equal(grouped.id,'event:plan');
 assert.equal(merged.filter(entry=>entry.source==='event').length,2);assert.ok(merged.some(entry=>entry.id==='orphan'));assert.equal(JSON.stringify(lists),before);
});
test('one event covers its actual planning/list ranges without inventing a continuous booking between gaps',()=>{
 const entry=schedule.mergeScheduleEvents([list('one',{calendar_event_id:'plan',setup_date:'2027-02-01',dismantling_date:'2027-02-02'})],[event()])[0];
 for(const day of ['2026-12-07','2026-12-12','2027-02-01','2027-02-02'])assert.ok(schedule.scheduleIncludes(entry,day));
 assert.ok(!schedule.scheduleIncludes(entry,'2027-01-15'));
});
test('calendar filters follow the same linked list for type AND status, not unrelated matching siblings',()=>{
 const merged=schedule.mergeScheduleEvents([list('local',{calendar_event_id:'plan',status:'active'}),list('hire',{calendar_event_id:'plan',list_type:'dry_hire',status:'closed',client_company:'Eventum',pickup_date:'2026-12-07',return_date:'2026-12-12'})],[event()]);
 assert.equal(schedule.filterScheduleEntries(merged,'dry_hire','closed','Eventum').length,1);
 assert.equal(schedule.filterScheduleEntries(merged,'dry_hire','active','').length,0);
 assert.equal(schedule.filterScheduleEntries(merged,'event','all','DWTC').length,1);
});

const loader=compile('lib/calendarEventData.ts',{'@/lib/calendarEvents':events,'@/lib/eventSchedule':schedule,'@/lib/calendarDailySchedule':daily}).loadCalendarSchedule;
function clientFixture({lists=[],plans=[],days=[],fail}={}){
 const calls=[];const client={rpc(name,params){const call={table:'rpc:'+name,methods:[],params};calls.push(call);return {abortSignal(signal){call.signal=signal;const error=fail?.(call);return Promise.resolve({data:error?null:lists.filter(row=>row.list_type==='dry_hire'&&['pending','active','partially_returned','closed'].includes(row.status)&&row.pickup_date<=params.p_end_date&&row.return_date>=params.p_start_date).sort((a,b)=>a.id.localeCompare(b.id)).slice(params.p_offset,params.p_offset+params.p_limit),error});}};},from(table){const call={table,methods:[]};calls.push(call);const q=new Proxy({}, {get(_,name){return(...args)=>{call.methods.push([name,...args]);if(name!=='abortSignal')return q;
 call.signal=args[0];const failure=fail?.(call);if(failure)return Promise.resolve({data:null,error:failure});
 const method=key=>call.methods.find(([name])=>name===key)?.slice(1),membership=key=>call.methods.find(([name,column])=>name==='in'&&column===key)?.[2];
 let data=table==='equipment_lists'?[...lists]:table==='hems_calendar_event_days'?[...days]:[...plans];
 if(table==='equipment_lists'){
  const eq=method('eq');if(eq)data=data.filter(row=>row[eq[0]]===eq[1]);
  if(membership('calendar_event_id'))data=data.filter(row=>membership('calendar_event_id').includes(row.calendar_event_id));
  else data=data.filter(row=>{const start=row.list_type==='dry_hire'?row.pickup_date:row.setup_date,end=row.list_type==='dry_hire'?row.return_date:row.dismantling_date;return start<=range.end&&end>=range.start;});
 }else if(table==='hems_calendar_event_days'){
  if(membership('event_id'))data=data.filter(row=>membership('event_id').includes(row.event_id));
  for(const [method,column,value]of call.methods){if(method==='gte')data=data.filter(row=>row[column]>=value);if(method==='lte')data=data.filter(row=>row[column]<=value);}
 }else if(membership('id'))data=data.filter(row=>membership('id').includes(row.id));
 else data=data.filter(row=>row.start_date<=range.end&&row.end_date>=range.start);
 const take=method('range');if(take)data=data.slice(take[0],take[1]+1);return Promise.resolve({data,error:null});};}});return q;}};
 return{client,calls};
}
test('loader keeps Local Event lists independent and reads only submitted Dry Hire metadata',async()=>{
 const f=clientFixture({lists:[list('one',{calendar_event_id:'plan'}),list('unlinked-visible',{calendar_event_id:null})],plans:[event()]});
 const result=await loader(f.client,range,new AbortController().signal);
 assert.equal(result.events.length,1);assert.equal(result.planningReady,true);assert.deepEqual(result.records,[]);
 assert.equal(schedule.mergeScheduleEvents([],result.events).length,1);
 assert.ok(f.calls.every(call=>['hems_calendar_events','rpc:hems_calendar_dry_hire_lists'].includes(call.table)));
 assert.ok(f.calls.every(call=>!JSON.stringify(call.methods).includes('calendar_event_id')));
});
test('equipment-list dates cannot pull an agenda event from outside the visible window',async()=>{
 const f=clientFixture({lists:[list('one',{calendar_event_id:'plan'})],plans:[event('plan',{start_date:'2027-02-01',end_date:'2027-02-05'})]});
 const result=await loader(f.client,range,new AbortController().signal);
 assert.equal(result.events.length,0);assert.equal(f.calls.length,2);
 assert.ok(!f.calls.some(call=>call.methods.some(([name,column])=>name==='in'&&column==='id')));
});
test('saved agenda dates and identity stay unchanged, with no linked-list expansion',async()=>{
 const f=clientFixture({lists:[list('later',{calendar_event_id:'plan',setup_date:'2027-02-01',dismantling_date:'2027-02-02'})],plans:[event()]});
 const result=await loader(f.client,range,new AbortController().signal);
 const [entry]=schedule.mergeScheduleEvents([],result.events);assert.equal(entry.id,'event:plan');assert.deepEqual(entry.linkedLists,[]);
 assert.equal(entry.start,'2026-12-07');assert.equal(entry.end,'2026-12-12');assert.equal(f.calls.length,2);
});
test('planning pagination continues beyond 200; absent schema never falls back to equipment lists',async()=>{
 const f=clientFixture({plans:Array.from({length:217},(_,i)=>event(String(i)))});
 const result=await loader(f.client,range,new AbortController().signal);assert.equal(result.events.length,217);assert.equal(result.truncated,false);
 const missing=clientFixture({lists:[list()],fail:call=>call.table==='hems_calendar_events'?{code:'42P01'}:call.methods.some(([name,value])=>name==='select'&&value.includes('calendar_event_id'))?{code:'42703'}:null});
 const old=await loader(missing.client,range,new AbortController().signal);assert.deepEqual(old.events,[]);assert.equal(old.planningReady,false);assert.match(old.setupNotice,/event-schedule-layout.sql/);
 assert.ok(missing.calls.every(call=>['hems_calendar_events','rpc:hems_calendar_dry_hire_lists'].includes(call.table)));
});
test('network / permission errors are not treated as absent setup and aborted reads never return stale data',async()=>{
 const f=clientFixture({fail:()=>({code:'42501'})});await assert.rejects(loader(f.client,range,new AbortController().signal));
 const aborted=new AbortController();aborted.abort();await assert.rejects(loader(clientFixture().client,range,aborted.signal));
});
test('standalone reads retain bounded pagination and report incomplete events or timing explicitly',async()=>{
 const many=clientFixture({plans:Array.from({length:2001},(_,index)=>event('event-'+index))});
 const capped=await loader(many.client,range,new AbortController().signal);assert.equal(capped.events.length,2000);assert.equal(capped.truncated,true);assert.equal(many.calls.filter(call=>call.table==='hems_calendar_events').length,10);
 const timed=clientFixture({plans:[event('plan',{schedule_mode:'daily'})],days:Array.from({length:6001},(_,index)=>({id:'day-'+index,event_id:'plan',event_date:'2026-12-01',phase:'show'}))});
 const rows=await loader(timed.client,range,new AbortController().signal);assert.equal(rows.days.length,6000);assert.equal(rows.truncated,true);assert.equal(timed.calls.filter(call=>call.table==='hems_calendar_event_days').length,30);
});
test('timing reads include only loaded manual events and invalid ranges never issue a query',async()=>{
 const f=clientFixture({plans:[event('plan',{schedule_mode:'daily'})],days:[{event_id:'plan',event_date:'2026-12-01',phase:'show'},{event_id:'unloaded',event_date:'2026-12-01',phase:'show'}]});
 const result=await loader(f.client,range,new AbortController().signal);assert.deepEqual(result.days.map(row=>row.event_id),['plan']);
 for(const value of [{start:'bad',end:range.end},{start:range.end,end:range.start}]){
  const empty=clientFixture();await assert.rejects(loader(empty.client,value,new AbortController().signal));assert.equal(empty.calls.length,0);
 }
});
test('submitted Dry Hires appear inclusively from Pickup to Return; drafts/cancelled/Local Event lists stay out',async()=>{
 const hires=['draft','pending','active','partially_returned','closed','cancelled'].map(status=>list(status,{list_type:'dry_hire',status,client_company:'Eventum',pickup_date:'2026-12-07',return_date:'2026-12-12'}));
 const f=clientFixture({plans:[event('manual')],lists:[...hires,list('local-only')]});
 const result=await loader(f.client,range,new AbortController().signal);
 assert.deepEqual(result.records.map(row=>row.id).sort(),['active','closed','partially_returned','pending']);
 const entries=schedule.mergeScheduleEvents(result.records,result.events);
 for(const record of result.records){const entry=entries.find(row=>row.id===record.id);assert.equal(entry.title,'Eventum');assert.ok(schedule.scheduleIncludes(entry,'2026-12-07'));assert.ok(schedule.scheduleIncludes(entry,'2026-12-12'));assert.ok(!schedule.scheduleIncludes(entry,'2026-12-13'));}
 assert.equal(f.calls.filter(call=>call.table.startsWith('rpc:')).length,1);assert.ok(!f.calls.some(call=>call.table==='equipment_list_items'||call.table==='profiles'||call.table==='equipment_lists'));
});
test('old list links never mutate manual agenda dates or merge separate Dry Hires with the same company',async()=>{
 const make=id=>list(id,{list_type:'dry_hire',status:'pending',calendar_event_id:'manual',client_company:'Eventum',pickup_date:'2026-12-01',return_date:'2026-12-20'});
 const result=await loader(clientFixture({plans:[event('manual')],lists:[make('hire-a'),make('hire-b')]}).client,range,new AbortController().signal);
 const entries=schedule.mergeScheduleEvents(result.records,result.events);assert.equal(entries.length,3);
 const manual=entries.find(row=>row.id==='event:manual');assert.deepEqual(manual.linkedLists,[]);assert.equal(manual.start,'2026-12-07');assert.ok(result.records.every(row=>row.calendar_event_id===null));
 assert.equal(schedule.submittedHireScheduleRecords([...result.records,...result.records]).length,2,'page overlap cannot duplicate a list identity');
});
test('Dry Hire projection paginates independently and its failures never masquerade as an empty successful calendar',async()=>{
 const lists=Array.from({length:217},(_,i)=>list(String(i),{list_type:'dry_hire',status:'pending',pickup_date:'2026-12-07',return_date:'2026-12-12'}));
 const f=clientFixture({lists});const result=await loader(f.client,range,new AbortController().signal);assert.equal(result.records.length,217);assert.equal(result.truncated,false);
 assert.deepEqual(f.calls.filter(call=>call.table.startsWith('rpc:')).map(call=>call.params.p_offset),[0,200]);
 for(const code of ['42501','PGRST202','42P01'])await assert.rejects(loader(clientFixture({plans:[event()],fail:call=>call.table.startsWith('rpc:')?{code}:null}).client,range,new AbortController().signal));
});
test('daily loader paginates date-scoped timing rows including overnight carryover, with no per-day or photo requests',async()=>{
 const days=Array.from({length:217},(_,index)=>({event_id:'plan-'+index,event_date:'2026-12-01',phase:'show',start_time:null,end_time:null,end_next_day:false}));
 days.unshift({event_id:'plan-0',event_date:'2026-11-29',phase:'setup',start_time:'22:00',end_time:'03:00',end_next_day:true});
 const f=clientFixture({days,plans:Array.from({length:217},(_,index)=>event('plan-'+index,{schedule_mode:'daily'}))});
 const result=await loader(f.client,range,new AbortController().signal);assert.equal(result.days.length,218);assert.equal(result.planningReady,true);
 const queries=f.calls.filter(call=>call.table==='hems_calendar_event_days');assert.equal(queries.length,3);assert.deepEqual(queries[0].methods.find(([name])=>name==='gte'),['gte','event_date','2026-11-29']);assert.deepEqual(queries[0].methods.find(([name])=>name==='select'),['select',daily.CALENDAR_DAY_SELECT]);assert.equal(result.truncated,false);
 assert.ok(queries.every(call=>call.methods.find(([name,column])=>name==='in'&&column==='event_id')[2].length<=100));
 assert.equal(new Set(result.days.map(day=>day.event_id+day.event_date+day.phase)).size,218);
 assert.ok(f.calls.every(call=>!JSON.stringify(call.methods).match(/photo|avatar|profile/)));
});
test('v2 typed events remain readable but daily editing is blocked explicitly until the new installer is run',async()=>{
 const f=clientFixture({plans:[event('typed',{event_type:'local_event',show_date:'2026-12-09'})],fail:call=>call.table==='hems_calendar_events'&&call.methods.some(([name,select])=>name==='select'&&select.includes('schedule_mode'))?{code:'42703'}:null});
 const result=await loader(f.client,range,new AbortController().signal);assert.equal(result.events.length,1);assert.equal(result.events[0].event_type,'local_event');assert.equal(result.planningReady,false);assert.match(result.setupNotice,/event-schedule-layout/);assert.equal(result.days.length,0);
});

function creator(options={}){
 const h=harness(),win={...emitter(),setTimeout,clearTimeout,confirm:()=>options.confirm!==false},calls=[],saved=[];let owner='owner',offline=false,sequence=0;
 const client={rpc(name,payload){calls.push({name,payload});return{abortSignal(signal){calls[calls.length-1].signal=signal;return options.read?options.read(payload,calls.length,name):Promise.resolve({data:createdResponse(payload),error:null});}};}};
 const hook=compile('lib/useCalendarEventForm.ts',{react:h.react,'@/lib/supabase/client':{createClient:()=>client},'@/lib/browserId':{createBrowserId:()=>`request-${++sequence}`},'@/lib/offline':{isOffline:()=>offline},'@/lib/calendarEvents':events,'@/lib/calendarDailySchedule':daily,'@/lib/calendarLocation':require('../lib/calendarLocation.ts')},{window:win}).useCalendarEventForm;
 const render=()=>h.render(()=>hook(owner,'2026-12-07',record=>saved.push(record),options.allowed!==false));
 return{calls,saved,late:h.late,render,owner(value){owner=value;},offline(value){offline=value;},fill(){render();render().update('title','AIM');render().update('venue','Hall 1');render().update('days',[{phase:'setup',date:'2026-12-07',start_time:null,end_time:null,end_next_day:false}]);render();},unmount(){h.unmount();}};
}
function createdResponse(payload){return {event:event(payload.p_request_id,{title:payload.p_title,venue:payload.p_venue,start_date:payload.p_days[0].date,end_date:payload.p_days.at(-1).date,note:payload.p_note,event_type:payload.p_event_type,schedule_mode:'daily',schedule_revision:0}),days:payload.p_days,can_edit:true,request_id:payload.p_request_id,saved_revision:0};}
test('actual Add Event Save sends metadata only, blocks duplicate clicks and confirms the returned identity',async()=>{
 let finish;const app=creator({read:payload=>new Promise(resolve=>{finish=()=>resolve({data:createdResponse(payload),error:null});})});
 app.fill();const first=app.render().save();await app.render().save();assert.equal(app.calls.length,1);
 assert.equal(app.calls[0].name,'hems_create_calendar_event_details');assert.deepEqual(Object.keys(app.calls[0].payload).sort(),['p_client_name','p_days','p_event_type','p_location_url','p_note','p_request_id','p_title','p_venue']);
 finish();await first;assert.equal(app.saved.length,1);assert.match(app.render().success,/Event added/);app.unmount();
});
test('unknown Save results lock details and retry the SAME request ID; known validation failures remain editable',async()=>{
 const app=creator({read:(payload,n)=>Promise.resolve(n===1?{data:null,error:{message:'Network lost'}}:{data:createdResponse(payload),error:null})});
 app.fill();await app.render().save();assert.equal(app.render().uncertain,true);app.render().update('title','Do not replace pending payload');assert.equal(app.render().form.title,'AIM');
 await app.render().save();assert.equal(app.calls[0].payload.p_request_id,app.calls[1].payload.p_request_id);assert.equal(app.saved.length,1);assert.equal(app.render().uncertain,false);app.unmount();
 const denied=creator({read:async()=>({data:null,error:{code:'23514',message:'Invalid dates'}})});denied.fill();await denied.render().save();assert.equal(denied.render().uncertain,false);denied.render().update('title','New title');assert.equal(denied.render().form.title,'New title');denied.unmount();
});
test('offline/invalid forms issue no write, and owner changes or unmount suppress late Save callbacks',async()=>{
 const off=creator();off.render();await off.render().save();assert.equal(off.calls.length,0);off.fill();off.offline(true);await off.render().save();assert.equal(off.calls.length,0);off.unmount();
 for(const changeOwner of [true,false]){
  let finish;const app=creator({read:payload=>new Promise(resolve=>{finish=()=>resolve({data:createdResponse(payload),error:null});})});
  app.fill();const request=app.render().save();if(changeOwner){app.owner('other');app.render();assert.equal(app.render().form.title,'');}else app.unmount();
  finish();await request;assert.equal(app.saved.length,0);assert.equal(app.late.length,0);if(changeOwner)app.unmount();
 }
});
const timedDay={phase:'setup',date:'2026-12-07',start_time:null,end_time:null,end_next_day:false};
function editorResponse(more={}){return {event:event('plan',{event_type:'local_event',schedule_mode:'daily',schedule_revision:4}),days:[timedDay],can_edit:true,...more};}
test('real editor loads latest state, confirms TBC timing using the expected revision, and never writes list dates',async()=>{
 const app=creator({read:async(payload,n,name)=>({data:name==='hems_calendar_event_schedule'?editorResponse():editorResponse({event:event('plan',{event_type:'local_event',schedule_mode:'daily',schedule_revision:5}),days:payload.p_days,request_id:payload.p_request_id,saved_revision:5}),error:null})});
 app.render();await app.render().openEditor('plan');let state=app.render();assert.equal(state.form.days[0].start_time,null);assert.equal(state.canEdit,true);
 state.update('days',[{...timedDay,start_time:'08:00',end_time:'18:00'}]);state.update('title','Updated event');state.update('note','New note');await app.render().save();assert.equal(app.calls[1].name,'hems_save_calendar_event_full_details');assert.deepEqual(Object.keys(app.calls[1].payload).sort(),['p_client_name','p_days','p_event_id','p_event_type','p_expected_revision','p_location_url','p_note','p_request_id','p_title','p_venue']);assert.equal(app.calls[1].payload.p_title,'Updated event');assert.equal(app.calls[1].payload.p_note,'New note');assert.equal(app.calls[1].payload.p_expected_revision,4);assert.equal(app.render().editor.event.schedule_revision,5);assert.equal(app.render().form.days[0].start_time,'08:00');assert.equal(app.saved.length,1);app.unmount();
});
test('read-only editor and canceled unsaved navigation send no schedule mutation or replacement read',async()=>{
 const app=creator({read:async()=>({data:editorResponse({can_edit:false}),error:null})});app.render();await app.render().openEditor('plan');assert.equal(app.render().canEdit,false);app.render().update('days',[]);await app.render().save();assert.equal(app.calls.length,1);assert.equal(app.render().form.days.length,1);app.unmount();
 const dirty=creator({confirm:false});dirty.fill();await dirty.render().openEditor('other');assert.equal(dirty.calls.length,0);dirty.render().newEvent();assert.equal(dirty.render().form.title,'AIM');dirty.unmount();
});
test('editor conflicts require reload; malformed save receipts remain uncertain and cannot clear the draft',async()=>{
 const app=creator({read:async(payload,n,name)=>name==='hems_calendar_event_schedule'?{data:editorResponse(),error:null}:{data:null,error:{code:'40001',message:'Another user changed this schedule. Reload before saving.'}}});app.render();await app.render().openEditor('plan');await app.render().save();assert.equal(app.render().blocked,true);app.render().update('days',[]);await app.render().save();assert.equal(app.calls.length,2);assert.equal(app.render().form.days.length,1);await app.render().openEditor('plan');assert.equal(app.render().blocked,false);app.unmount();
 const uncertain=creator({read:async payload=>({data:{...createdResponse(payload),saved_revision:100},error:null})});uncertain.fill();await uncertain.render().save();assert.equal(uncertain.render().uncertain,true);assert.equal(uncertain.render().form.title,'AIM');assert.equal(uncertain.saved.length,0);uncertain.unmount();
});
test('legacy typed date markers open as editable TBC entries without automatic writes or guessed intermediate days',async()=>{
 const app=creator({read:async()=>({data:editorResponse({event:event('plan',{event_type:'local_event',show_date:'2026-12-09',schedule_mode:'single_dates',schedule_revision:0}),days:[]}),error:null})});app.render();await app.render().openEditor('plan');assert.deepEqual(app.render().form.days.map(day=>[day.phase,day.date,day.start_time]),[['setup','2026-12-07',null],['show','2026-12-09',null],['dismantling','2026-12-12',null]]);assert.equal(app.calls.length,1);assert.equal(app.render().dirty,false);app.unmount();
});
test('late editor reads after account change or a newer selection cannot overwrite the active form',async()=>{
 const pending=[];const app=creator({read:payload=>new Promise(resolve=>pending.push(()=>resolve({data:editorResponse({event:event(payload.p_event_id,{event_type:'local_event',schedule_mode:'daily',schedule_revision:4})}),error:null}))) });
 app.render();const first=app.render().openEditor('first'),second=app.render().openEditor('second');assert.equal(app.calls[0].signal.aborted,true);pending[1]();await second;assert.equal(app.render().editor.event.id,'second');pending[0]();await first;assert.equal(app.render().editor.event.id,'second');
 const third=app.render().openEditor('third');app.owner('other');app.render();pending[2]();await third;assert.equal(app.render().editor,null);assert.equal(app.render().form.title,'');app.unmount();assert.equal(app.late.length,0);
});

function section(source,from,to){const start=source.indexOf(from),end=source.indexOf(to,start+from.length);assert.ok(start>=0&&end>start);return source.slice(start,end);}
const sidebar=read('components/EquipmentListsSidebar.tsx');
test('Local Event creation requires a current Calendar selection and preserves manual fields for other list types',()=>{
 assert.match(sidebar,/CalendarEventPicker[\s\S]*?upcomingOnly required/);assert.match(sidebar,/chooseCalendarEvent/);assert.match(sidebar,/calendar_event_id:calendarEvent/);
 assert.match(sidebar,/calendarUpcomingListFields/);assert.match(sidebar,/Video list \/ Lighting list/);assert.match(sidebar,/form\.clientCompany/);assert.match(sidebar,/form\.pickupDate/);
});
test('non-Local Create List keeps manual fields and ignores a stale Calendar selection',async()=>{
 for(const type of ['dry_hire','transfer_out'])for(const linked of [false,true]){
  const payloads=[];const form={clientCompany:'Eventum',eventName:'DWTC',venue:'Hall 1',notes:'',pickupDate:'2026-12-06',returnDate:'2026-12-13',setupDate:'2026-12-06',dismantlingDate:'2026-12-13',transferLocationCode:'KSA',otherLocation:'',loadingDate:'2026-12-05',receivingDate:'',purpose:'',assignedTo:'',repairCompany:'',maintenanceSendDate:''};
  const deps={selectedType:type,canCreateLists:true,canManageLists:true,canCreateMaintenance:true,saving:false,createBusy:{current:false},validateForm:()=>'',currentUserId:'owner',getUserId:()=> 'owner',getUserName:()=> 'Bechir',branch:'dubai',workspaceBranch:()=> 'dubai',emptyBranchForm:()=>({}),calendarEvent:linked?event():null,form,locations:[],LIST_SELECT:'existing selection',EMPTY_FORM:{},
   supabase:{from:table=>({insert:payload=>{assert.equal(table,'equipment_lists');payloads.push(payload);return{select:()=>({single:async()=>({data:{id:'new-list',status:'draft'},error:null})})};}})},
   setSaving(){},setError(){},setLists(){},chooseActiveList(){},setCreateOpen(){},setSelectedType(){},setForm(){},setCalendarSelection(){},window:{dispatchEvent(){}},CustomEvent:class{},EQUIPMENT_LISTS_EVENT:'lists-change',console};
  const create=new Function(...Object.keys(deps),stripTypeScriptTypes(section(sidebar,'  async function createList()', '\n  if (!mounted)'),{mode:'strip'})+';return createList;')(...Object.values(deps));
  await create();assert.equal(payloads.length,1);assert.equal(payloads[0].status,'draft');assert.equal('calendar_event_id' in payloads[0],false);
  if(type==='dry_hire'){assert.equal(payloads[0].client_company,'Eventum');assert.equal(payloads[0].pickup_date,'2026-12-06');}
 }
});
test('schedule route alone replaces the normal sidebars; calendar typography is smaller and day agenda is not inline',()=>{
 const react=harness().react;let route='/events';
 const Shell=compile('components/AppShellClient.tsx',{react,'react/jsx-runtime':{jsx,jsxs:jsx},'next/navigation':{usePathname:()=>route},'@/lib/useAppLayout':{useAppLayout:()=> 'desktop'},'@/components/EquipmentListsSidebar':{__esModule:true,default:'EquipmentSidebar'},'@/components/HomeRightSidebar':{__esModule:true,default:'HomeSidebar'},'@/components/MaintenanceRequestBanner':{__esModule:true,default:'Banner'}}).default;
 let tree=Shell({children:'calendar'});assert.equal(nodes(tree,n=>n.props?.id==='event-schedule-left').length,1);assert.equal(nodes(tree,n=>n.props?.id==='event-schedule-right').length,1);assert.equal(nodes(tree,n=>n.type==='EquipmentSidebar'||n.type==='HomeSidebar').length,0);
 route='/inventory';tree=Shell({children:'inventory'});assert.equal(nodes(tree,n=>n.type==='EquipmentSidebar').length,1);assert.equal(nodes(tree,n=>n.type==='HomeSidebar').length,1);assert.equal(nodes(tree,n=>n.props?.id==='event-schedule-left').length,0);
 const css=read('components/EventSchedule.module.css');assert.match(css,/\.heading h1[^}]*font-size: \.875rem/);assert.match(css,/\.calendarEvent[^}]*font-size: \.6875rem/);assert.match(css,/\.panel \.entry h3[^}]*font-size: \.75rem/);
 const view=read('components/EventScheduleClient.tsx');assert.match(view,/createPortal\(dayPanel, panels.left\)/);assert.match(view,/createPortal\(addPanel, panels.right\)/);assert.match(view,/<EventScheduleDrawer/);
});
test('SQL is additive and never rewrites existing stock, RLS or dispatch/reservation/return functions',()=>{
 const sql=read('supabase/event-schedule-layout.sql');assert.match(sql,/begin;/);assert.match(sql,/commit;/);assert.match(sql,/calendar_event_id uuid/);assert.match(sql,/enable row level security/);assert.match(sql,/from public,anon,authenticated/);
 assert.doesNotMatch(sql,/(?:update|delete from|insert into) public\.(?:equipment_lists|equipment_list_items|units|matrix_rows|matrix_models)\b/i);
 assert.doesNotMatch(sql,/disable.*(?:trigger|row level security)|create or replace function public\.hems_(?:dispatch|receive|pending|reserve|repair)/i);
 assert.equal((sql.match(/create or replace function/gi)||[]).length,11);
});

function picker(options={}){
 const h=harness(),win={...emitter(),setTimeout,clearTimeout},calls=[],chosen=[];let owner='owner';
 const client={from(table){const call={table,methods:[]};calls.push(call);const q=new Proxy({}, {get(_,name){return(...args)=>{call.methods.push([name,...args]);if(name==='abortSignal')return options.read?options.read(call,calls.length):Promise.resolve({data:[event()],error:null});return q;};}});return q;}};
 const Component=compile('components/CalendarEventPicker.tsx',{react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/lib/supabase/client':{createClient:()=>client},'@/lib/authStore':{getUserId:()=>owner},'@/lib/offline':{isOffline:()=>false},'@/lib/calendarEvents':events,'@/lib/eventSchedule':schedule,'@/lib/branchScope':{workspaceBranch:()=> 'dubai'}},{window:win}).default;
 return{calls,chosen,late:h.late,render:()=>h.render(()=>Component({owner:'owner',listType:options.listType||'local_event',value:options.value||null,onChange:record=>chosen.push(record)})),owner(value){owner=value;},unmount:()=>h.unmount()};
}
test('real event dropdown reads only agenda metadata on demand and returns the selected event identity',async()=>{
 const app=picker();app.render();await tick();const tree=app.render();assert.equal(app.calls.length,1);assert.equal(app.calls[0].table,'hems_calendar_events');
 assert.deepEqual(app.calls[0].methods.find(([key])=>key==='select'),['select',events.CALENDAR_EVENT_SELECT]);assert.deepEqual(app.calls[0].methods.find(([key])=>key==='range'),['range',0,50]);
 const select=nodes(tree,n=>n.type==='select')[0];select.props.onChange({target:{value:'plan'}});assert.equal(app.chosen[0].id,'plan');select.props.onChange({target:{value:''}});assert.equal(app.chosen[1],null);app.unmount();assert.equal(app.late.length,0);
});
test('dropdown pagination, stale-user guards and setup failures do not leak options or auto-create lists',async()=>{
 const app=picker({read:async()=>({data:Array.from({length:51},(_,i)=>event('plan-'+i)),error:null})});app.render();await tick();let tree=app.render();
 nodes(tree,n=>n.type==='button'&&text(n).includes('More events'))[0].props.onClick();app.render();await tick();tree=app.render();assert.deepEqual(app.calls[1].methods.find(([key])=>key==='range'),['range',50,100]);app.owner('other');assert.equal(nodes(app.render(),n=>n.type==='option'&&n.props.value).length,0);app.unmount();
 const missing=picker({read:async()=>({data:null,error:{code:'42P01'}})});missing.render();await tick();tree=missing.render();assert.match(text(tree),/event-schedule-layout.sql/);assert.equal(nodes(tree,n=>n.type==='select')[0].props.disabled,true);assert.equal(missing.chosen.length,0);missing.unmount();
});
test('actual Add Event form keeps compact fields and safe retry, with no list-link instruction',()=>{
 let saved=0;const Form=compile('components/EventScheduleAddEvent.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/components/CalendarScheduleFields':{__esModule:true,default:'DailyFields'},'@/lib/calendarLocation':require('../lib/calendarLocation.ts'),'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}}).default;
 const creator={form:{type:'local_event',title:'AIM',venue:'Hall 1',days:[],note:''},update(){},save(){saved++;},saving:false,loadingEditor:false,blocked:false,uncertain:false,canEdit:true,error:'',success:''};
 let tree=Form({creator,enabled:true,setupNotice:''});assert.doesNotMatch(text(tree),/Choose this event when creating|equipment list/i);assert.equal(nodes(tree,n=>n.type==='input').length,4);assert.equal(nodes(tree,n=>n.type==='DailyFields').length,1);nodes(tree,n=>n.type==='form')[0].props.onSubmit({preventDefault(){}});assert.equal(saved,1);
 tree=Form({creator:{...creator,uncertain:true},enabled:true,setupNotice:''});assert.ok(nodes(tree,n=>n.type==='input').every(node=>node.props.disabled));assert.match(text(tree),/Check \/ Retry save/);assert.equal(nodes(tree,n=>n.type==='button'&&n.props.type==='submit')[0].props.disabled,false);
 tree=Form({creator,enabled:false,setupNotice:events.CALENDAR_SETUP_MESSAGE});nodes(tree,n=>n.type==='form')[0].props.onSubmit({preventDefault(){}});assert.equal(saved,1);assert.equal(nodes(tree,n=>n.type==='button'&&n.props.type==='submit')[0].props.disabled,true);
});
test('drawer traps focus, restores body scroll/focus and prevents dismissal during a save',()=>{
 const h=harness(),first={},last={};class Element{constructor(){this.isConnected=true;}focus(){this.focused=true;}}
 const previous=new Element(),doc={activeElement:previous,body:{style:{overflow:'auto'}}},panel={focus(){this.focused=true;},querySelectorAll:()=>[first,last]};
 const react={...h.react,useRef:()=>({current:panel})};let closed=0;
 const Drawer=compile('components/EventScheduleDrawer.tsx',{react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-dom':{createPortal:(children,target)=>({type:'Portal',props:{children,target}})},'lucide-react':{X:'X'},'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}},{document:doc,HTMLElement:Element}).default;
 let tree=h.render(()=>Drawer({title:'Add Event',side:'right',onClose:()=>closed++,children:'form'}));assert.equal(doc.body.style.overflow,'hidden');assert.ok(panel.focused);
 const dialog=nodes(tree,n=>n.props?.role==='dialog')[0];assert.equal(dialog.props['aria-modal'],'true');assert.match(dialog.props.className,/rightDrawer/);
 let moved='';first.focus=()=>moved='first';last.focus=()=>moved='last';doc.activeElement=last;let prevented=false;
 dialog.props.onKeyDown({key:'Tab',shiftKey:false,preventDefault(){prevented=true;}});assert.ok(prevented);assert.equal(moved,'first');doc.activeElement=first;dialog.props.onKeyDown({key:'Tab',shiftKey:true,preventDefault(){}});assert.equal(moved,'last');
 tree=h.render(()=>Drawer({title:'Add Event',side:'right',onClose:()=>closed++,children:'form',dismissible:false}));nodes(tree,n=>n.props?.role==='dialog')[0].props.onKeyDown({key:'Escape',stopPropagation(){}});assert.equal(closed,0);assert.equal(nodes(tree,n=>n.type==='button')[0].props.disabled,true);
 h.unmount();assert.equal(doc.body.style.overflow,'auto');assert.ok(previous.focused);
});

test('typed payloads enforce Setup / Show / Dismantling and Collection / Return without leaking stale Show data',()=>{
 const form={type:'local_event',title:'AIM',venue:'DWTC',start:'2026-12-07',show:'2026-12-09',end:'2026-12-12',note:''};
 for(const show of ['2026-12-07','2026-12-09','2026-12-12'])assert.equal(events.calendarEventPayload({...form,show}).p_show_date,show);
 for(const show of ['', '2026-12-06','2026-12-13','2026-02-29'])assert.throws(()=>events.calendarEventPayload({...form,show}),/Show Date/);
 const dry=events.calendarEventPayload({...form,type:'dry_hire',show:'ignored stale value'});assert.equal(dry.p_show_date,null);assert.equal(dry.p_event_type,'dry_hire');assert.equal(dry.p_start_date,form.start);assert.equal(dry.p_end_date,form.end);
 assert.throws(()=>events.calendarEventPayload({...form,type:'other'}),/Choose Local/);
});
test('real Add Event form passes its selected type to the daily builder instead of fixed single-date fields',()=>{
 const Form=compile('components/EventScheduleAddEvent.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/components/CalendarScheduleFields':{__esModule:true,default:'DailyFields'},'@/lib/calendarLocation':require('../lib/calendarLocation.ts'),'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}}).default;
 const changes=[],creator={form:{type:'local_event',title:'AIM',venue:'DWTC',days:[],note:''},update:(...args)=>changes.push(args),save(){},saving:false,canEdit:true,uncertain:false,error:'',success:''};
 let tree=Form({creator,enabled:true,setupNotice:''});assert.equal(nodes(tree,n=>n.type==='DailyFields')[0].props.type,'local_event');assert.equal(nodes(tree,n=>n.type==='input'&&n.props.type==='date').length,0);
 nodes(tree,n=>n.type==='select')[0].props.onChange({target:{value:'dry_hire'}});assert.deepEqual(changes,[['type','dry_hire']]);
 tree=Form({creator:{...creator,form:{...creator.form,type:'dry_hire'}},enabled:true,setupNotice:''});assert.equal(nodes(tree,n=>n.type==='DailyFields')[0].props.type,'dry_hire');
});
test('actual form hook preserves the chosen kind, clears incompatible phase entries, and saves daily timing',async()=>{
 const app=creator();app.fill();app.render().update('type','dry_hire');let state=app.render();assert.deepEqual(state.form.days,[]);assert.equal(state.form.title,'AIM');
 app.render().update('days',[{phase:'collection',date:'2026-12-07',start_time:null,end_time:null,end_next_day:false}]);
 await app.render().save();assert.equal(app.calls[0].name,'hems_create_calendar_event_details');assert.equal(app.calls[0].payload.p_event_type,'dry_hire');assert.equal(app.calls[0].payload.p_days[0].phase,'collection');assert.equal(app.saved.length,1);
 assert.equal(app.render().form.type,'dry_hire');app.render().update('type','local_event');state=app.render();assert.deepEqual(state.form.days,[]);app.unmount();
});
test('actual form saves Local Event client and exact Maps link in the new metadata RPC',async()=>{
 const app=creator();app.fill();app.render().update('client_name',' Media Pro ');app.render().update('location_url','https://maps.app.goo.gl/ExactPin');await app.render().save();assert.equal(app.calls.length,1);assert.equal(app.calls[0].name,'hems_create_calendar_event_details');assert.equal(app.calls[0].payload.p_client_name,'Media Pro');assert.equal(app.calls[0].payload.p_location_url,'https://maps.app.goo.gl/ExactPin');app.unmount();
 const invalid=creator();invalid.fill();invalid.render().update('location_url','javascript:alert(1)');await invalid.render().save();assert.equal(invalid.calls.length,0);assert.match(invalid.render().error,/Maps/);invalid.unmount();
});
test('event form exposes client only for Local Event, links Maps search and lets authorized editors update location',()=>{
 const changes=[],Form=compile('components/EventScheduleAddEvent.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/components/CalendarScheduleFields':{__esModule:true,default:'DailyFields'},'@/lib/calendarLocation':require('../lib/calendarLocation.ts'),'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}}).default;
 const creator={form:{type:'local_event',title:'DWTC',client_name:'Media Pro',venue:'DWTC Hall 1',location_url:'',note:'',days:[]},update:(...values)=>changes.push(values),save(){},canEdit:true,saving:false,blocked:false,loadingEditor:false,uncertain:false};
 let tree=Form({creator,enabled:true,setupNotice:''});assert.equal(nodes(tree,node=>node.type==='input'&&node.props.placeholder==='Client / company name').length,1);
 const search=nodes(tree,node=>node.type==='a'&&text(node).includes('Search Maps'))[0];assert.equal(new URL(search.props.href).searchParams.get('query'),'DWTC Hall 1');assert.equal(search.props.rel,'noopener noreferrer');
 nodes(tree,node=>node.type==='button'&&text(node).includes('Use this Maps search link'))[0].props.onClick();assert.equal(changes[0][0],'location_url');assert.equal(changes[0][1],search.props.href);
 tree=Form({creator:{...creator,editor:{event:{id:'plan',event_type:'local_event'},can_edit:true}},enabled:true,setupNotice:''});assert.equal(nodes(tree,node=>node.type==='input'&&node.props.placeholder==='Venue / location')[0].props.disabled,false);assert.equal(nodes(tree,node=>node.type==='input'&&node.props.placeholder==='Event name')[0].props.disabled,false);
 tree=Form({creator:{...creator,form:{...creator.form,type:'dry_hire'}},enabled:true,setupNotice:''});assert.equal(nodes(tree,node=>node.type==='input'&&node.props.placeholder==='Client / company name').length,0);
});
test('type changes with selected dates require an inline confirmation, without blocking native dialogs',()=>{
 const h=harness(),changes=[],Form=compile('components/EventScheduleAddEvent.tsx',{react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/components/CalendarScheduleFields':{__esModule:true,default:'DailyFields'},'@/lib/calendarLocation':require('../lib/calendarLocation.ts'),'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}}).default;
 const props={creator:{form:{type:'local_event',title:'AIM',venue:'Dubai',note:'',days:[timedDay]},canEdit:true,update:(...args)=>changes.push(args)},enabled:true,setupNotice:''};const render=()=>h.render(()=>Form(props));render();let tree=render();nodes(tree,node=>node.type==='select')[0].props.onChange({target:{value:'dry_hire'}});tree=render();assert.equal(changes.length,0);assert.match(text(tree),/Changing type clears/);nodes(tree,node=>node.type==='button'&&text(node).trim()==='Change type')[0].props.onClick();assert.deepEqual(changes,[['type','dry_hire']]);
});

test('calendar form denies mutations without the explicit server capability, even if an editor claims can_edit',async()=>{
 const options={allowed:false,read:async()=>({data:editorResponse({can_edit:true}),error:null})},app=creator(options);app.render();
 assert.equal(app.render().canCreate,false);app.render().update('title','Forbidden');assert.equal(app.render().form.title,'');await app.render().save();assert.equal(app.calls.length,0);
 await app.render().openEditor('plan');assert.equal(app.render().canEdit,false);await app.render().save();assert.equal(app.calls.length,1);app.unmount();
});
test('loss of Calendar access keeps unsaved details but blocks further writes',()=>{
 const options={allowed:true},app=creator(options);app.fill();options.allowed=false;app.render();assert.equal(app.render().canEdit,false);assert.equal(app.render().form.title,'AIM');options.allowed=true;app.render();assert.equal(app.render().form.title,'AIM');app.unmount();
});
function accessHarness(role='admin',more={}){
 const h=harness(),win={...emitter(),setTimeout,clearTimeout},calls=[];let owner='owner';
 const client={rpc(name){assert.equal(name,'hems_calendar_access');calls.push(name);return{abortSignal:signal=>more.read?more.read(signal):Promise.resolve({data:{user_id:owner,role,can_edit:['admin','project_manager'].includes(role)},error:null})};}};
 const hook=compile('lib/useCalendarPermissions.ts',{react:h.react,'@/lib/supabase/client':{createClient:()=>client}},{window:win}).useCalendarPermissions;
 return{render:()=>h.render(()=>hook(owner)),win,calls,owner:value=>{owner=value;},unmount:()=>h.unmount(),late:h.late};
}
for(const role of ['admin','project_manager','warehouse_manager','head','viewer','unknown'])test('server calendar capability is enforced for '+role,async()=>{
 const app=accessHarness(role);assert.equal(app.render().canEdit,false);await tick();assert.equal(app.render().canEdit,['admin','project_manager'].includes(role));app.unmount();assert.equal(app.late.length,0);
});
test('calendar capability fails closed on errors, wrong owners and spoofed role flags',async()=>{
 for(const result of [{data:null,error:{code:'PGRST202'}},{data:{user_id:'other',role:'admin',can_edit:true},error:null},{data:{user_id:'owner',role:'viewer',can_edit:true},error:null}]){
  const app=accessHarness('admin',{read:async()=>result});app.render();await tick();assert.equal(app.render().canEdit,false);app.unmount();
 }
});
test('focus rechecks permissions without revoking a still-valid capability while its read is pending',async()=>{
 let resolve;let count=0;const app=accessHarness('admin',{read:()=>++count===1?Promise.resolve({data:{user_id:'owner',role:'admin',can_edit:true},error:null}):new Promise(done=>{resolve=done;})});app.render();await tick();assert.equal(app.render().canEdit,true);
 app.win.dispatchEvent({type:'focus'});assert.equal(app.render().canEdit,true);resolve({data:{user_id:'owner',role:'viewer',can_edit:false},error:null});await tick();assert.equal(app.render().canEdit,false);app.unmount();
});
test('account switches and unmounts discard late calendar capability reads',async()=>{
 const pending=[];const app=accessHarness('admin',{read:()=>new Promise(resolve=>pending.push(resolve))});app.render();app.owner('other');assert.equal(app.render().canEdit,false);
 pending[0]({data:{user_id:'owner',role:'admin',can_edit:true},error:null});await tick();assert.equal(app.render().canEdit,false);app.unmount();pending[1]({data:{user_id:'other',role:'admin',can_edit:true},error:null});await tick();assert.equal(app.late.length,0);
});
test('older daily schema still displays its phases but cannot save new metadata until the layout installer runs',async()=>{
 const days=[{event_id:'plan',event_date:'2026-12-07',phase:'setup',start_time:null,end_time:null,end_next_day:false}];
 const f=clientFixture({plans:[event('plan',{schedule_mode:'daily',event_type:'local_event'})],days,fail:call=>call.table==='hems_calendar_events'&&call.methods.some(([name,select])=>name==='select'&&select.includes('client_name'))?{code:'42703'}:null});
 const result=await loader(f.client,range,new AbortController().signal);assert.equal(result.days.length,1);assert.equal(result.planningReady,false);assert.match(result.setupNotice,/event-schedule-layout/);
});
test('dropdown queries and choices are type-scoped; old unspecified events remain available without relabeling',async()=>{
 for(const type of ['local_event','dry_hire']){
  const rows=[event('local',{event_type:'local_event',show_date:'2026-12-09'}),event('dry',{event_type:'dry_hire',show_date:null}),event('legacy',{event_type:null,show_date:null})];
  const app=picker({listType:type,read:async()=>({data:rows,error:null})});app.render();await tick();const tree=app.render();
  assert.deepEqual(app.calls[0].methods.find(([name])=>name==='or'),['or',`event_type.eq.${type},event_type.is.null`]);
  assert.deepEqual(nodes(tree,n=>n.type==='option'&&n.props.value).map(n=>n.props.value),[type==='local_event'?'local':'dry','legacy']);app.unmount();
 }
 assert.equal(events.calendarEventMatchesType(event('local',{event_type:'local_event'}),'dry_hire'),false);
 assert.throws(()=>events.calendarEventListFields('dry_hire',event('local',{event_type:'local_event'})),/matching/);
});
test('typed planning events retain their own labels, colours/filter kinds and old unspecified date fallback',()=>{
 const entries=schedule.mergeScheduleEvents([],[event('local',{event_type:'local_event',show_date:'2026-12-09'}),event('dry',{event_type:'dry_hire',show_date:null}),event('legacy')]);
 assert.equal(schedule.scheduleEntryKind(entries.find(e=>e.calendar_event_id==='dry')),'dry_hire');
 assert.deepEqual(schedule.filterScheduleEntries(entries,'local_event','all','').map(e=>e.calendar_event_id),['local']);
 assert.deepEqual(schedule.filterScheduleEntries(entries,'dry_hire','all','').map(e=>e.calendar_event_id),['dry']);
 assert.equal(schedule.filterScheduleEntries(entries,'event','all','').length,3);
 assert.deepEqual(events.calendarEventDateFields('local_event','2026-12-07','2026-12-12','2026-12-09').map(f=>f.label),['Setup Date','Show Date','Dismantling Date']);
 assert.deepEqual(events.calendarEventDateFields('dry_hire','2026-12-07','2026-12-12',null).map(f=>f.label),['Collection Date','Return Date']);
 assert.deepEqual(events.calendarEventDateFields(null,'2026-12-07','2026-12-12',null).map(f=>f.label),['Start Date','End Date']);
});
test('a v1 database still shows existing planning rows, but explicitly disables typed creation until migration',async()=>{
 const f=clientFixture({plans:[event('legacy')],fail:call=>call.table==='hems_calendar_events'&&call.methods.some(([name,select])=>name==='select'&&select.includes('event_type'))?{code:'42703'}:null});
 const result=await loader(f.client,range,new AbortController().signal);assert.equal(result.events[0].id,'legacy');assert.equal(result.planningReady,false);assert.match(result.setupNotice,/event-schedule-layout.sql/);assert.equal(result.events[0].event_type,undefined);
});
test('typed SQL keeps v1 Create intact and adds only typed planning metadata / a matching-link guard',()=>{
 const typed=read('supabase/event-schedule-layout.sql');
 const definition=typed.match(/create or replace function public\.hems_create_calendar_event\([\s\S]*?as \$function\$([\s\S]*?)\$function\$;/i)[1];
 assert.equal(require('node:crypto').createHash('md5').update(definition.replace(/\s/g,'')).digest('hex'),'25cf879b4ef478a707b397210b5847ae');
 assert.match(typed,/add column if not exists event_type text/);assert.match(typed,/add column if not exists show_date date/);assert.match(typed,/hems_guard_calendar_list_type/);
 assert.doesNotMatch(typed,/(?:update|delete from|insert into) public\.(?:equipment_lists|equipment_list_items|units|matrix_rows|matrix_models)\b/i);assert.doesNotMatch(typed,/disable.*(?:trigger|row level security)/i);
});
