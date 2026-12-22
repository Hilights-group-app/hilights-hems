const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const cache={};function load(file){const abs=path.resolve(__dirname,'..',file);if(cache[abs])return cache[abs];const e={};cache[abs]=e;new Function('require','exports',ts.transpileModule(fs.readFileSync(abs,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(n=>n.startsWith('.')?load(path.relative(path.resolve(__dirname,'..'),path.resolve(path.dirname(abs),n+'.ts'))):require(n),e);return e;}
test('calendar PDFs preserve the season layout and label each branch independently',async()=>{
 const {makeEventSchedulePdf}=load('lib/eventSchedulePdf.ts'),logo=new Uint8Array(fs.readFileSync(path.join(__dirname,'../public/logo.png')));
 for(const branch of ['dubai','ksa']){const data={branch,entries:[],month:'2026-12',type:'all',updatedAt:0,generatedAt:new Date('2026-12-21T20:30:00Z')},before=JSON.stringify(data);const result=await makeEventSchedulePdf(data,new AbortController().signal,async()=>logo);assert.equal(result.pdf.getNumberOfPages(),2);assert.equal(result.summarized,false);assert.equal(result.fileName.includes('KSA'),branch==='ksa');assert.match(result.pdf.output(),branch==='ksa'?/KSA/:/Dubai/);assert.equal(JSON.stringify(data),before);}
});

const testEntries=()=>load('lib/eventSchedule.ts').mergeScheduleEvents([],[
 {id:'local',title:'Local test',venue:'UAE Venue',event_type:'local_event',start_date:'2026-12-01',end_date:'2026-12-05',show_date:'2026-12-03'},
 {id:'hire',title:'Hire test',venue:'Client Venue',event_type:'dry_hire',start_date:'2026-12-07',end_date:'2026-12-12',show_date:null},
]);
test('all three PDF choices filter the complete season snapshot, including its summary, for each branch',async()=>{
 const {makeEventSchedulePdf,buildSchedulePdfModel}=load('lib/eventSchedulePdf.ts'),logo=new Uint8Array(fs.readFileSync(path.join(__dirname,'../public/logo.png')));
 for(const branch of ['dubai','ksa'])for(const type of ['local_event','dry_hire','all']){
  const entries=testEntries(),before=JSON.stringify(entries),input={branch,type,entries,month:'2026-09',updatedAt:0,generatedAt:new Date('2026-12-22T08:00:00Z')};
  const model=buildSchedulePdfModel(input),ids=model.entries.map(e=>e.id);
  assert.deepEqual(ids,type==='local_event'?['event:local']:type==='dry_hire'?['event:hire']:['event:local','event:hire']);
  assert.equal(model.summary.total,ids.length);
  assert.equal(model.summary.rows.length,ids.length);
  const result=await makeEventSchedulePdf(input,new AbortController().signal,async()=>logo);
  assert.ok(result.pdf.getNumberOfPages()>=2);assert.equal(result.fileName.includes('KSA'),branch==='ksa');
  if(type!=='all')assert.ok(result.fileName.includes(type==='dry_hire'?'Dry Hire':'Local Event'));
  assert.equal(JSON.stringify(entries),before);
 }
});
test('the actual All PDF draws the same distinct six type/phase colours as the calendar',async()=>{
 const trace=[],real=require('jspdf').jsPDF,exports={};
 function TracedPdf(options){const pdf=new real(options),draw=pdf.roundedRect;pdf.roundedRect=function(...args){if(args[3]===2.4)trace.push(pdf.getFillColor());return draw.apply(pdf,args);};return pdf;}
 new Function('require','exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/eventSchedulePdf.ts'),'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(name=>name==='jspdf'?{jsPDF:TracedPdf}:name==='./eventSchedule'?load('lib/eventSchedule.ts'):name==='./eventScheduleSeason'?load('lib/eventScheduleSeason.ts'):assert.fail(name),exports);
 const entries=testEntries(),logo=new Uint8Array(fs.readFileSync(path.join(__dirname,'../public/logo.png')));
 await exports.makeEventSchedulePdf({entries,type:'all',month:'2026-09',updatedAt:0,generatedAt:new Date('2026-12-22T08:00:00Z')},new AbortController().signal,async()=>logo);
 const palette=load('lib/eventScheduleSeason.ts').SEASON_PHASE_COLOURS;
 const expected=[...Object.values(palette.local_event),...Object.values(palette.dry_hire)];
 assert.equal(trace.length,expected.length);
 // jsPDF rounds normalized RGB operands to two decimal places in the PDF.
 for(const [index,colour] of trace.entries())for(const offset of [1,3,5])assert.ok(Math.abs(parseInt(colour.slice(offset,offset+2),16)-parseInt(expected[index].slice(offset,offset+2),16))<=1);
 assert.equal(new Set(trace).size,6);
});

test('Full Season and Coming Events keep the correct events and summaries for all types and branches',async()=>{
 const schedule=load('lib/eventSchedule.ts'),{makeEventSchedulePdf,buildSchedulePdfModel}=load('lib/eventSchedulePdf.ts');
 const logo=new Uint8Array(fs.readFileSync(path.join(__dirname,'../public/logo.png')));
 const cases=[
  {id:'past',start:'2026-12-01',end:'2026-12-21',season:true,upcoming:false},
  {id:'today',start:'2026-12-20',end:'2026-12-22',season:true,upcoming:true},
  {id:'ongoing',start:'2026-12-21',end:'2026-12-25',season:true,upcoming:true},
  {id:'future',start:'2027-01-02',end:'2027-01-05',season:true,upcoming:true},
  {id:'previous-season',start:'2026-08-01',end:'2026-08-05',season:false,upcoming:false},
  {id:'next-season',start:'2027-09-01',end:'2027-09-05',season:false,upcoming:false},
 ];
 const entries=schedule.mergeScheduleEvents([],cases.flatMap(c=>['local_event','dry_hire'].map(event_type=>({
  id:c.id+'-'+event_type,title:c.id,event_type,start_date:c.start,end_date:c.end,show_date:event_type==='local_event'?c.start:null,
 })))),before=JSON.stringify(entries);
 for(const branch of ['dubai','ksa'])for(const type of ['all','local_event','dry_hire'])for(const period of ['season','upcoming']){
  const input={entries,branch,type,period,month:'2026-09',updatedAt:0,generatedAt:new Date('2026-12-22T08:00:00Z')};
  const expected=cases.filter(c=>c.season&&(period==='season'||c.upcoming)).flatMap(c=>(type==='all'?['local_event','dry_hire']:[type]).map(t=>'event:'+c.id+'-'+t)).sort();
  const model=buildSchedulePdfModel(input);
  assert.deepEqual(model.entries.map(e=>e.id).sort(),expected);
  assert.deepEqual(model.summary.rows.map(r=>r.entry.id).sort(),expected);
  assert.equal(model.summary.total,expected.length);assert.equal(model.period,period);
  if(period==='upcoming')assert.equal(model.summary.completed,0);
  const result=await makeEventSchedulePdf(input,new AbortController().signal,async()=>logo);
  assert.equal(result.fileName.includes('Coming Events'),period==='upcoming');assert.ok(result.pdf.getNumberOfPages()>=2);
 }
 assert.equal(JSON.stringify(entries),before,'period selection never edits stored dates or input entries');
 const defaults=buildSchedulePdfModel({entries,type:'all',month:'2026-09',generatedAt:new Date('2026-12-22T08:00:00Z')});
 assert.equal(defaults.period,'season');assert.equal(defaults.entries.length,8);
});
test('Coming Events uses the branch day at midnight and includes an event ending today',()=>{
 const schedule=load('lib/eventSchedule.ts'),{buildSchedulePdfModel}=load('lib/eventSchedulePdf.ts');
 const entries=schedule.mergeScheduleEvents([],[{id:'last-day',title:'Last day',event_type:'dry_hire',start_date:'2026-12-20',end_date:'2026-12-21'}]);
 const input={entries,period:'upcoming',type:'all',month:'2026-09',generatedAt:new Date('2026-12-21T20:30:00Z')};
 const dubai=buildSchedulePdfModel({...input,branch:'dubai'}),ksa=buildSchedulePdfModel({...input,branch:'ksa'});
 assert.equal(dubai.today,'2026-12-22');assert.equal(dubai.entries.length,0);
 assert.equal(ksa.today,'2026-12-21');assert.equal(ksa.entries.length,1);
});
test('Coming Events follows the saved daily phases instead of stale scalar dates and rejects invalid periods',async()=>{
 const {buildSchedulePdfModel,makeEventSchedulePdf}=load('lib/eventSchedulePdf.ts');
 const base={...testEntries()[0],scheduleMode:'daily'};
 const entries=[
  {...base,id:'daily-future',start:'2026-12-01',end:'2026-12-05',scheduleRows:[{date:'2026-12-28',phase:'dismantling'}]},
  {...base,id:'daily-completed',start:'2026-12-01',end:'2026-12-30',scheduleRows:[{date:'2026-12-12',phase:'dismantling'}]},
 ];
 const input={entries,type:'all',period:'upcoming',month:'2026-09',generatedAt:new Date('2026-12-22T08:00:00Z')};
 assert.deepEqual(buildSchedulePdfModel(input).entries.map(e=>e.id),['daily-future']);
 assert.throws(()=>buildSchedulePdfModel({...input,period:'invalid'}),/valid PDF period/);
 const logo=new Uint8Array(fs.readFileSync(path.join(__dirname,'../public/logo.png')));
 const empty=await makeEventSchedulePdf({...input,month:'2025-09'},new AbortController().signal,async()=>logo);
 assert.equal(empty.pdf.getNumberOfPages(),2);assert.ok(empty.fileName.includes('Coming Events'));
});
