const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const tick=()=>new Promise(setImmediate);
function nodes(tree,predicate){const out=[];function visit(node){if(Array.isArray(node))return node.forEach(visit);if(!node||typeof node!=='object')return;if(predicate(node))out.push(node);visit(node.props?.children);}visit(tree);return out;}
function harness(options={}){
 const hooks=[],pending=[],saved=[],calls=[];let cursor=0,owner='owner',offline=false;
 const props={entries:[],month:'2026-12',type:'all',owner:'owner',updatedAt:1,disabled:false,...options.props};
 const react={
  useState(initial){const i=cursor++;if(!hooks[i])hooks[i]={value:initial};return[hooks[i].value,value=>{hooks[i].value=typeof value==='function'?value(hooks[i].value):value;}];},
  useRef(initial){const i=cursor++;if(!hooks[i])hooks[i]={current:initial};return hooks[i];},
  useEffect(fn,deps){const i=cursor++,old=hooks[i];if(!old||deps.some((v,at)=>v!==old.deps[at])){hooks[i]={deps,cleanup:old?.cleanup};pending.push(()=>{old?.cleanup?.();hooks[i].cleanup=fn();});}},
 };
 const jsx=(type,props)=>({type,props}),exports={};
 const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':new Proxy({}, {get:(_,name)=>name}),
  '@/lib/authStore':{getUserId:()=>owner},'@/lib/offline':{isOffline:()=>offline},
  './EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>name})},
  '@/lib/eventSchedulePdf':{makeEventSchedulePdf:async(input,signal)=>{calls.push({input,signal});if(options.wait)await options.wait;return{pdf:{save:name=>saved.push(name)},fileName:'calendar.pdf',summarized:Boolean(options.summarized)};}},
 };
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../components/EventSchedulePdfButton.tsx'),'utf8'),{compilerOptions:{module:1,jsx:4,target:9}}).outputText,
  {exports,require:name=>imports[name]??assert.fail(name),AbortController,setTimeout,clearTimeout,Date});
 const app={props,calls,saved,render(){cursor=0;const tree=exports.default(props);while(pending.length)pending.shift()();return tree;},click(){nodes(app.render(),n=>n.props?.['aria-label']==='Save Event Schedule PDF')[0].props.onClick();},owner(value){owner=value;},offline(value){offline=value;},unmount(){for(const hook of hooks)hook?.cleanup?.();}};
 return app;
}

test('PDF button exports the clicked month/filter once, guards double clicks and restores loading state',async()=>{
 const app=harness();app.click();app.click();await tick();assert.equal(app.calls.length,1);assert.deepEqual(app.saved,['calendar.pdf']);
 assert.equal(app.calls[0].input.month,'2026-12');assert.equal(app.calls[0].input.type,'all');
 assert.equal(nodes(app.render(),n=>n.props?.['aria-label']==='Save Event Schedule PDF')[0].props['aria-busy'],false);app.unmount();
});
test('disabled, signed-out and offline exports perform no PDF/branding reads',async()=>{
 for(const mode of ['disabled','owner','offline']){
  const app=harness();if(mode==='disabled')app.props.disabled=true;if(mode==='owner')app.owner('');if(mode==='offline')app.offline(true);
  app.click();await tick();assert.equal(app.calls.length,0);assert.equal(app.saved.length,0);app.unmount();
 }
});
test('changing month/filter/user or unmounting cancels a pending export without saving stale data',async()=>{
 for(const mode of ['month','type','owner','unmount']){
  let resolve;const wait=new Promise(done=>resolve=done),app=harness({wait});app.click();await tick();assert.equal(app.calls.length,1);
  if(mode==='month')app.props.month='2027-01';if(mode==='type')app.props.type='dry_hire';if(mode==='owner'){app.props.owner='new-owner';app.owner('new-owner');}
  if(mode==='unmount')app.unmount();else app.render();
  assert.equal(app.calls[0].signal.aborted,true);resolve();await tick();assert.equal(app.saved.length,0);app.unmount();
 }
});
test('crowded one-page export explains explicit +more instead of silently omitting overflow',async()=>{
 const app=harness({summarized:true});app.click();await tick();const status=nodes(app.render(),n=>n.props?.role==='status')[0];
 assert.ok(status);assert.ok(JSON.stringify(status).includes('Crowded dates are marked +more'));app.unmount();
});
