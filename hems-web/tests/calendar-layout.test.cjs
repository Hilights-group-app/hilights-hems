const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const layout=require('../lib/calendarMonthLayout.ts'),schedule=require('../lib/eventSchedule.ts'),location=require('../lib/calendarLocation.ts');
const days=layout.visibleCalendarDays(schedule.scheduleMonthDays('2026-11'),'2026-11');
const row=(date,phase='setup',start=null,end=null,next=false)=>({date,phase,start_time:start,end_time:end,end_next_day:next});
const entry=(id='plan',rows=[],more={})=>({id,source:'event',list_type:'event',status:'planned',planningType:'local_event',scheduleMode:'daily',scheduleRows:rows,linkedLists:[],title:'DWTC',start:'2026-11-03',end:'2026-11-10',...more});
test('visible month has exactly its actual weeks, retaining all dates across 4/5/6-week months',()=>{
 for(const [month,count]of [['2027-02',28],['2026-12',35],['2026-11',42]]){
  const dates=layout.visibleCalendarDays(schedule.scheduleMonthDays(month),month);assert.equal(dates.length,count);assert.equal(new Date(dates[0]+'T12:00:00Z').getUTCDay(),1);assert.equal(new Date(dates.at(-1)+'T12:00:00Z').getUTCDay(),0);
  assert.ok(dates.includes(month+'-01'));assert.equal(new Set(dates).size,dates.length);
 }
});
test('identical consecutive phases span cells once, while gaps and changed timing remain separate',()=>{
 const weeks=layout.layoutCalendarWeeks([entry('plan',[row('2026-11-03'),row('2026-11-04'),row('2026-11-05'),row('2026-11-07','show','12:00','22:00'),row('2026-11-08','show','13:00','22:00')])],days);
 const bars=weeks.flatMap(week=>week.bars),setup=bars.find(bar=>bar.phase==='setup');assert.equal(setup.startDate,'2026-11-03');assert.equal(setup.endDate,'2026-11-05');assert.equal(setup.end-setup.start,2);assert.equal(setup.timing,'TBC');assert.equal(bars.filter(bar=>bar.phase==='show').length,2);assert.ok(!bars.some(bar=>bar.startDate<='2026-11-06'&&bar.endDate>='2026-11-06'));
});
test('week boundaries split a continuous phase without losing dates or overlapping lanes',()=>{
 const weeks=layout.layoutCalendarWeeks([entry('plan',[row('2026-11-07','show'),row('2026-11-08','show'),row('2026-11-09','show')])],days);
 const bars=weeks.flatMap(week=>week.bars);assert.equal(bars.length,2);assert.equal(bars[0].end,6);assert.equal(bars[0].continuesAfter,true);assert.equal(bars[1].start,0);assert.equal(bars[1].continuesBefore,true);
 const busy=layout.layoutCalendarWeeks(Array.from({length:9},(_,index)=>entry('plan-'+index,[row('2026-11-03'),row('2026-11-04')])),days);
 const week=busy.find(value=>value.days.includes('2026-11-03'));assert.equal(week.bars.length,3);assert.equal(week.hidden['2026-11-03'],6);assert.equal(week.hidden['2026-11-04'],6);assert.equal(new Set(week.bars.map(bar=>bar.lane)).size,3);
});
test('overnight and equipment-date coverage do not create a false production phase',()=>{
 const model=entry('plan',[row('2026-11-03','dismantling','23:00','02:00',true)],{linkedLists:[{start:'2026-11-03',end:'2026-11-06'}]});
 const bars=layout.layoutCalendarWeeks([model],days).flatMap(week=>week.bars),overnight=bars.find(bar=>bar.phase==='dismantling'),equipment=bars.find(bar=>bar.phase==='equipment');assert.equal(overnight.startDate,'2026-11-03');assert.equal(overnight.endDate,'2026-11-04');assert.match(overnight.timing,/\+1 day/);assert.equal(equipment.startDate,'2026-11-05');assert.equal(equipment.endDate,'2026-11-06');assert.equal(equipment.label,'Equipment dates');
});
test('old unlinked lists keep their real date coverage and list identity',()=>{
 const bars=layout.layoutCalendarWeeks([entry('hire',[],{source:'list',list_type:'dry_hire',planningType:null,scheduleMode:undefined,start:'2026-11-03',end:'2026-11-05'})],days).flatMap(week=>week.bars);assert.equal(bars.length,1);assert.equal(bars[0].entryId,'hire');assert.equal(bars[0].phase,'dry_hire');assert.equal(bars[0].endDate,'2026-11-05');
 const legacy=layout.layoutCalendarWeeks([entry('old',[],{planningType:null,scheduleMode:'single_dates',start:'2026-11-03',end:'2026-11-05'})],days).flatMap(week=>week.bars);assert.equal(legacy[0].phase,'event');assert.equal(legacy[0].label,'Event');
});
test('Maps search encodes venue text, preserves exact shared pins and rejects unsafe schemes or hosts',()=>{
 const href=location.calendarMapsSearch(' DWTC Hall 1 & 2 '),url=new URL(href);assert.equal(url.origin,'https://www.google.com');assert.equal(url.searchParams.get('query'),'DWTC Hall 1 & 2');assert.equal(url.searchParams.get('api'),'1');assert.equal(location.calendarMapsSearch(''), '');
 for(const value of ['https://maps.app.goo.gl/Pin123','https://goo.gl/maps/Pin123','https://maps.apple.com/?q=Dubai','https://www.bing.com/maps?cp=25~55','https://www.openstreetmap.org/#map=12/25/55'])assert.equal(location.normalizeCalendarLocationLink(value),new URL(value).href);
 for(const value of ['javascript:alert(1)','http://maps.google.com/?q=Dubai','https://maps.google.com.evil.example/','https://maps.google.com@evil.example/','https://user:pass@maps.google.com/','https://maps.google.com:8443/','https://www.google.com/maps-evil','https://evil.example/maps','https://maps.app.goo.gl/','https://maps.google.com/?q=space here'])assert.throws(()=>location.normalizeCalendarLocationLink(value));
 assert.equal(location.calendarLocationHref('DWTC','javascript:alert(1)'),location.calendarMapsSearch('DWTC'));
});
test('client metadata is trimmed and Local Event-only, with strict link validation',()=>{
 assert.deepEqual(location.calendarDetailPayload('local_event',' Media Pro ',' https://maps.app.goo.gl/Pin123 '),{p_client_name:'Media Pro',p_location_url:'https://maps.app.goo.gl/Pin123'});assert.equal(location.calendarDetailPayload('dry_hire','Hidden previous client','').p_client_name,'');assert.throws(()=>location.calendarDetailPayload('local_event','x'.repeat(161),''));assert.throws(()=>location.calendarDetailPayload('local_event','Client','javascript:alert(1)'));
});
test('compact layout styles and app search changes are scoped to Event Schedule, with no monthly counter',()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8'),view=read('components/EventScheduleClient.tsx'),global=read('app/globals.css'),top=read('components/TopBar.tsx'),css=read('components/EventSchedule.module.css');
 assert.doesNotMatch(view,/type="search"|entries this month|monthCount/);assert.match(view,/<CalendarMonthGrid/);assert.match(top,/showPrivateNav && pathname!=="\/events"/);assert.match(top,/data-hems-schedule=\{pathname==="\/events"/);assert.match(global,/\[data-hems-topbar\]\[data-hems-schedule="true"\]/);assert.match(css,/\.iconButton \{ width: 1\.5rem/);assert.match(css,/\.spanningBar/);assert.match(css,/\.pickerChosen/);
});
test('rendered month bars are independent accessible buttons, never nested inside date buttons',()=>{
 const jsx=(type,props)=>({type,props}),source=fs.readFileSync(path.join(__dirname,'../components/CalendarMonthGrid.tsx'),'utf8'),exports={};
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const lanes={};new Function('require','exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/calendarEventLanes.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>({'./eventSchedule':schedule,'./calendarMonthLayout':layout})[name]??assert.fail(name),lanes);
 const imports={react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})}};new Function('require','exports',code)(name=>imports[name]??assert.fail(name),exports);
 const nodes=(tree,check)=>{const result=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(check(node))result.push(node);visit(node.props?.children);}visit(tree);return result;};
 const chosen=[],model=entry('plan',[row('2026-11-03'),row('2026-11-04'),row('2026-11-05')]);
 const tree=exports.default({entries:[model],days,month:'2026-11',selected:'2026-11-03',today:'2026-11-03',showData:true,loading:false,byDay:new Map(),onSelect:date=>chosen.push(date),onKeyDown(){},onDayRef(){}});
 const dates=nodes(tree,node=>node.props?.['data-schedule-day']),bars=nodes(tree,node=>node.props?.['data-calendar-bar']);assert.equal(dates.length,42);assert.equal(bars.length,1);assert.equal(bars[0].props.style.gridColumn,'2 / span 3');assert.match(bars[0].props['aria-label'],/DWTC, Setup/);assert.ok(dates.every(date=>nodes(date.props.children,node=>node.type==='button').length===0));
 bars[0].props.onClick({detail:0});assert.deepEqual(chosen,['2026-11-03']);bars[0].props.onClick({detail:1,clientX:250,currentTarget:{getBoundingClientRect:()=>({left:0,width:300})}});assert.equal(chosen[1],'2026-11-05');
});
test('Month keeps Show and Dismantling in one event lane with non-overlapping day halves',()=>{
 const model=entry('same',[row('2026-11-07','show','10:00','18:00'),row('2026-11-07','dismantling','20:00','23:00')]),before=JSON.stringify(model);
 const week=layout.layoutCalendarEventWeeks([model],days).find(week=>week.bars.length);
 assert.equal(week.lanes,1);assert.equal(week.bars.length,2);assert.ok(week.bars.every(bar=>bar.lane===0));
 assert.deepEqual(week.bars.map(bar=>[bar.startFraction,bar.endFraction]),[[0,.5],[.5,1]]);assert.equal(JSON.stringify(model),before);
 assert.equal(layout.calendarSliceLabel(week.bars[1]),'Dism.');assert.equal(week.bars[1].label,'Dismantling');
});
test('Month overflow counts hidden events once, not once per overlapping phase',()=>{
 const models=Array.from({length:5},(_,index)=>entry('event-'+index,[row('2026-11-07','show'),row('2026-11-07','dismantling')]));
 const week=layout.layoutCalendarEventWeeks(models,days).find(week=>week.bars.length);
 assert.equal(week.lanes,3);assert.equal(week.bars.length,6);assert.equal(week.hidden['2026-11-07'],2);
 assert.equal(new Set(week.bars.map(bar=>bar.entryId)).size,3);
});
