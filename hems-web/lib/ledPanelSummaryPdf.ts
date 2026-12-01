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
  pdf.setTextColor(195, 30, 42); pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.text("LED TEST REPORT", 196, 15, { align: "right" });
  pdf.setTextColor(40, 45, 55); pdf.setFontSize(9); pdf.text(report.list_reference, 196, 22, { align: "right" });
  pdf.setDrawColor(218, 221, 226); pdf.line(14, 27, 196, 27);
  pdf.setDrawColor(195, 30, 42); pdf.setLineWidth(.7); pdf.line(14, 27, 36, 27); pdf.setLineWidth(.2);
  type Options = NonNullable<Parameters<typeof autoTable>[1]>;
  let y = 32;
  const table = (options: Options) => {
    autoTable(pdf, { startY: y, theme: "plain", margin: { top: 32, bottom: 19, left: 14, right: 14 },
      styles: { font: "helvetica", fontSize: 8.2, textColor: [40, 45, 55], cellPadding: 1.8, overflow: "linebreak", lineColor: [233, 235, 238], lineWidth: { bottom: .15 } },
      headStyles: { fillColor: [235, 237, 240], textColor: [65, 73, 85], fontStyle: "bold" }, rowPageBreak: "avoid", ...options });
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
  };
  const dryHire = report.list_type === "dry_hire";
  table({ body: [
    [{ content: ascii(`${dryHire ? "Company name" : "Event name"}: ${report.event_name}`), styles: { fontSize: 10.5, fontStyle: "bold" } }, { content: dryHire ? "Dry Hire" : "Local Event", styles: { halign: "right", fontStyle: "bold", textColor: [195, 30, 42] } }],
    ...(!dryHire && report.location ? [[{ content: ascii(`Location: ${report.location}`), colSpan: 2 }]] : []),
    [{ content: ascii(`Created by: ${report.created_by_name}`), colSpan: 2, styles: { fontSize: 7.5, textColor: [100, 108, 120] } }],
  ], styles: { font: "helvetica", fontSize: 8.2, cellPadding: { top: 0, bottom: 2, left: 0, right: 0 }, overflow: "linebreak", textColor: [40, 45, 55], lineWidth: 0 }, columnStyles: { 1: { cellWidth: 30 } } });
  table({ head: [[dryHire ? "Pickup Date" : "Setup Date", dryHire ? "Return Date" : "Dismantling Date", "Testing date"]],
    body: [[ascii(ledEventDate(report.event_start_date)), ascii(ledEventDate(report.event_end_date)), ascii(ledEventDate(report.testing_date))]],
    headStyles: { fillColor: [255, 255, 255], textColor: [100, 108, 120], fontStyle: "normal", fontSize: 7.5 }, bodyStyles: { fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 182 / 3 }, 1: { cellWidth: 182 / 3 }, 2: { cellWidth: 182 / 3 } } });
  table({ body: [[{ content: ascii(`Model: ${workspace.row.model_name}\n${workspace.row.cabinet_model} | ${workspace.row.size}`), styles: { fillColor: [235, 237, 240], fontStyle: "bold", cellPadding: 2.2 } }]] });
  table({ head: [["Total Qty", "Affected Panels"]],
    body: [[display(report.event_quantity), totals.faulty === null ? "Not confirmed" : display(totals.faulty)]],
    styles: { font: "helvetica", fontSize: 9, cellPadding: 2, fontStyle: "bold" },
    headStyles: { fillColor: [255, 255, 255], textColor: [90, 98, 110], fontSize: 8, fontStyle: "normal" },
    columnStyles: { 0: { cellWidth: 91, textColor: [35, 40, 50] }, 1: { cellWidth: 91, textColor: [160, 90, 10] } } });
  const issues = LED_FAULT_FIELDS.filter(field => counts[field.key] > 0);
  if (issues.length) table({ head: [["Issue details (may overlap)", { content: "Count", styles: { halign: "right" } }]], body: issues.map(field => [field.label, String(counts[field.key])]), columnStyles: { 1: { cellWidth: 28, halign: "right" } } });
  table({ body: [[{ content: "Issue counts may overlap. Maintenance uses the unique Affected Panels total.", styles: { fontSize: 7, textColor: [110, 110, 110], cellPadding: { top: 0, bottom: 1, left: 0, right: 0 }, lineWidth: 0 } }],
    ...(report.summary_note ? [[{ content: report.summary_note, styles: { fontSize: 8 } }]] : [])] });
  if (workspace.repairs.length) table({ head: [["Repair / Tested", "Quantity", "User / date", "Notes"]], body: workspace.repairs.map(item => [item.action === "tested" ? "Tested" : "Repaired", display(item.quantity), `${item.actor_name}\n${ledActionDate(item.created_at)}`, item.note || "-"]), columnStyles: { 1: { textColor: [0, 130, 65] } } });
  const previousIssues = workspace.previous_issues.filter(issue => issue.qty > 0);
  if (previousIssues.length) table({ head: [["Previous issue details (preserved)", "Original quantity", "Notes"]], body: previousIssues.map(issue => [issue.problem_type.replace(/_/g, " "), String(issue.qty), issue.note || "-"]) });
  const photos = paths.flatMap((url, at) => { const photo = loaded.get(url); return photo ? [{ photo, number: at + 1 }] : []; });
  if (photos.length) {
    const columns = 3, gap = 4, cardWidth = (182 - gap * (columns - 1)) / columns, cardHeight = 43, photoHeight = 35;
    const galleryHeading = (continued: boolean) => {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5); pdf.setTextColor(55, 63, 75);
      pdf.text(continued ? "Report photos (continued)" : "Report photos", 14, y + 3);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(105, 112, 123);
      pdf.text(`${photos.length} photos`, 196, y + 3, { align: "right" }); y += 7;
    };
    // Reserve a complete grid row, so captions/images never split or spill into the footer.
    if (y + 7 + cardHeight > 278) { pdf.addPage(); y = 32; }
    galleryHeading(false);
    for (let start = 0; start < photos.length; start += columns) {
      if (y + cardHeight > 278) { pdf.addPage(); y = 32; galleryHeading(true); }
      for (const [column, { photo, number }] of photos.slice(start, start + columns).entries()) {
        const x = 14 + column * (cardWidth + gap), scale = Math.min((cardWidth - 4) / photo.width, photoHeight / photo.height);
        const w = photo.width * scale, h = photo.height * scale;
        pdf.setDrawColor(225, 228, 232); pdf.setLineWidth(.2); pdf.roundedRect(x, y, cardWidth, cardHeight, 1, 1, "S");
        pdf.addImage(photo.data, "JPEG", x + (cardWidth - w) / 2, y + 2 + (photoHeight - h) / 2, w, h, undefined, "FAST");
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(100, 108, 120);
        pdf.text(`Photo ${number}`, x + cardWidth / 2, y + cardHeight - 2, { align: "center" });
      }
      y += cardHeight + gap;
    }
  }
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    if (page > 1) {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.setTextColor(195, 30, 42); pdf.text("LED TEST REPORT", 14, 15);
      pdf.setTextColor(55, 63, 75); pdf.text(report.list_reference, 196, 15, { align: "right" });
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7);
      const model = ascii(`${workspace.row.model_name} | ${workspace.row.cabinet_model} | ${workspace.row.size}`);
      const lines: string[] = pdf.splitTextToSize(model, 182); pdf.text(lines.slice(0, 2), 14, 20);
      pdf.setDrawColor(225, 227, 230); pdf.line(14, 27, 196, 27);
    }
    pdf.setDrawColor(225, 227, 230); pdf.line(14, 285, 196, 285); pdf.setFontSize(6.5); pdf.setFont("helvetica", "normal"); pdf.setTextColor(120, 125, 135); pdf.text(`${report.list_reference} | Page ${page} of ${pages}`, 14, 290); pdf.text("Hilights Group | Equipment Management System", 196, 290, { align: "right" });
  }
  const fileName = `${report.list_reference}-LED-report-${report.testing_date}.pdf`;
  return { pdf, fileName, missingPhotos };
}
