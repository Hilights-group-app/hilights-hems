const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'../..');
function loader(overrides={},globals={}){
 const cache=new Map();
 return function load(file){
  const absolute=path.resolve(root,file);if(cache.has(absolute))return cache.get(absolute);
  const exports={};cache.set(absolute,exports);
  const code=ts.transpileModule(fs.readFileSync(absolute,'utf8'),{compilerOptions:{module:1,target:9,jsx:4}}).outputText;
  new Function('require','exports',...Object.keys(globals),code)(name=>{
   if(Object.hasOwn(overrides,name))return overrides[name];
   if(name.endsWith('.module.css'))return{__esModule:true,default:new Proxy({},{get:(_,k)=>k})};
   const local=name.startsWith('@/')?path.join(root,name.slice(2)):name.startsWith('.')?path.resolve(path.dirname(absolute),name):null;
   if(local){const found=['','.ts','.tsx','.cjs'].map(extension=>local+extension).find(candidate=>fs.existsSync(candidate)&&fs.statSync(candidate).isFile());if(!found)throw Error('Missing module '+name);return load(path.relative(root,found));}
   return require(name);
  },exports,...Object.values(globals));
  return exports;
 };
}
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 return{
  categories:[{id:id(1),name:'Video',slug:'video'},{id:id(2),name:'Lighting',slug:'lighting'}],
  subcategories:[{id:id(3),category_id:id(1),name:'LED Screen',slug:'led-screen',type:'led_screen_units'},{id:id(4),category_id:id(2),name:'Fixtures',slug:'fixtures',type:'fixture_units'},{id:id(5),category_id:id(2),name:'Cables',slug:'cables',type:'matrix'}],
  items:[{id:id(6),name:'Ayrton Cobra',subcategory_id:id(4),branch_id:'dubai'}],
  units:[{id:id(7),item_id:id(6),serial:'C1',status:'available',branch_id:'dubai'},{id:id(8),item_id:id(6),serial:'C2',status:'maintenance',branch_id:'dubai'}],
  matrix_models:[{id:id(10),name:'Absen PL2.9',subcategory_id:id(3),item_type:null,branch_id:'dubai'},{id:id(11),name:'DMX cable',subcategory_id:id(5),item_type:'cable',branch_id:'dubai'},{id:id(12),name:'KSA Only',subcategory_id:id(3),item_type:null,branch_id:'ksa'}],
  matrix_rows:[{id:id(20),model_id:id(10),item_id:null,size:'500x1000',cabinet_model:'Outdoor',qty:800,total_qty:0,branch_id:'dubai'},{id:id(21),item_id:id(11),model_id:null,cable_length:'5m',total_qty:10,branch_id:'dubai'},{id:id(22),item_id:id(11),model_id:null,cable_length:'10m',total_qty:15,branch_id:'dubai'},{id:id(23),model_id:id(12),item_id:null,size:'500x1000',qty:20,branch_id:'ksa'}],
  equipment_lists:[],
 };
}
function fakeDatabase(data=fixture(),options={}){
 const reads=[],calls=[];
 class Query{
  constructor(table){this.table=table;this.filters=[];this.max=Infinity;this.one=false;}
  select(){return this;}order(){return this;}limit(n){this.max=n;return this;}abortSignal(){return this;}
  eq(k,v){this.filters.push(r=>r[k]===v);reads.push([this.table,k,v]);return this;}
  in(k,values){this.filters.push(r=>values.includes(r[k]));return this;}
  gt(k,v){this.filters.push(r=>r[k]>v);return this;}lte(k,v){this.filters.push(r=>r[k]<=v);return this;}gte(k,v){this.filters.push(r=>r[k]>=v);return this;}
  maybeSingle(){this.one=true;return this;}
  then(resolve,reject){const rows=(data[this.table]||[]).filter(r=>this.filters.every(f=>f(r))).sort((a,b)=>String(a.id).localeCompare(String(b.id))).slice(0,this.max);return Promise.resolve({data:this.one?rows[0]||null:rows,error:null}).then(resolve,reject);}
 }
 const client={auth:{getUser:async()=>({data:{user:options.user===false?null:{id:id(99)}},error:null})},from:table=>new Query(table),
  rpc(name,args){calls.push({name,args});let result;
   if(options.rpc)result=options.rpc(name,args);
   if(result===undefined&&name==='hems_assistant_stock')result={data:{version:1,branch:options.branch||'dubai',start:args.p_start||'2026-12-22',end:args.p_end||'2026-12-22',
    rows:[{record_type:'matrix_row',record_id:id(20),available:100,physical_available:120},{record_type:'matrix_row',record_id:id(21),available:10,physical_available:10},{record_type:'matrix_row',record_id:id(22),available:15,physical_available:15},{record_type:'unit',record_id:id(7),available:1,physical_available:1},{record_type:'unit',record_id:id(8),available:0,physical_available:0}]},error:null};
   result??={data:null,error:null};return{abortSignal:()=>Promise.resolve(result)};
  }};
 return{client,reads,calls,data};
}
const context=(client,more={})=>({client,userId:id(99),branch:'dubai',role:'admin',signal:new AbortController().signal,...more});
module.exports={loader,id,fixture,fakeDatabase,context};
