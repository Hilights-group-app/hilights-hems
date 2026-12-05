import { addScheduleDays, scheduleDate, scheduleEntryKind, scheduleIncludes, sortScheduleEntries, type ScheduleEntry } from "./eventSchedule";
import { layoutCalendarWeeks, layoutCalendarEventWeeks, calendarSliceLabel, splitCalendarDayPhases, type CalendarBar, type CalendarPhaseSlice } from "./calendarMonthLayout";
import type { CalendarDay, CalendarPhase } from "./calendarDailySchedule";

export type EventLaneBar = CalendarBar & { joinBefore: boolean; joinAfter: boolean };
export type EventLane = { entry: ScheduleEntry; bars: EventLaneBar[]; slices:CalendarPhaseSlice[]; tracks: number; booking: { start: number; end: number } | null };

export function calendarWeekDays(date: string): string[] {
  if (!scheduleDate(date)) throw new Error("Choose a valid calendar date.");
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addScheduleDays(date, -weekday);
  return Array.from({ length: 7 }, (_, index) => addScheduleDays(monday, index));
}

/** Bounded multi-week viewport: same lightweight metadata reads as Month. */
export function calendarTimelineDays(date: string, weeks = 6): string[] {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) throw new Error("Choose 1 to 12 timeline weeks.");
  const first = calendarWeekDays(date)[0];
  return Array.from({ length: weeks * 7 }, (_, index) => addScheduleDays(first, index));
}

/** Phone overview starts on the exact Dubai date, never the previous Monday. */
export function calendarForwardDays(date:string,weeks=6):string[]{
  if(!scheduleDate(date)||!Number.isInteger(weeks)||weeks<1||weeks>12)throw new Error("Choose a valid date and 1 to 12 timeline weeks.");
  return Array.from({length:weeks*7},(_,index)=>addScheduleDays(date,index));
}

/** Full laptop month, with no leading/trailing dates from adjacent months. */
export function calendarMonthTimelineDays(month:string):string[]{
  const first=scheduleDate(`${month}-01`);
  if(!first)throw new Error("Choose a valid calendar month.");
  const last=new Date(`${first}T12:00:00Z`);
  last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
  return Array.from({length:last.getUTCDate()},(_,index)=>addScheduleDays(first,index));
}

/** Old scalar date fields are real date markers, not an all-purpose bar.
 * Project only their saved dates; NEVER guess a Show date or fill production
 * phases between markers. Original objects and database records stay intact.
 */
export function calendarPhaseEntry(entry: ScheduleEntry): ScheduleEntry {
  if (entry.source === "event" && entry.scheduleMode === "daily") return entry;
  if (entry.start && entry.end && entry.end < entry.start) return entry;
  const kind = scheduleEntryKind(entry), rows: CalendarDay[] = [];
  const mark = (phase: CalendarPhase, date: string | null | undefined) => {
    if (scheduleDate(date)) rows.push({ phase, date: date!, start_time: null, end_time: null, end_next_day: false });
  };
  if (kind === "local_event") { mark("setup", entry.start); mark("show", entry.showDate); mark("dismantling", entry.end); }
  else if (kind === "dry_hire") { mark("collection", entry.start); mark("return", entry.end); }
  else return entry;
  if (!rows.length) return entry;
  // Manual agenda markers do not create equipment coverage between phases.
  // Keep legacy raw-list rendering compatible for callers outside the agenda.
  return { ...entry, source: "event", scheduleMode: "daily", scheduleRows: rows,
    linkedLists: entry.source === "list" ? [...entry.linkedLists, entry] : entry.linkedLists };
}

/** Grid/PDF presentation only. The sidebar still reads the original timed schedule. */
export function calendarGridEntry(entry:ScheduleEntry):ScheduleEntry{
  if(scheduleEntryKind(entry)!=="dry_hire")return calendarPhaseEntry(entry);
  return {...entry,source:"event",planningType:"dry_hire",scheduleMode:"single_dates",scheduleRows:[],linkedLists:[]};
}

/** Day counts/details agree with the inclusive Dry Hire band, without replacing
 * the original timed records used by the sidebar or filling Local Event gaps.
 */
export function calendarGridIncludes(entry:ScheduleEntry,date:string):boolean{
  return scheduleIncludes(scheduleEntryKind(entry)==="dry_hire"?calendarGridEntry(entry):entry,date);
}

/** One visible title per identity in this month/window, including clipped continuations.
 * Phases, timing, gaps, week clipping and accessible full names remain intact.
 */
export function layoutCalendarGridWeeks(entries:ScheduleEntry[],days:string[],maxLanes=3){
  const named=new Set<string>();
  return layoutCalendarEventWeeks(entries.map(calendarGridEntry),days,maxLanes).map(week=>({...week,bars:week.bars.map(bar=>{
    const showTitle=!named.has(bar.entryId);named.add(bar.entryId);
    return {...bar,showTitle};
  })}));
}
export function calendarGridLabel(bar:CalendarPhaseSlice&{showTitle:boolean},compact=true){
  const phase=compact?calendarSliceLabel(bar):bar.label;
  return bar.showTitle?`${bar.title} · ${phase}`:phase;
}

/** Identity, not title/order/status, owns a colour. Linked lists share the event. */
export function calendarEventHue(entry: Pick<ScheduleEntry, "id" | "calendar_event_id"> | string): number {
  const key = (typeof entry === "string" ? entry : entry.calendar_event_id || entry.id).replace(/^event:/, "");
  let hash = 2166136261;
  for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 16777619);
  const hue = (hash >>> 0) % 360;
  // Keep pale booking ribbons away from muddy yellow/beige tones.
  return hue >= 35 && hue <= 85 ? hue + 160 : hue;
}

export function calendarPhaseStyle(entry: Pick<ScheduleEntry, "id" | "calendar_event_id"> | string, phase: CalendarBar["phase"]) {
  const hue = calendarEventHue(entry);
  const light: Record<string, number> = { setup: 93, rehearsal: 83, show: 26, dismantling: 88, collection: 93, return: 83, equipment: 96 };
  return { backgroundColor: `hsl(${hue} 65% ${light[phase] ?? 93}%)`, color: phase === "show" ? "#fff" : `hsl(${hue} 65% 19%)` };
}

/** Same phase/timing runs as Month, but no event cap: each event owns one row.
 * Concurrent phases share a day's width, never create a second event row.
 * Local Event gaps remain blank. Dry Hire has a named booking band between
 * Collection and Return; this is coverage, not an invented production phase.
 */
export function layoutEventLanes(entries: ScheduleEntry[], days: string[]): EventLane[] {
  if (days.length < 7 || days.length > 84 || days.some((date, index) => !scheduleDate(date) || index > 0 && date !== addScheduleDays(days[index - 1], 1))) {
    throw new Error("Event lanes require 7 to 84 consecutive dates.");
  }
  const result: EventLane[] = [];
  for (const entry of sortScheduleEntries(entries)) {
    const weeks = layoutCalendarWeeks([calendarPhaseEntry(entry)], days, Number.MAX_SAFE_INTEGER);
    const groups = new Map<string, CalendarBar[]>();
    for (const [index, week] of weeks.entries()) for (const bar of week.bars) {
      const signature = JSON.stringify([bar.phase, bar.label, bar.timing]);
      const group = groups.get(signature) || [];
      group.push({ ...bar, start: bar.start + index * 7, end: bar.end + index * 7 }); groups.set(signature, group);
    }
    const runs: CalendarBar[] = [];
    for (const group of groups.values()) {
      let current: CalendarBar | undefined;
      for (const bar of group.sort((a, b) => a.start - b.start)) {
        if (current && current.end + 1 === bar.start) {
          current.end = bar.end; current.endDate = bar.endDate; current.continuesAfter = bar.continuesAfter;
        } else { current = { ...bar }; runs.push(current); }
      }
    }
    // The source bars are retained; display slices share one horizontal track.
    for (const bar of runs.sort((a, b) => a.start - b.start || b.end - a.end || a.label.localeCompare(b.label))) {
      bar.lane = 0;
    }
    let booking: EventLane["booking"] = null;
    if (scheduleEntryKind(entry) === "dry_hire" && entry.start && entry.end && entry.start <= entry.end) {
      const columns = days.flatMap((date, index) => date >= entry.start! && date <= entry.end! ? [index] : []);
      if (columns.length) booking = { start: columns[0], end: columns.at(-1)! };
    }
    if (!runs.length && !booking) continue;
    const bars = runs.map(bar => ({ ...bar,
      joinBefore: runs.some(other => other.lane === bar.lane && other.end + 1 === bar.start),
      joinAfter: runs.some(other => other.lane === bar.lane && bar.end + 1 === other.start),
    }));
    result.push({ entry, bars, slices:splitCalendarDayPhases(bars,days), tracks:1, booking });
  }
  return result;
}

/** One next occurrence per event for the compact sidebar; no extra reads. */
export function upcomingLaneEntries(entries: ScheduleEntry[], days: string[], from: string) {
  return layoutEventLanes(entries, days).flatMap(lane => {
    const dates = new Set(lane.bars.flatMap(bar => days.slice(bar.start, bar.end + 1)));
    if (lane.booking) days.slice(lane.booking.start, lane.booking.end + 1).forEach(date => dates.add(date));
    const date = [...dates].sort().find(value => value >= from);
    if (!date) return [];
    const matches=lane.slices.filter(value=>value.startDate<=date&&date<=value.endDate);
    const timings=[...new Set(matches.map(bar=>bar.timing).filter(Boolean))];
    return [{ entry: lane.entry, date, label: [...new Set(matches.map(bar=>bar.label))].join(" / ") || "Dry Hire", timing:timings.length>1?"Times vary":timings[0]||"" }];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.entry.title.localeCompare(b.entry.title) || a.entry.id.localeCompare(b.entry.id));
}
