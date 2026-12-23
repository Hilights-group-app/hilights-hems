const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const roles=require('../lib/userRoles.ts');
function compile(file,imports,globals={}){const exports={};new Function('require','exports',...Object.keys(globals),ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:1,target:9,jsx:4}}).outputText)(n=>imports[n]??assert.fail(n),exports,...Object.values(globals));return exports;}
function auth(role,home,branch){const data=new Map([['hems:user_role',role],['hems:user_branch',home],['hems:user_department','video']]);return compile('lib/authStore.ts',{'@/lib/userRoles':roles,'@/lib/branchScope':{workspaceBranch:()=>branch},'@/lib/offline':{offlineStore:async()=>({purge(){}})},'@/lib/supabase/client':{createClient(){throw Error('Unused');}}},{window:{},localStorage:{getItem:k=>data.get(k)??null}});}
test('effective roles are branch-scoped, with Admin and Viewer global',()=>{
 for(const role of roles.USER_ROLES)for(const home of ['dubai','ksa'])for(const current of ['dubai','ksa'])assert.equal(roles.effectiveUserRole(role,home,current),['admin','viewer'].includes(role)||home===current?role:'viewer');
 for(const role of ['warehouse_manager','head','technical_director','project_manager'])assert.equal(roles.effectiveUserRole(role,null,'ksa'),'viewer');assert.equal(roles.effectiveUserRole('unknown','ksa','ksa'),null);
});
test('Technical Director has KSA stock, reports and list operations; Settings remains Admin only',()=>{
 const own=auth('technical_director','ksa','ksa');for(const capability of ['canEditInventory','canAccessReports','canCreateEquipmentLists','canCreateMaintenanceLists','canManageEquipmentLists'])assert.equal(own[capability](),true,capability);assert.equal(own.canAccessSettings(),false);assert.equal(own.canImportInventory(),false);for(const department of ['video','lighting','rigging'])assert.equal(own.canEditReportForDepartment(department),true);
 const other=auth('technical_director','ksa','dubai');assert.equal(other.getUserRole(),'viewer');assert.equal(other.canEditInventory(),false);assert.equal(other.canManageEquipmentLists(),false);assert.equal(other.canCreateEquipmentLists(),true);
});
test('Warehouse Manager and Head retain home-branch powers and become Viewer elsewhere',()=>{
 const manager=auth('warehouse_manager','dubai','dubai');assert.equal(manager.canManageEquipmentLists(),true);assert.equal(manager.canEditInventory(),false);assert.equal(auth('warehouse_manager','dubai','ksa').canManageEquipmentLists(),false);
 const head=auth('head','dubai','dubai');assert.equal(head.canEditReportForDepartment('video'),true);assert.equal(head.canEditReportForDepartment('lighting'),false);assert.equal(auth('head','dubai','ksa').canEditReportForDepartment('video'),false);
});
test('Viewer keeps Draft creation and Admin settings stay global',()=>{
 for(const branch of ['dubai','ksa']){const viewer=auth('viewer','dubai',branch);assert.equal(viewer.canCreateEquipmentLists(),true);assert.equal(viewer.canCreateMaintenanceLists(),false);assert.equal(viewer.canManageEquipmentLists(),false);assert.equal(viewer.canAccessSettings(),false);assert.equal(auth('admin','dubai',branch).canAccessSettings(),true);}
});
test('account assignment rejects forged roles or invalid/missing branch',()=>{
 for(const role of roles.USER_ROLES){assert.deepEqual(roles.validateUserAssignment(role,'ksa'),{role,branch_id:'ksa'});for(const branch of [undefined,null,'','all','KSA','egypt'])assert.throws(()=>roles.validateUserAssignment(role,branch));}assert.throws(()=>roles.validateUserAssignment('super_admin','ksa'));
});
function api(caller,file){const writes=[];const server={auth:{getUser:async()=>({data:{user:{id:'caller'}},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{role:caller},error:null})})})})};
 const admin={auth:{admin:{createUser:async p=>{writes.push(['auth',p]);return{data:{user:{id:'created',email:p.email}},error:null};},deleteUser:async()=>{writes.push(['delete']);}}},from:()=>({insert:async p=>{writes.push(['profile',p]);return{error:null};},update:p=>({eq:async()=>{writes.push(['update',p]);return{error:null};}})})};
 return{writes,module:compile(file,{'@/lib/userRoles':roles,'@/lib/storeAvatarPhoto':{storeAvatarPhoto:async s=>s},'next/server':{NextResponse:{json:(body,opts={})=>({body,status:opts.status||200})}},'@/lib/supabase/server':{createClient:async()=>server},'@/lib/supabase/admin':{supabaseAdmin:admin}})};
}
const payload=(more={})=>({id:'target',full_name:'Test Director',email:'director@example.test',password:'test-only-password',role:'technical_director',branch_id:'ksa',department:'video',...more});
test('Admin can create or reassign Technical Director with an explicit KSA branch',async()=>{
 const create=api('admin','app/api/admin/create-user/route.ts');const r=await create.module.POST({json:async()=>payload()});assert.equal(r.status,200);assert.equal(r.body.user.branch_id,'ksa');assert.equal(create.writes[1][1].role,'technical_director');assert.equal(create.writes[1][1].department,null);
 const patch=api('admin','app/api/admin/users/route.ts');assert.equal((await patch.module.PATCH({json:async()=>payload()})).status,200);assert.equal(patch.writes[0][1].branch_id,'ksa');
});
test('non-Admin users cannot use the account API regardless of branch or inventory authority',async()=>{
 for(const caller of roles.USER_ROLES.filter(r=>r!=='admin'))for(const [file,method]of [['app/api/admin/create-user/route.ts','POST'],['app/api/admin/users/route.ts','PATCH']]){const app=api(caller,file);assert.equal((await app.module[method]({json(){throw Error('Body must not be read');}})).status,403);assert.deepEqual(app.writes,[]);}
});
test('invalid assignment is rejected before any Auth, photo or profile write',async()=>{
 for(const branch_id of [null,undefined,'all','invalid']){const app=api('admin','app/api/admin/create-user/route.ts');assert.equal((await app.module.POST({json:async()=>payload({branch_id})})).status,400);assert.deepEqual(app.writes,[]);}
});

test('cached offline drafts do not retain manager rights after a branch or role change',()=>{
 const vm=require('node:vm'),context={setTimeout,clearTimeout};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/offline-store.js'),'utf8'),context);const store=context.HEMSOffline;
 const draft={baseline:{},canEdit:true,list:{status:'draft',list_type:'internal_use',created_by:'user'}};
 assert.equal(store.editable(draft,'user','viewer'),false);assert.equal(store.editable(draft,'user','technical_director'),true);assert.equal(store.editable(draft,'user','warehouse_manager'),true);
 const local={...draft,list:{...draft.list,list_type:'local_event'}};assert.equal(store.editable(local,'user','viewer'),true);assert.equal(store.editable(local,'user','project_manager'),false);
});

test('Video Head gains Laser reports only in own branch; other Lighting stays read-only',()=>{
 const own=auth('head','dubai','dubai');
 assert.equal(own.canEditReportForRoute('lighting','laser'),true);
 assert.equal(own.canEditReportForRoute('lighting','lighting-fixtures'),false);
 assert.equal(own.canEditInventory(),false);
 assert.equal(auth('head','dubai','ksa').canEditReportForRoute('lighting','laser'),false);
 assert.equal(auth('viewer','dubai','dubai').canEditReportForRoute('lighting','laser'),false);
});
