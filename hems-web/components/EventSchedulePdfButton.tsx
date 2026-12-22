"use client";
import { workspaceBranch } from "@/lib/branchScope";

import {useEffect,useId,useRef,useState,type KeyboardEvent} from "react";
import {Check,ChevronDown,FileDown,Loader2,X} from "lucide-react";
import {SCHEDULE_TYPE_OPTIONS,type ScheduleEntry,type ScheduleFilter} from "@/lib/eventSchedule";
import type {SchedulePdfPeriod} from "@/lib/eventSchedulePdf";
import {getUserId} from "@/lib/authStore";
import {isOffline} from "@/lib/offline";
import styles from "./EventSchedule.module.css";

export default function EventSchedulePdfButton({entries,month,type,owner,updatedAt,disabled}:{
  entries:ScheduleEntry[];month:string;type:ScheduleFilter;owner:string;updatedAt:number;disabled:boolean;
}) {
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[menuOpen,setMenuOpen]=useState(false);
  const [period,setPeriod]=useState<SchedulePdfPeriod>("season");
  const menuId=useId();
  const wrapper=useRef<HTMLDivElement|null>(null),trigger=useRef<HTMLButtonElement|null>(null),menu=useRef<HTMLDivElement|null>(null);
  const request=useRef<AbortController|null>(null),active=useRef(true),running=useRef(false);
  useEffect(()=>{active.current=true;setNotice("");setMenuOpen(false);setPeriod("season");return()=>{active.current=false;request.current?.abort();};},[owner,month,type,disabled]);
  useEffect(()=>{
    if(!menuOpen)return;
    menu.current?.querySelector<HTMLButtonElement>(`[data-pdf-period="${period}"]`)?.focus();
    const outside=(event:PointerEvent)=>{if(!wrapper.current?.contains(event.target as Node))setMenuOpen(false);};
    document.addEventListener("pointerdown",outside);
    return()=>document.removeEventListener("pointerdown",outside);
  },[menuOpen,period]);

  function closeMenu(){setMenuOpen(false);trigger.current?.focus();}
  function menuKeys(event:KeyboardEvent<HTMLDivElement>){
    if(event.key==="Escape"&&menuOpen){event.preventDefault();event.stopPropagation();closeMenu();return;}
    if(!["ArrowDown","ArrowUp",...(menuOpen?["Home","End"]:[])].includes(event.key))return;
    event.preventDefault();
    if(!menuOpen){if(!disabled&&!busy)setMenuOpen(true);return;}
    const buttons=Array.from(menu.current?.querySelectorAll<HTMLButtonElement>("button")||[]);
    const current=buttons.findIndex(button=>button===document.activeElement);
    const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:(current+(event.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
    buttons[next]?.focus();
  }
  async function download(exportType:ScheduleFilter){
    if(running.current||disabled)return;
    if(!owner||getUserId()!==owner){setNotice("Sign in and refresh Event Schedule before exporting.");return;}
    if(isOffline()){setNotice("Connect online and refresh Event Schedule before exporting.");return;}
    running.current=true;setBusy(true);setNotice("");
    const controller=new AbortController();request.current=controller;
    const timer=setTimeout(()=>controller.abort(),45000);
    try{
      // Export the chosen type from the complete verified season snapshot.
      const {makeEventSchedulePdf}=await import("@/lib/eventSchedulePdf");
      controller.signal.throwIfAborted();
      const result=await makeEventSchedulePdf({entries,month,type:exportType,period,updatedAt,generatedAt:new Date(),branch:workspaceBranch()},controller.signal);
      if(!active.current||request.current!==controller||controller.signal.aborted||getUserId()!==owner||isOffline())return;
      result.pdf.save(result.fileName);
      if(result.summarized)setNotice(period==="upcoming"?"Coming Events PDF saved.":"Season PDF saved.");
    }catch(error:unknown){
      if(active.current&&request.current===controller&&getUserId()===owner)setNotice(controller.signal.aborted?"PDF cancelled. Refresh and try again.":error instanceof Error?error.message:"The calendar PDF could not be created.");
    }finally{
      clearTimeout(timer);running.current=false;
      if(request.current===controller){request.current=null;if(active.current)setBusy(false);}
    }
  }
  return <div ref={wrapper} className={styles.pdfAction} onKeyDown={menuKeys}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setMenuOpen(false);}}>
    <button ref={trigger} type="button" className={`${styles.button} ${styles.pdfButton}`} disabled={disabled||busy} aria-busy={busy}
      aria-label="Save Event Schedule PDF" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuOpen?menuId:undefined}
      title="Choose Full Season or Coming Events, then the event type to save as PDF" onClick={()=>{if(!disabled&&!busy)setMenuOpen(value=>!value);}}>
      {busy?<Loader2 size={16} className="animate-spin" aria-hidden="true"/>:<FileDown size={16} aria-hidden="true"/>}<span>{busy?"Preparing…":"Save PDF"}</span><ChevronDown size={12} aria-hidden="true"/>
    </button>
    {menuOpen?<div ref={menu} id={menuId} role="menu" aria-label="Save PDF options" className={styles.pdfMenu}>
      <span className={styles.pdfMenuHeading}>Period</span>
      <div role="group" aria-label="PDF period">
        {([{value:"season",label:"Full Season"},{value:"upcoming",label:"Coming Events"}] as const).map(option=><button key={option.value}
          type="button" role="menuitemradio" tabIndex={-1} className={styles.pdfPeriodOption} aria-checked={period===option.value}
          data-pdf-period={option.value} disabled={disabled||busy} title={option.value==="upcoming"?"Ongoing and future events in the selected season":"All events in the selected season"}
          onClick={()=>setPeriod(option.value)}><span className={styles.pdfPeriodCheck} aria-hidden="true">{period===option.value?<Check size={13}/>:null}</span>{option.label}</button>)}
      </div>
      <div role="separator" className={styles.pdfMenuSeparator}/>
      <span className={styles.pdfMenuHeading}>Save as</span>
      <div role="group" aria-label="PDF event type">
        {SCHEDULE_TYPE_OPTIONS.map(option=><button key={option.value} type="button" role="menuitem" tabIndex={-1}
          data-pdf-type={option.value} disabled={disabled||busy} onClick={()=>{closeMenu();void download(option.value);}}>{option.label}</button>)}
      </div>
    </div>:null}
    {notice?<div className={styles.pdfNotice} role="status"><button type="button" aria-label="Dismiss PDF message" onClick={()=>setNotice("")}><X size={14}/></button>{notice}</div>:null}
  </div>;
}
