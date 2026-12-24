import type { AssistantStock } from "@/lib/assistantTypes";
import type { StockAnswerOptions } from "./assistantEquipmentQuery";

const n = (value: number) => +value.toFixed(4);
const clean = (value: string) => value.replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();

/** Convert verified straight section lengths, keeping branch totals and fittings separate. */
export function assistantTrussReply(rows: AssistantStock[], focus: "dubai" | "ksa", showDates: boolean, options: StockAnswerOptions) {
  if (!rows.length || !rows.every(row => row.kind === "truss") || options.unit !== "m") return null;
  const result: string[] = [], metric = options.metric || "total";
  for (const branch of [focus, focus === "dubai" ? "ksa" : "dubai"]) {
    const local = rows.filter(row => row.branch === branch && row.total > 0);
    if (!local.length) {
      if (branch === focus) result.push((focus === "dubai" ? "UAE" : "KSA") + ": 0 m " + metric);
      continue;
    }
    const period = local[0].period;
    const lines = [(branch === "dubai" ? "UAE" : "KSA") + " · " + metric + (showDates && metric === "available" && period
      ? " (" + period.start + (period.end === period.start ? "" : " → " + period.end) + ")" : "")];
    const families = new Map<string, AssistantStock[]>();
    for (const row of local) {
      const family = clean(row.linear?.family || row.name);
      if (!families.has(family)) families.set(family, []);
      families.get(family)!.push(row);
    }
    let total = 0, pieces = 0;
    const unknown: string[] = [];
    for (const [family, sections] of families) {
      const straight = sections.filter(row => row.linear);
      if (!straight.length) {
        lines.push(family + ": " + n(sections.reduce((sum, row) => sum + row[metric], 0)) + " pcs (excluded from metres)");
        continue;
      }
      lines.push(family);
      const lengths = new Map<number, number>();
      for (const row of straight) {
        if (row.linear!.meters == null) { if (row[metric] > 0) unknown.push(clean(row.name));continue; }
        lengths.set(row.linear!.meters, (lengths.get(row.linear!.meters) || 0) + row[metric]);
      }
      for (const [length, count] of [...lengths].sort(([a], [b]) => a - b)) {
        lines.push(n(length) + " m × " + n(count) + " pcs = " + n(length * count) + " m");
        total += length * count;pieces += count;
      }
    }
    lines.push((unknown.length ? "Verified subtotal" : "Total") + " = " + n(total) + " m (" + n(pieces) + " pcs)");
    if (unknown.length) lines.push("Length missing for: " + unknown.join(", ") + ". Complete total cannot be verified.");
    result.push(lines.join("\n"));
  }
  return result.join("\n\n");
}
