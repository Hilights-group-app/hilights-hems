const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
function compile(code,context={},imports={}) {
  const module={exports:{}};
  vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,
    {exports:module.exports,require:name=>imports[name]||assert.fail('Unexpected import '+name),...context});
  return module.exports;
}
const plain=value=>JSON.parse(JSON.stringify(value));
const order=compile(fs.readFileSync(path.join(root,'lib/projectorBlockOrder.ts'),'utf8'));
test('saved block order survives new/removed blocks; item sorting remains alphabetical',()=>{
  const items=[{id:'a',name:'Barco Z',fixture_type:'Large'}, {id:'b',name:'Barco A',fixture_type:'Large'},
    {id:'c',name:'Epson',fixture_type:'Small'},{id:'d',name:'New',fixture_type:'Medium'}];
  const result=order.groupProjectors(items,['Small','Deleted','Large']);
  assert.deepEqual(plain(result.map(group=>group.block)),['Small','Large','Medium']);
  assert.deepEqual(plain(result[1].items.map(item=>item.id)),['b','a']);
  assert.equal(items[0].id,'a');
});
test('drop before/after works in both directions, handles boundaries and rejects foreign blocks',()=>{
  const list=['A','B','C'];
  assert.deepEqual(plain(order.moveProjectorBlock(list,'A','C','after')),['B','C','A']);
  assert.deepEqual(plain(order.moveProjectorBlock(list,'C','A','before')),['C','A','B']);
  assert.deepEqual(plain(order.moveProjectorBlock(list,'A','B','before')),list);
  assert.deepEqual(plain(order.moveProjectorBlock(list,'Foreign','B','after')),list);
  assert.deepEqual(plain(order.moveProjectorBlock(list,'B','B','after')),list);
});
const source=fs.readFileSync(path.join(root,'components/SubcategoryClientProjectors.tsx'),'utf8');
function row(layout='desktop') {
  let selections=0;const visits=[];
  const jsx=(type,props)=>({type,props}), stub=()=>null;
  const exports=compile(source.slice(source.indexOf('function ProjectorItemRow('))+'\nexport {ProjectorItemRow};',{
    getAppLayout:()=>layout,useRouter:()=>({push:href=>visits.push(href)}),InventoryStockCard:stub,
    ProjectorPhoto:stub,InventoryQuantitySummary:stub,MaintenanceRepairBadge:stub,ReservedForStock:stub,
    EquipmentListAddUnitsAction:stub,Link:stub,
  },{'react/jsx-runtime':{jsx,jsxs:jsx}});
  const tree=exports.ProjectorItemRow({item:{id:'test',name:'Barco',subcategory_id:'sub'},stats:{total:1,available:1},
    category:'video',subcategory:'projectors',editable:true,isLast:true,selected:false,mobileMenuOpen:false,
    onSelect:()=>selections++,onToggleMobileMenu:stub,onDelete:stub});
  return {tree:tree.props.children,visits,get selections(){return selections;}};
}
function find(node,predicate){if(!node||typeof node!=='object')return; if(predicate(node))return node;
  for(const child of [node.props?.children].flat(Infinity)){const found=find(child,predicate);if(found)return found;}}
test('blank space on the actual projector row selects it, while controls keep their action',()=>{
  const app=row();app.tree.props.onClick({target:{closest:()=>null}});assert.equal(app.selections,1);
  for(const control of ['button','a','input','select','textarea','role-link','role-button'])
    app.tree.props.onClick({target:{closest:()=>({control})}});
  assert.equal(app.selections,1);
  app.tree.props.onClick({defaultPrevented:true,target:{closest:()=>null}});assert.equal(app.selections,1);
  const button=find(app.tree,node=>node.type==='button'&&node.props.className?.includes('text-left group'));
  assert.ok(button.props.className.includes('w-full'));button.props.onClick();
  app.tree.props.onClick({target:{closest:()=>button}});assert.equal(app.selections,2);
});
test('compact projector row still opens the report instead of desktop selection',()=>{
  const app=row('compact');app.tree.props.onClick({target:{closest:()=>null}});
  assert.equal(app.selections,0);assert.deepEqual(app.visits,['/inventory/video/projectors/test']);
});
test('shared order sync persists drops across reloads and keeps pending writes in order',async()=>{
  const {createMatrixOrderSync}=compile(fs.readFileSync(path.join(root,'lib/useMatrixManualOrder.ts'),'utf8'),{},
    {react:{},'@/lib/supabase/client':{},'@/lib/branchScope':{}});
  let saved=null,seen=null;const errors=[];
  const io={read:async()=>saved,seed:async()=>{},write:async value=>{saved=plain(value);},onChange:value=>{seen=value;},onReady(){},onError:message=>errors.push(message)};
  const first=createMatrixOrderSync(io);await first.refresh();
  await Promise.all([first.save({blockOrder:['C','A','B'],itemOrderByBlock:{C:['fixture']}}),first.save({blockOrder:['B','C','A'],itemOrderByBlock:{C:['fixture']}})]);
  first.dispose();const reloaded=createMatrixOrderSync(io);await reloaded.refresh();
  assert.deepEqual(plain(seen),{blockOrder:['B','C','A'],itemOrderByBlock:{C:['fixture']}});
  assert.equal(errors.at(-1),'');reloaded.dispose();
});
