import { seasonEntryDates } from "./eventScheduleSeason";
import { addScheduleDays, scheduleDate, type ScheduleEntry } from "./eventSchedule";

function entryDates(entry: ScheduleEntry) {
  if (entry.start && entry.end && entry.end < entry.start) return null;
  const dates = seasonEntryDates(entry);
  if (!dates) return null;
  for (const day of entry.scheduleRows || []) {
    if (day.end_next_day && scheduleDate(day.date)) {
      const end = addScheduleDays(day.date, 1);if (end > dates.last) dates.last = end;
    }
  }
  return dates;
}

/** Preserve an explicit selection; otherwise prefer an ongoing event, then the next one. */
export function calendarSelectedEntry(entries: ScheduleEntry[], selectedId: string, today: string) {
  const chosen = entries.find(entry => entry.id === selectedId);
  if (chosen) return chosen;
  const dated = entries.flatMap(entry => {
    const dates = entryDates(entry);
    return dates && dates.last >= dates.first ? [{ entry, ...dates }] : [];
  });
  const ongoing = dated.filter(value => value.first <= today && value.last >= today)
    .sort((a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first) || a.entry.id.localeCompare(b.entry.id));
  return ongoing[0]?.entry || dated.filter(value => value.first > today)
    .sort((a, b) => a.first.localeCompare(b.first) || a.last.localeCompare(b.last) || a.entry.id.localeCompare(b.entry.id))[0]?.entry || null;
}

export function calendarSelectionLabel(entry: ScheduleEntry, today: string) {
  const dates = entryDates(entry);
  return dates && dates.first <= today && dates.last >= today ? "Ongoing event"
    : dates && dates.first > today ? "Upcoming event" : "Selected event";
}
