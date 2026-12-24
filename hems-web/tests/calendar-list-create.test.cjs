const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {stripTypeScriptTypes}=require('node:module');
const calendar=require('../lib/calendarEvents.ts'),schedule=require('../lib/eventSchedule.ts');
const source=fs.readFileSync(path.join(__dirname,'../components/EquipmentListsSidebar.tsx'),'utf8');
const event=(more={})=>({id:'event-1',title:'Aljada New Year',venue:'Aljada Sharjah',start_date:'2026-12-27',end_date:'2027-01-01',event_type:'local_event',branch_id:'dubai',note:'Calendar logistics',...more});
const empty=()=>({clientCompany:'Client',eventName:'',venue:'',notes:'',pickupDate:'2026-12-27',returnDate:'2027-01-01',setupDate:'',dismantlingDate:'',transferLocationCode:'KSA',otherLocation:'',loadingDate:'2026-12-26',receivingDate:'',purpose:'',assignedTo:'',repairCompany:'',maintenanceSendDate:''});
function section(from,to){const a=source.indexOf(from),b=source.indexOf(to,a+from.length);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function createApp(options={}){
 let actor='owner',branch=options.branch||'dubai';const calls=[],payloads=[],errors=[],selected=[],notices=[];
 const initial=options.selected||event();
 const busy={current:false},state={form:{...empty(),eventName:initial.title,venue:initial.venue,setupDate:initial.start_date,dismantlingDate:initial.end_date,notes:options.notes??'Video list',...options.form},selection:options.selected===null?null:initial};
 const dependencies=()=>({selectedType:options.type||'local_event',canCreateLists:options.allowed!==false,canManageLists:true,canCreateMaintenance:true,saving:false,createBusy:busy,
  currentUserId:'owner',getUserId:()=>actor,getUserName:()=> 'Bechir',calendarEvent:state.selection,form:state.form,branch,calendarToday:()=>options.today||'2026-12-24',
  calendarUpcomingEventEligible:calendar.calendarUpcomingEventEligible,calendarUpcomingListFields:calendar.calendarUpcomingListFields,CALENDAR_BRANCH_EVENT_SELECT:calendar.CALENDAR_BRANCH_EVENT_SELECT,
  workspaceBranch:()=>branch,locations:[],LIST_SELECT:'header fields',emptyBranchForm:empty,
  setSaving(){},setError:message=>errors.push(message),setCalendarSelection:value=>{state.selection=value?.event||null;},setForm:value=>{state.form=typeof value==='function'?value(state.form):value;},
  setLists:fn=>notices.push(fn([])),chooseActiveList:list=>selected.push(list),setCreateOpen(){},setSelectedType(){},window:{dispatchEvent(){}},CustomEvent:class{},EQUIPMENT_LISTS_EVENT:'changed',console:{error(){}},
  supabase:{from(table){calls.push({table});if(table==='hems_calendar_events'){
   const query={select(value){calls.at(-1).select=value;return query;},eq(key,value){(calls.at(-1).filters??=[]).push([key,value]);return query;},gte(key,value){(calls.at(-1).filters??=[]).push([key,value]);return query;},async maybeSingle(){
    if(options.onRead)return options.onRead();return{data:options.fresh===null?null:options.fresh||state.selection,error:options.readError||null};
   }};return query;
  }
  assert.equal(table,'equipment_lists','no inventory writes are allowed');
  return {insert(payload){
   payloads.push(payload);
   return {select(){return {async single(){
    if(options.onInsert)return options.onInsert(payload);
    return {data:{...payload,id:'draft-'+payloads.length,reference:'EV-TEST'},error:null};
   }};}};
  }};}},
 });
 function invoke(which,args=[]){const d=dependencies();const body=which==='choose'?section('  function chooseCalendarEvent(', '\n  function canEditWorkingList(')
  :section('  function validateForm(', '\n  if (!mounted)');
  const fn=new Function(...Object.keys(d),stripTypeScriptTypes(body,{mode:'strip'})+';return '+(which==='choose'?'chooseCalendarEvent':'createList')+';')(...Object.values(d));return fn(...args);
 }
 return{calls,payloads,errors,state,selected,notices,create:()=>invoke('create'),choose:e=>invoke('choose',[e]),actor:value=>{actor=value;},branch:value=>{branch=value;}};
}

test('Local Event dates/name/venue come from its real Calendar row and the list note is saved separately',async()=>{
 const app=createApp({form:{eventName:'Wrong cached name',setupDate:'2026-12-28',dismantlingDate:'2026-12-30'}});await app.create();
 assert.equal(app.payloads.length,1);const p=app.payloads[0];
 assert.equal(p.calendar_event_id,'event-1');assert.equal(p.event_name,'Aljada New Year');assert.equal(p.setup_date,'2026-12-27');assert.equal(p.dismantling_date,'2027-01-01');assert.equal(p.venue,'Aljada Sharjah');
 assert.equal(p.notes,'Video list');assert.equal(p.status,'draft');assert.equal(p.created_by,'owner');assert.equal(app.calls[0].select,calendar.CALENDAR_BRANCH_EVENT_SELECT);
 assert.deepEqual(app.calls[0].filters,[['id','event-1'],['branch_id','dubai'],['end_date','2026-12-24']]);
 assert.deepEqual(app.calls.map(call=>call.table),['hems_calendar_events','equipment_lists']);
 assert.ok(!JSON.stringify(p).includes('Calendar logistics'));
 const lighting=createApp({notes:'Lighting list'});await lighting.create();assert.equal(lighting.payloads[0].calendar_event_id,'event-1');assert.equal(lighting.payloads[0].notes,'Lighting list');
});
test('choosing another event replaces only automatic fields and retains a user-written list note',()=>{
 const app=createApp();app.choose(event({id:'event-2',title:'Next event',start_date:'2027-01-02',end_date:'2027-01-03'}));
 assert.equal(app.state.form.eventName,'Next event');assert.equal(app.state.form.setupDate,'2027-01-02');assert.equal(app.state.form.notes,'Video list');
 app.choose(null);assert.equal(app.state.selection,null);assert.equal(app.state.form.eventName,'');assert.equal(app.state.form.setupDate,'');assert.equal(app.state.form.notes,'Video list');
});
test('past, deleted, other-branch or unselected events cannot create a list',async()=>{
 for(const options of [{selected:null},{selected:event({end_date:'2026-12-23',start_date:'2026-12-20'})},{fresh:null},{fresh:event({branch_id:'ksa'})},{readError:{code:'42501'}}]){
  const app=createApp(options);await app.create();assert.equal(app.payloads.length,0);assert.ok(app.errors.some(Boolean));
 }
});
test('changed Calendar information requires review, keeping the note and creating no stale draft',async()=>{
 const app=createApp({fresh:event({start_date:'2026-12-28',title:'Updated Calendar name'})});await app.create();
 assert.equal(app.payloads.length,0);assert.equal(app.state.form.setupDate,'2026-12-28');assert.equal(app.state.form.eventName,'Updated Calendar name');assert.equal(app.state.form.notes,'Video list');
 assert.match(app.errors.at(-1),/details changed/);await app.create();assert.equal(app.payloads.length,1);assert.equal(app.payloads[0].setup_date,'2026-12-28');
});
test('creation is single-flight and a changed account cannot write or populate another session',async()=>{
 let finish;const app=createApp({onRead:()=>new Promise(resolve=>{finish=()=>resolve({data:event(),error:null});})});
 const first=app.create();await app.create();assert.equal(app.calls.length,1);finish();await first;assert.equal(app.payloads.length,1);
 let release;const other=createApp({onRead:()=>new Promise(resolve=>{release=()=>resolve({data:event(),error:null});})});
 const pending=other.create();other.actor('new-owner');release();await pending;assert.equal(other.payloads.length,0);
 const stale=createApp({onInsert:async payload=>{stale.actor('new-owner');return{data:{...payload,id:'created-for-original-owner'},error:null};}});await stale.create();assert.equal(stale.selected.length,0);assert.equal(stale.notices.length,0);
});
test('Draft permissions and unrelated manual list types retain their existing behavior',async()=>{
 const denied=createApp({allowed:false});await denied.create();assert.equal(denied.calls.length,0);
 const dry=createApp({type:'dry_hire',selected:null});await dry.create();assert.equal(dry.calls.length,1);assert.equal(dry.payloads[0].client_company,'Client');assert.equal(dry.payloads[0].calendar_event_id,undefined);
});

test('Local Event fields render an upcoming required dropdown and automatic dates, with no editable event-name input',()=>{
 const jsx=(type,props)=>typeof type==='function'?type(props):({type,props}),exports={};
 const code=ts.transpileModule('export '+source.slice(source.indexOf('function ListFields(')),{compilerOptions:{module:1,jsx:4,target:9}}).outputText;
 new Function('require','exports','CalendarEventPicker','workspaceBranch','scheduleDateLabel','inputClass',code)(name=>name==='react/jsx-runtime'?{jsx,jsxs:jsx}:assert.fail(name),exports,'CalendarPicker',()=> 'dubai',schedule.scheduleDateLabel,()=> 'input');
 const fields=exports.ListFields||exports.default;
 // Export the extracted named function through its real binding.
 assert.ok(fields,'ListFields must be compiled');
 const form={...empty(),...calendar.calendarUpcomingListFields(event(),'2026-12-24','dubai')};
 const tree=fields({type:'local_event',form,locations:[],updateForm(){},owner:'owner',calendarEvent:event(),chooseCalendarEvent(){},saving:false});
 const all=[];function walk(n){if(Array.isArray(n))return n.forEach(walk);if(!n||typeof n!=='object')return;all.push(n);walk(n.props?.children);}walk(tree);
 const picker=all.find(n=>n.type==='CalendarPicker');assert.equal(picker.props.upcomingOnly,true);assert.equal(picker.props.required,true);assert.equal(picker.props.listType,'local_event');
 assert.equal(all.filter(n=>n.type==='input').length,0);assert.match(JSON.stringify(tree),/27 Dec 2026/);assert.match(JSON.stringify(tree),/1 Jan 2027/);
});
