"use client";

import { useEffect,useState } from "react";
import { ChevronDown, Loader2, Plus, MapPin,ExternalLink,Trash2 } from "lucide-react";
import type { useCalendarEventForm } from "@/lib/useCalendarEventForm";
import type { CalendarEventType } from "@/lib/calendarEvents";
import CalendarScheduleFields from "@/components/CalendarScheduleFields";
import { calendarLocationHref,calendarMapsSearch } from "@/lib/calendarLocation";
import styles from "./EventSchedule.module.css";

export default function EventScheduleAddEvent({creator,enabled,setupNotice,onNew,onDelete,deleteDisabled=false}: {
  creator:ReturnType<typeof useCalendarEventForm>; enabled:boolean; setupNotice:string; onNew?:()=>void; onDelete?:()=>void; deleteDisabled?:boolean;
}) {
  const {form,update,saving,uncertain,editor}=creator;
  const [pendingType,setPendingType]=useState<CalendarEventType|null>(null);
  useEffect(()=>{setPendingType(null);},[editor?.event.id,form.type,form.days.length===0]);
  const disabled=!enabled||saving||uncertain||creator.blocked||creator.loadingEditor||!creator.canEdit;
  const searchLink=calendarMapsSearch(form.venue),locationLink=calendarLocationHref(form.venue,form.location_url);
  return <section className={styles.addCard}>
    <div className={styles.scheduleTitle}><h2>{editor?"Edit Event":"Add Event"}</h2><div className={styles.eventActionButtons}>
      {editor&&creator.canEdit&&onDelete?<button type="button" className={styles.deleteButton} disabled={disabled||deleteDisabled} aria-label="Delete event" title="Delete event" onClick={onDelete}><Trash2 size={13}/></button>:null}
      {editor&&creator.canCreate?<button type="button" disabled={saving||uncertain} className={styles.button} onClick={onNew||creator.newEvent}><Plus size={12} />New</button>:null}
    </div></div>
    <form className={styles.form} onSubmit={event=>{event.preventDefault();if(enabled)void creator.save();}}>
      <label className={styles.field}>Type<span className={styles.select}><select aria-label="Event type" value={form.type} disabled={disabled||Boolean(editor?.event.event_type)} onChange={event=>{const nextType=event.target.value as CalendarEventType;if(form.days.length){setPendingType(nextType);return;}update("type",nextType);}}><option value="" disabled>Choose type</option><option value="local_event">Local Event</option><option value="dry_hire">Dry Hire</option></select><ChevronDown size={13} aria-hidden="true" /></span></label>
      {pendingType&&!disabled?<div className={styles.typeConfirmation} role="alert"><p>Changing type clears the selected dates and timing.</p><div><button type="button" className={styles.button} onClick={()=>setPendingType(null)}>Keep current type</button><button type="button" className={styles.button} onClick={()=>{update("type",pendingType);setPendingType(null);}}>Change type</button></div></div>:null}
      <label className={styles.field}>Event name<input value={form.title} required maxLength={160} disabled={disabled} onChange={event=>update("title",event.target.value)} placeholder="Event name" /></label>
      {form.type==="local_event"?<label className={styles.field}>Client name<input value={form.client_name||""} maxLength={160} disabled={disabled} onChange={event=>update("client_name",event.target.value)} placeholder="Client / company name" /></label>:null}
      <label className={styles.field}>Location<input value={form.venue} maxLength={200} disabled={disabled} onChange={event=>update("venue",event.target.value)} placeholder="Venue / location" /></label>
      <div className={styles.mapsActions}>{searchLink?<a href={searchLink} target="_blank" rel="noopener noreferrer" className={styles.button}><MapPin size={12} />Search Maps</a>:null}{locationLink?<a href={locationLink} target="_blank" rel="noopener noreferrer" className={styles.button}><ExternalLink size={12} />Open location</a>:null}</div>
      <label className={styles.field}>Maps link (optional)<input type="url" value={form.location_url||""} maxLength={2048} disabled={disabled} onChange={event=>update("location_url",event.target.value)} placeholder="Paste the shared location link" /></label>
      {searchLink&&!form.location_url?<button type="button" disabled={disabled} className={styles.useSearchLink} onClick={()=>update("location_url",searchLink)}>Use this Maps search link</button>:null}
      {creator.loadingEditor?<p role="status" className={styles.formHint}>Loading latest schedule…</p>:null}
      <CalendarScheduleFields key={editor?`${editor.event.id}:${editor.event.schedule_revision||0}`:"new"} type={form.type} days={form.days} onChange={days=>update("days",days)} disabled={disabled} initialDate={creator.selectedDate} />
      <label className={styles.field}>Notes (optional)<textarea rows={3} value={form.note} maxLength={2000} disabled={disabled} onChange={event=>update("note",event.target.value)} /></label>
      {!creator.canEdit?<p className={styles.formHint}>Read-only. Only Admin and Project Manager can edit calendar events.</p>:null}
      {editor&&editor.event.schedule_mode!=="daily"?<p className={styles.formHint}>Existing date markers start as TBC. Saving confirms this detailed schedule.</p>:null}
      {setupNotice?<p role="alert" className={styles.formError}>{setupNotice}</p>:null}
      {creator.error?<p role="alert" className={styles.formError}>{creator.error}</p>:null}
      {creator.success?<p role="status" className={styles.formSuccess}>{creator.success}</p>:null}
      {creator.blocked&&editor?<button type="button" className={styles.button} onClick={()=>void creator.openEditor(editor.event.id)}>Reload latest schedule</button>:null}
      {creator.canEdit?<button type="submit" disabled={!enabled||saving||creator.loadingEditor||!creator.canEdit||creator.blocked} className={styles.submitButton}>
        {saving?<Loader2 size={14} className="animate-spin" />:<Plus size={14} />}{saving?"Saving…":uncertain?"Check / Retry save":editor?"Save schedule":"Add Event"}
      </button>:null}
    </form>
  </section>;
}
