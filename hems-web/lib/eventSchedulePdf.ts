import {filterScheduleEntries,scheduleDateLabel,scheduleMonthDays,scheduleMonthLabel,type ScheduleEntry} from "./eventSchedule";
import {visibleCalendarDays} from "./calendarMonthLayout";
import {layoutCalendarGridWeeks,calendarGridIncludes,calendarGridLabel,calendarPhaseStyle} from "./calendarEventLanes";

export type EventSchedulePdfInput={entries:ScheduleEntry[];month:string;type:string;updatedAt:number;generatedAt:Date};
type RGB=[number,number,number];
const INK:RGB=[36,43,55],MUTED:RGB=[101,111,125],RED:RGB=[192,25,40],LINE:RGB=[217,222,229];
const clean=(value:string)=>value.replace(/[–—]/g,"-").replace(/\s+/g," ").trim();

/** Shared UI HSL colours, converted without a browser canvas. */
export function schedulePdfRgb(value:string):RGB{
  if(value==="#fff")return[255,255,255];
  const match=/^hsl\((\d+) (\d+)% (\d+)%\)$/.exec(value);
  if(!match)throw new Error("Unsupported calendar colour.");
  const h=Number(match[1])/360,s=Number(match[2])/100,l=Number(match[3])/100;
  const hue=(p:number,q:number,t:number)=>{t=(t+1)%1;return t<1/6?p+(q-p)*6*t:t<1/2?q:t<2/3?p+(q-p)*(2/3-t)*6:p;};
  const q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;
  return[hue(p,q,h+1/3),hue(p,q,h),hue(p,q,h-1/3)].map(channel=>Math.round(channel*255)) as RGB;
}

export function buildSchedulePdfModel(input:EventSchedulePdfInput){
  const monthLabel=scheduleMonthLabel(input.month);
  if(!monthLabel)throw new Error("Choose a valid calendar month.");
  if(!["all","local_event","dry_hire"].includes(input.type))throw new Error("Choose a valid event type.");
  const days=visibleCalendarDays(scheduleMonthDays(input.month),input.month);
  const entries=filterScheduleEntries(input.entries,input.type,"all","");
  // Match the live Month overview: render every loaded event. Row height and
  // type size adapt to busy weeks while keeping the existing one-page export.
  const weekHeight=218/(days.length/7),maxLanes=Math.max(1,entries.length);
  const weeks=layoutCalendarGridWeeks(entries,days,maxLanes);
  const eventCount=entries.filter(entry=>days.some(day=>day.startsWith(input.month)&&calendarGridIncludes(entry,day))).length;
  return{days,weeks,weekHeight,monthLabel,eventCount,entries,
    scopeLabel:input.type==="local_event"?"Local Event":input.type==="dry_hire"?"Dry Hire":"All types",
    summarized:weeks.some(week=>Object.keys(week.hidden).length>0)};
}

async function loadLogo(signal:AbortSignal){
  const response=await fetch("/logo.png",{cache:"force-cache",signal});
  if(!response.ok)throw new Error("Hilights logo could not be loaded. Refresh and retry the PDF.");
  return new Uint8Array(await response.arrayBuffer());
}

/** Vector calendar, one physical page. It never exports a screenshot, sidebars,
 * only the phone's three rows, or guessed inventory-list dates. */
export async function makeEventSchedulePdf(input:EventSchedulePdfInput,signal:AbortSignal,logoLoader=loadLogo){
  signal.throwIfAborted();
  const model=buildSchedulePdfModel(input);
  const [{jsPDF},logo]=await Promise.all([import("jspdf"),logoLoader(signal)]);
  signal.throwIfAborted();
  const pdf=new jsPDF({orientation:"landscape",unit:"mm",format:"a3",compress:true});
  pdf.setCreationDate(input.generatedAt);
  const pageWidth=pdf.internal.pageSize.getWidth(),pageHeight=pdf.internal.pageSize.getHeight();
  const left=12,right=pageWidth-12,width=right-left,dayWidth=width/7,gridTop=56;
  let image;
  try{image=pdf.getImageProperties(logo);}catch{throw new Error("Hilights logo could not be read. Refresh and retry the PDF.");}
  const logoScale=Math.min(62/image.width,13/image.height);
  pdf.addImage(logo,"PNG",left,11,image.width*logoScale,image.height*logoScale);
  pdf.setProperties({title:`Event Schedule - ${model.monthLabel}`,subject:`${model.scopeLabel} - Dubai`,author:"Hilights Group",creator:"Hilights EMS"});
  pdf.setFont("helvetica","bold");pdf.setFontSize(16);pdf.setTextColor(...INK);pdf.text("EVENT SCHEDULE",left,37);
  pdf.setFontSize(23);pdf.text(model.monthLabel,right,22,{align:"right"});
  pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.setTextColor(...MUTED);
  pdf.text(`${model.scopeLabel}  |  ${model.eventCount} ${model.eventCount===1?"event":"events"}  |  Dubai`,right,30,{align:"right"});
  if(input.updatedAt>0){
    pdf.setFontSize(7);
    pdf.text(`Updated ${new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Dubai"}).format(new Date(input.updatedAt))}`,right,36,{align:"right"});
  }
  pdf.setDrawColor(...LINE);pdf.setLineWidth(.3);pdf.line(left,42,right,42);
  pdf.setDrawColor(...RED);pdf.setLineWidth(1);pdf.line(left,42,left+24,42);pdf.setLineWidth(.2);

  function fit(value:string,maxWidth:number){
    const text=clean(value);if(pdf.getTextWidth(text)<=maxWidth)return text;
    let low=0,high=text.length;
    while(low<high){const mid=Math.ceil((low+high)/2);if(pdf.getTextWidth(text.slice(0,mid)+"...")<=maxWidth)low=mid;else high=mid-1;}
    return low?text.slice(0,low)+"...":"";
  }
  for(let column=0;column<7;column++){
    const x=left+column*dayWidth;
    pdf.setFillColor(...(column>=5?[225,229,234]:[238,240,243]) as RGB);pdf.rect(x,48,dayWidth,8,"F");
    pdf.setFont("helvetica","bold");pdf.setFontSize(9);pdf.setTextColor(...INK);
    pdf.text(["MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY","SUNDAY"][column],x+dayWidth/2,53.3,{align:"center"});
  }
  const entriesById=new Map(model.entries.map(entry=>[entry.id,entry]));
  for(const [weekIndex,week]of model.weeks.entries()){
    signal.throwIfAborted();
    const y=gridTop+weekIndex*model.weekHeight,lanes=Math.max(1,week.lanes),barHeight=Math.min(5.8,(model.weekHeight-8)/lanes);
    week.days.forEach((date,column)=>{
      const x=left+column*dayWidth,adjacent=!date.startsWith(input.month),weekend=column>=5;
      pdf.setFillColor(...(adjacent?[246,247,249]:weekend?[241,243,246]:[255,255,255]) as RGB);
      pdf.setDrawColor(...LINE);pdf.rect(x,y,dayWidth,model.weekHeight,"FD");
      pdf.setFont("helvetica","bold");pdf.setFontSize(9);pdf.setTextColor(...(adjacent?[150,157,168]:INK) as RGB);
      pdf.text(String(Number(date.slice(-2))),x+dayWidth-2,y+4.6,{align:"right"});
    });
    for(const bar of week.bars){
      const x=left+(bar.start+bar.startFraction)*dayWidth+.4,w=(bar.end+bar.endFraction-bar.start-bar.startFraction)*dayWidth-.8;
      const by=y+6.4+bar.lane*barHeight,h=barHeight-Math.min(.45,barHeight*.15);
      const colour=calendarPhaseStyle(entriesById.get(bar.entryId)||bar.entryId,bar.phase);
      pdf.setFillColor(...schedulePdfRgb(colour.backgroundColor));pdf.roundedRect(x,by,w,h,.6,.6,"F");
      const fontSize=Math.min(7.5,h*1.8);
      pdf.setTextColor(...schedulePdfRgb(colour.color));pdf.setFont("helvetica","bold");pdf.setFontSize(fontSize);
      // Like the Month grid, show names/phases only. Saved timing remains in
      // the original schedule, available in the sidebar's event details.
      pdf.text(fit(calendarGridLabel(bar,false),w-1.8),x+.9,by+h/2+fontSize*.12);
    }
    for(const [date,count]of Object.entries(week.hidden)){
      const column=week.days.indexOf(date);pdf.setTextColor(...MUTED);pdf.setFont("helvetica","bold");pdf.setFontSize(6.8);
      pdf.text(`+${count} more`,left+column*dayWidth+1.2,y+model.weekHeight-1.2);
    }
  }
  const dateTime=(date:Date)=>new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Dubai"}).format(date);
  pdf.setDrawColor(...LINE);pdf.line(left,pageHeight-16,right,pageHeight-16);
  pdf.setFont("helvetica","normal");pdf.setFontSize(7);pdf.setTextColor(...MUTED);
  pdf.text(`Generated ${dateTime(input.generatedAt)} | Dubai (UTC+4)`,left,pageHeight-11);
  pdf.text(model.summarized?"+more = additional events. Full details in Event Schedule.":"Event colours stay consistent. Phase shades identify the schedule stage.",left,pageHeight-7);
  pdf.text("Hilights Group | EMS  -  1 / 1",right,pageHeight-7,{align:"right"});
  if(pdf.getNumberOfPages()!==1)throw new Error("The calendar could not be fitted onto one page.");
  return{pdf,fileName:`Hilights Event Schedule - ${model.monthLabel}${input.type!=="all"?` - ${model.scopeLabel}`:""}.pdf`,summarized:model.summarized};
}
