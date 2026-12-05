const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),month=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,deps,globals={}){const exports={};new Function('require','exports',...Object.keys(globals),ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(name=>deps[name]??assert.fail(name),exports,...Object.values(globals));return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':month});
const day=(date,phase,start='08:30',end='19:30')=>({date,phase,start_time:start,end_time:end,end_next_day:false});
const entry=(id='a',more={})=>({id:'event:'+id,reference:'Planning',source:'event',list_type:'event',status:'planned',calendar_event_id:id,planningType:'dry_hire',title:'Media Pro',scheduleMode:'daily',scheduleRows:[day('2026-12-01','collection'),day('2026-12-20','return')],start:'2026-12-01',end:'2026-12-20',linkedLists:[],...more});
const days=schedule.scheduleMonthDays('2026-12');
test('Dry Hire grid is one continuous inclusive range with no markers, Equipment dates or timing',()=>{
 for(const source of ['event','list']){
  const model=entry('hire',{source,list_type:source==='list'?'dry_hire':'event'}),before=JSON.stringify(model),weeks=lanes.layoutCalendarGridWeeks([model],days),bars=weeks.flatMap(week=>week.bars);
  assert.ok(bars.length);assert.ok(bars.every(bar=>bar.phase==='dry_hire'&&bar.label==='Dry Hire'&&bar.timing===''));
  const covered=weeks.flatMap(week=>week.bars.flatMap(bar=>week.days.slice(bar.start,bar.end+1)));
  assert.equal(new Set(covered).size,20);assert.ok(covered.includes('2026-12-01'));assert.ok(covered.includes('2026-12-20'));assert.ok(!covered.includes('2026-12-21'));
  assert.equal(bars.filter(bar=>bar.showTitle).length,1);assert.equal(bars.filter(bar=>lanes.calendarGridLabel(bar).includes('Media Pro')).length,1);
  assert.equal(lanes.calendarGridLabel(bars[0]),'Media Pro · Dry Hire');assert.equal(JSON.stringify(model),before);
  assert.equal(lanes.calendarGridIncludes(model,'2026-12-10'),true);assert.equal(lanes.calendarGridIncludes(model,'2026-12-21'),false);
 }
});
test('Local Event phase/timing changes do not repeat its name or lose phases, gaps or shared days',()=>{
 const model=entry('expo',{planningType:'local_event',title:'Dubai Expo',scheduleRows:[day('2026-12-01','setup'),day('2026-12-02','setup','09:00','20:00'),day('2026-12-04','show'),day('2026-12-04','dismantling','22:00','23:00'),day('2026-12-12','dismantling')]}),before=JSON.stringify(model);
 const weeks=lanes.layoutCalendarGridWeeks([model],days),bars=weeks.flatMap(week=>week.bars);
 assert.equal(bars.filter(bar=>bar.showTitle).length,1);assert.equal(bars.filter(bar=>lanes.calendarGridLabel(bar).includes('Dubai Expo')).length,1);
 assert.ok(bars.some(bar=>bar.phase==='setup'&&bar.timing==='09:00 – 20:00'));assert.ok(bars.some(bar=>bar.phase==='show'));
 assert.equal(bars.filter(bar=>bar.startDate==='2026-12-04').length,2);assert.ok(!bars.some(bar=>bar.startDate<='2026-12-03'&&bar.endDate>='2026-12-03'));
 assert.equal(lanes.calendarGridIncludes(model,'2026-12-03'),false);
 assert.equal(JSON.stringify(model),before);
});
test('clipped continuations name the first visible segment, while separate same-name identities each retain one title',()=>{
 const models=[entry('first',{start:'2026-11-01',end:'2027-01-10'}),entry('second',{start:'2026-12-03',end:'2026-12-06'})];
 const bars=lanes.layoutCalendarGridWeeks(models,days).flatMap(week=>week.bars);
 for(const model of models)assert.equal(bars.filter(bar=>bar.entryId===model.id&&bar.showTitle).length,1);
 assert.equal(lanes.layoutCalendarGridWeeks(models,[]).length,0);
 const nextDays=schedule.scheduleMonthDays('2027-01');assert.equal(lanes.layoutCalendarGridWeeks([models[0]],nextDays).flatMap(week=>week.bars).filter(bar=>bar.showTitle).length,1);
});
test('all-hidden early segments cannot consume the only visible event title',()=>{
 const a=entry('a',{title:'A first',start:'2026-11-30',end:'2026-12-06'}),b=entry('b',{title:'B later',start:'2026-12-01',end:'2026-12-20'});
 const weeks=lanes.layoutCalendarGridWeeks([a,b],days,1),bars=weeks.flatMap(week=>week.bars);
 for(const id of new Set(bars.map(bar=>bar.entryId)))assert.equal(bars.filter(bar=>bar.entryId===id&&bar.showTitle).length,1);
 assert.ok(weeks.some(week=>Object.keys(week.hidden).length));
 assert.ok(bars.find(bar=>bar.entryId===b.id&&bar.showTitle).startDate>='2026-12-07');
});
const jsx=(type,props)=>({type,props});
function nodes(node,predicate){return Array.isArray(node)?node.flatMap(child=>nodes(child,predicate)):node&&typeof node==='object'?[...(predicate(node)?[node]:[]),...nodes(node.props?.children,predicate)]:[];}
function text(node){return Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):String(node??'');}
const Grid=compile('components/CalendarMonthGrid.tsx',{react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({},{get:(_,key)=>key})}}).default;
test('real month grid hides all Dry Hire timing/marker text but remains clickable and fully named in accessibility',()=>{
 const model=entry(),chosen=[],tree=Grid({entries:[model],days,month:'2026-12',selected:'2026-12-04',today:'2026-12-04',showData:true,loading:false,byDay:new Map(),onSelect:value=>chosen.push(value),onKeyDown(){},onDayRef(){}});
 const bars=nodes(tree,node=>node.props?.['data-calendar-bar']);assert.ok(bars.length);assert.equal(bars.filter(bar=>text(bar).includes('Media Pro')).length,1);
 assert.doesNotMatch(text(tree),/08:30|19:30|TBC|Equipment|Collection|Return/);assert.ok(bars.every(bar=>bar.props['aria-label'].includes('Media Pro, Dry Hire')));
 bars[0].props.onClick({detail:0});assert.equal(chosen[0],'2026-12-04','keyboard opens the selected day inside this range');
 bars[0].props.onClick({detail:1,clientX:299,currentTarget:{getBoundingClientRect:()=>({left:0,width:300})}});assert.equal(chosen[1],'2026-12-06');
 assert.equal(nodes(Grid({entries:[model],days,month:'2026-12',selected:'2026-12-04',today:'2026-12-04',showData:false,loading:false,byDay:new Map(),onSelect(){},onKeyDown(){},onDayRef(){}}),node=>node.props?.['data-calendar-bar']).length,0);
});
test('sidebar and upstream phase helpers retain the original timed Collection/Return schedule',()=>{
 const original=entry(),phase=lanes.calendarPhaseEntry(original);assert.equal(phase,original);assert.equal(phase.scheduleRows[0].start_time,'08:30');
 const [lane]=lanes.layoutEventLanes([original],lanes.calendarWeekDays('2026-12-01'));assert.ok(lane.bars.some(bar=>bar.phase==='collection'&&bar.timing==='08:30 – 19:30'));
 const source=read('components/EventScheduleClient.tsx');assert.match(source,/detailDays=kind==="dry_hire"/);assert.match(source,/calendarTimingLabel\(day\)/);
});
test('PDF uses the same clean Dry Hire range and title-once presentation, without changing export safety',()=>{
 const pdf=compile('lib/eventSchedulePdf.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':month,'./calendarEventLanes':lanes});
 const input={entries:[entry()],month:'2026-12',type:'dry_hire',updatedAt:0,generatedAt:new Date('2026-12-05T08:00:00Z')},before=JSON.stringify(input);
 const bars=pdf.buildSchedulePdfModel(input).weeks.flatMap(week=>week.bars);assert.ok(bars.every(bar=>bar.phase==='dry_hire'&&!bar.timing));assert.equal(bars.filter(bar=>bar.showTitle).length,1);assert.equal(JSON.stringify(input),before);
 const across=entry('across',{start:'2026-11-01',end:'2027-01-10',scheduleRows:[day('2026-11-01','collection'),day('2027-01-10','return')]});
 assert.equal(pdf.buildSchedulePdfModel({...input,entries:[across]}).eventCount,1,'a whole-month hire counts even when both timed endpoints are outside this month');
});
