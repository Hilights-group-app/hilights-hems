import type { CalendarEvent, CalendarEventType } from "./calendarEvents";

export const CALENDAR_DAILY_SETUP_MESSAGE="Run event-schedule-layout.sql in Supabase to enable client names, Maps links and schedule editing.";
export const CALENDAR_FULL_EVENT_SELECT="id,title,venue,start_date,end_date,note,created_by,created_by_name,created_at,event_type,show_date,schedule_mode,schedule_revision";
export const CALENDAR_DETAIL_EVENT_SELECT=`${CALENDAR_FULL_EVENT_SELECT},client_name,location_url`;
export const CALENDAR_DAY_SELECT="event_id,phase,event_date,start_time,end_time,end_next_day";
export const MAX_CALENDAR_DAYS=366;
export const CALENDAR_PHASES={local_event:["setup","rehearsal","show","dismantling"],dry_hire:["collection","return"]} as const;
export type CalendarPhase="setup"|"rehearsal"|"show"|"dismantling"|"collection"|"return";
export type CalendarDay={phase:CalendarPhase;date:string;start_time:string|null;end_time:string|null;end_next_day:boolean};
export type CalendarDayRecord=Omit<CalendarDay,"date">&{event_id:string;event_date:string};
export type CalendarDailyForm={type:CalendarEventType|"";title:string;venue:string;client_name:string;location_url:string;note:string;days:CalendarDay[]};
export type CalendarEditor={event:CalendarEvent;days:CalendarDay[];can_edit:boolean;request_id?:string;saved_revision?:number};
const LABELS:Record<CalendarPhase,string>={setup:"Setup",rehearsal:"Rehearsal",show:"Show",dismantling:"Dismantling",collection:"Collection",return:"Return"};
const ORDER:CalendarPhase[]=["setup","rehearsal","show","dismantling","collection","return"];
export const calendarPhaseLabel=(phase:CalendarPhase)=>LABELS[phase]||phase;
export const calendarDayKey=(day:Pick<CalendarDay,"phase"|"date">)=>`${day.date}:${day.phase}`;
export function dailyDate(value:string):boolean {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(`${value}T12:00:00Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function nextCalendarDate(value:string,amount=1):string {
  if(!dailyDate(value)||!Number.isInteger(amount))throw new Error("Choose a valid schedule date.");
  const date=new Date(`${value}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+amount);return date.toISOString().slice(0,10);
}
export function calendarTimingLabel(day:CalendarDay):string {
  if(!day.start_time&&!day.end_time&&!day.end_next_day)return "TBC";
  return `${day.start_time||"TBC"} – ${day.end_time||"TBC"}${day.end_next_day?" (+1 day)":""}`;
}
export function calendarDaysOnDate(days:CalendarDay[],date:string):CalendarDay[] {
  return days.filter(day=>day.date===date||day.end_next_day&&nextCalendarDate(day.date)===date);
}
export function normalizeCalendarDays(type:CalendarEventType|"",days:CalendarDay[]):CalendarDay[] {
  if(type!=="local_event"&&type!=="dry_hire")throw new Error("Choose Local Event or Dry Hire.");
  if(!Array.isArray(days)||!days.length||days.length>MAX_CALENDAR_DAYS)throw new Error(`Add 1 to ${MAX_CALENDAR_DAYS} schedule entries.`);
  const keys=new Set<string>();
  const values=days.map(day=>{
    if(!day||!(CALENDAR_PHASES[type] as readonly string[]).includes(day.phase)||!dailyDate(day.date))throw new Error("Choose a valid phase and date for every entry.");
    for(const time of [day.start_time,day.end_time])if(time!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error("Choose a valid time or leave it TBC.");
    if(typeof day.end_next_day!=="boolean")throw new Error("Choose whether the end is on the next day.");
    if(day.start_time&&day.end_time&&!day.end_next_day&&day.end_time<day.start_time)throw new Error("For overnight timing, select End next day.");
    const key=calendarDayKey(day);if(keys.has(key))throw new Error("This phase is already added on that date. Edit its timing instead.");keys.add(key);
    return {phase:day.phase,date:day.date,start_time:day.start_time,end_time:day.end_time,end_next_day:day.end_next_day};
  });
  return values.sort((a,b)=>a.date.localeCompare(b.date)||ORDER.indexOf(a.phase)-ORDER.indexOf(b.phase));
}
export function addCalendarDayRange(type:CalendarEventType|"",existing:CalendarDay[],phase:CalendarPhase,from:string,to:string,timing:Pick<CalendarDay,"start_time"|"end_time"|"end_next_day">):CalendarDay[] {
  if(!dailyDate(from)||!dailyDate(to)||to<from)throw new Error("Choose a valid date range.");
  const added:CalendarDay[]=[];
  for(let date=from;date<=to;date=nextCalendarDate(date)){
    if(existing.length+added.length>=MAX_CALENDAR_DAYS)throw new Error(`Use at most ${MAX_CALENDAR_DAYS} schedule entries.`);
    added.push({phase,date,...timing});
  }
  return normalizeCalendarDays(type,[...existing,...added]);
}
export function calendarDailyPayload(form:CalendarDailyForm) {
  const title=form.title.trim(),venue=form.venue.trim(),note=form.note.trim();
  if(!title||title.length>160||venue.length>200||note.length>2000)throw new Error("Use an event name up to 160 characters, location up to 200 and notes up to 2000.");
  return {p_title:title,p_venue:venue,p_note:note,p_event_type:form.type as CalendarEventType,p_days:normalizeCalendarDays(form.type,form.days)};
}
export function calendarSingleDateMarkers(event:CalendarEvent):CalendarDay[] {
  const empty={start_time:null,end_time:null,end_next_day:false};
  if(event.event_type==="local_event")return normalizeCalendarDays("local_event",[
    {phase:"setup",date:event.start_date,...empty},...(event.show_date?[{phase:"show" as const,date:event.show_date,...empty}]:[]),{phase:"dismantling",date:event.end_date,...empty},
  ]);
  if(event.event_type==="dry_hire")return normalizeCalendarDays("dry_hire",[{phase:"collection",date:event.start_date,...empty},{phase:"return",date:event.end_date,...empty}]);
  return [];
}
