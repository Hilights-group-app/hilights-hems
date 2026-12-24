"use client";
import { workspaceBranch } from "@/lib/branchScope";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Loader2, MapPin, Plus, RefreshCw, House, Pencil } from "lucide-react";
import NavigationFeedbackLink from "@/components/NavigationFeedbackLink";
import EventScheduleDrawer from "@/components/EventScheduleDrawer";
import EventScheduleAddEvent from "@/components/EventScheduleAddEvent";
import EventScheduleDeleteEvent from "@/components/EventScheduleDeleteEvent";
import SeasonScheduleTimeline from "@/components/SeasonScheduleTimeline";
import EventSchedulePdfButton from "@/components/EventSchedulePdfButton";
import EventScheduleFixedHeader from "@/components/EventScheduleFixedHeader";
import { useAppLayout } from "@/lib/useAppLayout";
import { usePhoneCalendar } from "@/lib/usePhoneCalendar";
import { useCalendarEventForm } from "@/lib/useCalendarEventForm";
import { useCalendarEventDelete } from "@/lib/useCalendarEventDelete";
import { calendarSelectedEntry, calendarSelectionLabel } from "@/lib/calendarSelection";
import { useCalendarPermissions } from "@/lib/useCalendarPermissions";
import { calendarEventDateFields } from "@/lib/calendarEvents";
import { calendarPhaseLabel,calendarTimingLabel } from "@/lib/calendarDailySchedule";
import { calendarLocationHref } from "@/lib/calendarLocation";
import { useEventSchedule } from "@/lib/useEventSchedule";
import {
  filterScheduleEntries, mergeScheduleEvents, scheduleDateLabel,
  scheduleToday,
  submittedHireScheduleRecords,
  SCHEDULE_TYPE_OPTIONS, type ScheduleFilter, type ScheduleEntry,
} from "@/lib/eventSchedule";
import { scheduleSeason } from "@/lib/eventScheduleSeason";
import styles from "./EventSchedule.module.css";

export default function EventScheduleClient() {
  const branch = workspaceBranch();
  const localToday = () => scheduleToday(new Date(), branch === "ksa" ? "Asia/Riyadh" : "Asia/Dubai");
  const [today, setToday] = useState(localToday);
  const [seasonYear, setSeasonYear] = useState(() => scheduleSeason(localToday()).startYear);
  const [selected, setSelected] = useState(localToday);
  const [selectedEntryId, setSelectedEntryId] = useState("");
  const [rightMode, setRightMode] = useState<"empty" | "create" | "editor" | "delete">("empty");
  const [editSelection, setEditSelection] = useState<{ id: string; owner: string; branch: string } | null>(null);
  const [removed, setRemoved] = useState<string[]>([]), [notice, setNotice] = useState("");
  const [type, setType] = useState<ScheduleFilter>("local_event");
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [headerDock, setHeaderDock] = useState<HTMLDivElement | null>(null);
  const desktop = useAppLayout() === "desktop";
  const phone=usePhoneCalendar();
  const [panels, setPanels] = useState<{ left: HTMLElement | null; right: HTMLElement | null }>({ left: null, right: null });
  const [mobilePanel, setMobilePanel] = useState<"left" | "right" | null>(null);
  const season = useMemo(() => scheduleSeason(`${seasonYear}-09-01`), [seasonYear]);
  const activeSelected=selected;
  const state = useEventSchedule({ start: season.start, end: season.end });
  const calendarAccess=useCalendarPermissions(state.owner);
  // Local Event lists remain independent; only submitted Dry Hires appear automatically.
  const entries = useMemo(() => mergeScheduleEvents(submittedHireScheduleRecords(state.records||[]), state.events, state.days)
    .filter(entry => !removed.includes(entry.id)), [state.records, state.events, state.days, removed]);
  const creator = useCalendarEventForm(state.owner, activeSelected, (event,mode) => {
    if(mode==="create"||mode==="edit"){
      const date=event.start_date;setSeasonYear(scheduleSeason(date).startYear);setSelected(date);setSelectedEntryId(`event:${event.id}`);
      setType(current=>current==="all"?current:event.event_type||"local_event");setRightMode(mode==="edit"?"editor":"empty");setNotice(mode==="create"?"Event added to Calendar.":"Event saved.");
      if(!desktop)setMobilePanel(mode==="edit"?"right":"left");
    }state.refresh();
  },calendarAccess.canEdit);
  const deletion = useCalendarEventDelete(state.owner, branch, calendarAccess.canEdit, event => {
    setRemoved(previous=>[...previous,`event:${event.id}`]);setSelectedEntryId("");setRightMode("empty");setEditSelection(null);setNotice("Event deleted from Calendar.");
    if(!desktop)setMobilePanel("left");state.refresh();
  });
  const filtered = useMemo(() => filterScheduleEntries(entries, type, "all", ""), [entries, type]);
  const selectedEntry = calendarSelectedEntry(filtered, selectedEntryId, today);
  const activeEntryId = selectedEntry?.id || "";
  const editingSelected = rightMode==="editor" && selectedEntry?.source==="event" && creator.editor?.event.id===selectedEntry.calendar_event_id;
  const navigationBlocked = creator.saving || creator.uncertain || deletion.saving || deletion.uncertain;
  // Stale rows are retained for background reads, but never presented as current after an error.
  const showData = state.authReady && state.signedIn && !state.error;
  const openEditorRef = useRef(creator.openEditor);openEditorRef.current = creator.openEditor;

  useEffect(()=>{
    if(rightMode!=="editor"||!editSelection||editSelection.owner!==state.owner||editSelection.branch!==branch||!calendarAccess.canEdit)return;
    void openEditorRef.current(editSelection.id);
  },[editSelection,rightMode,state.owner,branch,calendarAccess.canEdit]);

  useEffect(() => {
    setPanels(desktop ? { left: document.getElementById("event-schedule-left"), right: document.getElementById("event-schedule-right") } : { left: null, right: null });
    setMobilePanel(null);
  }, [desktop]);
  useEffect(()=>{setSelectedEntryId("");setRightMode("empty");setEditSelection(null);setRemoved([]);setNotice("");},[state.owner,branch]);

  useEffect(() => {
    const wake = () => setToday(localToday());
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => { window.removeEventListener("focus", wake); document.removeEventListener("visibilitychange", wake); };
  }, []);

  function moveSeason(delta: number) {
    if(!leaveEvent())return;
    setSelectedEntryId("");
    setRightMode("empty");setEditSelection(null);setNotice("");
    setSeasonYear(value=>value+delta);
    setSelected(`${seasonYear+delta}-09-01`);
  }
  function goToday() {
    if(!leaveEvent())return;
    const date = localToday();
    setToday(date); setSeasonYear(scheduleSeason(date).startYear); setSelected(date); setSelectedEntryId("");setRightMode("empty");setEditSelection(null);setNotice("");
  }
  function leaveEvent(){
    if(navigationBlocked)return false;
    if((creator.dirty||creator.loadingEditor)&&creator.newEvent()===false)return false;
    return deletion.cancel();
  }
  function startNew(){
    if(navigationBlocked||!deletion.cancel()||creator.newEvent()===false)return;
    setRightMode("create");setEditSelection(null);setNotice("");if(!desktop)setMobilePanel("right");
  }
  function selectEntry(id:string,date:string){
    const entry=filtered.find(entry=>entry.id===id);
    if(!entry)return;
    if(id===selectedEntryId&&rightMode==="editor"&&(editingSelected||creator.loadingEditor)&&!creator.blocked){
      if(!desktop)setMobilePanel(calendarAccess.canEdit||calendarAccess.loading||entry.source==="list"?"right":"left");return;
    }
    if(!leaveEvent())return;
    setSelected(date);setSelectedEntryId(id);setRightMode("editor");setNotice("");
    setEditSelection(entry.source==="event"&&entry.calendar_event_id?{id:entry.calendar_event_id,owner:state.owner,branch}:null);
    if(!desktop)setMobilePanel(calendarAccess.canEdit||calendarAccess.loading||entry.source==="list"?"right":"left");
  }
  function changeType(next: ScheduleFilter) {
    if(next===type||!leaveEvent())return;
    setType(next);
    setSelectedEntryId("");setRightMode("empty");setEditSelection(null);setNotice("");
  }
  function deleteSelected(){
    if(!selectedEntry?.calendar_event_id||!calendarAccess.canEdit||navigationBlocked)return;
    if((creator.dirty||creator.loadingEditor)&&creator.newEvent()===false)return;
    setRightMode("delete");setNotice("");void deletion.prepare(selectedEntry.calendar_event_id);
  }
  const actionDisabled = !showData || !state.planningReady || state.loading || navigationBlocked || deletion.loading || creator.loadingEditor;
  const dayPanel = <div className={styles.panel} data-schedule-day-panel>
    <h2 className={styles.panelTitle}>Event details</h2>
    {notice ? <p className={styles.formSuccess} role="status">{notice}</p> : null}
    {state.loading ? <p className={styles.empty} role="status">Loading events…</p> : null}
    {state.error ? <p className={styles.empty} role="status">Schedule unavailable. Refresh to try again.</p> : null}
    {state.authReady && !state.signedIn ? <p className={styles.empty}>Sign in to view events.</p> : null}
    {showData && selectedEntry ? <section className={styles.selectedEvent} data-selected-event={selectedEntry.id}>
      <p className={styles.selectionLabel}>{calendarSelectionLabel(selectedEntry,today)}</p>
      <ScheduleCard entry={selectedEntry}/>
      {!desktop && (calendarAccess.canEdit || selectedEntry.source==="list") ? <button type="button" className={styles.scheduleButton}
        disabled={navigationBlocked} onClick={()=>selectEntry(selectedEntry.id,selectedEntry.start||today)}><Pencil size={12}/>{selectedEntry.source==="event"?"Edit / Delete":"Event actions"}</button> : null}
    </section> : null}
    {showData && !state.loading && !selectedEntry ? <p className={styles.empty}>No ongoing or upcoming event. Select an event in the calendar to view its details.</p> : null}
  </div>;
  const addPanel = <div className={styles.panel} data-schedule-add-panel data-editor-mode={rightMode}>
    {showData && selectedEntry && rightMode==="editor" && selectedEntry.source==="list" ? <section className={styles.eventActions}>
        <h3>{selectedEntry.title}</h3>
        <p className={styles.formHint}>This Dry Hire comes from an equipment list. Manage it in Lists.</p>
        <NavigationFeedbackLink href={`/inventory/lists/${selectedEntry.id}`} className={styles.button}>Open {selectedEntry.reference}</NavigationFeedbackLink>
    </section> : null}
    {showData && selectedEntry?.source==="event" && rightMode==="editor" && !calendarAccess.canEdit ? <p className={styles.formHint}>{calendarAccess.loading?"Checking calendar permissions…":calendarAccess.error||"Read-only. Only Admin and Project Manager can edit or delete calendar events."}</p> : null}
    {showData && rightMode==="editor" && calendarAccess.canEdit && creator.loadingEditor ? <p className={styles.formHint} role="status">Loading the selected event…</p> : null}
    {showData && rightMode==="editor" && !editingSelected && !creator.loadingEditor && creator.error ? <p className={styles.formError} role="alert">{creator.error}</p> : null}
    {showData && calendarAccess.canEdit && (rightMode==="create" || editingSelected && !creator.loadingEditor) ? <EventScheduleAddEvent creator={creator} onNew={startNew}
      onDelete={editingSelected?deleteSelected:undefined} deleteDisabled={actionDisabled}
      enabled={state.signedIn && state.planningReady && !state.error && !deletion.saving && !deletion.uncertain} setupNotice={state.setupNotice}/> : null}
    {showData && rightMode==="delete" ? <EventScheduleDeleteEvent deletion={deletion} onCancel={()=>{if(selectedEntry)selectEntry(selectedEntry.id,selectedEntry.start||today);}}
      enabled={calendarAccess.canEdit && state.planningReady && !state.loading && !creator.saving}/> : null}
  </div>;

  const seasonNavigation = <div className={styles.monthControls}>
    <button type="button" className={styles.iconButton} aria-label="Previous season" onClick={() => moveSeason(-1)}><ChevronLeft size={14} /></button>
    <h2 aria-live="polite">Season {season.label}</h2>
    <button type="button" className={styles.iconButton} aria-label="Next season" onClick={() => moveSeason(1)}><ChevronRight size={14} /></button>
  </div>;
  const refreshButton = <button type="button" className={`${styles.button} ${desktop ? styles.headerRefreshButton : ""}`} disabled={state.loading || !state.signedIn} onClick={state.refresh} aria-label="Refresh Event Schedule" title="Refresh Event Schedule">
    {state.loading ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}{!desktop ? <span>Refresh</span> : null}
  </button>;

  return <div ref={pageRef} className={styles.page} data-event-schedule data-schedule-view="season" data-phone-calendar={phone||undefined} data-desktop-calendar={desktop||undefined}>
    <EventScheduleFixedHeader enabled={desktop} anchorRef={pageRef} onDockChange={setHeaderDock}>
    <header className={styles.header} data-schedule-header>
      <div className={styles.heading}><span className={styles.headingIcon}><CalendarDays size={15} aria-hidden="true" /></span><h1>Event Schedule · {branch === "ksa" ? "KSA" : "Dubai"}</h1></div>
      <div className={styles.scheduleTypeSwitch} role="group" aria-label="Event type filter">
        {SCHEDULE_TYPE_OPTIONS.map(option => <button key={option.value} type="button" data-schedule-type={option.value}
          aria-pressed={type === option.value} onClick={() => changeType(option.value)}>{option.label}</button>)}
      </div>
      {desktop ? <div className={styles.headerSeasonControls}>{seasonNavigation}</div> : null}
      <div className={styles.headerActions}>
        {!desktop ? <>
          <button type="button" className={styles.button} onClick={() => setMobilePanel("left")} aria-label="Show event details"><ClipboardList size={14} />Event details</button>
        </> : null}
        {creator.canCreate?<button type="button" className={`${styles.button} ${desktop?styles.headerRefreshButton:""}`} disabled={navigationBlocked} onClick={startNew} aria-label="Add Event" title="Add Event"><Plus size={14}/>{!desktop?<span>Add Event</span>:null}</button>:null}
        {desktop ? refreshButton : null}
        <EventSchedulePdfButton entries={entries} month={season.start.slice(0,7)} type={type} owner={state.owner} updatedAt={state.updatedAt}
          disabled={!showData||state.loading||state.truncated} />
        <NavigationFeedbackLink href="/" className={`${styles.button} ${styles.homeButton}`} aria-label="Home" title="Home" loadingLabel=""><House size={18} aria-hidden="true" /></NavigationFeedbackLink>
      </div>
    </header>
    </EventScheduleFixedHeader>

    <section className={styles.calendar} aria-label="Events calendar">
      {!desktop ? <div className={styles.toolbar}>
        {seasonNavigation}
        <div className={styles.toolbarActions}>
          <button type="button" className={styles.button} onClick={goToday}>Today</button>
          {refreshButton}
        </div>
      </div> : null}

      {state.error ? <p role="alert" className={styles.error}>{state.error}</p> : null}
      {state.setupNotice ? <p role="alert" className={styles.warning}>{state.setupNotice}</p> : null}
      {state.truncated && showData ? <p role="alert" className={styles.warning}>This period has too many events or schedule entries to display in full. The calendar is incomplete; review another date range.</p> : null}
      {state.authReady && !state.signedIn ? <p role="status" className={styles.warning}>Sign in to view Event Schedule.</p> : null}
      <SeasonScheduleTimeline entries={showData?filtered:[]} months={season.months} today={today} loading={state.loading}
        selectedEntryId={showData?activeEntryId:""} onSelectEntry={selectEntry} desktopHeader={desktop} headerDock={headerDock} />
      <footer className={styles.calendarFoot}>
        {state.loading ? <span role="status" className={styles.loading}><Loader2 size={14} className="animate-spin" />Loading schedule…</span>
          : state.updatedAt && !state.error ? <span>Updated {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: branch === "ksa" ? "Asia/Riyadh" : "Asia/Dubai" }).format(state.updatedAt)} · {branch === "ksa" ? "KSA" : "Dubai"}</span> : <span>{branch === "ksa" ? "KSA dates" : "Dubai dates"}</span>}
      </footer>
    </section>

    {desktop && panels.left ? createPortal(dayPanel, panels.left) : null}
    {desktop && panels.right ? createPortal(addPanel, panels.right) : null}
    {!desktop && mobilePanel ? <EventScheduleDrawer title={mobilePanel === "left" ? "Event details" : rightMode==="create"?"Add Event":"Event actions"} side={mobilePanel} onClose={() => { if (!creator.saving&&!deletion.saving&&!deletion.uncertain) setMobilePanel(null); }} dismissible={!creator.saving&&!deletion.saving&&!deletion.uncertain}>{mobilePanel === "left" ? dayPanel : addPanel}</EventScheduleDrawer> : null}
  </div>;
}

function ScheduleCard({ entry }: { entry: ScheduleEntry }) {
  const locationHref=calendarLocationHref(entry.venue||"",entry.locationUrl);
  const kind=entry.source==="list"?entry.list_type:entry.planningType;
  const detailDays=[...(entry.scheduleRows||[])].sort((a,b)=>a.date.localeCompare(b.date)||a.phase.localeCompare(b.phase));
  return <article className={`${styles.entry} ${kind === "dry_hire" ? styles.hireEntry : styles.localEntry}`} data-schedule-entry={entry.id}>
    <div className={styles.entryTop}><span className={`${styles.typeBadge} ${kind === "dry_hire" ? styles.hireEvent : styles.localEvent}`}>{kind === "local_event" ? "Local Event" : kind === "dry_hire" ? "Dry Hire" : "Event"}</span><span className={styles.status}>{entry.source==="list"?`${entry.reference} · ${entry.status==="partially_returned"?"Partially returned":entry.status[0].toUpperCase()+entry.status.slice(1)}`:"Planned"}</span></div>
    <h3>{entry.title}</h3>
    {entry.clientName?<p className={styles.clientName}>Client: <strong>{entry.clientName}</strong></p>:null}
    {locationHref?<a className={styles.location} href={locationHref} target="_blank" rel="noopener noreferrer"><MapPin size={12} aria-hidden="true" />{entry.venue||"Open location"}</a>:entry.venue?<p className={styles.location}>{entry.venue}</p>:null}
    {entry.scheduleMode==="daily"?<div className={styles.phaseList}>{detailDays.length?detailDays.map(day=><div key={`${day.date}:${day.phase}`}><strong>{calendarPhaseLabel(day.phase)}</strong><span>{scheduleDateLabel(day.date)} · {calendarTimingLabel(day)}</span></div>):<p className={styles.formHint}>No phase scheduled.</p>}</div>:<div className={styles.entryDates}>{calendarEventDateFields(kind==="local_event"?"local_event":kind==="dry_hire"?"dry_hire":null,entry.start,entry.end,entry.showDate).map(field=><span key={field.label}><strong>{field.label}:</strong> {scheduleDateLabel(field.value)}</span>)}</div>}
    {entry.created_by_name?<p className={styles.formHint}>Created by {entry.created_by_name}</p>:null}
    {entry.note ? <p className={styles.eventNote}>{entry.note}</p> : null}
    {entry.dateWarning ? <p className={styles.dateWarning}>{entry.dateWarning}</p> : null}
  </article>;
}
