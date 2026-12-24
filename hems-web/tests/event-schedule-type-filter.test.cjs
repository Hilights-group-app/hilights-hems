const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts');
function compile(file,imports,globals={}){const exports={};new Function('require','exports',...Object.keys(globals),ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:1,jsx:4,target:9}}).outputText)(name=>imports[name]??assert.fail(name),exports,...Object.values(globals));return exports;}
const season=compile('lib/eventScheduleSeason.ts',{'./eventSchedule':schedule});
const selection=compile('lib/calendarSelection.ts',{'./eventScheduleSeason':season,'./eventSchedule':schedule});
const jsx=(type,props)=>typeof type==='function'?type(props):({type,props});
const style={__esModule:true,default:new Proxy({}, {get:(_,key)=>key})};
function nodes(tree,predicate){const out=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(predicate(node))out.push(node);visit(node.props?.children);}visit(tree);return out;}
const event=(id,event_type='local_event')=>({id,title:id,venue:'Venue',event_type,start_date:'2026-12-01',end_date:'2026-12-05',show_date:event_type==='local_event'?'2026-12-03':null,created_by_name:'Test',note:''});
const records=[{id:'submitted',reference:'DH-2026-TEST',list_type:'dry_hire',status:'pending',client_company:'Client',pickup_date:'2026-12-02',return_date:'2026-12-04',created_by_name:'Test'},
 {id:'draft',reference:'DH-DRAFT',list_type:'dry_hire',status:'draft',client_company:'Hidden draft',pickup_date:'2026-12-02',return_date:'2026-12-04'}];
const events=[event('local'),event('hire','dry_hire')];
function view(options={}){
 const hooks=[],effects=[],opened=[],prepared=[],rpc=[],confirmations=[];let cursor=0,deleted,saved;
 const react={useState(initial){const i=cursor++;if(!(i in hooks))hooks[i]=typeof initial==='function'?initial():initial;return[hooks[i],value=>{hooks[i]=typeof value==='function'?value(hooks[i]):value;}];},
  useRef(value){return hooks[cursor++]??={current:value};},useMemo:fn=>fn(),useEffect(fn,deps){const i=cursor++,old=hooks[i];if(!old||deps.some((value,n)=>value!==old[n])){hooks[i]=deps;effects.push(fn);}}};
 const state={records,events,days:[],owner:'owner',updatedAt:1,authReady:true,signedIn:true,planningReady:true,loading:false,error:'',truncated:false,refresh(){},...options.state};
 const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'react-dom':{createPortal:children=>children},
  'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/lib/branchScope':{workspaceBranch:()=>options.branch||'dubai'},
  '@/lib/useAppLayout':{useAppLayout:()=>options.desktop===false?'compact':'desktop'},'@/lib/usePhoneCalendar':{usePhoneCalendar:()=>Boolean(options.phone)},
  '@/lib/useCalendarPermissions':{useCalendarPermissions:()=>({canEdit:Boolean(options.canEdit),loading:Boolean(options.capabilityLoading)})},
  '@/lib/useCalendarEventForm':{useCalendarEventForm:(_owner,_date,onSaved)=>{saved=onSaved;return{canCreate:Boolean(options.canEdit),canEdit:Boolean(options.canEdit),saving:false,
    newEvent:()=>{if(options.discard===false)return false;options.creator=undefined;return true;},
    openEditor:id=>{opened.push(id);if(!options.creator)options.creator={editor:{event:{id}},canEdit:Boolean(options.canEdit)};},...options.creator};}},
  '@/lib/useCalendarEventDelete':{useCalendarEventDelete:(_owner,_branch,_allowed,onDeleted)=>{deleted=onDeleted;return{pending:null,loading:false,saving:false,cancel:()=>true,prepare:id=>prepared.push(id)};}},
  '@/lib/calendarSelection':selection,
  '@/lib/useEventSchedule':{useEventSchedule:()=>state},'@/lib/eventSchedule':{...schedule,scheduleToday:()=> '2026-12-22'},
  '@/lib/eventScheduleSeason':season,'@/lib/calendarEvents':require('../lib/calendarEvents.ts'),'@/lib/calendarDailySchedule':require('../lib/calendarDailySchedule.ts'),
  '@/lib/calendarLocation':{calendarLocationHref:()=>null},
  './EventSchedule.module.css':style,
 };
 for(const [name,value] of [['NavigationFeedbackLink','Link'],['EventScheduleDrawer','Drawer'],['EventScheduleAddEvent','AddEvent'],['EventScheduleDeleteEvent','DeleteEvent'],['SeasonScheduleTimeline','Timeline'],['EventSchedulePdfButton','PdfButton'],['EventScheduleFixedHeader','FixedHeader']])imports['@/components/'+name]={__esModule:true,default:value};
 const browser={addEventListener(){},removeEventListener(){},getElementById:id=>({id}),setTimeout,clearTimeout,dispatchEvent(){},confirm:message=>{confirmations.push(message);return options.confirm!==false;}};
 if(options.realForm){
  let nonce=0;
  const client={rpc(name,args){rpc.push({name,args});return{abortSignal:async()=>{
   const source=state.events.find(e=>e.id===(args.p_event_id||args.p_request_id));
   if(name==='hems_calendar_event_schedule'){opened.push(args.p_event_id);return{data:{event:{...source,schedule_mode:'daily',schedule_revision:4},days:[{phase:'show',date:source.show_date||source.start_date,start_time:null,end_time:null,end_next_day:false}],can_edit:true},error:null};}
   return{data:{event:{...source,title:args.p_title,venue:args.p_venue,note:args.p_note,client_name:args.p_client_name,location_url:args.p_location_url,schedule_mode:'daily',schedule_revision:args.p_expected_revision+1},days:args.p_days,can_edit:true,request_id:args.p_request_id,saved_revision:args.p_expected_revision+1},error:null};
  }};}};
  const actual=compile('lib/useCalendarEventForm.ts',{react,'@/lib/supabase/client':{createClient:()=>client},'@/lib/browserId':{createBrowserId:()=>`save-${++nonce}`},'@/lib/offline':{isOffline:()=>false},'@/lib/calendarEvents':require('../lib/calendarEvents.ts'),'@/lib/calendarDailySchedule':require('../lib/calendarDailySchedule.ts'),'@/lib/calendarLocation':require('../lib/calendarLocation.ts')},{window:browser}).useCalendarEventForm;
  imports['@/lib/useCalendarEventForm']={useCalendarEventForm:(_owner,date,onSaved,allowed)=>{saved=onSaved;return actual(_owner,date,onSaved,allowed);}};
 }
 const Component=compile('components/EventScheduleClient.tsx',imports,{window:browser,document:browser}).default;
 const app={state,opened,prepared,rpc,confirmations,saved:(event,mode)=>saved(event,mode),deleted:event=>deleted(event),render(){let tree;for(let n=0;n<3;n++){cursor=0;tree=Component();for(const effect of effects.splice(0))effect();}return tree;},switch(type){nodes(app.render(),n=>n.props?.['data-schedule-type']===type)[0].props.onClick();},
  timeline(){return nodes(app.render(),n=>n.type==='Timeline')[0].props;},pdf(){return nodes(app.render(),n=>n.type==='PdfButton')[0].props;}};
 return app;
}

test('desktop, iPhone and tablet default to Local Events and every switch filters the calendar in both branches',()=>{
 for(const branch of ['dubai','ksa'])for(const layout of [{},{desktop:false,phone:true},{desktop:false,phone:false}]){
  const app=view({...layout,branch});
  assert.deepEqual(app.timeline().entries.map(e=>e.id),['event:local']);
  assert.equal(nodes(app.render(),n=>n.props?.['data-schedule-type']==='local_event')[0].props['aria-pressed'],true);
  app.switch('dry_hire');assert.deepEqual(app.timeline().entries.map(schedule.scheduleEntryKind),['dry_hire','dry_hire']);
  app.switch('all');assert.equal(app.timeline().entries.length,3);
  assert.ok(app.timeline().entries.every(e=>e.id!=='draft'));
  app.switch('local_event');assert.deepEqual(app.timeline().entries.map(e=>e.id),['event:local']);
  assert.equal(app.pdf().entries.length,3,'PDF options retain both types regardless of the current view');
  assert.equal(app.pdf().type,'local_event');
 }
 assert.deepEqual(view().timeline().entries.map(e=>e.id),['event:local'],'a newly opened page resets to Local Events');
});
test('switching type closes an unrelated selected event without changing the season',()=>{
 const app=view();app.timeline().onSelectEntry('event:local','2026-12-01');assert.equal(app.timeline().selectedEntryId,'event:local');
 const months=app.timeline().months;app.switch('dry_hire');assert.equal(app.timeline().selectedEntryId,'');assert.deepEqual(app.timeline().months,months);
});
test('unavailable, loading or incomplete data disables PDF export and does not expose stale calendar rows',()=>{
 for(const state of [{signedIn:false},{authReady:false},{error:'Failed'}]){
  const app=view({state});assert.equal(app.pdf().disabled,true);assert.equal(app.timeline().entries.length,0);
 }
 for(const state of [{loading:true},{truncated:true}])assert.equal(view({state}).pdf().disabled,true);
});
test('All renders distinct Dry Hire and Local Event phase colours, type labels and a matching legend',()=>{
 const Component=compile('components/SeasonScheduleTimeline.tsx',{
  react:{useMemo:fn=>fn(),useEffect(){},useRef:initial=>({current:initial})},
  'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'lucide-react':new Proxy({}, {get:(_,name)=>name}),
  '@/lib/eventScheduleSeason':season,'@/lib/eventSchedule':schedule,'@/lib/eventScheduleViewport':{},'./EventSchedule.module.css':style,
 }).default;
 const entries=schedule.mergeScheduleEvents([],events),before=JSON.stringify(entries);
 for(const desktopHeader of [true,false]){
  const tree=Component({entries,months:['2026-12'],today:'2026-12-22',loading:false,selectedEntryId:'',onSelectEntry(){},desktopHeader});
  const rows=nodes(tree,n=>n.props?.['data-event-type']),colours={};
  for(const row of rows)colours[row.props['data-event-type']]=nodes(row,n=>typeof n.props?.style?.backgroundColor==='string').map(n=>n.props.style.backgroundColor);
  assert.deepEqual(colours.local_event,Object.values(season.SEASON_PHASE_COLOURS.local_event));
  assert.deepEqual(colours.dry_hire,Object.values(season.SEASON_PHASE_COLOURS.dry_hire));
  assert.ok(colours.dry_hire.every(colour=>!colours.local_event.includes(colour)));
  const legend=nodes(tree,n=>n.props?.className==='seasonLegend')[0];
  assert.ok(JSON.stringify(legend).includes('Collection'));assert.ok(JSON.stringify(legend).includes('Return'));
 }
 assert.equal(JSON.stringify(entries),before);
});

test('the left panel defaults to one ongoing event, then the next event, and a calendar selection replaces its details',()=>{
 const plans=[{...event('old'),start_date:'2026-12-01',end_date:'2026-12-02'},
  {...event('current'),start_date:'2026-12-20',end_date:'2026-12-23',note:'Current crew note'},
  {...event('next'),start_date:'2026-12-26',end_date:'2026-12-29',note:'Next crew note'}];
 for(const desktop of [true,false]){
  const app=view({desktop,phone:!desktop,canEdit:true,state:{events:plans,records:[]}});
  let tree=app.render();assert.equal(app.timeline().selectedEntryId,'event:current');
  if(!desktop){nodes(tree,n=>n.props?.['aria-label']==='Show event details')[0].props.onClick();tree=app.render();}
  const selected=nodes(tree,n=>n.props?.['data-selected-event'])[0];assert.equal(selected.props['data-selected-event'],'event:current');
  assert.match(JSON.stringify(selected),/Current crew note/);assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,1);
  assert.equal(nodes(tree,n=>n.props?.['data-sidebar-event-list']||n.props?.['data-schedule-accordion']).length,0);
  app.timeline().onSelectEntry('event:next','2026-12-26');tree=app.render();
  const form=nodes(tree,n=>n.type==='AddEvent')[0];assert.ok(form);assert.equal(form.props.creator.editor.event.id,'next');assert.deepEqual(app.opened,['next']);
  assert.equal(nodes(tree,n=>n.props?.['data-event-actions']).length,0);
  if(!desktop){assert.equal(nodes(tree,n=>n.type==='Drawer')[0].props.side,'right');nodes(tree,n=>n.props?.['aria-label']==='Show event details')[0].props.onClick();tree=app.render();}
  assert.equal(nodes(tree,n=>n.props?.['data-selected-event'])[0].props['data-selected-event'],'event:next');
  assert.match(JSON.stringify(tree),/Next crew note/);assert.doesNotMatch(JSON.stringify(nodes(tree,n=>n.props?.['data-schedule-day-panel'])[0]),/Current crew note/);
  if(!desktop){nodes(tree,n=>n.type==='button'&&n.props.children?.some?.(child=>child==='Edit / Delete'))[0].props.onClick();tree=app.render();}
  assert.deepEqual(app.opened,['next'],'resuming the same event does not reload or discard edits');
  nodes(tree,n=>n.type==='AddEvent')[0].props.onDelete();assert.deepEqual(app.prepared,['next']);
  app.deleted(plans[2]);tree=app.render();assert.ok(!app.timeline().entries.some(e=>e.id==='event:next'));
  assert.ok(!app.pdf().entries.some(e=>e.id==='event:next'));assert.equal(app.timeline().selectedEntryId,'event:current');
 }
 const next=view({state:{events:plans.filter(e=>e.id!=='current'),records:[]}});assert.equal(next.timeline().selectedEntryId,'event:next');
});

test('read-only roles have no Edit/Delete controls and submitted Dry Hire stays managed in Lists',()=>{
 const plan={...event('current'),start_date:'2026-12-20',end_date:'2026-12-23'};
 const viewer=view({state:{events:[plan],records:[]}});viewer.timeline().onSelectEntry('event:current',plan.start_date);const readonly=viewer.render();
 assert.equal(nodes(readonly,n=>n.type==='button'&&/Edit event|Delete event/.test(JSON.stringify(n.props.children))).length,0);
 assert.match(JSON.stringify(readonly),/Read-only/);
 const app=view({canEdit:true,state:{events:[],records:[{...records[0],pickup_date:'2026-12-20',return_date:'2026-12-23'}]}});app.switch('dry_hire');
 app.timeline().onSelectEntry('submitted','2026-12-20');const tree=app.render();assert.equal(app.timeline().selectedEntryId,'submitted');assert.match(JSON.stringify(tree),/Manage it in Lists/);
 assert.equal(nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Delete event')).length,0);
 assert.equal(nodes(tree,n=>n.type==='Link'&&n.props.href==='/inventory/lists/submitted').length,1);
});

test('a failed or stale Edit read never exposes a new-event form or another event editor',()=>{
 const options={canEdit:true,state:{events:[{...event('current'),start_date:'2026-12-20',end_date:'2026-12-23'}],records:[]},creator:{editor:null,error:'Could not load the schedule.'}};
 const app=view(options);app.timeline().onSelectEntry('event:current','2026-12-20');let tree=app.render();
 assert.equal(nodes(tree,n=>n.type==='AddEvent').length,0);assert.match(JSON.stringify(tree),/Could not load the schedule/);
 options.creator={editor:{event:{id:'different'}},error:''};assert.equal(nodes(app.render(),n=>n.type==='AddEvent').length,0);
 options.creator={editor:{event:{id:'current'}},error:''};assert.equal(nodes(app.render(),n=>n.type==='AddEvent').length,1);
});

test('the right panel starts blank even with an ongoing event, and Add Event remains accessible in the header',()=>{
 for(const branch of ['dubai','ksa'])for(const desktop of [true,false]){
  const app=view({branch,desktop,phone:!desktop,canEdit:true,state:{events:[{...event('current'),start_date:'2026-12-20',end_date:'2026-12-23'}],records:[]}});
  let tree=app.render();assert.equal(app.timeline().selectedEntryId,'event:current');assert.deepEqual(app.opened,[]);
  assert.equal(nodes(tree,n=>n.type==='AddEvent'||n.type==='DeleteEvent').length,0);
  if(desktop){const right=nodes(tree,n=>n.props?.['data-schedule-add-panel'])[0];assert.equal(right.props['data-editor-mode'],'empty');assert.equal(nodes(right,n=>n!==right).length,0);}
  assert.equal(nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Edit event')).length,0);
  nodes(tree,n=>n.props?.['aria-label']==='Add Event')[0].props.onClick();tree=app.render();assert.equal(nodes(tree,n=>n.type==='AddEvent').length,1);
 }
});

test('single-click editing and Save update the same event and retain its editor without an extra read',async()=>{
 const app=view({canEdit:true,realForm:true});app.timeline().onSelectEntry('event:local','2026-12-01');app.render();await new Promise(setImmediate);
 let form=nodes(app.render(),n=>n.type==='AddEvent')[0].props.creator;assert.equal(form.editor.event.id,'local');assert.deepEqual(app.opened,['local']);
 form.update('title','Updated local title');form=nodes(app.render(),n=>n.type==='AddEvent')[0].props.creator;await form.save();
 form=nodes(app.render(),n=>n.type==='AddEvent')[0].props.creator;
 assert.equal(form.editor.event.id,'local');assert.equal(form.form.title,'Updated local title');assert.equal(form.editor.event.schedule_revision,5);assert.match(form.success,/Schedule saved/);
 assert.deepEqual(app.rpc.map(call=>call.name),['hems_calendar_event_schedule','hems_save_calendar_event_full_details']);assert.equal(app.rpc[1].args.p_event_id,'local');assert.deepEqual(app.opened,['local']);
});

test('a phone selection made while permissions load opens that same event directly when access arrives',async()=>{
 const options={desktop:false,phone:true,realForm:true,canEdit:false,capabilityLoading:true};
 const app=view(options);app.timeline().onSelectEntry('event:local','2026-12-01');
 const drawer=nodes(app.render(),n=>n.type==='Drawer')[0];assert.equal(drawer.props.side,'right');assert.deepEqual(app.opened,[]);
 options.capabilityLoading=false;options.canEdit=true;app.render();await new Promise(setImmediate);
 const form=nodes(app.render(),n=>n.type==='AddEvent')[0].props.creator;
 assert.equal(form.editor.event.id,'local');assert.deepEqual(app.opened,['local']);
});

test('switching away from unsaved edits asks once, while a canceled switch keeps the same event and fields',async()=>{
 for(const allow of [true,false]){
  const app=view({canEdit:true,realForm:true,confirm:allow,state:{events:[event('first'),event('second')],records:[]}});
  app.timeline().onSelectEntry('event:first','2026-12-01');app.render();await new Promise(setImmediate);
  const first=nodes(app.render(),n=>n.type==='AddEvent')[0].props.creator;first.update('title','Unsaved title');app.render();
  app.timeline().onSelectEntry('event:first','2026-12-01');app.render();assert.equal(app.confirmations.length,0);
  app.timeline().onSelectEntry('event:second','2026-12-01');app.render();await new Promise(setImmediate);
  const after=nodes(app.render(),n=>n.type==='AddEvent')[0].props.creator;assert.equal(app.confirmations.length,1);
  assert.equal(after.editor.event.id,allow?'second':'first');assert.equal(after.form.title,allow?'second':'Unsaved title');assert.deepEqual(app.opened,allow?['first','second']:['first']);
 }
});
