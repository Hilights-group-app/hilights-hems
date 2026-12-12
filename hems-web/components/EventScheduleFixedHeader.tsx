"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { scheduleScrollport, scheduleViewportTop } from "@/lib/eventScheduleViewport";
import styles from "./EventSchedule.module.css";

type Bounds = { left: number; top: number; width: number; height: number };

export default function EventScheduleFixedHeader({ enabled, anchorRef, onDockChange, children }: {
  enabled: boolean;
  anchorRef: RefObject<HTMLDivElement | null>;
  onDockChange: (element: HTMLDivElement | null) => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [bounds, setBounds] = useState<Bounds>({ left: 0, top: 0, width: 0, height: 0 });
  const dockRef = useRef<HTMLDivElement | null>(null);
  const setDockRef = useCallback((element: HTMLDivElement | null) => {
    dockRef.current = element;
    onDockChange(element);
  }, [onDockChange]);
  useEffect(() => { setMounted(true); }, []);

  useLayoutEffect(() => {
    if (!enabled || !mounted) return;
    const anchor = anchorRef.current, dock = dockRef.current;
    if (!anchor || !dock) return;
    let frame = 0;
    const sync = () => {
      frame = 0;
      const rect = anchor.getBoundingClientRect();
      const left = Math.max(0, rect.left);
      const pane = scheduleScrollport(anchor);
      const next: Bounds = {
        left, top: scheduleViewportTop(pane),
        width: Math.max(0, Math.min(rect.width, window.innerWidth - left)),
        height: dock.getBoundingClientRect().height,
      };
      const topGap = `${Math.max(0, next.top - scheduleViewportTop(pane, false))}px`;
      if (dock.style.getPropertyValue("--schedule-top-gap") !== topGap) dock.style.setProperty("--schedule-top-gap", topGap);
      // CSS inherits the actual viewport edge: no guessed header height or clear gap.
      const bottom = `${next.top + next.height}px`;
      if (anchor.style.getPropertyValue("--schedule-fixed-bottom") !== bottom) anchor.style.setProperty("--schedule-fixed-bottom", bottom);
      setBounds(previous => (Object.keys(next) as Array<keyof Bounds>).every(key => Math.abs(previous[key] - next[key]) < .5) ? previous : next);
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(sync); };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    const scrollport = scheduleScrollport(anchor);
    for (const element of [anchor, dock, scrollport, document.querySelector("[data-hems-topbar]")]) {
      if (element) observer?.observe(element, { box: "border-box" });
    }
    sync();
    window.addEventListener("resize", schedule);
    // Capture also covers nested app scroll areas, without depending on a shell class.
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("resize", schedule);
      anchor.style.removeProperty("--schedule-fixed-bottom");
    };
  }, [enabled, mounted, anchorRef]);

  if (!enabled || !mounted) return <>{children}</>;
  return <>
    <div className={styles.scheduleFixedSpacer} data-schedule-fixed-spacer aria-hidden="true" style={{ height: bounds.height }} />
    {createPortal(<div ref={setDockRef} data-schedule-fixed-dock className={styles.scheduleFixedDock}
      style={{ left: bounds.left, top: bounds.top, width: bounds.width, visibility: bounds.width ? "visible" : "hidden" }}>
      {children}
    </div>, document.body)}
  </>;
}
