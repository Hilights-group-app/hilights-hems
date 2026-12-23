const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader}=require('./helpers/assistant-harness.cjs');
const jsx=(type,props)=>({type,props});
function expand(node){if(Array.isArray(node))return node.map(expand);if(!node||typeof node!=='object')return node;if(typeof node.type==='function')return expand(node.type(node.props));return{...node,props:{...node.props,children:expand(node.props?.children)}};}
function text(node){if(Array.isArray(node))return node.map(text).join(' ').replace(/\s+/g,' ');return node&&typeof node==='object'?text(node.props?.children):String(node??'');}
function components(branch,stock){return loader({'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/inventoryBranch':{useInventoryBranch:()=>branch,switchWorkspaceBranch(){}},'@/lib/useCompanyInventoryTotals':{useCompanyInventoryTotals:()=>stock}});}
test('both inventories display the same global Total and label the other branch correctly',()=>{
 for(const [branch,local,peer,label]of [['dubai',70,30,'In KSA'],['ksa',30,70,'In UAE']]){
  const load=components(branch,{local_total:local,peer_total:peer,total:100}),Summary=load('components/InventoryQuantitySummary.tsx').default;
  const result=text(expand(Summary({recordType:'item',recordId:'fixture',total:local,available:local-2,maintenance:2})));
  assert.match(result,/Total 100/);assert.ok(result.includes(label));assert.ok(result.includes(String(peer)));assert.ok(result.includes(String(local-2)));
 }
});
test('LED global counts convert each matched cabinet size to sqm, with local availability untouched',()=>{
 const load=components('ksa',{local_total:120,peer_total:680,total:800}),Summary=load('components/InventoryQuantitySummary.tsx').default;
 const result=text(expand(Summary({recordType:'matrix_row',recordId:'led',area:.25,unit:'sqm',total:30,available:28})));
 assert.match(result,/Total 200 sqm/);assert.match(result,/Available 28 sqm/);assert.match(result,/In UAE 170 sqm/);
});
test('zero OWNED stock hides the card; zero available stock with owned stock keeps it visible',()=>{
 for(const count of [0,10]){
  const Card=components('ksa',{local_total:count,peer_total:100-count,total:100}).call(null,'components/InventoryStockCard.tsx').default;
  const node=Card({recordType:'item',recordId:'fixture',children:'Fixture'});
  assert.equal(node===null,count===0);
 }
});
test('unverified company data is labelled Local Total instead of silently claiming it is company-wide',()=>{
 const Summary=components('ksa',undefined)('components/InventoryQuantitySummary.tsx').default;
 assert.match(text(expand(Summary({recordType:'item',recordId:'fixture',total:30,available:20}))),/Local Total 30/);
});
test('ambiguous duplicate names keep a labelled local total instead of inventing company stock',()=>{
 const Summary=components('ksa',{local_total:30,peer_total:0,total:30,shared_verified:false})('components/InventoryQuantitySummary.tsx').default;
 assert.match(text(expand(Summary({recordType:'item',recordId:'fixture',total:30,available:20}))),/Local Total 30/);
});
