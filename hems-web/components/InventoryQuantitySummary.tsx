"use client";

import { useCompanyInventoryTotals } from "@/lib/useCompanyInventoryTotals";

// Non-anchor markup is intentional: inventory identity cards can themselves be
// links/buttons. Never nest another <a> or <button> inside those cards.
export function KsaQuantityStat({quantity,search="",unit="pcs",variant="pill",branch="ksa"}: {
  quantity:number; branch?:"dubai"|"ksa"; search?:string; unit?:"pcs"|"sqm"; variant?:"pill"|"cell"|"led";
}) {
  // Branch inventories show local quantities only.
  return null;
}

export default function InventoryQuantitySummary({total,available,maintenance=0,expired=0,inKsa=0,search="",failed=false,unit="pcs",recordType,recordId,area=1}: {
  recordType?:string;recordId?:string;area?:number;
  total:number; available:number; maintenance?:number; expired?:number; inKsa?:number; search?:string; failed?:boolean; unit?:"pcs"|"sqm";
}) {
  const stock=useCompanyInventoryTotals(recordType,recordId);
  const cells=[{label:"Total",value:stock?stock.local_total*area:total,tone:"bg-gray-100"},{label:"Available",value:available,tone:"bg-green-100"},
    ...(maintenance>0?[{label:failed?"Failed":"Maintenance",value:maintenance,tone:failed?"bg-red-100 text-red-700":"bg-yellow-100"}]:[]),
    ...(expired>0?[{label:"Expired",value:expired,tone:"bg-red-100 text-red-700"}]:[])];
  const columns=Math.min(4,cells.length);
  return <div data-inventory-quantity-summary="true" className="mt-2">
    <div className="grid gap-x-2 gap-y-2 text-center hems-wide:hidden" style={{gridTemplateColumns:`repeat(${columns}, minmax(0, 1fr))`}}>
      {cells.slice(0,2).map(cell=><div key={cell.label} className="min-w-0"><span className="mb-1 block text-[8px] font-semibold text-gray-500">{cell.label}</span><span className={`block rounded-md px-1 py-0.5 text-[9px] font-semibold ${cell.tone}`}>{unit==="sqm"?Math.round(cell.value*100)/100:cell.value}{unit==="sqm"?" sqm":""}</span></div>)}
      {cells.slice(2).map(cell=><div key={cell.label} className="min-w-0"><span className="mb-1 block text-[8px] font-semibold text-gray-500">{cell.label}</span><span className={`block rounded-md px-1 py-0.5 text-[9px] font-semibold ${cell.tone}`}>{unit==="sqm"?Math.round(cell.value*100)/100:cell.value}{unit==="sqm"?" sqm":""}</span></div>)}
    </div>
    <div className="hidden flex-wrap items-center gap-2 hems-wide:flex">
      {cells.slice(0,2).map(cell=><span key={cell.label} className={`inline-flex rounded-lg px-2 py-1 text-[9px] font-semibold ${cell.tone}`}>{cell.label} Qty: {unit==="sqm"?Math.round(cell.value*100)/100:cell.value}{unit==="sqm"?" sqm":""}</span>)}
      {cells.slice(2).map(cell=><span key={cell.label} className={`inline-flex rounded-lg px-2 py-1 text-[9px] font-semibold ${cell.tone}`}>{cell.label}: {unit==="sqm"?Math.round(cell.value*100)/100:cell.value}{unit==="sqm"?" sqm":""}</span>)}
    </div>
  </div>;
}
