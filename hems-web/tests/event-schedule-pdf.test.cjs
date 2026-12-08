const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts'),layout=require('../lib/calendarMonthLayout.ts');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function compile(file,imports){const exports={};vm.runInNewContext(ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>imports[name]??assert.fail(name),AbortController,Uint8Array,Intl,Date});return exports;}
const lanes=compile('lib/calendarEventLanes.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':layout});
const logo=new Uint8Array(fs.readFileSync(path.join(__dirname,'../public/logo.png')));
const day=(date,phase='show')=>({date,phase,start_time:'10:00',end_time:'22:00',end_next_day:false});
const entry=(id,rows,more={})=>({id,calendar_event_id:id,source:'event',list_type:'event',status:'planned',planningType:'local_event',scheduleMode:'daily',scheduleRows:rows,linkedLists:[],title:'Dubai Exhibition',start:rows[0].date,end:rows.at(-1).date,...more});
const input=more=>({month:'2026-12',type:'all',entries:[entry('expo',[day('2026-12-03','setup'),day('2026-12-04','show'),day('2026-12-04','dismantling')]),entry('hire',[day('2026-12-08','collection'),day('2026-12-12','return')],{planningType:'dry_hire',title:'Eventum'})],updatedAt:Date.parse('2026-12-04T08:00:00Z'),generatedAt:new Date('2026-12-04T08:30:00Z'),...more});
function builder(){
 const trace={text:[],rects:[],images:[]};
 function TracedPdf(options){
  const pdf=new (require('jspdf').jsPDF)(options);
  for(const [method,key]of [['text','text'],['rect','rects'],['roundedRect','rects'],['addImage','images']]){
   const original=pdf[method];pdf[method]=function(...args){trace[key].push({args,size:pdf.getFontSize()});return original.apply(pdf,args);};
  }
  return pdf;
 }
 return{...compile('lib/eventSchedulePdf.ts',{'./eventSchedule':schedule,'./calendarMonthLayout':layout,'./calendarEventLanes':lanes,jspdf:{jsPDF:TracedPdf}}),trace};
}

test('one-page PDF has the real Hilights logo, current month, vector text and correct Dubai time',async()=>{
 const b=builder(),data=input(),before=JSON.stringify(data),result=await b.makeEventSchedulePdf(data,new AbortController().signal,async()=>logo);
 assert.equal(result.pdf.getNumberOfPages(),1);assert.equal(result.fileName,'Hilights Event Schedule - December 2026.pdf');
 assert.equal(b.trace.images.length,1);assert.equal(b.trace.images[0].args[0],logo);
 assert.ok(b.trace.text.some(t=>t.args[0]==='EVENT SCHEDULE'));assert.ok(b.trace.text.some(t=>t.args[0]==='December 2026'));
 assert.ok(b.trace.text.some(t=>t.args[0].includes('04 Dec 2026, 12:30')));assert.equal(JSON.stringify(data),before);
 assert.ok(b.trace.text.some(t=>t.args[0].startsWith('Dubai Exhibition')));assert.ok(b.trace.text.some(t=>t.args[0]==='Eventum · Dry Hire'));
 assert.ok(b.trace.text.some(t=>t.args[0].includes('Dismantling')));
 const page=result.pdf.internal.pageSize;assert.ok(page.getWidth()>page.getHeight());assert.ok(Math.abs(page.getWidth()-420)<1);
});

test('4/5/6-week and leap months keep every real date on one page without clipping any drawing',async()=>{
 for(const month of ['2027-02','2026-12','2026-11','2028-02']){
  const b=builder(),last=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate();
  const data=input({month,entries:[entry('last',[day(`${month}-${last}`)],{title:'Last day event'})]});
  const model=b.buildSchedulePdfModel(data);assert.ok(model.days.includes(`${month}-${last}`));
  const {pdf}=await b.makeEventSchedulePdf(data,new AbortController().signal,async()=>logo);assert.equal(pdf.getNumberOfPages(),1);
  const w=pdf.internal.pageSize.getWidth(),h=pdf.internal.pageSize.getHeight();
  for(const {args:[x,y,width,height]}of b.trace.rects)assert.ok(x>=11.9&&y>=0&&x+width<=w-11.8&&y+height<h-16,JSON.stringify([x,y,width,height]));
  for(const {args:[value,x,y]}of b.trace.text)assert.ok(x>=11.9&&x<=w-11.8&&y>0&&y<h,`${value}: ${x},${y}`);
  assert.ok(b.trace.text.some(t=>t.args[0].startsWith('Last day event')));
 }
});

test('PDF honours desktop type filter and preserves shared-day phases, source timing and stable colours',async()=>{
 const b=builder(),model=b.buildSchedulePdfModel(input()),week=model.weeks.find(w=>w.bars.some(bar=>bar.phase==='dismantling'));
 const phases=week.bars.filter(bar=>bar.startDate==='2026-12-04');assert.equal(phases.length,2);assert.equal(phases[0].lane,phases[1].lane);assert.equal(phases[0].endFraction,phases[1].startFraction);
 const result=await b.makeEventSchedulePdf(input({type:'dry_hire'}),new AbortController().signal,async()=>logo);
 assert.match(result.fileName,/Dry Hire/);assert.ok(b.trace.text.some(t=>t.args[0]==='Eventum · Dry Hire'));assert.ok(!b.trace.text.some(t=>t.args[0].startsWith('Dubai Exhibition')));
 const dark=b.schedulePdfRgb(lanes.calendarPhaseStyle('expo','show').backgroundColor),light=b.schedulePdfRgb(lanes.calendarPhaseStyle('expo','setup').backgroundColor);
 assert.ok(dark.every((c,i)=>c<light[i]));assert.deepEqual([...b.schedulePdfRgb('#fff')],[255,255,255]);
});

test('calendar PDF prints names/phases without confirmed times, TBC or overnight timing, and leaves source records intact',async()=>{
 const data=input({entries:[entry('timed',[
  day('2026-12-02','setup'),
  {date:'2026-12-03',phase:'show',start_time:null,end_time:null,end_next_day:false},
  {date:'2026-12-04',phase:'dismantling',start_time:'23:15',end_time:'02:45',end_next_day:true}
 ])]}),before=JSON.stringify(data),b=builder();
 const model=b.buildSchedulePdfModel(data),bars=model.weeks.flatMap(week=>week.bars);
 assert.ok(bars.some(bar=>bar.timing==='10:00 – 22:00'));assert.ok(bars.some(bar=>bar.timing==='TBC'));
 assert.ok(bars.some(bar=>bar.timing.includes('+1 day')),'the underlying timed schedule is preserved');
 const result=await b.makeEventSchedulePdf(data,new AbortController().signal,async()=>logo);
 const labels=b.trace.text.map(t=>String(t.args[0]));
 assert.ok(labels.some(label=>label.includes('Setup')));assert.ok(labels.some(label=>label.includes('Show')));assert.ok(labels.some(label=>label.includes('Dismantling')));
 // Updated / Generated are document metadata, not event timing.
 assert.doesNotMatch(labels.filter(label=>!label.startsWith('Updated ')&&!label.startsWith('Generated ')).join('\n'),/\d{2}:\d{2}|\bTBC\b|\+1 day/);
 assert.equal(JSON.stringify(data),before);assert.equal(result.pdf.getNumberOfPages(),1);
});

test('busy calendar prints every event on one page with smaller type instead of +more and never changes the saved entries',async()=>{
 const entries=Array.from({length:30},(_,i)=>entry('busy-'+i,[day('2026-11-15')],{title:'Busy '+i})),data=input({month:'2026-11',entries}),before=JSON.stringify(data);
 const b=builder(),model=b.buildSchedulePdfModel(data);assert.equal(model.summarized,false);assert.equal(model.eventCount,30);
 assert.equal(model.weeks.flatMap(week=>week.bars).length,30);assert.ok(model.weeks.every(week=>Object.keys(week.hidden).length===0));
 const result=await b.makeEventSchedulePdf(data,new AbortController().signal,async()=>logo);
 assert.equal(result.pdf.getNumberOfPages(),1);assert.equal(result.summarized,false);assert.ok(!b.trace.text.some(t=>/^\+\d+ more$/.test(t.args[0])));
 for(let index=0;index<30;index++)assert.ok(b.trace.text.some(t=>t.args[0]===`Busy ${index} · Show`&&t.size<7.5&&t.size>0));
 assert.equal(JSON.stringify(data),before);
});

test('empty months are valid, invalid dates/types and missing/broken branding fail explicitly',async()=>{
 const b=builder();assert.equal((await b.makeEventSchedulePdf(input({entries:[]}),new AbortController().signal,async()=>logo)).pdf.getNumberOfPages(),1);
 assert.throws(()=>b.buildSchedulePdfModel(input({month:'not a month'})),/valid calendar month/);assert.throws(()=>b.buildSchedulePdfModel(input({type:'hidden'})),/valid event type/);
 await assert.rejects(b.makeEventSchedulePdf(input(),new AbortController().signal,async()=>new Uint8Array([1,2,3])),/logo could not be read/);
 const controller=new AbortController();controller.abort();let reads=0;
 await assert.rejects(b.makeEventSchedulePdf(input(),controller.signal,async()=>{reads++;return logo;}));assert.equal(reads,0);
});

test('export is click-only, single-flight, auth/cancellation guarded and never mutates calendar or inventory',()=>{
 const button=read('components/EventSchedulePdfButton.tsx'),pdf=read('lib/eventSchedulePdf.ts');
 assert.ok(button.indexOf('import("@/lib/eventSchedulePdf")')>button.indexOf('async function download()'));
 for(const fragment of ['running.current','getUserId()!==owner','isOffline()','request.current?.abort()','disabled||busy','aria-label="Save Event Schedule PDF"'])assert.ok(button.includes(fragment),fragment);
 assert.doesNotMatch(button+pdf,/\.from\(|\.rpc\(|\.insert\(|\.update\(|\.delete\(|html2canvas|\.addPage\(/);
 assert.match(pdf,/fetch\("\/logo\.png"/);assert.match(pdf,/format:"a3"/);
});
