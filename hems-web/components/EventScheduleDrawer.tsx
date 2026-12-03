"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import styles from "./EventSchedule.module.css";

export default function EventScheduleDrawer({ title, side, onClose, children, dismissible = true }: {
  title: string; side: "left" | "right"; onClose: () => void; children: ReactNode; dismissible?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(<div className={styles.drawerBackdrop} onClick={event => { if (dismissible && event.target === event.currentTarget) onClose(); }}>
    <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
      className={`${styles.drawer} ${side === "left" ? styles.leftDrawer : styles.rightDrawer}`}
      onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); if (dismissible) onClose(); }
        if (event.key !== "Tab") return;
        const controls = panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
        if (!controls?.length) { event.preventDefault(); return; }
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
      }}>
      <div className={styles.drawerHeading}><span>{title}</span><button type="button" className={styles.iconButton} disabled={!dismissible} onClick={onClose} aria-label={`Close ${title}`}><X size={16} /></button></div>
      {children}
    </div>
  </div>, document.body);
}
