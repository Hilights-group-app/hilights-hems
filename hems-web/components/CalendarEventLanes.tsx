"use client";

import { useMemo, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { calendarEventHue, calendarPhaseStyle, layoutEventLanes } from "@/lib/calendarEventLanes";
import { calendarSliceLabel } from "@/lib/calendarMonthLayout";
import { scheduleDateLabel, scheduleEntryKind, type ScheduleEntry } from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

const compactPhaseLabels:Record<string,string>={setup:"S",rehearsal:"R",show:"Sh",dismantling:"D",collection:"C",return:"Rt"};

export default function CalendarEventLanes({ entries, days, selected, selectedEntryId, today, showData, loading, onSelect, onSelectEntry, onKeyDown, onDayRef,phoneOverview=false,monthOverview=false }: {
  entries: ScheduleEntry[]; days: string[]; selected: string; selectedEntryId: string; today: string; showData: boolean; loading: boolean;
  onSelect: (date: string) => void; onSelectEntry: (id: string, date: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, date: string) => void;
  onDayRef: (date: string, node: HTMLButtonElement | null) => void;
  phoneOverview?:boolean;
  monthOverview?:boolean;
}) {
  const lanes = useMemo(() => layoutEventLanes(showData ? entries : [], days), [entries, days, showData]);
  const weekends=useMemo(()=>new Set(monthOverview&&!phoneOverview?days.filter(date=>[0,6].includes(new Date(`${date}T12:00:00Z`).getUTCDay())):[]),[days,monthOverview,phoneOverview]);
  const chooseDate = (event: MouseEvent<HTMLButtonElement>, start: number, end: number) => {
    if (event.detail === 0) return selected >= days[start] && selected <= days[end] ? selected : days[start];
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = rect.width ? (event.clientX - rect.left) / rect.width : 0;
    return days[start + Math.max(0, Math.min(end - start, Math.floor(fraction * (end - start + 1))))];
  };
  return <div className={styles.laneViewport} data-phone-overview={phoneOverview||undefined} data-month-overview={monthOverview&&!phoneOverview||undefined} tabIndex={0} role="region" aria-label={phoneOverview?"Event timeline from today, swipe for future dates":monthOverview?"Monthly event timeline, all dates visible":"Event timeline, scroll horizontally for later dates"} aria-busy={loading}>
    <div className={styles.laneTable} data-calendar-event-lanes style={{"--event-day-count":days.length} as CSSProperties}>
      <div className={styles.laneHeader}>
        <div className={styles.laneEventHeading}>Event</div>
        {days.map((date,index) => <button key={date} type="button" data-schedule-day={date} ref={node => onDayRef(date, node)}
          className={`${styles.laneDay} ${weekends.has(date)?styles.laneWeekendDay:""} ${date === selected ? styles.laneDaySelected : ""}`} data-weekend={weekends.has(date)||undefined} aria-label={scheduleDateLabel(date)}
          aria-current={date === today ? "date" : undefined} aria-pressed={date === selected} tabIndex={date === selected ? 0 : -1}
          onClick={() => onSelect(date)} onKeyDown={event => onKeyDown(event, date)}>
          <span>{phoneOverview?(index===0||date.endsWith("-01")?new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB",{month:"short",timeZone:"UTC"}):"\u00a0"):new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: monthOverview?"narrow":"short", timeZone: "UTC" })}</span>
          <strong>{Number(date.slice(-2))}{!phoneOverview&&!monthOverview?` ${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}`:""}</strong>
        </button>)}
      </div>
      {lanes.map(lane => {
        const { entry } = lane, first = lane.booking ? days[lane.booking.start] : lane.bars[0].startDate;
        const kind = scheduleEntryKind(entry), label = kind === "dry_hire" ? "Dry Hire" : kind === "local_event" ? "Local Event" : "Event";
        return <div key={entry.id} className={`${styles.laneRow} ${selectedEntryId === entry.id ? styles.laneRowSelected : ""}`}
          data-calendar-event-row={entry.id} style={{ "--event-accent": `hsl(${calendarEventHue(entry)} 65% 43%)` } as CSSProperties}>
          <button type="button" className={styles.laneEventName} onClick={() => onSelectEntry(entry.id, first)} aria-label={`View ${entry.title}`} title={entry.title}>
            <strong>{entry.title}</strong><span>{label}</span>{entry.venue && kind !== "dry_hire" ? <small>{entry.venue}</small> : null}
          </button>
          <div className={styles.laneTrack} style={{ "--event-tracks": lane.tracks } as CSSProperties}>
            {days.map((date,index) => <div key={date} className={`${styles.laneGridCell} ${weekends.has(date)?styles.laneWeekendCell:""} ${date === today ? styles.laneTodayCell : ""}`} data-weekend={weekends.has(date)||undefined} style={{gridColumn:index+1,gridRow:"1 / -1"}} aria-hidden="true" />)}
            {lane.booking ? <button type="button" className={styles.laneBooking} style={{ ...calendarPhaseStyle(entry, "dry_hire"), gridColumn: `${lane.booking.start + 1} / ${lane.booking.end + 2}`, gridRow: 1 }}
              aria-label={`${entry.title}, Dry Hire booking, ${scheduleDateLabel(days[lane.booking.start])} to ${scheduleDateLabel(days[lane.booking.end])}`}
              onClick={event => onSelectEntry(entry.id, chooseDate(event, lane.booking!.start, lane.booking!.end))}>{phoneOverview||monthOverview&&lane.booking.end-lane.booking.start<2?"DH":"Dry Hire"}</button> : null}
            {lane.slices.map(bar => <button key={bar.id} type="button" data-calendar-bar={entry.id} data-phase={bar.phase} data-shared-day={bar.shared||undefined}
              className={`${styles.lanePhase} ${bar.shared?styles.laneSharedPhase:""} ${bar.joinBefore ? styles.laneJoinBefore : ""} ${bar.joinAfter ? styles.laneJoinAfter : ""}`}
              style={{ ...calendarPhaseStyle(entry, bar.phase), gridColumn: `${bar.start + 1} / ${bar.end + 2}`, gridRow:1,
                marginLeft:bar.startFraction?`${bar.startFraction*100}%`:undefined,marginRight:bar.endFraction<1?`${(1-bar.endFraction)*100}%`:undefined }}
              title={`${entry.title} · ${bar.label} · ${scheduleDateLabel(bar.startDate)} to ${scheduleDateLabel(bar.endDate)}${bar.timing ? ` · ${bar.timing}` : ""}`}
              aria-label={`${entry.title}, ${bar.label}, ${scheduleDateLabel(bar.startDate)} to ${scheduleDateLabel(bar.endDate)}${bar.timing ? `, ${bar.timing}` : ""}`}
              onClick={event => onSelectEntry(entry.id, chooseDate(event, bar.start, bar.end))}>
              <strong>{phoneOverview||monthOverview&&(bar.shared||bar.end-bar.start<2)?compactPhaseLabels[bar.phase]||calendarSliceLabel(bar):calendarSliceLabel(bar)}</strong><span>{Number(bar.startDate.slice(-2))}{bar.endDate !== bar.startDate ? `–${Number(bar.endDate.slice(-2))}` : ""}</span>
              {bar.timing ? <small>{bar.timing.replaceAll(" – ","–")}</small> : null}
            </button>)}
          </div>
        </div>;
      })}
      {showData && !loading && !lanes.length ? <p className={styles.empty}>No matching events on these dates.</p> : null}
    </div>
  </div>;
}
