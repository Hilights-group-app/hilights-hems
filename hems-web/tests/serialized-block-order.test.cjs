const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const file=path.resolve(__dirname,'../components/SubcategoryClientSerialized.tsx');
const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function locate(predicate){let found;function visit(node){if(!found&&predicate(node))found=node;ts.forEachChild(node,visit);}visit(source);assert.ok(found);return found.getText(source);}
function fn(name){return locate(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);}
function compile(code,context={}){
 const exports={};const jsx=(type,props)=>({type,props});
 vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,
   {exports,require:name=>name==='react/jsx-runtime'?{jsx,jsxs:jsx}:assert.fail(name),...context});return exports;
}
const plain=value=>JSON.parse(JSON.stringify(value));
const grouping=compile([fn('splitBrandModel'),fn('sortItemsByBrand'),fn('groupItemsByBlock'),'export {groupItemsByBlock};'].join('\n'));
test('Serialized groups follow saved block order while serial and quantity-only items stay intact',()=>{
 const items=[{id:'a',name:'Ayrton - B10',fixture_type:'Lights',serialized:true},
  {id:'b',name:'Ayrton - B2',fixture_type:'Lights',serialized:false},
  {id:'c',name:'Console',fixture_type:'Control'}, {id:'d',name:'Extra',fixture_type:'New'}, {id:'e',name:'Loose'}];
 const groups=grouping.groupItemsByBlock(items,['Control','Deleted','Lights']);
 assert.deepEqual(plain(groups.map(group=>group.block)),['Control','Lights','New','Unassigned']);
 assert.deepEqual(plain(groups[1].items.map(item=>item.id)),['b','a']);
 assert.equal(groups.flatMap(group=>group.items).length,items.length);
 assert.equal(items[0].id,'a');
});
const move=compile(fs.readFileSync(path.resolve(__dirname,'../lib/projectorBlockOrder.ts'),'utf8')).moveProjectorBlock;
test('actual drop save preserves item order, excludes missing blocks and rechecks current role',()=>{
 const writes=[];let permission=true,cleared=0;
 const exports=compile(fn('saveBlockMove')+'\nexport {saveBlockMove};',{
  canDragBlocks:true,canReorderInventory:()=>permission,blockGroups:[{block:'A'},{block:'B'},{block:'C'}],
  moveBlock:move,itemOrderByBlock:{A:['serial-1','qty-1']},saveManualOrder:(...args)=>writes.push(plain(args)),clearBlockDrag:()=>cleared++,
 });
 exports.saveBlockMove('C','A','before');
 assert.deepEqual(writes,[[['C','A','B'],{A:['serial-1','qty-1']}]]);
 exports.saveBlockMove('C','Missing','after');assert.equal(writes.length,1);
 permission=false;exports.saveBlockMove('A','C','after');assert.equal(writes.length,1);
 assert.equal(cleared,2);
});
const blockJsx=locate(node=>ts.isJsxElement(node)&&node.openingElement.attributes.properties.some(attr=>ts.isJsxAttribute(attr)&&attr.name.getText(source)==='data-serialized-block'));
function block(enabled=true,permission=true,sourceBlock='A'){
 const calls=[];let drop=null;const ref={current:sourceBlock};
 const exports=compile('export function renderBlock(){return ('+blockJsx+');}',{
  group:{block:'B',items:[]},blockGroups:[{block:'A'},{block:'B'},{block:'C'}],canDragBlocks:enabled,
  blockDragRef:ref,dragBlock:null,dropBlock:null,setDropBlock:value=>{drop=typeof value==='function'?value(drop):value;},
  saveBlockMove:(...args)=>calls.push(args),renderItemRow:()=>null,canReorderInventory:()=>permission,
  setDragBlock:()=>{},clearBlockDrag:()=>{ref.current=null;},GripVertical:()=>null,
 });
 const tree=exports.renderBlock();
 const header=tree.props.children.find(child=>child?.props?.['data-hems-block-header']);
 return {tree,grip:header.props.children.find(child=>child?.type==='button'),ref,calls,get drop(){return drop;}};
}
function event(y){return {clientY:y,currentTarget:{getBoundingClientRect:()=>({top:100,height:200})},
 dataTransfer:{setData(){}},preventDefault(){this.prevented=true;},stopPropagation(){}};}
test('Serialized block gestures show before/after placement and save the selected destination',()=>{
 const app=block();const top=event(130),bottom=event(260);
 app.tree.props.onDragOver(top);assert.equal(top.prevented,true);assert.deepEqual(plain(app.drop),{block:'B',position:'before'});
 app.tree.props.onDragOver(bottom);assert.deepEqual(plain(app.drop),{block:'B',position:'after'});
 app.tree.props.onDrop(bottom);assert.deepEqual(app.calls,[['A','B','after']]);
 app.grip.props.onDragEnd();assert.equal(app.ref.current,null);
});
test('non-reorderable users have no drag grip and foreign drops are ignored',()=>{
 const viewer=block(false);assert.equal(viewer.grip,undefined);viewer.tree.props.onDrop(event(130));assert.equal(viewer.calls.length,0);
 const foreign=block(true,true,null);foreign.tree.props.onDrop(event(130));assert.equal(foreign.calls.length,0);
 const revoked=block(true,false);const start=event(130);revoked.grip.props.onDragStart(start);assert.equal(start.prevented,true);
});
test('block keyboard arrows move one position without hijacking other keys',()=>{
 const app=block();const up={...event(0),key:'ArrowUp'},down={...event(0),key:'ArrowDown'};
 app.grip.props.onKeyDown(up);app.grip.props.onKeyDown(down);app.grip.props.onKeyDown({...event(0),key:'Tab'});
 assert.deepEqual(app.calls,[['B','A','before'],['B','C','after']]);
});
