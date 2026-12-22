import type { AssistantStock } from "@/lib/assistantTypes";

type Branch = "dubai" | "ksa";
const branchName = (branch: Branch) => branch === "ksa" ? "KSA" : "UAE";
const clean = (text: string) => text.replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();
const key = (row: AssistantStock) => JSON.stringify([clean(row.name).toLowerCase(), row.category.toLowerCase(), row.unit, row.sqm?.cabinetArea || 0]);
const quantity = (row: AssistantStock, amount: number) => amount + " " + (row.unit === "cab" ? "cab" : "pcs")
  + (row.sqm ? " / " + +(amount * row.sqm.cabinetArea).toFixed(4) + " sqm" : "");

/** Stock replies use verified counts directly; no model-written refs or padding. */
export function compactAssistantStock(rows: AssistantStock[], focus: Branch, showDates = false, labelFocus = false) {
  const groups = new Map<string, AssistantStock[]>();
  for (const row of rows) {
    const group = key(row);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(row);
  }
  if (!groups.size) return "No matching equipment found.";
  if (groups.size > 8) return "Which model or cable length do you mean?";
  const blocks: string[] = [];
  for (const group of groups.values()) {
    const current = group.filter(row => row.branch === focus), peer = group.filter(row => row.branch !== focus);
    const uniquePair = current.length <= 1 && peer.length <= 1;
    if (!uniquePair) {
      for (const row of group) blocks.push(describe(row, true));
      continue;
    }
    const row = current[0] || peer[0], lines: string[] = [];
    const suffix = showDates && row.period ? " (" + row.period.start + (row.period.start === row.period.end ? "" : " → " + row.period.end) + ")" : "";
    if (current[0]) lines.push(clean(row.name) + " " + quantity(row, row.available) + " available" + (labelFocus ? " " + branchName(focus) : "") + suffix);
    else lines.push(clean(row.name) + " " + quantity(row, 0) + " available " + branchName(focus) + suffix);
    if (peer[0] && peer[0].total > 0) lines.push(quantity(peer[0], peer[0].total) + " in " + branchName(peer[0].branch!));
    for (const entry of group) lines.push(...statusLines(entry, entry.branch !== focus));
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");

  function describe(row: AssistantStock, label: boolean) {
    const suffix = showDates && row.period ? " (" + row.period.start + (row.period.start === row.period.end ? "" : " → " + row.period.end) + ")" : "";
    return [clean(row.name) + " " + quantity(row, row.available) + " available" + (label ? " " + branchName(row.branch!) : "") + suffix,
      ...statusLines(row, label)].join("\n");
  }
}
function statusLines(row: AssistantStock, label: boolean) {
  const lines: string[] = [], location = label ? " (" + branchName(row.branch!) + ")" : "";
  const events = row.events || [], eventCount = events.reduce((sum, event) => sum + event.quantity, 0);
  for (const kind of ["local_event", "dry_hire"] as const) {
    const matching = events.filter(event => event.kind === kind);
    const count = matching.reduce((sum, event) => sum + event.quantity, 0);
    if (!count) continue;
    const names = matching.slice(0, 2).map(event => clean(event.name));
    lines.push(quantity(row, count) + (kind === "dry_hire" ? " on Dry Hire" : " in event") + location + " — " + names.join(", ") + (matching.length > 2 ? ", …" : ""));
  }
  const otherInUse = Math.max(0, (row.inUse || 0) - eventCount);
  if (otherInUse > 0) lines.push(quantity(row, otherInUse) + " in use" + location);
  if ((row.maintenance || 0) > 0) lines.push(quantity(row, row.maintenance!) + " maintenance" + location);
  return lines;
}
