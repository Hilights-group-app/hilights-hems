const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader,id,fixture,fakeDatabase,context}=require('./helpers/assistant-harness.cjs');
const load=loader(),edit=load('lib/server/assistantDraftEdit.ts'),actions=load('lib/server/assistantActions.ts'),engine=load('lib/server/assistantOpenAI.ts');
const {AssistantInventory}=load('lib/server/assistantInventory.ts');
const names=['Ringlock - Standart 2m','Ringlock - Ledger 1.8m','Ringlock - Diagonal Brace 2.25m','Ringlock - Landing Platform 1.8m',
 'Ringlock - base jack','Counter Weights - Concrete 40kg','Ringlock - Extension Spigot','Ringlock - Pin','Ringlock - R-clips','Ringlock - Wood Plank'];
const quantities=[56,117,98,36,16,90,40,80,80,16];
const updates=()=>names.map((_,n)=>({ref:'matrix_model:'+id(200+n),quantity:quantities[n],unit:'pcs'}));
function database(){
 const data=fixture();data.categories.push({id:id(100),name:'Rigging',slug:'truss-and-rigging'});
 data.subcategories.push({id:id(101),category_id:id(100),name:'Stage/Scaffolding',slug:'stage-scaffolding',type:'matrix'});
 data.matrix_models.push(...names.map((name,n)=>({id:id(200+n),name,subcategory_id:id(101),item_type:'unit',total_qty:1000,branch_id:'dubai',block_name:'Scaffolding'})));
 const list={id:id(500),reference:'EV-2026-0063',created_by:id(99),branch_id:'dubai',status:'draft',list_type:'local_event',event_name:'Al Jada New Year Event',
  venue:'Al Jada Sharjah',setup_date:'2026-12-27',dismantling_date:'2027-01-01',notes:'Keep header',approved_at:null};
 data.equipment_lists=[list];data.equipment_list_items=[1,2,4].map((n,index)=>({id:id(501+index),list_id:list.id,branch_id:'dubai',inventory_record_type:'matrix_model',inventory_record_id:id(200+n),
  requested_quantity:quantities[n],display_name:names[n],draft_sort_order:index,notes:'Keep note '+n,metadata:{category:'truss-and-rigging',subcategory:'stage-scaffolding'}}));
 data.equipment_list_items.push({id:id(600),list_id:list.id,branch_id:'dubai',inventory_record_type:'item',inventory_record_id:id(999),requested_quantity:1,display_name:'Other equipment',metadata:{custom_item:true}});
 const db=fakeDatabase(data,{rpc:(name,args)=>name==='hems_assistant_stock'?{data:{version:1,branch:'dubai',start:args.p_start,end:args.p_end,
  rows:names.map((_,n)=>({record_type:'matrix_model',record_id:id(200+n),available:1000,physical_available:1000}))},error:null}
  :name==='hems_assistant_patch_draft'?{data:{list,items:[]},error:null}:undefined});
 return {...db,list};
}
test('the exact ten-line Aljada BOQ keeps the same draft, adds seven missing rows and preserves existing lines',async()=>{
 const db=database(),ctx=context(db.client,{role:'viewer'}),reader=new AssistantInventory(db.client,'dubai',ctx.signal);
 const result=await edit.prepareAssistantDraftEdit(ctx,{reference:'EV-2026-0063',items:updates()},reader);
 assert.equal(result.intent.kind,'draft_edit');assert.equal(result.intent.listId,db.list.id);assert.notEqual(result.intent.id,db.list.id);
 assert.equal(result.preview.operation,'update');assert.equal(result.preview.lines.length,10);assert.equal(result.intent.changes.length,7);
 assert.deepEqual(result.preview.lines.map(line=>line.quantity),quantities);assert.equal(result.preview.lines[1].previousQuantity,117);
 assert.deepEqual(result.intent.expectedList,db.list);assert.deepEqual(result.intent.expectedItems,db.data.equipment_list_items);
 assert.ok(result.intent.changes.every(line=>!db.data.equipment_list_items.some(old=>old.id===line.id)));
 assert.ok(db.calls.every(call=>call.name==='hems_assistant_stock'));
 const token=actions.signAssistantIntent(result.intent,'test-only-server-secret');
 const saved=await actions.executeAssistantIntent(ctx,actions.readAssistantIntent(token,ctx,'test-only-server-secret'));
 assert.equal(saved.id,db.list.id);assert.equal(saved.kind,'draft');
 const patch=db.calls.find(call=>call.name==='hems_assistant_patch_draft');assert.equal(patch.args.p_list_id,db.list.id);assert.equal(patch.args.p_changes.length,7);
 assert.ok(!db.calls.some(call=>call.name==='hems_sync_offline_draft'));
});
test('quantity changes reuse the row ID and quantities are targets rather than increments',async()=>{
 const db=database(),ctx=context(db.client),reader=new AssistantInventory(db.client,'dubai',ctx.signal);
 const result=await edit.prepareAssistantDraftEdit(ctx,{reference:db.list.reference,items:[{ref:'matrix_model:'+id(201),quantity:120,unit:'pcs'}]},reader);
 assert.equal(result.intent.changes[0].id,id(501));assert.equal(result.intent.changes[0].requested_quantity,120);
 assert.equal(result.preview.lines[0].previousQuantity,117);
 await assert.rejects(edit.prepareAssistantDraftEdit(ctx,{reference:db.list.reference,items:[{ref:'matrix_model:'+id(201),quantity:117,unit:'pcs'}]},reader),/already has/);
});
test('non-owner, other branch, Project Manager and submitted lists cannot prepare or confirm edits',async()=>{
 const db=database();for(const change of [{userId:id(98)},{branch:'ksa'},{role:'project_manager'}])
  await assert.rejects(edit.readOwnAssistantDraft(context(db.client,change),db.list.reference),/own|role/);
 db.list.status='pending';await assert.rejects(edit.readOwnAssistantDraft(context(db.client),db.list.reference),/own/);
 assert.ok(!db.calls.some(call=>call.name==='hems_assistant_patch_draft'));
});
test('own_draft permission routes to a read and UPDATE preview instead of an unsupported reply',async()=>{
 const db=database();let round=0;
 const tool=(name,args)=>({type:'function_call',name,arguments:JSON.stringify(args),call_id:name});
 const result=await engine.runAssistant(context(db.client),[{role:'user',content:'Update EV-2026-0063 with this final Aljada BOQ. Keep other equipment.'}],
  'test-only-server-secret',fakeDatabase(undefined,{branch:'ksa'}).client,async(_url,request)=>{
   const body=JSON.parse(request.body);
   if(round++===0)return Response.json({output:[tool('check_permission',{action:'own_draft',department:null}),tool('read_equipment_draft',{reference:db.list.reference})]});
   if(round===2){assert.ok(body.input.some(row=>row.type==='function_call_output'&&JSON.parse(row.output).reference===db.list.reference));
    return Response.json({output:[tool('prepare_equipment_draft_update',{reference:db.list.reference,items:updates()})]});}
   return Response.json({output:[{type:'message',content:[{type:'output_text',text:'Review the changes and click Save Draft changes.'}]}]});
  });
 assert.equal(result.proposals.length,1);assert.equal(result.proposals[0].operation,'update');assert.equal(result.proposals[0].lines.length,10);
 assert.ok(!db.calls.some(call=>call.name==='hems_assistant_patch_draft'));
});
