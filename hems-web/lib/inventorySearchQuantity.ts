type SearchModel = {
  id: string;
  item_type?: "unit" | "cable" | "rack" | null;
  quantity_only?: boolean;
  total_qty?: number | null;
};
type SearchRow = {
  id: string;
  model_id: string | null;
  item_id?: string | null;
  qty?: number | null;
  total_qty?: number | null;
};
export type SearchQuantity = { total: number; unit?: "cab" | "per rack" };

const count = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

/** Total physical stock from the search index of the selected branch. */
export function inventorySearchQuantities(index: {
  items: { id: string }[];
  units: { id: string; item_id: string }[];
  matrixModels: SearchModel[];
  matrixRows: SearchRow[];
}) {
  const quantities = new Map<string, SearchQuantity>();
  const models = new Map(index.matrixModels.map(model => [model.id, model]));
  for (const item of index.items) quantities.set(`item-${item.id}`, { total: 0 });
  for (const unit of index.units) {
    const item = quantities.get(`item-${unit.item_id}`);
    if (item) item.total++;
    quantities.set(`unit-${unit.id}`, { total: 1 });
  }
  for (const model of index.matrixModels) {
    const led = !model.quantity_only && !model.item_type;
    const grouped = led || !model.quantity_only && model.item_type === "cable";
    quantities.set(`matrix-model-${model.id}`, {
      total: grouped ? 0 : count(model.total_qty),
      ...(led ? { unit: "cab" as const } : {}),
    });
  }
  for (const row of index.matrixRows) {
    const model = models.get(row.model_id || row.item_id || "");
    if (!model) continue;
    const led = !model.quantity_only && !model.item_type;
    // LED cabinets use qty; their unused total_qty can be zero.
    const total = count(led ? row.qty : row.total_qty);
    quantities.set(`matrix-row-${row.id}`, {
      total,
      ...(led ? { unit: "cab" as const } : model.item_type === "rack" ? { unit: "per rack" as const } : {}),
    });
    if (led || !model.quantity_only && model.item_type === "cable") {
      quantities.get(`matrix-model-${model.id}`)!.total += total;
    }
  }
  return quantities;
}

export function searchQuantityLabel(quantity: SearchQuantity) {
  return `Qty ${quantity.total.toLocaleString("en-GB")}${quantity.unit ? ` ${quantity.unit}` : ""}`;
}
