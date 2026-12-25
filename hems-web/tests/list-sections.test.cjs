const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {line,fixture,catalog,sections,groupsFor,renderListPdf,uuid}=require('./helpers/list-layout-harness.cjs');
test('gray section names follow actual Inventory subcategories, including aliases and custom catalog names',()=>{
 assert.deepEqual(sections.listSection(line(1),catalog),{key:'lighting:lighting-fixtures',label:'Lighting Fixtures'});
 assert.equal(sections.listSection(line(1,'DMX Cables'),catalog).label,'DMX Cable');
 assert.equal(sections.listSection(line(1,'led-strip')).label,'LED Strips');
 const renamed={categories:[{slug:'lighting',name:'Lighting',subcategories:[{slug:'lighting-fixtures',name:'My fixture section'}]}]};
 assert.equal(sections.listSection(line(1),renamed).label,'My fixture section');
 assert.equal(sections.listSection(line(1,'',{})).label,'Lighting');
 assert.match(sections.listSection(line(1,'lighting-fixtures',{inventory_record_type:'item',draft_category:'Power',metadata:{category:'lighting',subcategory:'lighting-fixtures',custom_item:true}}),catalog).label,/Power.*Custom Items/);
});
test('all categories consolidate into contiguous subcategory rows without changing line data or within-section order',()=>{
 const items=fixture(),before=JSON.stringify(items),groups=groupsFor(items),keys=groups.map(g=>sections.listSection(g.items[0]).key);
 assert.ok(keys.indexOf('lighting:dmx-cable')>keys.lastIndexOf('lighting:lighting-fixtures'));
 assert.ok(keys.slice(keys.indexOf('lighting:dmx-cable'),keys.lastIndexOf('lighting:dmx-cable')+1).every(key=>key==='lighting:dmx-cable'));
 const order=sections.orderListSections([{items:[items[1]]},{items:[items[0]]},{items:[items[3]]},{items:[items[2]]}]);
 assert.deepEqual(order.map(g=>g.items[0].id),[items[1].id,items[3].id,items[0].id,items[2].id]);assert.equal(JSON.stringify(items),before);
});
test('every list type/status prints Items and Qty with subcategory separators and no Units in the quantity column',async()=>{
 for(const listType of ['local_event','dry_hire','maintenance','transfer_in','transfer_out','internal_use'])for(const status of ['draft','pending','active','partially_returned','closed']){
  const {table}=await renderListPdf({listType,status,real:false});
  assert.deepEqual(table.head[0].map(c=>c.content),['Items','Qty']);assert.equal(table.showHead,'everyPage');
  const headings=table.body.filter(row=>row[0].rowKind==='category').map(row=>row[0].content);
  assert.deepEqual(headings,['LIGHTING FIXTURES','LIGHTING CONTROLLERS','DMX CABLE','LED SCREEN']);
  const rows=table.body.filter(row=>row[0].rowKind==='item');assert.ok(rows.every(row=>row.length===2));assert.ok(rows.every(row=>!(/\bunits?\b/i.test(row[1].content))));
  assert.equal(rows.at(-1)[1].content,'30 SQM');assert.equal(Object.values(table.columnStyles).reduce((n,c)=>n+c.cellWidth,0),182);
 }
});
test('active PDF quantity remains exact for Out, Received and Missing filters rather than relabeling a sent total',async()=>{
 const items=[line(1,'lighting-fixtures',{approved_quantity:10,requested_quantity:99,returned_ok_quantity:3,missing_quantity:2})];
 for(const [filter,wanted] of [['all','10'],['out','5'],['received','3'],['missing','2']]){
  const {table}=await renderListPdf({items,status:'active',filter,real:false});assert.equal(table.body.find(row=>row[0].rowKind==='item')[1].content,wanted);
 }
});
test('actual jsPDF/autoTable draws repeated two-column headings on multiple pages and retains item details',async()=>{
 const {pdf,table}=await renderListPdf({items:fixture(true),status:'active'});assert.ok(pdf.getNumberOfPages()>1);
 const pages=pdf.internal.pages.slice(1).map(commands=>commands.join('\n'));
 assert.ok(pages.every(page=>page.includes('(Items)')&&page.includes('(Qty)')));
 assert.ok(table.body.some(row=>row[0].content==='Example description stays under the item name.'));
});
test('the active page keeps return actions and progress while its top row and sections use Items / Qty',()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const active=read('components/ActiveListEquipmentTable.tsx'),page=read('components/EquipmentListDetailsClient.tsx');
 assert.match(active,/<th scope="col">Items<\/th><th scope="col">Qty<\/th>/);assert.match(active,/data-list-section/);
 assert.match(page,/data-list-column-head/);assert.match(page,/listRowsStyles.quantity/);
 assert.doesNotMatch(page,/\? "Unit"\s*:\s*"Units"/);assert.match(page,/onCorrect=\{setCorrectionItem\}/);
 assert.match(active,/onReceive\(item\)/);assert.match(active,/serialTable\(group\)/);
});
