export type LedUsage = "indoor" | "outdoor" | "both" | "unknown";
export type LedCabinetDraft = {
  brand: string;
  model: string;
  size: string;
  environment: LedUsage;
  cabinetType: string;
  quantity: string;
  packing: string;
  description: string;
};
export const emptyLedCabinetDraft: LedCabinetDraft = {
  brand: "", model: "", size: "", environment: "unknown", cabinetType: "",
  quantity: "", packing: "", description: "",
};
export const cleanLedText = (text: string) => text.trim().replace(/\s+/g, " ");

/** Keep the existing catalog naming convention; Indoor/Outdoor gets its own form field. */
export function ledModelFields(name: string) {
  const clean = cleanLedText(name), separator = clean.indexOf(" - ");
  const firstSpace = clean.indexOf(" ");
  const brand = separator >= 0 ? clean.slice(0, separator) : firstSpace >= 0 ? clean.slice(0, firstSpace) : clean;
  const model = separator >= 0 ? clean.slice(separator + 3) : firstSpace >= 0 ? clean.slice(firstSpace + 1) : "";
  return { brand, model: cleanLedText(model.replace(/\bindoor\s*\/\s*outdoor\b|\boutdoor\s*\/\s*indoor\b|\bindoor\b|\boutdoor\b/gi, "")).replace(/\s*[·|/,;-]\s*$/, "").trim() };
}

export function ledModelNameForSave(draft: Pick<LedCabinetDraft, "brand" | "model" | "environment">, current?: { name: string; environment: LedUsage }) {
  const brand = cleanLedText(draft.brand), model = cleanLedText(draft.model);
  if (!brand || !model) throw new Error("Enter Brand and Model / PH.");
  if (!["indoor", "outdoor", "both"].includes(draft.environment)) throw new Error("Choose Indoor or Outdoor.");
  const old = current && ledModelFields(current.name);
  // Merely opening/saving a known legacy label must not rename it.
  if (old && old.brand === brand && old.model === model && current!.environment === draft.environment) return current!.name;
  const suffix = draft.environment === "both" ? "Indoor / Outdoor" : draft.environment === "indoor" ? "Indoor" : "Outdoor";
  const cleanModel = ledModelFields(`_ - ${model}`).model;
  if (!cleanModel) throw new Error("Enter Model / PH.");
  return `${brand} - ${cleanModel} ${suffix}`;
}

export function ledWholeQuantity(value: string, minimum = 0) {
  const text = value.trim(), number = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(number) || number < minimum || number > 2147483647) {
    throw new Error(minimum > 0 ? "Enter a positive whole number of cabinets." : "Enter a whole number of cabinets.");
  }
  return number;
}

type Cabinet = {
  id: string; size: string; cabinet_model?: string | null; pcs_per_box?: number | null;
  qty: number; in_use_qty: number; in_ksa_qty: number; maintenance_qty: number; photo_data?: string | null;
};
/** Metadata edits never rewrite stock counters. Only an explicit Total change updates qty/available. */
export function ledCabinetPatch(row: Cabinet, draft: LedCabinetDraft, packing: number | null, photo: string | null, allocated: number) {
  const size = cleanLedText(draft.size), cabinetType = cleanLedText(draft.cabinetType);
  if (!size) throw new Error("Enter cabinet size.");
  const quantity = ledWholeQuantity(draft.quantity);
  const held = Math.max(allocated, Number(row.in_use_qty || 0) + Number(row.in_ksa_qty || 0)) + Number(row.maintenance_qty || 0);
  if (quantity < held) throw new Error(`Total cannot be lower than ${held} cabinets in use or maintenance.`);
  const patch: Record<string, string | number | null> = {};
  if (size !== row.size) patch.size = size;
  if (cabinetType !== (row.cabinet_model || "")) patch.cabinet_model = cabinetType || null;
  if (packing !== (row.pcs_per_box ?? null)) patch.pcs_per_box = packing;
  if (photo !== (row.photo_data || null)) patch.photo_data = photo;
  if (quantity !== row.qty) {
    patch.qty = quantity;
    patch.available_qty = Math.max(0, quantity - held);
  }
  return patch;
}
