// Mocked route/capability tests and static SQL contracts, not live PostgreSQL tests.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
function compile(file,imports,globals={}){const exports={};new Function('require','exports',...Object.keys(globals),ts.transpileModule(read(file),{compilerOptions:{module:1,target:9,jsx:4}}).outputText)(name=>imports[name]??assert.fail('Unexpected import '+name),exports,...Object.values(globals));return exports;}
function auth(role){return compile('lib/authStore.ts',{'@/lib/offline':{offlineStore:async()=>({purge(){}})},'@/lib/supabase/client':{createClient(){throw Error('Not used');}}},{window:{},localStorage:{getItem:key=>key==='hems:user_role'?role:null}});}
test('Project Manager can view reports but cannot mutate Inventory, Lists, reports or settings',()=>{
 const permissions=auth('project_manager');assert.equal(permissions.isViewer(),true);assert.equal(permissions.canAccessReports(),true);
 for(const name of ['canEditInventory','canReorderInventory','canImportInventory','canCreateEquipmentLists','canCreateMaintenanceLists','canManageEquipmentLists','canAccessSettings'])assert.equal(permissions[name](),false,name);
 for(const department of ['lighting','video','rigging'])assert.equal(permissions.canEditReportForDepartment(department),false);
});
test('existing list-creation roles remain intact and unknown roles fail closed',()=>{
 for(const role of ['admin','warehouse_manager','head','viewer'])assert.equal(auth(role).canCreateEquipmentLists(),true,role);
 for(const role of ['',null,'unknown','project_manager'])assert.equal(auth(role).canCreateEquipmentLists(),false,String(role));
});
function createRoute(role){const writes=[];const server={auth:{getUser:async()=>({data:{user:{id:'caller'}},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{role},error:null})})})})};
 const admin={auth:{admin:{createUser:async payload=>{writes.push(['auth',payload]);return{data:{user:{id:'new-user',email:payload.email}},error:null};},deleteUser:async()=>{writes.push(['delete']);}}},from:()=>({insert:async payload=>{writes.push(['profile',payload]);return{error:null};}})};
 const api=compile('app/api/admin/create-user/route.ts',{'@/lib/storeAvatarPhoto':{storeAvatarPhoto:async value=>value},'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status||200})}},'@/lib/supabase/server':{createClient:async()=>server},'@/lib/supabase/admin':{supabaseAdmin:admin}});return{api,writes};}
test('only Admin can assign the new Project Manager role through the user API',async()=>{
 const admin=createRoute('admin');const result=await admin.api.POST({json:async()=>({full_name:'Project Manager',email:'pm@example.test',password:'testing-password',role:'project_manager',department:'video',avatar_url:''})});
 assert.equal(result.status,200);assert.equal(admin.writes[1][1].role,'project_manager');assert.equal(admin.writes[1][1].department,null);
 for(const role of ['project_manager','warehouse_manager','head','viewer']){const app=createRoute(role);const denied=await app.api.POST({json(){throw Error('Body must not be read');}});assert.equal(denied.status,403);assert.deepEqual(app.writes,[]);}
});
test('Calendar migration checks live hashes and table coverage before changing authorization',()=>{
 const sql=read('supabase/calendar-project-manager.sql');assert.match(sql,/begin;[\s\S]*do \$preflight\$/i);assert.match(sql,/md5\(prosrc\)/);assert.match(sql,/tables is distinct from array\[/);assert.match(sql,/role constraint exists/);assert.match(sql,/commit;\s*$/);
 assert.doesNotMatch(sql,/^\$function\$(?!;)/m,'exported function definitions must have statement terminators');
 assert.doesNotMatch(sql,/update\s+public\.profiles\s+set\s+role|drop\s+policy|drop\s+table|disable\s+trigger/i);
});
test('all legacy Calendar Create functions now accept Admin/Project Manager only',()=>{
 const sql=read('supabase/calendar-project-manager.sql');
 const creates=[...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(hems_create_\w*calendar\w*)\([\s\S]*?AS \$function\$([\s\S]*?)\$function\$;/g)];assert.equal(creates.length,4);
 for(const [,name,body]of creates){assert.match(body,/role::text in \('admin','project_manager'\)/,name);assert.doesNotMatch(body,/warehouse_manager|'head'|'viewer'/,name);}
 assert.match(sql,/hems_can_edit_calendar_event\(p_event_id uuid\)[\s\S]*?hems_calendar_write_allowed\(\) and exists/);
});
test('server enforces read-only PM writes across existing tables, bypass RPCs, TRUNCATE and Storage',()=>{
 const sql=read('supabase/calendar-project-manager.sql');
 assert.match(sql,/hems_current_user_role\(\)='project_manager'[\s\S]*?read-only outside Event Schedule[\s\S]*?42501/);
 assert.match(sql,/before insert or update or delete or truncate[\s\S]*?for each statement execute function public\.hems_guard_project_manager_write/);
 assert.match(sql,/hems_calendar_events','hems_calendar_event_days','hems_calendar_schedule_changes/);
 for(const command of ['insert','update','delete'])assert.match(sql,new RegExp('create policy hems_pm_no_storage_'+command+'[^;]*as restrictive for '+command+'[^;]*project_manager'));
 assert.match(sql,/revoke all on table public\.hems_calendar_events,public\.hems_calendar_event_days,public\.hems_calendar_schedule_changes/);
});
test('Project Manager reservation badges retain viewer-level read visibility without changing booking math',()=>{
 const sql=read('supabase/calendar-project-manager.sql'),match=sql.match(/create or replace function public\.hems_pending_reservation_labels\(p_period daterange\)[\s\S]*?as \$\$([\s\S]*?)\$\$;/i);
 assert.ok(match);assert.match(match[1],/not in \('admin','warehouse_manager','head','viewer','project_manager'\)/);assert.doesNotMatch(match[1],/\b(?:insert into|update public|delete from)\b/i);
 const original=match[1].replace(",'project_manager'","");assert.equal(require('node:crypto').createHash('md5').update(original).digest('hex'),'91ba8f61fec085463d131ed56128e46c','only the new read role differs from the supplied live body');
});
test('full event Save retains existing concurrency/idempotency and audits all edited metadata',()=>{
 const sql=read('supabase/calendar-project-manager.sql'),body=sql.slice(sql.indexOf('create function public.hems_save_calendar_event_full_details('));
 assert.match(body,/hems_can_edit_calendar_event\(p_event_id\) is not true/);assert.match(body,/hems_save_calendar_event_schedule\(p_event_id,p_expected_revision,p_request_id,p_event_type,p_days\)/);
 assert.match(body,/prior_hash is distinct from fingerprint/);assert.match(body,/title=title_value,note=note_value,client_name=/);assert.match(body,/details_hash=fingerprint,after_state=state/);
 assert.match(body,/from public,anon/);assert.doesNotMatch(body,/update public\.(?:units|items|matrix_rows|matrix_models|equipment_lists)/);
});
test('role options and PM read-only UI gates cover account editing, shared drafts and mobile picking',()=>{
 const accounts=read('components/AccountManagementClient.tsx');assert.equal((accounts.match(/<option value="project_manager">Project Manager<\/option>/g)||[]).length,2);
 for(const route of ['app/api/admin/create-user/route.ts','app/api/admin/users/route.ts']){assert.match(read(route),/"project_manager"/);assert.match(read(route),/profile\.role !== "admin"/);}
 assert.match(read('components/EquipmentListDetailsClient.tsx'),/projectReadOnly = currentRole === "project_manager"/);assert.match(read('components/EquipmentListsSidebar.tsx'),/canCreateLists && canEditWorkingEquipmentList/);
 assert.match(read('components/MobileDraftDock.tsx'),/!canCreateEquipmentLists\(\) \|\| !canEditWorkingEquipmentList/);
});
