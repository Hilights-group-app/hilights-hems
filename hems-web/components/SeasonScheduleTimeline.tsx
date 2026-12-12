"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { Check, Clock3, MapPin } from "lucide-react";
import { buildSeasonMonths, clippedMonthSpan } from "@/lib/eventScheduleSeason";
import { scheduleDateLabel, scheduleEntryKind, type ScheduleEntry } from "@/lib/eventSchedule";
import styles from "./EventSchedule.module.css";

const shortDate = (value: string) => scheduleDateLabel(value).replace(/\s\d{4}$/, "");
const dayOfWeek = new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" });
const shortDayOfWeek = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

function scheduleScrollContext(view: HTMLDivElement) {
  const main = view.closest<HTMLElement>("[data-hems-main]");
  const scrollport = main && /^(auto|scroll|overlay)$/.test(window.getComputedStyle(main).overflowY) ? main : null;
  let inset = 0;
  if (!scrollport) {
    const topbar = document.querySelector<HTMLElement>("[data-hems-topbar]");
    const position = topbar && window.getComputedStyle(topbar);
    if (topbar && position && (position.position === "sticky" || position.position === "fixed")) {
      inset = topbar.getBoundingClientRect().height + Math.max(0, parseFloat(position.top) || 0);
    }
  }
  view.style.setProperty("--season-sticky-top", `${inset}px`);
  return { scrollport, inset };
}

function scrollToUpcoming(view: HTMLDivElement, row: HTMLButtonElement, heading: HTMLDivElement) {
  const { scrollport, inset } = scheduleScrollContext(view);
  const rowTop = row.getBoundingClientRect().top;
  const offset = heading.getBoundingClientRect().height + 4;
  if (scrollport) {
    const top = scrollport.scrollTop + rowTop - scrollport.getBoundingClientRect().top - scrollport.clientTop - offset;
    scrollport.scrollTo({ top, behavior: "auto" });
  } else {
    window.scrollTo({ top: window.scrollY + rowTop - inset - offset, behavior: "auto" });
  }
}

export default function SeasonScheduleTimeline({
  entries,
  months,
  today,
  loading,
  selectedEntryId,
  onSelectEntry,
}: {
  entries: ScheduleEntry[];
  months: string[];
  today: string;
  loading: boolean;
  selectedEntryId: string;
  onSelectEntry: (id: string, date: string) => void;
}) {
  const monthModels = useMemo(() => buildSeasonMonths(entries, months, today), [entries, months, today]);
  const visibleMonths = useMemo(() => monthModels.filter(month => month.entries.length), [monthModels]);
  const anchor = useMemo(() => {
    const currentMonth = today.slice(0, 7);
    for (const month of visibleMonths) {
      if (month.key < currentMonth) continue;
      const row = month.entries.find(({ spans }) => spans.some(span => span.end >= today));
      if (row) return { month: month.key, entryId: row.entry.id };
    }
    return null;
  }, [visibleMonths, today]);
  const anchorKey = anchor ? `${anchor.month}:${anchor.entryId}` : "";
  const viewRef = useRef<HTMLDivElement | null>(null);
  const upcomingRef = useRef<HTMLButtonElement | null>(null);
  const upcomingHeadingRef = useRef<HTMLDivElement | null>(null);
  const positioned = useRef("");

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const sync = () => { scheduleScrollContext(view); };
    const topbar = document.querySelector("[data-hems-topbar]");
    const observer = topbar && typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    if (topbar) observer?.observe(topbar);
    sync();
    window.addEventListener("resize", sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, []);

  useEffect(() => {
    if (loading || !anchorKey || positioned.current === anchorKey) return;
    const frame = window.requestAnimationFrame(() => {
      const view = viewRef.current, row = upcomingRef.current, heading = upcomingHeadingRef.current;
      if (!view || !row || !heading) return;
      scrollToUpcoming(view, row, heading);
      positioned.current = anchorKey;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, anchorKey]);

  return <div className={styles.seasonView} data-season-schedule ref={viewRef}>
    {loading ? <p className={styles.seasonEmpty} role="status">Loading season schedule…</p> : null}
    {!loading && !visibleMonths.length ? <p className={styles.seasonEmpty}>No matching events in this season.</p> : null}

    <div className={styles.seasonMonths}>
      {visibleMonths.map(month => {
        const complete = month.entries.every(row => row.completed);
        const remaining = month.entries.filter(row => !row.completed).length;
        return <section key={month.key} className={styles.seasonMonth} data-season-month={month.key}
          style={{ "--season-days": month.dayCount } as CSSProperties}>
          <div className={styles.seasonMonthIntro} data-season-month-heading ref={month.key === anchor?.month ? upcomingHeadingRef : undefined}>
            <header className={styles.seasonMonthHeader}>
              <div><h2>{month.label} <span>{month.year}</span></h2><small>{month.entries.length} {month.entries.length === 1 ? "event" : "events"}</small></div>
              <span className={complete ? styles.seasonCompleteBadge : styles.seasonUpcomingBadge}>
                {complete ? <><Check size={12} />Month completed</> : <>{remaining} to go</>}
              </span>
            </header>
            <div className={styles.seasonTableHead}>
              <span>Event</span>
              <div className={styles.seasonDays}>
                {Array.from({ length: month.dayCount }, (_, index) => {
                  const date = `${month.key}-${String(index + 1).padStart(2, "0")}`;
                  const day = new Date(`${date}T12:00:00Z`);
                  const weekday = dayOfWeek.format(day);
                  const shortWeekday = shortDayOfWeek.format(day).slice(0, 2);
                  return <span key={date} data-season-day={date} data-today={date === today || undefined}>
                    <b>{index + 1}</b>
                    <small>
                      <span className={styles.seasonWeekdayNarrow}>{weekday}</span>
                      <span className={styles.seasonWeekdayShort}>{shortWeekday}</span>
                    </small>
                  </span>;
                })}
              </div>
            </div>
          </div>

          {month.entries.map((row, index) => {
            const isAnchor = month.key === anchor?.month && row.entry.id === anchor.entryId;
            const selected = selectedEntryId === row.entry.id;
            const kind = scheduleEntryKind(row.entry) === "dry_hire" ? "Dry Hire" : "Local Event";
            return <button
              key={`${month.key}:${row.entry.id}`}
              ref={isAnchor ? upcomingRef : undefined}
              type="button"
              className={styles.seasonEventRow}
              data-season-upcoming={isAnchor || undefined}
              data-selected={selected || undefined}
              onClick={() => onSelectEntry(row.entry.id, row.firstDate)}
            >
              <span className={styles.seasonEventMeta}>
                <span className={styles.seasonRowNumber}>{row.completed ? <Check size={11} /> : index + 1}</span>
                <span className={styles.seasonEventText}>
                  <strong>{row.entry.title}</strong>
                  <small>{[row.entry.client_company, row.entry.venue, kind].filter(Boolean).join(" · ")}</small>
                  {row.entry.venue ? <span className={styles.seasonLocation}><MapPin size={10} />{row.entry.venue}</span> : null}
                  <span className={styles.seasonDateLabel}><Clock3 size={9} />{shortDate(row.firstDate)}{row.lastDate !== row.firstDate ? ` – ${shortDate(row.lastDate)}` : ""}</span>
                </span>
              </span>
              <span className={styles.seasonTrack}>
                <span className={styles.seasonGrid} aria-hidden="true">
                  {Array.from({ length: month.dayCount }, (_, dayIndex) => <i key={dayIndex} />)}
                </span>
                {row.spans.map((span, spanIndex) => {
                  const clipped = clippedMonthSpan(span, month);
                  return <span
                    key={`${span.phase}:${span.start}:${span.end}:${spanIndex}`}
                    className={`${styles.seasonBar} ${styles[`seasonBar_${span.phase}`]}`}
                    style={{ gridColumn: `${clipped.startDay} / span ${clipped.endDay - clipped.startDay + 1}` }}
                    title={`${span.phase}: ${shortDate(span.start)} – ${shortDate(span.end)}`}
                  />;
                })}
              </span>
            </button>;
          })}
        </section>;
      })}
    </div>

    <footer className={styles.seasonLegend}>
      <span><i className={styles.legendSetup} />Setup</span>
      <span><i className={styles.legendEvent} />Event</span>
      <span><i className={styles.legendDismantle} />Dismantle</span>
      <span><Check size={12} className={styles.legendCheck} />Completed</span>
    </footer>
  </div>;
}
