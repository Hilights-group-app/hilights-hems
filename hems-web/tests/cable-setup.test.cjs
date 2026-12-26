const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {loader}=require('./helpers/assistant-harness.cjs');
const source=fs.readFileSync(path.join(__dirname,'../components/SubcategoryClientMatrix.tsx'),'utf8');
const parsed=ts.createSourceFile('Matrix.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const jsx=(type,props)=>({type,props});
function method(name,deps){
 let found;function visit(node){if(ts.isFunctionDeclaration(node)&&node.name?.text===name)found=node;ts.forEachChild(node,visit);}visit(parsed);assert.ok(found,'Actual Matrix method '+name);
 const code=ts.transpileModule(found.getText(parsed),{fileName:'Matrix.tsx',compilerOptions:{module:1,target:9,jsx:4}}).outputText;
 return new Function('require','exports',...Object.keys(deps),code+';return '+name)(()=>({jsx,jsxs:jsx}),{},...Object.values(deps));
}
function cableCard(editable,stock,rows=[]){
 const load=loader({'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/useCompanyInventoryTotals':{useCompanyInventoryTotals:()=>stock}});
 const Card=load('components/InventoryStockCard.tsx').default;
 const deps={editable,InventoryStockCard:Card,sortCableRows:a=>a,cableRowsByItem:{cable:rows},statsByItem:{},allocationsByRecordKey:{},
  reservations:{index:{quantity:()=>0,available:(_type,_id,fallback)=>fallback}},statsFromItem:()=>({total:0,available:0}),withReservedStats:s=>s,
  cableStats:r=>({total:r.total_qty,available:r.total_qty}),itemBlockName:()=> 'DMX Cable',canDragMatrix:false,selectedItemId:null,selectedCableRow:null,
  renderItemDropLine:()=>null,clearMatrixDrag(){},ItemPhoto:'Photo',renderItemName:name=>name,InventoryQuantitySummary:'Summary',ReservedForStock:'Reserved',
  AllocationBadges:'Allocations',EquipmentListMatrixQuantityAction:'ListAction',category:'lighting',subcategory:'dmx-cable'};
 const node=method('renderItemRow',deps)({id:'cable',name:'XLR 5pin',item_type:'cable',total_qty:0},false);
 return{node,dom:node.type(node.props)};
}
test('new empty cable survives the zero-total refresh and a reload for inventory editors',()=>{
 assert.ok(cableCard(true,undefined).dom);
 for(let refresh=0;refresh<3;refresh++){
  const {dom}=cableCard(true,{local_total:0});assert.ok(dom);assert.equal(dom.props.showEmpty,undefined);
 }
});
test('read-only users still hide zero stock; stocked cables remain visible to every role',()=>{
 assert.equal(cableCard(false,{local_total:0}).dom,null);
 const row={id:'length',cable_length:'5m',total_qty:10};
 for(const editable of [true,false])assert.ok(cableCard(editable,{local_total:10},[row]).dom);
 // The exception is for completing an empty cable, not for populated zero-owned inventory.
 assert.equal(cableCard(true,{local_total:0},[{...row,total_qty:0}]).dom,null);
});
function addLength({answers=['5m','10',''],error=null,refresh=async()=>{}}={}){
 const writes=[],events=[],alerts=[];let state;
 const deps={editable:true,items:[{id:'cable',item_type:'cable',pcs_per_box:null}],prompt:()=>answers.shift(),alert:m=>alerts.push(m),
  clampQty:n=>Math.max(0,Math.floor(Number(n)||0)),parsePcsPerBox:()=>null,sortCableRows:a=>a,
  refreshCompanyInventoryTotalsAfterWrite:async()=>{events.push('refresh');await refresh();events.push('fresh');},
  setCableRowsByItem:update=>{events.push('publish');state=update({});},
  supabase:{from:()=>({insert(payload){writes.push(payload);return this;},select(){return this;},single:async()=>({data:{id:'length',...writes[0]},error})})}};
 return{run:method('addCableLength',deps),writes,events,alerts,get state(){return state;}};
}
test('first length keeps the model visible until a post-write total is available, then publishes the real quantity',async()=>{
 let finish;const app=addLength({refresh:()=>new Promise(resolve=>finish=resolve)}),done=app.run('cable');
 for(let i=0;i<10;i++)await Promise.resolve();
 assert.equal(app.writes.length,1);assert.equal(app.writes[0].total_qty,10);assert.deepEqual(app.events,['refresh']);assert.equal(app.state,undefined);
 finish();await done;assert.deepEqual(app.events,['refresh','fresh','publish']);assert.equal(app.state.cable[0].total_qty,10);
});
test('cancelled, zero and rejected lengths keep the empty cable without adding invented stock',async()=>{
 for(const answers of [[null],['5m',null],['5m','0'],['5m','not a number']]){
  const app=addLength({answers});await app.run('cable');assert.equal(app.writes.length,0);assert.equal(app.state,undefined);
 }
 const app=addLength({error:{message:'Stock changed'}});await app.run('cable');assert.deepEqual(app.events,[]);assert.equal(app.state,undefined);assert.equal(app.alerts[0],'Stock changed');
});
