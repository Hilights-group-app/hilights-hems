import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantStock } from "@/lib/assistantTypes";
import { stockCabinetArea } from "@/lib/inventoryStockData";
import { dailyDate } from "@/lib/calendarDailySchedule";
import { cabinetSizeKey, equipmentSearchQuery, equipmentTokenMatches, normalizeEquipment, trussSection, type StockSearchOptions } from "./assistantEquipmentQuery";

type Row = Record<string, any>;
export type InventoryChoice = {
  stock: AssistantStock;
  recordType: "item" | "matrix_model" | "matrix_row";
  recordId: string;
  parentId: string | null;
  block: string | null;
  metadata: Record<string, unknown>;
  units: { id: string; serial: string | null; available: number; status: string }[];
};
export class AssistantError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function assistantPeriod(start: unknown, end: unknown) {
  if (start == null && end == null) return { start: null, end: null };
  if (typeof start !== "string" || typeof end !== "string" || !dailyDate(start) || !dailyDate(end)
    || end < start || Date.parse(end) - Date.parse(start) > 365 * 86400000) throw new AssistantError("Choose valid start and end dates, at most 366 days apart.");
  return { start, end };
}
const photo = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const number = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;

/** Uses the caller's session and pinned branch; no privileged database client. */
export class AssistantInventory {
  private catalog?: Promise<{ categories: Row[]; subcategories: Row[]; items: Row[]; units: Row[]; models: Row[]; rows: Row[] }>;
  private periods = new Map<string, Promise<{ start: string; end: string; choices: InventoryChoice[] }>>();
  private activeLists?: Promise<Row[]>;
  constructor(private client: SupabaseClient, private branch: "dubai" | "ksa", private signal: AbortSignal) {}

  private async all(table: string, columns: string, owned = true, filters: { key: string; values: string[] }[] = []) {
    const result: Row[] = [];let after = "";
    for (;;) {
      let request = this.client.from(table).select(columns).order("id").limit(500);
      if (owned) request = request.eq("branch_id", this.branch);
      for (const filter of filters) request = request.in(filter.key, filter.values);
      if (after) request = request.gt("id", after);
      const { data, error } = await request.abortSignal(this.signal);
      if (error) throw new AssistantError("Inventory could not be checked. Retry online.", 503);
      const rows = (data || []) as unknown as Row[];result.push(...rows);
      if (result.length > 20000) throw new AssistantError("Inventory is too large for this assistant request.", 413);
      if (rows.length < 500) return result;
      const next = String(rows.at(-1)?.id || "");
      if (next <= after) throw new AssistantError("Inventory pagination failed. Retry.", 503);
      after = next;
    }
  }
  private readCatalog() {
    this.catalog ??= Promise.all([
      this.all("categories", "id,slug,name", false), this.all("subcategories", "id,category_id,slug,name,type", false),
      this.all("items", "id,name,subcategory_id,fixture_type,photo_url"),
      this.all("units", "id,item_id,serial,status,expiry_date,unit_no"),
      this.all("matrix_models", "id,name,subcategory_id,item_type,block_name,total_qty,quantity_only,in_use_qty,maintenance_qty,photo_data"),
      this.all("matrix_rows", "id,item_id,model_id,size,cabinet_model,cable_length,qty,total_qty,in_use_qty,maintenance_qty,photo_data"),
    ]).then(([categories, subcategories, items, units, models, rows]) => ({ categories, subcategories, items, units, models, rows }));
    return this.catalog;
  }
  async read(start: unknown = null, end: unknown = null) {
    const period = assistantPeriod(start, end), key = JSON.stringify(period);
    if (!this.periods.has(key)) this.periods.set(key, this.load(period));
    return this.periods.get(key)!;
  }
  private async load(period: { start: string | null; end: string | null }) {
    const [catalog, planning] = await Promise.all([
      this.readCatalog(),
      this.client.rpc("hems_assistant_stock", { p_start: period.start, p_end: period.end }).abortSignal(this.signal),
    ]);
    if (planning.error || planning.data?.version !== 1 || planning.data.branch !== this.branch || !Array.isArray(planning.data.rows)
      || !dailyDate(planning.data.start) || !dailyDate(planning.data.end)) throw new AssistantError("Live availability could not be verified. Retry online.", 503);
    const plans = new Map<string, Row>(planning.data.rows.map((row: Row) => [row.record_type + ":" + row.record_id, row]));
    const categories = new Map(catalog.categories.map(row => [row.id, row]));
    const subcategories = new Map(catalog.subcategories.map(row => [row.id, row]));
    const models = new Map(catalog.models.map(row => [row.id, row]));
    const choices: InventoryChoice[] = [];
    const location = (id: string) => {
      const sub = subcategories.get(id), cat = sub && categories.get(sub.category_id);
      return sub && cat ? { sub, cat, metadata: { category: cat.slug, subcategory: sub.slug } } : null;
    };
    const equipmentKind = (name: string, sub: Row): Pick<AssistantStock, "kind" | "linear"> => {
      const text = normalizeEquipment(sub.slug + " " + sub.name);
      return /\btruss(?:es)?\b/.test(text) && !/\baccessor/.test(text)
        ? { kind: "truss", linear: trussSection(name) } : { kind: "equipment" };
    };
    const available = (type: string, id: string, field = "available") => {
      const value = plans.get(type + ":" + id)?.[field];
      // Missing planner records are never interpreted as available stock.
      return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    };
    for (const item of catalog.items) {
      const place = location(item.subcategory_id);if (!place) continue;
      const units = catalog.units.filter(unit => unit.item_id === item.id).map(unit => {
        const expired = place.sub.type === "chain_hoist_units" && dailyDate(unit.expiry_date || "") && unit.expiry_date < planning.data.end;
        return { id: unit.id, serial: unit.serial || null, status: unit.status || "available",
          available: expired ? 0 : available("unit", unit.id),
          physical: expired ? 0 : available("unit", unit.id, "physical_available") };
      }).sort((a, b) => a.id.localeCompare(b.id));
      choices.push({
        recordType: "item", recordId: item.id, parentId: null, block: item.fixture_type || null,
        stock: { ref: "item:" + item.id, name: item.name, ...equipmentKind(item.name, place.sub), category: place.cat.name + " / " + place.sub.name,
          total: units.length, available: units.reduce((n, unit) => n + unit.available, 0),
          physicalAvailable: units.reduce((n, unit) => n + unit.physical, 0),
          inUse: units.filter(unit => unit.status === "in_use").length,
          maintenance: units.filter(unit => ["maintenance", "failed"].includes(unit.status)).length, unit: "pcs" },
        units, metadata: { ...place.metadata, item_id: item.id, fixture_type: item.fixture_type || null, photo_url: photo(item.photo_url) },
      });
    }
    for (const model of catalog.models) {
      const place = location(model.subcategory_id);if (!place || place.sub.type === "led_screen_units" || model.item_type === "cable") continue;
      choices.push({
        recordType: "matrix_model", recordId: model.id, parentId: null, block: model.block_name || null, units: [],
        stock: { ref: "matrix_model:" + model.id, name: model.name, ...equipmentKind(model.name, place.sub), category: place.cat.name + " / " + place.sub.name,
          total: number(model.total_qty), available: available("matrix_model", model.id),
          physicalAvailable: available("matrix_model", model.id, "physical_available"),
          inUse: number(model.in_use_qty), maintenance: number(model.maintenance_qty), unit: "pcs" },
        metadata: { ...place.metadata, matrix_source: "generic", item_type: model.item_type, model_id: model.id, photo_url: photo(model.photo_data) },
      });
    }
    for (const row of catalog.rows) {
      const parentId = row.item_id || row.model_id, model = models.get(parentId);
      const place = model && location(model.subcategory_id);if (!model || !place || model.item_type === "rack") continue;
      const led = place.sub.type === "led_screen_units", count = number(led ? row.qty : row.total_qty);
      const area = led ? stockCabinetArea(row.size) : 0;
      const label = led ? [row.cabinet_model, row.size].filter(Boolean).join(" · ") : row.cable_length;
      const stock: AssistantStock = {
        ref: "matrix_row:" + row.id, name: model.name + (label ? " - " + label : ""), category: place.cat.name + " / " + place.sub.name,
        ...(led ? { kind: "led_screen" as const } : model.item_type === "cable" ? { kind: "cable" as const } : equipmentKind(model.name + (label ? " - " + label : ""), place.sub)),
        modelName: model.name, modelRef: "matrix_model:" + parentId, ...(led ? { cabinetSize: row.size || "" } : {}),
        total: count, available: available("matrix_row", row.id), physicalAvailable: available("matrix_row", row.id, "physical_available"),
        inUse: number(row.in_use_qty), maintenance: number(row.maintenance_qty), unit: led ? "cab" : "pcs",
      };
      if (area > 0) stock.sqm = { total: +(count * area).toFixed(4), available: +(stock.available * area).toFixed(4), cabinetArea: area };
      choices.push({
        recordType: "matrix_row", recordId: row.id, parentId, block: model.block_name || null, units: [], stock,
        metadata: { ...place.metadata, model_id: model.id, matrix_row_id: row.id, matrix_source: led ? "led" : "generic",
          photo_url: photo(row.photo_data) || photo(model.photo_data),
          item_type: model.item_type, cabinet_size: row.size, cabinet_model: row.cabinet_model, cable_length: row.cable_length,
          ...(area > 0 ? { cabinet_area_sqm: area } : {}) },
      });
    }
    return { start: planning.data.start as string, end: planning.data.end as string, choices };
  }
  private async stockDetails(choices: InventoryChoice[]) {
    const rows = choices.map(choice => ({ ...choice.stock, branch: this.branch }));
    const dispatched = choices.filter(choice => number(choice.stock.inUse) > 0);
    if (!dispatched.length) return rows;
    this.activeLists ??= this.all("equipment_lists", "id,list_type,reference,event_name,client_company", true, [
      { key: "status", values: ["active", "partially_returned"] },
      { key: "list_type", values: ["local_event", "dry_hire"] },
    ]);
    const lists = new Map((await this.activeLists).map(list => [list.id, list]));
    if (!lists.size) return rows;
    const records = new Map<string, { stock: AssistantStock; capacity: number; events: Map<string, number> }>();
    for (const choice of dispatched) {
      const stock = rows.find(row => row.ref === choice.stock.ref)!;
      if (choice.recordType === "item") {
        for (const unit of choice.units.filter(unit => unit.status === "in_use")) records.set("unit:" + unit.id, { stock, capacity: 1, events: new Map() });
      } else records.set(choice.recordType + ":" + choice.recordId, { stock, capacity: number(stock.inUse), events: new Map() });
    }
    const ids = [...records.keys()].map(key => key.slice(key.indexOf(":") + 1));
    for (let offset = 0; offset < ids.length; offset += 100) {
      const lines = await this.all("equipment_list_items", "id,list_id,inventory_record_type,inventory_record_id,approved_quantity,requested_quantity,returned_ok_quantity,returned_maintenance_quantity,missing_quantity", true,
        [{ key: "inventory_record_id", values: ids.slice(offset, offset + 100) }]);
      for (const line of lines) {
        if (!lists.has(line.list_id)) continue;
        const record = records.get(line.inventory_record_type + ":" + line.inventory_record_id);
        if (!record) continue;
        const remaining = Math.max(0, number(line.approved_quantity) - number(line.returned_ok_quantity)
          - number(line.returned_maintenance_quantity) - number(line.missing_quantity));
        if (remaining > 0) record.events.set(line.list_id, (record.events.get(line.list_id) || 0) + remaining);
      }
    }
    const eventsByStock = new Map<AssistantStock, Map<string, number>>();
    for (const record of records.values()) {
      // Conflicting serial allocations must not invent a physical event location.
      if ([...record.events.values()].reduce((sum, qty) => sum + qty, 0) > record.capacity) continue;
      if (!eventsByStock.has(record.stock)) eventsByStock.set(record.stock, new Map());
      const summary = eventsByStock.get(record.stock)!;
      for (const [id, quantity] of record.events) summary.set(id, (summary.get(id) || 0) + quantity);
    }
    for (const [stock, events] of eventsByStock) stock.events = [...events].slice(0, 25).map(([id, quantity]) => {
      const list = lists.get(id)!;
      return { name: String(list.event_name || list.client_company || list.reference || "Event").trim().slice(0, 160),
        kind: list.list_type as "local_event" | "dry_hire", quantity };
    });
    return rows;
  }
  async search(query: string, start: unknown = null, end: unknown = null, options: StockSearchOptions = {}) {
    const state = await this.read(start, end);
    const parsed = equipmentSearchQuery(query, options);
    if ((!parsed.terms.length && !parsed.kind && !parsed.size) || query.length > 120) throw new AssistantError("Enter a short equipment name or model.");
    const matches = state.choices.filter(choice => {
      if (parsed.kind && choice.stock.kind !== parsed.kind) return false;
      if (parsed.size && cabinetSizeKey(choice.stock.cabinetSize) !== parsed.size) return false;
      const text = normalizeEquipment(choice.stock.name + " " + choice.stock.category);
      return parsed.terms.every(token => equipmentTokenMatches(text, token));
    });
    const limit = Math.min(200, Math.max(1, options.limit || 25));
    return { branch: this.branch, start: state.start, end: state.end, matches: matches.length,
      truncated: matches.length > limit, rows: await this.stockDetails(matches.slice(0, limit)) };
  }
}
