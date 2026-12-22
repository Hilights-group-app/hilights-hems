const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const scope=require('../lib/branchScope.ts');
function compile(file,imports){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(name=>imports[name]??assert.fail(name),exports);return exports;}
function browser(){const w=new EventTarget(),values=new Map();w.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};w.location={protocol:'https:',assign:href=>w.href=href};w.sessionStorage={clear:()=>w.cleared=true};return w;}
test('workspace selection persists, synchronizes cookie, resets caches and navigates atomically',()=>{
 global.window=browser();global.document={cookie:''};let hook;
 try{const s=compile('lib/inventoryBranch.ts',{react:{useSyncExternalStore:(subscribe,read,server)=>{hook={subscribe,read,server};return read();}}});
 assert.equal(s.useInventoryBranch(),'dubai');assert.equal(hook.server(),null);let n=0;const stop=hook.subscribe(()=>n++);
 s.switchWorkspaceBranch('ksa','/events');assert.equal(s.readInventoryBranch(),'ksa');assert.equal(scope.workspaceBranch(),'ksa');assert.equal(n,1);assert.match(document.cookie,/hems_branch=ksa/);assert.match(document.cookie,/Secure/);assert.equal(window.href,'/events');assert.ok(window.cleared);
 document.cookie="";window.localStorage.removeItem(s.INVENTORY_BRANCH_KEY);window.dispatchEvent(Object.assign(new Event('storage'),{key:null}));assert.equal(s.readInventoryBranch(),'dubai');stop();
 }finally{delete global.window;delete global.document;}
 assert.equal(scope.workspaceBranch(),'dubai');
});
test('switch keeps category and calendar context; UUID detail pages return to inventory',()=>{
 for(const p of ['/','/inventory','/events','/settings/accounts','/inventory/video/led-screen'])assert.equal(scope.branchHome(p),p);
 for(const p of ['/inventory/video/led-screen/uuid','/inventory/lists/uuid','/inventory/ksa'])assert.equal(scope.branchHome(p),'/inventory');
});
test('the same catalog and editors mount in both branches',()=>{
 const Boundary=compile('components/InventoryBranchBoundary.tsx',{}).default,children={type:'categories'};assert.equal(Boundary({children}),children);
});
test('the flag dropdown selects branches without reloading the active branch and stays disabled until hydrated',()=>{
 const calls=[],jsx=(type,props)=>({type,props});
 let branch='dubai';
 const Switch=compile('components/InventoryBranchSwitcher.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},'next/navigation':{usePathname:()=>'/events'},'@/lib/inventoryBranch':{useInventoryBranch:()=>branch,switchWorkspaceBranch:(...args)=>calls.push(args)},'@/lib/branchScope':scope}).default;
 const tree=Switch(),select=tree.props.children.find(n=>n.type==='select');
 assert.equal(select.props['aria-label'],'Branch');assert.equal(select.props.value,'dubai');
 assert.equal(tree.props.children[0].props.children,'🇦🇪');
 assert.deepEqual(select.props.children.map(option=>option.props.value),['dubai','ksa']);
 const change=(control,value)=>control.props.onChange({target:{value}});
 change(select,'dubai');assert.equal(calls.length,0);change(select,'invalid');assert.equal(calls.length,0);
 change(select,'ksa');assert.deepEqual(calls,[['ksa','/events']]);
 branch='ksa';const nextTree=Switch(),next=nextTree.props.children.find(n=>n.type==='select');
 assert.equal(next.props.value,'ksa');assert.equal(nextTree.props.children[0].props.children,'🇸🇦');
 change(next,'ksa');assert.equal(calls.length,1);change(next,'dubai');assert.deepEqual(calls.at(-1),['dubai','/events']);
 branch=null;assert.ok(Switch().props.children.find(n=>n.type==='select').props.disabled);
});
test('transport pins branch to each client, preserves auth, method/body/signal and leaves auth endpoints alone',async()=>{
 const calls=[],delegate=async(...args)=>{calls.push(args);return new Response('{}');},ksa=scope.branchFetch('ksa',delegate),dubai=scope.branchFetch('dubai',delegate),signal=new AbortController().signal;
 await ksa('https://example.supabase.co/rest/v1/rpc/approve_and_dispatch_equipment_list',{method:'POST',headers:{Authorization:'Bearer example','x-hems-branch':'dubai'},body:'{}',signal});
 assert.equal(calls[0][1].headers.get('x-hems-branch'),'ksa');assert.equal(calls[0][1].headers.get('Authorization'),'Bearer example');assert.equal(calls[0][1].signal,signal);assert.equal(calls[0][1].body,'{}');assert.equal(calls[0][1].method,'POST');
 await dubai(new Request('https://example.supabase.co/rest/v1/items',{headers:{Accept:'application/json'}}));assert.equal(calls[1][1].headers.get('x-hems-branch'),'dubai');assert.equal(calls[1][1].headers.get('Accept'),'application/json');
 const init={method:'POST'};await ksa('https://example.supabase.co/auth/v1/token',init);assert.equal(calls[2][1],init);
});
test('KSA stock exports use Riyadh day and identify their branch',()=>{
 const {stockDates,buildInventoryStock}=require('../lib/inventoryStockData.ts'),now=new Date('2026-12-21T20:30:00Z');assert.equal(stockDates(now,'ksa').day,'2026-12-21');assert.equal(stockDates(now,'dubai').day,'2026-12-22');assert.match(stockDates(now,'ksa').timestamp,/KSA$/);
 const stock=buildInventoryStock({title:'Cables',category:'Lighting',type:'matrix',items:[],units:[],models:[],matrixRows:[],reservations:[],branch:'ksa',now});assert.equal(stock.branch,'ksa');assert.match(stock.fileName,/KSA/);
});

test('blocked localStorage falls back to the branch cookie',()=>{global.window={localStorage:{getItem(){throw Error('blocked');}}};global.document={cookie:'hems_branch=ksa'};try{assert.equal(scope.workspaceBranch(),'ksa');}finally{delete global.window;delete global.document;}});
