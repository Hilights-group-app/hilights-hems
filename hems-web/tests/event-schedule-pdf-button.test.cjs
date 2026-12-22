const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const schedule=require('../lib/eventSchedule.ts');
const tick=()=>new Promise(setImmediate);
function nodes(tree,predicate){const out=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(predicate(node))out.push(node);visit(node.props?.children);}visit(tree);return out;}
function harness(options={}){
 const hooks=[],pending=[],saved=[],calls=[],dom=new Map(),listeners=new Map();let cursor=0,owner='owner',offline=false;
 const props={entries:[],month:'2026-12',type:'local_event',owner:'owner',updatedAt:1,disabled:false,...options.props};
 const document={activeElement:null,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}};
 const react={
  useId:()=> 'pdf-menu',
  useState(initial){const i=cursor++;if(!hooks[i])hooks[i]={value:initial};return[hooks[i].value,value=>{hooks[i].value=typeof value==='function'?value(hooks[i].value):value;}];},
  useRef(initial){const i=cursor++;if(!hooks[i])hooks[i]={current:initial};return hooks[i];},
  useEffect(fn,deps){const i=cursor++,old=hooks[i];if(!old||deps.some((v,at)=>v!==old.deps[at])){hooks[i]={deps,cleanup:old?.cleanup};pending.push(()=>{old?.cleanup?.();hooks[i].cleanup=fn();});}},
 };
 const jsx=(type,props)=>({type,props}),exports={};
 const imports={'@/lib/branchScope':{workspaceBranch:()=>options.branch||'dubai'},react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),
  '@/lib/eventSchedule':schedule,'@/lib/authStore':{getUserId:()=>owner},'@/lib/offline':{isOffline:()=>offline},
  './EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})},
  '@/lib/eventSchedulePdf':{makeEventSchedulePdf:async(input,signal)=>{calls.push({input,signal});if(options.wait)await options.wait;return{pdf:{save:name=>saved.push(name)},fileName:'calendar.pdf',summarized:Boolean(options.summarized)};}},
 };
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../components/EventSchedulePdfButton.tsx'),'utf8'),{compilerOptions:{module:1,jsx:4,target:9}}).outputText,
  {exports,require:name=>imports[name]??assert.fail(name),document,AbortController,setTimeout,clearTimeout,Date});
 function bind(tree,parent=null,at='root'){
  if(Array.isArray(tree))return tree.flatMap((n,i)=>bind(n,parent,at+'.'+i));
  if(!tree||typeof tree!=='object')return [];
  const key=tree.props?.['data-pdf-period']||tree.props?.['data-pdf-type']||tree.props?.['aria-label']||tree.props?.id||at;
  let element=dom.get(key);
  if(!element){element={focus(){document.activeElement=this;},contains(target){for(let p=target;p;p=p.parent)if(p===this)return true;return false;},querySelectorAll(){return this.children.flatMap(child=>[...(child.type==='button'?[child]:[]),...child.querySelectorAll()]);},querySelector(selector){const match=selector.match(/\[([^=]+)="([^"]+)"\]/);return this.querySelectorAll().find(child=>child.props[match[1]]===match[2]);}};dom.set(key,element);}
  Object.assign(element,{parent,type:tree.type,props:tree.props});
  if(tree.props?.ref)tree.props.ref.current=element;
  element.children=bind(tree.props?.children,element,at+'.children');
  return [element];
 }
 const app={
  props,calls,saved,document,
  render(){cursor=0;const tree=exports.default(props);bind(tree);while(pending.length)pending.shift()();return tree;},
  trigger(){return nodes(app.render(),n=>n.props?.['aria-label']==='Save Event Schedule PDF')[0];},
  click(){app.trigger().props.onClick();},
  option(type){return nodes(app.render(),n=>n.props?.['data-pdf-type']===type)[0];},
  period(value){nodes(app.render(),n=>n.props?.['data-pdf-period']===value)[0]?.props.onClick();},
  choose(type){app.option(type)?.props.onClick();},
  export(type='all',period='season'){if(!app.trigger().props['aria-expanded'])app.click();app.period(period);app.choose(type);},
  key(key){const tree=app.render();tree.props.onKeyDown({key,preventDefault(){},stopPropagation(){}});},
  outside(){listeners.get('pointerdown')?.({target:{}});},
  owner(value){owner=value;},offline(value){offline=value;},
  unmount(){for(const hook of hooks)hook?.cleanup?.();},
 };
 return app;
}

test('Save PDF combines either period with any type independently of the calendar filter',async()=>{
 for(const view of ['local_event','dry_hire','all'])for(const chosen of ['local_event','dry_hire','all'])for(const period of ['season','upcoming']){
  const entries=[{id:'local'},{id:'hire'}],app=harness({props:{type:view,entries}});
  assert.equal(app.trigger().props['aria-expanded'],false);app.click();
  assert.deepEqual(nodes(app.render(),n=>n.props?.role==='menuitem').map(n=>n.props['data-pdf-type']),['local_event','dry_hire','all']);
  assert.deepEqual(nodes(app.render(),n=>n.props?.role==='menuitemradio').map(n=>n.props['data-pdf-period']),['season','upcoming']);
  assert.equal(nodes(app.render(),n=>n.props?.['data-pdf-period']==='season')[0].props['aria-checked'],true);
  app.period(period);assert.equal(app.calls.length,0);assert.equal(app.trigger().props['aria-expanded'],true);
  app.choose(chosen);await tick();
  assert.equal(app.calls[0].input.month,'2026-12');assert.equal(app.calls[0].input.type,chosen);
  assert.equal(app.calls[0].input.period,period);
  assert.equal(app.calls[0].input.entries,entries,'export gets the complete season snapshot');
  assert.deepEqual(app.saved,['calendar.pdf']);assert.equal(app.trigger().props['aria-expanded'],false);app.unmount();
 }
});
test('an export is single-flight and restores the button loading state',async()=>{
 let resolve;const app=harness({wait:new Promise(done=>resolve=done)});app.click();const choice=app.option('all');
 choice.props.onClick();choice.props.onClick();await tick();assert.equal(app.calls.length,1);assert.equal(app.trigger().props['aria-busy'],true);
 resolve();await tick();assert.deepEqual(app.saved,['calendar.pdf']);assert.equal(app.trigger().props['aria-busy'],false);app.unmount();
});
test('the PDF menu supports arrows, Home/End, Escape, focus return and outside dismissal',()=>{
 const app=harness();app.key('ArrowDown');app.render();assert.equal(app.document.activeElement.props['data-pdf-period'],'season');
 app.key('ArrowDown');assert.equal(app.document.activeElement.props['data-pdf-period'],'upcoming');
 app.key('ArrowDown');assert.equal(app.document.activeElement.props['data-pdf-type'],'local_event');
 app.key('ArrowDown');assert.equal(app.document.activeElement.props['data-pdf-type'],'dry_hire');
 app.key('End');assert.equal(app.document.activeElement.props['data-pdf-type'],'all');
 app.key('ArrowDown');assert.equal(app.document.activeElement.props['data-pdf-period'],'season');
 app.key('Home');assert.equal(app.document.activeElement.props['data-pdf-period'],'season');
 app.key('Escape');assert.equal(app.trigger().props['aria-expanded'],false);assert.equal(app.document.activeElement.props['aria-label'],'Save Event Schedule PDF');
 app.click();app.render();app.outside();assert.equal(app.trigger().props['aria-expanded'],false);
 app.click();let tree=app.render();tree.props.onBlur({currentTarget:tree.props.ref.current,relatedTarget:{}});
 assert.equal(app.trigger().props['aria-expanded'],false);app.unmount();
});
test('disabled, signed-out and offline exports perform no PDF or branding reads',async()=>{
 for(const mode of ['disabled','owner','offline']){
  const app=harness();if(mode==='disabled')app.props.disabled=true;if(mode==='owner')app.owner('');if(mode==='offline')app.offline(true);
  app.export();await tick();assert.equal(app.calls.length,0);assert.equal(app.saved.length,0);app.unmount();
 }
});
test('changing season/filter/user or unmounting cancels a pending export without saving stale data',async()=>{
 for(const mode of ['month','type','owner','unmount']){
  let resolve;const wait=new Promise(done=>resolve=done),app=harness({wait});app.export();await tick();assert.equal(app.calls.length,1);
  if(mode==='month')app.props.month='2027-09';if(mode==='type')app.props.type='dry_hire';if(mode==='owner'){app.props.owner='new-owner';app.owner('new-owner');}
  if(mode==='unmount')app.unmount();else app.render();
  assert.equal(app.calls[0].signal.aborted,true);resolve();await tick();assert.equal(app.saved.length,0);app.unmount();
 }
});
test('season export reports the completed season PDF without a legacy +more warning',async()=>{
 const app=harness({summarized:true});app.export();await tick();const status=nodes(app.render(),n=>n.props?.role==='status')[0];
 assert.ok(status);assert.ok(JSON.stringify(status).includes('Season PDF saved.'));app.unmount();
});
test('KSA calendar export carries branch identity into the PDF builder',async()=>{
 const app=harness({branch:'ksa'});app.export('dry_hire','upcoming');await tick();assert.equal(app.calls[0].input.branch,'ksa');assert.equal(app.calls[0].input.period,'upcoming');app.unmount();
});
