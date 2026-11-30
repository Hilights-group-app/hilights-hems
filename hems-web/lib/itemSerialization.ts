import type { SupabaseClient } from "@supabase/supabase-js";
import type { MatrixListTarget } from "@/components/EquipmentListMatrixQuantityAction";

export const INVENTORY_SERIALIZATION_EVENT = "hems:inventory-serialization-change";
export type QuantityStock = { total: number; inUse: number; maintenance: number; inKsa: number; available: number };
export type SwitchableItem = {
  id: string; name: string; description?: string | null; fixture_type?: string | null; pcs_per_box?: number | null;
  photo_url: string | null; subcategory_id: string; serialized?: boolean; stock?: QuantityStock;
};
export const isQuantityItem = (item: Pick<SwitchableItem, "serialized">) => item.serialized === false;
export const itemTable = (item: Pick<SwitchableItem, "serialized">) => isQuantityItem(item) ? "matrix_models" : "items";
const count = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));

export function quantityItem(row: Record<string, unknown>): SwitchableItem {
  const stock = { total: count(row.total_qty), inUse: count(row.in_use_qty), maintenance: count(row.maintenance_qty), inKsa: count(row.in_ksa_qty), available: 0 };
  stock.available = Math.max(0, stock.total - stock.inUse - stock.maintenance - stock.inKsa);
  return { id: String(row.id), name: String(row.name), description: row.description as string | null,
    pcs_per_box: typeof row.pcs_per_box === "number" ? row.pcs_per_box : null,
    fixture_type: row.block_name as string | null, photo_url: row.photo_data as string | null,
    subcategory_id: String(row.subcategory_id), serialized: false, stock };
}

export async function readQuantityItems(client: SupabaseClient, subcategoryId: string) {
  const result: SwitchableItem[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await client.from("matrix_models")
      .select("id,name,description,pcs_per_box,block_name,photo_data,subcategory_id,total_qty,in_use_qty,maintenance_qty,in_ksa_qty")
      .eq("subcategory_id", subcategoryId).eq("quantity_only", true).order("id").range(from, from + 999);
    if (page.error) throw new Error("Quantity-only item setup could not load. Run item-serialization-switch.sql in Supabase first.");
    result.push(...(page.data || []).map(row => quantityItem(row)));
    if ((page.data || []).length < 1000) break;
  }
  return result;
}

export function itemFieldPatch(item: SwitchableItem, fields: Record<string, unknown>) {
  if (!isQuantityItem(item)) return fields;
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key === "photo_url" ? "photo_data" : key === "fixture_type" ? "block_name" : key, value]));
}

export function quantityListTarget(item: SwitchableItem): MatrixListTarget {
  const stock = item.stock;
  return { id: item.id, parentId: null, recordType: "matrix_model", displayName: item.name,
    blockName: item.fixture_type, photoUrl: item.photo_url, description: item.description,
    itemType: "unit", total: stock?.total || 0, inUse: stock?.inUse || 0,
    maintenance: stock?.maintenance || 0, inKsa: stock?.inKsa || 0 };
}

export function serializationChanged() {
  if (typeof window === "undefined") return;
  for (let index = sessionStorage.length - 1; index >= 0; index--) {
    const key = sessionStorage.key(index);
    if (key && (key.includes(":fixtures:v") || key.includes(":serialized-items-v"))) sessionStorage.removeItem(key);
  }
  window.dispatchEvent(new CustomEvent(INVENTORY_SERIALIZATION_EVENT));
}
