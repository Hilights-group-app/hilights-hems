/** Fixed report positions; these numbers never become selectable inventory unit IDs. */
export const FIXTURE_CONDITIONS = {
  not_checked: "Not checked", ok: "OK", needs_check: "Needs check", faulty: "Faulty",
} as const;
export type FixtureCondition = keyof typeof FIXTURE_CONDITIONS;
export type QuantityFixtureRow = {
  row_no:number; condition:FixtureCondition; notes:string; revision:number; updated_at:string|null;
};
export const FIXTURE_REPORT_PAGE_SIZE=50;
export const fixtureRow = (row_no:number):QuantityFixtureRow => ({row_no,condition:"not_checked",notes:"",revision:0,updated_at:null});
export function fixtureReportPage(total:number,page:number) {
  const count=Math.max(0,Math.floor(total)||0),pages=Math.max(1,Math.ceil(count/FIXTURE_REPORT_PAGE_SIZE));
  const current=Math.min(pages,Math.max(1,Math.floor(page)||1)),start=(current-1)*FIXTURE_REPORT_PAGE_SIZE+1;
  return {count,pages,current,start:count?start:0,end:Math.min(count,start+FIXTURE_REPORT_PAGE_SIZE-1)};
}
export function validFixtureRow(value:unknown):value is QuantityFixtureRow {
  if(!value||typeof value!=="object")return false;
  const row=value as QuantityFixtureRow;
  return Number.isSafeInteger(row.row_no)&&row.row_no>0&&Object.hasOwn(FIXTURE_CONDITIONS,row.condition)
    &&typeof row.notes==="string"&&row.notes.length<=4000&&Number.isSafeInteger(row.revision)&&row.revision>0
    &&(row.updated_at===null||typeof row.updated_at==="string"&&Number.isFinite(Date.parse(row.updated_at)));
}

export type FixtureStock = {total:number;maintenance:number;inUse:number;inKsa:number;available:number};
export type StockFixtureRow = QuantityFixtureRow & {stock_status:"available"|"maintenance";photos:string[]};
export type FixtureStockSnapshot = {version:2;model_id:string;branch:"dubai"|"ksa";stock:FixtureStock;rows:StockFixtureRow[]};
export function readFixtureStockSnapshot(value:unknown,modelId:string,branch:string):FixtureStockSnapshot {
  const data=value as FixtureStockSnapshot;
  if(!data||data.version!==2||data.model_id!==modelId||data.branch!==branch||!data.stock||!Array.isArray(data.rows))throw Error("Fixture stock could not be verified. Reload the report.");
  const s=data.stock;
  if(![s.total,s.maintenance,s.inUse,s.inKsa,s.available].every(n=>Number.isSafeInteger(n)&&n>=0)
    ||s.maintenance+s.inUse+s.inKsa>s.total||s.available!==s.total-s.maintenance-s.inUse-s.inKsa)throw Error("Inventory counts could not be verified. Reload the report.");
  const ids=new Set<number>();let active=0,maintenance=0;
  for(const row of data.rows){
    if(!validFixtureRow(row)||ids.has(row.row_no)||!["available","maintenance"].includes(row.stock_status)||!Array.isArray(row.photos)||row.photos.length>3
      ||row.photos.some(photo=>{if(typeof photo!=="string")return true;try{const url=new URL(photo);return url.protocol!=="https:"||!url.pathname.startsWith(`/storage/v1/object/public/equipment-photos/unit-reports/${branch}/thumbs/`);}catch{return true;}}))throw Error("Fixture rows could not be verified. Reload the report.");
    ids.add(row.row_no);if(row.row_no<=s.total){active++;if(row.stock_status==="maintenance")maintenance++;}
  }
  if(active!==s.total||maintenance!==s.maintenance)throw Error("Report statuses do not match inventory. Reload the report.");
  return data;
}
