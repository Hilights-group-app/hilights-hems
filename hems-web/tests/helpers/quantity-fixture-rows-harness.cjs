const {loader}=require('./assistant-harness.cjs');
const settle=async()=>{for(let n=0;n<25;n++)await Promise.resolve();};
function nodes(n,p){if(Array.isArray(n))return n.flatMap(v=>nodes(v,p));if(!n||typeof n!=='object')return[];return[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];}
const makeSnapshot=(total=40,maintenance=2,branch='dubai')=>({version:2,model_id:'fixture',branch,stock:{total,maintenance,inUse:0,inKsa:0,available:total-maintenance},rows:Array.from({length:total},(_,n)=>({row_no:n+1,condition:'not_checked',stock_status:n<maintenance?'maintenance':'available',notes:'',photos:[],revision:1,updated_at:null}))});
function harness(options={}){
 const ctx={editable:true,offline:false,...options},state=[],effects=[],cleanups=[],calls=[],reads=[],stockUpdates=[];let cursor=0,signals=0;
 const props={itemId:'fixture',total:40,branch:'dubai',editable:ctx.editable,onReload(){api.reloads++;},onStockChange(stock){stockUpdates.push(stock);},...options.props};
 let backend=options.snapshot||makeSnapshot(props.total,options.maintenance??2,props.branch);
 const react={useState(v){const i=cursor++;if(!(i in state))state[i]=v;return[state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];},useRef(v){const i=cursor++;return state[i]??={current:v};},useEffect(fn,deps){const i=cursor++;if(!state[i]||deps.some((v,n)=>v!==state[i][n])){state[i]=deps;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const imports={react,'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},'lucide-react':{Save:'Save',Loader2:'Loader2'},'@/lib/authStore':{canEditReportForRoute:()=>ctx.editable},'@/lib/offline':{isOffline:()=>ctx.offline},'@/lib/itemSerialization':{serializationChanged(){signals++;}},'./FixtureRowPhotos':{__esModule:true,default:'Photos'},'@/lib/supabase/client':{createClient:()=>{const branch=props.branch;return{async rpc(name,args){if(name==='hems_prepare_quantity_fixture_report'){reads.push({name,args,branch});return options.read?options.read(branch):{data:structuredClone(backend),error:null};}
 calls.push({name,args});if(options.rpc)return options.rpc(args);
 const next=structuredClone(backend),row=next.rows.find(r=>r.row_no===args.p_row_no),delta=Number(args.p_status==='maintenance')-Number(row.stock_status==='maintenance');next.stock.maintenance+=delta;next.stock.available-=delta;Object.assign(row,{stock_status:args.p_status,notes:args.p_notes.trim(),photos:args.p_photos,revision:args.p_expected_revision+1,updated_at:'2026-12-25T10:00:00Z'});backend=next;return{data:next,error:null};
 }}}}};
 const Component=loader(imports,{window:{confirm:()=>true}})('components/QuantityFixtureRows.tsx').default;
 const api={ctx,props,calls,reads,stockUpdates,reloads:0,get signals(){return signals;},render(){cursor=0;const tree=Component(props);for(const fn of effects.splice(0))fn();return tree;},change(no,field,value){const label=`${field==='status'?'Status':'State'} for fixture ${no}`;nodes(api.render(),n=>n.props?.['aria-label']===label)[0].props.onChange({target:{value}});},photos(no,value){nodes(api.render(),n=>n.type==='Photos'&&n.props.rowNo===no)[0].props.onChange(value);},save(no){nodes(api.render(),n=>n.props?.['aria-label']===`Save fixture ${no}`)[0]?.props.onClick();},cleanup(){cleanups.forEach(fn=>fn?.());}};
 return api;
}
module.exports={harness,nodes,settle,makeSnapshot};
