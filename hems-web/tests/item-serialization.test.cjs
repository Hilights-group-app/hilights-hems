const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const helpers=stripTypeScriptTypes(read('lib/itemSerialization.ts'),{mode:'strip'}).replace(/^import .*;\n/gm,'').replace(/\bexport /g,'');
const {quantityItem,itemTable,itemFieldPatch,quantityListTarget,isQuantityItem}=new Function(`${helpers};return {quantityItem,itemTable,itemFieldPatch,quantityListTarget,isQuantityItem}`)();
test('quantity-only items preserve total/maintenance/KSA and use real stock, never custom items',()=>{
 const item=quantityItem({id:'model',name:'PAR LED',subcategory_id:'sub',block_name:'LED Pars',description:'6 x out\n2 x in',photo_data:'photo',total_qty:200,in_use_qty:20,maintenance_qty:10,in_ksa_qty:80});
 assert.equal(item.serialized,false);assert.deepEqual(item.stock,{total:200,inUse:20,maintenance:10,inKsa:80,available:90});
 const target=quantityListTarget(item);assert.equal(target.recordType,'matrix_model');assert.equal(target.parentId,null);assert.equal(target.itemType,'unit');
 assert.equal(target.description,item.description);assert.equal(target.photoUrl,'photo');assert.equal(target.blockName,'LED Pars');assert(!('custom_item' in target));
});
test('legacy items remain serialized by default and field updates hit only the correct table',()=>{
 assert.equal(isQuantityItem({}),false);assert.equal(itemTable({}),'items');
 const item=quantityItem({id:'a',name:'b',subcategory_id:'c'});
 assert.equal(itemTable(item),'matrix_models');assert.deepEqual(itemFieldPatch(item,{fixture_type:'Pars',photo_url:'p',description:'d',name:'n'}),{block_name:'Pars',photo_data:'p',description:'d',name:'n'});
 assert.deepEqual(itemFieldPatch({},{photo_url:'p'}),{photo_url:'p'});
});
for(const page of ['Lighting','Serialized'])test(`${page} has both switches and keeps quantity-only list selection`,()=>{
 const source=read(`components/SubcategoryClient${page}.tsx`);
 assert.match(source,/<SerializedSwitch checked=\{serialized\}/);assert.match(source,/<ItemSerializationSwitch/);assert.match(source,/readQuantityItems\(supabase, sid\)/);
 assert.match(source,/hems_create_switchable_item/);assert.match(source,/p_serialized: serialized/);assert.match(source,/EquipmentListMatrixQuantityAction target=\{quantityListTarget\(it\)\}/);
 if(page==="Lighting")assert.match(source,/href=\{detailsHref\}/);else assert.match(source,/!isQuantityItem\(it\) \? <Link/);assert.match(source,/table=\{itemTable\(selected/);assert.match(source,/addBusy.current = true/);
 assert.match(source,/isQuantityItem\(it\) \? reservations.index.quantity\("matrix_model"/);
});
test('conversion is explicit, admin-only, atomic and does not rewrite dispatch/receipt/reservation functions',()=>{
 const sql=read('supabase/item-serialization-switch.sql');
 assert.match(sql,/auth.uid\(\) is null/);assert.match(sql,/role::text='admin'/);assert.match(sql,/p_confirm_delete is not true/);
 assert.match(sql,/status::text in \('draft','pending','active','partially_returned'\)/);assert.match(sql,/lock table public.equipment_lists,public.equipment_list_items,public.items,public.units,public.matrix_models/);
 assert.match(sql,/Missing history/);assert.match(sql,/open repair\/testing/);assert.match(sql,/pg_constraint/);
 assert.doesNotMatch(sql,/disable trigger|session_replication_role|drop policy|alter policy/i);
 assert.doesNotMatch(sql,/create or replace function public\.(approve_and_dispatch_equipment_list|return_equipment_list_item|hems_pending_reserved_quantity|hems_dispatch_list_addition)/i);
 assert.match(sql,/where s.id=p_subcategory and s.type::text in \('fixture_units','lighting','lens_units'\)/);
});
test('warning requires confirmation; offline conversion is blocked; stale report URL cannot reopen a deleted report',()=>{
 const ui=read('components/ItemSerializationSwitch.tsx'),router=read('components/ItemEditRouterClient.tsx');
 assert.match(ui,/ALL its serial numbers and report data/);assert.match(ui,/permanently deleted/);assert.match(ui,/if \(!window.confirm\(question\)\) return/);assert.match(ui,/if \(isOffline\(\)\)/);
 assert.match(router,/if \(resolvedRoute.quantityOnly\) return/);assert.match(router,/QuantityFixtureReportClient/);
 assert.match(router,/type === "fixture_units" \|\| type === "lighting" \|\| type === "lens_units"/);
});
test('stock PDF combines serialized and quantity-only equipment exactly once, with real reservations',()=>{
 const {buildInventoryStock}=require('../lib/inventoryStockData.ts');
 const doc=buildInventoryStock({title:'Fixtures',category:'Lighting',type:'lighting',now:new Date('2026-11-30T08:00:00Z'),
   items:[{id:'serial',name:'Moving Head',fixture_type:'Moving Head Wash'}],units:[{item_id:'serial',status:'available'}],
   models:[{id:'qty',name:'Old PAR LED',quantity_only:true,block_name:'LED Washer & Pars',total_qty:100,in_use_qty:10,maintenance_qty:5,in_ksa_qty:20,photo_data:'photo',description:'Two\nlines'}],
   matrixRows:[],reservations:[{record_type:'matrix_model',record_id:'qty',quantity:7}]});
 assert.equal(doc.rows.length,2);const row=doc.rows.find(row=>row.key==='model:qty');
 assert.deepEqual(row.counts,{total:100,available:58,reserved:7,out:10,ksa:20,repair:5,expired:0});
 assert.equal(row.photo.recordType,'matrix_model');assert.equal(row.photo.imageUrl,'photo');assert.equal(row.description,'Two\nlines');assert.equal(row.unit,'pcs');
});
