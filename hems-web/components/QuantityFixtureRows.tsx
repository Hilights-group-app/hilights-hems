"use client";
import { useEffect,useRef,useState } from "react";
import { Loader2,Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { canEditReportForRoute } from "@/lib/authStore";
import { isOffline } from "@/lib/offline";
import { serializationChanged } from "@/lib/itemSerialization";
import { fixtureReportPage,readFixtureStockSnapshot,type FixtureStockSnapshot,type FixtureStock,type StockFixtureRow } from "@/lib/quantityFixtureRows";
import FixtureRowPhotos from "./FixtureRowPhotos";
import styles from "./QuantityFixtureRows.module.css";
type Draft={status:StockFixtureRow["stock_status"];notes:string;photos:string[];revision:number};
export default function QuantityFixtureRows({itemId,total,branch,editable,onReload,onStockChange}:{itemId:string;total:number;branch:"dubai"|"ksa";editable:boolean;onReload:()=>void;onStockChange?:(stock:FixtureStock)=>void}) {
  const scope=`${branch}:${itemId}`;
  const [loaded,setLoaded]=useState<{scope:string;data:FixtureStockSnapshot}|null>(null),[drafts,setDrafts]=useState<Record<number,Draft>>({});
  const [errors,setErrors]=useState<Record<number,string>>({}),[busy,setBusy]=useState<Record<number,boolean>>({}),[saved,setSaved]=useState<Record<number,boolean>>({});
  const [error,setError]=useState(""),[attempt,setAttempt]=useState(0),[page,setPage]=useState(1);
  const current=useRef(scope),mounted=useRef(true),locks=useRef(new Set<string>());current.current=scope;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{let live=true;setLoaded(null);setError("");setDrafts({});setErrors({});setBusy({});setSaved({});setPage(1);
    void createClient().rpc("hems_prepare_quantity_fixture_report",{p_model_id:itemId}).then((result:{data:unknown;error:{message:string}|null})=>{
      if(!live||current.current!==scope)return;
      if(result.error)throw result.error;
      const data=readFixtureStockSnapshot(result.data,itemId,branch);setLoaded({scope,data});onStockChange?.(data.stock);
    }).catch((failure:unknown)=>{if(live&&current.current===scope)setError((failure as {message?:string})?.message||"The fixture report could not be loaded.");});
    return()=>{live=false;};
  },[scope,itemId,attempt]);
  const data=loaded?.scope===scope?loaded.data:null,rows=new Map((data?.rows||[]).map(row=>[row.row_no,row]));
  const writing=Object.values(busy).some(Boolean);
  const originalDraft=(row:StockFixtureRow):Draft=>({status:row.stock_status,notes:row.notes,photos:row.photos,revision:row.revision});
  function change(row_no:number,patch:Partial<Draft>){const row=rows.get(row_no);if(!row)return;
    setDrafts(values=>({...values,[row_no]:{...(values[row_no]||originalDraft(row)),...patch}}));setSaved(values=>({...values,[row_no]:false}));
  }
  async function save(row_no:number,status?:StockFixtureRow["stock_status"]){
    if(locks.current.has(scope)||writing||!editable||!canEditReportForRoute("lighting","lighting-fixtures")||!data)return;
    if(isOffline()){setErrors(values=>({...values,[row_no]:"Reconnect before saving."}));return;}
    const row=rows.get(row_no);if(!row)return;const value={...(drafts[row_no]||originalDraft(row)),...(status?{status}:{})};
    const expectedScope=scope;locks.current.add(scope);setBusy(values=>({...values,[row_no]:true}));setErrors(values=>({...values,[row_no]:""}));setSaved(values=>({...values,[row_no]:false}));
    try{
      const result=await createClient().rpc("hems_save_quantity_fixture_stock_row",{p_model_id:itemId,p_row_no:row_no,p_status:value.status,p_notes:value.notes,p_photos:value.photos,p_expected_revision:value.revision,p_expected_stock:data.stock});
      if(!mounted.current||current.current!==expectedScope)return;
      if(result.error)throw result.error;
      const next=readFixtureStockSnapshot(result.data,itemId,branch);setLoaded({scope,data:next});onStockChange?.(next.stock);
      setDrafts(values=>{const updated={...values};delete updated[row_no];return updated;});setSaved(values=>({...values,[row_no]:true}));serializationChanged();
    }catch(failure){if(mounted.current&&current.current===expectedScope)setErrors(values=>({...values,[row_no]:(failure as {message?:string}).message||"The row could not be saved."}));}
    finally{locks.current.delete(scope);if(mounted.current&&current.current===expectedScope)setBusy(values=>({...values,[row_no]:false}));}
  }
  const range=fixtureReportPage(data?.stock.total??total,page),archived=(data?.rows||[]).filter(row=>row.row_no>range.count);
  if(!data)return <div className={styles.root}><div className={styles.toolbar}><h2>Fixture report</h2>{error?<div role="alert">{error}<button type="button" className={styles.reload} onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>:<span role="status">Loading fixture IDs…</span>}</div></div>;
  return <section className={styles.root} aria-label="Fixture status rows">
    <div className={styles.toolbar}><div><h2>Fixture report · {range.count}</h2><p>{data.stock.maintenance} Maintenance · {data.stock.available} Available in Inventory</p><p>Status changes save immediately. Save State and Photos with the row’s save icon.</p></div><button type="button" disabled={writing} className={styles.reload} onClick={()=>{if(!Object.keys(drafts).length||window.confirm("Reload the report? Unsaved State / Photo changes will be replaced."))onReload();}}>Reload</button></div>
    <div className={styles.head} aria-hidden="true"><span>ID</span><span>Status</span><span className={styles.notesHeading}>State</span><span>Photos</span><span/></div>
    {range.count?Array.from({length:range.end-range.start+1},(_,offset)=>{
      const row_no=range.start+offset,original=rows.get(row_no)!;const value=drafts[row_no]||originalDraft(original);
      const dirty=value.notes!==original.notes||value.status!==original.stock_status||JSON.stringify(value.photos)!==JSON.stringify(original.photos);
      return <div className={styles.row} data-fixture-report-row={row_no} key={row_no}>
        <span className={styles.number} aria-label={`Fixture ID ${row_no}`}>{String(row_no).padStart(3,"0")}</span>
        {editable?<select className={styles.condition} aria-label={`Status for fixture ${row_no}`} disabled={writing} value={original.stock_status} onChange={event=>void save(row_no,event.target.value as StockFixtureRow["stock_status"])}><option value="available">Available</option><option value="maintenance">Maintenance</option></select>:<span className={styles.readCondition}>{original.stock_status==="maintenance"?"Maintenance":"Available"}</span>}
        <div className={styles.notes}>{editable?<textarea aria-label={`State for fixture ${row_no}`} value={value.notes} rows={1} maxLength={4000} disabled={busy[row_no]} placeholder="State / fault description…" onChange={event=>change(row_no,{notes:event.target.value})}/>:value.notes?<p>{value.notes}</p>:null}{errors[row_no]?<p className={styles.error} role="alert">{errors[row_no]}</p>:null}{saved[row_no]?<p className={styles.saved} role="status">Saved</p>:null}</div>
        <div className={styles.photos}><FixtureRowPhotos rowNo={row_no} photos={value.photos} editable={editable} disabled={writing} onBusy={working=>{setBusy(values=>({...values,[row_no]:working}));if(working)locks.current.add(scope);else locks.current.delete(scope);}} onChange={photos=>change(row_no,{photos})}/></div>
        <div className={styles.action}>{editable?<button type="button" aria-label={`Save fixture ${row_no}`} title="Save State and Photos" disabled={writing||!dirty} onClick={()=>void save(row_no)}>{busy[row_no]?<Loader2 size={13} className="animate-spin"/>:<Save size={13}/>}</button>:null}</div>
      </div>;
    }):<p className={styles.archive}>No fixtures in this branch.</p>}
    {range.pages>1?<div className={styles.pagination}><span>{range.start}–{range.end} of {range.count}</span><div><button type="button" disabled={writing||range.current===1} onClick={()=>setPage(range.current-1)}>Previous</button> <button type="button" disabled={writing||range.current===range.pages} onClick={()=>setPage(range.current+1)}>Next</button></div></div>:null}
    {archived.length?<details className={styles.archive}><summary>Earlier IDs outside current quantity · {archived.length}</summary>{archived.map(row=><p key={row.row_no}>ID {String(row.row_no).padStart(3,"0")} · {row.stock_status}{row.notes?` · ${row.notes}`:""}</p>)}</details>:null}
  </section>;
}
