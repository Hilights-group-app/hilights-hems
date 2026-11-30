import { ledEventDate, ledEventSquareMetres } from "./ledEventReports";
import { LED_FAULT_FIELDS, faultCounts, previousFaultCounts, summaryTotals, ledActionDate, type LedSummaryWorkspace } from "./ledPanelSummary";

type PdfPhoto = { data: string; width: number; height: number };
type LoadPhoto = (url: string, signal: AbortSignal) => Promise<PdfPhoto | null>;
async function loadPhoto(url: string, signal: AbortSignal): Promise<PdfPhoto | null> {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
  const abort = () => controller.abort(); signal.addEventListener("abort", abort, { once: true });
  try {
    if (signal.aborted) return null;
    const response = await fetch(url, { signal: controller.signal, cache: "force-cache" });
    if (!response.ok) return null;
    const blob = await response.blob(), objectUrl = URL.createObjectURL(blob);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image(), clear = () => controller.signal.removeEventListener("abort", cancel);
        const cancel = () => { clear(); img.removeAttribute("src"); reject(new Error("Image cancelled.")); };
        img.onload = () => { clear(); resolve(img); }; img.onerror = () => { clear(); reject(new Error("Image could not be loaded.")); };
        controller.signal.addEventListener("abort", cancel, { once: true });
        if (controller.signal.aborted) { cancel(); return; } img.src = objectUrl;
      });
      const scale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d"); if (!ctx) return null;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { data: canvas.toDataURL("image/jpeg", .8), width: canvas.width, height: canvas.height };
    } finally { URL.revokeObjectURL(objectUrl); }
  } catch { return null; } finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
}

/** The PDF uses confirmed server data, never a sum of overlapping detail counts. */
export async function makeLedPanelSummaryPdf(workspace: LedSummaryWorkspace, signal: AbortSignal, photoLoader: LoadPhoto = loadPhoto) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const report = workspace.report, totals = summaryTotals(workspace), legacy = report.stock_mode !== "panel_summary";
  const counts = legacy ? previousFaultCounts(workspace.previous_issues) : faultCounts(report.fault_counts);
  const ascii = (text: string) => text.replace(/[–—]/g, "-");
  const display = (n: number) => ledEventSquareMetres(n, workspace.row.size);
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const paths = [...new Set([...(report.summary_photos || []), ...workspace.previous_issues.flatMap(issue => issue.photo_data_list?.length ? issue.photo_data_list : issue.photo_data ? [issue.photo_data] : [])])];
  const loaded = new Map<string, PdfPhoto>(); let index = 0, missingPhotos = 0;
  const logoPromise = photoLoader("/logo.png", signal);
  await Promise.all(Array.from({ length: Math.min(4, paths.length) }, async () => {
    while (index < paths.length && !signal.aborted) { const url = paths[index++]; const photo = await photoLoader(url, signal).catch(() => null); if (photo) loaded.set(url, photo); else missingPhotos++; }
  }));
  const logo = await logoPromise.catch(() => null);
  if (signal.aborted) throw new Error("PDF cancelled.");
  if (logo) { const scale = Math.min(43 / logo.width, 12 / logo.height); pdf.addImage(logo.data, "JPEG", 14, 10, logo.width * scale, logo.height * scale); }
  else { pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.setTextColor(195, 30, 42); pdf.text("HILIGHTS GROUP", 14, 18); }
  pdf.setTextColor(30, 35, 43); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.text(report.list_reference, 196, 15, { align: "right" });
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.text("LED TEST REPORT", 196, 21, { align: "right" });
  pdf.setDrawColor(225, 227, 230); pdf.line(14, 27, 196, 27);
  type Options = NonNullable<Parameters<typeof autoTable>[1]>;
  let y = 32;
  const table = (options: Options) => {
    autoTable(pdf, { startY: y, theme: "plain", margin: { top: 15, bottom: 17, left: 14, right: 14 },
      styles: { font: "helvetica", fontSize: 8, textColor: [40, 45, 55], cellPadding: 3, overflow: "linebreak", lineColor: [233, 235, 238], lineWidth: { bottom: .15 } },
      headStyles: { fillColor: [243, 244, 246], textColor: [70, 80, 95], fontStyle: "bold" }, rowPageBreak: "avoid", ...options });
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  };
  table({ body: [
    [{ content: "Report", styles: { fontSize: 13, fontStyle: "bold" } }],
    [{ content: `${report.list_type === "dry_hire" ? "Dry Hire" : "Local Event"} | ${report.list_reference}`, styles: { fontSize: 8 } }],
    [{ content: ascii(`${report.list_type === "dry_hire" ? "Company name" : "Event name"}: ${report.event_name}`), styles: { fontSize: 8, fontStyle: "bold" } }],
    ...(report.list_type !== "dry_hire" && report.location ? [[{ content: ascii(`Location: ${report.location}`), styles: { fontSize: 7 } }]] : []),
    [{ content: ascii(`${report.list_type === "dry_hire" ? "Pickup Date" : "Setup Date"}: ${ledEventDate(report.event_start_date)} | ${report.list_type === "dry_hire" ? "Return Date" : "Dismantling Date"}: ${ledEventDate(report.event_end_date)}`), styles: { fontSize: 7, textColor: [100, 110, 125] } }],
    [{ content: `Testing date: ${ledEventDate(report.testing_date)} | Created by: ${report.created_by_name}`, styles: { fontSize: 7, textColor: [100, 110, 125] } }],
    [{ content: ascii(`Model: ${workspace.row.model_name} | ${workspace.row.cabinet_model} | ${workspace.row.size}`), styles: { fontSize: 7 } }],
  ] });
  table({ head: [["Total Qty", "Affected Panels"]],
    body: [[display(report.event_quantity), totals.faulty === null ? "Not confirmed" : display(totals.faulty)]],
    styles: { font: "helvetica", fontSize: 9, cellPadding: 3, fontStyle: "bold" },
    columnStyles: { 0: { textColor: [35, 40, 50] }, 1: { textColor: [160, 90, 10] } } });
  table({ head: [["Issue details (may overlap)", "Count"]], body: LED_FAULT_FIELDS.map(field => [field.label, String(counts[field.key])]), columnStyles: { 1: { cellWidth: 28, halign: "right" } } });
  table({ body: [[{ content: "Issue counts may overlap. Only the unique affected-panel total affects Maintenance. Flight Case Damage alone does not reserve LED panels.", styles: { fontSize: 7, textColor: [110, 110, 110] } }],
    ...(report.summary_note ? [[{ content: report.summary_note, styles: { fontSize: 8 } }]] : [])] });
  if (workspace.repairs.length) table({ head: [["Repair / Tested", "Quantity", "User / date", "Notes"]], body: workspace.repairs.map(item => [item.action === "tested" ? "Tested" : "Repaired", display(item.quantity), `${item.actor_name}\n${ledActionDate(item.created_at)}`, item.note || "-"]), columnStyles: { 1: { textColor: [0, 130, 65] } } });
  if (workspace.previous_issues.length) table({ head: [["Previous issue details (preserved)", "Original quantity", "Notes"]], body: workspace.previous_issues.map(issue => [issue.problem_type.replace(/_/g, " "), String(issue.qty), issue.note || "-"]) });
  for (const [at, url] of paths.entries()) {
    const photo = loaded.get(url); if (!photo) continue;
    const scale = Math.min(100 / photo.width, 70 / photo.height), w = photo.width * scale, h = photo.height * scale;
    if (y + h + 10 > 278) { pdf.addPage(); y = 18; }
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(90, 95, 110); pdf.text(`Report photo ${at + 1}`, 14, y);
    pdf.addImage(photo.data, "JPEG", 14, y + 3, w, h, undefined, "FAST"); y += h + 12;
  }
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) { pdf.setPage(page); pdf.setDrawColor(225, 227, 230); pdf.line(14, 285, 196, 285); pdf.setFontSize(6.5); pdf.setFont("helvetica", "normal"); pdf.setTextColor(120, 125, 135); pdf.text(`${report.list_reference} | Page ${page} of ${pages}`, 14, 290); pdf.text("Hilights Group | Equipment Management System", 196, 290, { align: "right" }); }
  const fileName = `${report.list_reference}-LED-report-${report.testing_date}.pdf`;
  return { pdf, fileName, missingPhotos };
}
