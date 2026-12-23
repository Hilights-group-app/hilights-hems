const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader}=require('./helpers/assistant-harness.cjs');
test('image searches and uploads authorize Admin globally and Technical Director only in their own branch',async()=>{
 for(const role of ['admin','technical_director','viewer','head','warehouse_manager','project_manager'])for(const branch of ['ksa','dubai']){
  const client={auth:{getUser:async()=>({data:{user:{id:'tamer'}},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{role,branch_id:'ksa'},error:null})})})})};
  const access=loader({'@/lib/supabase/server':{createClient:async()=>client},'next/headers':{cookies:async()=>({get:()=>({value:branch})})}})('lib/server/inventoryPhotoAccess.ts');
  const result=await access.requireInventoryPhotoEditor();
  assert.equal(!('error'in result),role==='admin'||role==='technical_director'&&branch==='ksa',role+' '+branch);
  if(!('error'in result))assert.equal(result.branch,branch);else assert.equal(result.status,403);
 }
});
test('unverified authentication and failed profile reads never authorize photo requests',async()=>{
 for(const signedIn of [false,true]){
  const client={auth:{getUser:async()=>({data:{user:signedIn?{id:'user'}:null},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:{message:'offline'}})})})})};
  const access=loader({'@/lib/supabase/server':{createClient:async()=>client},'next/headers':{cookies:async()=>({get:()=>({value:'ksa'})})}})('lib/server/inventoryPhotoAccess.ts');
  assert.equal((await access.requireInventoryPhotoEditor()).status,signedIn?503:401);
 }
});
