// Pure date logic and rendered schedule controls; no network or live database.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const daily=require('../lib/calendarDailySchedule.ts'),schedule=require('../lib/eventSchedule.ts');
const monthLayout=require('../lib/calendarMonthLayout.ts');
const day=(phase,date,start=null,end=null,next=false)=>({phase,date,start_time:start,end_time:end,end_next_day:next});
const event={id:'plan',title:'DWTC',venue:'Dubai',start_date:'2026-11-03',end_date:'2026-11-10',event_type:'local_event',schedule_mode:'daily',created_by_name:'Bechir'};
const records=days=>days.map(({date,...rest})=>({...rest,event_id:'plan',event_date:date}));
test('3–5 Nov Setup, 6 Rehearsal, 7–8 Show, 9–10 Dismantling become eight independent entries',()=>{
 let days=[];
 for(const [phase,from,to]of [['setup','03','05'],['rehearsal','06','06'],['show','07','08'],['dismantling','09','10']])days=daily.addCalendarDayRange('local_event',days,phase,'2026-11-'+from,'2026-11-'+to,{start_time:null,end_time:null,end_next_day:false});
 assert.equal(days.length,8);assert.deepEqual(days.map(value=>value.phase),['setup','setup','setup','rehearsal','show','show','dismantling','dismantling']);assert.ok(days.every(value=>daily.calendarTimingLabel(value)==='TBC'));
 const changed=daily.normalizeCalendarDays('local_event',days.map(value=>value.date==='2026-11-04'?{...value,start_time:'08:00',end_time:'18:00'}:value));
 assert.equal(changed[1].start_time,'08:00');assert.equal(changed[0].start_time,null);assert.equal(days[1].start_time,null);
});
test('TBC start/end are independent, overnight is explicit, and invalid times / dates are rejected',()=>{
 assert.equal(daily.calendarTimingLabel(day('show','2026-11-07')),'TBC');assert.equal(daily.calendarTimingLabel(day('show','2026-11-07','10:00')),'10:00 – TBC');assert.equal(daily.calendarTimingLabel(day('show','2026-11-07',null,'23:00')),'TBC – 23:00');assert.equal(daily.calendarTimingLabel(day('show','2026-11-07','23:00','02:00',true)),'23:00 – 02:00 (+1 day)');
 for(const value of [day('show','2026-02-30'),day('show','2026-11-07','24:00'),day('show','2026-11-07','8:00'),day('show','2026-11-07','23:00','02:00'),day('collection','2026-11-07')])assert.throws(()=>daily.normalizeCalendarDays('local_event',[value]));
 assert.throws(()=>daily.normalizeCalendarDays('local_event',[]));assert.throws(()=>daily.addCalendarDayRange('local_event',[],'setup','2026-11-07','2026-11-03',{}));assert.throws(()=>daily.addCalendarDayRange('local_event',[],'setup','2026-01-01','2027-01-02',{start_time:null,end_time:null,end_next_day:false}),/at most/);
});
test('duplicate phase/day cannot silently overwrite timing; different phases on the same day are valid',()=>{
 const setup=day('setup','2026-11-03','08:00','12:00');assert.throws(()=>daily.normalizeCalendarDays('local_event',[setup,setup]),/already added/);
 assert.throws(()=>daily.addCalendarDayRange('local_event',[setup],'setup','2026-11-03','2026-11-03',{start_time:null,end_time:null,end_next_day:false}),/already added/);
 assert.deepEqual(daily.normalizeCalendarDays('local_event',[day('show','2026-11-03'),setup]).map(value=>value.phase),['setup','show']);
 assert.deepEqual(daily.CALENDAR_PHASES.dry_hire,['collection','return']);assert.equal(daily.calendarPhaseLabel('rehearsal'),'Rehearsal');
});
test('daily event dates have real gaps and explicit overnight coverage across months, without inventing phases',()=>{
 const days=[day('setup','2026-11-03'),day('show','2026-11-07','22:00','02:00',true),day('dismantling','2026-11-10')];
 const merged=schedule.mergeScheduleEvents([],[event],records(days))[0];assert.ok(schedule.scheduleIncludes(merged,'2026-11-03'));assert.ok(!schedule.scheduleIncludes(merged,'2026-11-04'));assert.ok(schedule.scheduleIncludes(merged,'2026-11-08'));assert.deepEqual(schedule.scheduleDayEntries(merged,'2026-11-08'),[days[1]]);
 assert.equal(daily.calendarDaysOnDate([day('dismantling','2026-12-31','23:00','01:00',true)],'2027-01-01').length,1);
});
test('legacy single-date markers stay explicit, typed and TBC; unspecified events are not guessed',()=>{
 assert.deepEqual(daily.calendarSingleDateMarkers({...event,show_date:'2026-11-07'}).map(value=>value.phase),['setup','show','dismantling']);
 assert.deepEqual(daily.calendarSingleDateMarkers({...event,event_type:'dry_hire',show_date:null}).map(value=>value.phase),['collection','return']);assert.deepEqual(daily.calendarSingleDateMarkers({...event,event_type:null}),[]);
 const payload=daily.calendarDailyPayload({type:'local_event',title:' DWTC ',venue:' Dubai ',note:' Note ',days:[day('show','2026-11-07')]});assert.equal(payload.p_title,'DWTC');assert.equal(payload.p_days[0].start_time,null);assert.ok(!('p_start_date'in payload));
});

const jsx=(type,props)=>({type,props});
function nodes(tree,check){const result=[];const visit=node=>{if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(check(node))result.push(node);visit(node.props?.children);};visit(tree);return result;}
const text=node=>Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):typeof node==='string'||typeof node==='number'?String(node):'';
function fields(type='local_event',initial=[]){
 let cursor=0;const values=[],effects=[];let days=initial,disabled=false;
 const react={useState(initial){const index=cursor++;if(!(index in values))values[index]=typeof initial==='function'?initial():initial;return[values[index],value=>{values[index]=typeof value==='function'?value(values[index]):value;}];},useRef(initial){return values[cursor++]??={current:initial};},useEffect(fn,deps){const index=cursor++,old=values[index];if(!old||deps.some((value,i)=>value!==old[i])){values[index]=deps;effects.push(fn);}}};
 const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../components/CalendarScheduleFields.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,exports={};
 const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),'@/lib/calendarDailySchedule':daily,'@/lib/calendarMonthLayout':monthLayout,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}};
 new Function('require','exports','document',code)(name=>imports[name]??assert.fail('Unexpected import '+name),exports,{activeElement:null});
 return {render(){cursor=0;const tree=exports.default({type,days,onChange:value=>{days=value;},disabled,initialDate:'2026-11-03'});for(const effect of effects.splice(0))effect();return tree;},get days(){return days;},disable(){disabled=true;}};
}
const button=(tree,name)=>nodes(tree,node=>node.type==='button'&&text(node).trim()===name)[0];
const input=(tree,label)=>nodes(tree,node=>node.type==='input'&&node.props['aria-label']===label)[0];
test('actual phase buttons select 3/4/5 directly with TBC, then edit only one day without changing opposite timing',()=>{
 const app=fields();let tree=app.render();assert.deepEqual(nodes(tree,node=>node.props?.['data-phase']).map(node=>node.props['data-phase']),['setup','rehearsal','show','dismantling']);
 nodes(tree,node=>node.props?.['data-phase']==='setup')[0].props.onClick();
 for(const date of ['2026-11-03','2026-11-04','2026-11-05']){tree=app.render();nodes(tree,node=>node.props?.['data-phase-date']===date)[0].props.onClick();}assert.equal(app.days.length,3);assert.ok(app.days.every(value=>value.start_time===null&&value.end_time===null));
 tree=app.render();nodes(tree,node=>node.props?.['aria-label']==='Edit timing: Setup 2026-11-04')[0].props.onClick();tree=app.render();assert.equal(input(tree,'Start time').props.disabled,true);
 nodes(tree,node=>node.type==='input'&&node.props.type==='checkbox')[0].props.onChange({target:{checked:false}});tree=app.render();input(tree,'Start time').props.onChange({target:{value:'08:30'}});tree=app.render();button(tree,'Apply timing').props.onClick();assert.equal(app.days[1].start_time,'08:30');assert.equal(app.days[1].end_time,null);assert.equal(app.days[0].start_time,null);
});
test('actual date selection toggles without duplicates, preserves other phases, and supports read-only / remove controls',()=>{
 const app=fields('local_event',[day('setup','2026-11-03')]);let tree=app.render();nodes(tree,node=>node.props?.['data-phase']==='setup')[0].props.onClick();tree=app.render();nodes(tree,node=>node.props?.['data-phase-date']==='2026-11-03')[0].props.onClick();assert.equal(app.days.length,0);tree=app.render();nodes(tree,node=>node.props?.['data-phase-date']==='2026-11-03')[0].props.onClick();assert.equal(app.days.length,1);tree=app.render();
 nodes(tree,node=>node.props?.['aria-label']==='Remove Setup 2026-11-03')[0].props.onClick();assert.equal(app.days.length,0);
 const readOnly=fields('dry_hire',[day('collection','2026-11-03')]);readOnly.disable();tree=readOnly.render();assert.equal(nodes(tree,node=>node.type==='button'||node.type==='select').length,0);assert.match(text(tree),/Collection/);assert.match(text(tree),/TBC/);
});
test('SQL hash guards match every daily function body and keep times nullable rather than assigning midnight',()=>{
 const sql=fs.readFileSync(path.join(__dirname,'../supabase/event-schedule-layout.sql'),'utf8'),crypto=require('node:crypto');
 for(const tag of ['daily_payload','daily_can_edit','daily_editor','daily_create','daily_save','details_payload','details_create','details_save']){const body=sql.split('as $'+tag+'$')[1].split('$'+tag+'$;')[0],hash=crypto.createHash('md5').update(body.replace(/\s/g,'')).digest('hex');assert.ok(sql.includes("'"+hash+"'"));}
 assert.match(sql,/start_time text check/);assert.match(sql,/end_time text check/);assert.doesNotMatch(sql,/default '00:00'|HASH_[A-Z_]+/);
});
test('same timing can be applied explicitly to a whole phase without changing other phase dates',()=>{
 const app=fields('local_event',[day('setup','2026-11-03'),day('setup','2026-11-04'),day('show','2026-11-07','12:00','22:00')]);let tree=app.render();nodes(tree,node=>node.props?.['data-phase']==='setup')[0].props.onClick();tree=app.render();button(tree,'Set same timing').props.onClick();tree=app.render();nodes(tree,node=>node.type==='input'&&node.props.type==='checkbox')[0].props.onChange({target:{checked:false}});tree=app.render();input(tree,'Start time').props.onChange({target:{value:'08:00'}});tree=app.render();button(tree,'Apply timing').props.onClick();assert.equal(app.days[0].start_time,'08:00');assert.equal(app.days[1].start_time,'08:00');assert.equal(app.days[2].start_time,'12:00');assert.equal(app.days[2].end_time,'22:00');
});
