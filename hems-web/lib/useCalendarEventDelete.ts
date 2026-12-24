"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createBrowserId } from "@/lib/browserId";
import { isOffline } from "@/lib/offline";
import { CALENDAR_EVENTS_EVENT, calendarSetupMissing, type CalendarEvent } from "@/lib/calendarEvents";
import type { CalendarEditor } from "@/lib/calendarDailySchedule";

type Pending = { event: CalendarEvent; revision: number; requestId: string };

/** Confirmation is prepared from a fresh read; uncertain retries reuse the same receipt ID. */
export function useCalendarEventDelete(owner: string, branch: "dubai" | "ksa", allowed: boolean, onDeleted: (event: CalendarEvent) => void) {
  const client = useMemo(() => createClient(), [branch]);
  const [pending, setPending] = useState<Pending | null>(null), [loading, setLoading] = useState(false), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [uncertain, setUncertain] = useState(false), [blocked, setBlocked] = useState(false);
  const context = useRef({ owner, branch, allowed, onDeleted });context.current = { owner, branch, allowed, onDeleted };
  const mounted = useRef(false), controller = useRef<AbortController | null>(null), version = useRef(0);
  const operation = useRef<"read" | "write" | null>(null), candidate = useRef<Pending | null>(null), unknown = useRef(false);
  useEffect(() => { mounted.current = true;return () => { mounted.current = false;++version.current;controller.current?.abort(); }; }, []);
  useEffect(() => {
    ++version.current;controller.current?.abort();operation.current = null;candidate.current = null;unknown.current = false;
    setPending(null);setLoading(false);setSaving(false);setError("");setUncertain(false);setBlocked(false);
  }, [owner, branch]);
  useEffect(() => {
    if (allowed || !operation.current) return;
    controller.current?.abort();
    if (operation.current === "write") { unknown.current = true;setUncertain(true); }
    operation.current = null;setLoading(false);setSaving(false);setError("Calendar permissions changed. Confirm access before retrying.");
  }, [allowed]);
  function cancel() {
    if (operation.current === "write" || unknown.current) return false;
    ++version.current;controller.current?.abort();operation.current = null;candidate.current = null;
    setPending(null);setLoading(false);setError("");setBlocked(false);return true;
  }
  async function prepare(eventId: string) {
    if (!owner || !allowed || operation.current || unknown.current) return;
    if (isOffline()) { setError("Connect online before deleting an event.");return; }
    const captured = { owner, branch }, request = ++version.current, abort = new AbortController();controller.current = abort;
    const current = () => mounted.current && version.current === request && captured.owner === context.current.owner
      && captured.branch === context.current.branch && context.current.allowed;
    operation.current = "read";candidate.current = null;setPending(null);setLoading(true);setError("");setBlocked(false);
    const timer = window.setTimeout(() => abort.abort(), 20000);
    try {
      const result = await client.rpc("hems_calendar_event_schedule", { p_event_id: eventId }).abortSignal(abort.signal);
      if (result.error) throw result.error;
      const data = result.data as CalendarEditor | null;
      if (!data?.event || data.event.id !== eventId) throw { code: "40001", message: "This event is no longer available. Refresh the calendar." };
      if (data.can_edit !== true) throw { code: "42501", message: "Only Admin and Project Manager can delete calendar events in this branch." };
      const revision = data.event.schedule_revision ?? 0;
      if (!Number.isSafeInteger(revision) || revision < 0) throw new Error("The event version could not be checked.");
      if (!current()) return;
      const next = { event: data.event, revision, requestId: createBrowserId() };
      candidate.current = next;setPending(next);
    } catch (failure) {
      if (current()) setError(calendarSetupMissing(failure) ? "Calendar setup is incomplete. Refresh after installing the calendar update."
        : (failure as Error).message || "Could not load this event. Refresh and try again.");
    } finally { window.clearTimeout(timer);if (current()) { operation.current = null;setLoading(false); } }
  }
  async function confirm() {
    const value = candidate.current;
    if (!value || !owner || !allowed || operation.current || blocked) return;
    if (isOffline()) { setError("Connect online before deleting an event.");return; }
    const captured = { owner, branch }, request = ++version.current, abort = new AbortController();controller.current = abort;
    const current = () => mounted.current && request === version.current && captured.owner === context.current.owner
      && captured.branch === context.current.branch && context.current.allowed;
    operation.current = "write";setSaving(true);setError("");
    const timer = window.setTimeout(() => abort.abort(), 25000);
    try {
      const { data, error: failure } = await client.rpc("hems_delete_calendar_event", {
        p_event_id: value.event.id, p_expected_revision: value.revision, p_request_id: value.requestId,
      }).abortSignal(abort.signal);
      if (failure) throw failure;
      if (data?.deleted !== true || data.event_id !== value.event.id || data.request_id !== value.requestId || data.branch !== captured.branch)
        throw new Error("The deletion result could not be confirmed.");
      if (!current()) return;
      unknown.current = false;candidate.current = null;setPending(null);setUncertain(false);setBlocked(false);
      window.dispatchEvent(new Event(CALENDAR_EVENTS_EVENT));context.current.onDeleted(value.event);
    } catch (failure) {
      if (!current()) return;
      const problem = failure as { code?: string; message?: string };
      const unconfirmed = !calendarSetupMissing(failure) && (!problem.code || !/^[A-Z0-9]{5}$/.test(problem.code) || problem.code.startsWith("08"));
      unknown.current = unconfirmed;setUncertain(unconfirmed);setBlocked(problem.code === "40001" || problem.code === "42501");
      setError(calendarSetupMissing(failure) ? "Delete is not enabled yet. Install the calendar update in Supabase, then retry."
        : unconfirmed ? "Deletion could not be confirmed. Retry the same deletion to check its result."
          : problem.message || "This event could not be deleted.");
    } finally { window.clearTimeout(timer);if (current()) { operation.current = null;setSaving(false); } }
  }
  return { pending, loading, saving, error, uncertain, blocked, prepare, confirm, cancel };
}
