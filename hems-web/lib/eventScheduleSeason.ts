import {
  addScheduleDays,
  scheduleDate,
  scheduleEntryKind,
  scheduleMonthLabel,
  sortScheduleEntries,
  type ScheduleEntry,
} from "./eventSchedule";

export type SeasonPhase = "setup" | "event" | "dismantling";
export const SEASON_PHASE_COLOURS = {
  local_event: { setup: "#efadb5", event: "#34b878", dismantling: "#9b9da2" },
  dry_hire: { setup: "#93c5fd", event: "#2563eb", dismantling: "#1e3a8a" },
} as const;

/** Use the same type/phase palette in the calendar and its PDF. */
export function seasonPhaseColour(entry: ScheduleEntry, phase: SeasonPhase) {
  const kind = scheduleEntryKind(entry) === "dry_hire" ? "dry_hire" : "local_event";
  return SEASON_PHASE_COLOURS[kind][phase];
}
export type SeasonSpan = {
  phase: SeasonPhase;
  start: string;
  end: string;
};
export type SeasonMonth = {
  key: string;
  label: string;
  year: string;
  dayCount: number;
  entries: SeasonEventRow[];
};
export type SeasonEventRow = {
  entry: ScheduleEntry;
  firstDate: string;
  lastDate: string;
  spans: SeasonSpan[];
  completed: boolean;
};

const day = (date: string) => Number(date.slice(-2));

export function scheduleSeason(today: string) {
  if (!scheduleDate(today)) throw new Error("Choose a valid calendar date.");
  const year = Number(today.slice(0, 4));
  const startYear = Number(today.slice(5, 7)) >= 9 ? year : year - 1;
  const start = `${startYear}-09-01`;
  const end = `${startYear + 1}-08-31`;
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(startYear, 8 + index, 1, 12));
    return date.toISOString().slice(0, 7);
  });
  return { startYear, start, end, months, label: `${startYear} – ${startYear + 1}` };
}

export function monthDayCount(month: string) {
  if (!scheduleDate(`${month}-01`)) throw new Error("Choose a valid calendar month.");
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  date.setUTCDate(0);
  return date.getUTCDate();
}

function broadPhase(value: string): SeasonPhase {
  if (value === "setup" || value === "collection") return "setup";
  if (value === "dismantling" || value === "return") return "dismantling";
  return "event";
}

function joinDates(rows: Array<{ date: string; phase: SeasonPhase }>): SeasonSpan[] {
  const unique = [...new Map(rows.map(row => [`${row.phase}:${row.date}`, row])).values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.phase.localeCompare(b.phase));
  const result: SeasonSpan[] = [];
  for (const row of unique) {
    const previous = result.at(-1);
    if (previous && previous.phase === row.phase && addScheduleDays(previous.end, 1) === row.date) {
      previous.end = row.date;
    } else result.push({ phase: row.phase, start: row.date, end: row.date });
  }
  return result;
}

function singleDateSpans(entry: ScheduleEntry): SeasonSpan[] {
  const start = scheduleDate(entry.start);
  const end = scheduleDate(entry.end);
  if (!start && !end) return [];
  const kind = scheduleEntryKind(entry);
  if (kind === "dry_hire") {
    if (!start || !end || end < start) return [{ phase: "event", start: start || end!, end: start || end! }];
    if (start === end) return [{ phase: "event", start, end }];
    const spans: SeasonSpan[] = [{ phase: "setup", start, end: start }];
    if (addScheduleDays(start, 1) <= addScheduleDays(end, -1)) {
      spans.push({ phase: "event", start: addScheduleDays(start, 1), end: addScheduleDays(end, -1) });
    }
    if (end !== start) spans.push({ phase: "dismantling", start: end, end });
    return spans;
  }
  const show = scheduleDate(entry.showDate) || start || end!;
  const spans: SeasonSpan[] = [];
  if (start && start < show) spans.push({ phase: "setup", start, end: addScheduleDays(show, -1) });
  const eventEnd = end && show < end ? addScheduleDays(end, -1) : show;
  if (show <= eventEnd) spans.push({ phase: "event", start: show, end: eventEnd });
  if (end && end > show) spans.push({ phase: "dismantling", start: end, end });
  return spans;
}

export function seasonEntrySpans(entry: ScheduleEntry): SeasonSpan[] {
  const daily = (entry.scheduleRows || [])
    .filter(row => scheduleDate(row.date))
    .map(row => ({ date: row.date, phase: broadPhase(row.phase) }));
  return daily.length ? joinDates(daily) : singleDateSpans(entry);
}

export function seasonEntryDates(entry: ScheduleEntry) {
  const spans = seasonEntrySpans(entry);
  if (!spans.length) return null;
  return {
    first: spans.reduce((value, span) => span.start < value ? span.start : value, spans[0].start),
    last: spans.reduce((value, span) => span.end > value ? span.end : value, spans[0].end),
  };
}

export function buildSeasonMonths(entries: ScheduleEntry[], months: string[], today: string): SeasonMonth[] {
  return months.map(key => {
    const lastDay = monthDayCount(key);
    const monthStart = `${key}-01`, monthEnd = `${key}-${String(lastDay).padStart(2, "0")}`;
    const rows = sortScheduleEntries(entries).flatMap(entry => {
      const spans = seasonEntrySpans(entry).filter(span => span.start <= monthEnd && span.end >= monthStart);
      const dates = seasonEntryDates(entry);
      if (!spans.length || !dates) return [];
      return [{ entry, spans, firstDate: dates.first, lastDate: dates.last, completed: dates.last < today }];
    });
    const [label, year] = scheduleMonthLabel(key).split(" ");
    return { key, label, year, dayCount: lastDay, entries: rows };
  });
}

export function clippedMonthSpan(span: SeasonSpan, month: SeasonMonth) {
  const monthStart = `${month.key}-01`;
  const monthEnd = `${month.key}-${String(month.dayCount).padStart(2, "0")}`;
  const start = span.start < monthStart ? monthStart : span.start;
  const end = span.end > monthEnd ? monthEnd : span.end;
  return { startDay: day(start), endDay: day(end) };
}

export function seasonSummary(entries: ScheduleEntry[], months: string[], today: string) {
  const rows = sortScheduleEntries(entries).flatMap(entry => {
    const dates = seasonEntryDates(entry);
    return dates ? [{ entry, ...dates, completed: dates.last < today }] : [];
  });
  const eventDays = new Set<string>();
  for (const row of rows) {
    for (let date = row.first; date <= row.last; date = addScheduleDays(date, 1)) eventDays.add(date);
  }
  const byMonth = months.map(month => ({
    month,
    total: rows.filter(row => row.first.slice(0, 7) === month).length,
    completed: rows.filter(row => row.first.slice(0, 7) === month && row.completed).length,
  }));
  const clients = new Map<string, number>();
  for (const row of rows) {
    const client = row.entry.client_company?.trim() || "Not specified";
    clients.set(client, (clients.get(client) || 0) + 1);
  }
  return {
    rows,
    total: rows.length,
    completed: rows.filter(row => row.completed).length,
    upcoming: rows.filter(row => !row.completed).length,
    eventDays: eventDays.size,
    byMonth,
    topClients: [...clients].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8),
  };
}
