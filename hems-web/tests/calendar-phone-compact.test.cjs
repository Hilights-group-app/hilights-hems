const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),month=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(name=>imports[name]??assert.fail(name),exports);return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':month});
const jsx=(type,props)=>({type,props});
const Grid=compile('components/CalendarMonthGrid.tsx',{react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({},{get:(_,key)=>key})}}).default;
const nodes=(tree,check)=>Array.isArray(tree)?tree.flatMap(value=>nodes(value,check)):tree&&typeof tree==='object'?[...(check(tree)?[tree]:[]),...nodes(tree.props?.children,check)]:[];
const hire=(id,start='2026-12-01',end='2026-12-06')=>({id,source:'event',calendar_event_id:id,list_type:'event',reference:'Planning',status:'planned',planningType:'dry_hire',title:'Hire '+id,start,end,scheduleMode:'single_dates',scheduleRows:[],linkedLists:[]});
const local=(id,start='2026-12-01',end='2026-12-06')=>({...hire(id,start,end),title:'Local '+id,planningType:'local_event',showDate:start});
function render(entries,more={}){const days=month.visibleCalendarDays(schedule.scheduleMonthDays(more.month||'2026-12'),more.month||'2026-12');return Grid({entries,days,month:'2026-12',selected:'2026-12-01',today:'2026-12-05',showData:true,loading:false,byDay:new Map(),onSelect(){},onKeyDown(){},onDayRef(){},...more});}
const weeks=tree=>nodes(tree,n=>n.props?.['data-calendar-week']);
const tracks=week=>week.props.style['--phone-calendar-event-tracks'];

test('single-line Dry Hire lanes reserve only 14px rather than an equal share of the week',()=>{
 const entries=[hire('a'),hire('b'),hire('c')],before=JSON.stringify(entries),tree=render(entries),week=weeks(tree)[0];
 assert.equal(week.props['data-calendar-lanes'],3);assert.equal(tracks(week),'minmax(0,14px) minmax(0,14px) minmax(0,14px)');
 assert.equal(nodes(week,n=>n.props?.['data-calendar-bar']).length,3);assert.equal(JSON.stringify(entries),before);
});
test('mixed local/second-line phases keep a larger track, including reused lanes',()=>{
 const tree=render([hire('a'),hire('b'),local('c')]),week=weeks(tree)[0];
 assert.equal((tracks(week).match(/14px/g)||[]).length,2);assert.equal((tracks(week).match(/26px/g)||[]).length,1);
 const reused=render([hire('one','2026-12-01','2026-12-02'),local('two','2026-12-03','2026-12-05')]),first=weeks(reused)[0];
 assert.equal(first.props['data-calendar-lanes'],1);assert.equal(tracks(first),'minmax(0,26px)','a local phase later in the same lane must not be compressed to single-line height');
});
test('the number of row tracks always matches the actual visible lanes, across 4/5/6-week months',()=>{
 for(const [value,count,last]of [['2027-02',4,'28'],['2026-12',5,'31'],['2026-11',6,'30']]){
  const model=Array.from({length:5},(_,index)=>hire('event-'+index,value+'-01',value+'-'+last)),tree=render(model,{month:value});
  assert.equal(weeks(tree).length,count);assert.ok(nodes(tree,n=>n.props?.['data-schedule-day']===value+'-'+last).length);
  for(const week of weeks(tree))assert.equal((tracks(week).match(/minmax\(/g)||[]).length,week.props['data-calendar-lanes']);
  assert.ok(nodes(tree,n=>n.props?.className==='more').length);assert.equal(tree.props['data-calendar-capacity'],3);
 }
});
test('empty/loading/sign-out grids keep one generic row without leaking hidden equipment names or counts',()=>{
 for(const entries of [[],[hire('private')]]){
  const tree=render(entries,{showData:false,loading:true});assert.equal(nodes(tree,n=>n.props?.['data-calendar-bar']).length,0);assert.equal(nodes(tree,n=>n.props?.className==='more').length,0);
  assert.ok(weeks(tree).every(week=>week.props['data-calendar-lanes']===1&&tracks(week)==='minmax(0,26px)'));
 }
});
test('smaller day numbers and compact Dry Hire height are phone-only, with equal-height month weeks retained',()=>{
 const css=read('components/EventSchedule.module.css'),scope='.page[data-phone-calendar="true"][data-schedule-view="month"]';
 const rule=selector=>css.slice(css.indexOf(`${scope} ${selector} {`)).split('}')[0];
 assert.match(rule('.calendarWeek'),/grid-template-rows: minmax\(0,14px\) var\(--phone-calendar-event-tracks/);assert.match(rule('.calendarWeek'),/minmax\(10px,1fr\)/);
 assert.match(rule('.dayNumber'),/font-size: clamp\(7px,9cqh,9px\)/);assert.equal((rule('.dayNumber').match(/,12px\)/g)||[]).length,2);
 assert.match(rule('.spanningBar[data-phase="dry_hire"]'),/max-height: 12px/);assert.match(rule('.spanningBar[data-phase="dry_hire"] strong'),/font-size: clamp\(7px,calc\(24cqh \/ var\(--calendar-lanes\)\),9px\)/);
 const beforePhone=css.slice(0,css.indexOf('/* Phone Month stays inside'));assert.doesNotMatch(beforePhone,/--phone-calendar-event-tracks|max-height: 12px/);
 assert.match(rule('.calendarWeeks'),/repeat\(var\(--calendar-weeks\),minmax\(0,1fr\)\)/);assert.match(rule('.monthGrid'),/overflow: hidden/);
});
test('compact bars retain full accessible labels and open their original inline sidebar detail handler',()=>{
 const selected=[],tree=render([hire('a')],{onSelectEntry:(...args)=>selected.push(args)}),bar=nodes(tree,n=>n.props?.['data-calendar-bar'])[0];
 assert.match(bar.props['aria-label'],/Hire a, Dry Hire, 1 Dec 2026 to 6 Dec 2026/);assert.equal(bar.props.title,'Hire a · Dry Hire');
 bar.props.onClick({detail:0});assert.deepEqual(selected,[['a','2026-12-01']]);
});
