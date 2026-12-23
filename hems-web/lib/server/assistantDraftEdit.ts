import { randomUUID } from "node:crypto";
import type { AssistantProposal } from "@/lib/assistantTypes";
import { canAssistantDraft, field, prepareAssistantDraft, type AssistantContext, type DraftEditIntent } from "./assistantActions";
import { AssistantError, type AssistantInventory } from "./assistantInventory";
type Row = Record<string, any>;

export async function readOwnAssistantDraft(context: AssistantContext, reference: unknown) {
  if (!canAssistantDraft(context.role)) throw new AssistantError("Your role cannot edit drafts.", 403);
  const ref = field(reference, "a draft reference", 40, true).toUpperCase();
  const result = await context.client.from("equipment_lists").select("*")
    .eq("reference", ref).eq("branch_id", context.branch).eq("created_by", context.userId).abortSignal(context.signal).maybeSingle();
  if (result.error) throw new AssistantError("The draft could not be loaded. Retry online.", 503);
  const list: Row = result.data;
  if (!list || list.created_by !== context.userId || list.branch_id !== context.branch || list.status !== "draft"
    || !["local_event", "dry_hire"].includes(list.list_type) || list.approved_at != null) {
    throw new AssistantError("Only your own Local Event or Dry Hire Draft in this branch can be edited.", 403);
  }
  const rows = await context.client.from("equipment_list_items").select("*").eq("list_id", list.id)
    .eq("branch_id", context.branch).order("draft_sort_order").order("id").limit(251).abortSignal(context.signal);
  if (rows.error) throw new AssistantError("The draft items could not be loaded.", 503);
  const items: Row[] = rows.data || [];
  if (items.length > 250) throw new AssistantError("This draft is too large for chat editing. Use its page.");
  if (items.some(row => row.list_id !== list.id || row.branch_id !== context.branch)) throw new AssistantError("Draft scope could not be verified.", 503);
  return { list, items };
}

export async function assistantDraftDetails(context: AssistantContext, reference: unknown) {
  const { list, items } = await readOwnAssistantDraft(context, reference);
  return { reference: list.reference, title: list.event_name || list.client_company, status: "draft", branch: context.branch,
    type: list.list_type, venue: list.venue, start: list.setup_date || list.pickup_date, end: list.dismantling_date || list.return_date,
    items: items.map(row => ({ name: row.display_name, quantity: row.requested_quantity,
      ref: row.metadata?.custom_item === true || row.metadata?.custom_item === "true" ? null
        : row.inventory_record_type === "unit" ? row.parent_record_id ? "item:" + row.parent_record_id : null
        : row.inventory_record_type + ":" + row.inventory_record_id })) };
}

export async function prepareAssistantDraftEdit(context: AssistantContext, input: Record<string, unknown>, inventory: AssistantInventory) {
  const { list, items } = await readOwnAssistantDraft(context, input.reference);
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 50) throw new AssistantError("Choose 1 to 50 equipment types to update.");
  const requests = input.items as Row[], seen = new Set<string>();
  for (const request of requests) {
    if (!request || typeof request.ref !== "string" || seen.has(request.ref) || !["pcs", "sqm"].includes(request.unit)
      || !Number.isFinite(request.quantity) || request.quantity < 0 || request.quantity > 100000) throw new AssistantError("Choose each equipment once with a valid target quantity.");
    seen.add(request.ref);
  }
  const start = list.setup_date || list.pickup_date, end = list.dismantling_date || list.return_date;
  const state = await inventory.read(start, end);
  const changes: DraftEditIntent["changes"] = [], previewLines: AssistantProposal["lines"] = [];
  const belongs = (row: Row, ref: string) => row.metadata?.custom_item !== true && row.metadata?.custom_item !== "true" &&
    (ref.startsWith("item:") ? row.inventory_record_type === "unit" && row.parent_record_id === ref.slice(5)
      : ref === row.inventory_record_type + ":" + row.inventory_record_id);
  for (const request of requests) {
    const existing = items.filter(row => belongs(row, request.ref));
    const previous = existing.reduce((n, row) => n + Number(row.requested_quantity), 0);
    const choice = state.choices.find(item => item.stock.ref === request.ref);
    if (!choice) throw new AssistantError("Equipment was not found in this branch. Search the exact inventory name.");
    if (request.quantity === 0) {
      if (!existing.length || request.unit !== "pcs") throw new AssistantError("Choose an existing equipment line to remove.");
      for (const row of existing) changes.push({ ...row, requested_quantity: 0 } as DraftEditIntent["changes"][number]);
      previewLines.push({ name: choice.stock.name, quantity: 0, previousQuantity: previous, unit: "pcs" });
      continue;
    }
    const prepared = await prepareAssistantDraft(context, { type: list.list_type, title: list.event_name || list.client_company,
      venue: list.venue, start, end, notes: null, items: [request] }, inventory);
    const shown = prepared.preview.lines[0];
    previewLines.push({ ...shown, previousQuantity: previous });
    if (choice.recordType === "item") {
      // Retain selected serials and their notes before assigning any new serials.
      if (existing.some(row => !choice.units.some(unit => unit.id === row.inventory_record_id && unit.available > 0 && unit.status === "available"))) {
        throw new AssistantError("A selected serial is no longer available. Review the draft before editing.", 409);
      }
      const keep = existing.slice(0, request.quantity);
      for (const row of keep) {
        if (!String(row.metadata?.photo_url || "").trim() && choice.metadata.photo_url) changes.push({ ...row,
          metadata: { ...row.metadata, photo_url: choice.metadata.photo_url } } as DraftEditIntent["changes"][number]);
      }
      const extra = choice.units.filter(unit => unit.available > 0 && unit.status === "available"
        && !existing.some(row => row.inventory_record_id === unit.id)).slice(0, request.quantity - keep.length);
      for (const row of existing.slice(request.quantity)) changes.push({ ...row, requested_quantity: 0 } as DraftEditIntent["changes"][number]);
      for (const unit of extra) changes.push({ ...prepared.intent.lines[0], id: randomUUID(), inventory_record_id: unit.id, serial_number: unit.serial });
    } else {
      if (existing.length > 1) throw new AssistantError("This equipment already has duplicate rows. Review it in Lists first.");
      const next = prepared.intent.lines[0];
      const needsPhoto = existing.length && !String(existing[0].metadata?.photo_url || "").trim() && Boolean(next.metadata.photo_url);
      if (!existing.length || existing[0].requested_quantity !== next.requested_quantity || needsPhoto) changes.push({ ...next, id: existing[0]?.id || next.id });
    }
  }
  if (!changes.length) throw new AssistantError("This draft already has the requested quantities. Nothing needs changing.");
  if (changes.length > 250) throw new AssistantError("Use fewer equipment changes in one preview.");
  const intent: DraftEditIntent = { version: 1, id: randomUUID(), userId: context.userId, branch: context.branch, expires: Date.now() + 20 * 60000,
    kind: "draft_edit", listId: list.id, reference: list.reference, expectedList: list, expectedItems: items, changes };
  return { intent, preview: { kind: "draft" as const, operation: "update" as const, title: list.reference + " · " + (list.event_name || list.client_company),
    details: ["Update this Draft only", "Keep other equipment, dates, notes and order unchanged."], lines: previewLines } };
}

export async function executeAssistantDraftEdit(context: AssistantContext, intent: DraftEditIntent) {
  const { list } = await readOwnAssistantDraft(context, intent.reference);
  if (list.id !== intent.listId) throw new AssistantError("The draft identity changed.", 409);
  const result = await context.client.rpc("hems_assistant_patch_draft", { p_list_id: intent.listId, p_sync_id: intent.id,
    p_expected_list: intent.expectedList, p_expected_items: intent.expectedItems, p_changes: intent.changes }).abortSignal(context.signal);
  if (result.error) throw new AssistantError(result.error.message || "Draft changes could not be saved.", result.error.code === "42501" ? 403 : 409);
  if (result.data?.list?.id !== intent.listId || result.data.list.branch_id !== context.branch || result.data.list.created_by !== context.userId
    || result.data.list.status !== "draft") throw new AssistantError("Could not verify the updated draft.", 503);
  return { kind: "draft" as const, id: intent.listId, title: list.reference, href: "/inventory/lists/" + intent.listId,
    message: list.reference + " updated. It remains a Draft." };
}
