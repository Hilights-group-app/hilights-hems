"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Loader2, MapPin, Plus, RefreshCw,House } from "lucide-react";
import NavigationFeedbackLink from "@/components/NavigationFeedbackLink";
import EventScheduleDrawer from "@/components/EventScheduleDrawer";
import EventScheduleAddEvent from "@/components/EventScheduleAddEvent";
import CalendarMonthGrid from "@/components/CalendarMonthGrid";
import CalendarEventLanes from "@/components/CalendarEventLanes";
import { useAppLayout } from "@/lib/useAppLayout";
import { usePhoneCalendar } from "@/lib/usePhoneCalendar";
import { useCalendarEventForm } from "@/lib/useCalendarEventForm";
import { useCalendarPermissions } from "@/lib/useCalendarPermissions";
import { calendarEventDateFields } from "@/lib/calendarEvents";
import { calendarPhaseLabel,calendarTimingLabel } from "@/lib/calendarDailySchedule";
import { visibleCalendarDays } from "@/lib/calendarMonthLayout";
import { calendarEventHue, calendarForwardDays, calendarMonthTimelineDays, upcomingLaneEntries } from "@/lib/calendarEventLanes";
import { calendarLocationHref } from "@/lib/calendarLocation";
import { useEventSchedule } from "@/lib/useEventSchedule";
import {
  addScheduleDays, filterScheduleEntries, mergeScheduleEvents, scheduleDateLabel, scheduleEntryKind, scheduleIncludes,
  scheduleMonthDays, scheduleMonthLabel, scheduleToday, shiftScheduleMonth, scheduleDayEntries,
  type ScheduleEntry,
} from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

export default function EventScheduleClient() {
  const [today, setToday] = useState(scheduleToday);
  const [month, setMonth] = useState(() => scheduleToday().slice(0, 7));
  const [selected, setSelected] = useState(scheduleToday);
  const [view, setView] = useState<"week" | "month">("week");
  const [selectedEntryId, setSelectedEntryId] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [type, setType] = useState("all");
  const desktop = useAppLayout() === "desktop";
  const phone=usePhoneCalendar();
  const [phoneStart,setPhoneStart]=useState(scheduleToday);
  const [phoneReset,setPhoneReset]=useState(0);
  const activeView=phone?"week":view;
  const forwardStart=phoneStart<today?today:phoneStart;
  const [panels, setPanels] = useState<{ left: HTMLElement | null; right: HTMLElement | null }>({ left: null, right: null });
  const [mobilePanel, setMobilePanel] = useState<"left" | "right" | null>(null);
  const dayButtons = useRef(new Map<string, HTMLButtonElement>());
  const monthDays = useMemo(() => visibleCalendarDays(scheduleMonthDays(month),month), [month]);
  const weekDays = useMemo(() => phone?calendarForwardDays(forwardStart):calendarMonthTimelineDays(month), [phone,forwardStart,month]);
  const days = activeView === "week" ? weekDays : monthDays;
  const activeSelected=(phone||activeView==="week")&&(selected<days[0]||selected>days.at(-1)!)?days[0]:selected;
  const state = useEventSchedule({ start: days[0], end: days.at(-1)! });
  const calendarAccess=useCalendarPermissions(state.owner);
  // Calendar entries are manual agenda events only. Old equipment links are dormant.
  const entries = useMemo(() => mergeScheduleEvents([], state.events, state.days), [state.events, state.days]);
  const creator = useCalendarEventForm(state.owner, activeSelected, (event,mode) => {
    if(mode==="create"||mode==="edit"){const date=phone&&event.start_date<today?today:event.start_date;setMonth(date.slice(0, 7));setSelected(date);if(phone)setPhoneStart(date);setMobilePanel(null);}state.refresh();
  },calendarAccess.canEdit);
  const filtered = useMemo(() => filterScheduleEntries(entries, type, "all", ""), [entries, type]);
  const byDay = useMemo(() => new Map(days.map(day => [day, filtered.filter(entry => scheduleIncludes(entry, day))])), [days, filtered]);
  const selectedEntries = filtered.filter(entry => scheduleIncludes(entry, activeSelected));
  const selectedEntry = filtered.find(entry => entry.id === selectedEntryId&&(!phone||scheduleIncludes(entry,activeSelected)));
  const displayedEntries = selectedEntry ? [selectedEntry] : selectedEntries;
  const upcoming = useMemo(() => upcomingLaneEntries(filtered, weekDays, activeSelected), [filtered, weekDays, activeSelected]);
  const invalidEntries = filtered.filter(entry => entry.start && entry.end && entry.end < entry.start);
  // Stale rows are retained for background reads, but never presented as current after an error.
  const showData = state.authReady && state.signedIn && !state.error;

  useEffect(() => {
    setPanels(desktop ? { left: document.getElementById("event-schedule-left"), right: document.getElementById("event-schedule-right") } : { left: null, right: null });
    setMobilePanel(null);
  }, [desktop]);

  useEffect(() => {
    const wake = () => setToday(scheduleToday());
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => { window.removeEventListener("focus", wake); document.removeEventListener("visibilitychange", wake); };
  }, []);

  function moveMonth(delta: number) {
    if(phone){if(delta<=0)return;const next=addScheduleDays(forwardStart,15);setPhoneStart(next);setMonth(next.slice(0,7));setSelected(next);setSelectedEntryId("");setDetailsOpen(false);return;}
    setSelectedEntryId("");
    setDetailsOpen(false);
    const next = shiftScheduleMonth(month, delta);
    setMonth(next);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  }
  function goToday() {
    const date = scheduleToday();
    setToday(date); setMonth(date.slice(0, 7)); setSelected(date);setPhoneStart(date);if(phone)setPhoneReset(value=>value+1); setSelectedEntryId(""); setDetailsOpen(false);
  }
  function openSchedule(eventId:string) {
    void creator.openEditor(eventId);
    if(!desktop)setMobilePanel("right");
  }
  function selectDay(date:string){if(phone&&date<weekDays[0])return;setSelected(date);setSelectedEntryId("");setDetailsOpen(true);if(!desktop)setMobilePanel("left");}
  function selectEntry(id:string,date:string){if(phone&&date<weekDays[0])return;setSelected(date);setSelectedEntryId(id);setDetailsOpen(true);if(!desktop)setMobilePanel("left");}
  function moveDay(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const requested = addScheduleDays(day, offsets[event.key]);
    const next=phone&&requested<weekDays[0]?weekDays[0]:requested;
    if (!byDay.has(next)) {setMonth(next.slice(0,7));if(phone)setPhoneStart(next);}
    setSelected(next);
    setSelectedEntryId("");
  }
  useEffect(() => {
    // Preserve keyboard focus only while the user is navigating the calendar.
    if (document.activeElement?.getAttribute("data-schedule-day")) dayButtons.current.get(activeSelected)?.focus();
  }, [activeSelected, month]);

  const dayPanel = <div className={styles.panel} data-schedule-day-panel>
    <h2 className={styles.panelTitle}>Today &amp; Upcoming</h2>
    {showData ? <div className={styles.upcomingList}>{upcoming.map(item => <button key={item.entry.id} type="button" className={styles.upcomingItem}
      data-schedule-summary={item.entry.id} aria-expanded={detailsOpen&&selectedEntryId===item.entry.id} aria-controls="schedule-day-details"
      style={{ borderLeftColor: `hsl(${calendarEventHue(item.entry)} 65% 43%)` }} onClick={() => selectEntry(item.entry.id,item.date)}>
      {desktop?<>
        <strong>{item.entry.title}</strong>
        {item.entry.clientName?.trim()?<span className={styles.summaryMeta}>Client: {item.entry.clientName}</span>:null}
        {item.entry.venue?.trim()?<span className={styles.summaryMeta}>Location: {item.entry.venue}</span>:null}
        <small className={styles.summaryDate}><CalendarDays size={11} aria-hidden="true"/><span><time dateTime={item.entry.start||item.date}>{scheduleDateLabel(item.entry.start||item.date)}</time>{item.entry.end&&item.entry.end!==(item.entry.start||item.date)?<> – <time dateTime={item.entry.end}>{scheduleDateLabel(item.entry.end)}</time></>:null}</span></small>
      </>:<><small>{scheduleDateLabel(item.date)}</small><strong>{item.entry.title}</strong><span>{item.label}{item.timing ? ` · ${item.timing}` : ""}</span></>}
    </button>)}</div> : null}
    <details id="schedule-day-details" className={`${styles.agenda} ${styles.dayDetails}`} open={detailsOpen} onToggle={event => setDetailsOpen(event.currentTarget.open)} aria-labelledby="schedule-day-heading" aria-busy={state.loading}>
      <summary className={styles.agendaHeading}><h2 id="schedule-day-heading">{scheduleDateLabel(activeSelected)}</h2><span>{showData && !state.loading ? `${displayedEntries.length} ${displayedEntries.length === 1 ? "entry" : "entries"}` : ""}</span></summary>
      {state.loading ? <p className={styles.empty} role="status">Loading events…</p> : null}
      {showData && !state.loading && !displayedEntries.length ? <p className={styles.empty}>No matching events on this day.</p> : null}
      {showData ? displayedEntries.map(entry => <ScheduleCard key={entry.id} entry={entry} date={activeSelected} onOpenSchedule={openSchedule} scheduleDisabled={!state.planningReady||creator.saving} calendarEditable={creator.canCreate} />) : null}
      {state.error ? <p className={styles.empty}>Schedule unavailable. Refresh to try again.</p> : null}
      {state.authReady && !state.signedIn ? <p className={styles.empty}>Sign in to view events.</p> : null}
    </details>
    {showData && invalidEntries.length > 0 ? <section className={styles.agenda} aria-label="Dates to review"><div className={styles.agendaHeading}><h2>Dates to review</h2></div>{invalidEntries.map(entry => <ScheduleCard key={entry.id} entry={entry} date={selected} onOpenSchedule={openSchedule} scheduleDisabled={!state.planningReady||creator.saving} />)}</section> : null}
  </div>;
  const addPanel = <div className={styles.panel} data-schedule-add-panel>{calendarAccess.canEdit||creator.editor?<EventScheduleAddEvent creator={creator} enabled={state.signedIn && state.planningReady && !state.error} setupNotice={state.setupNotice} />:<section className={styles.addCard}><h2 className={styles.panelTitle}>Event Schedule</h2><p className={styles.formHint} role="status">{calendarAccess.loading?"Checking calendar permissions…":calendarAccess.error||"Read-only. Only Admin and Project Manager can create or edit calendar events."}</p></section>}</div>;

  return <div className={styles.page} data-event-schedule data-schedule-view={activeView} data-phone-calendar={phone||undefined}>
    <header className={styles.header}>
      <div className={styles.heading}><span className={styles.headingIcon}><CalendarDays size={15} aria-hidden="true" /></span><h1>Event Schedule</h1></div>
      <div className={styles.headerActions}>
        {!desktop ? <>
          <button type="button" className={styles.button} onClick={() => setMobilePanel("left")} aria-label="Show selected day's events"><ClipboardList size={14} />Day events</button>
          {creator.canCreate?<button type="button" className={styles.button} onClick={() => setMobilePanel("right")} aria-label="Add Event"><Plus size={14} />Add Event</button>:null}
        </> : null}
        <NavigationFeedbackLink href="/" className={styles.button} aria-label="Home"><House size={13} /><span>Home</span></NavigationFeedbackLink>
      </div>
    </header>

    <section className={styles.calendar} aria-label="Events calendar">
      <div className={styles.toolbar}>
        <div className={styles.monthControls}>
          {!phone?<button type="button" className={styles.iconButton} aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={14} /></button>:null}
          <h2 aria-live="polite">{phone?`From ${scheduleDateLabel(weekDays[0])}`:scheduleMonthLabel(month)}</h2>
          <button type="button" className={styles.iconButton} aria-label={phone?"Next 15 days":"Next month"} onClick={() => moveMonth(1)}><ChevronRight size={14} /></button>
        </div>
        {!phone?<div className={styles.viewSwitch} role="group" aria-label="Calendar view">
          {(["month","week"] as const).map(mode => <button key={mode} type="button" aria-pressed={view === mode} onClick={() => {setView(mode);setMonth(activeSelected.slice(0,7));}}>{mode === "week" ? "Timeline" : "Month"}</button>)}
        </div>:null}
        <div className={styles.toolbarActions}>
          <button type="button" className={styles.button} onClick={goToday}>Today</button>
          <button type="button" className={styles.button} disabled={state.loading || !state.signedIn} onClick={state.refresh} aria-label="Refresh Event Schedule">
            {state.loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}<span>Refresh</span>
          </button>
        </div>
      <div className={styles.filters}>
        <label className={styles.select}><span className="sr-only">Event type</span><select aria-label="Event type filter" value={type} onChange={event => setType(event.target.value)}><option value="all">All types</option><option value="local_event">Local Event</option><option value="dry_hire">Dry Hire</option></select><ChevronDown size={14} aria-hidden="true" /></label>
      </div>
      </div>

      {state.error ? <p role="alert" className={styles.error}>{state.error}</p> : null}
      {state.setupNotice ? <p role="alert" className={styles.warning}>{state.setupNotice}</p> : null}
      {state.truncated && showData ? <p role="alert" className={styles.warning}>This period has too many events or schedule entries to display in full. The calendar is incomplete; review another date range.</p> : null}
      {state.authReady && !state.signedIn ? <p role="status" className={styles.warning}>Sign in to view Event Schedule.</p> : null}
      {activeView === "week" ? <CalendarEventLanes key={`${phone?`phone:${phoneReset}`:"month-timeline"}:${weekDays[0]}`} phoneOverview={phone} monthOverview={!phone} entries={filtered} days={weekDays} selected={activeSelected} selectedEntryId={selectedEntryId} today={today} showData={showData} loading={state.loading} onSelect={selectDay} onSelectEntry={selectEntry} onKeyDown={moveDay} onDayRef={(date,node)=>{if(node)dayButtons.current.set(date,node);else dayButtons.current.delete(date);}} />
        : <CalendarMonthGrid entries={filtered} days={days} month={month} selected={selected} today={today} showData={showData} loading={state.loading} byDay={byDay} onSelect={selectDay} onKeyDown={moveDay} onDayRef={(date,node)=>{if(node)dayButtons.current.set(date,node);else dayButtons.current.delete(date);}} />}
      <footer className={styles.calendarFoot}>
        {state.loading ? <span role="status" className={styles.loading}><Loader2 size={14} className="animate-spin" />Loading schedule…</span>
          : state.updatedAt && !state.error ? <span>Updated {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }).format(state.updatedAt)} · Dubai</span> : <span>Dubai dates</span>}
        <span>{phone?"15 days visible · Swipe for later dates.":view === "week" ? `${weekDays.length} days · Full month.` : ""}</span>
      </footer>
    </section>

    {desktop && panels.left ? createPortal(dayPanel, panels.left) : null}
    {desktop && panels.right ? createPortal(addPanel, panels.right) : null}
    {!desktop && mobilePanel ? <EventScheduleDrawer title={mobilePanel === "left" ? "Day events" : creator.editor?"Event Schedule":"Add Event"} side={mobilePanel} onClose={() => { if (!creator.saving) setMobilePanel(null); }} dismissible={!creator.saving}>{mobilePanel === "left" ? dayPanel : addPanel}</EventScheduleDrawer> : null}
  </div>;
}

function ScheduleCard({ entry,date,onOpenSchedule,scheduleDisabled,calendarEditable=false }: { entry: ScheduleEntry;date:string;onOpenSchedule:(id:string)=>void;scheduleDisabled:boolean;calendarEditable?:boolean }) {
  const locationHref=calendarLocationHref(entry.venue||"",entry.locationUrl);
  return <article className={`${styles.entry} ${entry.planningType === "dry_hire" ? styles.hireEntry : styles.localEntry}`} data-schedule-entry={entry.id}>
    <div className={styles.entryTop}><span className={`${styles.typeBadge} ${entry.planningType === "dry_hire" ? styles.hireEvent : styles.localEvent}`}>{entry.planningType === "local_event" ? "Local Event" : entry.planningType === "dry_hire" ? "Dry Hire" : "Event"}</span><span className={styles.status}>Planned</span></div>
    <h3>{entry.title}</h3>
    {entry.clientName?<p className={styles.clientName}>Client: <strong>{entry.clientName}</strong></p>:null}
    {locationHref?<a className={styles.location} href={locationHref} target="_blank" rel="noopener noreferrer"><MapPin size={12} aria-hidden="true" />{entry.venue||"Open location"}</a>:entry.venue?<p className={styles.location}>{entry.venue}</p>:null}
    {entry.scheduleMode==="daily"?<div className={styles.phaseList}>{scheduleDayEntries(entry,date).length?scheduleDayEntries(entry,date).map(day=><div key={`${day.date}:${day.phase}`}><strong>{calendarPhaseLabel(day.phase)}</strong><span>{day.date===date?calendarTimingLabel(day):`Continues from ${scheduleDateLabel(day.date)} · ends ${day.end_time||"TBC"}`}</span></div>):<p className={styles.formHint}>No phase scheduled on this day.</p>}</div>:<div className={styles.entryDates}>{calendarEventDateFields(entry.planningType,entry.start,entry.end,entry.showDate).map(field=><span key={field.label}><strong>{field.label}:</strong> {scheduleDateLabel(field.value)}</span>)}</div>}
    {entry.created_by_name?<p className={styles.formHint}>Created by {entry.created_by_name}</p>:null}
    {entry.calendar_event_id?<button type="button" className={styles.scheduleButton} disabled={scheduleDisabled} onClick={()=>onOpenSchedule(entry.calendar_event_id!)}><CalendarDays size={12} />{calendarEditable?"Edit event":"View schedule"}</button>:null}
    {entry.note ? <p className={styles.eventNote}>{entry.note}</p> : null}
    {entry.dateWarning ? <p className={styles.dateWarning}>{entry.dateWarning}</p> : null}
  </article>;
}
