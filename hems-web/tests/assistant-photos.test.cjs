const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader,id,fixture,fakeDatabase,context}=require('./helpers/assistant-harness.cjs');
const load=loader(),{AssistantInventory}=load('lib/server/assistantInventory.ts'),actions=load('lib/server/assistantActions.ts'),edit=load('lib/server/assistantDraftEdit.ts');
test('assistant reads inventory photo columns and carries unit, matrix and cabinet/length photos into choices',async()=>{
 const data=fixture();data.items[0].photo_url='https://example.com/cobra.jpg';data.matrix_models[0].photo_data='https://example.com/led.jpg';
 data.matrix_models[1].photo_data='https://example.com/cable.jpg';data.matrix_rows[0].photo_data='https://example.com/cabinet.jpg';
 data.matrix_models.push({id:id(30),name:'Ringlock - Standart 2m',subcategory_id:id(5),item_type:'unit',photo_data:'https://example.com/standard.jpg',branch_id:'dubai',total_qty:100});
 const db=fakeDatabase(data),columns=[];const original=db.client.from;
 db.client.from=table=>{const query=original(table),select=query.select;query.select=value=>{columns.push([table,value]);return select.call(query,value);};return query;};
 const ctx=context(db.client),reader=new AssistantInventory(db.client,'dubai',ctx.signal),state=await reader.read('2027-01-01','2027-01-03');
 const get=ref=>state.choices.find(choice=>choice.stock.ref===ref).metadata.photo_url;
 assert.equal(get('item:'+id(6)),'https://example.com/cobra.jpg');assert.equal(get('matrix_model:'+id(30)),'https://example.com/standard.jpg');
 assert.equal(get('matrix_row:'+id(20)),'https://example.com/cabinet.jpg');assert.equal(get('matrix_row:'+id(21)),'https://example.com/cable.jpg');
 for(const [table,column] of [['items','photo_url'],['matrix_models','photo_data'],['matrix_rows','photo_data']])assert.ok(columns.some(([t,c])=>t===table&&c.split(',').includes(column)));
 const preview=await actions.prepareAssistantDraft(ctx,{type:'local_event',title:'Photo test',venue:'Venue',start:'2027-01-01',end:'2027-01-03',notes:null,
  items:[{ref:'item:'+id(6),quantity:1,unit:'pcs'},{ref:'matrix_row:'+id(20),quantity:2,unit:'pcs'},{ref:'matrix_row:'+id(21),quantity:3,unit:'pcs'}]},reader);
 assert.deepEqual(preview.intent.lines.map(line=>line.metadata.photo_url),['https://example.com/cobra.jpg','https://example.com/cabinet.jpg','https://example.com/cable.jpg']);
 assert.ok(db.calls.every(call=>call.name==='hems_assistant_stock'));
});
test('same-quantity matrix edits repair a missing photo while keeping row identity and custom photos',async()=>{
 const data=fixture();data.matrix_rows[0].photo_data='https://example.com/led.jpg';
 data.equipment_lists=[{id:id(500),reference:'EV-TEST',created_by:id(99),branch_id:'dubai',status:'draft',list_type:'local_event',event_name:'Event',venue:'Venue',setup_date:'2027-01-01',dismantling_date:'2027-01-03'}];
 const row={id:id(501),list_id:id(500),branch_id:'dubai',inventory_record_type:'matrix_row',inventory_record_id:id(20),parent_record_id:id(10),display_name:'LED',requested_quantity:2,notes:'Keep',metadata:{matrix_source:'led'}};
 data.equipment_list_items=[row];const db=fakeDatabase(data),ctx=context(db.client);
 const input={reference:'EV-TEST',items:[{ref:'matrix_row:'+id(20),quantity:2,unit:'pcs'}]};
 const preview=await edit.prepareAssistantDraftEdit(ctx,input,new AssistantInventory(db.client,'dubai',ctx.signal));
 assert.equal(preview.intent.changes.length,1);assert.equal(preview.intent.changes[0].id,row.id);assert.equal(preview.intent.changes[0].requested_quantity,2);
 assert.equal(preview.intent.changes[0].metadata.photo_url,'https://example.com/led.jpg');
 row.metadata.photo_url='https://example.com/custom.jpg';
 await assert.rejects(edit.prepareAssistantDraftEdit(ctx,input,new AssistantInventory(db.client,'dubai',ctx.signal)),/already has/);
});
