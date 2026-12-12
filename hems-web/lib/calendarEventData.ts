import type { createClient } from "@/lib/supabase/client";
import { CALENDAR_EVENT_SELECT, LEGACY_CALENDAR_EVENT_SELECT, CALENDAR_SETUP_MESSAGE, calendarSetupMissing, type CalendarEvent } from "@/lib/calendarEvents";
import { addScheduleDays, scheduleDate, submittedHireScheduleRecords, type ScheduleRecord, type ScheduleWindow } from "@/lib/eventSchedule";
import { CALENDAR_DETAIL_EVENT_SELECT, CALENDAR_FULL_EVENT_SELECT, CALENDAR_DAY_SELECT, nextCalendarDate, type CalendarDayRecord } from "@/lib/calendarDailySchedule";

type Client = ReturnType<typeof createClient>;
type Result = { data: unknown; error: unknown };
const PAGE_SIZE = 200, MAX_ROWS = 2000, ID_BATCH = 100;
// The existing RPC rejects end_date - start_date > 62 (both limits are inclusive).
const DRY_HIRE_MAX_DAY_DIFFERENCE = 62;
const DRY_HIRE_PARALLEL_WINDOWS = 3;
// Leave time for manual events within the hook's shared 20-second budget.
const DRY_HIRE_TIMEOUT_MS = 12000;

async function pages<T>(read: (from: number, to: number) => PromiseLike<Result>, signal: AbortSignal, max = MAX_ROWS) {
  const records: T[] = [];
  for (let offset = 0; offset < max; offset += PAGE_SIZE) {
    signal.throwIfAborted();
    const limit = Math.min(PAGE_SIZE, max - offset);
    const result = await read(offset, offset + limit - 1);
    signal.throwIfAborted();
    if (result.error) throw result.error;
    if (!Array.isArray(result.data)) throw new Error("Unexpected calendar response.");
    records.push(...result.data as T[]);
    if (result.data.length < limit) return { records, truncated: false };
  }
  return { records, truncated: true };
}

async function loadPlanningSchedule(client: Client, range: ScheduleWindow, signal: AbortSignal) {
  let eventsReady = true, dailyReady = true, detailsReady = true;
  const planning = await pages<CalendarEvent>(async (from, to) => {
    const read = (select: string) => client.from("hems_calendar_events").select(select)
      .lte("start_date", range.end).gte("end_date", range.start).order("id", { ascending: true })
      .range(from, to).abortSignal(signal);
    let result = await read(CALENDAR_DETAIL_EVENT_SELECT);
    if (result.error && calendarSetupMissing(result.error)) { detailsReady = false; result = await read(CALENDAR_FULL_EVENT_SELECT); }
    if (result.error && calendarSetupMissing(result.error)) { dailyReady = false; result = await read(CALENDAR_EVENT_SELECT); }
    if (result.error && calendarSetupMissing(result.error)) { eventsReady = false; result = await read(LEGACY_CALENDAR_EVENT_SELECT); }
    return result;
  }, signal).catch(error => {
    signal.throwIfAborted();
    if (!calendarSetupMissing(error)) throw error;
    eventsReady = false;
    return { records: [] as CalendarEvent[], truncated: false };
  });

  signal.throwIfAborted();
  const events = [...new Map(planning.records.map(event => [event.id, event])).values()];
  let truncated = planning.truncated;
  const days: CalendarDayRecord[] = [];
  const dailyIds = events.filter(event => event.schedule_mode === "daily").map(event => event.id);
  for (let index = 0; dailyReady && index < dailyIds.length; index += ID_BATCH) {
    if (days.length >= 6000) { truncated = true; break; }
    const ids = dailyIds.slice(index, index + ID_BATCH);
    const result = await pages<CalendarDayRecord>((from, to) => client.from("hems_calendar_event_days")
      .select(CALENDAR_DAY_SELECT).in("event_id", ids)
      .gte("event_date", nextCalendarDate(range.start, -1)).lte("event_date", range.end)
      .order("event_date", { ascending: true }).order("event_id", { ascending: true }).order("phase", { ascending: true })
      .range(from, to).abortSignal(signal), signal, 6000 - days.length);
    days.push(...result.records);
    truncated ||= result.truncated;
  }
  signal.throwIfAborted();
  const planningReady = eventsReady && dailyReady && detailsReady;
  return { events, days, truncated, planningReady };
}

function dryHireWindows(range: ScheduleWindow): ScheduleWindow[] {
  const windows: ScheduleWindow[] = [];
  let start = range.start;
  while (true) {
    const limit = addScheduleDays(start, DRY_HIRE_MAX_DAY_DIFFERENCE);
    const end = scheduleDate(limit) && limit < range.end ? limit : range.end;
    windows.push({ start, end });
    if (end === range.end) return windows;
    start = addScheduleDays(end, 1);
  }
}

async function loadDryHireSchedule(client: Client, range: ScheduleWindow, signal: AbortSignal) {
  signal.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), DRY_HIRE_TIMEOUT_MS);
  try {
    const windows = dryHireWindows(range);
    const records: ScheduleRecord[] = [];
    let truncated = false;
    for (let index = 0; index < windows.length; index += DRY_HIRE_PARALLEL_WINDOWS) {
      const batch = windows.slice(index, index + DRY_HIRE_PARALLEL_WINDOWS);
      const results = await Promise.all(batch.map(window => pages<ScheduleRecord>((from, to) =>
        client.rpc("hems_calendar_dry_hire_lists", {
          p_start_date: window.start, p_end_date: window.end, p_offset: from, p_limit: to - from + 1,
        }).abortSignal(controller.signal), controller.signal)));
      for (const result of results) {
        records.push(...result.records);
        truncated ||= result.truncated;
      }
    }
    // A hire may overlap several windows. Keep one record per list ID and retain full dates.
    const submitted = submittedHireScheduleRecords(records);
    return { records: submitted.slice(0, MAX_ROWS), truncated: truncated || submitted.length > MAX_ROWS };
  } catch (error: unknown) {
    signal.throwIfAborted();
    const timedOut = controller.signal.aborted;
    controller.abort(); // Stop other Dry Hire windows, never the manual calendar.
    const code = typeof error === "object" && error !== null && "code" in error
      && typeof error.code === "string" ? error.code : undefined;
    console.warn("Calendar: Dry Hire could not be loaded", timedOut ? "timeout" : code || "request failed");
    return null;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}

/** Manual agenda + read-only submitted Dry Hire metadata. Never load equipment,
 * private drafts, or expand old inventory/calendar links.
 */
export async function loadCalendarSchedule(client: Client, range: ScheduleWindow, signal: AbortSignal) {
  if (!scheduleDate(range.start) || !scheduleDate(range.end) || range.end < range.start) {
    throw new Error("Invalid schedule window.");
  }
  signal.throwIfAborted();
  const [planning, hires] = await Promise.all([
    loadPlanningSchedule(client, range, signal),
    loadDryHireSchedule(client, range, signal),
  ]);
  signal.throwIfAborted();
  return {
    ...planning,
    records: hires?.records ?? [],
    truncated: planning.truncated || (hires?.truncated ?? false),
    setupNotice: [
      planning.planningReady ? "" : CALENDAR_SETUP_MESSAGE,
      hires === null ? "Dry Hire could not be loaded. The schedule may be incomplete. Refresh before exporting." : "",
    ].filter(Boolean).join(" "),
  };
}
