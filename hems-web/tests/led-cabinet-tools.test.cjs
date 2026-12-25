const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ts=require('typescript');
const helpers=require('../lib/ledCabinetTools.ts');
const {ledCabinetEnvironment,ledInventoryView}=require('../lib/ledInventoryView.ts');
const packing=require('../lib/inventoryPacking.ts');
const file=fs.readFileSync(path.join(__dirname,'../components/SubcategoryClientLedScreen.tsx'),'utf8');
const editorSource=fs.readFileSync(path.join(__dirname,'../components/LedCabinetEditor.tsx'),'utf8');
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const baseDraft={brand:'Absen',model:'NT P2.6',size:'500mm X 500mm',environment:'indoor',cabinetType:'Straight',quantity:'40',packing:'8',description:'Keep model notes'};
const baseRow={id:'cabinet-a',model_id:'model-a',size:baseDraft.size,cabinet_model:'Straight',pcs_per_box:8,qty:40,available_qty:25,in_use_qty:8,in_ksa_qty:4,maintenance_qty:3,photo_data:'https://photo.test/a',sort_order:0};
const model=(extra={})=>({id:'model-a',name:'Absen - NT P2.6',description:'Keep model notes',category_id:'category',subcategory_id:'subcategory',matrix_rows:[structuredClone(baseRow)],...extra});
const nodes=v=>v&&typeof v==='object'?[v,...[v.props?.children].flat(Infinity).flatMap(nodes)]:[];
const text=v=>v==null||typeof v==='boolean'?'':typeof v!=='object'?String(v):[v.props?.children].flat(Infinity).map(text).join('');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function ui(extra={}){
 let cursor=0;const states=[],refs=[];let refCursor=0;
 const React={useState(initial){const i=cursor++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],value=>{states[i]=typeof value==='function'?value(states[i]):value;}];},useId:()=>':tools-test:',useRef(initial){const i=refCursor++;return refs[i]||(refs[i]={current:initial});}};
 const jsx=(type,props)=>({type,props}),module={exports:{}};
 const deps=name=>{
  if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
  if(name==='lucide-react')return{ChevronDown:'Chevron',ImagePlus:'Image',X:'X'};
  if(name.includes('inventoryPacking'))return packing;if(name.includes('ledCabinetTools'))return helpers;
  if(name.endsWith('.css'))return new Proxy({},{get:(_o,k)=>String(k)});
  throw new Error(name);
 };
 new Function('require','module','exports',compile(editorSource))(deps,module,module.exports);
 const props={initial:structuredClone(baseDraft),mode:'edit',photo:baseRow.photo_data,available:25,maintenance:3,onSave:async()=>{},onUploadPhoto(){},onSearchPhoto(){},onRemovePhoto(){},...extra};
 return {props,states,render(){cursor=0;refCursor=0;return module.exports.default(props);},field(label){const row=nodes(this.render()).find(n=>n.type==='label'&&text(n).startsWith(label));assert.ok(row,label);return nodes(row).find(n=>n.type==='input'||n.type==='select');},submit(){return nodes(this.render()).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});}};
}
function handler(name,extra={}){
 let models=structuredClone(extra.models||[model()]);const writes=[],calls=[],alerts=[],activity=[];const states={};
 const getRow=()=>models[0]?.matrix_rows?.[0];let fail=extra.fail;
 const supabase={from(table){
  let operation,payload;const filters=[];const query={
   insert(value){operation='insert';payload=value;return this;},update(value){operation='update';payload=value;return this;},
   eq(key,value){filters.push([key,value]);return this;},select(){return this;},
   async single(){return result();},async maybeSingle(){return result();},
  };
  async function result(){
   const write={table,operation,payload:structuredClone(payload),filters};writes.push(write);
   if(fail?.table===table){const value=fail;fail=null;return value.stale?{data:null,error:null}:{data:null,error:{message:value.message||'write failed'}};}
   if(table==='matrix_models')return{data:operation==='insert'?{id:'created-model',...payload}:{id:filters.find(f=>f[0]==='id')[1]},error:null};
   if(table==='matrix_rows')return{data:operation==='insert'?{id:'created-row',...payload}:{...getRow(),...payload},error:null};
   throw new Error(table);
  }return query;
 },async rpc(name,args){calls.push({name,args});return extra.rpcFailure?{error:{message:'packing failed'}}:{data:{id:args.p_record_id,pcs_per_box:args.p_pcs_per_box},error:null};}};
 const selected=extra.selected===null?null:{model:models[0],row:getRow()};
 const env={...helpers,parsePcsPerBox:packing.parsePcsPerBox,ledCabinetEnvironment,
  selectedCabinetInfo:selected,models,editable:extra.editable??true,canEditInventory:()=>extra.permission??true,
  editorBusy:{current:false},addingModelId:extra.addingModelId??null,subcategoryId:'subcategory',resolvedCategoryId:'category',supabase,
  CABINET_SELECT:'id,model_id,size,cabinet_model,pcs_per_box,qty,available_qty,in_use_qty,in_ksa_qty,maintenance_qty,photo_data,sort_order',
  rowAllocatedQuantity:()=>8,existingMovementQuantity:(row,n)=>Math.max(0,row.in_use_qty+row.in_ksa_qty-n),
  refreshCompanyInventoryTotals:async()=>{states.totalsRefreshed=(states.totalsRefreshed||0)+1;},
  logActivity:async value=>activity.push(value),getReportHref:id=>'/report/'+id,loadModels:async()=>{},resolveCategoryId:async()=> 'category',
  setModels(value){models=typeof value==='function'?value(models):value;},
  setEditPhotos(value){states.photos=typeof value==='function'?value(states.photos||{}):value;},
 };
 const start=file.indexOf('  async function '+name+'('),end=file.indexOf('\n  async function ',start+1);assert.ok(start>0);
 const code=file.slice(start,end);
 for(const setter of new Set(code.match(/\bset[A-Z]\w+/g)||[]))if(!env[setter])env[setter]=value=>{states[setter]=typeof value==='function'?value(states[setter]||0):value;};
 const run=new Function(...Object.keys(env),compile(code)+'\n;return '+name+';')(...Object.values(env));
 return{run,writes,calls,states,activity,models:()=>models};
}

test('model/pitch and Indoor/Outdoor split cleanly; known legacy names survive a no-change Save',()=>{
 for(const [name,env,wanted]of[['Absen - NT P2.6','indoor','NT P2.6'],['Absen - LR 3.9-7.8','outdoor','LR 3.9-7.8'],['Visio-Tek - P1.9 Indoor','indoor','P1.9'],['Absen - PL 2.9 Outdoor','outdoor','PL 2.9']]){
  const fields=helpers.ledModelFields(name);assert.equal(fields.model,wanted);assert.equal(helpers.ledModelNameForSave({...fields,environment:env},{name,environment:env}),name);
 }
 const renamed=helpers.ledModelNameForSave({...baseDraft,model:'NT P2.6',environment:'outdoor'});assert.equal(renamed,'Absen - NT P2.6 Outdoor');assert.equal(ledCabinetEnvironment(model({name:renamed}),baseRow),'outdoor');
});
test('metadata-only patch never includes quantities or maintenance / movement counters',()=>{
 const row=structuredClone(baseRow);const patch=helpers.ledCabinetPatch(row,{...baseDraft,size:'500x1000'},12,'https://photo.test/new',12);
 assert.deepEqual(patch,{size:'500x1000',pcs_per_box:12,photo_data:'https://photo.test/new'});assert.deepEqual(row,baseRow);
 assert.deepEqual(helpers.ledCabinetPatch(row,baseDraft,8,row.photo_data,12),{});
});
test('explicit Total edit retains existing in-use, KSA and maintenance quantities and validates held stock',()=>{
 assert.deepEqual(helpers.ledCabinetPatch(baseRow,{...baseDraft,quantity:'45'},8,baseRow.photo_data,12),{qty:45,available_qty:30});
 assert.throws(()=>helpers.ledCabinetPatch(baseRow,{...baseDraft,quantity:'14'},8,baseRow.photo_data,12),/lower than 15/);
 for(const quantity of ['-1','1.5','','Infinity','2147483648'])assert.throws(()=>helpers.ledWholeQuantity(quantity));
});
test('Edit, Add new and Add cabinet render the same compact labeled form with a single Save',()=>{
 for(const mode of ['edit','create','add-cabinet']){
  const app=ui({mode}),tree=app.render(),labels=nodes(tree).filter(n=>n.type==='label').map(text);
  assert.deepEqual(labels.slice(0,5),['Brand','Model / PH','Size','Indoor / OutdoorSelectIndoorOutdoorBoth','Cabinet type (optional)']);
  assert.equal(nodes(tree).filter(n=>n.type==='form').length,1);assert.equal(nodes(tree).filter(n=>n.props?.type==='submit').length,1);
  assert.equal(nodes(tree).filter(n=>n.type==='details').length,1);assert.ok(!nodes(tree).some(n=>n.type==='input'&&n.props.onBlur));
 }
});
test('typing and leaving a field do not save; Submit sends model, cabinet and exact pieces together',async()=>{
 const saves=[],app=ui({onSave:async(...args)=>saves.push(args)});
 app.field('Brand').props.onChange({target:{value:'Visio-Tek'}});app.field('Model / PH').props.onChange({target:{value:'P1.9'}});
 assert.equal(saves.length,0);await app.submit();assert.equal(saves.length,1);assert.equal(saves[0][0].brand,'Visio-Tek');assert.equal(saves[0][0].model,'P1.9');assert.equal(saves[0][1],baseRow.photo_data);assert.match(text(app.render()),/Saved/);
});
test('invalid packing/decimal quantity/empty size/unknown environment cause no save',async()=>{
 for(const change of [{packing:'1.5'},{quantity:'1.5'},{size:' '},{environment:'unknown'}]){let saves=0;const app=ui({initial:{...baseDraft,...change},onSave:async()=>saves++});await app.submit();assert.equal(saves,0);assert.ok(nodes(app.render()).some(n=>n.props?.role==='alert'));}
});
test('read-only and busy editor cannot submit; double submit cannot duplicate the operation',async()=>{
 let saves=0;await ui({disabled:true,onSave:async()=>saves++}).submit();assert.equal(saves,0);
 let release;const app=ui({onSave:()=>{saves++;return new Promise(r=>{release=r;});}}),first=app.submit();await app.submit();assert.equal(saves,1);release();await first;
});
test('one photo dropdown searches using current brand/model/size and does not save stock',()=>{
 const queries=[],app=ui({onSearchPhoto:q=>queries.push(q)});let tree=app.render();nodes(tree).find(n=>n.props?.['aria-expanded']===false).props.onClick();tree=app.render();nodes(tree).find(n=>n.type==='button'&&text(n)==='Search photo').props.onClick();assert.equal(queries[0],'Absen NT P2.6 500mm X 500mm Straight LED cabinet');
});
test('actual Save updates selected row metadata and shared model identity together without stock writes',async()=>{
 const app=handler('saveCabinet');await app.run({...baseDraft,brand:'Absen Pro',size:'500x1000'},baseRow.photo_data);
 assert.deepEqual(app.writes.map(w=>[w.table,w.payload]),[['matrix_rows',{size:'500x1000'}],['matrix_models',{name:'Absen Pro - NT P2.6 Indoor'}]]);
 assert.equal(app.models()[0].matrix_rows[0].qty,40);assert.equal(app.models()[0].matrix_rows[0].in_ksa_qty,4);assert.equal(app.models()[0].matrix_rows[0].maintenance_qty,3);
});
test('packing uses its established permission-checked RPC inside the same Save',async()=>{
 const app=handler('saveCabinet');await app.run({...baseDraft,packing:'12'},baseRow.photo_data);assert.equal(app.writes.length,0);assert.deepEqual(app.calls,[{name:'hems_set_inventory_packing',args:{p_record_type:'matrix_row',p_record_id:'cabinet-a',p_pcs_per_box:12}}]);assert.equal(app.models()[0].matrix_rows[0].pcs_per_box,12);assert.equal(app.models()[0].matrix_rows[0].qty,40);
});
test('changing only environment persists via the existing model name and updates PH/environment view',async()=>{
 const app=handler('saveCabinet');await app.run({...baseDraft,environment:'outdoor'},baseRow.photo_data);assert.equal(app.writes.length,1);assert.deepEqual(app.writes[0].payload,{name:'Absen - NT P2.6 Outdoor'});assert.equal(ledInventoryView(app.models(),'pitch','outdoor').models.length,1);assert.equal(ledInventoryView(app.models(),'pitch','indoor').models.length,0);
});
test('actual Total Save uses expected stock comparisons and never clears KSA/in-use/maintenance',async()=>{
 const app=handler('saveCabinet');await app.run({...baseDraft,quantity:'45'},baseRow.photo_data);assert.deepEqual(app.writes[0].payload,{qty:45,available_qty:30});assert.equal(app.states.totalsRefreshed,1);assert.deepEqual(app.writes[0].filters,[['id','cabinet-a'],['qty',40],['in_use_qty',8],['in_ksa_qty',4],['maintenance_qty',3]]);
});
test('stale stock aborts before renaming the parent; partial failures report exactly what was saved',async()=>{
 const stale=handler('saveCabinet',{fail:{table:'matrix_rows',stale:true}});await assert.rejects(stale.run({...baseDraft,size:'500x1000',brand:'New Brand'},baseRow.photo_data),/Stock changed/);assert.equal(stale.writes.length,1);
 const partial=handler('saveCabinet',{fail:{table:'matrix_models'}});await assert.rejects(partial.run({...baseDraft,size:'500x1000',brand:'New Brand'},baseRow.photo_data),/Cabinet saved; model details were not saved/);assert.equal(partial.models()[0].matrix_rows[0].size,'500x1000');assert.equal(partial.models()[0].name,'Absen - NT P2.6');
});
test('actual Add new creates model and its first cabinet in one submit with exact pieces/packing/photo',async()=>{
 const app=handler('addCabinet',{models:[],selected:null});await app.run(baseDraft,'https://photo.test/new');assert.equal(app.writes.length,2);assert.equal(app.writes[0].table,'matrix_models');assert.equal(app.writes[0].payload.name,'Absen - NT P2.6 Indoor');assert.deepEqual(app.writes[1].payload,{model_id:'created-model',size:baseDraft.size,cabinet_model:'Straight',pcs_per_box:8,qty:40,available_qty:40,in_use_qty:0,maintenance_qty:0,in_ksa_qty:0,photo_data:'https://photo.test/new',sort_order:0});assert.equal(app.states.setSelectedRowId,'created-row');
});
test('adding a size reuses the existing confirmed legacy model and leaves its stock/description untouched',async()=>{
 const before=model(),app=handler('addCabinet',{models:[before]});await app.run({...baseDraft,size:'500x1000'},null);assert.equal(app.writes.length,1);assert.equal(app.writes[0].table,'matrix_rows');assert.equal(app.writes[0].payload.model_id,'model-a');assert.deepEqual(app.models()[0].matrix_rows[0],before.matrix_rows[0]);assert.equal(app.models()[0].description,before.description);assert.equal(app.models()[0].matrix_rows.length,2);
});
test('existing cabinet cannot duplicate or silently increase stock, and invalid packing makes no insert',async()=>{
 const app=handler('addCabinet');await assert.rejects(app.run(baseDraft,null),/already exists/);assert.equal(app.writes.length,0);
 const invalid=handler('addCabinet',{models:[],selected:null});await assert.rejects(invalid.run({...baseDraft,packing:'0'},null),/whole number/);assert.equal(invalid.writes.length,0);
});
test('failed first cabinet retains its created model so retry never needs a second model insert',async()=>{
 const app=handler('addCabinet',{models:[],selected:null,fail:{table:'matrix_rows'}});await assert.rejects(app.run(baseDraft,null),/Model created; cabinet was not added/);assert.equal(app.models()[0].name,'Absen - NT P2.6 Indoor');assert.equal(app.models()[0].matrix_rows.length,0);assert.equal(app.writes.filter(w=>w.table==='matrix_models').length,1);
});
test('new/edit handlers both enforce current inventory edit permission before writing',async()=>{
 for(const name of ['addCabinet','saveCabinet'])for(const extra of [{editable:false},{permission:false}]){const app=handler(name,extra);await assert.rejects(app.run(baseDraft,null),/permission/);assert.equal(app.writes.length,0);assert.equal(app.calls.length,0);}
});
test('there is one cabinet editor entry, no separate model menu or hidden duplicate forms',()=>{
 assert.ok(!file.includes('data-led-model-select'));assert.ok(!file.includes('selectedModelPanel'));assert.ok(!file.includes('className="hidden">{selectedCabinetPanel}'));
 assert.ok(file.includes('desktopTools && sidebarTarget'));assert.ok(file.includes('!desktopTools && selectedCabinetInfo'));assert.equal((file.match(/<LedCabinetEditor/g)||[]).length,2);
});
