const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),layout=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(read(file),{compilerOptions:{module:1,jsx:4,target:9}}).outputText)(name=>imports[name]??assert.fail('Unexpected import '+name),exports);return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':layout});
const row=(date,phase='show',next=false)=>({date,phase,start_time:'10:00',end_time:'18:00',end_next_day:next});
const event=(rows,more={})=>({id:'event:month',reference:'Planning',calendar_event_id:'month',source:'event',planningType:'local_event',list_type:'event',status:'planned',scheduleMode:'daily',scheduleRows:rows,linkedLists:[],title:'DWTC',start:rows[0]?.date,end:rows.at(-1)?.date,...more});
test('month timeline contains only the actual 28 to 31 dates, including leap and year boundaries',()=>{
 for(const [month,count]of [['2027-02',28],['2028-02',29],['2026-11',30],['2026-12',31],['2027-01',31]]){
  const dates=lanes.calendarMonthTimelineDays(month);assert.equal(dates.length,count);assert.equal(dates[0],month+'-01');assert.equal(dates.at(-1),month+'-'+count);assert.equal(new Set(dates).size,count);assert.ok(dates.every(date=>date.startsWith(month+'-')));
 }
 for(const bad of ['bad','2026-13','2026-00','2026-2','2026-02-01'])assert.throws(()=>lanes.calendarMonthTimelineDays(bad));
});
test('partial final timeline week keeps all last-day phases without inventing adjacent dates',()=>{
 for(const [month,last]of [['2026-12',31],['2026-11',30],['2028-02',29],['2027-02',28]]){
  const date=month+'-'+last,dates=lanes.calendarMonthTimelineDays(month),model=event([row(date,'show'),row(date,'dismantling')]),before=JSON.stringify(model);
  const [lane]=lanes.layoutEventLanes([model],dates);assert.equal(lane.tracks,1);assert.equal(lane.slices.length,2);
  assert.deepEqual(lane.slices.map(bar=>[bar.start,bar.end,bar.startDate,bar.endDate]),[[last-1,last-1,date,date],[last-1,last-1,date,date]]);
  assert.deepEqual(lane.slices.map(bar=>[bar.startFraction,bar.endFraction]),[[0,.5],[.5,1]]);assert.equal(JSON.stringify(model),before);
 }
});
test('continuous runs and overnight carryover clip at the real month edges without losing the final days',()=>{
 const dates=lanes.calendarMonthTimelineDays('2026-12'),input=event([row('2026-11-30','show',true),row('2026-12-29'),row('2026-12-30'),row('2026-12-31','dismantling',true)]);
 const [lane]=lanes.layoutEventLanes([input],dates);assert.equal(lane.bars[0].startDate,'2026-12-01');assert.equal(lane.bars[0].continuesBefore,true);assert.equal(lane.bars.at(-1).endDate,'2026-12-31');assert.equal(lane.bars.at(-1).continuesAfter,true);
 assert.ok(lane.slices.every(bar=>bar.start>=0&&bar.end<31));assert.ok(lane.bars.some(bar=>bar.startDate==='2026-12-29'&&bar.endDate==='2026-12-30'));
 const hire=event([],{planningType:'dry_hire',start:'2026-11-20',end:'2027-01-10'}),[booking]=lanes.layoutEventLanes([hire],dates);assert.deepEqual(booking.booking,{start:0,end:30});
});
const jsx=(type,props)=>({type,props});
const View=compile('components/CalendarEventLanes.tsx',{'react':{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/calendarMonthLayout':layout,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({},{get:(_,name)=>name})}}).default;
const nodes=(tree,predicate)=>{const out=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(predicate(node))out.push(node);visit(node.props?.children);}visit(tree);return out;};
test('fitted month keeps every clickable date and full same-day timing while using narrow labels',()=>{
 const dates=lanes.calendarMonthTimelineDays('2026-12'),chosen=[],tree=View({entries:[event([row('2026-12-31'),row('2026-12-31','dismantling')])],days:dates,selected:'2026-12-31',selectedEntryId:'',today:'2026-12-03',showData:true,loading:false,monthOverview:true,onSelect(){},onSelectEntry:(...args)=>chosen.push(args),onKeyDown(){},onDayRef(){}});
 assert.equal(tree.props['data-month-overview'],true);assert.match(tree.props['aria-label'],/all dates visible/);assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']).length,31);
 const bars=nodes(tree,n=>n.props?.['data-calendar-bar']);assert.deepEqual(bars.map(bar=>nodes(bar,n=>n.type==='strong')[0].props.children),['Sh','D']);
 assert.match(bars[1].props['aria-label'],/Dismantling.*31 Dec 2026.*10:00 – 18:00/);bars[1].props.onClick({detail:0});assert.deepEqual(chosen,[['event:month','2026-12-31']]);
});
test('month fit uses true width rather than hiding an oversized fixed-width table; phone rules remain separate',()=>{
 const css=read('components/EventSchedule.module.css'),client=read('components/EventScheduleClient.tsx');
 assert.match(css,/\.laneViewport\[data-month-overview="true"\][^}]*overflow-x: hidden; overflow-y: auto/);
 assert.match(css,/\[data-month-overview="true"\] \.laneTable[^}]*width: 100%; min-width: 0/);
 assert.match(css,/\[data-phone-overview="true"\] \.laneTable[^}]*\/15/);assert.match(client,/data-schedule-view="month"/);assert.doesNotMatch(client,/<CalendarEventLanes/);
 assert.doesNotMatch(read('components/CalendarEventLanes.tsx')+read('lib/calendarEventLanes.ts'),/\.rpc\(|\b(?:supabase|client)\.from\(|\.channel\(|setInterval/);
});
test('laptop weekend shading marks Saturday/Sunday only and retains selected/today states',()=>{
 const dates=lanes.calendarMonthTimelineDays('2026-12'),props={entries:[event([row('2026-12-05')])],days:dates,selected:'2026-12-05',selectedEntryId:'',today:'2026-12-05',showData:true,loading:false,monthOverview:true,onSelect(){},onSelectEntry(){},onKeyDown(){},onDayRef(){}};
 const tree=View(props),headers=nodes(tree,n=>n.props?.['data-schedule-day']);assert.deepEqual(headers.filter(n=>n.props['data-weekend']).map(n=>n.props['data-schedule-day']),['2026-12-05','2026-12-06','2026-12-12','2026-12-13','2026-12-19','2026-12-20','2026-12-26','2026-12-27']);
 const today=headers.find(n=>n.props['data-schedule-day']==='2026-12-05');assert.match(today.props.className,/laneWeekendDay/);assert.match(today.props.className,/laneDaySelected/);assert.equal(today.props['aria-current'],'date');assert.equal(today.props['aria-pressed'],true);
 assert.equal(nodes(tree,n=>n.type==='div'&&n.props?.['data-weekend']).length,8);
 assert.equal(nodes(View({...props,phoneOverview:true}),n=>n.props?.['data-weekend']).length,0);assert.equal(nodes(View({...props,monthOverview:false}),n=>n.props?.['data-weekend']).length,0);
});
test('laptop colored phases and Dry Hire band stretch to the row edges without changing phone spacing',()=>{
 const css=read('components/EventSchedule.module.css');
 assert.match(css,/\[data-month-overview="true"\] \.lanePhase, \[data-month-overview="true"\] \.laneBooking[^}]*align-self: stretch[^}]*margin-block: 0[^}]*border-radius: 0/);
 assert.match(css,/\[data-month-overview="true"\] \.laneWeekendDay \{ background: #eef0f3/);assert.match(css,/\[data-month-overview="true"\] \.laneWeekendCell \{ background: #f5f6f8/);
 assert.match(css,/\[data-phone-overview="true"\] \.lanePhase, \[data-phone-overview="true"\] \.laneBooking[^}]*margin-block: \.25rem/);
});
