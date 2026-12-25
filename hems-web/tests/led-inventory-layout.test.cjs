const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../components/SubcategoryClientLedScreen.tsx'),'utf8');
const rowSource=source.slice(source.indexOf('function LedCabinetInventoryItem('));
function compile(s){
 if(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES)return require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright/lib/transform/babelBundle.js').babelTransform(s,'LedRow.tsx',false,[],[]).code;
 const ts=require('typescript');return ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
}
function helper(name){const start=source.indexOf('function '+name+'('),end=source.indexOf('\nfunction ',start+1);return stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});}
const pure=new Function(['clampQty','rowAvailableFromTotal','existingMovementQuantity','movementAllocationQuantity','parseCabinetArea','toSqm','formatSqm'].map(helper).join('\n')+';return {clampQty,rowAvailableFromTotal,existingMovementQuantity,movementAllocationQuantity,toSqm,formatSqm};')();
const jsx=(type,props)=>({type,props});
function render(extra={},reserved=0,layout='desktop'){
 const props={row:{id:'cabinet',size:'500mm X 500mm',cabinet_model:'Standard',qty:40,in_use_qty:8,in_ksa_qty:4,maintenance_qty:2},brand:'Absen',modelName:'NT2.6',searchName:'Absen NT2.6',editable:true,selected:false,onSelect:()=>{},reportHref:'/report/cabinet',allocations:[{listId:'event',quantity:8,listType:'local_event',status:'active',label:'Event'}],activeDraftList:null,onAddToList:()=>{},...extra};
 const env={document:{documentElement:{dataset:{hemsLayout:layout}}},...pure,PhotoBox:'PhotoBox',Link:'Link',InventoryStockCard:'div',InventoryQuantitySummary:'InventoryQuantitySummary',ReservedForStock:'ReservedForStock',usePendingReservations:()=>({index:{quantity:()=>reserved,available:(_type,_id,fallback)=>fallback}})};
 const fn=new Function('require',...Object.keys(env),compile(rowSource)+'\n;return LedCabinetInventoryItem;')(name=>{assert.equal(name,'react/jsx-runtime');return{jsx,jsxs:jsx};},...Object.values(env));return fn(props);
}
function nodes(v){if(!v||typeof v!=='object')return[];return[v,...[v.props?.children].flat(Infinity).flatMap(nodes)];}
function text(v){if(v==null||typeof v==='boolean')return'';if(typeof v!=='object')return String(v);return[v.props?.children].flat(Infinity).map(text).join('');}
test('one responsive cabinet view replaces spreadsheet headers and duplicate mobile/desktop views',()=>{
 const group=source.slice(source.indexOf('function LedModelCard('),source.indexOf('function SortableCabinetRow('));
 assert.ok(!group.includes('Cabinet Model</div>'));assert.ok(!group.includes('modelMovementMap'));assert.equal((group.match(/<LedCabinetInventoryItem /g)||[]).length,1);assert.ok(group.includes('onRowsReorder'));assert.ok(!group.includes('data-hems-block-header'));assert.ok(!group.includes('<h2'));assert.ok(group.includes('className="relative min-w-0"'));
});
test('brand/model use exactly the Lighting Fixture typography; only brand is bold',()=>{const v=render(),name=nodes(v).find(n=>n.type==='div'&&text(n)==='Absen NT2.6');assert.equal(name.props.className,'block break-words text-[10px] text-gray-900 hems-wide:text-[11px]');assert.equal(name.props.children[0].props.className,'font-bold');assert.equal(name.props.children[1].props.className,undefined);});
test('LED uses the same under-name stock summary as Lighting, with sqm and unchanged calculations',()=>{const v=render({},6),summary=nodes(v).find(n=>n.type==='InventoryQuantitySummary');assert.equal(summary.props.total,10);assert.equal(summary.props.available,5);assert.equal(summary.props.maintenance,0.5);assert.equal(summary.props.inKsa,1);assert.equal(summary.props.unit,'sqm');assert.equal(summary.props.search,'Absen NT2.6');assert.ok(text(v).includes('2 sqm · Event'));const src=rowSource;assert.ok(src.indexOf('<InventoryQuantitySummary')>src.indexOf('row.cabinet_model,row.size'));assert.ok(!src.includes('variant="led"'));});
test('zero maintenance and movement chips are hidden; report still uses its original route',()=>{const v=render({row:{id:'cabinet',size:'500x1000',qty:10,in_use_qty:0,in_ksa_qty:0,maintenance_qty:0},allocations:[]});assert.ok(!text(v).includes('Maintenance'));assert.ok(!text(v).includes('Existing movement'));assert.ok(nodes(v).filter(n=>n.type==='Link').every(n=>n.props.href==='/report/cabinet'));});
test('active-list and repair links remain valid and quantities convert using cabinet size',()=>{const v=render({allocations:[{listId:'repair',quantity:2,listType:'maintenance',status:'active',label:'Procom'}]});const link=nodes(v).find(n=>n.props?.href==='/inventory/lists/repair');assert.equal(text(link),'0.50 sqm · Procom');});
test('draft + calls existing picker, hides tools, and is absent without a selected list',()=>{let added=0;const v=render({activeDraftList:{reference:'EV-TEST'},onAddToList:()=>added++});const button=nodes(v).find(n=>n.props?.['data-hems-mobile-add']);button.props.onClick();assert.equal(added,1);assert.ok(!nodes(v).some(n=>n.props?.['aria-label']?.startsWith('Open ')));assert.ok(!nodes(render()).some(n=>n.props?.['data-hems-mobile-add']));});
test('tools retain row selection and respect view-only permissions',()=>{let selected=0;const v=render({onSelect:()=>selected++});nodes(v).find(n=>n.props?.['aria-label']?.startsWith('Open ')).props.onClick();assert.equal(selected,1);assert.ok(!nodes(render({editable:false})).some(n=>n.props?.['aria-label']?.startsWith('Open ')));});
test('desktop body click selects cabinet; interactive controls and phone body never select',()=>{
 let selected=0,stopped=0;const props={onSelect:()=>selected++};const click=interactive=>({target:{closest:()=>interactive},stopPropagation:()=>stopped++});
 render(props).props.onClick(click(null));assert.equal(selected,1);assert.equal(stopped,1);
 render(props).props.onClick(click({}));render(props,0,'compact').props.onClick(click(null));render({...props,editable:false}).props.onClick(click(null));render({...props,activeDraftList:{reference:'EV'}}).props.onClick(click(null));assert.equal(selected,1);
});
test('only Report links to report; one cabinet Tools action and keyboard selection work on every layout',()=>{
 let selected=0;const v=render({onSelect:()=>selected++});assert.equal(nodes(v).filter(n=>n.props?.href==='/report/cabinet').length,1);
 assert.equal(nodes(v).filter(n=>n.props?.['aria-label']?.startsWith('Open ')).length,1);
 const target={};v.props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){},stopPropagation(){}});assert.equal(selected,1);
});

function controls(){
 const pointer=()=>{pointer.calls++;};pointer.calls=0;
 const code=source.slice(source.indexOf('function SortableLedModel('),source.indexOf('function SortableCabinetRow('));
 const sortRows=new Function(helper('sortRows')+';return sortRows;')();
 const env={useCompanyInventoryTotals:()=>undefined,useSortable:()=>({attributes:{role:'button'},listeners:{onPointerDown:pointer},setNodeRef(){},transform:null,transition:undefined,isDragging:false}),CSS:{Transform:{toString:()=>undefined}},sortRows,
  useSensors:(...values)=>values,useSensor:()=>({}),PointerSensor:'pointer',closestCenter:'closest',verticalListSortingStrategy:'vertical',DndContext:'DndContext',SortableContext:'SortableContext',InventoryStockCard:'Stock',SortableCabinetRow:'CabinetSortable',LedCabinetInventoryItem:'Cabinet',document:{documentElement:{dataset:{hemsLayout:'desktop'}}}};
 const output=new Function('require',...Object.keys(env),compile(code)+'\n;return {SortableLedModel,LedModelCard};')(name=>{assert.equal(name,'react/jsx-runtime');return{jsx,jsxs:jsx};},...Object.values(env));return{...output,pointer};
}
test('model drag handle keeps dnd-kit listeners after removing the model frame',()=>{const a=controls(),tree=a.SortableLedModel({id:'model',disabled:false,children:'cabinets'}),handle=nodes(tree).find(n=>n.props?.['aria-label']==='Drag to reorder LED model');assert.ok(handle);assert.equal(typeof tree.props.ref,'function');handle.props.onPointerDown({});assert.equal(a.pointer.calls,1);assert.ok(!nodes(a.SortableLedModel({id:'model',disabled:true,children:'cabinets'})).some(n=>n.props?.['aria-label']==='Drag to reorder LED model'));});
test('frameless model retains cabinets, descriptions and drag without a second model tools menu',()=>{const a=controls();let selected=0,reordered=[];
 const tree=a.LedModelCard({model:{id:'model',name:'Absen - NT2.6',description:'Model detail',matrix_rows:[{id:'a',sort_order:0},{id:'b',sort_order:1}]},brand:'Absen',modelName:'NT2.6',editable:true,reorderable:true,selectedModel:false,onSelectModel:()=>selected++,selectedRowId:null,onSelectRow(){},onRowsReorder:(...args)=>{reordered=args;return Promise.resolve();},getReportHref:id=>'/report/'+id,allocationsByRow:{},activeDraftList:null,onAddToList(){}});
 assert.ok(!nodes(tree).some(n=>n.type==='h2'));assert.ok(!tree.props.className.includes('border'));
 const rows=nodes(tree).filter(n=>n.type==='Cabinet');assert.equal(rows.length,2);assert.equal(rows[0].props.brand,'Absen');assert.equal(rows[1].props.modelName,'NT2.6');assert.equal(rows[0].props.description,'Model detail');
 assert.ok(!nodes(tree).some(n=>n.props?.['data-led-model-select']));assert.equal(selected,0);
 nodes(tree).find(n=>n.type==='DndContext').props.onDragEnd({active:{id:'a'},over:{id:'b'}});assert.deepEqual(reordered,['model','a','b']);
});
test('model reordering still persists sort_order for the complete model group',async()=>{
 const code=source.slice(source.indexOf('  async function reorderModels('),source.indexOf('  async function deleteModel('));const models=[{id:'a'},{id:'b'},{id:'c'}],writes=[];let displayed;
 const env={reorderable:true,editable:true,models,setModels:value=>{displayed=value;},arrayMove:require('@dnd-kit/sortable').arrayMove,supabase:{from(table){assert.equal(table,'matrix_models');return{update(value){return{eq(_key,id){writes.push({id,...value});return Promise.resolve({error:null});}};}};}},logActivity:async()=>{},pathname:'/inventory/led-screen/led-screen',alert:()=>assert.fail('Unexpected order error')};
 const reorder=new Function(...Object.keys(env),compile(code)+'\n;return reorderModels;')(...Object.values(env));await reorder('a','c');assert.deepEqual(displayed.map(m=>m.id),['b','c','a']);assert.deepEqual(writes,[{id:'b',sort_order:0},{id:'c',sort_order:1},{id:'a',sort_order:2}]);
});
