export const LED_REPORT_TYPES = [
  { value: "warehouse_inspection", label: "Warehouse Inspection" },
  { value: "handling_damage", label: "Handling Damage" },
  { value: "transport_damage", label: "Transport Damage" },
  { value: "dry_hire", label: "Dry Hire" },
  { value: "local_event", label: "Local Event" },
] as const;
export type LedReportType = typeof LED_REPORT_TYPES[number]["value"];
export type LedStandaloneReportType = Exclude<LedReportType, "local_event" | "dry_hire">;
export function isStandaloneLedReportType(type: string): type is LedStandaloneReportType {
  return type === "warehouse_inspection" || type === "handling_damage" || type === "transport_damage";
}
export function ledReportTypeLabel(type: string) {
  return LED_REPORT_TYPES.find(item => item.value === type)?.label || "Report";
}
export function ledReportTitleLabel(type: string) {
  return type === "dry_hire" ? "Company name:" : type === "local_event" ? "Event name:" : "Report title:";
}
export type LedEventReport = {
  id: string; matrix_row_id: string; equipment_list_id: string | null;
  list_reference: string; list_type: LedReportType;
  event_name: string; location: string; event_start_date: string | null; event_end_date: string | null;
  event_quantity: number; testing_date: string; created_at: string; created_by_name: string;
  issue_count?: number; issue_quantity?: number; remaining_quantity?: number;
  stock_mode?: "legacy_issues" | "panel_summary"; faulty_cabinets?: number;
  fault_counts?: Record<string, number>; summary_note?: string; summary_photos?: string[]; summary_revision?: number;
};
export type LedReportEventOption = {
  id: string; reference: string; list_type: "local_event" | "dry_hire";
  event_name: string; location: string; start_date: string | null; end_date: string | null;
  event_quantity: number; list_status: string;
};
export type LedReportWorkspace = {
  row: { id: string; model_id: string; model_name: string; cabinet_model: string | null; size: string };
  reports: LedEventReport[]; legacy_issue_count: number;
};

export function ledReportHref(base: string, reportId?: string | null) {
  return reportId ? `${base}?report=${encodeURIComponent(reportId)}` : base;
}
export function dubaiTestingDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}
export function ledEventDate(date: string | null | undefined) {
  if (!date) return "—";
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dubai" }) : date;
}
export function ledReportDateFields(report: LedEventReport) {
  return [
    ...(isStandaloneLedReportType(report.list_type) ? [] : [
      { label: report.list_type === "dry_hire" ? "Pickup Date:" : "Setup Date:", value: ledEventDate(report.event_start_date) },
      { label: report.list_type === "dry_hire" ? "Return Date:" : "Dismantling Date:", value: ledEventDate(report.event_end_date) },
    ]),
    { label: "Testing date:", value: ledEventDate(report.testing_date) },
  ];
}
export function ledCabinetArea(size: string): number | null {
  const dimensions = size.trim().replace(/,/g, ".").match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?$/i);
  if (!dimensions) return null;
  const metres = (value: string, unit: string) => Number(value) / (unit === "mm" ? 1000 : unit === "cm" ? 100 : unit === "m" ? 1 : Number(value) > 20 ? 1000 : 1);
  const area = metres(dimensions[1], (dimensions[2] || dimensions[4] || "").toLowerCase()) * metres(dimensions[3], (dimensions[4] || dimensions[2] || "").toLowerCase());
  return area > 0 && Number.isFinite(area) ? area : null;
}
export function ledEventSquareMetres(quantity: number, size: string) {
  const area = ledCabinetArea(size);
  return area ? `${Number((quantity * area).toFixed(3))} sqm` : `${quantity} cabinets`;
}
/** Manual report input is sqm when geometry is known; storage always uses whole cabinets. */
export function ledTestedCabinetsFromInput(value: string, size: string): number {
  const amount = value.trim() ? Number(value.replace(",", ".")) : NaN;
  const area = ledCabinetArea(size), exact = area ? amount / area : amount, rounded = Math.round(exact);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter a positive Total Qty tested.");
  if (!Number.isSafeInteger(rounded) || rounded > 2147483647 || Math.abs(exact - rounded) > .000001) {
    throw new Error(area ? `Use whole cabinets: each cabinet is ${Number(area.toFixed(4))} sqm.` : "Enter a whole number of tested cabinets.");
  }
  if (rounded <= 0) throw new Error("Enter at least one tested cabinet.");
  return rounded;
}
export function groupLedEventReports(reports: readonly LedEventReport[]) {
  const grouped = new Map<string, { key: string; report: LedEventReport; reports: LedEventReport[] }>();
  const sorted = [...reports].sort((a, b) => b.testing_date.localeCompare(a.testing_date) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  for (const report of sorted) {
    const key = isStandaloneLedReportType(report.list_type) ? `standalone:${report.id}` : report.equipment_list_id || `${report.list_reference}:${report.list_type}`;
    const existing = grouped.get(key);
    if (existing) existing.reports.push(report);
    else grouped.set(key, { key, report, reports: [report] });
  }
  return [...grouped.values()];
}
