import type { AssistantStock } from "@/lib/assistantTypes";
import { cabinetSizeKey, normalizeEquipment, type StockAnswerOptions } from "./assistantEquipmentQuery";

const clean = (name: string) => name.replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();

/** Ask from live catalog matches, one decision at a time. Never ask users to invent a SKU. */
export function assistantStockClarification(rows: AssistantStock[], options: StockAnswerOptions, language: string) {
  if (options.all || !rows.length || rows.some(row => row.kind !== "led_screen")) return null;
  const owned = rows.filter(row => row.total > 0);
  const matches = owned.length ? owned : rows;
  const names = [...new Map(matches.filter(row => row.modelName).map(row => [normalizeEquipment(row.modelName!), clean(row.modelName!)])).values()];
  const arabic = /[\u0600-\u06ff]/.test(language);
  const arabizi = /\b(kadech|9adech|9adeh|kadeh|nheb|n7eb|3andi|3andna|to9sed|wala|kolhom)\b/i.test(language);
  const join = (values: string[]) => values.slice(0, -1).join(", ") + (arabic ? " ولا " : arabizi ? " wala " : " or ") + values.at(-1);
  if (names.length > 1) {
    return (arabic ? "تقصد شاشة: " : arabizi ? "To9sed LED: " : "Which LED model: ")
      + (names.length > 8 ? names.slice(0, 8).join(", ") + ", …" : join(names)) + "?";
  }
  const sizes = [...new Set(matches.map(row => cabinetSizeKey(row.cabinetSize)).filter((size): size is string => Boolean(size)))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!options.size && names.length === 1 && sizes.length > 1) {
    return (arabic ? "قياس الكابينة لـ" : arabizi ? "Cabinet size mte3 " : "Cabinet size for ") + names[0] + ": "
      + join(sizes.map(size => size.replace("x", " × ") + " mm")) + "?";
  }
  return null;
}
