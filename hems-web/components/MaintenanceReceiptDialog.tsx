"use client";
import { useEffect,useRef,useState } from "react";
import { createPortal } from "react-dom";
import { Loader2,PackageCheck,X } from "lucide-react";
import { getUserId,canManageEquipmentLists } from "@/lib/authStore";
import { workspaceBranch } from "@/lib/branchScope";
import { createClient } from "@/lib/supabase/client";
import { createBrowserId } from "@/lib/browserId";
import { isOffline } from "@/lib/offline";
import { useModalFocus } from "@/lib/useModalFocus";
import { maintenanceReceiptCounts,maintenanceReceiptAmount,maintenanceReceiptPayload,confirmMaintenanceReceipt,
  type MaintenanceReceiptPayload,type MaintenanceReceiptRequest } from "@/lib/maintenanceReceipt";

export default function MaintenanceReceiptDialog({request,reference,allowed,onClose,onSaved,onRefresh}:{
  request:MaintenanceReceiptRequest;reference:string;allowed:boolean;onClose:()=>void;
  onSaved:()=>Promise<boolean>;onRefresh:()=>Promise<boolean>;
}) {
  const [owner]=useState(getUserId),[branch]=useState(workspaceBranch);
  const [quantity,setQuantity]=useState(""),[saving,setSaving]=useState(false),[error,setError]=useState("");
  const [uncertain,setUncertain]=useState(false),[blocked,setBlocked]=useState(false),[confirmed,setConfirmed]=useState(false);
  const busy=useRef(false),mounted=useRef(false),pending=useRef<MaintenanceReceiptPayload|null>(null),formRef=useRef<HTMLFormElement|null>(null);
  const access=useRef(allowed);access.current=allowed;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const current=()=>mounted.current&&owner===getUserId()&&branch===workspaceBranch();
  const canClose=!saving&&!uncertain;
  useModalFocus(formRef,canClose,onClose);
  let counts:ReturnType<typeof maintenanceReceiptCounts>|null=null,amount=0;
  try{counts=maintenanceReceiptCounts(request);amount=maintenanceReceiptAmount(request,quantity);}catch{/* Inline range hint. */}
  async function refresh(){if(busy.current)return;busy.current=true;setSaving(true);try{if(await onRefresh()){if(current())onClose();}else if(current())setError("Could not refresh repair progress. Try again.");}catch{if(current())setError("Could not refresh repair progress. Try again.");}finally{busy.current=false;if(current())setSaving(false);}}
  async function save(){
    if(busy.current||blocked||confirmed)return;
    if(!current()||!access.current||!canManageEquipmentLists()){setError("Your access changed. Reopen the list.");return;}
    if(isOffline()){setError("Connect online before receiving equipment.");return;}
    let payload=pending.current;
    try{payload??=maintenanceReceiptPayload(request,quantity,createBrowserId());}catch(failure){setError((failure as Error).message);return;}
    pending.current=payload;busy.current=true;setSaving(true);setError("");
    const abort=new AbortController(),timer=window.setTimeout(()=>abort.abort(),25000);
    try{
      const result=await createClient().rpc("hems_receive_maintenance_quantity",payload).abortSignal(abort.signal);
      if(result.error)throw result.error;
      confirmMaintenanceReceipt(result.data,payload,request,branch);
      if(!current())return;setConfirmed(true);setUncertain(false);pending.current=null;
      try{if(!await onSaved())setError("Receipt saved. Refresh repair progress before receiving another batch.");}
      catch{if(current())setError("Receipt saved. Refresh repair progress before receiving another batch.");}
    }catch(failure){
      if(!current())return;
      const problem=failure as {code?:string;message?:string};
      const unknown=!problem.code||!/^[A-Z0-9]{5}$/.test(problem.code)||problem.code.startsWith("08");
      setUncertain(unknown);setBlocked(problem.code==="40001"||problem.code==="42501");
      if(!unknown)pending.current=null;
      setError(unknown?"Receipt could not be confirmed. Retry the same receipt to check its result."
        :["PGRST202","42883"].includes(problem.code||"")?"Install the maintenance quantity update in Supabase before receiving."
        :problem.message||"The receipt could not be saved.");
    }finally{window.clearTimeout(timer);busy.current=false;if(current())setSaving(false);}
  }
  if(typeof document==="undefined"||owner!==getUserId()||branch!==workspaceBranch())return null;
  return createPortal(<div role="dialog" aria-modal="true" aria-labelledby="maintenance-receipt-title" className="fixed inset-0 z-[10050] flex items-center justify-center p-3 sm:p-5">
    <button type="button" aria-label="Close receipt" disabled={!canClose} onClick={onClose} className="absolute inset-0 bg-black/50"/>
    <form ref={formRef} onSubmit={event=>{event.preventDefault();void save();}} className="relative max-h-[85dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-3"><div><h2 id="maintenance-receipt-title" className="flex items-center gap-2 text-base font-bold"><PackageCheck size={18}/>Receive from repair</h2><p className="mt-1 text-xs text-gray-500">{reference}</p></div>
        <button type="button" aria-label="Close" disabled={!canClose} onClick={onClose} className="rounded-full bg-gray-100 p-2 disabled:opacity-40"><X size={16}/></button></div>
      <div className="text-sm font-semibold">{request.display_name}{request.serial_number?<span className="mt-1 block text-xs font-normal text-gray-500">SN {request.serial_number}</span>:null}</div>
      {counts?<div className="grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-3 text-center text-[11px]"><div>Sent<strong className="mt-1 block text-base">{counts.total}</strong></div><div>Received<strong className="mt-1 block text-base">{counts.received}</strong></div><div>At repair company<strong className="mt-1 block text-base">{counts.atRepair}</strong></div></div>:null}
      <label className="block text-xs font-semibold">Quantity received now
        <input data-initial-focus type="number" inputMode="numeric" min={1} max={counts?.atRepair||1} step={1} required value={quantity}
          disabled={saving||uncertain||blocked||confirmed||!allowed} onChange={event=>{setQuantity(event.target.value);setError("");}}
          placeholder={counts?`1–${counts.atRepair}`:""} className="mt-2 h-11 w-full rounded-xl border border-gray-300 px-3 text-base outline-none focus:border-black"/>
      </label>
      {counts&&amount>0?<p aria-live="polite" className="rounded-xl bg-violet-50 p-3 text-xs text-violet-900">{counts.received+amount}/{counts.total} received · {counts.atRepair-amount} still at repair company</p>:null}
      <p className="text-xs leading-5 text-gray-500">Received equipment stays in Maintenance until the department confirms Tested.</p>
      {error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>:null}
      {confirmed||blocked?<button type="button" disabled={saving} onClick={()=>void refresh()} className="h-11 w-full rounded-xl bg-black text-xs font-semibold text-white disabled:opacity-40">Refresh repair progress</button>
        :<button type="submit" disabled={saving||!allowed||(!uncertain&&!amount)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-black text-xs font-semibold text-white disabled:opacity-40">{saving?<Loader2 size={14} className="animate-spin"/>:null}{saving?"Saving…":uncertain?"Check / Retry receipt":"Confirm Received"}</button>}
    </form>
  </div>,document.body);
}
