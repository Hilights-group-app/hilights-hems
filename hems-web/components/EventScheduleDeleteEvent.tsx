"use client";

import { Loader2, Trash2 } from "lucide-react";
import type { useCalendarEventDelete } from "@/lib/useCalendarEventDelete";
import { scheduleDateLabel } from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

export default function EventScheduleDeleteEvent({ deletion, enabled, onCancel }: { deletion: ReturnType<typeof useCalendarEventDelete>; enabled: boolean; onCancel?:()=>void }) {
  const { pending, loading, saving, uncertain, blocked, error } = deletion;
  if (!pending && !loading && !error) return null;
  return <section className={styles.deleteConfirmation} aria-label="Delete calendar event" aria-busy={loading || saving}>
    {loading ? <p role="status" className={styles.formHint}><Loader2 size={13} className="animate-spin" />Checking the latest event…</p> : null}
    {pending ? <>
      <h3>Delete this event?</h3><strong>{pending.event.title}</strong>
      <p className={styles.formHint}>{scheduleDateLabel(pending.event.start_date)} – {scheduleDateLabel(pending.event.end_date)}</p>
      <p className={styles.formHint}>This removes it from Calendar. Equipment lists and stock stay unchanged.</p>
    </> : null}
    {error ? <p role="alert" className={styles.formError}>{error}</p> : null}
    {pending ? <div className={styles.eventActionButtons}>
      {!uncertain ? <button type="button" className={styles.button} disabled={saving} onClick={()=>{if(deletion.cancel())onCancel?.();}}>Cancel</button> : null}
      {blocked ? <button type="button" className={styles.button} disabled={!enabled || saving} onClick={() => void deletion.prepare(pending.event.id)}>Reload event</button>
        : <button type="button" className={styles.deleteButton} disabled={!enabled || saving} onClick={() => void deletion.confirm()}>
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}{saving ? "Deleting…" : uncertain ? "Check / Retry deletion" : "Confirm delete"}
        </button>}
    </div> : null}
  </section>;
}
