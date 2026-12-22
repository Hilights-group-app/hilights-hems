import type { EquipmentList, EquipmentListStatus } from "./equipmentLists";
import type { CalendarEvent, CalendarEventType } from "./calendarEvents";
import type { CalendarDay, CalendarDayRecord } from "./calendarDailySchedule";

export type ScheduleType = "local_event" | "dry_hire";
export type ScheduleFilter = ScheduleType | "all";
export const SCHEDULE_TYPE_OPTIONS = [
  { value: "local_event", label: "Local Events" },
  { value: "dry_hire", label: "Dry Hire" },
  { value: "all", label: "All" },
] as const;
export type ScheduleRecord = Pick<EquipmentList,
  "id" | "reference" | "status" | "event_name" | "venue" | "client_company" |
  "setup_date" | "dismantling_date" | "pickup_date" | "return_date" | "created_by_name"
> & { list_type: ScheduleType; calendar_event_id?: string | null };
export type ScheduleEntry = Omit<ScheduleRecord,"list_type"|"status"> & {
  list_type: ScheduleType | "event";
  status: EquipmentListStatus | "planned";
  source: "list" | "event";
  linkedLists: ScheduleEntry[];
  note?: string;
  planningType?: CalendarEventType | null;
  showDate?: string | null;
  scheduleMode?: "single_dates"|"daily";
  scheduleRows?: CalendarDay[];
  clientName?:string;
  locationUrl?:string;
  title: string;
  start: string | null;
  end: string | null;
  dateWarning: string;
};
export type ScheduleWindow = { start: string; end: string };

// Metadata only. Calendar reads must never download equipment, photos or profiles.
export const SCHEDULE_SELECT = "id,reference,list_type,status,event_name,venue,client_company,setup_date,dismantling_date,pickup_date,return_date,created_by_name,calendar_event_id";
export const LEGACY_SCHEDULE_SELECT = SCHEDULE_SELECT.replace(",calendar_event_id", "");
export const SCHEDULE_PAGE_SIZE = 200;
export const SCHEDULE_MAX_PER_TYPE = 2000;
export const SCHEDULE_STATUSES: EquipmentListStatus[] = ["draft", "pending", "active", "partially_returned", "closed"];

/** Only submitted Dry Hire lists join the otherwise independent manual agenda. */
export function submittedHireScheduleRecords(records:ScheduleRecord[]):ScheduleRecord[]{
  const unique=new Map<string,ScheduleRecord>();
  for(const record of records)if(record.list_type==="dry_hire"&&["pending","active","partially_returned","closed"].includes(record.status))
    unique.set(record.id,{...record,calendar_event_id:null});
  return [...unique.values()];
}

/** Date-only values stay on their written calendar day, irrespective of device TZ. */
export function scheduleDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function scheduleToday(now = new Date(), timeZone = "Asia/Dubai"): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function addScheduleDays(value: string, days: number): string {
  if (!scheduleDate(value) || !Number.isInteger(days)) throw new Error("Invalid schedule date.");
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function scheduleMonthDays(month: string): string[] {
  const first = scheduleDate(`${month}-01`);
  if (!first) throw new Error("Invalid schedule month.");
  const weekday = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addScheduleDays(first, -weekday);
  return Array.from({ length: 42 }, (_, index) => addScheduleDays(start, index));
}

export function shiftScheduleMonth(month: string, amount: number): string {
  if (!scheduleDate(`${month}-01`) || !Number.isInteger(amount)) throw new Error("Invalid schedule month.");
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

export function scheduleMonthLabel(month: string): string {
  if (!scheduleDate(`${month}-01`)) return "";
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T12:00:00Z`));
}

export function scheduleDateLabel(value: string | null): string {
  if (!scheduleDate(value)) return "Not set";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${value}T12:00:00Z`));
}

export function scheduleEntry(record: ScheduleRecord): ScheduleEntry | null {
  if (!["local_event", "dry_hire"].includes(record.list_type) || !SCHEDULE_STATUSES.includes(record.status)) return null;
  const local = record.list_type === "local_event";
  const start = scheduleDate(local ? record.setup_date : record.pickup_date);
  const end = scheduleDate(local ? record.dismantling_date : record.return_date);
  const dateWarning = start && end && end < start ? "Dates need review: end date is before start date."
    : !start ? `${local ? "Setup" : "Pickup"} date not set.`
    : !end ? `${local ? "Dismantling" : "Return"} date not set.` : "";
  return {
    ...record,
    source: "list", linkedLists: [],
    title: (local ? record.event_name : record.client_company)?.trim() || record.reference,
    start, end, dateWarning,
  };
}

export function scheduleIncludes(entry: ScheduleEntry, date: string): boolean {
  if (entry.source === "event" && entry.linkedLists.some(list => scheduleIncludes(list,date))) return true;
  if (entry.source === "event" && entry.scheduleMode === "daily") return scheduleDayEntries(entry,date).length>0;
  if (!scheduleDate(date) || entry.start && entry.end && entry.end < entry.start) return false;
  const first = entry.start || entry.end;
  const last = entry.end || entry.start;
  return Boolean(first && last && first <= date && date <= last);
}

export function sortScheduleEntries(entries: ScheduleEntry[]): ScheduleEntry[] {
  return [...entries].sort((a, b) => (a.start || a.end || "").localeCompare(b.start || b.end || "")
    || a.title.localeCompare(b.title, "en", { numeric: true, sensitivity: "base" })
    || a.reference.localeCompare(b.reference, "en", { numeric: true }) || a.id.localeCompare(b.id));
}

export function filterScheduleEntries(entries: ScheduleEntry[], type: string, status: string, search: string): ScheduleEntry[] {
  const query = search.trim().toLocaleLowerCase("en");
  return entries.filter(entry => [entry,...entry.linkedLists].some(candidate => (type === "all" || scheduleEntryKind(candidate) === type || type === "event" && candidate.source === "event")
    && (status === "all" || candidate.status === status)
    && (!query || [entry.title,entry.venue,candidate.title,candidate.reference,candidate.client_company,candidate.created_by_name]
      .filter(Boolean).join(" ").toLocaleLowerCase("en").includes(query))));
}

export function scheduleEntryKind(entry: ScheduleEntry) { return entry.source === "event" ? entry.planningType || "event" : entry.list_type; }

export function scheduleDayEntries(entry: ScheduleEntry,date:string):CalendarDay[] {
  return (entry.scheduleRows||[]).filter(day=>day.date===date||day.end_next_day&&addScheduleDays(day.date,1)===date);
}

/** Explicit IDs, never names: recurring events / different clients must not merge. */
export function mergeScheduleEvents(records: ScheduleRecord[], events: CalendarEvent[], dayRecords:CalendarDayRecord[]=[]): ScheduleEntry[] {
  const lists=records.map(scheduleEntry).filter((entry):entry is ScheduleEntry=>entry!==null);
  const eventsById=new Map(events.map(event=>[event.id,event]));
  const entries:ScheduleEntry[]=lists.filter(list=>!list.calendar_event_id||!eventsById.has(list.calendar_event_id));
  for(const event of eventsById.values()) entries.push({
    id:`event:${event.id}`,reference:"Planning",list_type:"event",status:"planned",source:"event",calendar_event_id:event.id,
    event_name:event.title,venue:event.venue,client_company:null,setup_date:event.start_date,dismantling_date:event.end_date,
    pickup_date:null,return_date:null,created_by_name:event.created_by_name,title:event.title,
    start:event.start_date,end:event.end_date,dateWarning:"",note:event.note,planningType:event.event_type,showDate:event.show_date,clientName:event.client_name,locationUrl:event.location_url,
    scheduleMode:event.schedule_mode,scheduleRows:dayRecords.filter(day=>day.event_id===event.id).map(day=>({phase:day.phase,date:day.event_date,start_time:day.start_time,end_time:day.end_time,end_next_day:day.end_next_day})),
    linkedLists:sortScheduleEntries(lists.filter(list=>list.calendar_event_id===event.id)),
  });
  return sortScheduleEntries(entries);
}

/** Covers inclusive cross-month spans AND partially filled date ranges. */
export function scheduleOverlapFilter(type: ScheduleType, range: ScheduleWindow): string {
  if (!scheduleDate(range.start) || !scheduleDate(range.end) || range.end < range.start) throw new Error("Invalid schedule window.");
  const [start, end] = type === "local_event" ? ["setup_date", "dismantling_date"] : ["pickup_date", "return_date"];
  return `and(${start}.lte.${range.end},${end}.gte.${range.start}),and(${start}.gte.${range.start},${start}.lte.${range.end}),and(${end}.gte.${range.start},${end}.lte.${range.end})`;
}

type ReadPage = (type: ScheduleType, offset: number, limit: number, signal: AbortSignal) => Promise<ScheduleRecord[]>;

/** Both types paginate independently; never silently stop at Supabase's default row limit. */
export async function readSchedulePages(read: ReadPage, signal: AbortSignal): Promise<{ records: ScheduleRecord[]; truncated: boolean }> {
  const groups = await Promise.all((["local_event", "dry_hire"] as const).map(async type => {
    const records: ScheduleRecord[] = [];
    for (let offset = 0; offset < SCHEDULE_MAX_PER_TYPE; offset += SCHEDULE_PAGE_SIZE) {
      signal.throwIfAborted();
      const page = await read(type, offset, SCHEDULE_PAGE_SIZE, signal);
      signal.throwIfAborted();
      records.push(...page);
      if (page.length < SCHEDULE_PAGE_SIZE) return { records, truncated: false };
    }
    return { records, truncated: true };
  }));
  const records = new Map<string, ScheduleRecord>();
  for (const group of groups) for (const record of group.records) records.set(record.id, record);
  return { records: [...records.values()], truncated: groups.some(group => group.truncated) };
}
