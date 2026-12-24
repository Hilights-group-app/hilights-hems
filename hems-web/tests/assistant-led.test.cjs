const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader,id,fixture,fakeDatabase,context}=require('./helpers/assistant-harness.cjs');
const load=loader(),{AssistantInventory}=load('lib/server/assistantInventory.ts');
const {resolveStockQuestion,cabinetSizeKey}=load('lib/server/assistantEquipmentQuery.ts');
const {compactAssistantStock}=load('lib/server/assistantStockReply.ts');
const {runAssistant}=load('lib/server/assistantOpenAI.ts');
const message=content=>({role:'user',content});

// Real model labels, sizes and total quantities from the reported PL2.9 case.
// Availability below is a simulated date planner, intentionally different from totals.
function ledDatabase(branch='dubai',change=()=>{}){
 const data=fixture();data.units=[];data.items=[];
 data.subcategories.push({id:id(40),category_id:id(1),name:'LED Screen Accessories',slug:'led-screen-accessories',type:'matrix'});
 data.matrix_models=[
  {id:id(10),name:'Absen - PL 2.9 Outdoor',subcategory_id:id(3),branch_id:branch},
  {id:id(12),name:'hilights - P2.9',subcategory_id:id(3),branch_id:branch},
  {id:id(13),name:'Absen PL2.9 Power link TRUE1',subcategory_id:id(40),item_type:'cable',branch_id:branch},
  {id:id(14),name:'Absen PL2.9 Signal link EtherCON',subcategory_id:id(40),item_type:'cable',branch_id:branch},
  {id:id(15),name:'Other P2.95',subcategory_id:id(3),branch_id:branch},
 ];
 data.matrix_rows=[
  {id:id(20),model_id:id(10),size:'500x1000',cabinet_model:'Curve',qty:700,total_qty:0,in_use_qty:10,maintenance_qty:68,branch_id:branch},
  {id:id(21),model_id:id(10),size:'500x500',cabinet_model:'90 dugree',qty:200,total_qty:0,in_use_qty:0,maintenance_qty:2,branch_id:branch},
  {id:id(22),model_id:id(10),size:'500x500',cabinet_model:'Curve',qty:400,total_qty:0,in_use_qty:0,maintenance_qty:23,branch_id:branch},
  {id:id(23),model_id:id(12),size:'500x500',cabinet_model:'Straight',qty:512,total_qty:0,in_use_qty:0,maintenance_qty:36,branch_id:branch},
  {id:id(24),item_id:id(13),cable_length:'1m',total_qty:615,branch_id:branch},
  {id:id(25),item_id:id(14),cable_length:'1m',total_qty:1340,branch_id:branch},
  {id:id(26),model_id:id(15),size:'500x500',qty:100,total_qty:0,branch_id:branch},
 ];
 change(data);
 return fakeDatabase(data,{branch,rpc:(name,args)=>name==='hems_assistant_stock'?{data:{version:1,branch,
  start:args.p_start||'2026-12-22',end:args.p_end||'2026-12-22',rows:data.matrix_rows.map(row=>({record_type:'matrix_row',record_id:row.id,
   available:row.id===id(20)?600:Math.max(0,(row.qty||row.total_qty||0)-(row.in_use_qty||0)-(row.maintenance_qty||0)),
   physical_available:Math.max(0,(row.qty||row.total_qty||0)-(row.in_use_qty||0)-(row.maintenance_qty||0))}))},error:null}:undefined});
}
const reader=db=>new AssistantInventory(db.client,db===undefined?'dubai':db.data.matrix_rows[0].branch_id,new AbortController().signal);

test('a bare LED 2.9 question finds every screen model, never matching accessories or a different pitch',async()=>{
 const stock=reader(ledDatabase());
 for(const query of ['2.9','LED 2.9','kadech 3andi 2.9 led screen','LED ٢.٩','LED 2,9']){
  const result=await stock.search(query);
  assert.deepEqual(result.rows.map(row=>row.ref),[20,21,22,23].map(n=>'matrix_row:'+id(n)),query);
  assert.ok(result.rows.every(row=>row.kind==='led_screen'));
 }
 const result=await stock.search('PL2.9');assert.equal(result.rows.length,3);
 assert.ok(result.rows.every(row=>row.modelName==='Absen - PL 2.9 Outdoor'));
 assert.equal((await stock.search('P2.9')).rows.length,1,'a specified P model is not silently replaced by PL');
 assert.equal((await stock.search('P12.9')).rows.length,0);
});
test('LED aliases and equivalent cabinet dimensions match actual rows without changing cable searches',async()=>{
 const stock=reader(ledDatabase());
 for(const size of ['500x500','500mm X 500mm','50cm × 50cm','0.5m x 0.5m','500 × 500 mm','50x50','0.5x0.5']){
  const result=await stock.search('PL 2.9 '+size);assert.equal(result.rows.length,2,size);
  assert.deepEqual(result.rows.map(row=>row.total),[200,400]);
 }
 assert.equal(cabinetSizeKey('1000mm x 500mm'),'500x1000');
 assert.equal((await stock.search('PL2.9 power link 1m')).rows[0].total,615);
 const cable=await stock.search('PL2.9 cables');assert.equal(cable.rows.length,2);
 assert.ok(cable.rows.every(row=>row.kind==='cable'));
 const noSize=await stock.search('LED 2.9 600x600');assert.equal(noSize.rows.length,0);
});
test('LED summaries sum mixed cabinet areas within each model and respect Total versus Available',async()=>{
 const all=await reader(ledDatabase()).search('LED 2.9');
 const total=compactAssistantStock(all.rows,'dubai',false,false,{metric:'total',unit:'sqm'});
 assert.match(total,/Absen PL 2.9 Outdoor 500 sqm \(1300 cab\) total/);
 assert.match(total,/hilights P2.9 128 sqm \(512 cab\) total/);
 assert.ok(!/1812 cab|available|Power link|Signal link/.test(total));
 const available=compactAssistantStock(all.rows,'dubai',false,false,{metric:'available',unit:'sqm'});
 assert.match(available,/Absen PL 2.9 Outdoor 443.75 sqm \(1175 cab\) available/);
 assert.match(available,/hilights P2.9 119 sqm \(476 cab\) available/);
 assert.match(available,/40.25 sqm \(93 cab\) maintenance/);
 assert.match(available,/5 sqm \(10 cab\) in use/);
 const small=await reader(ledDatabase()).search('PL2.9 500mm X 500mm');
 assert.match(compactAssistantStock(small.rows,'dubai',false,false,{metric:'total',unit:'sqm',size:'500x500'}),/150 sqm \(600 cab\) total/);
});
test('all matching models are listed even when there are more than eight LED models',async()=>{
 const db=ledDatabase('dubai',data=>{
  for(let i=0;i<10;i++){
   data.matrix_models.push({id:id(100+i),name:'Brand '+i+' P2.9',subcategory_id:id(3),branch_id:'dubai'});
   data.matrix_rows.push({id:id(200+i),model_id:id(100+i),size:'500x500',qty:4,branch_id:'dubai'});
  }
 });
 const all=await reader(db).search('LED 2.9',null,null,{limit:200});
 const summary=compactAssistantStock(all.rows,'dubai');assert.equal(summary.split('\n\n').length,12);
 assert.ok(!summary.includes('narrow'));
});
test('short USER clarifications retain LED model, Total and sqm; a fresh pitch question clears the prior model and size',()=>{
 const conversation=[message('kadech 3andna PL2.9 total'),{role:'assistant',content:'Absen PL2.9 Power link 615 available'},
  message('nheb led screen sqm'),{role:'assistant',content:'Which model or cable length do you mean?'},message('PL2.9 500mm X 500mm')];
 const intent=resolveStockQuestion(conversation,'PL2.9 EtherCON',{kind:'cable',metric:'available'});
 assert.deepEqual(intent,{query:'pl2.9',kind:'led_screen',size:'500x500',metric:'total',unit:'sqm',all:false});
 const fresh=resolveStockQuestion([...conversation,message('kadech 3andi 2.9 led screen')],'Absen PL2.9',{size:'500x500',kind:'cable'});
 assert.deepEqual(fresh,{query:'2.9',kind:'led_screen',size:null,metric:'available',unit:null,all:false});
 const available=resolveStockQuestion([...conversation,message('available')],'PL 2.9');assert.equal(available.metric,'available');assert.equal(available.size,'500x500');
 const cobra=resolveStockQuestion([...conversation,message('Cobra kadech 3andna')],'Cobra');assert.equal(cobra.query,'cobra');assert.equal(cobra.kind,null);assert.equal(cobra.size,null);assert.equal(cobra.metric,'available');
});
test('LED model then size questions use actual inventory; short answers retain pitch, total and sqm even when the tool guesses cables',async()=>{
 const db=ledDatabase(),other=ledDatabase('ksa',data=>{data.matrix_models=[];data.matrix_rows=[];});
 const conversation=[];
 for(const [question,expected] of [
  ['kadech 3andna LED 2.9 total sqm',/^To9sed LED: Absen PL 2.9 Outdoor wala hilights P2.9\?$/],
  ['Absen',/^Cabinet size mte3 Absen PL 2.9 Outdoor: 500 × 500 mm wala 500 × 1000 mm\?$/],
  ['500mm X 500mm',/Absen PL 2.9 Outdoor · 500x500 150 sqm \(600 cab\) total/],
  ['kadech 3andi 2.9 led screen kolhom',/hilights P2.9 476 cab \/ 119 sqm available/],
 ]){
  conversation.push(message(question));let calls=0;
  const reply=await runAssistant(context(db.client),conversation,'test-key',other.client,async()=>{calls++;return Response.json({output:[{
   type:'function_call',name:'inventory_search',arguments:JSON.stringify({query:'PL2.9 Power link',kind:'cable',size:'500x500',metric:'available',unit:null,start:null,end:null,display:'summary',focus:null}),call_id:'stock',
  }]});});
  assert.match(reply.text,expected,question);assert.ok(!/Power link|Signal link|Which model|item:|matrix_row:/.test(reply.text));
  assert.equal(calls,1);assert.deepEqual(reply.proposals,[]);conversation.push({role:'assistant',content:reply.text});
 }
 assert.ok([...db.calls,...other.calls].every(call=>call.name==='hems_assistant_stock'),'all searches are read-only');
});
test('all/both answers bypass further model and cabinet questions, while a unique model and size answers directly',async()=>{
 const empty=ledDatabase('ksa',data=>{data.matrix_models=[];data.matrix_rows=[];});
 const call=async(db,messages)=>runAssistant(context(db.client),messages,'test-key',empty.client,async()=>Response.json({output:[{
  type:'function_call',name:'inventory_search',arguments:JSON.stringify({query:'LED 2.9',kind:'led_screen',display:'summary',metric:'available',start:null,end:null,focus:null}),call_id:'led',
 }]}));
 const db=ledDatabase();
 const first=await call(db,[message('LED 2.9')]);assert.match(first.text,/^Which LED model: Absen PL 2.9 Outdoor or hilights P2.9\?$/);
 const all=await call(db,[message('LED 2.9'),{role:'assistant',content:first.text},message('both')]);
 assert.match(all.text,/1175 cab \/ 443.75 sqm available/);assert.match(all.text,/476 cab \/ 119 sqm available/);assert.ok(!all.text.includes('?'));
 const unique=ledDatabase('dubai',data=>{data.matrix_rows=data.matrix_rows.filter(row=>row.id===id(23));});
 const reply=await call(unique,[message('LED 2.9')]);assert.match(reply.text,/hilights P2.9 476 cab/);assert.ok(!reply.text.includes('?'));
 const size=await call(db,[message('PL2.9 total')]);assert.match(size.text,/^Cabinet size for Absen PL 2.9 Outdoor:/);
 const combined=await call(db,[message('PL2.9 total'),{role:'assistant',content:size.text},message('all sizes')]);
 assert.match(combined.text,/1300 cab \/ 500 sqm total/);assert.ok(!combined.text.includes('?'));
});
test('model totals stay separate across branch and duplicate labels; events use their own cabinet areas',async()=>{
 const primary=ledDatabase('dubai',data=>{
  data.equipment_lists=[{id:id(300),status:'active',list_type:'local_event',event_name:'Gala',branch_id:'dubai'}];
  data.equipment_list_items=[{id:id(301),list_id:id(300),inventory_record_type:'matrix_row',inventory_record_id:id(20),approved_quantity:10,returned_ok_quantity:0,returned_maintenance_quantity:0,missing_quantity:0,branch_id:'dubai'}];
 });
 const secondary=ledDatabase('ksa',data=>{
  data.matrix_rows=data.matrix_rows.filter(row=>row.id===id(21)).map(row=>({...row,id:id(321),qty:20,maintenance_qty:0}));
 });
 const rows=[...(await reader(primary).search('PL2.9')).rows,...(await reader(secondary).search('PL2.9')).rows];
 const text=compactAssistantStock(rows,'dubai',false,false,{metric:'total',unit:'sqm'});
 assert.match(text,/500 sqm \(1300 cab\) total\n5 sqm \(20 cab\) in KSA/);assert.match(text,/5 sqm \(10 cab\) in event — Gala/);
 const duplicate={...rows[0],ref:'matrix_row:'+id(400),modelRef:'matrix_model:'+id(401),total:4};
 const separated=compactAssistantStock([...rows,duplicate],'dubai',false,false,{metric:'total'});
 assert.match(separated,/1300 cab \/ 500 sqm total UAE/);assert.match(separated,/4 cab \/ 2 sqm total UAE/);
 assert.ok(!separated.includes('1304 cab'));
});
