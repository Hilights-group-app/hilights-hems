const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function nodes(tree,predicate){const found=[];function visit(n){if(Array.isArray(n))return n.forEach(visit);if(!n||typeof n!=='object')return;if(predicate(n))found.push(n);visit(n.props?.children);}visit(tree);return found;}
function workspace(initial='online'){
  const hooks=[],effects=[],timers=new Map();let cursor=0,now=0,nextTimer=0,state=initial,updates=0,stopped=false;
  const window=new EventTarget(),document=Object.assign(new EventTarget(),{visibilityState:'visible',body:{},querySelector:()=>null,querySelectorAll:()=>[]});
  const navigator={onLine:initial!=='offline'};
  const set=(fn,delay)=>{const id=++nextTimer;timers.set(id,{fn,at:now+delay});return id;},clear=id=>timers.delete(id);
  const react={
    useState(initial){const at=cursor++;if(!hooks[at])hooks[at]={value:initial};return[hooks[at].value,value=>{updates++;hooks[at].value=typeof value==='function'?value(hooks[at].value):value;}];},
    useMemo(fn){const at=cursor++;if(!hooks[at])hooks[at]={value:fn()};return hooks[at].value;},
    useEffect(fn,deps){const at=cursor++,old=hooks[at];if(!old||deps.some((v,i)=>v!==old.deps[i])){hooks[at]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();hooks[at].cleanup=fn();});}},
  };
  const current=()=>navigator.onLine===false?'offline':state;
  const change=offline=>{const next=offline?'offline':'online';if(state!==next){state=next;window.dispatchEvent(new Event('hems:connection'));}};
  const storage={owner:()=> 'user',setOwner:async()=>{},all:async()=>[],savePhoto:async()=>{},purge:async()=>{}};
  const client={auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}};
  const jsx=(type,props)=>({type,props}),exports={};
  const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx},'next/navigation':{usePathname:()=>'/inventory'},
    '@/lib/supabase/client':{createClient:()=>client,readBrowserSession:async()=>({data:{session:null}})},
    '@/lib/authStore':{getUserId:()=> 'user'},
    '@/lib/offline':{connectionStatus:current,connectionChanged:change,isOffline:()=>current()!=='online',offlineStore:async()=>storage,registerConnectionProbe:()=>()=>{stopped=true;},verifyConnection:async()=>false},
  };
  const deps={exports,require:name=>imports[name]??assert.fail(name),window,document,navigator,
    localStorage:{getItem:()=>null},location:{search:'',href:'https://hems.test/inventory',origin:'https://hems.test'},process:{env:{NODE_ENV:'test'}},
    MutationObserver:class{observe(){}disconnect(){}},URLSearchParams,queueMicrotask,setTimeout:set,clearTimeout:clear,Event,CustomEvent};
  new Function(...Object.keys(deps),ts.transpileModule(read('components/OfflineWorkspace.tsx'),{compilerOptions:{module:1,jsx:4,target:9}}).outputText)(...Object.values(deps));
  const api={
    render(){cursor=0;const tree=exports.default();while(effects.length)effects.shift()();return tree;},
    alert(){const alert=nodes(api.render(),n=>n.props?.role==='alert')[0];return alert?.props.children[0].props.children||'';},
    transition(next){navigator.onLine=true;state=next;window.dispatchEvent(new Event('hems:connection'));},
    message(text){window.dispatchEvent(new CustomEvent('hems:offline-message',{detail:text}));},
    dismiss(){nodes(api.render(),n=>n.type==='button'&&n.props.children==='OK')[0]?.props.onClick();},
    async advance(ms){const target=now+ms;for(;;){const next=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();await flush();}now=target;await flush();},
    unmount(){for(const hook of hooks)hook?.cleanup?.();},get stopped(){return stopped;},get updates(){return updates;},get timerCount(){return timers.size;},
  };
  api.render();return api;
}
test('normal operation and temporary connection checks show no status badge or popup',async()=>{
  const app=workspace();await flush();assert.equal(app.alert(),'');app.transition('checking');assert.equal(app.alert(),'');
  assert.equal(nodes(app.render(),n=>n.props?.role==='dialog').length,0);
  assert.doesNotMatch(read('components/TopBar.tsx'),/OfflineStatus/);assert.doesNotMatch(read('public/offline.html'),/id="connection"/);
  assert.doesNotMatch(read('public/offline-app.js'),/\$\('connection'\)/);app.unmount();
});
test('confirmed disconnection announces once and dismisses after six seconds without opening the workspace',async()=>{
  const app=workspace();await flush();app.transition('offline');assert.match(app.alert(),/App is offline/);assert.equal(nodes(app.render(),n=>n.props?.role==='dialog').length,0);
  await app.advance(5999);assert.match(app.alert(),/App is offline/);await app.advance(1);assert.equal(app.alert(),'');
  app.transition('offline');assert.equal(app.alert(),'');app.unmount();
});
test('recovery is silent and a later disconnection announces again',async()=>{
  const app=workspace();await flush();app.transition('offline');app.transition('online');assert.equal(app.alert(),'');
  app.transition('offline');assert.match(app.alert(),/App is offline/);app.dismiss();assert.equal(app.alert(),'');
  app.transition('offline');assert.equal(app.alert(),'');app.unmount();
});
test('opening the app while offline produces the same single message',async()=>{
  const app=workspace('offline');await flush();assert.match(app.alert(),/App is offline/);await app.advance(6000);assert.equal(app.alert(),'');app.unmount();
});
test('a connection timer never dismisses a newer draft or validation message',async()=>{
  const app=workspace();await flush();app.transition('offline');app.message('Draft changes need your review.');await app.advance(6000);assert.equal(app.alert(),'Draft changes need your review.');app.unmount();
});
test('unmount removes the connection listener and cancels the pending notification timer',async()=>{
  const app=workspace();await flush();app.transition('offline');app.unmount();const updates=app.updates;app.transition('online');await app.advance(10000);assert.equal(app.updates,updates);assert.equal(app.timerCount,0);assert.equal(app.stopped,true);
});
