import type { AssistantStock } from "@/lib/assistantTypes";
import type { StockAnswerOptions } from "./assistantEquipmentQuery";
import { assistantTrussReply } from "./assistantTrussReply";

type Branch = "dubai" | "ksa";
type Entry = { rows: AssistantStock[]; name: string; branch: Branch };
type Amount = { row: AssistantStock; count: number };
const branchName = (branch: Branch) => branch === "ksa" ? "KSA" : "UAE";
const clean = (text: string) => text.replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();
const isLed = (row: AssistantStock) => row.kind === "led_screen" && Boolean(row.modelName && row.modelRef);
const key = (row: AssistantStock) => JSON.stringify([clean(isLed(row) ? row.modelName! : row.name).toLowerCase(),
  row.category.toLowerCase(), row.unit, isLed(row) ? "led" : row.sqm?.cabinetArea || 0]);
const number = (value: number) => +value.toFixed(4);
const amounts = (entry: Entry, metric: "total" | "available") => entry.rows.map(row => ({ row, count: row[metric] }));
function quantity(values: Amount[], unit: StockAnswerOptions["unit"]) {
  const count = values.reduce((sum, value) => sum + value.count, 0), row = values[0].row;
  const pcs = number(count) + " " + (row.unit === "cab" ? "cab" : "pcs");
  if (!values.every(value => value.row.sqm && value.row.sqm.cabinetArea > 0)) return pcs;
  const sqm = number(values.reduce((sum, value) => sum + value.count * value.row.sqm!.cabinetArea, 0)) + " sqm";
  return unit === "sqm" ? sqm + " (" + pcs + ")" : pcs + " / " + sqm;
}

/** Sum cabinet counts and areas within each real LED model, never across models. */
function entries(group: AssistantStock[], options: StockAnswerOptions) {
  const result = new Map<string, Entry>();
  for (const row of group) {
    const id = JSON.stringify([row.branch, isLed(row) ? row.modelRef : row.ref, row.period]);
    if (!result.has(id)) result.set(id, { branch: row.branch as Branch, rows: [],
      name: clean(isLed(row) ? row.modelName! : row.name) + (isLed(row) && options.size ? " · " + options.size : "") });
    result.get(id)!.rows.push(row);
  }
  return [...result.values()];
}

/** Stock replies use verified counts directly; no model-written refs or padding. */
export function compactAssistantStock(rows: AssistantStock[], focus: Branch, showDates = false, labelFocus = false, options: StockAnswerOptions = {}) {
  const truss = assistantTrussReply(rows, focus, showDates, options);
  if (truss !== null) return truss;
  const groups = new Map<string, AssistantStock[]>();
  for (const row of rows) {
    const group = key(row);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(row);
  }
  if (!groups.size) return "No matching equipment found.";
  if (groups.size > (rows.every(isLed) ? 30 : 8)) return "Please narrow the equipment name or model.";
  const blocks: string[] = [], metric = options.metric || "available";
  for (const group of groups.values()) {
    const all = entries(group, options), current = all.filter(entry => entry.branch === focus), peer = all.filter(entry => entry.branch !== focus);
    const uniquePair = current.length <= 1 && peer.length <= 1;
    if (!uniquePair) {
      for (const entry of all) blocks.push([headline(entry, true), ...statusLines(entry, true, options)].join("\n"));
      continue;
    }
    const entry = current[0] || peer[0], lines: string[] = [];
    if (current[0]) lines.push(headline(entry, labelFocus));
    else lines.push(entry.name + " " + quantity(entry.rows.map(row => ({ row, count: 0 })), options.unit) + " " + metric + " " + branchName(focus) + suffix(entry));
    if (peer[0] && peer[0].rows.some(row => row.total > 0)) lines.push(quantity(amounts(peer[0], "total"), options.unit) + " in " + branchName(peer[0].branch));
    for (const value of all) lines.push(...statusLines(value, value.branch !== focus, options));
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");

  function suffix(entry: Entry) {
    const period = entry.rows[0].period;
    return showDates && metric === "available" && period ? " (" + period.start + (period.start === period.end ? "" : " → " + period.end) + ")" : "";
  }
  function headline(entry: Entry, label: boolean) {
    return entry.name + " " + quantity(amounts(entry, metric), options.unit) + " " + metric + (label ? " " + branchName(entry.branch) : "") + suffix(entry);
  }
}
function statusLines(entry: Entry, label: boolean, options: StockAnswerOptions) {
  const lines: string[] = [], location = label ? " (" + branchName(entry.branch) + ")" : "";
  for (const kind of ["local_event", "dry_hire"] as const) {
    const matching = entry.rows.flatMap(row => (row.events || []).filter(event => event.kind === kind).map(event => ({ row, ...event })));
    if (!matching.some(event => event.quantity > 0)) continue;
    const names = [...new Set(matching.map(event => clean(event.name)))];
    lines.push(quantity(matching.map(event => ({ row: event.row, count: event.quantity })), options.unit)
      + (kind === "dry_hire" ? " on Dry Hire" : " in event") + location + " — " + names.slice(0, 2).join(", ") + (names.length > 2 ? ", …" : ""));
  }
  const other = entry.rows.map(row => ({ row, count: Math.max(0, (row.inUse || 0) - (row.events || []).reduce((sum, event) => sum + event.quantity, 0)) }));
  if (other.some(value => value.count > 0)) lines.push(quantity(other, options.unit) + " in use" + location);
  const repair = entry.rows.map(row => ({ row, count: row.maintenance || 0 }));
  if (repair.some(value => value.count > 0)) lines.push(quantity(repair, options.unit) + " maintenance" + location);
  return lines;
}
