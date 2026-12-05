"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { createRefreshQueue, EQUIPMENT_LIST_FEED_EVENT } from "@/lib/workspaceRefresh";
import { EQUIPMENT_LISTS_EVENT } from "@/lib/equipmentLists";
import { isOffline } from "@/lib/offline";
import { type ScheduleRecord, type ScheduleWindow } from "@/lib/eventSchedule";
import { CALENDAR_EVENTS_EVENT, type CalendarEvent } from "@/lib/calendarEvents";
import { loadCalendarSchedule } from "@/lib/calendarEventData";
import type { CalendarDayRecord } from "@/lib/calendarDailySchedule";

type Snapshot = {
  owner: string; key: string; truncated: boolean;
  loading: boolean; error: string; updatedAt: number;
  events: CalendarEvent[]; planningReady: boolean; setupNotice: string;
  records: ScheduleRecord[];
  days: CalendarDayRecord[];
};
const emptySnapshot = (owner = "", key = ""): Snapshot => ({
  owner, key, truncated: false, loading: true, error: "", updatedAt: 0,
  events: [], days: [], records: [], planningReady: false, setupNotice: "",
});

export function useEventSchedule(range: ScheduleWindow) {
  const client = useMemo(() => createClient(), []);
  // Auth callbacks, rather than profile/localStorage reads, own the scope.
  const [owner, setOwner] = useState<string | null>(null);
  const ownerRef = useRef<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>(() => emptySnapshot());
  const refreshRef = useRef<() => void>(() => {});
  const key = `${range.start}:${range.end}`;

  useEffect(() => {
    let current = true;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      if (!current) return;
      const next = session?.user.id || "";
      if (next !== ownerRef.current) {
        ownerRef.current = next;
        setSnapshot(emptySnapshot());
        setOwner(next);
      }
    });
    return () => { current = false; ownerRef.current = null; subscription.unsubscribe(); };
  }, [client]);

  useEffect(() => {
    let current = true;
    let controller: AbortController | null = null;
    let timeout: number | undefined;
    let lastLoadedAt = 0;
    const valid = () => current && ownerRef.current === owner;
    setSnapshot(emptySnapshot(owner || "", key));
    if (!owner) return () => { current = false; };

    const queue = createRefreshQueue(async () => {
      if (!valid()) return;
      setSnapshot(previous => ({ ...previous, loading: true, error: "" }));
      controller = new AbortController();
      const signal = controller.signal;
      timeout = window.setTimeout(() => controller?.abort(), 20000);
      try {
        if (isOffline()) throw new Error("offline");
        const result = await loadCalendarSchedule(client, range, signal);
        if (!valid()) return;
        if (isOffline()) throw new Error("offline");
        lastLoadedAt = Date.now();
        setSnapshot({ owner, key, ...result, loading: false, error: "", updatedAt: lastLoadedAt });
      } catch {
        controller.abort();
        if (valid()) setSnapshot(previous => ({ ...previous, loading: false, error: isOffline()
          ? "Connect online to load Event Schedule. Saved data is not a live schedule."
          : "Could not refresh Event Schedule. Check your connection and press Refresh." }));
      } finally {
        window.clearTimeout(timeout);
      }
    }, { minIntervalMs: 1500, debounceMs: 350 });

    const refresh = () => queue.request();
    const changed = () => queue.schedule();
    const wake = () => {
      queue.resume();
      if (document.visibilityState !== "hidden" && !queue.isPending() && Date.now() - lastLoadedAt >= 30000) queue.request();
    };
    refreshRef.current = refresh;
    window.addEventListener(CALENDAR_EVENTS_EVENT, changed);
    window.addEventListener(EQUIPMENT_LISTS_EVENT, changed);
    window.addEventListener(EQUIPMENT_LIST_FEED_EVENT, changed);
    window.addEventListener("focus", wake);
    window.addEventListener("online", refresh);
    window.addEventListener("hems:connection", refresh);
    document.addEventListener("visibilitychange", wake);
    queue.request();
    return () => {
      current = false;
      controller?.abort();
      window.clearTimeout(timeout);
      queue.dispose();
      if (refreshRef.current === refresh) refreshRef.current = () => {};
      window.removeEventListener(CALENDAR_EVENTS_EVENT, changed);
      window.removeEventListener(EQUIPMENT_LISTS_EVENT, changed);
      window.removeEventListener(EQUIPMENT_LIST_FEED_EVENT, changed);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", refresh);
      window.removeEventListener("hems:connection", refresh);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [client, owner, key, range.start, range.end]);

  const visible = owner && owner === ownerRef.current && snapshot.owner === owner && snapshot.key === key;
  return {
    events: visible ? snapshot.events : [],
    records: visible ? snapshot.records : [],
    days: visible ? snapshot.days : [],
    planningReady: visible ? snapshot.planningReady : false,
    setupNotice: visible ? snapshot.setupNotice : "",
    truncated: visible ? snapshot.truncated : false,
    loading: owner === null || Boolean(owner) && (!visible || snapshot.loading),
    error: visible ? snapshot.error : "",
    updatedAt: visible ? snapshot.updatedAt : 0,
    signedIn: Boolean(owner), authReady: owner !== null,
    owner: owner || "",
    refresh: () => refreshRef.current(),
  };
}
