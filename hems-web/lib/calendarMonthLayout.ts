import type { ScheduleEntry } from "./eventSchedule";
import type { CalendarDay,CalendarPhase } from "./calendarDailySchedule";

const labels:Record<CalendarPhase,string>={setup:"Setup",rehearsal:"Rehearsal",show:"Show",dismantling:"Dismantling",collection:"Collection",return:"Return"};
export type CalendarBar={id:string;entryId:string;title:string;phase:CalendarPhase|"equipment"|"event"|"local_event"|"dry_hire";label:string;timing:string;start:number;end:number;startDate:string;endDate:string;lane:number;continuesBefore:boolean;continuesAfter:boolean};
export type CalendarWeek={days:string[];bars:CalendarBar[];lanes:number;hidden:Record<string,number>};
export type CalendarPhaseSlice=CalendarBar&{startFraction:number;endFraction:number;shared:boolean;joinBefore:boolean;joinAfter:boolean};
export type CalendarEventWeek=Omit<CalendarWeek,"bars">&{bars:CalendarPhaseSlice[]};
const next=(date:string,amount=1)=>{const value=new Date(`${date}T12:00:00Z`);value.setUTCDate(value.getUTCDate()+amount);return value.toISOString().slice(0,10);};
/** Omit an entirely unused sixth week, never an actual date in the month. */
export function visibleCalendarDays(days:string[],month:string):string[]{
  let last=-1;days.forEach((date,index)=>{if(date.startsWith(month+"-"))last=index;});
  return last<0?days:[...days.slice(0,(Math.floor(last/7)+1)*7)];
}
function datesContain(start:string|null,end:string|null,date:string){const first=start||end,last=end||start;return Boolean(first&&last&&first<=date&&date<=last);}
function timing(day:CalendarDay){return !day.start_time&&!day.end_time&&!day.end_next_day?"TBC":`${day.start_time||"TBC"} – ${day.end_time||"TBC"}${day.end_next_day?" (+1 day)":""}`;}

/** Continuous phase/timing runs are clipped at week boundaries and lane-packed.
 * Gaps, separate phases and different timing never become one misleading bar.
 */
export function layoutCalendarWeeks(entries:ScheduleEntry[],days:string[],maxLanes=3):CalendarWeek[]{
  const weeks:CalendarWeek[]=Array.from({length:Math.ceil(days.length/7)},(_,index)=>({days:days.slice(index*7,index*7+7),bars:[],lanes:0,hidden:{}}));
  if(!days.length)return weeks;
  const dayIndex=new Map(days.map((date,index)=>[date,index]));
  const all:Omit<CalendarBar,"lane">[]=[];
  for(const entry of entries){
    const signatures=new Map<string,{phase:CalendarBar["phase"];label:string;timing:string;dates:Set<string>}>();
    function mark(signature:string,phase:CalendarBar["phase"],label:string,time:string,date:string){
      let value=signatures.get(signature);if(!value){value={phase,label,timing:time,dates:new Set()};signatures.set(signature,value);}value.dates.add(date);
    }
    if(entry.source==="event"&&entry.scheduleMode==="daily"){
      for(const row of entry.scheduleRows||[]){
        const end=row.end_next_day?next(row.date):row.date;
        if(end<days[0]||row.date>days.at(-1)!)continue;
        const signature=JSON.stringify([row.phase,row.start_time,row.end_time,row.end_next_day]);
        mark(signature,row.phase,labels[row.phase],timing(row),row.date);
        if(row.end_next_day)mark(signature,row.phase,labels[row.phase],timing(row),end);
      }
      // Separate equipment-date coverage from confirmed production phases.
      for(const date of days){
        const hasPhase=[...signatures.values()].some(value=>value.dates.has(date));
        if(!hasPhase&&entry.linkedLists.some(list=>datesContain(list.start,list.end,date)))mark("equipment","equipment","Equipment dates","",date);
      }
    }else{
      const kind=entry.planningType||entry.list_type,phase=kind==="dry_hire"?"dry_hire":kind==="event"?"event":"local_event",label=phase==="dry_hire"?"Dry Hire":phase==="event"?"Event":"Local Event";
      for(const date of days)if(datesContain(entry.start,entry.end,date)||entry.linkedLists.some(list=>datesContain(list.start,list.end,date)))mark("list",phase,label,"",date);
    }
    for(const [signature,value]of signatures){
      const ordered=[...value.dates].filter(date=>dayIndex.has(date)).sort();
      for(let index=0;index<ordered.length;){
        const first=ordered[index];let last=first;while(index+1<ordered.length&&ordered[index+1]===next(last)){last=ordered[++index];}index++;
        const firstIndex=dayIndex.get(first)!,lastIndex=dayIndex.get(last)!;
        for(let week=Math.floor(firstIndex/7);week<=Math.floor(lastIndex/7);week++){
          const startIndex=Math.max(firstIndex,week*7),endIndex=Math.min(lastIndex,week*7+6);
          all.push({id:`${entry.id}:${signature}:${first}:${week}`,entryId:entry.id,title:entry.title,phase:value.phase,label:value.label,timing:value.timing,start:startIndex%7,end:endIndex%7,startDate:days[startIndex],endDate:days[endIndex],continuesBefore:startIndex>firstIndex||value.dates.has(next(first,-1)),continuesAfter:endIndex<lastIndex||value.dates.has(next(last))});
        }
      }
    }
  }
  for(const week of weeks){
    const bars=all.filter(bar=>bar.startDate>=week.days[0]&&bar.startDate<=week.days.at(-1)!).sort((a,b)=>a.start-b.start||b.end-a.end||a.title.localeCompare(b.title)||a.label.localeCompare(b.label)||a.id.localeCompare(b.id));
    const ends:number[]=[];
    for(const bar of bars){
      let lane=ends.findIndex(end=>end<bar.start);if(lane<0)lane=ends.length;ends[lane]=bar.end;
      if(lane<maxLanes){week.bars.push({...bar,lane});week.lanes=Math.max(week.lanes,lane+1);}
      else for(let column=bar.start;column<=bar.end;column++)week.hidden[week.days[column]]=(week.hidden[week.days[column]]||0)+1;
    }
  }
  return weeks;
}

const phaseOrder:Record<CalendarBar["phase"],number>={setup:0,collection:0,rehearsal:1,show:2,dismantling:3,return:3,equipment:4,event:4,local_event:4,dry_hire:4};
/** Two phases on one date share that date's WIDTH, never another event row.
 * Split only at actual overlap boundaries; keep ordinary multi-day bars joined.
 * This is presentation only: all original dates/timing remain untouched.
 */
export function splitCalendarDayPhases(bars:CalendarBar[],days:string[]):CalendarPhaseSlice[]{
  const slices:CalendarPhaseSlice[]=[];
  const lastBySource=new Map<string,CalendarPhaseSlice>();
  for(let column=0;column<days.length;column++){
    const present=bars.filter(bar=>bar.start<=column&&bar.end>=column).sort((a,b)=>phaseOrder[a.phase]-phaseOrder[b.phase]||a.timing.localeCompare(b.timing)||a.id.localeCompare(b.id));
    present.forEach((bar,index)=>{
      const shared=present.length>1,previous=lastBySource.get(bar.id);
      if(!shared&&previous&&!previous.shared&&previous.end+1===column){
        previous.end=column;previous.endDate=days[column];previous.continuesAfter=bar.continuesAfter;
        return;
      }
      const slice:CalendarPhaseSlice={...bar,id:`${bar.id}:slice:${column}`,start:column,end:column,startDate:days[column],endDate:days[column],
        continuesBefore:column===bar.start&&bar.continuesBefore,continuesAfter:column===bar.end&&bar.continuesAfter,
        startFraction:index/present.length,endFraction:(index+1)/present.length,shared,joinBefore:false,joinAfter:false};
      slices.push(slice);lastBySource.set(bar.id,slice);
    });
  }
  for(const slice of slices){
    slice.joinBefore=slices.some(other=>other!==slice&&Math.abs(other.end+other.endFraction-slice.start-slice.startFraction)<1e-8);
    slice.joinAfter=slices.some(other=>other!==slice&&Math.abs(slice.end+slice.endFraction-other.start-other.startFraction)<1e-8);
  }
  return slices;
}

/** Month packs EVENT rows, not one new row for each phase of that event. */
export function layoutCalendarEventWeeks(entries:ScheduleEntry[],days:string[],maxLanes=3):CalendarEventWeek[]{
  return layoutCalendarWeeks(entries,days,Number.MAX_SAFE_INTEGER).map(week=>{
    const groups=new Map<string,CalendarBar[]>();
    for(const bar of week.bars){const group=groups.get(bar.entryId)||[];group.push(bar);groups.set(bar.entryId,group);}
    const ordered=[...groups.values()].map(bars=>({bars,start:Math.min(...bars.map(bar=>bar.start)),end:Math.max(...bars.map(bar=>bar.end))}))
      .sort((a,b)=>a.start-b.start||b.end-a.end||a.bars[0].title.localeCompare(b.bars[0].title)||a.bars[0].entryId.localeCompare(b.bars[0].entryId));
    const ends:number[]=[],bars:CalendarPhaseSlice[]=[],hidden:Record<string,number>={};let lanes=0;
    for(const group of ordered){
      let lane=ends.findIndex(end=>end<group.start);if(lane<0)lane=ends.length;ends[lane]=group.end;
      if(lane<maxLanes){bars.push(...splitCalendarDayPhases(group.bars,week.days).map(bar=>({...bar,lane})));lanes=Math.max(lanes,lane+1);}
      else for(const date of new Set(group.bars.flatMap(bar=>week.days.slice(bar.start,bar.end+1))))hidden[date]=(hidden[date]||0)+1;
    }
    return {days:week.days,bars,lanes,hidden};
  });
}

/** Compact labels only inside a shared half/third day; full names stay in ARIA/title/details. */
export function calendarSliceLabel(bar:CalendarPhaseSlice):string{
  if(!bar.shared)return bar.label;
  return ({dismantling:"Dism.",rehearsal:"Reh.",collection:"Coll."} as Record<string,string>)[bar.phase]||bar.label;
}
