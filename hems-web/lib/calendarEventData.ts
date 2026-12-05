import type { createClient } from "@/lib/supabase/client";
import { CALENDAR_EVENT_SELECT, LEGACY_CALENDAR_EVENT_SELECT, CALENDAR_SETUP_MESSAGE, calendarSetupMissing, type CalendarEvent } from "@/lib/calendarEvents";
import { scheduleDate, submittedHireScheduleRecords, type ScheduleRecord, type ScheduleWindow } from "@/lib/eventSchedule";
import { CALENDAR_DETAIL_EVENT_SELECT,CALENDAR_FULL_EVENT_SELECT,CALENDAR_DAY_SELECT,nextCalendarDate,type CalendarDayRecord } from "@/lib/calendarDailySchedule";

type Client = ReturnType<typeof createClient>;
type Result = { data: unknown; error: unknown };
const PAGE_SIZE=200, MAX_ROWS=2000, ID_BATCH=100;

async function pages<T>(read:(from:number,to:number)=>PromiseLike<Result>,signal:AbortSignal,max=MAX_ROWS) {
  const records:T[]=[];
  for(let offset=0;offset<max;offset+=PAGE_SIZE){
    signal.throwIfAborted();
    const limit=Math.min(PAGE_SIZE,max-offset),result=await read(offset,offset+limit-1);
    signal.throwIfAborted();
    if(result.error)throw result.error;
    if(!Array.isArray(result.data))throw new Error("Unexpected calendar response.");
    records.push(...result.data as T[]);
    if(result.data.length<limit)return {records,truncated:false};
  }
  return {records,truncated:true};
}

/** Manual agenda + read-only submitted Dry Hire metadata. Never load equipment,
 * private drafts, or expand old inventory/calendar links.
 */
export async function loadCalendarSchedule(client:Client,range:ScheduleWindow,signal:AbortSignal) {
  if(!scheduleDate(range.start)||!scheduleDate(range.end)||range.end<range.start)throw new Error("Invalid schedule window.");
  let eventsReady=true,dailyReady=true,detailsReady=true;
  const [planning,hires]=await Promise.all([pages<CalendarEvent>(async(from,to)=>{
      const read=(select:string)=>client.from("hems_calendar_events").select(select)
        .lte("start_date",range.end).gte("end_date",range.start).order("id",{ascending:true}).range(from,to).abortSignal(signal);
      let result=await read(CALENDAR_DETAIL_EVENT_SELECT);
      if(result.error&&calendarSetupMissing(result.error)){detailsReady=false;result=await read(CALENDAR_FULL_EVENT_SELECT);}
      if(result.error&&calendarSetupMissing(result.error)){dailyReady=false;result=await read(CALENDAR_EVENT_SELECT);}
      if(result.error&&calendarSetupMissing(result.error)){eventsReady=false;result=await read(LEGACY_CALENDAR_EVENT_SELECT);}
      return result;
    },signal)
      .catch(error=>{if(!calendarSetupMissing(error))throw error;eventsReady=false;return {records:[] as CalendarEvent[],truncated:false};}),
    pages<ScheduleRecord>((from,to)=>client.rpc("hems_calendar_dry_hire_lists",{
      p_start_date:range.start,p_end_date:range.end,p_offset:from,p_limit:to-from+1,
    }).abortSignal(signal),signal),
  ]);
  signal.throwIfAborted();
  const events=[...new Map(planning.records.map(event=>[event.id,event])).values()];
  let truncated=planning.truncated||hires.truncated;
  let days:CalendarDayRecord[]=[];
  const dailyIds=events.filter(event=>event.schedule_mode==="daily").map(event=>event.id);
  for(let index=0;dailyReady&&index<dailyIds.length;index+=ID_BATCH){
    if(days.length>=6000){truncated=true;break;}
    const ids=dailyIds.slice(index,index+ID_BATCH);
    const result=await pages<CalendarDayRecord>((from,to)=>client.from("hems_calendar_event_days").select(CALENDAR_DAY_SELECT).in("event_id",ids)
      .gte("event_date",nextCalendarDate(range.start,-1)).lte("event_date",range.end)
      .order("event_date",{ascending:true}).order("event_id",{ascending:true}).order("phase",{ascending:true})
      .range(from,to).abortSignal(signal),signal,6000-days.length);
    days.push(...result.records);truncated||=result.truncated;
  }
  signal.throwIfAborted();
  const planningReady=eventsReady&&dailyReady&&detailsReady;
  return {events,days,records:submittedHireScheduleRecords(hires.records),truncated,planningReady,setupNotice:planningReady?"":CALENDAR_SETUP_MESSAGE};
}
