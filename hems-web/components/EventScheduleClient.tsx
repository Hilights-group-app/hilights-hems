"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Loader2, MapPin, Plus, RefreshCw,House,Pencil,Eye } from "lucide-react";
import NavigationFeedbackLink from "@/components/NavigationFeedbackLink";
import EventScheduleDrawer from "@/components/EventScheduleDrawer";
import EventScheduleAddEvent from "@/components/EventScheduleAddEvent";
import CalendarMonthGrid from "@/components/CalendarMonthGrid";
import EventSchedulePdfButton from "@/components/EventSchedulePdfButton";
import { useAppLayout } from "@/lib/useAppLayout";
import { usePhoneCalendar } from "@/lib/usePhoneCalendar";
import { useCalendarEventForm } from "@/lib/useCalendarEventForm";
import { useCalendarPermissions } from "@/lib/useCalendarPermissions";
import { calendarEventDateFields } from "@/lib/calendarEvents";
import { calendarPhaseLabel,calendarTimingLabel } from "@/lib/calendarDailySchedule";
import { visibleCalendarDays } from "@/lib/calendarMonthLayout";
import { calendarEventHue, calendarGridIncludes, upcomingLaneEntries } from "@/lib/calendarEventLanes";
import { calendarLocationHref } from "@/lib/calendarLocation";
import { useEventSchedule } from "@/lib/useEventSchedule";
import {
  addScheduleDays, filterScheduleEntries, mergeScheduleEvents, scheduleDateLabel,
  scheduleMonthDays, scheduleMonthLabel, scheduleToday, shiftScheduleMonth, scheduleDayEntries,
  submittedHireScheduleRecords, scheduleEntryKind,
  type ScheduleEntry,
} from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

export default function EventScheduleClient() {
  const [today, setToday] = useState(scheduleToday);
  const [month, setMonth] = useState(() => scheduleToday().slice(0, 7));
  const [selected, setSelected] = useState(scheduleToday);
  const [selectedEntryId, setSelectedEntryId] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sidebarType, setSidebarType] = useState<"local_event"|"dry_hire">("local_event");
  const [type, setType] = useState("all");
  const desktop = useAppLayout() === "desktop";
  const phone=usePhoneCalendar();
  const activeType=phone?"all":type;
  const [panels, setPanels] = useState<{ left: HTMLElement | null; right: HTMLElement | null }>({ left: null, right: null });
  const [mobilePanel, setMobilePanel] = useState<"left" | "right" | null>(null);
  const dayButtons = useRef(new Map<string, HTMLButtonElement>());
  const days = useMemo(() => visibleCalendarDays(scheduleMonthDays(month),month), [month]);
  const activeSelected=selected;
  const state = useEventSchedule({ start: days[0], end: days.at(-1)! });
  const calendarAccess=useCalendarPermissions(state.owner);
  // Local Event lists remain independent; only submitted Dry Hires appear automatically.
  const entries = useMemo(() => mergeScheduleEvents(submittedHireScheduleRecords(state.records||[]), state.events, state.days), [state.records, state.events, state.days]);
  const creator = useCalendarEventForm(state.owner, activeSelected, (event,mode) => {
    if(mode==="create"||mode==="edit"){const date=event.start_date;setMonth(date.slice(0, 7));setSelected(date);setMobilePanel(null);}state.refresh();
  },calendarAccess.canEdit);
  const filtered = useMemo(() => filterScheduleEntries(entries, activeType, "all", ""), [entries, activeType]);
  const byDay = useMemo(() => new Map(days.map(day => [day, filtered.filter(entry => calendarGridIncludes(entry, day))])), [days, filtered]);
  const selectedEntries = filtered.filter(entry => calendarGridIncludes(entry, activeSelected));
  // Sidebar categories are independent of the grid/PDF filter. Use the whole
  // visible month so opening a later event never removes earlier list rows.
  const upcoming = useMemo(() => upcomingLaneEntries(entries, days, days[0]), [entries, days]);
  const sidebarUpcoming = upcoming.filter(item => (scheduleEntryKind(item.entry)==="dry_hire"?"dry_hire":"local_event")===sidebarType);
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
    setSelectedEntryId("");
    setDetailsOpen(false);
    const next = shiftScheduleMonth(month, delta);
    setMonth(next);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  }
  function goToday() {
    const date = scheduleToday();
    setToday(date); setMonth(date.slice(0, 7)); setSelected(date); setSelectedEntryId(""); setDetailsOpen(false);
  }
  function openSchedule(eventId:string) {
    void creator.openEditor(eventId);
    if(!desktop)setMobilePanel("right");
  }
  function selectDay(date:string){setSelected(date);setSelectedEntryId("");setDetailsOpen(true);if(!desktop)setMobilePanel("left");}
  function selectEntry(id:string,date:string){
    const entry=entries.find(item=>item.id===id);
    if(entry)setSidebarType(scheduleEntryKind(entry)==="dry_hire"?"dry_hire":"local_event");
    setSelected(date);setSelectedEntryId(id);setDetailsOpen(true);if(!desktop)setMobilePanel("left");
  }
  function toggleEntry(id:string,date:string){
    if(detailsOpen&&selectedEntryId===id){setSelectedEntryId("");setDetailsOpen(false);}
    else selectEntry(id,date);
  }
  function changeSidebarType(next:"local_event"|"dry_hire"){
    setSidebarType(next);setSelectedEntryId("");setDetailsOpen(false);
  }
  function moveDay(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = addScheduleDays(day, offsets[event.key]);
    if (!byDay.has(next)) setMonth(next.slice(0,7));
    setSelected(next);
    setSelectedEntryId("");
  }
  useEffect(() => {
    // Preserve keyboard focus only while the user is navigating the calendar.
    if (document.activeElement?.getAttribute("data-schedule-day")) dayButtons.current.get(activeSelected)?.focus();
  }, [activeSelected, month]);

  const dayPanel = <div className={styles.panel} data-schedule-day-panel>
    <div className={styles.sidebarTypeSwitch} role="group" aria-label="Sidebar event type">
      <button type="button" data-sidebar-type="local_event" aria-pressed={sidebarType==="local_event"} onClick={()=>changeSidebarType("local_event")}>Local Events</button>
      <button type="button" data-sidebar-type="dry_hire" aria-pressed={sidebarType==="dry_hire"} onClick={()=>changeSidebarType("dry_hire")}>Dry Hire</button>
    </div>
    {state.loading ? <p className={styles.empty} role="status">Loading events…</p> : null}
    {state.error ? <p className={styles.empty} role="status">Schedule unavailable. Refresh to try again.</p> : null}
    {state.authReady && !state.signedIn ? <p className={styles.empty}>Sign in to view events.</p> : null}
    {detailsOpen&&!selectedEntryId?<details id="schedule-day-details" className={`${styles.agenda} ${styles.dayDetails}`} open={detailsOpen} onToggle={event => setDetailsOpen(event.currentTarget.open)} aria-labelledby="schedule-day-heading" aria-busy={state.loading}>
      <summary className={styles.agendaHeading}><h2 id="schedule-day-heading">{scheduleDateLabel(activeSelected)}</h2><span>{showData && !state.loading ? `${selectedEntries.length} ${selectedEntries.length === 1 ? "entry" : "entries"}` : ""}</span></summary>
      {showData && !state.loading && !selectedEntries.length ? <p className={styles.empty}>No matching events on this day.</p> : null}
      {showData ? selectedEntries.map(entry => <ScheduleCard key={entry.id} entry={entry} date={activeSelected} onOpenSchedule={openSchedule} scheduleDisabled={!state.planningReady||creator.saving||state.loading} calendarEditable={creator.canCreate} />) : null}
    </details>:null}
    {showData ? <div className={styles.upcomingList} data-sidebar-event-list={sidebarType}>{sidebarUpcoming.map(item => {
      const expanded=detailsOpen&&selectedEntryId===item.entry.id;
      const summaryId=`schedule-summary-${item.entry.id}`,detailsId=`schedule-details-${item.entry.id}`;
      return <details key={item.entry.id} className={styles.sidebarEvent} data-schedule-accordion={item.entry.id} open={expanded} onToggle={event=>{
        if(event.currentTarget.open===expanded)return;
        if(event.currentTarget.open)selectEntry(item.entry.id,item.date);
        else if(selectedEntryId===item.entry.id){setSelectedEntryId("");setDetailsOpen(false);}
      }}>
        <summary id={summaryId} className={`${styles.upcomingItem} ${styles.eventSummary}`}
          data-schedule-summary={item.entry.id} aria-expanded={expanded} aria-controls={detailsId}
          style={{ borderLeftColor: `hsl(${calendarEventHue(item.entry)} 65% 43%)` }} onClick={event=>{event.preventDefault();toggleEntry(item.entry.id,item.date);}}>
          <span className={styles.eventSummaryText}>{desktop?<>
            <strong>{item.entry.title}</strong>
            {item.entry.clientName?.trim()?<span className={styles.summaryMeta}>Client: {item.entry.clientName}</span>:null}
            {item.entry.venue?.trim()?<span className={styles.summaryMeta}>Location: {item.entry.venue}</span>:null}
            <small className={styles.summaryDate}><CalendarDays size={11} aria-hidden="true"/><span><time dateTime={item.entry.start||item.date}>{scheduleDateLabel(item.entry.start||item.date)}</time>{item.entry.end&&item.entry.end!==(item.entry.start||item.date)?<> – <time dateTime={item.entry.end}>{scheduleDateLabel(item.entry.end)}</time></>:null}</span></small>
          </>:<><small>{scheduleDateLabel(item.date)}</small><strong>{item.entry.title}</strong><span>{item.label}{item.timing ? ` · ${item.timing}` : ""}</span></>}</span>
          <ChevronDown size={13} className={styles.eventSummaryChevron} aria-hidden="true"/>
        </summary>
        {expanded?<div id={detailsId} role="region" aria-labelledby={summaryId} className={styles.inlineEventDetails}>
          <ScheduleCard entry={item.entry} date={activeSelected} inline onOpenSchedule={openSchedule} scheduleDisabled={!state.planningReady||creator.saving||state.loading} calendarEditable={creator.canCreate}/>
        </div>:null}
      </details>;
    })}</div> : null}
    {showData&&!state.loading&&!sidebarUpcoming.length?<p className={styles.empty}>{`No ${sidebarType==="dry_hire"?"Dry Hire":"Local Events"} in this month.`}</p>:null}
    {showData && invalidEntries.length > 0 ? <section className={styles.agenda} aria-label="Dates to review"><div className={styles.agendaHeading}><h2>Dates to review</h2></div>{invalidEntries.map(entry => <ScheduleCard key={entry.id} entry={entry} date={selected} onOpenSchedule={openSchedule} scheduleDisabled={!state.planningReady||creator.saving} />)}</section> : null}
  </div>;
  const addPanel = <div className={styles.panel} data-schedule-add-panel>{calendarAccess.canEdit||creator.editor?<EventScheduleAddEvent creator={creator} enabled={state.signedIn && state.planningReady && !state.error} setupNotice={state.setupNotice} />:<section className={styles.addCard}><h2 className={styles.panelTitle}>Event Schedule</h2><p className={styles.formHint} role="status">{calendarAccess.loading?"Checking calendar permissions…":calendarAccess.error||"Read-only. Only Admin and Project Manager can create or edit calendar events."}</p></section>}</div>;

  return <div className={styles.page} data-event-schedule data-schedule-view="month" data-phone-calendar={phone||undefined}>
    <header className={styles.header}>
      <div className={styles.heading}><span className={styles.headingIcon}><CalendarDays size={15} aria-hidden="true" /></span><h1>Event Schedule</h1></div>
      <div className={styles.headerActions}>
        {!desktop ? <>
          <button type="button" className={styles.button} onClick={() => setMobilePanel("left")} aria-label="Show selected day's events"><ClipboardList size={14} />Day events</button>
          {creator.canCreate?<button type="button" className={styles.button} onClick={() => setMobilePanel("right")} aria-label="Add Event"><Plus size={14} />Add Event</button>:null}
        </> : null}
        <EventSchedulePdfButton entries={filtered} month={month} type={activeType} owner={state.owner} updatedAt={state.updatedAt}
          disabled={!showData||state.loading||state.truncated} />
        <NavigationFeedbackLink href="/" className={`${styles.button} ${styles.homeButton}`} aria-label="Home" title="Home" loadingLabel=""><House size={18} aria-hidden="true" /></NavigationFeedbackLink>
      </div>
    </header>

    <section className={styles.calendar} aria-label="Events calendar">
      <div className={styles.toolbar}>
        <div className={styles.monthControls}>
          <button type="button" className={styles.iconButton} aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={14} /></button>
          <h2 aria-live="polite">{scheduleMonthLabel(month)}</h2>
          <button type="button" className={styles.iconButton} aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={14} /></button>
        </div>
        <div className={styles.toolbarActions}>
          <button type="button" className={styles.button} onClick={goToday}>Today</button>
          <button type="button" className={styles.button} disabled={state.loading || !state.signedIn} onClick={state.refresh} aria-label="Refresh Event Schedule">
            {state.loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}<span>Refresh</span>
          </button>
        </div>
      {!phone?<div className={styles.filters}>
        <label className={styles.select}><span className="sr-only">Event type</span><select aria-label="Event type filter" value={type} onChange={event => setType(event.target.value)}><option value="all">All types</option><option value="local_event">Local Event</option><option value="dry_hire">Dry Hire</option></select><ChevronDown size={14} aria-hidden="true" /></label>
      </div>:null}
      </div>

      {state.error ? <p role="alert" className={styles.error}>{state.error}</p> : null}
      {state.setupNotice ? <p role="alert" className={styles.warning}>{state.setupNotice}</p> : null}
      {state.truncated && showData ? <p role="alert" className={styles.warning}>This period has too many events or schedule entries to display in full. The calendar is incomplete; review another date range.</p> : null}
      {state.authReady && !state.signedIn ? <p role="status" className={styles.warning}>Sign in to view Event Schedule.</p> : null}
      <CalendarMonthGrid entries={filtered} days={days} month={month} selected={selected} today={today} showData={showData} loading={state.loading} byDay={byDay} maxLanes={desktop&&!phone?4:3} onSelect={selectDay} onSelectEntry={selectEntry} onKeyDown={moveDay} onDayRef={(date,node)=>{if(node)dayButtons.current.set(date,node);else dayButtons.current.delete(date);}} />
      <footer className={styles.calendarFoot}>
        {state.loading ? <span role="status" className={styles.loading}><Loader2 size={14} className="animate-spin" />Loading schedule…</span>
          : state.updatedAt && !state.error ? <span>Updated {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }).format(state.updatedAt)} · Dubai</span> : <span>Dubai dates</span>}
      </footer>
    </section>

    {desktop && panels.left ? createPortal(dayPanel, panels.left) : null}
    {desktop && panels.right ? createPortal(addPanel, panels.right) : null}
    {!desktop && mobilePanel ? <EventScheduleDrawer title={mobilePanel === "left" ? "Day events" : creator.editor?"Event Schedule":"Add Event"} side={mobilePanel} onClose={() => { if (!creator.saving) setMobilePanel(null); }} dismissible={!creator.saving}>{mobilePanel === "left" ? dayPanel : addPanel}</EventScheduleDrawer> : null}
  </div>;
}

function ScheduleCard({ entry,date,onOpenSchedule,scheduleDisabled,calendarEditable=false,inline=false }: { entry: ScheduleEntry;date:string;onOpenSchedule:(id:string)=>void;scheduleDisabled:boolean;calendarEditable?:boolean;inline?:boolean }) {
  const locationHref=calendarLocationHref(entry.venue||"",entry.locationUrl);
  const kind=entry.source==="list"?entry.list_type:entry.planningType;
  const detailDays=kind==="dry_hire"?(entry.scheduleRows||[]).filter(day=>day.phase==="collection"||day.phase==="return").sort((a,b)=>a.date.localeCompare(b.date)||a.phase.localeCompare(b.phase)):inline?[...(entry.scheduleRows||[])].sort((a,b)=>a.date.localeCompare(b.date)||a.phase.localeCompare(b.phase)):scheduleDayEntries(entry,date);
  const actionLabel=`${calendarEditable?"Edit event":"View schedule"}: ${entry.title}`;
  return <article className={`${styles.entry} ${kind === "dry_hire" ? styles.hireEntry : styles.localEntry} ${inline?styles.inlineEntry:""}`} data-schedule-entry={entry.id}>
    <div className={styles.entryTop}><span className={`${styles.typeBadge} ${kind === "dry_hire" ? styles.hireEvent : styles.localEvent}`}>{kind === "local_event" ? "Local Event" : kind === "dry_hire" ? "Dry Hire" : "Event"}</span><span className={styles.status}>{entry.source==="list"?`${entry.reference} · ${entry.status==="partially_returned"?"Partially returned":entry.status[0].toUpperCase()+entry.status.slice(1)}`:"Planned"}</span>
      {inline&&entry.source==="event"&&entry.calendar_event_id?<button type="button" className={styles.scheduleIconButton} aria-label={actionLabel} title={actionLabel} disabled={scheduleDisabled} onClick={()=>onOpenSchedule(entry.calendar_event_id!)}>{calendarEditable?<Pencil size={13} aria-hidden="true"/>:<Eye size={13} aria-hidden="true"/>}</button>:null}
    </div>
    {!inline?<h3>{entry.title}</h3>:null}
    {!inline&&entry.clientName?<p className={styles.clientName}>Client: <strong>{entry.clientName}</strong></p>:null}
    {locationHref?<a className={styles.location} href={locationHref} target="_blank" rel="noopener noreferrer"><MapPin size={12} aria-hidden="true" />{entry.venue||"Open location"}</a>:entry.venue?<p className={styles.location}>{entry.venue}</p>:null}
    {entry.scheduleMode==="daily"?<div className={styles.phaseList}>{detailDays.length?detailDays.map(day=><div key={`${day.date}:${day.phase}`}><strong>{calendarPhaseLabel(day.phase)}</strong><span>{kind==="dry_hire"||inline?`${scheduleDateLabel(day.date)} · ${calendarTimingLabel(day)}`:day.date===date?calendarTimingLabel(day):`Continues from ${scheduleDateLabel(day.date)} · ends ${day.end_time||"TBC"}`}</span></div>):<p className={styles.formHint}>No phase scheduled on this day.</p>}</div>:<div className={styles.entryDates}>{calendarEventDateFields(kind==="local_event"?"local_event":kind==="dry_hire"?"dry_hire":null,entry.start,entry.end,entry.showDate).map(field=><span key={field.label}><strong>{field.label}:</strong> {scheduleDateLabel(field.value)}</span>)}</div>}
    {entry.created_by_name?<p className={styles.formHint}>Created by {entry.created_by_name}</p>:null}
    {!inline&&entry.source==="event"&&entry.calendar_event_id?<button type="button" className={styles.scheduleButton} disabled={scheduleDisabled} onClick={()=>onOpenSchedule(entry.calendar_event_id!)}><CalendarDays size={12} />{calendarEditable?"Edit event":"View schedule"}</button>:null}
    {entry.note ? <p className={styles.eventNote}>{entry.note}</p> : null}
    {entry.dateWarning ? <p className={styles.dateWarning}>{entry.dateWarning}</p> : null}
  </article>;
}
