const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),month=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(name=>imports[name]??assert.fail(name),exports);return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':month});
const jsx=(type,props)=>({type,props});
const Grid=compile('components/CalendarMonthGrid.tsx',{react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({},{get:(_,key)=>key})}}).default;
const nodes=(tree,check)=>Array.isArray(tree)?tree.flatMap(value=>nodes(value,check)):tree&&typeof tree==='object'?[...(check(tree)?[tree]:[]),...nodes(tree.props?.children,check)]:[];
const text=tree=>Array.isArray(tree)?tree.map(text).join(' '):tree&&typeof tree==='object'?text(tree.props?.children):String(tree??'');
const hire=(id,start='2026-12-01',end='2026-12-06')=>({id,source:'event',calendar_event_id:id,list_type:'event',reference:'Planning',status:'planned',planningType:'dry_hire',title:'Company '+id,start,end,scheduleMode:'single_dates',scheduleRows:[],linkedLists:[]});
function render(entries,more={}){const value=more.month||'2026-12',days=month.visibleCalendarDays(schedule.scheduleMonthDays(value),value);return Grid({entries,days,month:value,selected:value+'-01',today:value+'-01',showData:true,loading:false,byDay:new Map(),onSelect(){},onKeyDown(){},onDayRef(){},showAll:true,...more});}

test('show-all overrides the former phone/laptop limit and keeps all 4, 5, 8 and 20 events directly visible',()=>{
 for(const maxLanes of [3,4])for(const count of [4,5,8,20]){
  const entries=Array.from({length:count},(_,i)=>hire(String(i))),before=JSON.stringify(entries),tree=render(entries,{maxLanes});
  const week=nodes(tree,n=>n.props?.['data-calendar-week']==='2026-11-30')[0],bars=nodes(week,n=>n.props?.['data-calendar-bar']);
  assert.equal(tree.props['data-calendar-capacity'],'all');assert.equal(week.props['data-calendar-lanes'],count);
  assert.deepEqual(bars.map(n=>n.props['data-calendar-bar']).sort(),entries.map(e=>e.id).sort());assert.equal(new Set(bars.map(n=>n.props.style.gridRow)).size,count);
  assert.equal(nodes(tree,n=>n.props?.className==='more').length,0);assert.equal(JSON.stringify(entries),before);
 }
});
test('4/5/6-week months retain every real date and every scheduled event, including clipped first/last days',()=>{
 for(const [value,weeks,last]of [['2027-02',4,'28'],['2026-12',5,'31'],['2026-11',6,'30']]){
  const entries=Array.from({length:8},(_,i)=>hire(String(i),value+'-01',value+'-'+last)),tree=render(entries,{month:value});
  assert.equal(nodes(tree,n=>n.props?.['data-calendar-week']).length,weeks);assert.ok(nodes(tree,n=>n.props?.['data-schedule-day']===value+'-'+last).length);
  const bars=nodes(tree,n=>n.props?.['data-calendar-bar']);
  for(const entry of entries){const own=bars.filter(n=>n.props['data-calendar-bar']===entry.id);assert.equal(own.length,weeks);assert.equal(own.filter(n=>text(n).includes(entry.title)).length,1);}
  assert.equal(nodes(tree,n=>n.props?.className==='more').length,0);
 }
});
test('all shared-day phases retain one event lane, date widths, colours and clickable original details, without time text',()=>{
 const local={...hire('expo'),title:'Expo',planningType:'local_event',scheduleMode:'daily',scheduleRows:[
  {date:'2026-12-01',phase:'setup',start_time:null,end_time:null,end_next_day:false},
  {date:'2026-12-03',phase:'show',start_time:'09:00',end_time:'18:00',end_next_day:false},
  {date:'2026-12-03',phase:'dismantling',start_time:'18:00',end_time:'23:00',end_next_day:false}
 ]},selected=[],tree=render([local,...Array.from({length:5},(_,i)=>hire(String(i)))],{onSelectEntry:(...args)=>selected.push(args)});
 const phases=nodes(tree,n=>n.props?.['data-calendar-bar']===local.id),shared=phases.filter(n=>n.props['data-shared-day']);
 assert.equal(shared.length,2);assert.equal(new Set(phases.map(n=>n.props.style.gridRow)).size,1);
 assert.equal(shared[0].props.style.marginRight,'50%');assert.equal(shared[1].props.style.marginLeft,'50%');
 for(const phase of phases){assert.doesNotMatch(text(phase)+phase.props.title+phase.props['aria-label'],/\d{2}:\d{2}|\bTBC\b/);assert.equal(phase.props.style.backgroundColor,lanes.calendarPhaseStyle(local,phase.props['data-phase']).backgroundColor);}
 shared[1].props.onClick({detail:0});assert.deepEqual(selected,[['expo','2026-12-03']]);
});
test('same-name identities each keep a title, and auth/error gates cannot leak hidden counts or event names',()=>{
 const entries=Array.from({length:8},(_,i)=>({...hire(String(i)),title:'Same company'})),tree=render(entries);
 assert.equal(nodes(tree,n=>n.props?.['data-calendar-bar']).filter(n=>text(n).includes('Same company')).length,8);
 const hidden=render(entries,{showData:false,loading:true});assert.equal(nodes(hidden,n=>n.props?.['data-calendar-bar']).length,0);assert.equal(nodes(hidden,n=>n.props?.className==='more').length,0);
 assert.ok(nodes(hidden,n=>n.props?.['data-calendar-week']).every(n=>n.props['data-calendar-lanes']===1));assert.doesNotMatch(text(hidden),/Same company/);
});
test('adaptive all-event rules shrink inside equal-height weeks, preserve small phone dates, and never hide event nodes',()=>{
 const css=read('components/EventSchedule.module.css'),all=css.slice(css.indexOf('/* Full Month overview:'),css.indexOf('/* NavigationFeedbackLink'));
 assert.match(all,/grid-template-rows: repeat\(var\(--calendar-weeks\),minmax\(0,1fr\)\)/);
 assert.match(all,/20px repeat\(var\(--calendar-lanes\),minmax\(0,16px\)\)/);assert.match(all,/14px repeat\(var\(--calendar-lanes\),minmax\(0,14px\)\)/);
 assert.match(all,/container: calendar-all-week \/ size/);assert.match(all,/92cqh - 16px/);assert.match(all,/92cqh - 22px/);assert.match(all,/margin-block: min\(\.5px,calc\(4cqh \/ var\(--calendar-lanes\)\)\)/);
 assert.doesNotMatch(all,/display:\s*none|visibility:\s*hidden|height:\s*0px|nth-child/);
 assert.match(css,/font-size: clamp\(7px,9cqh,9px\)/);assert.match(read('components/EventScheduleClient.tsx'),/byDay=\{byDay\} showAll onSelect=/);
});
