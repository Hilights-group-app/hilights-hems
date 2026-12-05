const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const layout=require('../lib/calendarMonthLayout.ts'),schedule=require('../lib/eventSchedule.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const row=(date,phase)=>({date,phase,start_time:'10:00',end_time:'20:00',end_next_day:false});
const entry=(id,date)=>({id,source:'event',list_type:'event',status:'planned',planningType:'local_event',scheduleMode:'daily',scheduleRows:[row(date,'show'),row(date,'dismantling')],linkedLists:[],title:`Event ${id}`,start:date,end:date});

function renderer(){
  const jsx=(type,props)=>({type,props}),exports={};
  const code=ts.transpileModule(read('components/CalendarMonthGrid.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  const lanes={};new Function('require','exports',ts.transpileModule(read('lib/calendarEventLanes.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>({'./eventSchedule':schedule,'./calendarMonthLayout':layout})[name]??assert.fail(name),lanes);
  const imports={react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}};
  new Function('require','exports',code)(name=>imports[name]??assert.fail(name),exports);
  return exports.default;
}
function nodes(tree,check){const result=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(check(node))result.push(node);visit(node.props?.children);}visit(tree);return result;}

test('phone Month uses equal shrinkable week tracks, never intrinsic event-content height',()=>{
  const css=read('components/EventSchedule.module.css');
  const scope='.page[data-phone-calendar="true"][data-schedule-view="month"]';
  const rule=name=>css.slice(css.lastIndexOf(`${scope} .${name} {`)).split('}')[0];
  assert.match(rule('monthGrid'),/overflow: hidden/);
  assert.match(rule('calendarWeeks'),/min-height: 0/);
  assert.match(rule('calendarWeeks'),/repeat\(var\(--calendar-weeks\),minmax\(0,1fr\)\)/);
  assert.match(rule('calendarWeek'),/container: phone-month-week \/ size/);
  assert.match(rule('calendarWeek'),/min-height: 0/);
  assert.match(rule('calendarWeek'),/repeat\(var\(--calendar-lanes\),minmax\(0,1fr\)\)/);
  assert.doesNotMatch(rule('calendarWeek'),/min-content|\b28px|\b29px|\b74px/);
  assert.match(css,/\.calendarWeeks \{ display: grid; grid-template-rows: repeat\(var\(--calendar-weeks\),minmax\(min-content,1fr\)\)/); // unchanged desktop
});

test('only miniature phone bars shrink text as lanes fill; details keep full text and timing',()=>{
  const css=read('components/EventSchedule.module.css');
  assert.match(css,/\.spanningBar strong \{\s*font-size: clamp\(7px,calc\(27cqh \/ var\(--calendar-lanes\)\),10px\)/);
  assert.match(css,/@container phone-month-week \(max-height: 96px\)[\s\S]*?data-calendar-lanes="3"[^}]*display: none/);
  assert.match(css,/@container phone-month-week \(max-height: 70px\)[\s\S]*?data-calendar-lanes="2"[^}]*display: none/);
  assert.match(read('components/CalendarMonthGrid.tsx'),/title=\{`\$\{bar.title\} · \$\{bar.label\}/);
  assert.match(read('components/EventScheduleClient.tsx'),/calendarTimingLabel\(day\)/);
});

test('busy 4/5/6-week months keep every real date and at most three event rows per week',()=>{
  const render=renderer();
  for(const [month,weekCount,last]of [['2027-02',4,'28'],['2026-12',5,'31'],['2026-11',6,'30']]){
    const days=layout.visibleCalendarDays(schedule.scheduleMonthDays(month),month);
    const entries=days.filter(date=>date.startsWith(month)).flatMap(date=>Array.from({length:20},(_,i)=>entry(`${date}-${i}`,date)));
    const before=JSON.stringify(entries),chosen=[];
    const tree=render({entries,days,month,selected:`${month}-01`,today:`${month}-01`,showData:true,loading:false,byDay:new Map(days.map(date=>[date,entries.filter(item=>item.start===date)])),onSelect:date=>chosen.push(date),onKeyDown(){},onDayRef(){}});
    const dates=nodes(tree,node=>node.props?.['data-schedule-day']);
    assert.equal(dates.length,weekCount*7);
    assert.ok(dates.some(node=>node.props['data-schedule-day']===`${month}-${last}`));
    const weeks=nodes(tree,node=>node.props?.['data-calendar-week']);assert.equal(weeks.length,weekCount);
    assert.ok(weeks.every(node=>node.props['data-calendar-lanes']<=3));
    const more=nodes(tree,node=>node.props?.className==='more');assert.ok(more.length>0);
    assert.ok(more.every(node=>node.props['aria-label'].startsWith('17 more schedule entries on ')));
    more[0].props.onClick();assert.equal(chosen.length,1);
    const selectedDate=chosen[0];assert.equal(entries.filter(item=>item.start===selectedDate).length,20);
    assert.equal(JSON.stringify(entries),before);
  }
});

test('loading/sign-out does not expose hidden event counts or grow the month layout',()=>{
  const render=renderer(),month='2026-11',days=layout.visibleCalendarDays(schedule.scheduleMonthDays(month),month);
  const tree=render({entries:Array.from({length:10},(_,i)=>entry(String(i),'2026-11-02')),days,month,selected:'2026-11-02',today:'2026-11-02',showData:false,loading:true,byDay:new Map(),onSelect(){},onKeyDown(){},onDayRef(){}});
  assert.equal(nodes(tree,node=>node.props?.['data-calendar-bar']).length,0);
  assert.equal(nodes(tree,node=>node.props?.className==='more').length,0);
  assert.equal(nodes(tree,node=>node.props?.['data-schedule-day']).length,42);
  assert.ok(nodes(tree,node=>node.props?.['data-calendar-week']).every(node=>node.props['data-calendar-lanes']===1));
});
