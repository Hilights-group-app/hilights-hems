"use client";

import { useMemo,type CSSProperties,type KeyboardEvent } from "react";
import { calendarGridLabel, layoutCalendarGridWeeks, calendarPhaseStyle } from "@/lib/calendarEventLanes";
import { scheduleDateLabel,type ScheduleEntry } from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

export default function CalendarMonthGrid({entries,days,month,selected,today,showData,loading,byDay,onSelect,onSelectEntry,onKeyDown,onDayRef,maxLanes=3,showAll=false}:{
  entries:ScheduleEntry[];days:string[];month:string;selected:string;today:string;showData:boolean;loading:boolean;
  byDay:Map<string,ScheduleEntry[]>;onSelect:(date:string)=>void;onKeyDown:(event:KeyboardEvent<HTMLButtonElement>,day:string)=>void;
  onDayRef:(day:string,node:HTMLButtonElement|null)=>void;maxLanes?:number;showAll?:boolean;onSelectEntry?:(entryId:string,date:string)=>void;
}){
  // One event needs at most one lane per week. Fit all loaded events without
  // changing source records or the existing capped layout used by other callers.
  const weeks=useMemo(()=>layoutCalendarGridWeeks(showData?entries:[],days,showAll?Math.max(1,entries.length):maxLanes),[entries,days,showData,maxLanes,showAll]);
  return <div className={styles.monthGrid} data-calendar-capacity={showAll?"all":maxLanes} style={{"--calendar-weeks":weeks.length} as CSSProperties} aria-busy={loading}>
    <div className={styles.weekdays} aria-hidden="true">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(day=><span key={day}>{day}</span>)}</div>
    <div className={styles.calendarWeeks}>{weeks.map(week=><div key={week.days[0]} data-calendar-week={week.days[0]} data-calendar-lanes={Math.max(1,week.lanes)} className={styles.calendarWeek} style={{"--calendar-lanes":Math.max(1,week.lanes),
      "--phone-calendar-event-tracks":Array.from({length:Math.max(1,week.lanes)},(_,lane)=>{
        const bars=week.bars.filter(bar=>bar.lane===lane);
        // Compact a whole lane only when every visible bar is single-line Dry Hire.
        // This variable is consumed exclusively by the phone Month rules.
        return bars.length&&bars.every(bar=>bar.phase==="dry_hire")?"minmax(0,14px)":"minmax(0,26px)";
      }).join(" ")} as CSSProperties}>
      {week.days.map((date,column)=>{
        const count=showData?byDay.get(date)?.length||0:0;
        return <button key={date} type="button" data-schedule-day={date} ref={node=>onDayRef(date,node)}
          style={{gridColumn:column+1,gridRow:"1 / -1"}} className={`${styles.day} ${date.startsWith(month)?"":styles.otherMonth} ${date===selected?styles.selectedDay:""}`}
          aria-label={`${scheduleDateLabel(date)}${date===today?", today":""}${showData&&!loading?`, ${count} ${count===1?"entry":"entries"}`:""}`}
          aria-pressed={date===selected} aria-current={date===today?"date":undefined} tabIndex={date===selected?0:-1}
          onClick={()=>onSelect(date)} onKeyDown={event=>onKeyDown(event,date)}>
          <span className={`${styles.dayNumber} ${date===today?styles.todayNumber:""}`}>{Number(date.slice(-2))}</span>
        </button>;
      })}
      {week.bars.map(bar=><button type="button" key={bar.id} data-calendar-bar={bar.entryId} data-phase={bar.phase} data-shared-day={bar.shared||undefined}
        className={`${styles.spanningBar} ${bar.continuesBefore?styles.barContinuesBefore:""} ${bar.continuesAfter?styles.barContinuesAfter:""} ${bar.joinBefore?styles.laneJoinBefore:""} ${bar.joinAfter?styles.laneJoinAfter:""}`}
        style={{...calendarPhaseStyle(entries.find(entry=>entry.id===bar.entryId)||bar.entryId,bar.phase),gridColumn:`${bar.start+1} / span ${bar.end-bar.start+1}`,gridRow:bar.lane+2,
          marginLeft:bar.startFraction?`${bar.startFraction*100}%`:undefined,marginRight:bar.endFraction<1?`${(1-bar.endFraction)*100}%`:undefined}}
        aria-label={`${bar.title}, ${bar.label}, ${scheduleDateLabel(bar.startDate)} to ${scheduleDateLabel(bar.endDate)}`}
        title={`${bar.title} · ${bar.label}`}
        onClick={event=>{
          let date=bar.startDate;
          if(event.detail>0){const rect=event.currentTarget.getBoundingClientRect();if(rect.width>0){const column=bar.start+Math.min(bar.end-bar.start,Math.max(0,Math.floor((event.clientX-rect.left)/rect.width*(bar.end-bar.start+1))));date=week.days[column];}}
          else if(selected>=bar.startDate&&selected<=bar.endDate)date=selected;
          if(onSelectEntry)onSelectEntry(bar.entryId,date);else onSelect(date);
        }}><strong>{calendarGridLabel(bar)}</strong></button>)}
      {Object.entries(week.hidden).map(([date,count])=><button key={date} type="button" className={styles.more} style={{gridColumn:week.days.indexOf(date)+1,gridRow:"-2 / -1"}} onClick={()=>onSelect(date)} aria-label={`${count} more schedule entries on ${scheduleDateLabel(date)}`}>+{count} more</button>)}
    </div>)}</div>
  </div>;
}
