"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { canEditReportForRoute } from "@/lib/authStore";
import { useInventoryBranch } from "@/lib/inventoryBranch";
import { isOffline } from "@/lib/offline";
import { quantityItem, quantityListTarget, type SwitchableItem } from "@/lib/itemSerialization";
import { usePendingReservations } from "@/lib/usePendingReservations";
import { ReservedForStock } from "./ReservedStockBadge";
import InventoryQuantitySummary from "./InventoryQuantitySummary";
import QuantityOnlyListAction from "./QuantityOnlyListAction";
import QuantityFixtureRows from "./QuantityFixtureRows";
import InventoryRouteLoading from "./InventoryRouteLoading";

type Report = { condition_notes:string; revision:number; updated_at:string|null };
const empty:Report={condition_notes:"",revision:0,updated_at:null};
export default function QuantityFixtureReportClient({category,subcategory,itemId}:{category:string;subcategory:string;itemId:string}) {
  const reservations=usePendingReservations();
  const branch=useInventoryBranch(),scope=`${branch}:${itemId}`;
  const [state,setState]=useState<{scope:string;item:SwitchableItem;report:Report}|null>(null);
  const [notes,setNotes]=useState(""),[error,setError]=useState(""),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[attempt,setAttempt]=useState(0);
  const current=useRef(scope),lock=useRef<string|null>(null);current.current=scope;
  useEffect(()=>{let live=true;setState(null);setError("");setSaved(false);setNotes("");setBusy(false);
    const client=createClient();
    void Promise.all([
      client.from("matrix_models").select("id,name,description,photo_data,subcategory_id,block_name,total_qty,in_use_qty,maintenance_qty,in_ksa_qty,quantity_only").eq("id",itemId).eq("quantity_only",true).maybeSingle(),
      client.from("quantity_fixture_reports").select("condition_notes,revision,updated_at").eq("model_id",itemId).maybeSingle(),
    ]).then(([model,report])=>{
      if(!live||current.current!==scope)return;
      if(model.error||report.error||!model.data)throw Error("The fixture report could not be loaded. Please retry.");
      const value=report.data as Report|null;setState({scope,item:quantityItem(model.data),report:value||empty});setNotes(value?.condition_notes||"");
    }).catch(failure=>{if(live&&current.current===scope)setError(failure.message||"The report could not be loaded.");});
    return()=>{live=false;};
  },[scope,itemId,attempt]);
  async function save(){
    if(lock.current===scope||!state||state.scope!==scope||!canEditReportForRoute(category,subcategory))return;
    if(isOffline()){setError("Reconnect before saving the report.");return;}
    if(notes.length>20000){setError("Keep the condition notes within 20,000 characters.");return;}
    const expectedScope=scope;lock.current=scope;setBusy(true);setError("");setSaved(false);
    try{
      const result=await createClient().rpc("hems_save_quantity_fixture_report",{p_model_id:itemId,p_notes:notes,p_expected_revision:state.report.revision});
      if(current.current!==expectedScope)return;
      if(result.error)throw result.error;
      const value=result.data as Report;
      if(!value||typeof value.condition_notes!=="string"||!Number.isSafeInteger(value.revision))throw Error("Save could not be confirmed. Reload the report before retrying.");
      setState({...state,report:value});setNotes(value.condition_notes);setSaved(true);
    }catch(failure){if(current.current===expectedScope)setError((failure as {message?:string}).message||"The report could not be saved. Reload before retrying.");}
    finally{if(lock.current===expectedScope)lock.current=null;if(current.current===expectedScope)setBusy(false);}
  }
  const back=`/inventory/${category}/${subcategory}`;
  if(!branch)return <InventoryRouteLoading/>;
  if(!state||state.scope!==scope)return error?<div role="alert" className="rounded-xl border border-gray-200 bg-white p-4 text-sm">{error}<button type="button" onClick={()=>setAttempt(n=>n+1)} className="ml-3 underline">Retry</button><Link href={back} className="ml-3 underline">Back</Link></div>:<InventoryRouteLoading/>;
  const editable=canEditReportForRoute(category,subcategory),item=state.item,stock=item.stock!;
  return <section className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-gray-200 bg-white">
    <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
      <Link href={back} aria-label="Back to Inventory" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-gray-200"><ArrowLeft size={15}/></Link>
      <div className="min-w-0 flex-1"><h1 className="break-words text-sm font-semibold text-gray-900">{item.name}</h1><p className="text-[10px] text-gray-500">Fixture condition report · {branch==="ksa"?"KSA":"UAE"}</p></div>
      <QuantityOnlyListAction target={quantityListTarget(item)} category={category} subcategory={subcategory} compact/>
    </header>
    <div className="space-y-4 p-4">
      <div className="flex items-start gap-3">{item.photo_url?<img src={item.photo_url} alt={item.name} className="h-14 w-14 shrink-0 rounded-lg border border-gray-100 object-contain"/>:null}<div className="min-w-0 flex-1"><InventoryQuantitySummary total={stock.total} available={reservations.index.available("matrix_model",item.id,stock.available)} maintenance={stock.maintenance}/><ReservedForStock type="matrix_model" id={item.id}/>{item.description?<p className="mt-2 whitespace-pre-wrap text-xs text-gray-500">{item.description}</p>:null}</div></div>
      <QuantityFixtureRows key={scope} itemId={itemId} total={stock.total} branch={branch} editable={editable} onStockChange={next=>setState(value=>value?.scope===scope?{...value,item:{...value.item,stock:next}}:value)} onReload={()=>{if(notes===state.report.condition_notes||window.confirm("Reload the report? Unsaved general notes will be replaced."))setAttempt(n=>n+1);}}/>
      <details className="rounded-xl border border-gray-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-gray-700">General notes</summary>
      <div className="mt-3"><label htmlFor="fixture-condition-notes" className="text-xs text-gray-600">General fixture notes</label>
        {editable?<textarea id="fixture-condition-notes" value={notes} maxLength={20000} disabled={busy} onChange={e=>{setNotes(e.target.value);setSaved(false);}} placeholder="General notes for this model…" className="mt-2 min-h-24 w-full resize-y rounded-xl border border-gray-300 p-3 text-base leading-6 text-gray-900 outline-none focus:border-red-600 sm:text-sm"/>:<p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700">{state.report.condition_notes||"No general notes yet."}</p>}
      </div>
      {state.report.updated_at?<p className="text-[10px] text-gray-500">Updated {new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:branch==="ksa"?"Asia/Riyadh":"Asia/Dubai"}).format(new Date(state.report.updated_at))}</p>:null}
      {error?<div role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}<button type="button" disabled={busy} onClick={()=>{if(!notes.trim()||window.confirm("Reload the saved report? Unsaved notes will be replaced."))setAttempt(n=>n+1);}} className="ml-2 underline">Reload report</button></div>:null}
      {editable?<div className="flex items-center justify-end gap-3">{saved?<span role="status" className="text-xs text-green-700">Saved</span>:null}<button type="button" onClick={()=>void save()} disabled={busy||notes===state.report.condition_notes} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-black px-4 text-xs font-semibold text-white disabled:opacity-40">{busy?<Loader2 size={14} className="animate-spin"/>:<Save size={14}/>}Save</button></div>:null}
      </details>
    </div>
  </section>;
}
