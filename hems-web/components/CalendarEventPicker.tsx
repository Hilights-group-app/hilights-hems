"use client";

import { useEffect,useMemo,useState } from "react";
import { CalendarDays,ChevronDown,ChevronLeft,ChevronRight,Loader2,RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getUserId } from "@/lib/authStore";
import { isOffline } from "@/lib/offline";
import { CALENDAR_EVENT_SELECT,CALENDAR_EVENTS_EVENT,CALENDAR_SETUP_MESSAGE,calendarEventMatchesType,calendarSearchPattern,calendarSetupMissing,type CalendarEvent,type CalendarEventType } from "@/lib/calendarEvents";
import { scheduleDateLabel } from "@/lib/eventSchedule";

const PAGE_SIZE=50;
export default function CalendarEventPicker({owner,value,onChange,listType,disabled=false}:{owner:string;value:CalendarEvent|null;onChange:(event:CalendarEvent|null)=>void;listType:CalendarEventType;disabled?:boolean}) {
  const client=useMemo(()=>createClient(),[]);
  const [query,setQuery]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0),[revision,setRevision]=useState(0);
  const [rows,setRows]=useState<CalendarEvent[]>([]),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{const timer=window.setTimeout(()=>{setSearch(query.trim());setPage(0);},250);return()=>window.clearTimeout(timer);},[query]);
  useEffect(()=>{const refresh=()=>setRevision(previous=>previous+1);window.addEventListener(CALENDAR_EVENTS_EVENT,refresh);return()=>window.removeEventListener(CALENDAR_EVENTS_EVENT,refresh);},[]);
  useEffect(()=>{
    const abort=new AbortController();let current=true;
    const valid=()=>current&&owner===getUserId();
    const timer=window.setTimeout(()=>abort.abort(),20000);setLoading(true);setError("");setRows([]);setMore(false);
    void(async()=>{
      try{
        if(!owner||isOffline())throw new Error("Connect online to choose an agenda event.");
        let request=client.from("hems_calendar_events").select(CALENDAR_EVENT_SELECT).order("start_date",{ascending:false}).order("id",{ascending:true})
          .or(`event_type.eq.${listType},event_type.is.null`)
          .range(page*PAGE_SIZE,(page+1)*PAGE_SIZE).abortSignal(abort.signal);
        if(search)request=request.ilike("title",calendarSearchPattern(search));
        const result=await request;if(result.error)throw result.error;
        if(!valid())return;const events=(result.data||[]) as CalendarEvent[];
        setRows(events.slice(0,PAGE_SIZE).filter(event=>calendarEventMatchesType(event,listType)));setMore(events.length>PAGE_SIZE);
      }catch(failure){if(valid())setError(calendarSetupMissing(failure)?CALENDAR_SETUP_MESSAGE:isOffline()?"Connect online to choose an agenda event.":"Could not load events. Retry, or create an unlinked list.");}
      finally{window.clearTimeout(timer);if(valid())setLoading(false);}
    })();
    return()=>{current=false;abort.abort();window.clearTimeout(timer);};
  },[client,owner,listType,search,page,revision]);
  const selected=value&&calendarEventMatchesType(value,listType)?value:null;
  const choices=owner===getUserId()?selected&&!rows.some(row=>row.id===selected.id)?[selected,...rows]:rows:[];
  return <div className="space-y-2 rounded-xl border border-red-100 bg-red-50/40 p-2.5" data-calendar-event-picker>
    <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-gray-600">Event from Schedule</span><button type="button" disabled={disabled||loading} aria-label="Refresh events" onClick={()=>setRevision(previous=>previous+1)} className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-500 disabled:opacity-40"><RefreshCw size={12} /></button></div>
    <label className="block text-[10px] font-semibold text-gray-600"><span className="sr-only">Search agenda events</span>
      <input type="search" value={query} disabled={disabled} onChange={event=>setQuery(event.target.value)} placeholder="Search event name…" className="mt-1.5 h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-base font-normal sm:text-[11px]" />
    </label>
    <div className="relative"><CalendarDays size={12} className="pointer-events-none absolute left-2 top-3 text-gray-500" />
      <select aria-label="Event from Schedule" value={selected?.id||""} disabled={disabled||loading||Boolean(error)} onChange={event=>onChange(choices.find(row=>row.id===event.target.value)||null)}
        className="h-9 w-full appearance-none rounded-lg border border-gray-200 bg-white pl-7 pr-7 text-base text-gray-700 sm:text-[11px]">
        <option value="">No agenda event / manual entry</option>
        {choices.map(row=><option key={row.id} value={row.id}>{row.title} · {scheduleDateLabel(row.start_date)}{row.end_date!==row.start_date?` – ${scheduleDateLabel(row.end_date)}`:""}{!row.event_type?" · Legacy":""}</option>)}
      </select><ChevronDown size={12} className="pointer-events-none absolute right-2 top-3 text-gray-500" />
    </div>
    {loading?<p role="status" className="flex items-center gap-1 text-[10px] text-gray-500"><Loader2 size={11} className="animate-spin" />Loading events…</p>:null}
    {error?<div><p role="alert" className="text-[10px] text-red-700">{error}</p><button type="button" disabled={disabled||loading} onClick={()=>setRevision(previous=>previous+1)} className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold"><RefreshCw size={11} />Retry events</button></div>:null}
    {!loading&&!error&&!rows.length?<p className="text-[10px] text-gray-500">No matching events. Add one in Event Schedule, or use manual entry.</p>:null}
    {(page>0||more)?<div className="flex items-center justify-between gap-2 text-[10px]"><button type="button" disabled={disabled||loading||page===0} onClick={()=>setPage(previous=>previous-1)} className="flex items-center gap-1 disabled:opacity-40"><ChevronLeft size={11} />Previous</button><span>Page {page+1}</span><button type="button" disabled={disabled||loading||!more} onClick={()=>setPage(previous=>previous+1)} className="flex items-center gap-1 disabled:opacity-40">More events<ChevronRight size={11} /></button></div>:null}
  </div>;
}
