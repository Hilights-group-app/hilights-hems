const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:1,jsx:4,target:9}}).outputText)(name=>imports[name]??assert.fail(name),exports);return exports;}
const season=compile('lib/eventScheduleSeason.ts',{'./eventSchedule':schedule});
const jsx=(type,props)=>({type,props});
const style={__esModule:true,default:new Proxy({}, {get:(_,key)=>key})};
function nodes(tree,predicate){const out=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(predicate(node))out.push(node);visit(node.props?.children);}visit(tree);return out;}
const event=(id,event_type='local_event')=>({id,title:id,venue:'Venue',event_type,start_date:'2026-12-01',end_date:'2026-12-05',show_date:event_type==='local_event'?'2026-12-03':null,created_by_name:'Test',note:''});
const records=[{id:'submitted',reference:'DH-2026-TEST',list_type:'dry_hire',status:'pending',client_company:'Client',pickup_date:'2026-12-02',return_date:'2026-12-04',created_by_name:'Test'},
 {id:'draft',reference:'DH-DRAFT',list_type:'dry_hire',status:'draft',client_company:'Hidden draft',pickup_date:'2026-12-02',return_date:'2026-12-04'}];
const events=[event('local'),event('hire','dry_hire')];
function view(options={}){
 const hooks=[];let cursor=0;
 const react={useState(initial){const i=cursor++;if(!(i in hooks))hooks[i]=typeof initial==='function'?initial():initial;return[hooks[i],value=>{hooks[i]=typeof value==='function'?value(hooks[i]):value;}];},useRef:value=>({current:value}),useMemo:fn=>fn(),useEffect(){}};
 const state={records,events,days:[],owner:'owner',updatedAt:1,authReady:true,signedIn:true,planningReady:true,loading:false,error:'',truncated:false,...options.state};
 const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'react-dom':{createPortal:children=>children},
  'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/lib/branchScope':{workspaceBranch:()=>options.branch||'dubai'},
  '@/lib/useAppLayout':{useAppLayout:()=>options.desktop===false?'compact':'desktop'},'@/lib/usePhoneCalendar':{usePhoneCalendar:()=>Boolean(options.phone)},
  '@/lib/useCalendarPermissions':{useCalendarPermissions:()=>({canEdit:false,loading:false})},
  '@/lib/useCalendarEventForm':{useCalendarEventForm:()=>({canCreate:false,saving:false})},
  '@/lib/useEventSchedule':{useEventSchedule:()=>state},'@/lib/eventSchedule':{...schedule,scheduleToday:()=> '2026-12-22'},
  '@/lib/eventScheduleSeason':season,'@/lib/calendarEvents':{},'@/lib/calendarDailySchedule':{},
  '@/lib/calendarEventLanes':{calendarGridIncludes:()=>true,calendarEventHue:()=>40},'@/lib/calendarLocation':{},
  './EventSchedule.module.css':style,
 };
 for(const [name,value] of [['NavigationFeedbackLink','Link'],['EventScheduleDrawer','Drawer'],['EventScheduleAddEvent','AddEvent'],['SeasonScheduleTimeline','Timeline'],['EventSchedulePdfButton','PdfButton'],['EventScheduleFixedHeader','FixedHeader']])imports['@/components/'+name]={__esModule:true,default:value};
 const Component=compile('components/EventScheduleClient.tsx',imports).default;
 const app={render(){cursor=0;return Component();},switch(type){nodes(app.render(),n=>n.props?.['data-schedule-type']===type)[0].props.onClick();},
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
