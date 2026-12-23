const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript');
const file=path.join(__dirname,'../components/ItemSerializationSwitch.tsx');
function setup({confirmed=true,offline=false,failure=null,disabled=false,serialized=true}={}){
 const calls=[],confirmations=[],slots=[];let cursor=0,saved=0,invalidated=0;
 const react={useRef(value){const n=cursor++;return slots[n]??=( {current:value} );},useState(value){const n=cursor++;if(!(n in slots))slots[n]=value;return[slots[n],next=>{slots[n]=typeof next==='function'?next(slots[n]):next;}];}};
 const jsx=(type,props)=>({type,props});
 const imports={'@/lib/authStore':{isAdmin:()=>true},react,'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/supabase/client':{createClient:()=>({rpc:async(name,args)=>{calls.push({name,args});return{error:failure};}})},
   '@/lib/offline':{isOffline:()=>offline},'@/lib/itemSerialization':{serializationChanged:()=>invalidated++}};
 const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,
   {exports:module.exports,require:name=>{if(!(name in imports))throw new Error('Unexpected import '+name);return imports[name];},window:{confirm:question=>{confirmations.push(question);return confirmed;}}});
 const item={id:'model-1',name:'Old PAR',serialized};
 const render=()=>{cursor=0;return module.exports.default({item,disabled,onChanged:async()=>{saved++;}});};
 const control=()=>render().props.children[0];
 return{calls,confirmations,render,control,exports:module.exports,get saved(){return saved},get invalidated(){return invalidated}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('cancel on the actual Tools switch never calls Supabase or changes the controlled switch',async()=>{
 const app=setup({confirmed:false});app.control().props.onChange(false);await tick();
 assert.equal(app.calls.length,0);assert.equal(app.saved,0);assert.equal(app.control().props.checked,true);
 assert.match(app.confirmations[0],/permanently deleted/);
});
test('confirm converts the exact item once and refreshes caches only after a successful RPC',async()=>{
 const app=setup();const action=app.control().props.onChange;action(false);action(false);await tick();
 assert.equal(app.calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(app.calls[0])),{name:'hems_set_item_serialized',args:{p_record_id:'model-1',p_serialized:false,p_confirm_delete:true}});
 assert.equal(app.saved,1);assert.equal(app.invalidated,1);
});
test('offline and disabled Tools cannot trigger conversion',async()=>{
 for(const options of [{offline:true},{disabled:true}]){
  const app=setup(options);app.control().props.onChange(false);await tick();assert.equal(app.calls.length,0);assert.equal(app.confirmations.length,0);
 }
});
test('a server refusal keeps the switch Serialized and displays the exact reason',async()=>{
 const app=setup({failure:{message:'This item is linked to open list EV-TEST'}});app.control().props.onChange(false);await tick();
 assert.equal(app.saved,0);assert.equal(app.invalidated,0);assert.equal(app.control().props.checked,true);
 const tree=app.render();assert.equal(tree.props.children[2].props.role,'alert');assert.match(tree.props.children[2].props.children,/EV-TEST/);
});
test('turning Serialized back on explicitly warns that deleted serial/report data is not restored',async()=>{
 const app=setup({serialized:false});app.control().props.onChange(true);await tick();
 assert.match(app.confirmations[0],/cannot be restored/);assert.equal(app.calls[0].args.p_serialized,true);assert.equal(app.calls[0].args.p_confirm_delete,false);
});
test('Add Items switch has accessible role and controlled on/off value',()=>{
 const app=setup();let chosen;const tree=app.exports.SerializedSwitch({checked:false,onChange:value=>{chosen=value;}});
 const button=tree.props.children[0].props.children[1];assert.equal(button.props.role,'switch');assert.equal(button.props['aria-checked'],false);button.props.onClick();assert.equal(chosen,true);
});
