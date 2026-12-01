import type { LedEventReport } from "./ledEventReports";

export const LED_REPORT_MAX_PHOTOS = 24;

export const LED_FAULT_FIELDS = [
  { key: "dead_pixels", label: "Dead Pixels" },
  { key: "pixel_damage", label: "Pixel Damage" },
  { key: "ic_problem", label: "IC Problem" },
  { key: "housing_damage", label: "Housing Damage" },
  { key: "flight_case_damage", label: "Flight Case Damage" },
] as const;
export type LedFaultKey = typeof LED_FAULT_FIELDS[number]["key"];
export type LedFaultCounts = Record<LedFaultKey, number>;
export type LedSummaryIssue = {
  id: string; problem_type: string; qty: number; stock_quantity: number; repaired_quantity: number;
  note: string | null; photo_data: string | null; photo_data_list: string[] | null;
  created_at: string; created_by: string; counts_stock: boolean; is_report_summary: boolean;
};
export type LedSummaryWorkspace = {
  report: LedEventReport;
  row: { id: string; size: string; cabinet_model: string; model_name: string; available_qty: number; maintenance_qty: number };
  ledger: LedSummaryIssue | null; previous_issues: LedSummaryIssue[];
  repairs: { id: string; issue_id: string; quantity: number; released_quantity: number; action: string; note: string; actor_name: string; created_at: string }[];
  changes: { id: string; before_state: { stock_mode: string }; after_state: { faulty_cabinets: number; reserved: number }; actor_name: string; created_at: string }[];
  conversion_blocked: boolean; external_repair_quantity: number;
  external_repair_isolated?: boolean; local_repair_quantity?: number;
};
export function ledActionDate(timestamp: string) {
  const instant = new Date(timestamp);
  return Number.isFinite(instant.getTime()) ? instant.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dubai" }) : timestamp;
}
export function faultCounts(source: Partial<Record<string, unknown>> = {}): LedFaultCounts {
  return Object.fromEntries(LED_FAULT_FIELDS.map(({ key }) => [key, Math.max(0, Math.floor(Number(source[key]) || 0))])) as LedFaultCounts;
}
export function previousFaultCounts(issues: readonly LedSummaryIssue[]): LedFaultCounts {
  const counts = faultCounts();
  const keys: Record<string, LedFaultKey> = { dead_pixels: "dead_pixels", damaged_pixels: "pixel_damage", ic_problem: "ic_problem", hub_card_problem: "ic_problem", damaged_housing: "housing_damage" };
  for (const issue of issues) { const key = keys[issue.problem_type]; if (key) counts[key] += Math.max(0, Number(issue.qty) || 0); }
  return counts;
}
/** sqm is input/display only; every physical stock write remains whole cabinets. */
export function faultyCabinetsFromInput(value: string, area: number | null, sent: number): number {
  if (!value.trim()) throw new Error("Enter the unique affected-panel total, including 0 if no panels are affected.");
  const amount = Number(value.replace(",", "."));
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Enter a non-negative affected-panel quantity.");
  const exact = area ? amount / area : amount, rounded = Math.round(exact);
  if (!Number.isSafeInteger(rounded) || Math.abs(exact - rounded) > 0.000001) throw new Error(area ? `Use whole cabinets: each cabinet is ${Number(area.toFixed(4))} sqm.` : "Enter a whole number of cabinets.");
  if (rounded > sent) throw new Error("Affected panels cannot exceed this event's Total Qty.");
  return rounded;
}
export function summaryTotals(workspace: LedSummaryWorkspace) {
  const faulty = workspace.report.stock_mode === "panel_summary" && Number(workspace.report.summary_revision) > 0 ? Number(workspace.report.faulty_cabinets) || 0 : null;
  const remaining = workspace.report.stock_mode === "panel_summary" ? Math.max(0, workspace.ledger?.stock_quantity || 0)
    : workspace.previous_issues.reduce((total, issue) => total + Math.max(0, issue.stock_quantity), 0);
  return { faulty, remaining, repaired: workspace.ledger?.repaired_quantity || 0 };
}
/** Trust server-derived scope/capacity; old deployments fail closed for mixed repair stock. */
export function localLedRepairCapacity(workspace: LedSummaryWorkspace): number {
  const remaining = Math.max(0, workspace.ledger?.stock_quantity || 0);
  if (workspace.local_repair_quantity !== undefined) {
    const capacity = workspace.local_repair_quantity;
    return Number.isSafeInteger(capacity) && capacity >= 0 ? Math.min(remaining, capacity) : 0;
  }
  return workspace.external_repair_quantity > 0 ? 0 : remaining;
}
