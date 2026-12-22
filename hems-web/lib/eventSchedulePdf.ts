import { filterScheduleEntries, scheduleDateLabel, scheduleToday, scheduleEntryKind, type ScheduleEntry } from "./eventSchedule";
import {
  buildSeasonMonths,
  clippedMonthSpan,
  scheduleSeason,
  seasonSummary,
  seasonEntryDates,
  seasonPhaseColour,
  SEASON_PHASE_COLOURS,
  type SeasonEventRow,
  type SeasonMonth,
} from "./eventScheduleSeason";

export type SchedulePdfPeriod = "season" | "upcoming";
export type EventSchedulePdfInput = {
  branch?: "dubai" | "ksa";
  entries: ScheduleEntry[];
  month: string;
  type: string;
  period?: SchedulePdfPeriod;
  updatedAt: number;
  generatedAt: Date;
};
type RGB = [number, number, number];
const INK: RGB = [31, 31, 34];
const MUTED: RGB = [112, 116, 124];
const RED: RGB = [184, 28, 44];
const LINE: RGB = [226, 228, 232];
const SETUP: RGB = [239, 173, 181];
const EVENT: RGB = [52, 184, 120];
const DISMANTLE: RGB = [155, 157, 162];
const clean = (value: string) => value.replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

/** Retained for callers/tests that use the old colour helper. */
export function schedulePdfRgb(value: string): RGB {
  if (value === "#fff") return [255, 255, 255];
  if (/^#[0-9a-f]{6}$/i.test(value)) return [1, 3, 5].map(offset => parseInt(value.slice(offset, offset + 2), 16)) as RGB;
  const match = /^hsl\((\d+) (\d+)% (\d+)%\)$/.exec(value);
  if (!match) throw new Error("Unsupported calendar colour.");
  const h = Number(match[1]) / 360, s = Number(match[2]) / 100, l = Number(match[3]) / 100;
  const hue = (p: number, q: number, t: number) => {
    t = (t + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)].map(channel => Math.round(channel * 255)) as RGB;
}

export function buildSchedulePdfModel(input: EventSchedulePdfInput) {
  if (!/^\d{4}-\d{2}$/.test(input.month)) throw new Error("Choose a valid calendar season.");
  if (!["all", "local_event", "dry_hire"].includes(input.type)) throw new Error("Choose a valid event type.");
  const period = input.period ?? "season";
  if (period !== "season" && period !== "upcoming") throw new Error("Choose a valid PDF period.");
  const season = scheduleSeason(`${input.month}-01`);
  const today = scheduleToday(input.generatedAt, input.branch === "ksa" ? "Asia/Riyadh" : "Asia/Dubai");
  const entries = filterScheduleEntries(input.entries, input.type, "all", "").filter(entry => {
    const dates = seasonEntryDates(entry);
    return dates && dates.first <= season.end && dates.last >= season.start
      && (period === "season" || dates.last >= today);
  });
  const months = buildSeasonMonths(entries, season.months, today);
  const summary = seasonSummary(entries, season.months, today);
  return {
    season,
    period,
    today,
    periodLabel: period === "upcoming" ? `Coming events from ${scheduleDateLabel(today)}` : "Full season",
    entries,
    months,
    summary,
    scopeLabel: input.type === "local_event" ? "Local Event" : input.type === "dry_hire" ? "Dry Hire" : "All events",
  };
}

async function loadLogo(signal: AbortSignal) {
  const response = await fetch("/logo.png", { cache: "force-cache", signal });
  if (!response.ok) throw new Error("Hilights logo could not be loaded. Refresh and retry the PDF.");
  return new Uint8Array(await response.arrayBuffer());
}

type MonthChunk = { month: SeasonMonth; rows: SeasonEventRow[]; offset: number; total: number };

export async function makeEventSchedulePdf(input: EventSchedulePdfInput, signal: AbortSignal, logoLoader = loadLogo) {
  signal.throwIfAborted();
  const model = buildSchedulePdfModel(input);
  const hasHire = model.entries.some(entry => scheduleEntryKind(entry) === "dry_hire");
  const hasLocal = !hasHire || model.entries.some(entry => scheduleEntryKind(entry) !== "dry_hire");
  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), logoLoader(signal)]);
  signal.throwIfAborted();
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  pdf.setCreationDate(input.generatedAt);
  const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
  const left = 12, right = pageWidth - 12, width = right - left;
  let logoInfo: { width: number; height: number };
  try { logoInfo = pdf.getImageProperties(logo); }
  catch { throw new Error("Hilights logo could not be read. Refresh and retry the PDF."); }
  const logoScale = Math.min(52 / logoInfo.width, 12 / logoInfo.height);
  const dateText = (date: string) => scheduleDateLabel(date).replace(/\s\d{4}$/, "");
  const branchName = input.branch === "ksa" ? "KSA" : "Dubai";
  const generated = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: input.branch === "ksa" ? "Asia/Riyadh" : "Asia/Dubai" }).format(input.generatedAt);
  let pageNumber = 0;

  const fit = (value: string, maxWidth: number) => {
    const text = clean(value);
    if (pdf.getTextWidth(text) <= maxWidth) return text;
    let low = 0, high = text.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (pdf.getTextWidth(text.slice(0, mid) + "…") <= maxWidth) low = mid; else high = mid - 1;
    }
    return low ? text.slice(0, low) + "…" : "";
  };
  const header = (title: string, subtitle: string) => {
    pageNumber += 1;
    pdf.addImage(logo, "PNG", left, 9, logoInfo.width * logoScale, logoInfo.height * logoScale);
    pdf.setTextColor(...INK); pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); pdf.text(title, right, 14, { align: "right" });
    pdf.setTextColor(...MUTED); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text(subtitle, right, 20, { align: "right" });
    pdf.setDrawColor(...RED); pdf.setLineWidth(.7); pdf.line(0, 28, pageWidth, 28);
  };
  const footer = () => {
    const y = pageHeight - 10;
    const legend = (x: number, colour: RGB, label: string, rowY = y) => {
      pdf.setFillColor(...colour); pdf.roundedRect(x, rowY - 1.6, 5, 1.8, .8, .8, "F");
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(5.5); pdf.setTextColor(...MUTED); pdf.text(label, x + 6.5, rowY);
    };
    if (hasLocal) {
      const rowY = hasHire ? y - 5 : y;
      legend(left, SETUP, hasHire ? "Local setup" : "Setup", rowY);
      legend(left + 25, EVENT, hasHire ? "Local event" : "Event", rowY);
      legend(left + 49, DISMANTLE, "Dismantle", rowY);
    }
    if (hasHire) {
      legend(left, schedulePdfRgb(SEASON_PHASE_COLOURS.dry_hire.setup), "Collection");
      legend(left + 30, schedulePdfRgb(SEASON_PHASE_COLOURS.dry_hire.event), "Dry Hire");
      legend(left + 56, schedulePdfRgb(SEASON_PHASE_COLOURS.dry_hire.dismantling), "Return");
    }
    pdf.setFillColor(24, 139, 92); pdf.circle(left + 79, y - .8, 1.5, "F");
    pdf.setTextColor(...MUTED); pdf.setFontSize(5.5); pdf.text("Completed", left + 82, y);
    pdf.text(`Issued ${generated} · Page ${pageNumber}`, right, y, { align: "right" });
  };
  const newPage = (title = "Events Schedule", subtitle = `Season ${model.season.label}`) => {
    if (pageNumber) pdf.addPage();
    header(title, `${subtitle} · ${branchName}`);
  };

  const drawMonth = (chunk: MonthChunk, y: number) => {
    const rowH = 6.5, headH = 8, titleH = 11;
    const height = titleH + headH + chunk.rows.length * rowH + 2;
    const metaW = 58, trackX = left + metaW, trackW = width - metaW;
    pdf.setDrawColor(...LINE); pdf.setLineWidth(.25); pdf.roundedRect(left, y, width, height, 3, 3, "S");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.setTextColor(...INK); pdf.text(chunk.month.label, left + 4, y + 7);
    pdf.setFontSize(6.5); pdf.setTextColor(...RED); pdf.text(chunk.month.year, left + 29, y + 7);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(5.5); pdf.setTextColor(...MUTED);
    const continuation = chunk.total > chunk.rows.length ? ` · events ${chunk.offset + 1} to ${chunk.offset + chunk.rows.length} of ${chunk.total}` : "";
    pdf.text(`${chunk.total} ${chunk.total === 1 ? "event" : "events"}${continuation}`, left + 41, y + 7);
    const complete = chunk.month.entries.every(row => row.completed), remaining = chunk.month.entries.filter(row => !row.completed).length;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(5.5); pdf.setTextColor(...(complete ? [24, 139, 92] : RED) as RGB);
    pdf.text(complete ? "Month completed" : `${remaining} to go`, right - 4, y + 7, { align: "right" });
    const tableY = y + titleH;
    pdf.setFillColor(249, 249, 250); pdf.rect(left + .3, tableY, width - .6, headH, "F");
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(4.7); pdf.setTextColor(...MUTED); pdf.text("Event", left + 4, tableY + 5);
    const dayW = trackW / chunk.month.dayCount;
    for (let day = 1; day <= chunk.month.dayCount; day += 1) {
      const x = trackX + (day - 1) * dayW;
      const date = `${chunk.month.key}-${String(day).padStart(2, "0")}`;
      const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
      pdf.setDrawColor(238, 239, 242); pdf.line(x, tableY, x, tableY + headH + chunk.rows.length * rowH);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(4); pdf.setTextColor(...INK); pdf.text(String(day), x + dayW / 2, tableY + 3.4, { align: "center" });
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(3.3); pdf.setTextColor(160, 163, 169); pdf.text(weekday, x + dayW / 2, tableY + 6.1, { align: "center" });
    }
    for (const [index, row] of chunk.rows.entries()) {
      signal.throwIfAborted();
      const rowY = tableY + headH + index * rowH;
      if (row.completed) { pdf.setFillColor(240, 249, 244); pdf.rect(left + .3, rowY, width - .6, rowH, "F"); }
      pdf.setDrawColor(...LINE); pdf.line(left, rowY, right, rowY);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(5.5); pdf.setTextColor(...INK); pdf.text(fit(row.entry.title, metaW - 12), left + 10, rowY + 2.8);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(4.1); pdf.setTextColor(...MUTED);
      const meta = [scheduleEntryKind(row.entry) === "dry_hire" ? "Dry Hire" : "Local Event", row.entry.client_company, row.entry.venue].filter(Boolean).join(" · "); pdf.text(fit(meta, metaW - 12), left + 10, rowY + 5.2);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(4.3); pdf.setTextColor(...(row.completed ? [24, 139, 92] : MUTED) as RGB); pdf.text(row.completed ? "OK" : String(chunk.offset + index + 1), left + 4, rowY + 3.8);
      for (const span of row.spans) {
        const clipped = clippedMonthSpan(span, chunk.month), x = trackX + (clipped.startDay - 1) * dayW + .15, w = (clipped.endDay - clipped.startDay + 1) * dayW - .3;
        pdf.setFillColor(...schedulePdfRgb(seasonPhaseColour(row.entry, span.phase))); pdf.roundedRect(x, rowY + 2, Math.max(.7, w), 2.4, .7, .7, "F");
      }
      const label = `${dateText(row.firstDate)}${row.lastDate !== row.firstDate ? `-${dateText(row.lastDate)}` : ""}`;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(3.7); pdf.setTextColor(...MUTED); pdf.text(label, right - 1.2, rowY + 5.4, { align: "right" });
    }
    return height;
  };

  const visibleMonths = model.months.filter(month => month.entries.length);
  const chunks: MonthChunk[] = visibleMonths.flatMap(month => {
    const result: MonthChunk[] = [];
    for (let offset = 0; offset < month.entries.length; offset += 14) result.push({ month, rows: month.entries.slice(offset, offset + 14), offset, total: month.entries.length });
    return result;
  });
  let y = 35;
  const scheduleTitle = model.period === "upcoming" ? "Coming Events" : "Events Schedule";
  const scopeSubtitle = `Season ${model.season.label} · ${model.periodLabel} · ${model.scopeLabel}`;
  newPage(scheduleTitle, scopeSubtitle);
  if (!chunks.length) {
    pdf.setFont("helvetica", "normal");pdf.setFontSize(9);pdf.setTextColor(...MUTED);
    pdf.text(model.period === "upcoming" ? "No upcoming or ongoing events in this season." : "No events in this season.", left, 40);
  }
  for (const chunk of chunks) {
    const estimated = 21 + chunk.rows.length * 6.5;
    if (y + estimated > pageHeight - 20) { footer(); newPage(scheduleTitle, scopeSubtitle); y = 35; }
    y += drawMonth(chunk, y) + 5;
  }
  footer();

  const drawCards = (top: number) => {
    const ongoing = model.summary.rows.filter(row => row.first <= model.today && row.last >= model.today).length;
    const values = model.period === "upcoming"
      ? [[model.summary.total, "Upcoming & ongoing"], [ongoing, "Ongoing"], [model.summary.total - ongoing, "Starting later"], [model.summary.eventDays, "Event days on site"]] as const
      : [[model.summary.total, "Orders this season"], [model.summary.completed, "Completed"], [model.summary.upcoming, "Still to come"], [model.summary.eventDays, "Event days on site"]] as const;
    const gap = 3, cardW = (width - gap * 3) / 4;
    values.forEach(([value, label], index) => {
      const x = left + index * (cardW + gap), dark = index === 0;
      pdf.setFillColor(...(dark ? INK : [255, 255, 255]) as RGB); pdf.setDrawColor(...LINE); pdf.roundedRect(x, top, cardW, 20, 2, 2, dark ? "F" : "FD");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(14); pdf.setTextColor(...(dark ? [255, 255, 255] : INK) as RGB); pdf.text(String(value), x + 4, top + 9);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(5.5); pdf.setTextColor(...(dark ? [230, 230, 230] : MUTED) as RGB); pdf.text(label, x + 4, top + 15);
    });
  };
  const drawTable = (title: string, rows: Array<[string, string, string, string]>, top: number, maxRows: number) => {
    const rowH = 6.2, height = 12 + Math.min(rows.length, maxRows) * rowH;
    pdf.setDrawColor(...LINE); pdf.roundedRect(left, top, width, height, 2.5, 2.5, "S"); pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.setTextColor(...INK); pdf.text(title, left + 4, top + 6.5);
    const columns = [left + 9, left + 56, left + 105, right - 2];
    rows.slice(0, maxRows).forEach((row, index) => {
      const rowY = top + 11 + index * rowH; pdf.setDrawColor(...LINE); pdf.line(left + 4, rowY - 2.6, right - 4, rowY - 2.6);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(5.2); pdf.setTextColor(...INK); pdf.text(String(index + 1), left + 4, rowY + .4); pdf.text(fit(row[0], 42), columns[0], rowY + .4); pdf.text(fit(row[1], 44), columns[1], rowY + .4); pdf.text(fit(row[2], 42), columns[2], rowY + .4); pdf.text(fit(row[3], 31), columns[3], rowY + .4, { align: "right" });
    });
    return height;
  };

  const summaryTitle = model.period === "upcoming" ? "Coming Events Summary" : "Season Summary";
  newPage(summaryTitle, `${scopeSubtitle} · as of ${generated}`); drawCards(35);
  const panelY = 60, panelH = 74, panelW = (width - 4) / 2;
  pdf.setDrawColor(...LINE); pdf.roundedRect(left, panelY, panelW, panelH, 2.5, 2.5, "S"); pdf.roundedRect(left + panelW + 4, panelY, panelW, panelH, 2.5, 2.5, "S");
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.setTextColor(...INK); pdf.text("Events by month", left + 4, panelY + 7); pdf.text("Top clients", left + panelW + 8, panelY + 7);
  const maxMonth = Math.max(1, ...model.summary.byMonth.map(row => row.total));
  model.summary.byMonth.forEach((row, index) => {
    const yy = panelY + 13 + index * 4.7, barX = left + 25, barW = panelW - 35;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(4.7); pdf.setTextColor(...MUTED); pdf.text(row.month, left + 4, yy + 1.3); pdf.setFillColor(242, 242, 244); pdf.roundedRect(barX, yy, barW, 2.2, 1, 1, "F"); pdf.setFillColor(...RED); pdf.roundedRect(barX, yy, barW * row.completed / maxMonth, 2.2, 1, 1, "F");
    if (row.total > row.completed) { pdf.setFillColor(...SETUP); pdf.roundedRect(barX + barW * row.completed / maxMonth, yy, barW * (row.total - row.completed) / maxMonth, 2.2, 1, 1, "F"); }
    pdf.text(`${row.completed}/${row.total}`, left + panelW - 3, yy + 1.5, { align: "right" });
  });
  const maxClient = Math.max(1, ...model.summary.topClients.map(row => row[1]));
  model.summary.topClients.forEach(([client, count], index) => {
    const baseX = left + panelW + 8, yy = panelY + 13 + index * 6.2, barX = baseX + 37, barW = panelW - 50;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(4.8); pdf.setTextColor(...INK); pdf.text(fit(client, 34), baseX, yy + 1.5); pdf.setFillColor(242, 242, 244); pdf.roundedRect(barX, yy, barW, 2.5, 1, 1, "F"); pdf.setFillColor(...INK); pdf.roundedRect(barX, yy, barW * count / maxClient, 2.5, 1, 1, "F"); pdf.setTextColor(...MUTED); pdf.text(String(count), left + width - 4, yy + 1.7, { align: "right" });
  });
  const upcomingRows = model.summary.rows.filter(row => !row.completed).slice(0, 6).map(row => [row.entry.title, row.entry.client_company || "", row.entry.venue || "", `${dateText(row.first)}-${dateText(row.last)}`] as [string, string, string, string]);
  const comingHeight = drawTable("Coming next", upcomingRows, 140, 6);
  const completedRows = model.summary.rows.filter(row => row.completed).map(row => [row.entry.title, row.entry.client_company || "", row.entry.venue || "", `${dateText(row.first)}-${dateText(row.last)}`] as [string, string, string, string]);
  drawTable(`Completed events (${completedRows.length})`, completedRows, 145 + comingHeight, 12); footer();
  for (let offset = 12; offset < completedRows.length; offset += 28) { newPage(summaryTitle, `${scopeSubtitle} · completed events, continued`); drawTable("Completed events, continued", completedRows.slice(offset, offset + 28), 36, 28); footer(); }

  pdf.setProperties({ title: `Hilights ${scheduleTitle} ${model.season.label}`, subject: `${model.periodLabel} · ${model.scopeLabel} · ${branchName}`, author: "Hilights Group", creator: "Hilights EMS" });
  return { pdf, fileName: `Hilights Events Schedule ${model.season.startYear}-${model.season.startYear + 1}${model.period === "upcoming" ? " - Coming Events" : ""}${input.branch === "ksa" ? " - KSA" : ""}${input.type !== "all" ? ` - ${model.scopeLabel}` : ""}.pdf`, summarized: false };
}
