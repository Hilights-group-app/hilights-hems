"use client";

import { useEffect,useMemo,useRef,useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createBrowserId } from "@/lib/browserId";
import { isOffline } from "@/lib/offline";
import { CALENDAR_EVENTS_EVENT,calendarSetupMissing,type CalendarEvent } from "@/lib/calendarEvents";
import { CALENDAR_DAILY_SETUP_MESSAGE,calendarDailyPayload,calendarSingleDateMarkers,normalizeCalendarDays,type CalendarDailyForm,type CalendarEditor } from "@/lib/calendarDailySchedule";
import { calendarDetailPayload } from "@/lib/calendarLocation";

const empty=():CalendarDailyForm=>({type:"local_event",title:"",venue:"",client_name:"",location_url:"",note:"",days:[]});
function formFromEditor(value:CalendarEditor):CalendarDailyForm {
  const event=value.event;
  return {type:event.event_type||"",title:event.title,venue:event.venue,client_name:event.client_name||"",location_url:event.location_url||"",note:event.note,
    days:event.schedule_mode==="daily"?normalizeCalendarDays(event.event_type||"",value.days):calendarSingleDateMarkers(event)};
}
function isEditor(value:unknown):value is CalendarEditor {
  const data=value as CalendarEditor|null;
  return Boolean(data?.event?.id&&Array.isArray(data.days)&&typeof data.can_edit==="boolean");
}

/** Owns create and editor state above portals, so viewport changes do not lose it. */
export function useCalendarEventForm(owner:string,selectedDate:string,onSaved:(event:CalendarEvent,mode:"create"|"edit")=>void,allowed=false) {
  const client=useMemo(()=>createClient(),[]);
  const [form,setForm]=useState<CalendarDailyForm>(empty),[editor,setEditor]=useState<CalendarEditor|null>(null);
  const [saving,setSaving]=useState(false),[loadingEditor,setLoadingEditor]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
  const [uncertain,setUncertain]=useState(false),[blocked,setBlocked]=useState(false);
  const context=useRef({owner,onSaved,allowed});context.current={owner,onSaved,allowed};
  const mounted=useRef(false),busy=useRef(false),request=useRef<{id:string;fingerprint:string}|null>(null);
  const writeAbort=useRef<AbortController|null>(null),readAbort=useRef<AbortController|null>(null),readVersion=useRef(0),baseline=useRef(JSON.stringify(empty()));
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;++readVersion.current;writeAbort.current?.abort();readAbort.current?.abort();};},[]);
  useEffect(()=>{
    writeAbort.current?.abort();readAbort.current?.abort();++readVersion.current;
    request.current=null;busy.current=false;baseline.current=JSON.stringify(empty());
    setForm(empty());setEditor(null);setError("");setSuccess("");setUncertain(false);setBlocked(false);setSaving(false);setLoadingEditor(false);
  },[owner]);
  useEffect(()=>{
    if(!allowed&&busy.current){
      writeAbort.current?.abort();busy.current=false;setSaving(false);setUncertain(true);
      setError("Calendar write access changed. Confirm permissions before retrying this save.");
    }
  },[allowed]);
  const canCreate=Boolean(owner)&&allowed;
  const canEdit=canCreate&&(!editor||editor.can_edit);
  const dirty=JSON.stringify(form)!==baseline.current;
  function update<K extends keyof CalendarDailyForm>(key:K,value:CalendarDailyForm[K]) {
    if(busy.current||uncertain||blocked||!canEdit||loadingEditor)return;
    setForm(previous=>key==="type"?{...previous,type:value as CalendarDailyForm["type"],days:[],client_name:value==="dry_hire"?"":previous.client_name}:{...previous,[key]:value});
    setError("");setSuccess("");
  }
  function mayDiscard() {
    if(busy.current||uncertain)return false;
    return !dirty||window.confirm("Discard the unsaved schedule changes?");
  }
  function newEvent() {
    if(!canCreate)return false;
    if(!mayDiscard())return false;
    readAbort.current?.abort();++readVersion.current;request.current=null;baseline.current=JSON.stringify(empty());
    setForm(empty());setEditor(null);setError("");setSuccess("");setUncertain(false);setBlocked(false);setLoadingEditor(false);
    return true;
  }
  async function openEditor(eventId:string) {
    if(!owner||!mayDiscard())return;
    if(isOffline()){setError("Connect online to open the latest schedule.");return;}
    readAbort.current?.abort();const abort=new AbortController();readAbort.current=abort;
    const version=++readVersion.current,captured=owner;
    const current=()=>mounted.current&&captured===context.current.owner&&version===readVersion.current;
    setLoadingEditor(true);setError("");setSuccess("");
    const timer=window.setTimeout(()=>abort.abort(),20000);
    try{
      const result=await client.rpc("hems_calendar_event_schedule",{p_event_id:eventId}).abortSignal(abort.signal);
      if(result.error)throw result.error;
      if(!isEditor(result.data)||result.data.event.id!==eventId)throw new Error("This event could not be loaded. Refresh the calendar.");
      const next=formFromEditor(result.data);
      if(!current())return;
      request.current=null;baseline.current=JSON.stringify(next);
      setEditor(result.data);setForm(next);setBlocked(false);setUncertain(false);
    }catch(failure:unknown){
      if(current())setError(calendarSetupMissing(failure)?CALENDAR_DAILY_SETUP_MESSAGE:(failure as Error).message||"Could not load the schedule.");
    }finally{window.clearTimeout(timer);if(current())setLoadingEditor(false);}
  }
  async function save() {
    if(busy.current||!owner||!canEdit||blocked||loadingEditor)return;
    if(isOffline()){setError("Connect online before saving the schedule.");return;}
    let payload:ReturnType<typeof calendarDailyPayload>&ReturnType<typeof calendarDetailPayload>;
    try{payload={...calendarDailyPayload(form),...calendarDetailPayload(form.type,form.client_name,form.location_url)};}catch(failure){setError((failure as Error).message);return;}
    const mode=editor?"edit":"create",eventId=editor?.event.id||"",expected=editor?.event.schedule_revision||0;
    const captured=owner,fingerprint=JSON.stringify({owner,mode,eventId,expected,...payload});
    if(request.current?.fingerprint!==fingerprint){
      if(uncertain){setError("Confirm the previous save before changing its details.");return;}
      request.current={id:createBrowserId(),fingerprint};
    }
    const id=request.current.id,abort=new AbortController();writeAbort.current=abort;
    const current=()=>mounted.current&&captured===context.current.owner&&context.current.allowed&&writeAbort.current===abort;
    busy.current=true;setSaving(true);setError("");setSuccess("");
    const timer=window.setTimeout(()=>abort.abort(),25000);
    try{
      const result=mode==="create"
        ?await client.rpc("hems_create_calendar_event_details",{...payload,p_request_id:id}).abortSignal(abort.signal)
        :await client.rpc("hems_save_calendar_event_full_details",{p_event_id:eventId,p_expected_revision:expected,p_request_id:id,p_event_type:payload.p_event_type,p_days:payload.p_days,p_client_name:payload.p_client_name,p_venue:payload.p_venue,p_location_url:payload.p_location_url,p_title:payload.p_title,p_note:payload.p_note}).abortSignal(abort.signal);
      if(result.error)throw result.error;
      if(!isEditor(result.data)||result.data.event.id!==(eventId||id)||result.data.request_id!==id||result.data.saved_revision!==(mode==="create"?0:expected+1)||result.data.event.schedule_mode!=="daily")
        throw new Error("The save result could not be confirmed.");
      if(!current())return;
      request.current=null;setUncertain(false);setBlocked(false);
      if(mode==="edit"){
        const next=formFromEditor(result.data);baseline.current=JSON.stringify(next);setEditor(result.data);setForm(next);
      }else{
        const next={...empty(),type:form.type};baseline.current=JSON.stringify(next);setForm(next);
      }
      setSuccess((result.data.event.schedule_revision||0)>(result.data.saved_revision||0)
        ?"Your save was recorded. Newer changes are shown; review them before editing."
        :mode==="create"?"Event added to the calendar.":"Schedule saved.");
      window.dispatchEvent(new Event(CALENDAR_EVENTS_EVENT));
      context.current.onSaved(result.data.event,mode);
    }catch(failure:unknown){
      if(!current())return;
      const problem=failure as {code?:string;message?:string};
      const unknown=!calendarSetupMissing(failure)&&(!problem.code||!/^[A-Z0-9]{5}$/.test(problem.code)||problem.code.startsWith("08"));
      setUncertain(unknown);setBlocked(problem.code==="40001");
      setError(calendarSetupMissing(failure)?CALENDAR_DAILY_SETUP_MESSAGE:unknown
        ?"Save could not be confirmed. Check / Retry save with the same details to avoid duplicates."
        :problem.message||"The schedule could not be saved.");
    }finally{window.clearTimeout(timer);if(current()){busy.current=false;setSaving(false);writeAbort.current=null;}}
  }
  return {form,editor,update,save,newEvent,openEditor,canEdit,canCreate,dirty,saving,loadingEditor,error,success,uncertain,blocked,selectedDate};
}
