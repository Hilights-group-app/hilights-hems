const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),month=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(name=>imports[name]??assert.fail(name),exports);return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':month});
const jsx=(type,props)=>({type,props});
const Grid=compile('components/CalendarMonthGrid.tsx',{react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({},{get:(_,key)=>key})}}).default;
const nodes=(tree,check)=>Array.isArray(tree)?tree.flatMap(value=>nodes(value,check)):tree&&typeof tree==='object'?[...(check(tree)?[tree]:[]),...nodes(tree.props?.children,check)]:[];
const hire=index=>({id:'event:hire-'+index,calendar_event_id:'hire-'+index,reference:'Planning',list_type:'event',status:'planned',source:'event',planningType:'dry_hire',title:'Company '+index,scheduleMode:'single_dates',scheduleRows:[],linkedLists:[],start:'2026-12-07',end:'2026-12-12'});
const days=month.visibleCalendarDays(schedule.scheduleMonthDays('2026-12'),'2026-12');
function render(entries,more={}){return Grid({entries,days,month:'2026-12',selected:'2026-12-07',today:'2026-12-05',showData:true,loading:false,byDay:new Map(),onSelect(){},onKeyDown(){},onDayRef(){},...more});}

test('four concurrent Dry Hires are visible in four separate compact lanes, without changing source entries',()=>{
 const entries=Array.from({length:4},(_,i)=>hire(i)),before=JSON.stringify(entries),tree=render(entries,{maxLanes:4});
 const week=nodes(tree,n=>n.props?.['data-calendar-week']==='2026-12-07')[0],bars=nodes(week,n=>n.props?.['data-calendar-bar']);
 assert.equal(tree.props['data-calendar-capacity'],4);assert.equal(week.props['data-calendar-lanes'],4);assert.equal(bars.length,4);
 assert.equal(new Set(bars.map(n=>n.props.style.gridRow)).size,4);assert.equal(nodes(week,n=>n.props?.className==='more').length,0);
 assert.deepEqual(bars.map(n=>n.props['data-calendar-bar']).sort(),entries.map(n=>n.id).sort());assert.equal(JSON.stringify(entries),before);
});
test('the default miniature grid still caps at three lanes and keeps its overflow indicator',()=>{
 const tree=render(Array.from({length:4},(_,i)=>hire(i))),week=nodes(tree,n=>n.props?.['data-calendar-week']==='2026-12-07')[0];
 assert.equal(tree.props['data-calendar-capacity'],3);assert.equal(week.props['data-calendar-lanes'],3);
 assert.equal(nodes(week,n=>n.props?.['data-calendar-bar']).length,3);assert.equal(nodes(week,n=>n.props?.className==='more').length,6);
});
test('a fifth event remains explicitly available through +more, never a silent clipped bar',()=>{
 const selected=[],tree=render(Array.from({length:5},(_,i)=>hire(i)),{maxLanes:4,onSelect:date=>selected.push(date)}),week=nodes(tree,n=>n.props?.['data-calendar-week']==='2026-12-07')[0];
 assert.equal(nodes(week,n=>n.props?.['data-calendar-bar']).length,4);
 const more=nodes(week,n=>n.props?.className==='more');assert.equal(more.length,6);assert.match(more[0].props['aria-label'],/^1 more schedule entries on 7 Dec 2026$/);more[0].props.onClick();assert.deepEqual(selected,['2026-12-07']);
});
test('shared Show/Dismantling phases retain one event lane, accessible dates and half-day widths without grid times',()=>{
 const local={...hire(3),title:'Expo',planningType:'local_event',scheduleMode:'daily',scheduleRows:[{date:'2026-12-07',phase:'show',start_time:'09:00',end_time:'18:00',end_next_day:false},{date:'2026-12-07',phase:'dismantling',start_time:'18:00',end_time:'23:00',end_next_day:false}]};
 const tree=render([hire(0),hire(1),hire(2),local],{maxLanes:4}),bars=nodes(tree,n=>n.props?.['data-calendar-bar']===local.id);
 assert.equal(bars.length,2);assert.equal(new Set(bars.map(n=>n.props.style.gridRow)).size,1);assert.ok(bars.every(n=>n.props['data-shared-day']));
 assert.match(bars[0].props['aria-label'],/Expo, Show, 7 Dec 2026/);assert.match(bars[1].props['aria-label'],/Expo, Dismantling, 7 Dec 2026/);
 for(const bar of bars)assert.doesNotMatch(JSON.stringify(bar.props),/09:00|18:00|23:00|TBC/);
 assert.equal(local.scheduleRows[0].start_time,'09:00');assert.equal(local.scheduleRows[1].end_time,'23:00');
 assert.equal(bars[0].props.style.marginRight,'50%');assert.equal(bars[1].props.style.marginLeft,'50%');
});
test('loading/signed-out data gates still hide event bars and overflow at four-lane capacity',()=>{
 const tree=render(Array.from({length:5},(_,i)=>hire(i)),{maxLanes:4,showData:false,loading:true});
 assert.equal(nodes(tree,n=>n.props?.['data-calendar-bar']).length,0);assert.equal(nodes(tree,n=>n.props?.className==='more').length,0);
 assert.ok(nodes(tree,n=>n.props?.['data-calendar-week']).every(n=>n.props['data-calendar-lanes']===1));
});
test('four laptop rows fit inside the old three-row minimum, while all phone adaptive rules remain separate',()=>{
 const css=read('components/EventSchedule.module.css'),compact=css.slice(css.indexOf('/* Compact laptop rows:'),css.indexOf('/* Phone Month stays inside'));
 assert.match(compact,/grid-template-rows: 20px repeat\(var\(--calendar-lanes\),22px\) minmax\(14px,1fr\)/);
 assert.match(compact,/min-height: max\(78px,calc\(34px \+ var\(--calendar-lanes\)\*22px\)\)/);
 assert.ok(20+4*22+14<=23+3*29+16,'four compact rows take no more minimum height than three previous rows');
 const selectors=[...compact.matchAll(/([^{}]+)\{/g)].map(match=>match[1].trim()).filter(value=>!value.startsWith('/*'));
 assert.ok(selectors.length>=3);assert.ok(selectors.every(value=>value.startsWith('.page:not([data-phone-calendar="true"]) .monthGrid[data-calendar-capacity="4"]')));
 assert.match(compact,/font-size: \.5625rem/);assert.match(compact,/font-size: \.5rem/);assert.match(compact,/padding-block: 0/);
 const phone=css.slice(css.indexOf('/* Phone Month stays inside'));
 assert.match(phone,/font-size: clamp\(7px,calc\(27cqh \/ var\(--calendar-lanes\)\),10px\)/);assert.match(phone,/repeat\(var\(--calendar-weeks\),minmax\(0,1fr\)\)/);
});
