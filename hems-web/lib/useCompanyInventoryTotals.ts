"use client";
import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { getUserId } from "@/lib/authStore";
import { workspaceBranch } from "@/lib/branchScope";
export type CompanyStock = { record_type:string; record_id:string; local_total:number; peer_total:number; total:number; shared_verified?:boolean };
type Snapshot = { owner:string; branch:string; rows:Record<string,CompanyStock>; error:string };
const empty:Snapshot={owner:"",branch:"",rows:{},error:""};
let snapshot=empty, running:Promise<void>|null=null, generation=0, lastRead=0;
const listeners=new Set<()=>void>();
function emit(){listeners.forEach(listener=>listener());}
function reset(){generation++;snapshot={owner:getUserId()||"",branch:workspaceBranch(),rows:{},error:""};emit();}
export async function refreshCompanyInventoryTotals(){
 if(snapshot.owner!==(getUserId()||"")||snapshot.branch!==workspaceBranch())reset();
 if(running)return running;
 if(!snapshot.owner||typeof navigator!=="undefined"&&!navigator.onLine)return;
 const version=generation,owner=snapshot.owner,branch=snapshot.branch;
 running=(async()=>{
  try{
   const {data,error}=await createClient().rpc("hems_inventory_local_totals").abortSignal(AbortSignal.timeout(12000));
   if(version!==generation||owner!==getUserId()||branch!==workspaceBranch())return;
   if(error||data?.version!==1||data.branch!==branch||!Array.isArray(data.rows))throw Error("Local stock totals unavailable");
   const rows:Record<string,CompanyStock>={};
   for(const row of data.rows){
    if(!["item","matrix_model","matrix_row"].includes(row.record_type)||typeof row.record_id!=="string"||![row.local_total,row.peer_total,row.total].every(n=>Number.isSafeInteger(n)&&n>=0)||row.peer_total!==0||row.total!==row.local_total)throw Error("Invalid local stock totals");
    rows[row.record_type+":"+row.record_id]=row;
   }
   lastRead=Date.now();snapshot={owner,branch,rows,error:""};emit();
  }catch{
   if(version===generation){snapshot={...snapshot,rows:{},error:"Local totals unavailable"};emit();}
  }
 })().finally(()=>{running=null;if(listeners.size&&(snapshot.owner!==(getUserId()||"")||snapshot.branch!==workspaceBranch()||version!==generation))void refreshCompanyInventoryTotals();});
 return running;
}
/** A read already in flight may predate the write; wait for it before reading again. */
export async function refreshCompanyInventoryTotalsAfterWrite(){
 if(running)await running;
 await refreshCompanyInventoryTotals();
}
function subscribe(listener:()=>void){
 listeners.add(listener);
 let timer:ReturnType<typeof setInterval>|undefined;
 const wake=()=>{if(document.visibilityState!=="hidden"&&Date.now()-lastRead>1000)void refreshCompanyInventoryTotals();};
 // The singleton client read is shared by every mounted card.
 if(listeners.size===1){
  window.addEventListener("hems:branch-refresh",wake);window.addEventListener("hems:inventory-serialization-change",wake);window.addEventListener("focus",wake);window.addEventListener("online",wake);
  document.addEventListener("visibilitychange",wake);
  timer=setInterval(wake,20000);
  cleanup=()=>{clearInterval(timer);window.removeEventListener("hems:branch-refresh",wake);window.removeEventListener("hems:inventory-serialization-change",wake);window.removeEventListener("focus",wake);window.removeEventListener("online",wake);document.removeEventListener("visibilitychange",wake);};
 }
 if(snapshot.owner!==(getUserId()||"")||snapshot.branch!==workspaceBranch()||Date.now()-lastRead>10000)void refreshCompanyInventoryTotals();
 return()=>{listeners.delete(listener);if(!listeners.size)cleanup?.();};
}
let cleanup:(()=>void)|undefined;
export function useCompanyInventoryTotals(type?:string,id?:string){
 const state=useSyncExternalStore(subscribe,()=>snapshot,()=>empty);
 return state.owner===getUserId()&&state.branch===workspaceBranch()&&type&&id?state.rows[type+":"+id]:undefined;
}
