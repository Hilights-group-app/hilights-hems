export type KsaInventoryGroup = {
  record_type: "unit" | "matrix_model" | "matrix_row";
  record_id: string;
  parent_record_id: string;
  display_name: string;
  serial_number: string | null;
  block_name: string | null;
  metadata: Record<string, unknown> | null;
  in_ksa_quantity: number;
  reserved_quantity: number;
  selectable_quantity: number;
};
export type KsaUnitChoice = {id:string;unit_no:number|null;serial:string|null;selectable:boolean};

/** KSA quantities are a view of existing stock, never copied into new rows. */
export function ksaStockQuantity(item: KsaInventoryGroup, quantity: number) {
  const count = Math.max(0, Number(quantity) || 0);
  const area = Number(item.metadata?.cabinet_area_sqm);
  if (item.record_type === "matrix_row" && item.metadata?.matrix_source !== "generic" && Number.isFinite(area) && area > 0) {
    return `${Number((count * area).toFixed(3))} sqm · ${count} cabinets`;
  }
  return `${count} pcs`;
}

export function ksaCategoryLabel(value: string) {
  return value.split(/[-_\s]+/).filter(Boolean).map(part =>
    /^(led|tv|dmx|sdi|hdmi|pa)$/i.test(part) ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1),
  ).join(" ") || "Other";
}

export function ksaRequestedQuantity(value:number,mode:"units"|"sqm",area:number) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (mode === "sqm") return Number.isFinite(area) && area > 0 ? Math.ceil(value/area-0.0000001) : 0;
  return Number.isInteger(value) ? value : 0;
}
