export const MAX_PCS_PER_BOX = 1000000;
export type PackingRecordType = "item" | "matrix_model" | "matrix_row";

/** Blank means not configured. Never round or turn an invalid entry into zero. */
export function parsePcsPerBox(value: string | number | null | undefined): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const number = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(number) || number < 1 || number > MAX_PCS_PER_BOX) {
    throw new Error(`Pcs per box must be a whole number between 1 and ${MAX_PCS_PER_BOX}, or leave it blank.`);
  }
  return number;
}

/** Patch only the saved informational field in existing route caches. No reads/RPCs. */
export function patchPackingCaches(recordId: string, pcsPerBox: number | null) {
  if (typeof window === "undefined") return;
  try {
    for (let index = 0; index < sessionStorage.length; index++) {
      const key = sessionStorage.key(index);
      if (!key?.startsWith("hems:") || !/:(?:fixtures:v\d+|serialized-items-v\d+|matrix-v\d+)$/.test(key)) continue;
      try {
        const cached = JSON.parse(sessionStorage.getItem(key) || "null");
        if (!Array.isArray(cached?.items) || !cached.items.some((item: { id?: string }) => item?.id === recordId)) continue;
        sessionStorage.setItem(key, JSON.stringify({ ...cached, items: cached.items.map((item: { id?: string }) =>
          item?.id === recordId ? { ...item, pcs_per_box: pcsPerBox } : item) }));
      } catch { /* A broken or unavailable cache must not undo an online save. */ }
    }
  } catch { /* Private browsers can deny sessionStorage. */ }
}
