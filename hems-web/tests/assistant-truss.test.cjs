const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader,id,fixture,fakeDatabase,context}=require('./helpers/assistant-harness.cjs');
const load=loader(),{AssistantInventory}=load('lib/server/assistantInventory.ts');
const {compactAssistantStock}=load('lib/server/assistantStockReply.ts');
const {trussSection,resolveStockQuestion}=load('lib/server/assistantEquipmentQuery.ts');
const {runAssistant}=load('lib/server/assistantOpenAI.ts');
const user=content=>({role:'user',content});

function trussDatabase(branch='dubai',change=()=>{}){
 const data=fixture();data.items=[];data.units=[];data.matrix_models=[];data.matrix_rows=[];
 data.subcategories.push({id:id(40),category_id:id(2),slug:'truss',name:'Truss',type:'matrix'},
  {id:id(41),category_id:id(2),slug:'truss-accessories',name:'Truss Accessories',type:'matrix'});
 // Real TT labels and owned counts from the reported query; availability is a separate simulated planner.
 for(const [i,length,total] of [[0,1,1],[1,1.5,8],[2,2,9],[3,2.5,60],[4,3,1],[5,4,1]])
  data.matrix_models.push({id:id(100+i),name:'EUROTRUSS - TT '+length+'m',total_qty:total,item_type:'unit',subcategory_id:id(40),branch_id:branch});
 data.matrix_models.push({id:id(110),name:'EUROTRUSS - BLK-TT Box Corner',total_qty:4,item_type:'unit',subcategory_id:id(40),branch_id:branch},
  {id:id(111),name:'TOP-TRUSS - TT 3m',total_qty:4,item_type:'unit',subcategory_id:id(40),branch_id:branch});
 for(let i=0;i<12;i++)data.matrix_models.push({id:id(120+i),name:'EUROTRUSS - TT Spigot '+i,total_qty:100,item_type:'unit',subcategory_id:id(41),branch_id:branch});
 change(data);
 return fakeDatabase(data,{branch,rpc:(name,args)=>name==='hems_assistant_stock'?{data:{version:1,branch,start:args.p_start||'2026-12-23',end:args.p_end||'2026-12-23',
  rows:data.matrix_models.map(m=>({record_type:'matrix_model',record_id:m.id,available:m.id===id(100)?0:m.id===id(103)?50:m.total_qty,physical_available:m.total_qty}))},error:null}:undefined});
}
const reader=db=>new AssistantInventory(db.client,db.data.matrix_models[0]?.branch_id||'dubai',new AbortController().signal);
test('the full Arabizi TT metre question matches the brand and family, excluding accessories and other brands',async()=>{
 const db=trussDatabase();
 const result=await reader(db).search('Kadech men mtr eurotruss TT we have');
 assert.equal(result.rows.length,7);assert.ok(result.rows.every(row=>row.kind==='truss'));
 assert.deepEqual(result.rows.filter(row=>row.linear).map(row=>[row.linear.meters,row.total]),[[1,1],[1.5,8],[2,9],[2.5,60],[3,1],[4,1]]);
 assert.ok(!result.rows.some(row=>/Spigot|TOP-TRUSS/.test(row.name)));
 assert.equal((await reader(db).search('Euro truss TT1.5m')).rows[0].total,8);
 const intent=resolveStockQuestion([user('Kadech men mtr eurotruss TT we have')],'Eurotruss TT 3m',{kind:'equipment',unit:'pcs',metric:'available'});
 assert.deepEqual(intent,{query:'eurotruss tt',kind:'truss',size:null,metric:'total',unit:'m',all:false});
});
test('TT totals show every piece count × length and complete metres, with corners outside the sum',async()=>{
 const rows=(await reader(trussDatabase()).search('Eurotruss TT')).rows;
 const reply=compactAssistantStock(rows,'dubai',false,false,{metric:'total',unit:'m'});
 for(const line of ['1 m × 1 pcs = 1 m','1.5 m × 8 pcs = 12 m','2 m × 9 pcs = 18 m','2.5 m × 60 pcs = 150 m','3 m × 1 pcs = 3 m','4 m × 1 pcs = 4 m','Total = 188 m (80 pcs)'])assert.ok(reply.includes(line),reply);
 assert.match(reply,/Box Corner: 4 pcs \(excluded from metres\)/);
 assert.ok(!/narrow|TOP.TRUSS|Spigot/.test(reply));
 const available=compactAssistantStock(rows,'dubai',false,false,{metric:'available',unit:'m'});
 assert.match(available,/UAE · available/);assert.match(available,/2.5 m × 50 pcs = 125 m/);assert.match(available,/Total = 162 m \(69 pcs\)/);
});
test('truss summaries keep branch totals separate and never treat missing lengths as zero or complete totals',async()=>{
 const primary=trussDatabase(),peer=trussDatabase('ksa',data=>{
  data.matrix_models=data.matrix_models.filter(m=>m.id===id(103)).map(m=>({...m,id:id(310),total_qty:10}));
 });
 const rows=[...(await reader(primary).search('Eurotruss TT')).rows,...(await reader(peer).search('Eurotruss TT')).rows];
 const reply=compactAssistantStock(rows,'dubai',false,false,{metric:'total',unit:'m'});
 assert.match(reply,/UAE · total[\s\S]*Total = 188 m \(80 pcs\)[\s\S]*KSA · total[\s\S]*Total = 25 m \(10 pcs\)/);
 const unknown=trussDatabase('dubai',data=>data.matrix_models.push({id:id(250),name:'EUROTRUSS - TT straight section',total_qty:2,subcategory_id:id(40),branch_id:'dubai'}));
 const missing=compactAssistantStock((await reader(unknown).search('Eurotruss TT')).rows,'dubai',false,false,{unit:'m'});
 assert.match(missing,/Verified subtotal = 188 m/);assert.match(missing,/Length missing for: EUROTRUSS TT straight section/);assert.match(missing,/Complete total cannot be verified/);
 assert.ok(!missing.includes('\nTotal ='));
});
test('length parsing converts explicit units and refuses corners, dimensions and unverified numbers',()=>{
 assert.deepEqual(trussSection('EUROTRUSS - TT 250cm'),{family:'EUROTRUSS - TT',meters:2.5});
 assert.deepEqual(trussSection('EUROTRUSS - TT 2500mm'),{family:'EUROTRUSS - TT',meters:2.5});
 assert.deepEqual(trussSection('EUROTRUSS - TT1.5m'),{family:'EUROTRUSS - TT',meters:1.5});
 assert.equal(trussSection('EUROTRUSS - TT Corner 1m'),undefined);
 assert.equal(trussSection('EUROTRUSS - TT 2m x 1m').meters,null);
 assert.equal(trussSection('EUROTRUSS - TT 4').meters,null);
});
test('the reported TT question produces a read-only verified breakdown in one tool round even if the model guesses one length',async()=>{
 const db=trussDatabase(),empty=trussDatabase('ksa',data=>{data.matrix_models=[];});let calls=0;
 const reply=await runAssistant(context(db.client),[user('Kadech men mtr eurotruss TT we have')],'test-key',empty.client,async()=>{
  calls++;return Response.json({output:[{type:'function_call',name:'inventory_search',call_id:'tt',arguments:JSON.stringify({query:'Eurotruss TT 3m',kind:'equipment',unit:'pcs',metric:'available',start:null,end:null,display:'summary',focus:null})}]});
 });
 assert.match(reply.text,/Total = 188 m \(80 pcs\)/);assert.equal(calls,1);assert.deepEqual(reply.proposals,[]);
 assert.ok([...db.calls,...empty.calls].every(call=>call.name==='hems_assistant_stock'));
 assert.ok([...db.reads,...empty.reads].filter(r=>!['categories','subcategories'].includes(r[0])).every(r=>r[1]==='branch_id'));
});
