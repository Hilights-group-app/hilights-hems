export type EquipmentListType =
  | "dry_hire"
  | "local_event"
  | "transfer_out"
  | "transfer_in"
  | "internal_use"
  | "maintenance";

export type EquipmentListStatus =
  | "draft"
  | "pending"
  | "active"
  | "partially_returned"
  | "closed"
  | "cancelled";

export type InventoryLocation = {
  id: string;
  code: string;
  name: string;
};

export type EquipmentList = {
  branch_id?: "dubai" | "ksa";
  branch_transfer_id?: string | null;
  peer_list_id?: string | null;
  id: string;
  reference: string;
  list_type: EquipmentListType;
  status: EquipmentListStatus;
  client_company: string | null;
  event_name: string | null;
  venue: string | null;
  purpose: string | null;
  assigned_to: string | null;
  from_location_name: string | null;
  destination_name: string | null;
  pickup_date: string | null;
  return_date: string | null;
  setup_date: string | null;
  dismantling_date: string | null;
  loading_date: string | null;
  receiving_date: string | null;
  repair_company: string | null;
  maintenance_sent_date: string | null;
  notes: string | null;
  created_by: string | null;
  created_by_name: string | null;
  shared_with?: string[] | null;
  calendar_event_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type EquipmentListItem = {
  id: string;
  list_id: string;
  inventory_record_type: "item" | "unit" | "matrix_model" | "matrix_row";
  inventory_record_id: string;
  parent_record_id: string | null;
  display_name: string;
  serial_number: string | null;
  block_name: string | null;
  requested_quantity: number;
  approved_quantity: number;
  returned_ok_quantity: number;
  returned_maintenance_quantity: number;
  missing_quantity?: number;
  metadata: Record<string, unknown> | null;
  draft_sort_order?: number | null;
  draft_category?: string | null;
  transfer_received_quantity?: number;
  transfer_received_at?: string | null;
  transfer_received_by?: string | null;
  created_at: string;
};

export const ACTIVE_EQUIPMENT_LIST_KEY = "hems:active-equipment-list-id:" + (() => {
  try { return typeof window !== "undefined" && window.localStorage.getItem("hems:inventory-branch:v1") === "ksa" ? "ksa" : "dubai"; }
  catch { return "dubai"; }
})();
export function canAppendDispatchedList(list: EquipmentList | null, manager: boolean) {
  return Boolean(manager && list && !list.branch_transfer_id && ["local_event", "dry_hire", "transfer_out"].includes(list.list_type)
    && (["active", "partially_returned"].includes(list.status)
      || (list.list_type === "transfer_out" && list.status === "closed")));
}
export const ACTIVE_EQUIPMENT_LIST_EVENT =
  "hems:active-equipment-list-change";
export const EQUIPMENT_LISTS_EVENT = "hems:equipment-lists-change";
export const EQUIPMENT_LIST_ITEMS_EVENT =
  "hems:equipment-list-items-change";

export const SHAREABLE_DRAFT_TYPES: EquipmentListType[] = [
  "dry_hire", "local_event", "transfer_out",
];

export function canShareEquipmentDraft(list: EquipmentList | null, userId: string | null) {
  return Boolean(list && userId && list.status === "draft"
    && list.created_by === userId && SHAREABLE_DRAFT_TYPES.includes(list.list_type));
}

export function isSharedEquipmentDraft(list: EquipmentList | null, userId: string | null) {
  return Boolean(list && userId && list.status === "draft"
    && SHAREABLE_DRAFT_TYPES.includes(list.list_type)
    && list.created_by !== userId && Array.isArray(list.shared_with)
    && list.shared_with.includes(userId));
}

export function canEditEquipmentDraft(
  list: EquipmentList | null,
  userId: string | null,
  manager: boolean,
) {
  if (!list || !userId || list.status !== "draft") return false;
  if (list.list_type === "internal_use") return manager;
  return list.created_by === userId || isSharedEquipmentDraft(list, userId);
}

// Selecting/editing a Transfer In is allowed; ordinary Dubai-stock pickers
// still use canAddToEquipmentList and direct incoming selections to KSA.
export function canEditWorkingEquipmentList(list: EquipmentList | null, userId: string | null, manager: boolean) {
  return Boolean(list && userId && (canAppendDispatchedList(list, manager) || (list.status === "pending" && manager)
    || canEditEquipmentDraft(list, userId, manager)));
}

export function canAddToEquipmentList(
  list: EquipmentList | null,
  userId: string | null,
  manager: boolean,
) {
  return Boolean(list && userId && list.list_type !== "transfer_in" && (canAppendDispatchedList(list, manager) || (list.status === "pending" && manager)
    || canEditEquipmentDraft(list, userId, manager)));
}

export const EQUIPMENT_LIST_TYPE_OPTIONS: Array<{
  value: EquipmentListType;
  label: string;
  shortLabel: string;
}> = [
  { value: "dry_hire", label: "Dry Hire", shortLabel: "DH" },
  { value: "local_event", label: "Local Event", shortLabel: "EV" },
  { value: "transfer_out", label: "Transfer Out", shortLabel: "TO" },
  { value: "transfer_in", label: "Transfer In", shortLabel: "TI" },
  { value: "internal_use", label: "Internal Use", shortLabel: "IU" },
  {
    value: "maintenance",
    label: "Send for Maintenance",
    shortLabel: "MR",
  },
];

export function equipmentListTypeLabel(type: EquipmentListType) {
  return (
    EQUIPMENT_LIST_TYPE_OPTIONS.find((option) => option.value === type)
      ?.label ?? type
  );
}

export function equipmentListStatusLabel(status: EquipmentListStatus) {
  if (status === "partially_returned") return "Partial Return";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function equipmentListSummary(list: EquipmentList) {
  if (list.list_type === "dry_hire") {
    return list.client_company || "Dry Hire";
  }

  if (list.list_type === "local_event") {
    return [list.event_name, list.venue].filter(Boolean).join(" · ") || "Event";
  }

  if (list.list_type === "transfer_out" || list.list_type === "transfer_in") {
    return [list.from_location_name, list.destination_name]
      .filter(Boolean)
      .join(" → ");
  }

  if (list.list_type === "maintenance") {
    return list.repair_company
      ? `At ${list.repair_company} for Repair`
      : "External Repair";
  }

  return [list.purpose, list.assigned_to].filter(Boolean).join(" · ") || "Internal Use";
}
