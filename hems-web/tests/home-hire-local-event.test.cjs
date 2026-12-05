const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ts=require('typescript');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const jsx=(type,props)=>({type,props:props||{}});
function nodes(node,predicate){return Array.isArray(node)?node.flatMap(child=>nodes(child,predicate)):node&&typeof node==='object'?[...(predicate(node)?[node]:[]),...nodes(node.props?.children,predicate)]:[];}
function text(node){return Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):String(node??'');}
function compile(file,deps,globals={}){
 const exports={};const code=ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports',...Object.keys(globals),code)(key=>deps[key]??assert.fail('Missing '+key),exports,...Object.values(globals));return exports;
}
test('Home has matching white actions with Calendar red accents, shadow and visible icons',()=>{
 const Component=compile('app/page.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},react:{useState:value=>[value,()=>{}],useEffect(){}},'lucide-react':{Boxes:'Boxes',CalendarDays:'CalendarDays'},'@/lib/authStore':{getUserName:()=> 'Bechir'},'@/components/NavigationFeedbackLink':{__esModule:true,default:'Nav'}}).default;
 const tree=Component(),links=nodes(tree,node=>node.type==='Nav');assert.equal(links.length,2);assert.equal(links[0].props.className,links[1].props.className);assert.match(links[0].props.className,/bg-white/);assert.match(links[0].props.className,/text-gray-900/);assert.match(links[0].props.className,/border-t-\[3px\] border-t-\[#c51b27\]/);assert.match(links[0].props.className,/shadow-\[0_3px_10px_rgba\(197,27,39,0\.12\)\]/);assert.match(links[0].props.className,/focus-visible:outline-\[#c51b27\]/);assert.doesNotMatch(links[0].props.className,/bg-black|text-white/);assert.doesNotMatch(text(tree),/Go to Inventory/);
 assert.match(read('components/EventSchedule.module.css'),/border-top: 3px solid #c51b27/);assert.deepEqual(links.map(link=>link.props.href),['/inventory','/events']);
 assert.equal(text(links[0]).trim(),'Inventory');assert.equal(text(links[1]).trim(),'Event Schedule');
 assert.equal(nodes(links[0],node=>node.type==='Boxes').length,1);assert.equal(nodes(links[1],node=>node.type==='CalendarDays').length,1);
});
test('actual submitted Local Event editor renders editable location and Setup / Dismantling dates',()=>{
 const list={id:'ev',reference:'EV-2026-0040',list_type:'local_event',status:'pending',event_name:'DWTC',venue:'Hall 1',setup_date:'2026-12-07',dismantling_date:'2026-12-12',created_by:'owner'};
 const states=[true,'DWTC','Hall 1','','2026-12-07','2026-12-12',false,false,list];let index=0;
 const Component=compile('components/LocalEventHeaderEdit.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},react:{useState:()=>[states[index++],()=>{}],useRef:value=>({current:value}),useEffect(){}},'react-dom':{createPortal:child=>child},'lucide-react':new Proxy({},{get:(_,key)=>key}),'@/lib/supabase/client':{createClient(){}},'@/lib/authStore':{getUserId:()=> 'admin'},'@/lib/offline':{isOffline:()=>false},'@/lib/equipmentLists':{EQUIPMENT_LISTS_EVENT:'lists'},'@/lib/localEventHeader':require('../lib/localEventHeader.ts')},{document:{body:{}},window:{},HTMLElement:class{}}).default;
 const tree=Component({list,owner:'admin',role:'admin',onSaved(){},onRefresh(){}}),inputs=nodes(tree,node=>node.type==='input');
 assert.equal(inputs.length,4);assert.equal(inputs.filter(node=>node.props.type==='date').length,2);assert.ok(inputs.every(node=>!node.props.disabled));assert.doesNotMatch(text(tree),/Location stays unchanged/);
 assert.ok(inputs.filter(node=>node.props.type==='date').every(node=>typeof node.props.onInput==='function'&&typeof node.props.onChange==='function'),'native input and committed changes both synchronize date state');
});
const sql=read('supabase/dry-hire-calendar-local-event-edit.sql');
const body=(source,name)=>source.match(new RegExp(`create(?: or replace)? function public\\.${name}\\([\\s\\S]*?as \\$function\\$([\\s\\S]*?)\\$function\\$;`,'i'))[1];
const digest=value=>crypto.createHash('md5').update(value.replace(/\r/g,'').trim()).digest('hex');
test('SQL fingerprints match both reviewed live sharing guards, preserving the Dry Hire permission extension',()=>{
 const local=body(read('supabase/local-event-header-edit.sql'),'hems_guard_equipment_draft_sharing');
 const dated=read('supabase/dated-active-booking-availability.sql');
 const addition=dated.match(/execute replace\(definition,needle,needle \|\| \$insert\$([\s\S]*?)\$insert\$\);/)[1];
 const variants=[local,local.replace("  if tg_op = 'UPDATE' then","  if tg_op = 'UPDATE' then"+addition)];
 const old=sql.match(/old_rule text:=\$old\$([\s\S]*?)\$old\$;/)[1],next=sql.match(/new_rule text:=\$new\$([\s\S]*?)\$new\$;/)[1];
 for(const guard of variants){assert.ok(sql.includes(digest(guard)));assert.equal(guard.split(old).length,2,'one exact scoped replacement');const patched=guard.replace(old,next);assert.ok(patched.includes('Only the draft creator can change or submit this draft.'));assert.ok(patched.includes('Only the creator can share a draft.'));assert.ok(patched.includes("new.created_by is distinct from old.created_by"));if(guard.includes('Submitted Dry Hire header'))assert.ok(patched.includes(addition));}
 assert.match(next,/role\(\)='project_manager'/);assert.match(next,/'event_name'-'venue'-'setup_date'-'dismantling_date'-'updated_at'/);
});
test('SQL Pending guard fingerprints are exact and date edits retain the existing full reservation path',()=>{
 const dated=read('supabase/dated-active-booking-availability.sql'),pending=body(dated,'hems_guard_pending_reservation');
 const addition=dated.match(/do \$pending\$[\s\S]*?execute replace\(definition,needle,\$insert\$([\s\S]*?)\$insert\$ \|\| needle\);/)[1];
 const needle='  perform pg_catalog.pg_advisory_xact_lock(742193,1);';
 for(const guard of [pending,pending.replace(needle,addition+needle)])assert.ok(sql.includes(digest(guard)));
 const fast=sql.match(/do \$pending\$[\s\S]*?\$insert\$([\s\S]*?)\$insert\$ \|\| needle\);/)[1];
 assert.match(fast,/'event_name'-'venue'-'updated_at'/);assert.doesNotMatch(fast,/'setup_date'|'dismantling_date'/);
 assert.match(sql,/execute replace\(definition,needle,[\s\S]*\|\| needle\)/);
});
test('calendar RPC projects only dated submitted Dry Hire headers for active HEMS roles',()=>{
 const calendar=body(sql,'hems_calendar_dry_hire_lists');
 for(const token of ["auth.uid() is null","'admin','warehouse_manager','head','viewer','project_manager'","l.list_type::text='dry_hire'","'pending','active','partially_returned','closed'",'l.pickup_date<=p_end_date and l.return_date>=p_start_date','p_limit>200','p_offset>=2000','order by l.id limit p_limit offset p_offset'])assert.ok(calendar.includes(token),token);
 assert.doesNotMatch(calendar,/\b(?:update|insert|delete|equipment_list_items|units|matrix_rows|notes|shared_with)\b/i);
 assert.match(sql,/revoke all on function public.hems_calendar_dry_hire_lists\(date,date,integer,integer\) from public,anon/);
 assert.match(sql,/grant execute on function public.hems_calendar_dry_hire_lists\(date,date,integer,integer\) to authenticated/);
});
test('Local Event RPC checks auth/ownership/status and ALL expected fields, audits dates without touching stock',()=>{
 const save=body(sql,'hems_edit_local_event_details');
 for(const token of ['caller is null',"role_name='project_manager'",'public.hems_can_view_equipment_list(id) for update','parent.created_by=caller','parent.shared_with',"role_name is distinct from 'admin'",'p_expected_name','p_expected_venue','p_expected_status','p_expected_setup','p_expected_dismantling',"errcode='40001'",'old_setup_date','new_setup_date','old_dismantling_date','new_dismantling_date'])assert.ok(save.includes(token),token);
 assert.ok(save.indexOf('pg_advisory_xact_lock')<save.indexOf('for update'));assert.match(save,/update public.equipment_lists set event_name=event_title,venue=location_name,setup_date=p_setup_date,dismantling_date=p_dismantling_date/);
 assert.doesNotMatch(sql,/disable.*(?:trigger|row level security)|drop policy|grant update|set_config\(|(?:update|delete from|insert into) public\.(?:units|matrix_rows|matrix_models|equipment_list_items|hems_calendar_events)\b/i);
 const dates=body(sql,'hems_check_local_event_header_dates');assert.match(dates,/hems_reservation_target_period\(p_list,true\)/);assert.match(dates,/hems_outgoing_free_quantity/);assert.match(dates,/hems_pending_window_totals\(span,target_list_id/);assert.doesNotMatch(dates,/\bupdate\b/);
 assert.match(sql,/begin;[\s\S]*notify pgrst,'reload schema';\s*commit;/);
});
