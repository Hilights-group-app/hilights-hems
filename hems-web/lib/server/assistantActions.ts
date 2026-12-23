import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantProposal } from "@/lib/assistantTypes";
import type { UserRole } from "@/lib/userRoles";
import { calendarDailyPayload, dailyDate, normalizeCalendarDays, type CalendarDay } from "@/lib/calendarDailySchedule";
import { AssistantError, AssistantInventory, assistantPeriod } from "./assistantInventory";

export type AssistantContext = { client: SupabaseClient; userId: string; branch: "dubai" | "ksa"; role: UserRole; department?: string | null; signal: AbortSignal };
type DraftLine = {
  id: string; inventory_record_type: "unit" | "matrix_model" | "matrix_row"; inventory_record_id: string;
  parent_record_id: string | null; display_name: string; serial_number: string | null; block_name: string | null;
  requested_quantity: number; metadata: Record<string, unknown>;
};
type IntentBase = { version: 1; id: string; userId: string; branch: "dubai" | "ksa"; expires: number };
type EventIntent = IntentBase & { kind: "event"; params: Record<string, unknown> };
type DraftIntent = IntentBase & { kind: "draft"; header: Record<string, unknown>; lines: DraftLine[] };
export type DraftEditIntent = IntentBase & { kind: "draft_edit"; listId: string; reference: string;
  expectedList: Record<string, unknown>; expectedItems: Record<string, unknown>[]; changes: DraftLine[] };
export type AssistantIntent = EventIntent | DraftIntent | DraftEditIntent;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const canAssistantCalendar = (role: UserRole) => ["admin", "project_manager"].includes(role);
export const canAssistantDraft = (role: UserRole) => ["admin", "warehouse_manager", "head", "viewer", "technical_director"].includes(role);
export const ASSISTANT_PERMISSION_ACTIONS = ["create_calendar_event", "edit_calendar", "create_draft", "edit_inventory", "edit_report", "manage_lists", "manage_settings", "own_draft"] as const;
export function assistantPermission(context: Pick<AssistantContext, "role" | "department">, action: unknown, department: unknown) {
  if (!ASSISTANT_PERMISSION_ACTIONS.includes(action as typeof ASSISTANT_PERMISSION_ACTIONS[number])) throw new AssistantError("Unknown permission check.");
  if (department != null && !["video", "lighting", "rigging"].includes(String(department))) throw new AssistantError("Choose a report department.");
  if (action === "edit_report" && context.role === "head" && department == null) return { allowed: false, needsDepartment: true, supportedInChat: false };
  const allowed = action === "create_calendar_event" || action === "edit_calendar" ? canAssistantCalendar(context.role)
    : action === "create_draft" || action === "own_draft" ? canAssistantDraft(context.role)
    : action === "edit_inventory" ? ["admin", "technical_director"].includes(context.role)
    : action === "edit_report" ? ["admin", "technical_director"].includes(context.role) || context.role === "head" && department != null && context.department === department
    : action === "manage_lists" ? ["admin", "technical_director", "warehouse_manager"].includes(context.role)
    : context.role === "admin";
  return { allowed, needsDepartment: false, supportedInChat: action === "create_calendar_event" || action === "create_draft" || action === "own_draft" };
}
export function field(value: unknown, name: string, limit: number, required = false) {
  if (value != null && typeof value !== "string") throw new AssistantError("Invalid " + name + ".");
  const text = (value as string | null | undefined || "").trim();
  if (text.length > limit || required && !text) throw new AssistantError("Enter " + name + (required ? "." : " within the allowed length."));
  return text;
}
function base(context: AssistantContext): IntentBase {
  return { version: 1, id: randomUUID(), userId: context.userId, branch: context.branch, expires: Date.now() + 20 * 60000 };
}
export function signAssistantIntent(intent: AssistantIntent, secret: string) {
  if (!secret) throw new AssistantError("Assistant setup is incomplete.", 503);
  const data = Buffer.from(JSON.stringify(intent)).toString("base64url");
  if (data.length > 230000) throw new AssistantError("This draft preview is too large. Use fewer lines.", 413);
  return data + "." + createHmac("sha256", secret).update("hems-assistant-v1:" + data).digest("base64url");
}
export function readAssistantIntent(token: unknown, context: Pick<AssistantContext, "userId" | "branch">, secret: string): AssistantIntent {
  if (!secret || typeof token !== "string" || token.length > 240000) throw new AssistantError("This preview is invalid. Ask for a new preview.");
  const parts = token.split(".");
  if (parts.length !== 2) throw new AssistantError("This preview is invalid. Ask for a new preview.");
  const actual = Buffer.from(parts[1], "base64url"), expected = createHmac("sha256", secret).update("hems-assistant-v1:" + parts[0]).digest();
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new AssistantError("This preview is invalid. Ask for a new preview.");
  let intent: AssistantIntent;
  try { intent = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch { throw new AssistantError("This preview is invalid. Ask for a new preview."); }
  if (intent.version !== 1 || !UUID.test(intent.id) || !["event", "draft", "draft_edit"].includes(intent.kind) || !Number.isFinite(intent.expires)
    || intent.expires < Date.now()) throw new AssistantError("This preview expired. Ask for a new preview.");
  if (intent.userId !== context.userId || intent.branch !== context.branch) throw new AssistantError("The account or branch changed. Ask for a new preview.", 403);
  if (intent.kind === "draft_edit" && (!UUID.test(intent.listId) || !intent.expectedList || !Array.isArray(intent.expectedItems)
    || !Array.isArray(intent.changes) || !intent.changes.length || intent.changes.length > 250)) throw new AssistantError("Invalid draft update preview.");
  return intent;
}
export function prepareAssistantEvent(context: AssistantContext, input: Record<string, unknown>) {
  if (!canAssistantCalendar(context.role)) throw new AssistantError("Your role can view the calendar. Only Admin or Project Manager can add events in this branch.", 403);
  const type = input.type;
  if (type !== "local_event" && type !== "dry_hire") throw new AssistantError("Choose Local Event or Dry Hire.");
  if (!Array.isArray(input.days)) throw new AssistantError("Add the event dates.");
  const days = normalizeCalendarDays(type, input.days as CalendarDay[]);
  const title = field(input.title, "an event name", 160, true), venue = field(input.venue, "a venue", 200);
  const note = field(input.notes, "notes", 2000), client = field(input.client, "a client", 160);
  const params = {
    ...calendarDailyPayload({ type, title, venue, note, days, client_name: client, location_url: "" }),
    p_client_name: client, p_location_url: "",
  };
  const intent: EventIntent = { ...base(context), kind: "event", params };
  return { intent, preview: { kind: "event" as const, title, details: [
    type === "dry_hire" ? "Dry Hire" : "Local Event", ...(client ? ["Client: " + client] : []),
    ...(venue ? ["Venue: " + venue] : []), ...days.map(day => day.phase + " · " + day.date + (day.start_time ? " " + day.start_time : "")),
    ...(note ? [note] : []),
  ], lines: [] } };
}
export async function prepareAssistantDraft(context: AssistantContext, input: Record<string, unknown>, inventory: AssistantInventory) {
  if (!canAssistantDraft(context.role)) throw new AssistantError("Your role cannot create equipment drafts.", 403);
  const type = input.type;
  if (type !== "local_event" && type !== "dry_hire") throw new AssistantError("Choose Local Event or Dry Hire.");
  const title = field(input.title, type === "dry_hire" ? "a client company" : "an event name", 160, true);
  const venue = field(input.venue, "a venue", 200, type === "local_event");
  const dates = assistantPeriod(input.start, input.end);
  if (!dates.start || !dates.end) throw new AssistantError("Give the list start and end dates.");
  const notes = field(input.notes, "notes", 2000);
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 50) throw new AssistantError("Choose 1 to 50 equipment types.");
  const state = await inventory.read(dates.start, dates.end);
  const lines: DraftLine[] = [], previewLines: AssistantProposal["lines"] = [], seen = new Set<string>();
  for (const raw of input.items as Record<string, unknown>[]) {
    if (!raw || typeof raw.ref !== "string" || seen.has(raw.ref) || !["pcs", "sqm"].includes(String(raw.unit))
      || typeof raw.quantity !== "number" || !Number.isFinite(raw.quantity) || raw.quantity <= 0 || raw.quantity > 100000) throw new AssistantError("Choose each equipment record once with a valid quantity.");
    seen.add(raw.ref);
    const choice = state.choices.find(item => item.stock.ref === raw.ref);
    if (!choice) throw new AssistantError("That equipment is not in the selected branch. Search again.");
    const area = choice.stock.sqm?.cabinetArea || 0;
    if (raw.unit === "sqm" && !area) throw new AssistantError("Square metres require a specific LED cabinet size.");
    if (raw.unit === "pcs" && !Number.isSafeInteger(raw.quantity)) throw new AssistantError("Pieces must be a whole number.");
    const quantity = raw.unit === "sqm" ? Math.max(1, Math.ceil(raw.quantity / area - 1e-9)) : raw.quantity;
    if (quantity > choice.stock.available) throw new AssistantError("Only " + choice.stock.available + " " + choice.stock.unit + " available for " + choice.stock.name + " in this period.", 409);
    if (choice.recordType === "item") {
      const selectable = choice.units.filter(unit => unit.available > 0 && unit.status === "available").slice(0, quantity);
      if (selectable.length < quantity) throw new AssistantError("Not enough serials are ready to assign for " + choice.stock.name + ". Refresh its inventory.", 409);
      for (const unit of selectable) lines.push({
        id: randomUUID(), inventory_record_type: "unit", inventory_record_id: unit.id, parent_record_id: choice.recordId,
        display_name: choice.stock.name, serial_number: unit.serial, block_name: choice.block, requested_quantity: 1,
        metadata: { ...choice.metadata },
      });
    } else lines.push({
      id: randomUUID(), inventory_record_type: choice.recordType, inventory_record_id: choice.recordId, parent_record_id: choice.parentId,
      display_name: choice.stock.name, serial_number: null, block_name: choice.block, requested_quantity: quantity,
      metadata: { ...choice.metadata, ...(area ? { requested_sqm: raw.unit === "sqm" ? raw.quantity : quantity * area, actual_sqm: quantity * area } : {}) },
    });
    if (lines.length > 250) throw new AssistantError("Use at most 250 serials or equipment lines per draft.");
    previewLines.push({ name: choice.stock.name, quantity, unit: choice.stock.unit + (area ? " · " + +(quantity * area).toFixed(4) + " sqm" : "") });
  }
  const header = {
    list_type: type, event_name: type === "local_event" ? title : null, venue: type === "local_event" ? venue : null,
    client_company: type === "dry_hire" ? title : null, notes: notes || null,
    setup_date: type === "local_event" ? dates.start : null, dismantling_date: type === "local_event" ? dates.end : null,
    pickup_date: type === "dry_hire" ? dates.start : null, return_date: type === "dry_hire" ? dates.end : null,
  };
  const intent: DraftIntent = { ...base(context), kind: "draft", header, lines };
  return { intent, preview: { kind: "draft" as const, title, details: [
    (type === "dry_hire" ? "Dry Hire" : "Local Event") + " · Draft",
    dates.start + " → " + dates.end, ...(venue ? ["Venue: " + venue] : []), ...(notes ? [notes] : []),
  ], lines: previewLines } };
}
export async function executeAssistantIntent(context: AssistantContext, intent: AssistantIntent) {
  if (intent.userId !== context.userId || intent.branch !== context.branch || intent.expires < Date.now()) throw new AssistantError("The preview expired or account/branch changed.", 403);
  if (intent.kind === "draft_edit") {
    const { executeAssistantDraftEdit } = await import("./assistantDraftEdit");
    return executeAssistantDraftEdit(context, intent);
  }
  if (intent.kind === "event") {
    if (!canAssistantCalendar(context.role)) throw new AssistantError("Your calendar permissions changed. Refresh.", 403);
    const { data, error } = await context.client.rpc("hems_create_calendar_event_details", { ...intent.params, p_request_id: intent.id }).abortSignal(context.signal);
    if (error) throw new AssistantError(error.message || "The event could not be saved.", error.code === "42501" ? 403 : 409);
    if (data?.event?.id !== intent.id || data.event.branch_id !== context.branch) throw new AssistantError("Could not verify the saved event. Retry this same preview.", 503);
    return { kind: "event" as const, id: intent.id, title: data.event.title as string, href: "/events", message: "Event saved in " + (context.branch === "ksa" ? "KSA" : "UAE") + "." };
  }
  if (!canAssistantDraft(context.role)) throw new AssistantError("Your list permissions changed. Refresh.", 403);
  const existing = await context.client.from("equipment_lists").select("id,created_by").eq("id", intent.id).eq("branch_id", context.branch).abortSignal(context.signal).maybeSingle();
  if (existing.error) throw new AssistantError("The draft could not be checked. Retry this same preview.", 503);
  if (existing.data && existing.data.created_by !== context.userId) throw new AssistantError("Draft owner mismatch.", 403);
  if (!existing.data) {
    const start = intent.header.setup_date || intent.header.pickup_date, end = intent.header.dismantling_date || intent.header.return_date;
    const fresh = await new AssistantInventory(context.client, context.branch, context.signal).read(start, end);
    for (const line of intent.lines) {
      const choice = fresh.choices.find(item => item.recordType === "item"
        ? line.inventory_record_type === "unit" && item.units.some(unit => unit.id === line.inventory_record_id)
        : item.recordType === line.inventory_record_type && item.recordId === line.inventory_record_id);
      const serial = choice?.units.find(unit => unit.id === line.inventory_record_id);
      if (!choice) throw new AssistantError("Availability changed. Ask for a new draft preview.", 409);
      if (line.inventory_record_type === "unit" ? !serial || serial.available < 1 || serial.status !== "available"
        : line.requested_quantity > choice.stock.available) throw new AssistantError("Availability changed. Ask for a new draft preview.", 409);
    }
  }
  const { data, error } = await context.client.rpc("hems_sync_offline_draft", {
    p_list_id: intent.id, p_sync_id: intent.id, p_expected_list: null, p_expected_items: [],
    p_header: intent.header, p_items: intent.lines,
  }).abortSignal(context.signal);
  if (error) throw new AssistantError(error.message || "The draft could not be saved.", error.code === "42501" ? 403 : 409);
  if (data?.list?.id !== intent.id || data.list.branch_id !== context.branch || data.list.created_by !== context.userId) throw new AssistantError("Could not verify the saved draft. Retry this same preview.", 503);
  return { kind: "draft" as const, id: intent.id, title: data.list.reference as string, href: "/inventory/lists/" + intent.id, message: data.list.reference + " saved. Open the list to review and submit." };
}
