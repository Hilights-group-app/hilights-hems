const {test}=require('node:test'),assert=require('node:assert/strict');
const {inventorySearchQuantities,searchQuantityLabel}=require('../lib/inventorySearchQuantity.ts');
const index=overrides=>({items:[],units:[],matrixModels:[],matrixRows:[],...overrides});

test('serialized equipment shows all units in the selected branch, individual serials show one, empty items show zero',()=>{
 const uae=index({items:[{id:'fixture'},{id:'empty'}],units:Array.from({length:1334},(_,i)=>({id:`u${i}`,item_id:'fixture'}))});
 const ksa=index({items:[{id:'fixture'}],units:[{id:'ksa-only',item_id:'fixture'}]});
 const first=inventorySearchQuantities(uae),second=inventorySearchQuantities(ksa);
 assert.equal(searchQuantityLabel(first.get('item-fixture')),'Qty 1,334');
 assert.deepEqual(first.get('unit-u0'),{total:1});assert.deepEqual(first.get('item-empty'),{total:0});
 assert.deepEqual(second.get('item-fixture'),{total:1});assert.equal(second.has('unit-u0'),false);
 assert.equal(first.get('item-fixture').total,1334,'another branch does not mutate the original snapshot');
});

test('each cable length has its own total; cable group totals lengths without counting its unused parent quantity',()=>{
 const quantities=inventorySearchQuantities(index({
  matrixModels:[{id:'dmx',item_type:'cable',total_qty:999}],
  matrixRows:[{id:'5m',item_id:'dmx',total_qty:10},{id:'10m',item_id:'dmx',total_qty:15}],
 }));
 assert.deepEqual(quantities.get('matrix-row-5m'),{total:10});
 assert.deepEqual(quantities.get('matrix-row-10m'),{total:15});
 assert.deepEqual(quantities.get('matrix-model-dmx'),{total:25});
});

test('LED counts use cabinet qty even when total_qty is zero, and group rows only under their own model',()=>{
 const quantities=inventorySearchQuantities(index({
  matrixModels:[{id:'flexible',item_type:null},{id:'outdoor',item_type:null}],
  matrixRows:[{id:'500x500',model_id:'flexible',qty:120,total_qty:0},{id:'500x1000',model_id:'outdoor',qty:400,total_qty:0}],
 }));
 assert.equal(searchQuantityLabel(quantities.get('matrix-row-500x500')),'Qty 120 cab');
 assert.deepEqual(quantities.get('matrix-model-flexible'),{total:120,unit:'cab'});
 assert.deepEqual(quantities.get('matrix-model-outdoor'),{total:400,unit:'cab'});
});

test('quantity equipment and racks keep physical totals, while rack contents are labelled per rack',()=>{
 const quantities=inventorySearchQuantities(index({
  matrixModels:[{id:'stand',quantity_only:true,item_type:'unit',total_qty:34},{id:'rack',item_type:'rack',total_qty:6}],
  matrixRows:[{id:'amp',item_id:'rack',total_qty:2}],
 }));
 assert.deepEqual(quantities.get('matrix-model-stand'),{total:34});
 assert.deepEqual(quantities.get('matrix-model-rack'),{total:6});
 assert.equal(searchQuantityLabel(quantities.get('matrix-row-amp')),'Qty 2 per rack');
});
