import type { EquipmentListItem } from "./equipmentLists";

type CableLine = Pick<EquipmentListItem, "inventory_record_type" | "display_name" | "metadata">;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function isListCable(item: CableLine) {
  const metadata = item.metadata;
  if (item.inventory_record_type !== "matrix_row" || metadata?.custom_item === true || metadata?.custom_item === "true") return false;
  if (metadata?.item_type === "cable") return true;
  // Older cable snapshots have a row label but no item_type.
  return metadata?.matrix_source === "generic" && !text(metadata?.item_type) &&
    Boolean(text(metadata?.row_label) || text(metadata?.cable_length));
}

/** Display only. Existing line IDs, quantities, ordering and receipt data stay intact. */
export function listCableDisplayName(item: CableLine) {
  const name = item.display_name.trim();
  if (!isListCable(item)) return name;
  const length = text(item.metadata?.row_label) || text(item.metadata?.cable_length);
  if (!length) return name;
  const compact = (value: string) => value.toLowerCase().replace(/\s+/g, "");
  if (["-", "·", "–", "—"].some(separator => compact(name).endsWith(separator + compact(length)))) return name;
  return `${name} - ${length}`;
}
