"use client";

import {useEffect,useRef,useState} from "react";
import {FileDown,Loader2,X} from "lucide-react";
import type {ScheduleEntry} from "@/lib/eventSchedule";
import {getUserId} from "@/lib/authStore";
import {isOffline} from "@/lib/offline";
import styles from "./EventSchedule.module.css";

export default function EventSchedulePdfButton({entries,month,type,owner,updatedAt,disabled}:{
  entries:ScheduleEntry[];month:string;type:string;owner:string;updatedAt:number;disabled:boolean;
}) {
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  const request=useRef<AbortController|null>(null),active=useRef(true),running=useRef(false);
  useEffect(()=>{active.current=true;setNotice("");return()=>{active.current=false;request.current?.abort();};},[owner,month,type,disabled]);
  async function download(){
    if(running.current||disabled)return;
    if(!owner||getUserId()!==owner){setNotice("Sign in and refresh Event Schedule before exporting.");return;}
    if(isOffline()){setNotice("Connect online and refresh Event Schedule before exporting.");return;}
    running.current=true;setBusy(true);setNotice("");
    const controller=new AbortController();request.current=controller;
    const timer=setTimeout(()=>controller.abort(),20000);
    try{
      // Reuse the verified visible snapshot; no extra event/stock/profile reads.
      const {makeEventSchedulePdf}=await import("@/lib/eventSchedulePdf");
      controller.signal.throwIfAborted();
      const result=await makeEventSchedulePdf({entries,month,type,updatedAt,generatedAt:new Date()},controller.signal);
      if(!active.current||request.current!==controller||controller.signal.aborted||getUserId()!==owner||isOffline())return;
      result.pdf.save(result.fileName);
      if(result.summarized)setNotice("One-page PDF saved. Crowded dates are marked +more; open Day events for their full details.");
    }catch(error:unknown){
      if(active.current&&request.current===controller&&getUserId()===owner)setNotice(controller.signal.aborted?"PDF cancelled. Refresh and try again.":error instanceof Error?error.message:"The calendar PDF could not be created.");
    }finally{
      clearTimeout(timer);running.current=false;
      if(request.current===controller){request.current=null;if(active.current)setBusy(false);}
    }
  }
  return <div className={styles.pdfAction}>
    <button type="button" className={styles.button} disabled={disabled||busy} aria-busy={busy} aria-label="Save Event Schedule PDF" title="Save month as a one-page PDF" onClick={()=>void download()}>
      {busy?<Loader2 size={16} className="animate-spin" aria-hidden="true"/>:<FileDown size={16} aria-hidden="true"/>}<span>{busy?"Preparing…":"Save PDF"}</span>
    </button>
    {notice?<div className={styles.pdfNotice} role="status"><button type="button" aria-label="Dismiss PDF message" onClick={()=>setNotice("")}><X size={14}/></button>{notice}</div>:null}
  </div>;
}
