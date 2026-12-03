import type { EquipmentListType } from "./equipmentLists";

export const CALENDAR_EVENTS_EVENT = "hems:calendar-events-change";
export const LEGACY_CALENDAR_EVENT_SELECT = "id,title,venue,start_date,end_date,note,created_by,created_by_name,created_at";
export const CALENDAR_EVENT_SELECT = `${LEGACY_CALENDAR_EVENT_SELECT},event_type,show_date`;
export const CALENDAR_SETUP_MESSAGE = "Run event-schedule-layout.sql in Supabase to enable client names, Maps links and schedule editing.";
export type CalendarEventType = "local_event" | "dry_hire";
export type CalendarEvent = {
  id: string; title: string; venue: string; start_date: string; end_date: string; note: string;
  created_by: string; created_by_name: string; created_at: string;
  event_type?: CalendarEventType | null; show_date?: string | null;
  schedule_mode?: "single_dates"|"daily"; schedule_revision?: number;
  client_name?:string; location_url?:string;
};
export type CalendarEventForm = { type: CalendarEventType; title: string; venue: string; start: string; show: string; end: string; note: string };

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function calendarEventPayload(form: CalendarEventForm) {
  if (!["local_event","dry_hire"].includes(form.type)) throw new Error("Choose Local Event or Dry Hire.");
  const title = form.title.trim(), venue = form.venue.trim(), note = form.note.trim();
  if (!title || title.length > 160) throw new Error("Enter an event name up to 160 characters.");
  if (venue.length > 200 || note.length > 2000) throw new Error("Use a location up to 200 characters and notes up to 2000 characters.");
  if (!validDate(form.start) || !validDate(form.end) || form.end < form.start) throw new Error("Choose valid dates; the end date cannot be before the start date.");
  if (form.type === "local_event" && (!validDate(form.show) || form.show < form.start || form.show > form.end)) throw new Error("Show Date must be between Setup Date and Dismantling Date.");
  return { p_title: title, p_venue: venue, p_start_date: form.start, p_end_date: form.end, p_note: note, p_event_type: form.type, p_show_date: form.type === "local_event" ? form.show : null };
}
export function calendarSetupMissing(error: unknown): boolean {
  return ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes((error as { code?: string } | null)?.code || "");
}
export function calendarSearchPattern(value: string): string {
  return `%${value.trim().slice(0, 160).replace(/[\\%_]/g, "\\$&")}%`;
}

/** Only the chosen event's identity is linked. Equipment dates remain editable. */
export function calendarEventListFields(type: EquipmentListType, event: CalendarEvent) {
  if (!calendarEventMatchesType(event,type)) throw new Error("Choose an agenda event matching this list type.");
  if (type === "local_event") return { eventName: event.title, venue: event.venue, setupDate: event.start_date, dismantlingDate: event.end_date };
  if (type === "dry_hire") return { pickupDate: event.start_date, returnDate: event.end_date };
  return {};
}

export function calendarEventMatchesType(event: CalendarEvent, type: EquipmentListType): boolean {
  return !event.event_type || event.event_type === type;
}
export function calendarEventDateFields(type: CalendarEventType | null | undefined, start: string | null, end: string | null, show: string | null | undefined) {
  return type === "local_event" ? [{label:"Setup Date",value:start},{label:"Show Date",value:show||null},{label:"Dismantling Date",value:end}]
    : type === "dry_hire" ? [{label:"Collection Date",value:start},{label:"Return Date",value:end}]
    : [{label:"Start Date",value:start},{label:"End Date",value:end}];
}
