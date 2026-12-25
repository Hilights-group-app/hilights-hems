const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {loader}=require('./assistant-harness.cjs');
const root=path.resolve(__dirname,'../..'),source=fs.readFileSync(path.join(root,'components/EquipmentListDetailsClient.tsx'),'utf8');
const load=loader(),sections=load('lib/listSections.ts'),order=load('lib/equipmentListOrder.ts'),cables=load('lib/listCableDisplay.ts'),activePdf=load('lib/activeListPdf.ts');
function block(from,to){const a=source.indexOf(from),b=source.indexOf(to,a+from.length);if(a<0||b<0)throw Error('Missing PDF source boundary');return source.slice(a,b);}
function compile(code,deps,names){const out={};const js=ts.transpileModule(code+'\nexport {'+names.join(',')+'};',{compilerOptions:{module:1,target:9}}).outputText;new Function('exports',...Object.keys(deps),js)(out,...Object.values(deps));return out;}
const labels=compile(block('function metadataText(','function groupItems('),{...cables},['metadataText','equipmentDisplayParts','formatSquareMetres','formatUnitQuantity','pdfUnitLabel']);
const grouping=compile(block('function groupItems(','function categoryLabel('),{...cables,...order},['groupItems']);
const category=compile(block('function categoryLabel(','function scheduleRows('),{},['categoryLabel','categoryRank']);
const {draftGroupRank}=load('lib/draftItemOrder.ts');
function groupsFor(items){const groups=grouping.groupItems(items);return compile(block('  const sortedGroups = useMemo(','  const visibleGroups = useMemo('),{groups,useMemo:fn=>fn(),draftGroupRank,...labels,...category,...order,...sections},['sortedGroups']).sortedGroups;}
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function line(n,subcategory='lighting-fixtures',more={}){
 return{id:uuid(n),list_id:uuid(999),inventory_record_type:'matrix_model',inventory_record_id:uuid(n+1000),parent_record_id:null,display_name:'Ayrton - Cobra',serial_number:null,block_name:null,requested_quantity:10,approved_quantity:10,returned_ok_quantity:2,returned_maintenance_quantity:0,missing_quantity:0,created_at:'2026-12-24T08:00:00Z',metadata:{category:'lighting',subcategory,item_type:'unit'},...more};
}
const catalog={categories:[{slug:'lighting',name:'Lighting',subcategories:[{slug:'lighting-fixtures',name:'Lighting Fixtures'},{slug:'dmx-cable',name:'DMX Cable'},{slug:'lighting-controllers',name:'Lighting Controllers'}]},
 {slug:'led-screen',name:'LED Screen',subcategories:[{slug:'led-screen',name:'LED Screen'}]},
 {slug:'truss-and-rigging',name:'Truss & Rigging',subcategories:[{slug:'truss',name:'Truss'},{slug:'stage-scaffolding',name:'Stage / Scaffolding'}]}]};
function fixture(long=false){
 const items=[line(1),line(2,'dmx-cable',{display_name:'DMX cable',inventory_record_type:'matrix_row',parent_record_id:uuid(600),requested_quantity:10,approved_quantity:10,metadata:{category:'lighting',subcategory:'dmx-cable',matrix_source:'generic',item_type:'cable',row_label:'5m'}}),
  line(3,'lighting-fixtures',{display_name:'PR Lighting - XLED 3007',requested_quantity:16,approved_quantity:16}),
  line(4,'dmx-cable',{display_name:'DMX cable',inventory_record_type:'matrix_row',parent_record_id:uuid(600),requested_quantity:15,approved_quantity:15,metadata:{category:'lighting',subcategory:'dmx-cable',matrix_source:'generic',item_type:'cable',row_label:'10m'}}),
  line(5,'led-screen',{display_name:'Absen - PL2.9',inventory_record_type:'matrix_row',requested_quantity:60,approved_quantity:60,metadata:{category:'led-screen',subcategory:'led-screen',matrix_source:'led',actual_sqm:30,cabinet_area_sqm:.5,cabinet_size:'500x1000',cabinet_model:'Outdoor'}}),
  line(6,'lighting-controllers',{display_name:'MA Lighting - grandMA3 full-size',requested_quantity:1,approved_quantity:1})];
 if(long)for(let n=10;n<58;n++)items.push(line(n,'stage-scaffolding',{display_name:'Ringlock - Scaffolding item '+n,requested_quantity:n,approved_quantity:n,metadata:{category:'truss-and-rigging',subcategory:'stage-scaffolding'}}));
 return items;
}
async function renderListPdf({items=fixture(),listType='local_event',status='draft',filter='all',receipts=[],catalogValue=catalog,hidden=[],real=true}={}){
 const list={id:uuid(999),reference:'DEMO-ITEMS-QTY',list_type:listType,status,venue:'Layout preview',event_name:'List layout preview',created_by_name:'Demo',notes:'Sample data only - not live inventory.'};
 const jsPdfModule=real?require('jspdf'):{jsPDF:function(){return new Proxy({},{get:(_,key)=>key==='getNumberOfPages'?()=>1:key==='splitTextToSize'?v=>[String(v)]:key==='getTextWidth'?v=>String(v).length:()=>{}});}};
 let table;const deps={list,...labels,...category,...sections,...activePdf,sectionCatalog:catalogValue,sortedGroups:groupsFor(items),activeListFilter:filter,
  getUserId:()=> 'demo-owner',dispatchContext:{current:{listId:list.id}},setPdfPhotoWarnings(){},jspdfModule:jsPdfModule,
  tableModule:{autoTable(pdf,options){table=options;if(real)require('jspdf-autotable').autoTable(pdf,options);}},
  loadPdfLogo:async()=>null,prepareListPdfPhotos:async()=>({photos:new Map(),unavailable:[]}),loadPdfItemPhoto:async()=>null,
  displayedStatusLabel:()=>status,pdfHeading:()=> 'List layout preview',equipmentListSummary:()=> 'Sample equipment',scheduleRows:()=>[],
  rackRowsByModel:{},hiddenUnitGroupKeys:new Set(hidden),draftDescriptions:{[uuid(1)]:'Example description stays under the item name.'},draftDescriptionKey:item=>item.id,pdfFileName:()=> 'Preview-Items-Qty.pdf',
  supabase:{from(table){if(table!=='maintenance_requests')throw Error('Unexpected PDF request');return{select(){return this;},eq(){return this;},then(resolve){return Promise.resolve({data:receipts,error:null}).then(resolve);}};}}
 };
 const code=block('  async function createListPdf() {','\n  async function downloadPdf(').replace('import("jspdf")','Promise.resolve(jspdfModule)').replace('import("jspdf-autotable")','Promise.resolve(tableModule)');
 const result=await compile(code,deps,['createListPdf']).createListPdf();return{...result,table,list};
}
module.exports={line,fixture,catalog,sections,groupsFor,renderListPdf,uuid,labels,displayParts:labels.equipmentDisplayParts};
