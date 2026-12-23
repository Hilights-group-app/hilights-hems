const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader,id}=require('./helpers/assistant-harness.cjs');
const tick=()=>new Promise(setImmediate),jsx=(type,props)=>({type,props});
function nodes(tree,check){const out=[];function visit(n){if(Array.isArray(n))return n.forEach(visit);if(!n||typeof n!=='object')return;if(check(n))out.push(n);visit(n.props?.children);}visit(tree);return out;}
function mount(options={}){
 const hooks=[],effects=[],requests=[],events=[],navigation=[];let cursor=0,branch='dubai',authListener,sessionResolve;
 const window=new EventTarget();window.dispatchEvent=event=>{events.push(event.type);return EventTarget.prototype.dispatchEvent.call(window,event);};
 window.innerWidth=options.width||393;window.innerHeight=options.height||844;
 window.visualViewport=Object.assign(new EventTarget(),{width:window.innerWidth,height:window.innerHeight,offsetTop:0,offsetLeft:0,scale:1});
 window.matchMedia=query=>({matches:query.includes('pointer: coarse')?options.mouse!==true:options.mouse===true});
 const focused=[],blurred=[],elements=new Map();
 const storage=new Map(),localStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null};
 const initial=options.lateSession?new Promise(resolve=>sessionResolve=resolve):Promise.resolve({data:{session:options.signedOut?null:{user:{id:id(99)}}}});
 const react={
  useState(initial){const i=cursor++;hooks[i]??={value:typeof initial==='function'?initial():initial};return[hooks[i].value,v=>hooks[i].value=typeof v==='function'?v(hooks[i].value):v];},
  useRef(value){const i=cursor++;return hooks[i]??={current:value};},
  useEffect(fn,deps){const i=cursor++,previous=hooks[i];if(!previous||deps.some((d,n)=>d!==previous.deps[n])){hooks[i]={deps,cleanup:previous?.cleanup};effects.push(()=>{previous?.cleanup?.();hooks[i].cleanup=fn();});}},
 };
 const fetch=async(url,settings)=>{if(!settings?.method)return Response.json({enabled:options.enabled!==false,branch});requests.push(JSON.parse(settings.body));return options.respond?options.respond(requests.at(-1),settings):Response.json({text:'Live stock checked.',proposals:[]});};
 const Component=loader({
  react,'react/jsx-runtime':{jsx,jsxs:jsx},'next/navigation':{usePathname:()=>'/inventory',useRouter:()=>({push:path=>navigation.push(path),refresh(){}})},
  'lucide-react':new Proxy({},{get:(_,key)=>key}),'@/lib/inventoryBranch':{useInventoryBranch:()=>branch},
  '@/lib/supabase/client':{readBrowserSession:()=>initial,createClient:()=>({auth:{onAuthStateChange:listener=>{authListener=listener;return{data:{subscription:{unsubscribe(){}}}};}}})},
  '@/lib/calendarEvents':{CALENDAR_EVENTS_EVENT:'calendar'},
  '@/lib/equipmentLists':{ACTIVE_EQUIPMENT_LIST_KEY:'active-list',ACTIVE_EQUIPMENT_LIST_EVENT:'active',EQUIPMENT_LISTS_EVENT:'lists',EQUIPMENT_LIST_ITEMS_EVENT:'items'},
 },{window,navigator:{onLine:true},fetch,localStorage,crypto:require('node:crypto'),CustomEvent,Event}).call(null,'components/HemsAssistant.tsx').default;
 const app={requests,events,navigation,storage,focused,blurred,
  render(){cursor=0;const tree=Component();for(const node of nodes(tree,n=>Boolean(n.props?.ref))){const label=node.props['aria-label']||node.type;if(!elements.has(label))elements.set(label,{scrollHeight:1000,scrollTo(){},focus:()=>focused.push(label),blur:()=>blurred.push(label)});node.props.ref.current=elements.get(label);}while(effects.length)effects.shift()();return tree;},
  async settle(){await tick();app.render();await tick();return app.render();},
  async open(){nodes(app.render(),n=>n.props?.['aria-label']==='Open EMS Assistant')[0].props.onClick();app.render();return app.settle();},
  async send(content){let tree=app.render();nodes(tree,n=>n.type==='textarea')[0].props.onChange({target:{value:content}});tree=app.render();nodes(tree,n=>n.type==='form')[0].props.onSubmit({preventDefault(){}});return app.settle();},
  auth(owner){authListener('SIGNED_IN',owner?{user:{id:owner}}:null);},
  branch(next){branch=next;app.render();app.render();},
  resolveSession(owner){sessionResolve({data:{session:{user:{id:owner}}}});},
  viewport(values){Object.assign(window.visualViewport,values);window.visualViewport.dispatchEvent(new Event('resize'));return app.render();},
  resize(width,height){window.innerWidth=width;window.innerHeight=height;Object.assign(window.visualViewport,{width,height,offsetTop:0,offsetLeft:0});window.dispatchEvent(new Event('resize'));return app.render();},
  unmount(){for(const hook of hooks)hook.cleanup?.();},
 };
 app.render();return app;
}
test('signed-in users get the launcher and setup is explicit when no key is configured',async()=>{
 const out=mount({signedOut:true});assert.equal(await out.settle(),null);out.unmount();
 const app=mount({enabled:false});await app.settle();let tree=await app.open();
 assert.ok(nodes(tree,n=>n.props?.role==='dialog').length);assert.equal(nodes(tree,n=>n.type==='textarea')[0].props.disabled,true);
 assert.ok(JSON.stringify(tree).includes('EMS Assistant'));assert.ok(!JSON.stringify(tree).includes('HEMS Assistant'));
 assert.equal(nodes(tree,n=>n.type==='button'&&['How much LED 2.9 is available?','Add an event to the calendar','Create a Local Event draft'].some(t=>JSON.stringify(n.props.children).includes(t))).length,0);
 assert.ok(JSON.stringify(tree).includes('not enabled yet'));app.unmount();
});
test('stock replies stay plain and do not repeat inventory details below the answer',async()=>{
 const app=mount({respond:()=>Promise.resolve(Response.json({text:'Ayrton Cobra 40 pcs available',proposals:[],stock:[{ref:'item:'+id(6),name:'Ayrton Cobra',available:40,total:40,unit:'pcs'}]}))});
 await app.settle();await app.open();const tree=await app.send('Cobra?');
 assert.ok(JSON.stringify(tree).includes('Ayrton Cobra 40 pcs available'));
 assert.equal(nodes(tree,n=>n.type==='details').length,0);assert.ok(!JSON.stringify(tree).includes('item:'+id(6)));app.unmount();
});
test('chat sends only text history and the selected branch; Draft confirmation is separate and announces the saved list',async()=>{
 const proposal={kind:'draft',title:'Gala',details:['Local Event · Draft'],lines:[{name:'LED 2.9',quantity:10,unit:'cab'}],token:'server-signed-preview'};
 const app=mount({respond:body=>Promise.resolve(Response.json(body.action==='chat'?{text:'Review this preview.',proposals:[proposal]}:{saved:{kind:'draft',id:id(900),title:'EV-TEST',href:'/inventory/lists/'+id(900),message:'Saved'}}))});
 await app.settle();await app.open();let tree=await app.send('Create a draft');
 assert.equal(app.requests.length,1);assert.equal(app.requests[0].branch,'dubai');assert.deepEqual(app.requests[0].messages,[{role:'user',content:'Create a draft'}]);
 const create=nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Create')&&JSON.stringify(n.props.children).includes('Draft'))[0];assert.ok(create);create.props.onClick();tree=await app.settle();
 assert.equal(app.requests[1].action,'confirm');assert.equal(app.requests[1].token,proposal.token);assert.ok(app.events.includes('lists'));
 nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('EV-TEST'))[0].props.onClick();
 assert.equal(app.storage.get('active-list'),id(900));assert.deepEqual(app.navigation,['/inventory/lists/'+id(900)]);app.unmount();
});
test('switching branch or account discards previews and late responses',async()=>{
 for(const change of ['branch','account']){
  let resolve;const app=mount({respond:()=>new Promise(done=>resolve=done)});await app.settle();await app.open();await app.send('stock');
  if(change==='branch')app.branch('ksa');else{app.auth(id(98));app.render();app.render();}
  resolve(Response.json({text:'OLD ACCOUNT STOCK',proposals:[]}));const tree=await app.settle();
  assert.ok(!JSON.stringify(tree).includes('OLD ACCOUNT STOCK'));assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Open EMS Assistant')[0].props['aria-expanded'],false);app.unmount();
 }
});
test('existing Draft previews show before/after quantities and a Save changes button, then reopen the same list',async()=>{
 const proposal={kind:'draft',operation:'update',title:'EV-2026-0063',details:['Update this Draft only'],
  lines:[{name:'Ringlock - Standart 2m',previousQuantity:0,quantity:56,unit:'pcs'}],token:'edit-preview'};
 const app=mount({respond:body=>Promise.resolve(Response.json(body.action==='chat'?{text:'Review changes.',proposals:[proposal]}:
  {saved:{kind:'draft',id:id(900),title:'EV-2026-0063',href:'/inventory/lists/'+id(900),message:'Updated Draft'}}))});
 await app.settle();await app.open();let tree=await app.send('Update EV-2026-0063');
 assert.equal(nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Create Draft')).length,0);
 const save=nodes(tree,n=>n.type==='button'&&n.props.children==='Save Draft changes')[0];assert.ok(save);
 assert.ok(nodes(tree,n=>n.type==='b'&&JSON.stringify(n.props.children).includes('0 → ')).length);
 save.props.onClick();tree=await app.settle();assert.equal(app.requests[1].token,'edit-preview');
 nodes(tree,n=>n.type==='button'&&JSON.stringify(n.props.children).includes('EV-2026-0063'))[0].props.onClick();
 assert.equal(app.storage.get('active-list'),id(900));assert.deepEqual(app.navigation,['/inventory/lists/'+id(900)]);app.unmount();
});
test('a delayed initial session cannot resurrect a signed-out account',async()=>{
 const app=mount({lateSession:true});app.auth(null);app.resolveSession(id(99));assert.equal(await app.settle(),null);app.unmount();
});
test('touch chat opens without summoning the keyboard, tracks Safari viewport height and panning, then closes cleanly',async()=>{
 const app=mount();await app.settle();let tree=await app.open();
 assert.deepEqual(app.focused,[]);assert.equal(tree.props['data-assistant-open'],'true');
 assert.equal(tree.props.style['--assistant-viewport-height'],'844px');
 tree=app.viewport({height:380,offsetTop:30});
 assert.equal(tree.props['data-assistant-keyboard'],'true');assert.equal(tree.props.style['--assistant-viewport-height'],'380px');
 assert.equal(tree.props.style['--assistant-viewport-bottom'],'434px');
 tree=app.viewport({offsetTop:60});assert.equal(tree.props.style['--assistant-viewport-bottom'],'404px');
 tree=app.viewport({height:844,offsetTop:0});assert.equal(tree.props['data-assistant-keyboard'],undefined);
 nodes(tree,n=>n.props?.['aria-label']==='Close assistant')[0].props.onClick();tree=app.render();tree=app.render();
 assert.deepEqual(app.blurred,['Message EMS Assistant']);assert.equal(nodes(tree,n=>n.props?.role==='dialog').length,0);assert.equal(tree.props.style,undefined);
 app.unmount();
});
test('keyboard resizing the layout viewport is handled once and rotation restores the normal card',async()=>{
 const app=mount();await app.settle();await app.open();let tree=app.resize(393,380);
 assert.equal(tree.props['data-assistant-keyboard'],'true');assert.equal(tree.props.style['--assistant-viewport-bottom'],'0px');assert.equal(tree.props.style['--assistant-viewport-height'],'380px');
 tree=app.resize(844,393);assert.equal(tree.props['data-assistant-keyboard'],undefined);assert.equal(tree.props.style['--assistant-viewport-width'],'844px');
 app.unmount();
 const desktop=mount({width:1440,height:900,mouse:true});await desktop.settle();await desktop.open();
 tree=desktop.resize(1440,600);assert.equal(tree.props['data-assistant-keyboard'],undefined,'resizing a laptop window is not a keyboard opening');desktop.unmount();
});
test('waiting for a reply keeps the message field enabled and preserves the next question',async()=>{
 let reply;const app=mount({respond:()=>new Promise(resolve=>reply=resolve)});await app.settle();await app.open();let tree=await app.send('Cobra?');
 const textarea=nodes(tree,n=>n.type==='textarea')[0];assert.equal(textarea.props.disabled,false);
 assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Send message')[0].props.disabled,true);
 textarea.props.onChange({target:{value:'LED 2.9?'}});app.render();reply(Response.json({text:'Cobra 40 pcs available',proposals:[]}));tree=await app.settle();
 assert.equal(nodes(tree,n=>n.type==='textarea')[0].props.value,'LED 2.9?');assert.equal(app.requests.length,1);app.unmount();
});
