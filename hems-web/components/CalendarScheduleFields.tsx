"use client";

import { useEffect,useRef,useState,type KeyboardEvent } from "react";
import { CalendarDays,ChevronLeft,ChevronRight,Pencil,X,Check,Clock3 } from "lucide-react";
import { CALENDAR_PHASES,calendarDayKey,calendarPhaseLabel,calendarTimingLabel,normalizeCalendarDays,type CalendarDay,type CalendarPhase } from "@/lib/calendarDailySchedule";
import { visibleCalendarDays } from "@/lib/calendarMonthLayout";
import type { CalendarEventType } from "@/lib/calendarEvents";
import { addScheduleDays,scheduleDateLabel,scheduleMonthDays,scheduleMonthLabel,shiftScheduleMonth } from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

type EditTarget={key:string}|{phase:CalendarPhase};
export default function CalendarScheduleFields({type,days,onChange,disabled,initialDate}:{type:CalendarEventType|"";days:CalendarDay[];onChange:(days:CalendarDay[])=>void;disabled:boolean;initialDate:string}) {
  const [phase,setPhase]=useState<CalendarPhase|null>(null),[month,setMonth]=useState(initialDate.slice(0,7)),[focused,setFocused]=useState(initialDate);
  const [startTbc,setStartTbc]=useState(true),[endTbc,setEndTbc]=useState(true),[start,setStart]=useState(""),[end,setEnd]=useState(""),[nextDay,setNextDay]=useState(false);
  const [editing,setEditing]=useState<EditTarget|null>(null),[error,setError]=useState("");
  const dateButtons=useRef(new Map<string,HTMLButtonElement>());
  useEffect(()=>{setPhase(null);setEditing(null);setError("");},[type]);
  useEffect(()=>{if(document.activeElement?.hasAttribute("data-phase-date"))dateButtons.current.get(focused)?.focus();},[focused,month]);
  function openPhase(value:CalendarPhase){
    setEditing(null);setError("");
    if(phase===value){setPhase(null);return;}
    const first=days.find(day=>day.phase===value)?.date||initialDate;
    setMonth(first.slice(0,7));setFocused(first);setPhase(value);
  }
  function toggleDate(date:string){
    if(disabled||!phase)return;
    try{
      const found=days.some(day=>day.phase===phase&&day.date===date);
      const next=found?days.filter(day=>day.phase!==phase||day.date!==date):[...days,{phase,date,start_time:null,end_time:null,end_next_day:false}];
      onChange(next.length?normalizeCalendarDays(type,next):[]);setFocused(date);setError("");
    }catch(failure){setError((failure as Error).message);}
  }
  function moveMonth(amount:number){const next=shiftScheduleMonth(month,amount);setMonth(next);setFocused(`${next}-01`);}
  function moveDay(event:KeyboardEvent<HTMLButtonElement>,date:string){
    const weekday=(new Date(`${date}T12:00:00Z`).getUTCDay()+6)%7;
    const moves:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-weekday,End:6-weekday};
    if(!(event.key in moves))return;event.preventDefault();const next=addScheduleDays(date,moves[event.key]);setFocused(next);setMonth(next.slice(0,7));
  }
  function edit(target:EditTarget,day?:CalendarDay){
    setEditing(target);setStartTbc(!day?.start_time);setEndTbc(!day?.end_time);setStart(day?.start_time||"");setEnd(day?.end_time||"");setNextDay(day?.end_next_day||false);setError("");
  }
  function applyTiming(){
    if(!editing||disabled)return;
    try{onChange(normalizeCalendarDays(type,days.map(day=>("key"in editing?calendarDayKey(day)===editing.key:day.phase===editing.phase)?{...day,start_time:startTbc?null:start,end_time:endTbc?null:end,end_next_day:nextDay}:day)));setEditing(null);setError("");}
    catch(failure){setError((failure as Error).message);}
  }
  const phases=type?CALENDAR_PHASES[type]:[],dates=visibleCalendarDays(scheduleMonthDays(month),month),phaseDays=days.filter(day=>day.phase===phase);
  return <section className={styles.dailyFields} aria-label="Daily schedule">
    <div className={styles.scheduleTitle}><strong>Dates &amp; timing</strong></div>
    {!disabled?<div className={styles.phaseButtons}>{phases.map(value=><button key={value} type="button" className={styles.phaseButton} data-phase={value} aria-expanded={phase===value} aria-controls={`schedule-picker-${value}`} onClick={()=>openPhase(value)}><CalendarDays size={13} /><span>{calendarPhaseLabel(value)} dates</span><small>{days.filter(day=>day.phase===value).length||"—"}</small></button>)}</div>:null}
    {!type?<p className={styles.formHint}>Choose the event type first.</p>:null}
    {phase&&!disabled?<div id={`schedule-picker-${phase}`} className={styles.datePicker} aria-label={`${calendarPhaseLabel(phase)} dates`}>
      <div className={styles.pickerTitle}><strong>{calendarPhaseLabel(phase)} dates</strong><button type="button" aria-label="Close date selection" onClick={()=>setPhase(null)}><X size={14} /></button></div>
      <div className={styles.pickerMonth}><button type="button" aria-label="Previous date-picker month" onClick={()=>moveMonth(-1)}><ChevronLeft size={14} /></button><strong aria-live="polite">{scheduleMonthLabel(month)}</strong><button type="button" aria-label="Next date-picker month" onClick={()=>moveMonth(1)}><ChevronRight size={14} /></button></div>
      <div className={styles.pickerWeekdays} aria-hidden="true">{["M","T","W","T","F","S","S"].map((value,index)=><span key={index}>{value}</span>)}</div>
      <div className={styles.pickerDays}>{dates.map(date=>{
        const chosen=phaseDays.some(day=>day.date===date);
        return <button key={date} type="button" data-phase-date={date} ref={node=>{if(node)dateButtons.current.set(date,node);else dateButtons.current.delete(date);}}
          className={`${date.startsWith(month)?"":styles.pickerOtherMonth} ${chosen?styles.pickerChosen:""}`}
          aria-label={`${calendarPhaseLabel(phase)} ${scheduleDateLabel(date)}`} aria-pressed={chosen} tabIndex={date===focused?0:-1}
          onClick={()=>toggleDate(date)} onKeyDown={event=>moveDay(event,date)}>{Number(date.slice(-2))}</button>;
      })}</div>
      <p className={styles.formHint}>Tap dates to select / unselect · {phaseDays.length} selected</p>
      <div className={styles.pickerActions}>{phaseDays.length?<button type="button" className={styles.button} onClick={()=>edit({phase})}><Clock3 size={12} />Set same timing</button>:null}<button type="button" className={styles.button} onClick={()=>setPhase(null)}><Check size={12} />Done</button></div>
    </div>:null}
    {editing&&!disabled?<div className={styles.inlineTiming}>
      <strong>{"key"in editing?"Edit timing":`${calendarPhaseLabel(editing.phase)} · all selected dates`}</strong>
      <div className={styles.timingGrid}>
        <div><label className={styles.field}>Start time<input aria-label="Start time" type="time" value={start} disabled={startTbc} onChange={event=>setStart(event.target.value)} /></label><label className={styles.tbcToggle}><input type="checkbox" checked={startTbc} onChange={event=>setStartTbc(event.target.checked)} />TBC</label></div>
        <div><label className={styles.field}>End time<input aria-label="End time" type="time" value={end} disabled={endTbc} onChange={event=>setEnd(event.target.value)} /></label><label className={styles.tbcToggle}><input type="checkbox" checked={endTbc} onChange={event=>setEndTbc(event.target.checked)} />TBC</label></div>
      </div>
      <label className={styles.tbcToggle}><input type="checkbox" checked={nextDay} onChange={event=>setNextDay(event.target.checked)} />End next day</label>
      <div className={styles.dayRowActions}><button type="button" className={styles.button} onClick={()=>setEditing(null)}>Cancel</button><button type="button" className={styles.button} onClick={applyTiming}><Check size={12} />Apply timing</button></div>
    </div>:null}
    {!days.length?<p className={styles.formHint}>Select the dates for each phase. Unknown timing stays TBC.</p>:null}
    <div className={styles.dayRows}>{days.map(day=><div key={calendarDayKey(day)} className={styles.dayRow}>
      <div className={styles.dayRowHeading}><div><strong>{calendarPhaseLabel(day.phase)}</strong><span>{scheduleDateLabel(day.date)}</span></div>{!disabled?<span className={styles.dayRowActions}><button type="button" aria-label={`Edit timing: ${calendarPhaseLabel(day.phase)} ${day.date}`} onClick={()=>edit({key:calendarDayKey(day)},day)}><Pencil size={12} /></button><button type="button" aria-label={`Remove ${calendarPhaseLabel(day.phase)} ${day.date}`} onClick={()=>{onChange(days.filter(value=>calendarDayKey(value)!==calendarDayKey(day)));setEditing(null);}}><X size={13} /></button></span>:null}</div>
      <p>{calendarTimingLabel(day)}</p>
    </div>)}</div>
    {error?<p role="alert" className={styles.formError}>{error}</p>:null}
    <p className={styles.formHint}>Dubai time · TBC = To Be Confirmed</p>
  </section>;
}
