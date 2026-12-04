const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),month=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(read(file),{compilerOptions:{module:1,jsx:4,target:9}}).outputText)(name=>imports[name]??assert.fail('Unexpected import '+name),exports);return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':month});
const days=lanes.calendarWeekDays('2026-12-09');
const row=(date,phase='setup',start=null,end=null,next=false)=>({date,phase,start_time:start,end_time:end,end_next_day:next});
const entry=(id='a',rows=[row('2026-12-07')],more={})=>({id:'event:'+id,reference:'Planning',calendar_event_id:id,source:'event',planningType:'local_event',list_type:'event',status:'planned',scheduleMode:'daily',scheduleRows:rows,linkedLists:[],title:'Event '+id,start:'2026-12-07',end:'2026-12-13',...more});
test('week navigation is Monday-first with seven dates, including leap/year/month boundaries',()=>{
 assert.deepEqual(days,['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-12','2026-12-13']);
 assert.deepEqual(lanes.calendarWeekDays('2027-01-01'),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
 assert.ok(lanes.calendarWeekDays('2028-02-29').includes('2028-02-29'));
 for(const bad of ['bad','2026-02-29','2026-13-01'])assert.throws(()=>lanes.calendarWeekDays(bad));
 assert.throws(()=>lanes.layoutEventLanes([],days.slice(1)));assert.throws(()=>lanes.layoutEventLanes([],[...days.slice(0,6),days[0]]));
});
test('phone dates start on the exact day with 42 future-only dates across year and leap boundaries',()=>{
 for(const first of ['2026-12-03','2026-12-31','2028-02-29']){
  const dates=lanes.calendarForwardDays(first);assert.equal(dates.length,42);assert.equal(dates[0],first);assert.equal(new Set(dates).size,42);assert.ok(dates.every(date=>date>=first));
 }
 assert.equal(lanes.calendarForwardDays('2026-12-03').at(-1),'2027-01-13');
 for(const bad of ['bad','2026-02-29'])assert.throws(()=>lanes.calendarForwardDays(bad));
 for(const count of [0,13,1.5,NaN])assert.throws(()=>lanes.calendarForwardDays('2026-12-03',count));
});
test('event identity keeps colour across name/status/order/view changes; linked list shares its colour',()=>{
 const item=entry(),hue=lanes.calendarEventHue(item);
 assert.equal(hue,lanes.calendarEventHue({...item,title:'New title',status:'active'}));
 assert.equal(hue,lanes.calendarEventHue('event:a'));assert.equal(hue,lanes.calendarEventHue({id:'list-uuid',calendar_event_id:'a'}));
 assert.equal(hue,lanes.calendarEventHue('a'));
 const setup=lanes.calendarPhaseStyle(item,'setup'),show=lanes.calendarPhaseStyle(item,'show');
 assert.notEqual(setup.backgroundColor,show.backgroundColor);assert.ok(setup.backgroundColor.startsWith(`hsl(${hue} `));assert.ok(show.backgroundColor.startsWith(`hsl(${hue} `));assert.equal(show.color,'#fff');
});
test('busy weeks have one row per event, no three-lane cap or invisible bookings',()=>{
 const input=Array.from({length:20},(_,i)=>entry(String(i),[row('2026-12-07'),row('2026-12-08')]));
 const output=lanes.layoutEventLanes(input,days);assert.equal(output.length,20);assert.equal(new Set(output.map(x=>x.entry.id)).size,20);
 assert.ok(output.every(x=>x.bars.length===1&&x.tracks===1));
});
test('phase runs join inside one event row; concurrent phases share the same date horizontally',()=>{
 const [lane]=lanes.layoutEventLanes([entry('a',[row('2026-12-07'),row('2026-12-08','rehearsal'),row('2026-12-09','show'),row('2026-12-10','show'),row('2026-12-11','dismantling')])],days);
 assert.equal(lane.bars.length,4);assert.equal(lane.tracks,1);assert.equal(lane.bars[0].joinAfter,true);assert.equal(lane.bars[1].joinBefore,true);
 const busy=lanes.layoutEventLanes([entry('a',[row('2026-12-07'),row('2026-12-07','show')])],days);
 assert.equal(busy.length,1);assert.equal(busy[0].bars.length,2);assert.equal(busy[0].tracks,1);assert.equal(busy[0].slices.length,2);
 assert.deepEqual(busy[0].slices.map(bar=>[bar.startFraction,bar.endFraction]),[[0,.5],[.5,1]]);
});
test('Local Event gaps stay blank and different timing does not merge',()=>{
 const [lane]=lanes.layoutEventLanes([entry('a',[row('2026-12-07'),row('2026-12-09'),row('2026-12-10','setup','08:00','18:00')])],days);
 assert.equal(lane.booking,null);assert.equal(lane.bars.length,3);assert.ok(!lane.bars.some(bar=>bar.startDate<='2026-12-08'&&bar.endDate>='2026-12-08'));
 assert.equal(lane.bars[0].timing,'TBC');assert.equal(lane.bars[2].timing,'08:00 – 18:00');
});
test('Dry Hire has one continuous booking with only real Collection/Return markers, including intermediate weeks',()=>{
 const hire=entry('hire',[row('2026-12-07','collection'),row('2026-12-12','return')],{planningType:'dry_hire',start:'2026-12-07',end:'2026-12-12'}),before=JSON.stringify(hire);
 const [lane]=lanes.layoutEventLanes([hire],days);assert.deepEqual(lane.booking,{start:0,end:5});assert.deepEqual(lane.bars.map(bar=>bar.phase),['collection','return']);
 const middle=entry('hire',[row('2026-12-01','collection'),row('2026-12-20','return')],{planningType:'dry_hire',start:'2026-12-01',end:'2026-12-20'});
 const [middleLane]=lanes.layoutEventLanes([middle],days);assert.deepEqual(middleLane.booking,{start:0,end:6});assert.equal(middleLane.bars.length,0);
 assert.equal(JSON.stringify(hire),before,'presentation never changes saved schedule/stock');
});
test('overnight phases clip safely at week boundaries, retaining actual timing and equipment coverage',()=>{
 const [lane]=lanes.layoutEventLanes([entry('night',[row('2026-12-06','show','23:00','02:00',true)])],days);
 assert.equal(lane.bars[0].startDate,'2026-12-07');assert.match(lane.bars[0].timing,/\+1 day/);assert.equal(lane.bars[0].continuesBefore,true);
 const [coverage]=lanes.layoutEventLanes([entry('linked',[row('2026-12-07')],{linkedLists:[{start:'2026-12-07',end:'2026-12-09'}]})],days);
 assert.equal(coverage.bars.find(bar=>bar.phase==='equipment').label,'Equipment dates');
});
test('legacy list periods and separate same-name events retain identity without fabricated Show dates',()=>{
 const list=entry('legacy',[],{source:'list',planningType:null,list_type:'dry_hire',scheduleMode:undefined,start:'2026-12-08',end:'2026-12-10'});
 const output=lanes.layoutEventLanes([list,entry('a'),entry('b',undefined,{title:'Event a'})],days);
 assert.equal(output.length,3);assert.deepEqual(output.find(x=>x.entry===list).booking,{start:1,end:3});
 assert.deepEqual(output.find(x=>x.entry===list).bars.map(bar=>bar.phase),['collection','equipment','return']);
 assert.equal(lanes.layoutEventLanes([entry('bad',[],{source:'list',scheduleMode:undefined,start:'2026-12-12',end:'2026-12-07'})],days).length,0);
});
test('upcoming sidebar is chronological, one occurrence per event, including ongoing Dry Hire',()=>{
 const hire=entry('hire',[],{planningType:'dry_hire',start:'2026-12-01',end:'2026-12-20'});
 const output=lanes.upcomingLaneEntries([entry('late',[row('2026-12-12','show')]),entry('early',[row('2026-12-08')]),hire],days,'2026-12-09');
 assert.deepEqual(output.map(x=>[x.entry.calendar_event_id,x.date]),[['hire','2026-12-09'],['late','2026-12-12']]);
});
test('legacy Local Event displays saved Setup, Show and Dismantling with distinct tones, without data writes',()=>{
 const old=entry('old',[],{scheduleMode:'single_dates',start:'2026-12-07',showDate:'2026-12-09',end:'2026-12-11'}),before=JSON.stringify(old);
 const [lane]=lanes.layoutEventLanes([old],days),phases=lane.bars.filter(bar=>bar.phase!=='equipment');
 assert.deepEqual(phases.map(bar=>[bar.phase,bar.startDate,bar.label]),[['setup','2026-12-07','Setup'],['show','2026-12-09','Show'],['dismantling','2026-12-11','Dismantling']]);
 assert.equal(new Set(phases.map(bar=>lanes.calendarPhaseStyle(old,bar.phase).backgroundColor)).size,3);assert.equal(JSON.stringify(old),before);
 assert.equal(lane.bars.length,3);assert.equal(lane.bars.some(bar=>bar.phase==='equipment'),false);
 assert.ok(phases.every(bar=>bar.timing==='TBC'));
});
test('raw Local Event list shows its two known endpoints; missing Show and unknown event type are not guessed',()=>{
 const old=entry('raw',[],{source:'list',list_type:'local_event',planningType:undefined,scheduleMode:undefined,start:'2026-12-07',end:'2026-12-11'});
 const [lane]=lanes.layoutEventLanes([old],days);assert.ok(lane.bars.some(bar=>bar.phase==='setup'));assert.ok(lane.bars.some(bar=>bar.phase==='dismantling'));assert.ok(!lane.bars.some(bar=>bar.phase==='show'));
 const [unknown]=lanes.layoutEventLanes([entry('unknown',[],{scheduleMode:'single_dates',planningType:null})],days);assert.ok(unknown.bars.every(bar=>bar.phase==='event'));
});
test('multi-week timeline has 42 dates by default and does not merge across real gaps/timing changes',()=>{
 const dates=lanes.calendarTimelineDays('2026-12-09');assert.equal(dates.length,42);assert.equal(dates[0],'2026-12-07');assert.equal(dates.at(-1),'2027-01-17');
 assert.equal(lanes.calendarTimelineDays('2026-12-09',1).length,7);assert.equal(lanes.calendarTimelineDays('2026-12-09',12).length,84);
 for(const count of [0,13,1.5,NaN])assert.throws(()=>lanes.calendarTimelineDays('2026-12-09',count));
 const model=entry('runs',[row('2026-12-12','show'),row('2026-12-13','show'),row('2026-12-14','show'),row('2026-12-16','show'),row('2026-12-17','show','09:00','18:00')]);
 const [lane]=lanes.layoutEventLanes([model],dates);assert.equal(lane.bars.length,3);assert.equal(lane.bars[0].start,5);assert.equal(lane.bars[0].end,7);assert.equal(lane.bars[0].endDate,'2026-12-14');
 assert.ok(!lane.bars.some(bar=>bar.startDate<='2026-12-15'&&bar.endDate>='2026-12-15'));
});
test('same event keeps one track across week boundaries when phases overlap',()=>{
 const dates=lanes.calendarTimelineDays('2026-12-09');
 const [lane]=lanes.layoutEventLanes([entry('overlap',[row('2026-12-13','setup'),row('2026-12-14','setup'),row('2026-12-14','show'),row('2026-12-15','show')])],dates);
 assert.equal(lane.bars.length,2);assert.equal(lane.tracks,1);
 const overlap=lane.slices.filter(bar=>bar.startDate==='2026-12-14');assert.equal(overlap.length,2);
 assert.ok(overlap.every(bar=>bar.lane===0));assert.deepEqual(overlap.map(bar=>bar.startFraction),[0,.5]);
});
const jsx=(type,props)=>({type,props}),css={__esModule:true,default:new Proxy({}, {get:(_,name)=>name})};
const View=compile('components/CalendarEventLanes.tsx',{'react':{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarEventLanes':lanes,'@/lib/calendarMonthLayout':month,'@/lib/eventSchedule':schedule,'./EventSchedule.module.css':css}).default;
function nodes(tree,predicate){const found=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(predicate(node))found.push(node);visit(node.props?.children);}visit(tree);return found;}
function render(more={}){return View({entries:[entry('a',[row('2026-12-07'),row('2026-12-08'),row('2026-12-09')])],days,selected:'2026-12-08',selectedEntryId:'',today:'2026-12-08',showData:true,loading:false,onSelect(){},onSelectEntry(){},onKeyDown(){},onDayRef(){},...more});}
test('actual weekly component has seven accessible date buttons, one row per event and no nested buttons',()=>{
 const tree=render(),dates=nodes(tree,n=>n.props?.['data-schedule-day']),rows=nodes(tree,n=>n.props?.['data-calendar-event-row']);
 assert.equal(dates.length,7);assert.equal(rows.length,1);assert.equal(dates.filter(n=>n.props.tabIndex===0).length,1);assert.equal(dates.find(n=>n.props['aria-current']==='date').props['data-schedule-day'],'2026-12-08');
 assert.ok(nodes(tree,n=>n.type==='button').every(button=>!nodes(button.props.children,n=>n.type==='button').length));
 assert.equal(tree.props.role,'region');assert.match(tree.props['aria-label'],/scroll horizontally/);
});
test('real phase clicks select the clicked date and identity; keyboard opens selected date inside the phase',()=>{
 const chosen=[],tree=render({onSelectEntry:(...value)=>chosen.push(value)}),bar=nodes(tree,n=>n.props?.['data-calendar-bar'])[0];
 assert.equal(bar.props.style.gridColumn,'1 / 4');assert.match(bar.props['aria-label'],/Event a, Setup/);
 bar.props.onClick({detail:0});assert.deepEqual(chosen.pop(),['event:a','2026-12-08']);
 bar.props.onClick({detail:1,clientX:250,currentTarget:{getBoundingClientRect:()=>({left:0,width:300})}});assert.deepEqual(chosen.pop(),['event:a','2026-12-09']);
 nodes(tree,n=>n.props?.['aria-label']==='View Event a')[0].props.onClick();assert.deepEqual(chosen.pop(),['event:a','2026-12-07']);
});
test('actual component renders later dates and legacy phase labels in the wider scrolling window',()=>{
 const dates=lanes.calendarTimelineDays('2026-12-09'),chosen=[];
 const tree=render({days:dates,entries:[entry('old',[],{scheduleMode:'single_dates',start:'2026-12-07',showDate:'2026-12-19',end:'2026-12-20'})],onSelectEntry:(...value)=>chosen.push(value)});
 assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']).length,42);
 const show=nodes(tree,n=>n.props?.['data-phase']==='show')[0];assert.match(show.props['aria-label'],/19 Dec 2026/);show.props.onClick({detail:0});assert.deepEqual(chosen.pop(),['event:old','2026-12-19']);
 assert.equal(nodes(tree,n=>n.props?.['data-calendar-event-lanes'])[0].props.style['--event-day-count'],42);
});
test('Show and Dismantling on the same day have two clickable halves in the same rendered row',()=>{
 const chosen=[],model=entry('same-day',[row('2026-12-09','show','09:00','18:00'),row('2026-12-09','dismantling','20:00','23:00')]),before=JSON.stringify(model);
 const tree=render({entries:[model],selected:'2026-12-09',onSelectEntry:(...args)=>chosen.push(args)}),bars=nodes(tree,node=>node.props?.['data-calendar-bar']);
 assert.equal(bars.length,2);assert.ok(bars.every(bar=>bar.props.style.gridRow===1));assert.deepEqual(bars.map(bar=>bar.props.style.gridColumn),['3 / 4','3 / 4']);
 assert.equal(bars[0].props.style.marginRight,'50%');assert.equal(bars[1].props.style.marginLeft,'50%');
 assert.notEqual(bars[0].props.style.backgroundColor,bars[1].props.style.backgroundColor);
 assert.match(bars[1].props['aria-label'],/Dismantling.*20:00 – 23:00/);assert.equal(nodes(bars[1],node=>node.type==='strong')[0].props.children,'Dism.');
 for(const bar of bars)bar.props.onClick({detail:0});assert.deepEqual(chosen,[['event:same-day','2026-12-09'],['event:same-day','2026-12-09']]);
 assert.equal(JSON.stringify(model),before);assert.equal(nodes(tree,node=>node.props?.className==='laneTrack')[0].props.style['--event-tracks'],1);
});
test('phone overview keeps accessible full dates and phase timing while using mini labels',()=>{
 const dates=lanes.calendarForwardDays('2026-12-09'),model=entry('phone',[row('2026-12-09','show','10:00','18:00'),row('2026-12-09','dismantling','20:00','23:00')]);
 const tree=render({phoneOverview:true,days:dates,entries:[model],selected:'2026-12-09'});
 assert.equal(tree.props['data-phone-overview'],true);assert.match(tree.props['aria-label'],/from today/);
 const bars=nodes(tree,n=>n.props?.['data-calendar-bar']);assert.equal(bars.length,2);assert.match(bars[1].props['aria-label'],/Dismantling.*20:00 – 23:00/);
 assert.deepEqual(bars.map(bar=>nodes(bar,n=>n.type==='strong')[0].props.children),['Sh','D']);
 const first=nodes(tree,n=>n.props?.['data-schedule-day'])[0];assert.equal(first.props['aria-label'],'9 Dec 2026');
});
test('overlap splits only the shared date and retains every real phase/day and exact timing',()=>{
 const model=entry('overlap',[row('2026-12-08','show','09:00','18:00'),row('2026-12-09','show','09:00','18:00'),row('2026-12-10','show','09:00','18:00'),row('2026-12-09','dismantling','20:00','23:00')]);
 const [lane]=lanes.layoutEventLanes([model],days);
 assert.equal(lane.tracks,1);assert.equal(lane.slices.length,4);
 for(let column=0;column<days.length;column++){
  const source=lane.bars.filter(bar=>bar.start<=column&&bar.end>=column).map(bar=>bar.phase+bar.timing).sort();
  const slices=lane.slices.filter(bar=>bar.start<=column&&bar.end>=column);
  assert.deepEqual(slices.map(bar=>bar.phase+bar.timing).sort(),source);
  if(slices.length){assert.equal(slices[0].startFraction,0);assert.equal(slices.at(-1).endFraction,1);for(let index=1;index<slices.length;index++)assert.equal(slices[index-1].endFraction,slices[index].startFraction);}
 }
});
test('three same-day phases and overnight carryover still occupy one track without dropping a phase',()=>{
 const [lane]=lanes.layoutEventLanes([entry('three',[row('2026-12-08','show','23:00','02:00',true),row('2026-12-09','rehearsal'),row('2026-12-09','dismantling','03:00','05:00')])],days);
 const shared=lane.slices.filter(bar=>bar.startDate==='2026-12-09');assert.equal(lane.tracks,1);assert.equal(shared.length,3);
 assert.deepEqual(shared.map(bar=>bar.phase),['rehearsal','show','dismantling']);assert.deepEqual(shared.map(bar=>bar.startFraction),[0,1/3,2/3]);
 assert.match(shared.find(bar=>bar.phase==='show').timing,/23:00 – 02:00 \(\+1 day\)/);
 const summary=lanes.upcomingLaneEntries([entry('two',[row('2026-12-09','show'),row('2026-12-09','dismantling')])],days,'2026-12-09');assert.equal(summary[0].label,'Show / Dismantling');
});
test('unauthorized/error state cannot render stale titles; pending load never reports a false empty calendar',()=>{
 assert.equal(nodes(render({showData:false}),n=>n.props?.['data-calendar-event-row']).length,0);
 assert.equal(nodes(render({entries:[],loading:true}),n=>n.type==='p').length,0);
 assert.equal(nodes(render({entries:[]}),n=>n.type==='p').length,1);
});
test('layout is scoped, horizontally scrollable on phones, and adds no stock writes, RPCs or channel',()=>{
 const css=read('components/EventSchedule.module.css'),source=read('components/CalendarEventLanes.tsx')+read('lib/calendarEventLanes.ts');
 assert.match(css,/\.laneViewport[^}]*overflow: auto/);assert.match(css,/\.laneEventName[^}]*position: sticky; left: 0/);
 const client=read('components/EventScheduleClient.tsx');assert.match(client,/data-schedule-view="month"/);assert.doesNotMatch(client,/<CalendarEventLanes|setView|activeView/);
 assert.doesNotMatch(source,/\.rpc\(|\b(?:supabase|client)\.from\(|\.channel\(|setInterval|supabaseAdmin|\.insert\(|\.update\(|\.delete\(/);
});
