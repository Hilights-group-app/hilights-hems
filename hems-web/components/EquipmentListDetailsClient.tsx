"use client";
import { isListCable, listCableDisplayName } from "@/lib/listCableDisplay";

import { useDraftDescriptions, draftDescriptionKey } from "@/lib/useDraftDescriptions";
import { canAppendDispatchedList } from "@/lib/equipmentLists";
import { isOffline } from "@/lib/offline";
import { usePendingReservations } from "@/lib/usePendingReservations";
import { ReservationReadStatus } from "@/components/ReservedStockBadge";
import { availableAfterReservations } from "@/lib/pendingReservations";
import { isSerialAvailabilityError, readDispatchUnitIssues, type DispatchUnitIssue } from "@/lib/dispatchAvailability";

import { createBrowserId } from "@/lib/browserId";
import { draftGroupRank, moveDraftGroup } from "@/lib/draftItemOrder";
import { orderLightingGroups, sortByFixtureId } from "@/lib/equipmentListOrder";
import { listSection,orderListSections } from "@/lib/listSections";
import { useListSectionCatalog } from "@/lib/useListSectionCatalog";
import listRowsStyles from "./EquipmentListRows.module.css";

import {
  ArrowLeft,
  GripVertical,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Download,
  FilePlus2,
  Loader2,
  PackageCheck,
  Plus,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  canManageEquipmentLists,
  getUserDepartment,
  getUserId,
  getUserName,
  getUserRole,
} from "@/lib/authStore";
import { createClient } from "@/lib/supabase/client";
import {
  EQUIPMENT_LIST_ITEMS_EVENT,
  EQUIPMENT_LISTS_EVENT,
  ACTIVE_EQUIPMENT_LIST_EVENT,
  ACTIVE_EQUIPMENT_LIST_KEY,
  equipmentListStatusLabel,
  equipmentListSummary,
  equipmentListTypeLabel,
  canEditEquipmentDraft,
  canShareEquipmentDraft,
  isSharedEquipmentDraft,
  type EquipmentList,
  type EquipmentListItem,
  type EquipmentListStatus,
} from "@/lib/equipmentLists";
import EquipmentListUnitPicker from "@/components/EquipmentListUnitPicker";
import EquipmentDraftShareButton from "@/components/EquipmentDraftShareButton";
import CustomDraftItemInline from "@/components/CustomDraftItemInline";
import ActiveListQuantity from "@/components/ActiveListQuantity";
import ActiveListEquipmentTable from "@/components/ActiveListEquipmentTable";
import ShipmentFixtureReceipt from "@/components/ShipmentFixtureReceipt";
import ReceivedCorrectionAction from "@/components/ReceivedCorrectionAction";
import ReceivedCorrectionDialog from "@/components/ReceivedCorrectionDialog";
import MaintenanceReceiptDialog from "@/components/MaintenanceReceiptDialog";
import { maintenanceTestPayload } from "@/lib/maintenanceReceipt";
import MissingEquipmentDialog from "@/components/MissingEquipmentDialog";
import LocalEventHeaderEdit from "@/components/LocalEventHeaderEdit";
import DryHireHeaderEdit from "@/components/DryHireHeaderEdit";
import { canMarkMissing, missingCount, missingOutside } from "@/lib/missingEquipment";
import { buildSerialReceiptPayload, canBatchReceiveSerials, isBranchSerialReceipt, isLightingFixtureSerial, isOutstandingSerial, serialReceiptRpc } from "@/lib/serialBatchReceive";
import CompactListHeading from "@/components/CompactListHeading";
import headerStyles from "./EquipmentListHeader.module.css";
import { showActiveReturnQuantities } from "@/lib/listReturnQuantities";
import { activePdfTable, showActivePdfColumns, filterActiveListGroups, ACTIVE_LIST_FILTER_LABELS, type ActiveListFilter, type PdfMaintenanceReceipt } from "@/lib/activeListPdf";
import { prepareListPdfPhotos, type PhotoCatalogRow, type PhotoCatalogTable } from "@/lib/pdfItemPhotos";

type DetailedEquipmentList = EquipmentList & {
  submitted_by?: string | null;
  approved_by?: string | null;
  submitted_at?: string | null;
  approved_at?: string | null;
  closed_at?: string | null;
  cancelled_at?: string | null;
};

type ItemGroup = {
  flatCable?: boolean;
  key: string;
  displayName: string;
  blockName: string | null;
  items: EquipmentListItem[];
};

type RackContentRow = {
  id: string;
  item_id: string;
  cable_length: string;
  total_qty: number | null;
};

type ReviewPickerState = {
  item: {
    id: string;
    name: string;
    photo_url: string | null;
    fixture_type: string | null;
  };
  category: string;
  subcategory: string;
};

type ReturnDialogState = {
  item: EquipmentListItem;
  remaining: number;
};

type MaintenanceWorkflowRequest = {
  id: string;
  list_id: string;
  list_item_id: string;
  display_name: string;
  serial_number: string | null;
  quantity: number;
  received_quantity: number;
  tested_quantity: number;
  department: string;
  report_href: string | null;
  status: "sent" | "received" | "resolved";
};

type ListDetailsCache = {
  list: DetailedEquipmentList;
  items: EquipmentListItem[];
  savedAt: number;
};

const listDetailsCache = new Map<string, ListDetailsCache>();
const LIST_DETAILS_CACHE_PREFIX = "hems:list-details:v1";
const LIST_DETAILS_CACHE_MAX_AGE = 30 * 60 * 1000;
const HIDDEN_UNIT_GROUPS_PREFIX = "hems:equipment-list:hidden-unit-groups";
const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function listDetailsCacheKey(listId: string) {
  const userScope =
    getUserId() ||
    (getUserName() || "signed-in-user").trim().toLowerCase();
  return `${LIST_DETAILS_CACHE_PREFIX}:${encodeURIComponent(userScope)}:${listId}`;
}

function removeListDetailsStorage(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage can be unavailable in a private browser session.
  }
}

function readListDetailsCache(listId: string) {
  if (typeof window === "undefined") return null;

  const key = listDetailsCacheKey(listId);
  let cached = listDetailsCache.get(key) ?? null;

  if (!cached) {
    try {
      const raw = sessionStorage.getItem(key);
      cached = raw ? (JSON.parse(raw) as ListDetailsCache) : null;
      if (cached) listDetailsCache.set(key, cached);
    } catch {
      removeListDetailsStorage(key);
      cached = null;
    }
  }

  if (
    cached &&
    (cached.list?.id !== listId ||
      !Array.isArray(cached.items) ||
      Date.now() - Number(cached.savedAt || 0) > LIST_DETAILS_CACHE_MAX_AGE)
  ) {
    listDetailsCache.delete(key);
    removeListDetailsStorage(key);
    return null;
  }

  return cached;
}

function writeListDetailsCache(
  listId: string,
  list: DetailedEquipmentList,
  items: EquipmentListItem[],
) {
  if (typeof window === "undefined") return;

  const key = listDetailsCacheKey(listId);
  const cached: ListDetailsCache = {
    list,
    items,
    savedAt: Date.now(),
  };
  listDetailsCache.set(key, cached);

  try {
    sessionStorage.setItem(key, JSON.stringify(cached));
  } catch {
    // The in-memory cache still keeps browser back/forward navigation instant.
  }

  if (listDetailsCache.size > 20) {
    const oldestKey = listDetailsCache.keys().next().value;
    if (oldestKey) {
      listDetailsCache.delete(oldestKey);
      removeListDetailsStorage(oldestKey);
    }
  }
}

function clearListDetailsCache(listId: string) {
  if (typeof window === "undefined") return;
  const key = listDetailsCacheKey(listId);
  listDetailsCache.delete(key);
  removeListDetailsStorage(key);
}

const LIST_SELECT = `
  branch_id,
  branch_transfer_id,
  peer_list_id,
  id,
  reference,
  list_type,
  status,
  client_company,
  event_name,
  venue,
  purpose,
  assigned_to,
  from_location_name,
  destination_name,
  pickup_date,
  return_date,
  setup_date,
  dismantling_date,
  loading_date,
  receiving_date,
  repair_company,
  maintenance_sent_date,
  notes,
  created_by,
  created_by_name,
  shared_with,
  created_at,
  updated_at,
  submitted_by,
  approved_by,
  submitted_at,
  approved_at,
  closed_at,
  cancelled_at
`;

const LIST_ITEM_SELECT = `
  id,
  list_id,
  inventory_record_type,
  inventory_record_id,
  parent_record_id,
  display_name,
  serial_number,
  block_name,
  requested_quantity,
  approved_quantity,
  returned_ok_quantity,
  returned_maintenance_quantity,
  missing_quantity,
  metadata,
  draft_sort_order,
  draft_category,
  created_at
`;

function statusClass(status: EquipmentListStatus) {
  if (status === "draft") return "bg-gray-100 text-gray-700";
  if (status === "pending") return "bg-amber-100 text-amber-800";
  if (status === "active") return "bg-blue-100 text-blue-800";
  if (status === "partially_returned") return "bg-purple-100 text-purple-800";
  if (status === "closed") return "bg-green-100 text-green-800";
  return "bg-red-100 text-red-800";
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function metadataText(item: EquipmentListItem, key: string) {
  if (key === "category" && item.metadata?.custom_item === true && item.draft_category) return item.draft_category;
  const value = item.metadata?.[key];
  return typeof value === "string" ? value : "";
}

type EquipmentDisplayParts = {
  brand: string;
  model: string;
  primaryName: string;
  cabinetDetail: string;
};

function equipmentDisplayParts(
  item: EquipmentListItem,
  displayName: string,
): EquipmentDisplayParts {
  const cleanName = displayName.trim();
  const isGenericMatrix =
    item.inventory_record_type === "matrix_model" ||
    (item.inventory_record_type === "matrix_row" &&
      item.metadata?.matrix_source === "generic");
  const isLedCabinet =
    item.inventory_record_type === "matrix_row" && !isGenericMatrix;
  const displaySegments = isLedCabinet
    ? cleanName
        .split(/\s*·\s*/)
        .map((part) => part.trim())
        .filter(Boolean)
    : [cleanName];
  const primaryName = displaySegments[0] || cleanName;
  const cabinetModel = isLedCabinet
    ? metadataText(item, "cabinet_model").trim() || displaySegments[1] || ""
    : "";
  const cabinetSize = isLedCabinet
    ? metadataText(item, "cabinet_size").trim() || displaySegments[2] || ""
    : "";
  const cabinetDetail = [
    cabinetModel ? `Cabinet: ${cabinetModel}` : "",
    cabinetSize,
  ]
    .filter(Boolean)
    .join(" · ");

  if (isLedCabinet && !primaryName.includes(" - ")) {
    const firstSpace = primaryName.indexOf(" ");
    if (firstSpace > 0) {
      return {
        brand: primaryName.slice(0, firstSpace).trim(),
        model: primaryName.slice(firstSpace + 1).trim(),
        primaryName,
        cabinetDetail,
      };
    }
  }

  const genericMatrixItemType = metadataText(item, "item_type").trim();
  const isGenericMatrixUnit =
    isGenericMatrix &&
    genericMatrixItemType !== "cable" &&
    genericMatrixItemType !== "rack";

  if (isGenericMatrixUnit) {
    const [brand, ...modelParts] = primaryName.includes(" - ")
      ? primaryName
          .split(" - ")
          .map((part) => part.trim())
          .filter(Boolean)
      : primaryName.split(/\s+/).filter(Boolean);

    return {
      brand: brand || "",
      model: modelParts.join(primaryName.includes(" - ") ? " - " : " "),
      primaryName,
      cabinetDetail,
    };
  }

  if (
    item.inventory_record_type === "item" ||
    isGenericMatrix ||
    !primaryName.includes(" - ")
  ) {
    return {
      brand: "",
      model: primaryName,
      primaryName,
      cabinetDetail,
    };
  }

  const [brand, ...modelParts] = primaryName
    .split(" - ")
    .map((part) => part.trim())
    .filter(Boolean);

  return {
    brand: brand || "",
    model: modelParts.join(" - "),
    primaryName,
    cabinetDetail,
  };
}

function formatSquareMetres(value: number) {
  return `${Number(value.toFixed(3))} SQM`;
}

function formatUnitQuantity(value: number) {
  return String(value);
}

function unitLabel(item: EquipmentListItem) {
  if (item.inventory_record_type === "item") {
    return "Not in Inventory";
  }

  if (
    item.inventory_record_type === "matrix_model" ||
    (item.inventory_record_type === "matrix_row" &&
      item.metadata?.matrix_source === "generic")
  ) {
    const rowLabel = metadataText(item, "row_label");
    return rowLabel
      ? `${rowLabel} · ${formatUnitQuantity(item.requested_quantity)}`
      : formatUnitQuantity(item.requested_quantity);
  }

  if (item.inventory_record_type === "matrix_row") {
    const actualSquareMetres = Number(item.metadata?.actual_sqm);
    if (Number.isFinite(actualSquareMetres) && actualSquareMetres > 0) {
      return formatSquareMetres(actualSquareMetres);
    }
    return formatUnitQuantity(item.requested_quantity);
  }

  const unitNo = item.metadata?.unit_no;
  const hasUnitNo =
    typeof unitNo === "number" ||
    (typeof unitNo === "string" && unitNo.trim().length > 0);
  const idLabel =
    hasUnitNo
      ? String(unitNo).trim()
      : item.inventory_record_id.slice(0, 8).toUpperCase();
  const serial = item.serial_number?.trim();

  return serial
    ? `ID: ${idLabel} - Serial: ${serial}`
    : `ID: ${idLabel}`;
}

function pdfUnitLabel(item: EquipmentListItem) {
  return unitLabel(item)
    .replace(/^ID:\s*/, "ID ")
    .replace(/\s+-\s+Serial:\s*/, " / SN ");
}

function groupItems(items: EquipmentListItem[]) {
  const groups = new Map<string, ItemGroup>();

  for (const item of items) {
    const flatCable = isListCable(item);
    const isGenericMatrixChild =
      !flatCable &&
      item.inventory_record_type === "matrix_row" &&
      item.metadata?.matrix_source === "generic" &&
      Boolean(item.parent_record_id);
    const key =
      isGenericMatrixChild
        ? `matrix_parent:${item.parent_record_id}`
        : item.inventory_record_type === "matrix_row" ||
      item.inventory_record_type === "matrix_model" ||
      item.inventory_record_type === "item"
        ? `${item.inventory_record_type}:${item.inventory_record_id}`
        : item.parent_record_id
          ? `${item.inventory_record_type}:${item.parent_record_id}`
          : `${item.inventory_record_type}:${item.display_name}`;
    const current = groups.get(key);

    if (current) {
      current.items.push(item);
    } else {
      groups.set(key, {
        key,
        displayName: listCableDisplayName(item),
        flatCable,
        blockName: item.block_name,
        items: [item],
      });
    }
  }

  return Array.from(groups.values()).map(group => group.items.every(item => item.inventory_record_type === "unit")
    ? { ...group, items: sortByFixtureId(group.items) } : group);
}

function categoryLabel(value: string) {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return "Equipment";
  if (normalized.includes("lighting")) return "Lighting";
  if (
    normalized.includes("truss") ||
    normalized.includes("rigging") ||
    normalized.includes("hoist")
  ) {
    return "Rigging";
  }
  if (
    normalized.includes("video") ||
    normalized.includes("led") ||
    normalized.includes("projector")
  ) {
    return "Video";
  }

  return normalized
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function categoryRank(label: string) {
  const order = ["Lighting", "Video", "Rigging", "Audio", "Power", "Other"];
  const index = order.indexOf(label);
  return index === -1 ? order.length : index;
}

function scheduleRows(list: EquipmentList) {
  if (list.list_type === "dry_hire") {
    return [
      { label: "Pickup Date", value: formatDate(list.pickup_date) },
      { label: "Return Date", value: formatDate(list.return_date) },
    ];
  }

  if (list.list_type === "local_event") {
    return [
      { label: "Setup Date", value: formatDate(list.setup_date) },
      { label: "Dismantling Date", value: formatDate(list.dismantling_date) },
    ];
  }

  if (list.list_type === "transfer_out") {
    return [{ label: "Loading Date", value: formatDate(list.loading_date) }];
  }

  if (list.list_type === "transfer_in") {
    return [{ label: "Receiving Date", value: formatDate(list.receiving_date) }];
  }

  if (list.list_type === "maintenance") {
    return [
      { label: "Send Date", value: formatDate(list.maintenance_sent_date) },
    ];
  }

  return [];
}

type PdfLogo = {
  dataUrl: string;
  width: number;
  height: number;
};

type PdfItemPhoto = PdfLogo;

const PDF_PHOTO_COLUMNS: Record<PhotoCatalogTable, string> = {
  items: "id,photo_url",
  matrix_models: "id,photo_data",
  matrix_rows: "id,item_id,model_id,photo_data",
  units: "id,item_id",
};

async function loadPdfLogo(): Promise<PdfLogo | null> {
  try {
    const response = await fetch("/logo.png", { cache: "force-cache" });
    if (!response.ok) return null;

    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Failed to read the logo."));
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(blob);
    });

    const dimensions = await new Promise<{ width: number; height: number }>(
      (resolve, reject) => {
        const image = new Image();
        image.onerror = () => reject(new Error("Failed to load the logo."));
        image.onload = () =>
          resolve({
            width: image.naturalWidth || image.width,
            height: image.naturalHeight || image.height,
          });
        image.src = dataUrl;
      },
    );

    return { dataUrl, ...dimensions };
  } catch (error) {
    console.warn("PDF logo could not be loaded", error);
    return null;
  }
}

async function loadPdfItemPhoto(source: string, fresh = false, serverPhoto?: {
  listId: string; lineId: string; imageUrl: string;
}): Promise<PdfItemPhoto | null> {
  if (!source.trim()) return null;
  const controller = new AbortController();
  const requestTimer = window.setTimeout(() => controller.abort(), serverPhoto ? 22000 : 12000);

  try {
    let sourceDataUrl = source;

    if (serverPhoto || !source.startsWith("data:image/")) {
      const response = serverPhoto
        ? await fetch("/api/equipment-list-pdf-photo", {
          method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(serverPhoto), signal: controller.signal,
        })
        : await fetch(source, { cache: fresh ? "no-store" : "force-cache", signal: controller.signal });
      if (!response.ok) {
        if (serverPhoto) {
          const detail = await response.json().catch(() => null);
          console.warn("PDF photo download failed", {
            lineId: serverPhoto.lineId, status: response.status,
            error: typeof detail?.error === "string" ? detail.error : "Photo unavailable",
          });
        }
        return null;
      }

      const blob = await response.blob();
      sourceDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        const cancel = () => reader.abort();
        const cleanup = () => controller.signal.removeEventListener("abort", cancel);
        if (controller.signal.aborted) { reject(new Error("Photo request timed out.")); return; }
        controller.signal.addEventListener("abort", cancel, { once: true });
        reader.onerror = () => { cleanup(); reject(new Error("Failed to read item photo.")); };
        reader.onabort = () => { cleanup(); reject(new Error("Photo request cancelled.")); };
        reader.onload = () => { cleanup(); resolve(String(reader.result || "")); };
        reader.readAsDataURL(blob);
      });
    }

    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const nextImage = new Image();
      const imageTimer = window.setTimeout(() => {
        nextImage.onload = null; nextImage.onerror = null; nextImage.removeAttribute("src");
        reject(new Error("Photo decoding timed out."));
      }, 8000);
      nextImage.onerror = () => { window.clearTimeout(imageTimer); reject(new Error("Failed to load item photo.")); };
      nextImage.onload = () => { window.clearTimeout(imageTimer); resolve(nextImage); };
      nextImage.src = sourceDataUrl;
    });

    const originalWidth = image.naturalWidth || image.width;
    const originalHeight = image.naturalHeight || image.height;
    if (!originalWidth || !originalHeight) return null;

    const maxSide = 240;
    const scale = Math.min(1, maxSide / Math.max(originalWidth, originalHeight));
    const width = Math.max(1, Math.round(originalWidth * scale));
    const height = Math.max(1, Math.round(originalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) return null;

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    return {
      dataUrl: canvas.toDataURL("image/jpeg", 0.82),
      width,
      height,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(requestTimer);
  }
}

function pdfHeading(list: EquipmentList) {
  if (list.list_type === "transfer_out") {
    return [list.from_location_name?.trim(), list.destination_name?.trim()]
      .filter(Boolean).join(" to ") || "Equipment Transfer";
  }
  if (list.list_type === "local_event") {
    return list.event_name?.trim() || "Event";
  }
  return equipmentListTypeLabel(list.list_type);
}

function pdfFileName(list: EquipmentList) {
  const type = list.list_type === "local_event"
    ? ""
    : equipmentListTypeLabel(list.list_type).trim();
  const summary = equipmentListSummary(list).trim();
  const parts = [
    type,
    summary && summary.toLowerCase() !== type.toLowerCase() ? summary : "",
    list.reference,
  ].filter(Boolean);

  const safeName = parts
    .join(" ")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  return `${safeName || list.reference}.pdf`;
}

function displayedStatusLabel(list: EquipmentList) {
  if (list.branch_transfer_id && list.list_type === "transfer_out") return list.status === "closed" ? "Received at destination" : "In Transit";
  if (list.list_type === "transfer_out" && list.status === "closed") return "Delivery note";
  if (list.list_type === "transfer_in") {
    if (list.status === "active") return "Incoming";
    if (list.status === "partially_returned") return "Partly received";
    if (list.status === "closed") return `Received in ${list.branch_id === "ksa" ? "KSA" : "Dubai"}`;
  }
  if (list.list_type === "internal_use") return "Internal Use";
  return equipmentListStatusLabel(list.status);
}

export default function EquipmentListDetailsClient({
  listId,
}: {
  listId: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const reservations = usePendingReservations(listId);
  const router = useRouter();
  const [isManager, setIsManager] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentRole, setCurrentRole] = useState("");
  const [currentDepartment, setCurrentDepartment] = useState("");
  const [list, setList] = useState<DetailedEquipmentList | null>(null);
  const [items, setItems] = useState<EquipmentListItem[]>([]);
  const draftDescriptions = useDraftDescriptions(items);
  const [dragGroupKey, setDragGroupKey] = useState<string | null>(null);
  const [draftDrop, setDraftDrop] = useState<{ key: string; position: "before" | "after" } | null>(null);
  const [draftCategoryDrop, setDraftCategoryDrop] = useState<string | null>(null);
  const [savingDraftOrder, setSavingDraftOrder] = useState(false);
  const draftOrderBusy = useRef(false);
  const draftOrderVersion = useRef(0);
  useEffect(() => {
    draftOrderVersion.current++;
    draftOrderBusy.current = false;
    setSavingDraftOrder(false);
    setDragGroupKey(null);
    setDraftDrop(null);
    setDraftCategoryDrop(null);
  }, [listId]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [cancellingList,setCancellingList] = useState(false);
  const cancelBusy = useRef(false);
  const cancelListScope = useRef(listId);
  cancelListScope.current=listId;
  const [returningItemId, setReturningItemId] = useState<string | null>(null);
  const [bulkReceiving,setBulkReceiving] = useState(false);
  const bulkReceiveBusy = useRef(false);
  const bulkReceiveRequest = useRef<AbortController|null>(null);
  const bulkReceiptScope = useRef(0);
  useEffect(()=>{
    bulkReceiptScope.current++;setBulkReceiving(false);bulkReceiveBusy.current=false;
    return()=>{bulkReceiptScope.current++;bulkReceiveRequest.current?.abort();bulkReceiveRequest.current=null;bulkReceiveBusy.current=false;};
  },[listId,currentUserId]);
  const [returnDialog, setReturnDialog] = useState<ReturnDialogState | null>(
    null,
  );
  const [correctionItem, setCorrectionItem] = useState<EquipmentListItem | null>(null);
  const [missingItems, setMissingItems] = useState<EquipmentListItem[] | null>(null);
  useEffect(()=>setMissingItems(null),[listId]);
  const [returnOkQuantity, setReturnOkQuantity] = useState(0);
  const [returnToMaintenance, setReturnToMaintenance] = useState(false);
  const [syncingTransfer, setSyncingTransfer] = useState(false);
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);
  const [reviewPicker, setReviewPicker] = useState<ReviewPickerState | null>(
    null,
  );
  const [error, setError] = useState("");
  const [dispatchIssues, setDispatchIssues] = useState<DispatchUnitIssue[]>([]);
  const dispatchContext = useRef({ listId, owner: getUserId() });
  dispatchContext.current = { listId, owner: getUserId() };
  useEffect(() => { setDispatchIssues([]); }, [listId, items]);
  useEffect(() => {
    dispatchContext.current = { listId, owner: getUserId() };
    setApproving(false);
    return () => { dispatchContext.current = { listId: "", owner: null }; };
  }, [listId]);
  const [quantityError, setQuantityError] = useState<{
    itemId: string;
    message: string;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [deletingList, setDeletingList] = useState(false);
  const [pdfAction, setPdfAction] = useState<"download" | "share" | null>(
    null,
  );
  const [pdfPhotoWarnings, setPdfPhotoWarnings] = useState<string[]>([]);
  const [activeListFilter,setActiveListFilter] = useState<ActiveListFilter>("all");
  useEffect(()=>{setActiveListFilter("all");},[listId]);
  useEffect(() => { setPdfPhotoWarnings([]); }, [listId]);
  const [customItemOpen, setCustomItemOpen] = useState(false);
  const customEditVersion = useRef(0);
  const pendingCustomEditCount = useRef(0);
  const [pendingCustomEdits, setPendingCustomEdits] = useState(0);
  useEffect(() => {
    customEditVersion.current++;
    pendingCustomEditCount.current = 0;
    setPendingCustomEdits(0);
  }, [listId]);
  const [addingCustomItem, setAddingCustomItem] = useState(false);
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);
  const [quantityInputVersion, setQuantityInputVersion] = useState(0);
  const [hiddenUnitGroups, setHiddenUnitGroups] = useState<string[]>([]);
  const [rackRowsByModel, setRackRowsByModel] = useState<
    Record<string, RackContentRow[]>
  >({});
  const [rackRowsLoading, setRackRowsLoading] = useState(false);
  const [maintenanceRequests, setMaintenanceRequests] = useState<
    MaintenanceWorkflowRequest[]
  >([]);
  const [maintenanceActionId, setMaintenanceActionId] = useState<string | null>(
    null,
  );
  const [maintenanceReceipt,setMaintenanceReceipt]=useState<MaintenanceWorkflowRequest|null>(null);
  useEffect(()=>{setMaintenanceReceipt(null);},[listId,currentUserId]);
  const listReadVersion = useRef(0);

  useEffect(() => {
    setQuantityError(null);
  }, [listId]);

  useClientLayoutEffect(() => {
    try {
      const saved = localStorage.getItem(
        `${HIDDEN_UNIT_GROUPS_PREFIX}:${listId}`,
      );
      const parsed = saved ? JSON.parse(saved) : [];
      setHiddenUnitGroups(
        Array.isArray(parsed)
          ? parsed.filter((value): value is string => typeof value === "string")
          : [],
      );
    } catch {
      setHiddenUnitGroups([]);
    }
  }, [listId]);

  useClientLayoutEffect(() => {
    const cached = readListDetailsCache(listId);

    if (cached) {
      setList(cached.list);
      setItems(cached.items);
      setLoading(false);
      return;
    }

    setList(null);
    setItems([]);
    setLoading(true);
  }, [listId]);

  useEffect(() => {
    setIsManager(canManageEquipmentLists());
    setCurrentUserId(getUserId());
    setCurrentRole(getUserRole() || "");
    setCurrentDepartment((getUserDepartment() || "").trim().toLowerCase());

    let cancelled = false;

    async function loadManagerAccess() {
      const [managerResult, accessResult] = await Promise.all([
        supabase.rpc("is_equipment_list_manager"),
        supabase.rpc("hems_maintenance_user_access"),
      ]);
      if (!cancelled && !accessResult.error && accessResult.data) {
        setCurrentRole(accessResult.data.role || "");
        setCurrentDepartment(accessResult.data.department || "");
      }

      if (cancelled) return;

      if (managerResult.error) {
        console.error(
          "equipment list manager access error",
          managerResult.error,
        );
        return;
      }

      setIsManager(managerResult.data === true);
    }

    void loadManagerAccess();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const version = ++listReadVersion.current;
      const cached = readListDetailsCache(listId);

      if (cached) {
        setList(cached.list);
        setItems(cached.items);
        setLoading(false);
      } else {
        setLoading(true);
      }

      setError("");

      const [listResult, itemsResult] = await Promise.all([
        supabase
          .from("equipment_lists")
          .select(LIST_SELECT)
          .eq("id", listId)
          .maybeSingle(),
        supabase
          .from("equipment_list_items")
          .select(LIST_ITEM_SELECT)
          .eq("list_id", listId)
          .order("created_at", { ascending: true }),
      ]);

      if (cancelled || version !== listReadVersion.current) return;

      if (listResult.error || !listResult.data) {
        console.error("equipment list details load error", listResult.error);

        if (cached && listResult.error) {
          setError("The latest list changes could not be refreshed.");
          setLoading(false);
          return;
        }

        clearListDetailsCache(listId);
        setList(null);
        setItems([]);
        setError("Equipment list not found or access has been removed.");
        setLoading(false);
        return;
      }

      const nextList = listResult.data as DetailedEquipmentList;
      let nextItems: EquipmentListItem[];

      if (itemsResult.error) {
        console.error("equipment list items load error", itemsResult.error);
        setError("The list opened, but its equipment could not be loaded.");
        nextItems = cached?.items ?? [];
      } else {
        nextItems = (itemsResult.data ?? []) as EquipmentListItem[];
      }

      setList(nextList);
      setItems(nextItems);
      writeListDetailsCache(listId, nextList, nextItems);
      setLoading(false);
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [listId, supabase]);

  async function refreshMaintenanceRequests() {
    if (list?.list_type !== "maintenance") {
      setMaintenanceRequests([]);
      return false;
    }

    const owner=getUserId(),targetList=list.id;

    const { data, error: requestsError } = await supabase
      .from("maintenance_requests")
      .select(
        "id,list_id,list_item_id,display_name,serial_number,quantity,received_quantity,tested_quantity,department,report_href,status",
      )
      .eq("list_id", list.id)
      .eq("source_type", "maintenance")
      .order("created_at", { ascending: true });

    if(owner!==getUserId()||dispatchContext.current.listId!==targetList)return false;

    if (requestsError) {
      console.error("load maintenance workflow requests error", requestsError);
      setError(
        "The repair workflow could not be loaded. Check the maintenance access SQL update.",
      );
      return false;
    }

    setMaintenanceRequests(
      (data ?? []) as MaintenanceWorkflowRequest[],
    );
    return true;
  }

  useEffect(() => {
    if (!list || list.list_type !== "maintenance") {
      setMaintenanceRequests([]);
      return;
    }

    void refreshMaintenanceRequests();
    // The list ID and status are sufficient; refresh actions call this directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list?.id, list?.list_type, list?.status]);

  useEffect(() => {
    let cancelled = false;
    const rackModelIds = Array.from(
      new Set(
        items
          .filter(
            (item) =>
              item.inventory_record_type === "matrix_model" &&
              metadataText(item, "item_type") === "rack",
          )
          .map((item) => item.inventory_record_id),
      ),
    );

    if (rackModelIds.length === 0) {
      setRackRowsByModel({});
      setRackRowsLoading(false);
      return () => {
        cancelled = true;
      };
    }

    async function loadRackRows() {
      setRackRowsLoading(true);

      const { data, error: rackRowsError } = await supabase
        .from("matrix_rows")
        .select("id,item_id,cable_length,total_qty")
        .in("item_id", rackModelIds);

      if (cancelled) return;

      if (rackRowsError) {
        console.error("load rack contents error", rackRowsError);
        setRackRowsByModel({});
        setRackRowsLoading(false);
        return;
      }

      const grouped: Record<string, RackContentRow[]> = {};
      for (const row of (data ?? []) as RackContentRow[]) {
        if (!grouped[row.item_id]) grouped[row.item_id] = [];
        grouped[row.item_id].push(row);
      }

      for (const modelId of Object.keys(grouped)) {
        grouped[modelId].sort((left, right) =>
          left.cable_length.localeCompare(right.cable_length, undefined, {
            numeric: true,
            sensitivity: "base",
          }),
        );
      }

      setRackRowsByModel(grouped);
      setRackRowsLoading(false);
    }

    void loadRackRows();

    return () => {
      cancelled = true;
    };
  }, [items, supabase]);

  useEffect(() => {
    if (!loading && list && list.id === listId) {
      writeListDetailsCache(listId, list, items);
    }
  }, [items, list, listId, loading]);

  const sectionCatalog=useListSectionCatalog();
  const groups = useMemo(() => groupItems(items), [items]);
  const sortedGroups = useMemo(
    () =>
      orderListSections(orderLightingGroups([...groups].sort((left, right) => {
        const leftRank = draftGroupRank(left.items);
        const rightRank = draftGroupRank(right.items);
        if (leftRank !== rightRank) return leftRank < rightRank ? -1 : 1;
        const leftCategory = categoryLabel(
          metadataText(left.items[0], "category"),
        );
        const rightCategory = categoryLabel(
          metadataText(right.items[0], "category"),
        );
        const categoryOrder =
          categoryRank(leftCategory) - categoryRank(rightCategory) ||
          leftCategory.localeCompare(rightCategory);
        if (categoryOrder !== 0) return categoryOrder;
        if (left.flatCable && right.flatCable) {
          return left.displayName.localeCompare(right.displayName, undefined, { numeric: true });
        }
        return left.displayName.localeCompare(right.displayName);
      }))),
    [groups],
  );
  const visibleGroups = useMemo(()=>list
    ? filterActiveListGroups(list,sortedGroups,activeListFilter,maintenanceRequests) : sortedGroups,
    [list,sortedGroups,activeListFilter,maintenanceRequests]);
  const visibleActiveLineIds = new Set(visibleGroups.flatMap(group=>group.items.map(item=>item.id)));
  const requestedQuantity = useMemo(
    () =>
      items.reduce(
        (total, item) => total + (item.requested_quantity || 0),
        0,
      ),
    [items],
  );
  const hiddenUnitGroupKeys = useMemo(
    () => new Set(hiddenUnitGroups),
    [hiddenUnitGroups],
  );

  function toggleUnitGroupVisibility(groupKey: string) {
    setHiddenUnitGroups((current) => {
      const next = current.includes(groupKey)
        ? current.filter((key) => key !== groupKey)
        : [...current, groupKey];

      try {
        localStorage.setItem(
          `${HIDDEN_UNIT_GROUPS_PREFIX}:${listId}`,
          JSON.stringify(next),
        );
      } catch {
        // The per-item switch still works for this page session.
      }

      return next;
    });
  }

  const isDraft = list?.status === "draft";
  const isInternalUse = list?.list_type === "internal_use";
  const isMaintenanceList = list?.list_type === "maintenance";
  const isOwner = Boolean(
    list && currentUserId && list.created_by === currentUserId,
  );
  const projectReadOnly = currentRole === "project_manager";
  const canDeleteDraft = Boolean(!projectReadOnly && isDraft && (isInternalUse ? isManager : isOwner));
  const canEditDraft = !projectReadOnly && canEditEquipmentDraft(list, currentUserId, isManager);
  const canShareDraft = !projectReadOnly && canShareEquipmentDraft(list, currentUserId);
  const sharedDraft = isSharedEquipmentDraft(list, currentUserId);
  const canSubmitDraft = Boolean(canEditDraft && !isInternalUse && isOwner);
  const canReview = Boolean(
    isManager && !isInternalUse && list?.status === "pending",
  );
  const canReceiveReturns = Boolean(
    isManager &&
      !isMaintenanceList && list?.list_type !== "transfer_out" &&
      (list?.status === "active" || list?.status === "partially_returned"),
  );
  const canReceiveMaintenance = Boolean(
    isManager && isMaintenanceList && list?.status === "active",
  );
  const canChangeItems = Boolean(!savingDraftOrder && (canEditDraft || canReview));

  const canReorderDraft = Boolean(!projectReadOnly && !isMaintenanceList && ((isDraft && canEditDraft) || (list?.status === "pending" && (isOwner || isManager))) && !savingDraftOrder && !pendingCustomEdits && !submitting);

  function clearDraftDrag() {
    setDragGroupKey(null);
    setDraftDrop(null);
    setDraftCategoryDrop(null);
  }

  async function saveDraftGroupOrder(targetKey: string, position: "before" | "after", targetCategory?: string) {
    if (!canReorderDraft || !dragGroupKey || draftOrderBusy.current ||
        !window.matchMedia("(min-width: 640px)").matches) return;
    const source = sortedGroups.find((group) => group.key === dragGroupKey);
    const customMove = Boolean(isDraft && targetCategory && source?.items.every((item) => item.metadata?.custom_item === true));
    const category = targetCategory === "equipment" ? "other" : targetCategory;
    const categoryChanged = customMove && source && metadataText(source.items[0], "category").toLowerCase() !== category;
    const next = orderListSections(orderLightingGroups(moveDraftGroup(sortedGroups, dragGroupKey, targetKey, position), true));
    clearDraftDrag();
    if (!categoryChanged && (next === sortedGroups || next.every((group, i) => group.key === sortedGroups[i].key))) return;
    const version = ++draftOrderVersion.current;
    draftOrderBusy.current = true;
    listReadVersion.current++; // Ignore refreshes started before this reorder.
    setSavingDraftOrder(true);
    setError("");
    setMessage("");
    try {
      const { data, error: orderError } = await supabase.rpc("hems_reorder_draft_items", {
        p_list_id: listId,
        p_item_ids: next.flatMap((group) => group.items.map((item) => item.id)),
        ...(customMove && source ? { p_custom_item_ids: source.items.map((item) => item.id), p_category: category } : {}),
      });
      if (version !== draftOrderVersion.current) return;
      if (orderError) throw orderError;
      if (!Array.isArray(data) || data.length !== items.length) throw new Error("Unexpected order response. Refresh the list and try again.");
      listReadVersion.current++;
      setItems((data ?? []) as EquipmentListItem[]);
      setMessage(categoryChanged ? "Custom item category and order saved." : "Equipment order saved.");
    } catch (orderError: any) {
      if (version !== draftOrderVersion.current) return;
      setError(orderError?.message || "The equipment order could not be saved.");
    } finally {
      if (version === draftOrderVersion.current) {
        draftOrderBusy.current = false;
        setSavingDraftOrder(false);
        void refreshListAndItems().catch(() => {});
      }
    }
  }

  const draggingCustomItem = Boolean(dragGroupKey && sortedGroups.find((group) => group.key === dragGroupKey)
    ?.items.every((item) => item.metadata?.custom_item === true));

  function dropCustomCategory(category: string) {
    const candidates = sortedGroups.filter((group) => group.key !== dragGroupKey);
    const categoryGroups = candidates.filter((group) =>
      categoryLabel(metadataText(group.items[0], "category")).toLowerCase() === category);
    const target = categoryGroups[categoryGroups.length - 1] || candidates[candidates.length - 1];
    void saveDraftGroupOrder(target?.key || dragGroupKey || "", "after", category);
  }

  function canTestMaintenance(request: MaintenanceWorkflowRequest) {
    return Boolean(
      isMaintenanceList &&
        list?.status === "active" &&
        (currentRole === "admin" || currentRole === "technical_director" ||
          (currentRole === "head" &&
            currentDepartment.trim().toLowerCase() === (request.department || "").trim().toLowerCase())),
    );
  }

  async function refreshItems() {
    if (!list) return;

    const { data, error: itemsError } = await supabase
      .from("equipment_list_items")
      .select(LIST_ITEM_SELECT)
      .eq("list_id", list.id)
      .order("created_at", { ascending: true });

    if (itemsError) {
      console.error("refresh equipment list items error", itemsError);
      setError("The equipment list could not be refreshed.");
      return;
    }

    setItems((data ?? []) as EquipmentListItem[]);
  }

  async function refreshListAndItems(isCancelled: () => boolean = () => false) {
    const version = ++listReadVersion.current;
    const [listResult, itemsResult] = await Promise.all([
      supabase
        .from("equipment_lists")
        .select(LIST_SELECT)
        .eq("id", listId)
        .maybeSingle(),
      supabase
        .from("equipment_list_items")
        .select(LIST_ITEM_SELECT)
        .eq("list_id", listId)
        .order("created_at", { ascending: true }),
    ]);

    if (isCancelled() || version !== listReadVersion.current || draftOrderBusy.current) return;
    if (!listResult.error && !listResult.data) {
      clearListDetailsCache(listId);
      setList(null);
      setItems([]);
      setLoading(false);
      throw new Error("This list is no longer shared with you or is no longer available.");
    }
    if (listResult.error) throw listResult.error;

    if (itemsResult.error) throw itemsResult.error;

    const nextList = listResult.data as DetailedEquipmentList;
    const nextItems = (itemsResult.data ?? []) as EquipmentListItem[];
    setList(nextList);
    setItems(nextItems);
    writeListDetailsCache(listId, nextList, nextItems);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshing = false;
    let refreshAgain = false;
    async function refresh() {
      if (cancelled) return;
      if (refreshing) { refreshAgain = true; return; }
      refreshing = true;
      try {
        await refreshListAndItems(() => cancelled);
      } catch (refreshError: any) {
        if (!cancelled) setError(refreshError?.message || "Could not refresh the shared draft.");
      } finally {
        refreshing = false;
        if (refreshAgain && !cancelled) { refreshAgain = false; schedule(); }
      }
    }
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 120);
    }
    window.addEventListener("hems:branch-refresh", schedule);
    const channel = supabase.channel(`draft-details:${listId}:${createBrowserId()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "equipment_lists", filter: `id=eq.${listId}` }, schedule)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "equipment_list_items", filter: `list_id=eq.${listId}` }, schedule)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "equipment_list_items", filter: `list_id=eq.${listId}` }, schedule)
      // DELETE events cannot be filtered by list_id with the default replica identity.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "equipment_list_items" }, schedule)
      .subscribe();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("hems:branch-refresh", schedule);
      void supabase.removeChannel(channel);
    };
    // Realtime keeps collaborative edits current without refreshing on tab focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listId, supabase]);

  function remainingQuantity(item: EquipmentListItem) {
    return missingOutside(item);
  }

  async function receiveReturn(
    item: EquipmentListItem,
    okQuantity: number,
    toMaintenance = false,
  ) {
    if (!list || !canReceiveReturns || returningItemId) return;

    const ok = Math.max(0, Math.floor(Number(okQuantity) || 0));
    const total = ok;
    const remaining = remainingQuantity(item);

    if (total < 1) {
      setError("Enter at least one returned item.");
      return;
    }

    if (total > remaining) {
      setError(`Only ${remaining} item${remaining === 1 ? "" : "s"} remain outside.`);
      return;
    }

    const confirmed = window.confirm(
      `Receive ${item.display_name}: ${ok} item${ok === 1 ? "" : "s"}? Inventory will update immediately.`,
    );
    if (!confirmed) return;

    setReturningItemId(item.id);
    setError("");
    setMessage("");

    try {
      const { error: returnError } = await supabase.rpc(
        list.list_type === "transfer_in" ? "hems_receive_transfer_in_item" : "return_equipment_list_item",
        {
          p_list_item_id: item.id,
          p_return_ok_quantity: toMaintenance && list.list_type === "transfer_in" ? 0 : ok,
          p_return_maintenance_quantity: toMaintenance && list.list_type === "transfer_in" ? ok : 0,
        },
      );

      if (returnError) throw returnError;

      await refreshListAndItems();
      setReturnDialog(null);
      setReturnOkQuantity(0);
      setMessage(toMaintenance ? "Received in Dubai and moved to Maintenance." : "Return received. The equipment is Available again.");

      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LISTS_EVENT, {
          detail: { listId: list.id, action: "returned" },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
          detail: { listId: list.id },
        }),
      );
    } catch (returnError: any) {
      console.error("receive equipment return error", returnError);
      setError(returnError?.message || "The return could not be saved.");
    } finally {
      setReturningItemId(null);
    }
  }

  async function receiveMaintenanceItem(request: MaintenanceWorkflowRequest) {
    if(!canReceiveMaintenance||maintenanceActionId||maintenanceReceipt||request.quantity<=request.received_quantity
      ||!['sent','received'].includes(request.status))return;
    setError("");setMessage("");setMaintenanceReceipt(request);
  }

  async function testMaintenanceItem(request: MaintenanceWorkflowRequest) {
    if (!canTestMaintenance(request) || maintenanceActionId || maintenanceReceipt) return;

    const testable = Math.max(
      0,
      (Number(request.received_quantity) || 0) -
        (Number(request.tested_quantity) || 0),
    );
    if (testable === 0) return;

    const confirmed = window.confirm(
      `Confirm ${request.display_name} passed testing? ${testable} unit${testable === 1 ? "" : "s"} will become Available.`,
    );
    if (!confirmed) return;

    setMaintenanceActionId(request.id);
    setError("");
    setMessage("");

    try {
      const { error: testError } = await supabase.rpc(
        "hems_test_received_maintenance",
        maintenanceTestPayload(request),
      );
      if (testError) throw testError;

      await Promise.all([
        refreshListAndItems(),
        refreshMaintenanceRequests(),
      ]);
      setMessage(
        "Received batch tested and returned to Available. The list closes after every item is received and tested.",
      );
      window.dispatchEvent(new CustomEvent("hems:maintenance-requests-change"));
      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LISTS_EVENT, {
          detail: { listId: list?.id, action: "maintenance-tested" },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
          detail: { listId: list?.id },
        }),
      );
    } catch (testError: any) {
      console.error("test maintenance item error", testError);
      setError(testError?.message || "The test result could not be saved.");
    } finally {
      setMaintenanceActionId(null);
    }
  }

  function openQuantityReturn(item: EquipmentListItem) {
    setReturnToMaintenance(false);
    const remaining = remainingQuantity(item);
    if (remaining < 1) return;

    setReturnDialog({ item, remaining });
    setReturnOkQuantity(remaining);
    setError("");
  }

  async function refreshAfterReceiptCorrection(saved: boolean) {
    const owner = getUserId();
    const samePage = () => dispatchContext.current.listId === listId && getUserId() === owner;
    setCorrectionItem(null);
    setError("");
    if (saved) setMessage("Received corrected. Sent quantity is unchanged; Out and Available stock have been updated.");
    try {
      await refreshListAndItems(() => !samePage());
    } catch {
      if (samePage()) setError(saved
        ? "The correction was saved, but the list could not refresh. Reopen the list before making another change."
        : "Could not refresh the list. Reopen it before trying the correction again.");
    }
  }

  async function refreshAfterMissing(saved: boolean) {
    const owner=getUserId(),samePage=()=>dispatchContext.current.listId===listId&&getUserId()===owner;
    setMissingItems(null);setError("");
    if(saved)setMessage("Missing recorded. Equipment stays unavailable. View all events in Missing Equipment.");
    try{await refreshListAndItems(()=>!samePage());}catch{if(samePage())setError("Reopen this list to check the latest Missing / Received totals before another change.");}
  }

  async function refreshAfterEventHeader(saved: boolean,fields?:Partial<Pick<EquipmentList,"event_name"|"venue"|"client_company"|"pickup_date"|"return_date"|"setup_date"|"dismantling_date">>) {
    const owner=getUserId(),samePage=()=>dispatchContext.current.listId===listId&&getUserId()===owner;
    setError("");
    if(fields){listReadVersion.current++;setList(current=>current&&current.id===listId?{...current,...fields}:current);}
    if(saved)setMessage(list?.list_type==="dry_hire"?"Dry Hire name and dates updated.":"Event details updated.");
    try{await refreshListAndItems(()=>!samePage());}catch{if(samePage())setError(saved?"Details saved, but the page could not refresh. Reopen the list.":"Could not refresh list details. Reopen the list.");}
  }

  async function receiveSerialBatch(selected: EquipmentListItem[]): Promise<boolean> {
    if(bulkReceiveBusy.current||returningItemId)return false;
    const owner=getUserId();
    if(!list||!owner||currentUserId!==owner||!canReceiveReturns||!canBatchReceiveSerials(list,canManageEquipmentLists()))
      throw new Error("Your access or list status changed. Refresh before receiving.");
    if(isOffline())throw new Error("The app is offline. Connect before receiving serial units.");
    const payload=buildSerialReceiptPayload(list.id,selected);
    const shipment=isBranchSerialReceipt(list);
    const receiptMessage=shipment ? `Receive ${payload.length} selected shipment fixture${payload.length===1?"":"s"} into ${list.branch_id==="ksa"?"KSA":"UAE"}? Confirm they have physically arrived. Inventory will update immediately.`
      : `Receive ${payload.length} selected serial unit${payload.length===1?"":"s"} of ${selected[0].display_name}? Confirm they are physically back in the warehouse. Inventory will update immediately.`;
    if(!window.confirm(receiptMessage))return false;
    // Recheck after the confirmation; no background/automatic retries are made.
    if(getUserId()!==owner||isOffline())throw new Error("Connection or user changed. Reopen the list before receiving.");
    bulkReceiveBusy.current=true;setBulkReceiving(true);setError("");setMessage("");
    const controller=new AbortController();bulkReceiveRequest.current=controller;
    const scope=++bulkReceiptScope.current;
    const timer=window.setTimeout(()=>controller.abort(),60000);
    const sameView=()=>bulkReceiptScope.current===scope&&dispatchContext.current.listId===listId&&getUserId()===owner;
    const samePage=()=>bulkReceiveRequest.current===controller&&sameView();
    try{
      const result=await supabase.rpc(serialReceiptRpc(list),{p_list_id:list.id,p_lines:payload}).abortSignal(controller.signal);
      if(result.error)throw result.error;
      if(!samePage())return false;
      if(Number(result.data?.received)!==payload.length)throw new Error("The receipt result could not be confirmed. Refresh the list before retrying.");
      // The database confirmed the entire batch. Update the visible counters now;
      // reconciling current stock is background work, not another mutation.
      const receivedIds=new Set(payload.map(line=>line.id));
      setItems(current=>current.map(item=>receivedIds.has(item.id)?{...item,returned_ok_quantity:1,...(shipment?{transfer_received_quantity:1}:{})}:item));
      const nextStatus=String(result.data?.list_status||"");
      if(["active","partially_returned","closed"].includes(nextStatus))setList(current=>current&&current.id===listId?{...current,status:nextStatus as EquipmentListStatus}:current);
      setMessage(`${payload.length} serial unit${payload.length===1?"":"s"} received. Inventory is updated.`);
      const detail={listId:list.id,action:"returned",received:payload.length};
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LISTS_EVENT,{detail}));
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT,{detail}));
      if(!isOffline())void refreshListAndItems(()=>!sameView()||isOffline()).catch(()=>{if(sameView())setError("The batch was received, but the page could not refresh. Reopen this list to check the latest totals; do not receive the same serials again.");});
      return true;
    }catch(failure:unknown){
      if(!samePage())return false;
      const problem=failure as {code?:string;message?:string};
      const uncertain=!problem.code||!/^[A-Z0-9]{5}$/.test(String(problem.code));
      const message=["PGRST202","42883"].includes(problem.code||"")?`Bulk Receive setup is unavailable. Check ${shipment?"branch-transfer-serial-batch.sql":"receive-serial-batch.sql"} in Supabase, then refresh the list.`:uncertain?"The result could not be confirmed. Refresh the list before retrying; the batch may already be saved.":problem.message||"The batch could not be received. Refresh before retrying.";
      setError(message);throw new Error(message);
    }finally{
      clearTimeout(timer);
      if(bulkReceiveRequest.current===controller){bulkReceiveRequest.current=null;bulkReceiveBusy.current=false;setBulkReceiving(false);}
    }
  }

  async function refreshSerialReceiptSelection() {
    const owner=getUserId(),samePage=()=>dispatchContext.current.listId===listId&&getUserId()===owner;
    try{await refreshListAndItems(()=>!samePage());}catch{if(samePage())setError("Could not refresh the serials. Reopen this list before trying again.");}
  }

  async function removeItem(itemId: string) {
    if (!list || !canChangeItems || removingItemId) return;

    setRemovingItemId(itemId);
    setError("");

    const { error: deleteError } = await supabase
      .from("equipment_list_items")
      .delete()
      .eq("id", itemId)
      .eq("list_id", list.id);

    if (deleteError) {
      console.error("remove equipment list item error", deleteError);
      setError(deleteError.message || "Failed to remove the unit.");
      setRemovingItemId(null);
      return;
    }

    setItems((current) => current.filter((item) => item.id !== itemId));
    setRemovingItemId(null);

    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status },
      }),
    );
  }

  async function removeSerializedGroup(group: ItemGroup) {
    if (!list || !canChangeItems || removingItemId || submitting ||
        !group.items.length || group.items.some((item) => item.inventory_record_type !== "unit")) return;
    const ids = [...new Set(group.items.map((item) => item.id))];
    if (!window.confirm(`Remove all ${ids.length} serial unit(s) of ${group.displayName} from this list?`)) return;
    setRemovingItemId(group.items[0].id);
    setError("");
    try {
      const { data, error: deleteError } = await supabase.from("equipment_list_items")
        .delete().eq("list_id", list.id).in("id", ids).select("id");
      if (deleteError) throw deleteError;
      const removed = new Set((data ?? []).map((row: { id: string }) => row.id));
      setItems((current) => current.filter((item) => !removed.has(item.id)));
      if (removed.size !== ids.length) setError("Some units could not be removed. Refresh the list and check your access.");
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status },
      }));
    } catch (deleteError: any) {
      setError(deleteError?.message || "Could not remove the serial units.");
    } finally {
      setRemovingItemId(null);
    }
  }

  async function loadMatrixQuantityLimit(item: EquipmentListItem) {
    if (
      !list ||
      list.list_type === "maintenance" ||
      (item.inventory_record_type !== "matrix_model" &&
        item.inventory_record_type !== "matrix_row")
    ) {
      return null;
    }

    const result = item.inventory_record_type === "matrix_model"
      ? await supabase
          .from("matrix_models")
          .select("total_qty,in_use_qty,maintenance_qty,in_ksa_qty")
          .eq("id", item.inventory_record_id)
          .maybeSingle()
      : await supabase
          .from("matrix_rows")
          .select("qty,total_qty,in_use_qty,maintenance_qty,in_ksa_qty")
          .eq("id", item.inventory_record_id)
          .maybeSingle();

    if (result.error) throw result.error;
    if (!result.data) throw new Error("This Matrix item no longer exists.");

    const stock = result.data as Record<string, unknown>;
    const genericMatrix =
      item.inventory_record_type === "matrix_model" ||
      item.metadata?.matrix_source === "generic";
    const total = Math.max(
      0,
      Number(genericMatrix ? stock.total_qty : stock.qty) || 0,
    );
    const inKsa = Math.max(0, Number(stock.in_ksa_qty) || 0);
    const occupied =
      Math.max(0, Number(stock.in_use_qty) || 0) +
      Math.max(0, Number(stock.maintenance_qty) || 0) +
      inKsa;
    if (list.list_type !== "transfer_in" && !reservations.ready) {
      throw new Error("Please wait for reservations to load, then retry.");
    }
    const ownPending = list.status === "pending" ? items.reduce((sum,current) =>
      current.inventory_record_type === item.inventory_record_type && current.inventory_record_id === item.inventory_record_id
        ? sum + Math.max(0,Number(current.requested_quantity) || 0) : sum,0) : 0;
    const available = list.list_type === "transfer_in"
      ? inKsa
      : reservations.index.available(item.inventory_record_type,item.inventory_record_id,
          availableAfterReservations(Math.max(0, total - occupied),
            reservations.index.quantity(item.inventory_record_type,item.inventory_record_id),ownPending),list.status === "pending");
    const siblingQuantity = items.reduce((sum, current) => {
      if (
        current.id === item.id ||
        current.inventory_record_type !== item.inventory_record_type ||
        current.inventory_record_id !== item.inventory_record_id
      ) {
        return sum;
      }
      return sum + Math.max(0, Number(current.requested_quantity) || 0);
    }, 0);

    return Math.max(0, available - siblingQuantity);
  }

  async function updateItemQuantity(
    item: EquipmentListItem,
    nextValue: number,
    quantityUnit: "units" | "sqm" = "units",
  ) {
    if (!list || !canChangeItems || updatingItemId) return;
    if (item.inventory_record_type === "unit") return;

    const metadata = { ...(item.metadata || {}) };
    const cabinetArea = Number(metadata.cabinet_area_sqm);
    const isSquareMetreQuantity =
      quantityUnit === "sqm" &&
      item.inventory_record_type === "matrix_row" &&
      metadata.matrix_source !== "generic" &&
      Number.isFinite(cabinetArea) &&
      cabinetArea > 0;
    const requestedSquareMetres = isSquareMetreQuantity
      ? Math.max(cabinetArea, Number(nextValue) || cabinetArea)
      : 0;
    const nextQuantity = isSquareMetreQuantity
      ? Math.max(
          1,
          Math.ceil(requestedSquareMetres / cabinetArea - 0.0000001),
        )
      : Math.max(1, Math.floor(Number(nextValue) || 1));
    const nextActualSquareMetres = isSquareMetreQuantity
      ? nextQuantity * cabinetArea
      : 0;
    const currentActualSquareMetres = Number(metadata.actual_sqm);

    if (
      nextQuantity === item.requested_quantity &&
      (!isSquareMetreQuantity ||
        (Number.isFinite(currentActualSquareMetres) &&
          Math.abs(currentActualSquareMetres - nextActualSquareMetres) <
            0.000001))
    ) {
      return;
    }

    setUpdatingItemId(item.id);
    setError("");
    setQuantityError(null);

    try {
      const quantityLimit = await loadMatrixQuantityLimit(item);
      if (quantityLimit !== null && nextQuantity > quantityLimit) {
        setQuantityError({
          itemId: item.id,
          message: `Only ${quantityLimit} unit${quantityLimit === 1 ? " is" : "s are"} currently available for ${item.display_name}.`,
        });
        setQuantityInputVersion((version) => version + 1);
        setUpdatingItemId(null);
        return;
      }
    } catch (quantityError: any) {
      console.error("matrix quantity availability check error", quantityError);
      setQuantityError({
        itemId: item.id,
        message:
          quantityError?.message ||
          "Could not verify the available Matrix quantity.",
      });
      setQuantityInputVersion((version) => version + 1);
      setUpdatingItemId(null);
      return;
    }

    if (
      item.inventory_record_type === "matrix_row" &&
      metadata.matrix_source !== "generic" &&
      Number.isFinite(cabinetArea) &&
      cabinetArea > 0
    ) {
      metadata.requested_sqm = isSquareMetreQuantity
        ? requestedSquareMetres
        : nextQuantity * cabinetArea;
      metadata.actual_sqm = nextQuantity * cabinetArea;
    }

    const { data, error: updateError } = await supabase
      .from("equipment_list_items")
      .update({ requested_quantity: nextQuantity, metadata })
      .eq("id", item.id)
      .eq("list_id", list.id)
      .select(LIST_ITEM_SELECT)
      .single();

    if (updateError || !data) {
      console.error("update equipment list quantity error", updateError);
      setQuantityError({
        itemId: item.id,
        message: updateError?.message || "Failed to update the quantity.",
      });
      setQuantityInputVersion((version) => version + 1);
      setUpdatingItemId(null);
      return;
    }

    setItems((current) =>
      current.map((currentItem) =>
        currentItem.id === item.id
          ? (data as EquipmentListItem)
          : currentItem,
      ),
    );
    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status },
      }),
    );
    setUpdatingItemId(null);
  }

  async function saveCustomItemInline(item: EquipmentListItem, input: { name: string; notes: string }) {
    if (!isDraft || !canEditDraft || draftOrderBusy.current || item.metadata?.custom_item !== true || !input.name.trim()) {
      throw new Error("This custom item cannot be edited right now.");
    }
    const version = customEditVersion.current;
    pendingCustomEditCount.current++;
    setPendingCustomEdits(pendingCustomEditCount.current);
    try {
    const { data, error: editError } = await supabase.rpc("hems_edit_custom_draft_item", {
      p_item_id: item.id, p_name: input.name.trim(), p_notes: input.notes.trim(),
    });
    if (editError) throw editError;
    if (version !== customEditVersion.current) return;
    const saved = Array.isArray(data) ? data[0] : data;
    if (!saved?.id) throw new Error("The custom item could not be saved.");
    listReadVersion.current++;
    setItems((current) => current.map((line) => line.id === saved.id ? saved as EquipmentListItem : line));
    } finally {
      if (version === customEditVersion.current) {
        pendingCustomEditCount.current--;
        setPendingCustomEdits(pendingCustomEditCount.current);
      }
    }
  }

  async function addCustomItem(input: {
    name: string;
    category: string;
    quantity: number;
    notes: string;
  }) {
    if (!list || !canChangeItems || addingCustomItem) return;

    const name = input.name.trim();
    const category = input.category.trim().toLowerCase() || "other";
    const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));
    if (!name) return;

    setAddingCustomItem(true);
    setError("");

    const { data, error: insertError } = await supabase
      .from("equipment_list_items")
      .insert({
        list_id: list.id,
        inventory_record_type: "item",
        inventory_record_id: createBrowserId(),
        parent_record_id: null,
        display_name: name,
        serial_number: null,
        block_name: null,
        requested_quantity: quantity,
        approved_quantity: 0,
        metadata: {
          category,
          custom_item: true,
          notes: input.notes.trim() || null,
        },
      })
      .select(LIST_ITEM_SELECT)
      .single();

    if (insertError || !data) {
      console.error("add custom equipment list item error", insertError);
      setError(insertError?.message || "Failed to add the custom item.");
      setAddingCustomItem(false);
      return;
    }

    setItems((current) => [...current, data as EquipmentListItem]);
    setCustomItemOpen(false);
    setMessage(`${name} added to ${list.reference}.`);
    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status },
      }),
    );
    setAddingCustomItem(false);
  }

  async function deleteDraftList() {
    if (!list || !canDeleteDraft || deletingList) return;

    const confirmed = window.confirm(
      `Delete draft ${list.reference}? This cannot be undone.`,
    );
    if (!confirmed) return;

    setDeletingList(true);
    setError("");

    const { data: deletedList, error: deleteError } = await supabase
      .from("equipment_lists")
      .delete()
      .eq("id", list.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();

    if (deleteError || !deletedList) {
      console.error("delete draft equipment list error", deleteError);
      setError(
        deleteError?.message ||
          "Failed to delete the Draft. Run the updated SQL migration first.",
      );
      setDeletingList(false);
      return;
    }

    try {
      if (localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY) === list.id) {
        localStorage.removeItem(ACTIVE_EQUIPMENT_LIST_KEY);
        window.dispatchEvent(
          new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, {
            detail: { listId: null },
          }),
        );
      }
    } catch {
      // The list is already deleted; local storage cleanup is best effort.
    }

    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LISTS_EVENT, {
        detail: { listId: list.id, action: "deleted" },
      }),
    );
    clearListDetailsCache(list.id);
    router.push("/inventory");
    router.refresh();
  }

  async function createListPdf() {
    if (!list) throw new Error("Equipment list is unavailable.");
    const exportOwner = getUserId();
    setPdfPhotoWarnings([]);
    let pdfMaintenanceReceipts: PdfMaintenanceReceipt[] = [];
    if (showActivePdfColumns(list) && list.list_type === "maintenance") {
      const result = await supabase.from("maintenance_requests")
        .select("list_item_id,quantity,received_quantity")
        .eq("list_id",list.id).eq("source_type","maintenance");
      if (result.error) throw new Error("Could not verify Maintenance receipts. Retry the PDF export.");
      pdfMaintenanceReceipts = (result.data || []) as PdfMaintenanceReceipt[];
    }

    const pdfFilter=showActivePdfColumns(list)?activeListFilter:"all";
    const pdfGroups=filterActiveListGroups(list,sortedGroups,pdfFilter,pdfMaintenanceReceipts);
    if(pdfFilter !== "all" && !pdfGroups.length)throw new Error(`No ${ACTIVE_LIST_FILTER_LABELS[pdfFilter]} items match this filter.`);
    const [{ jsPDF }, { autoTable }, logo] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
      loadPdfLogo(),
    ]);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const preparedPhotos = await prepareListPdfPhotos({
      groups: pdfGroups,
      loadPhoto: loadPdfItemPhoto,
      loadServerPhoto: (source, lineId) => {
        if (isOffline() || getUserId() !== exportOwner || dispatchContext.current.listId !== list.id) return Promise.resolve(null);
        return loadPdfItemPhoto(source, true, { listId: list.id, lineId, imageUrl: source });
      },
      readCatalog: async (table, ids) => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 8000);
        try {
          const result = await supabase.from(table).select(PDF_PHOTO_COLUMNS[table]).in("id", ids).abortSignal(controller.signal);
          if (result.error) throw result.error;
          const rows: unknown[] = result.data || [];
          return rows.filter((row): row is PhotoCatalogRow => typeof row === "object" && row !== null && "id" in row && typeof row.id === "string");
        } finally { window.clearTimeout(timer); }
      },
    });
    const itemPhotos = preparedPhotos.photos;
    if (getUserId() !== exportOwner || dispatchContext.current.listId !== list.id) {
      throw new Error("The page or signed-in user changed. Open the list and export again.");
    }
    setPdfPhotoWarnings(preparedPhotos.unavailable);

    if (logo?.dataUrl && logo.width > 0 && logo.height > 0) {
      const maxWidth = 44;
      const maxHeight = 12;
      const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
      pdf.addImage(
        logo.dataUrl,
        "PNG",
        14,
        9,
        logo.width * scale,
        logo.height * scale,
      );
    } else {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.setTextColor(20, 20, 20);
      pdf.text("HILIGHTS GROUP", 14, 17);
    }

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.setTextColor(20, 20, 20);
    pdf.text(list.reference, 196, 14, { align: "right" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(105, 105, 105);
    pdf.text(`${displayedStatusLabel(list)}${pdfFilter === "all" ? "" : ` - ${ACTIVE_LIST_FILTER_LABELS[pdfFilter]} only`}`, 196, 20, {
      align: "right",
    });

    pdf.setDrawColor(220, 220, 220);
    pdf.line(14, 26, 196, 26);

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(17);
    pdf.setTextColor(20, 20, 20);
    const headingLines = pdf.splitTextToSize(pdfHeading(list), 182);
    const headingOffset = Math.max(0, headingLines.length - 1) * 7;
    pdf.text(headingLines, 14, 36);
    pdf.setFontSize(10);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(95, 95, 95);
    const pdfSubtitle = list.list_type === "local_event"
      ? list.venue?.trim() || ""
      : list.list_type !== "transfer_out"
        ? equipmentListSummary(list) || "Equipment List"
        : "";
    if (pdfSubtitle) {
      pdf.text(pdfSubtitle, 14, 43 + headingOffset);
    }

    const pdfDates = scheduleRows(list);
    const details = [
      ...pdfDates.map((row) => `${row.label}: ${row.value}`),
      `Created by: ${list.created_by_name || "Unknown"}`,
    ];
    pdf.setFontSize(8);
    pdf.setTextColor(75, 75, 75);
    const detailsY = (pdfSubtitle ? 50 : 44) + headingOffset;
    pdf.text(details.join("   |   "), 14, detailsY);

    let tableStartY = detailsY + 7;
    if (list.notes?.trim()) {
      const noteLines = pdf.splitTextToSize(list.notes.trim(), 174);
      const noteHeight = Math.max(14, noteLines.length * 4 + 8);
      pdf.setFillColor(248, 248, 248);
      pdf.setDrawColor(230, 230, 230);
      const notesY = detailsY + 4;
      pdf.roundedRect(14, notesY, 182, noteHeight, 2, 2, "FD");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(125, 125, 125);
      pdf.text("NOTES", 18, notesY + 6);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(65, 65, 65);
      pdf.text(noteLines, 18, notesY + 11);
      tableStartY = notesY + noteHeight + 5;
    }

    const body: any[] = [];
    let previousSection = "";

    for (const group of pdfGroups) {
      const firstItem = group.items[0];
      const section=listSection(firstItem,sectionCatalog);
      const quantity = group.items.reduce(
        (total, item) => total + (item.requested_quantity || 0),
        0,
      );
      const squareMetres = group.items.reduce((total, item) => {
        const value = Number(item.metadata?.actual_sqm);
        return total + (Number.isFinite(value) ? value : 0);
      }, 0);
      const isGenericMatrix =
        firstItem.inventory_record_type === "matrix_model" ||
        (firstItem.inventory_record_type === "matrix_row" &&
          firstItem.metadata?.matrix_source === "generic");
      const isRackModel =
        firstItem.inventory_record_type === "matrix_model" &&
        metadataText(firstItem, "item_type") === "rack";
      const rackRows = isRackModel
        ? rackRowsByModel[firstItem.inventory_record_id] || []
        : [];
      const isMatrixChildCollection =
        !group.flatCable &&
        firstItem.inventory_record_type === "matrix_row" &&
        firstItem.metadata?.matrix_source === "generic" &&
        Boolean(firstItem.parent_record_id);
      const displayParts = equipmentDisplayParts(
        firstItem,
        group.displayName,
      );

      if (section.key !== previousSection) {
        body.push([
          {
            content: section.label.toUpperCase(),
            colSpan: 6,
            rowKind: "category",
            styles: {
              fillColor: [230, 232, 235],
              textColor: [30, 32, 36],
              fontStyle: "bold",
              fontSize: 9.2,
              cellPadding: { top: 0.95, right: 3, bottom: 0.95, left: 4.5 },
              lineColor: [205, 208, 213],
              lineWidth: { top: 0.12, bottom: 0.12 },
            },
          },
        ]);
        previousSection = section.key;
      }

      const blockDetail =
        group.blockName && !isGenericMatrix
          ? `Block: ${group.blockName}`
          : "";
      const customDetail =
        firstItem.inventory_record_type === "item"
          ? metadataText(firstItem, "notes")
          : "";
      const isSerializedGroup =
        firstItem.inventory_record_type === "unit";
      const showUnitDetails =
        !hiddenUnitGroupKeys.has(group.key);
      const serialDetails =
        isSerializedGroup && showUnitDetails
          ? group.items.map((item) => pdfUnitLabel(item))
          : [];
      const rackDetails =
        isRackModel && showUnitDetails
          ? rackRows.map((row) => {
              const rowQuantity = Math.max(0, Number(row.total_qty) || 0);
              return `${rowQuantity} × ${row.cable_length}`;
            })
          : [];
      const hasAreaDetail = squareMetres > 0 && !isGenericMatrix;
      const groupMissing=group.items.reduce((sum,item)=>sum+Math.max(0,Number(item.missing_quantity)||0),0);
      const descriptionDetail = [draftDescriptions[draftDescriptionKey(firstItem)] || "",groupMissing?`${groupMissing} ${firstItem.inventory_record_type==="matrix_row"&&!isGenericMatrix?"cabinet(s)":"pc(s)"} Missing (unavailable; recorded in Missing Equipment)`:""].filter(Boolean).join("\n");
      const hasDetailRows = Boolean(
        descriptionDetail || blockDetail ||
          customDetail ||
          isMatrixChildCollection ||
          rackDetails.length > 0 ||
          serialDetails.length > 0,
      );
      const photoKey = group.key;
      const hasItemPhoto = itemPhotos.has(photoKey);
      const itemRowHeight = hasItemPhoto
        ? 9.5
        : displayParts.cabinetDetail
          ? 8.5
          : 6.5;

      body.push([
        {
          content: "",
          colSpan: 5,
          rowKind: "item",
          quantityItems: group.items,
          photoKey: hasItemPhoto ? photoKey : "",
          brandText: displayParts.brand,
          modelText: displayParts.model,
          primaryText: displayParts.primaryName,
          cabinetText: displayParts.cabinetDetail,
          primaryBold:
            isGenericMatrix || firstItem.inventory_record_type === "item",
          styles: {
            fontStyle: "normal",
            fontSize: 8.7,
            textColor: [22, 24, 28],
            minCellHeight: itemRowHeight,
            cellPadding: {
              top: 1.5,
              right: 3,
              bottom: 1.5,
              left: hasItemPhoto ? 12 : 3,
            },
            lineWidth: hasDetailRows ? 0 : { bottom: 0.15 },
          },
        },
        {
          content: isMatrixChildCollection
            ? ""
            : hasAreaDetail
              ? formatSquareMetres(squareMetres)
              : formatUnitQuantity(quantity),
          styles: {
            halign: "right",
            valign: "middle",
            fontStyle: "bold",
            fontSize: hasAreaDetail ? 7.2 : 7.6,
            textColor: [22, 24, 28],
            minCellHeight: itemRowHeight,
            cellPadding: {
              top: 1.5,
              right: hasAreaDetail ? 1.8 : 3,
              bottom: 1.5,
              left: hasAreaDetail ? 1.2 : 3,
            },
            lineWidth: hasDetailRows ? 0 : { bottom: 0.15 },
          },
        },
      ]);

      for (const detail of [descriptionDetail, blockDetail, customDetail].filter(Boolean)) {
        body.push([
          {
            content: detail,
            colSpan: 5,
            styles: {
              fillColor: [252, 252, 252],
              textColor: [80, 80, 80],
              fontStyle: "normal",
              fontSize: 6.5,
              cellPadding: { top: 0.6, right: 4, bottom: 0.8, left: hasItemPhoto ? 12 : 3 },
              lineColor: [236, 236, 236],
              lineWidth: { bottom: 0.08 },
            },
          },
          { content: "", styles: { lineWidth: 0 } },
        ]);
      }

      for (let index = 0; index < rackDetails.length; index += 3) {
        const rackCell = (content: string) => ({
          content,
          styles: {
            fillColor: [250, 250, 250],
            textColor: [82, 82, 82],
            fontStyle: "normal",
            fontSize: 5.8,
            minCellHeight: 3.6,
            cellPadding: { top: 0.5, right: 1.5, bottom: 0.5, left: 1.5 },
            lineColor: [228, 230, 233],
            lineWidth: 0.08,
          },
        });
        const emptyRackCell = () => ({
          content: "",
          styles: {
            lineWidth: 0,
            cellPadding: 0,
            minCellHeight: 3.6,
            fontSize: 5.8,
          },
        });

        body.push([
          rackCell(rackDetails[index]),
          emptyRackCell(),
          rackDetails[index + 1]
            ? rackCell(rackDetails[index + 1])
            : emptyRackCell(),
          emptyRackCell(),
          rackDetails[index + 2]
            ? rackCell(rackDetails[index + 2])
            : emptyRackCell(),
          emptyRackCell(),
        ]);
      }

      if (isMatrixChildCollection) {
        for (const item of group.items) {
          const rowLabel = metadataText(item, "row_label") || "Item";
          body.push([
            {
              content: rowLabel,
              quantityItems: [item],
              colSpan: 5,
              styles: {
                fillColor: [255, 255, 255],
                textColor: [45, 45, 45],
                fontStyle: "normal",
                fontSize: 7,
                cellPadding: { top: 1.0, right: 3, bottom: 1.8, left: hasItemPhoto ? 12 : 3 },
                lineColor: [235, 235, 235],
                lineWidth: { bottom: 0.1 },
              },
            },
            {
              content: formatUnitQuantity(item.requested_quantity),
              styles: {
                fillColor: [255, 255, 255],
                textColor: [35, 35, 35],
                halign: "right",
                fontStyle: "bold",
                fontSize: 8.2,
                cellPadding: { top: 1.8, right: 3, bottom: 1.8, left: 3 },
                lineColor: [235, 235, 235],
                lineWidth: { bottom: 0.1 },
              },
            },
          ]);
        }
      }

      for (let index = 0; index < serialDetails.length; index += 3) {
        const firstSerial = serialDetails[index];
        const secondSerial = serialDetails[index + 1];
        const thirdSerial = serialDetails[index + 2];
        const serialCell = (content: string) => ({
          content,
          rowKind: "serial",
          styles: {
            fillColor: [250, 250, 250],
            textColor: [82, 82, 82],
            fontStyle: "normal",
            fontSize: 5.4,
            minCellHeight: 3.8,
            cellPadding: { top: 0.55, right: 1.6, bottom: 0.55, left: 1.6 },
            lineColor: [218, 220, 223],
            lineWidth: 0.12,
          },
        });
        const emptyCell = () => ({
          content: "",
          styles: {
            lineWidth: 0,
            cellPadding: 0,
            minCellHeight: 3.8,
            fontSize: 5.4,
          },
        });

        body.push([
          serialCell(firstSerial),
          emptyCell(),
          secondSerial
            ? serialCell(secondSerial)
            : emptyCell(),
          emptyCell(),
          thirdSerial ? serialCell(thirdSerial) : emptyCell(),
          emptyCell(),
        ]);
      }

    }

    const activePdf = activePdfTable(list,body,pdfMaintenanceReceipts,pdfFilter);
    autoTable(pdf, {
      startY: tableStartY,
      body: activePdf ? activePdf.body : body,
      head: activePdf?.head || [[{content:"Items",colSpan:5},{content:"Qty",styles:{halign:"right"}}]],
      theme: "plain",
      styles: {
        font: "helvetica",
        fontSize: 7.2,
        textColor: [55, 55, 55],
        cellPadding: { top: 1.3, right: 3, bottom: 1.3, left: 3 },
        lineColor: [232, 232, 232],
        lineWidth: { bottom: 0.15 },
        overflow: "linebreak",
      },
      columnStyles: activePdf ? activePdf.columnStyles : {
        0: { cellWidth: 50 },
        1: { cellWidth: 3 },
        2: { cellWidth: 50 },
        3: { cellWidth: 3 },
        4: { cellWidth: 50 },
        5: { cellWidth: 26, halign: "right" },
      },
      rowPageBreak: "avoid",
      showHead: "everyPage",
      headStyles: { fillColor:[245,246,248],textColor:[75,80,90],fontSize:7.2,fontStyle:"bold" },
      margin: { left: 14, right: 14, bottom: 12 },
      didDrawCell: (hookData: any) => {
        const raw = hookData.cell.raw as {
          rowKind?: string;
          photoKey?: string;
          brandText?: string;
          modelText?: string;
          primaryText?: string;
          cabinetText?: string;
          primaryBold?: boolean;
        };

        if (raw?.rowKind === "category") {
          pdf.setFillColor(205, 32, 42);
          pdf.rect(
            hookData.cell.x,
            hookData.cell.y,
            1.2,
            hookData.cell.height,
            "F",
          );
        }

        if (raw?.rowKind === "item") {
          const textX = hookData.cell.x + (raw.photoKey ? 12 : 3);
          const textWidth = Math.max(
            10,
            hookData.cell.width - (raw.photoKey ? 15 : 6),
          );
          const hasCabinetText = Boolean(raw.cabinetText);
          const mainY = hasCabinetText
            ? hookData.cell.y + 3.3
            : hookData.cell.y + hookData.cell.height / 2 + 1.05;
          const fitText = (value: string, maxWidth: number) => {
            const clean = value.trim();
            if (!clean || pdf.getTextWidth(clean) <= maxWidth) return clean;

            let shortened = clean;
            while (
              shortened.length > 1 &&
              pdf.getTextWidth(`${shortened}…`) > maxWidth
            ) {
              shortened = shortened.slice(0, -1).trimEnd();
            }
            return `${shortened}…`;
          };

          pdf.setFontSize(8.7);
          pdf.setTextColor(22, 24, 28);

          if (raw.brandText) {
            pdf.setFont("helvetica", "bold");
            const brandText = fitText(raw.brandText, textWidth);
            pdf.text(brandText, textX, mainY);

            if (raw.modelText && brandText === raw.brandText.trim()) {
              const brandWidth = pdf.getTextWidth(brandText);
              pdf.setFont("helvetica", "normal");
              const gapWidth = pdf.getTextWidth(" ");
              const modelText = fitText(
                raw.modelText,
                Math.max(0, textWidth - brandWidth - gapWidth),
              );
              if (modelText) {
                pdf.text(modelText, textX + brandWidth + gapWidth, mainY);
              }
            }
          } else {
            pdf.setFont(
              "helvetica",
              raw.primaryBold ? "bold" : "normal",
            );
            pdf.text(
              fitText(raw.primaryText || raw.modelText || "", textWidth),
              textX,
              mainY,
            );
          }

          if (raw.cabinetText) {
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(6.3);
            pdf.setTextColor(76, 88, 105);
            pdf.text(
              fitText(raw.cabinetText, textWidth),
              textX,
              mainY + 2.8,
            );
          }

          if (!raw.photoKey) return;
          const photo = itemPhotos.get(raw.photoKey);
          if (!photo) return;

          const boxSize = 7;
          const boxX = hookData.cell.x + 3;
          const boxY =
            hookData.cell.y + Math.max(1, (hookData.cell.height - boxSize) / 2);
          const imagePadding = 0.6;
          const availableSize = boxSize - imagePadding * 2;
          const scale = Math.min(
            availableSize / photo.width,
            availableSize / photo.height,
          );
          const imageWidth = photo.width * scale;
          const imageHeight = photo.height * scale;
          const imageX = boxX + (boxSize - imageWidth) / 2;
          const imageY = boxY + (boxSize - imageHeight) / 2;

          pdf.setFillColor(255, 255, 255);
          pdf.setDrawColor(226, 228, 232);
          pdf.roundedRect(boxX, boxY, boxSize, boxSize, 1, 1, "FD");
          pdf.addImage(
            photo.dataUrl,
            "JPEG",
            imageX,
            imageY,
            imageWidth,
            imageHeight,
            undefined,
            "FAST",
          );
        }
      },
    });

    const pageCount = pdf.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      pdf.setPage(page);
      pdf.setDrawColor(225, 225, 225);
      pdf.line(14, 286.5, 196, 286.5);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(6.5);
      pdf.setTextColor(118, 118, 118);
      pdf.text(
        `${list.reference} | Page ${page} of ${pageCount}`,
        14,
        291,
      );
      pdf.text("Hilights Group · Equipment Management System", 196, 291, {
        align: "right",
      });
    }

    const fileName = pdfFilter === "all" ? pdfFileName(list)
      : pdfFileName(list).replace(/\.pdf$/i,` - ${ACTIVE_LIST_FILTER_LABELS[pdfFilter]}.pdf`);
    return { pdf, fileName };
  }

  async function downloadPdf() {
    if (!list || pdfAction) return;
    setPdfAction("download");
    setError("");
    try {
      const { pdf, fileName } = await createListPdf();
      pdf.save(fileName);
    } catch (pdfError: any) {
      console.error("download equipment list PDF error", pdfError);
      setError(pdfError?.message || "Failed to create the PDF.");
    } finally {
      setPdfAction(null);
    }
  }

  async function shareList() {
    if (!list || pdfAction) return;
    setPdfAction("share");
    setError("");

    try {
      const { pdf, fileName } = await createListPdf();
      const pdfFile = new File([pdf.output("blob")], fileName, {
        type: "application/pdf",
      });
      const shareData = {
        title: list.reference,
        text: `${equipmentListTypeLabel(list.list_type)} · ${equipmentListSummary(list)}`,
        files: [pdfFile],
      };

      if (navigator.share && navigator.canShare?.({ files: [pdfFile] })) {
        await navigator.share(shareData);
        setMessage("List shared as PDF.");
      } else if (navigator.share) {
        await navigator.share({
          title: list.reference,
          text: shareData.text,
          url: window.location.href,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        setMessage("List link copied.");
      } else {
        window.prompt("Copy this list link:", window.location.href);
      }
    } catch (shareError: any) {
      if (shareError?.name !== "AbortError") {
        console.error("share equipment list error", shareError);
        setError(shareError?.message || "Failed to share the list.");
      }
    } finally {
      setPdfAction(null);
    }
  }

  async function submitForApproval() {
    if (
      !list ||
      !canSubmitDraft ||
      draftOrderBusy.current ||
      pendingCustomEditCount.current > 0 ||
      submitting
    ) {
      return;
    }

    if (items.length === 0) {
      setError("Add at least one equipment item before submitting the list.");
      return;
    }

    if (["local_event","dry_hire","transfer_out","internal_use"].includes(list.list_type) && !reservations.ready) {
      setError("Reservations could not be verified. Check the reservation setup/connection, then retry before submitting.");
      return;
    }

    const confirmed = window.confirm(
      `Submit ${list.reference} for warehouse approval?${["local_event","dry_hire","transfer_out","internal_use"].includes(list.list_type) ? " Inventory equipment will be reserved until dispatch or cancellation." : ""}`,
    );
    if (!confirmed) return;

    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const userId = getUserId();
      const submittedAt = new Date().toISOString();

      const { data, error: updateError } = await supabase
        .from("equipment_lists")
        .update({
          status: "pending",
          submitted_by: userId,
          submitted_at: submittedAt,
          updated_at: submittedAt,
        })
        .eq("id", list.id)
        .eq("status", "draft")
        .eq("created_by", userId)
        .select(LIST_SELECT)
        .single();

      if (updateError || !data) {
        throw updateError || new Error("The list could not be submitted.");
      }

      const actorName = getUserName() || "A team member";
      const { error: activityError } = await supabase
        .from("equipment_list_activity")
        .insert({
          list_id: list.id,
          action: "submitted",
          message: `${list.reference} submitted for warehouse approval`,
          actor_id: userId,
          actor_name: actorName,
          details: {
            item_lines: items.length,
            requested_quantity: requestedQuantity,
          },
        });

      if (activityError) {
        console.error("equipment list activity insert error", activityError);
      }

      setList(data as DetailedEquipmentList);
      setMessage(["local_event","dry_hire","transfer_out","internal_use"].includes(list.list_type)
        ? "List submitted. Equipment is Reserved while waiting for warehouse approval."
        : "List submitted. It is now waiting for warehouse approval.");

      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LISTS_EVENT, {
          detail: { listId: list.id, status: "pending" },
        }),
      );
    } catch (submitError: any) {
      console.error("submit equipment list error", submitError);
      setError(submitError?.message || "Failed to submit the list.");
    } finally {
      setSubmitting(false);
    }
  }

  async function syncTransferOut() {
    if (!list || !isManager || syncingTransfer) return;
    if (!window.confirm(`Sync ${list.reference} as a saved delivery note? Outstanding equipment sent to KSA will move from In Use to In KSA. Previously returned or received items will not move again.`)) return;
    setSyncingTransfer(true); setError("");
    try {
      const { error: syncError } = await supabase.rpc("hems_archive_transfer_out", {p_list_id:list.id});
      if (syncError) throw syncError;
      await refreshListAndItems();
      setMessage("Delivery note saved and stock synced.");
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LISTS_EVENT, {detail:{listId:list.id}}));
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {detail:{listId:list.id}}));
    } catch (syncError: any) { setError(syncError?.message || "The transfer could not be synced."); }
    finally { setSyncingTransfer(false); }
  }

  async function cancelPendingList() {
    if (!list || !canReview || cancellingList || approving || cancelBusy.current || savingDraftOrder || pendingCustomEdits) return;
    if (!window.confirm(`Cancel ${list.reference}? This Pending list and its items will be permanently deleted. This cannot be undone. ${list.list_type === "transfer_in" ? "Any selected KSA equipment will be released for another Transfer In." : "Its inventory reservation will be released."}`)) return;
    cancelBusy.current=true;setCancellingList(true);setError("");setMessage("");
    try {
      const {error:cancelError}=await supabase.rpc("hems_cancel_pending_list",{p_list_id:list.id});
      if(cancelError)throw cancelError;
      clearListDetailsCache(list.id);
      try {if(localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY)===list.id){localStorage.removeItem(ACTIVE_EQUIPMENT_LIST_KEY);window.dispatchEvent(new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT,{detail:{listId:null}}));}} catch {}
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LISTS_EVENT,{detail:{listId:list.id,action:"deleted"}}));
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT,{detail:{listId:list.id,action:"deleted"}}));
      if(cancelListScope.current===list.id) {
        clearDraftDrag();setReviewPicker(null);
        router.push("/inventory");
      }
    } catch(cancelError:any){if(cancelListScope.current===list.id)setError(cancelError?.message || "This list could not be cancelled. Refresh its status and try again.");}
    finally {cancelBusy.current=false;setCancellingList(false);}
  }

  async function approveAndDispatch() {
    if (!list || !canReview || approving || cancellingList || items.length === 0) return;

    const confirmed = window.confirm(
      list.list_type === "maintenance"
        ? `Approve and send ${list.reference} to ${list.repair_company || "the repair company"}? The selected items are already in Maintenance and will remain unavailable.`
        : list.list_type === "transfer_in" ? `Approve ${list.reference} for return to Dubai? Equipment stays In KSA until you mark it Received in Dubai.`
        : `Approve and dispatch ${list.reference}? The selected equipment will become unavailable immediately.`,
    );
    if (!confirmed) return;

    const actionListId = list.id;
    const actionOwner = getUserId();
    const stillCurrent = () => dispatchContext.current.listId === actionListId
      && dispatchContext.current.owner === actionOwner && getUserId() === actionOwner;
    setDispatchIssues([]);

    setApproving(true);
    setError("");
    setMessage("");

    try {
      const { data, error: approvalError } = await supabase.rpc(
        "approve_and_dispatch_equipment_list",
        { p_list_id: list.id },
      );

      if (approvalError) throw approvalError;

      if (!stillCurrent()) return;

      const result = (data ?? {}) as {
        status?: EquipmentListStatus;
        approved_at?: string;
        approved_by?: string;
      };

      setList((current) =>
        current
          ? {
              ...current,
              status: result.status || "active",
              approved_at: result.approved_at || new Date().toISOString(),
              approved_by: result.approved_by || null,
            }
          : current,
      );
      setItems((current) =>
        current.map((item) => ({
          ...item,
          approved_quantity: item.requested_quantity,
        })),
      );
      setReviewPicker(null);
      setMessage(
        list.list_type === "maintenance"
          ? "Approved and sent for repair. The list is now in Maintenance Active."
          : list.list_type === "transfer_out" ? "Dispatched. Inter-branch stock stays In Transit until the destination confirms Received."
          : list.list_type === "transfer_in" ? (result.status === "closed" ? "Custom list approved. No inventory receipt is required." : "Approved. Equipment stays In KSA until Received in Dubai.")
          : "Approved and dispatched. Inventory availability has been updated.",
      );
      if (list.list_type === "maintenance") {
        await refreshMaintenanceRequests();
        window.dispatchEvent(
          new CustomEvent("hems:maintenance-requests-change"),
        );
      }

      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LISTS_EVENT, {
          detail: { listId: list.id, status: result.status || "active" },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
          detail: { listId: list.id },
        }),
      );
    } catch (approvalError: any) {
      console.error("approve equipment list error", approvalError);
      if (!stillCurrent()) return;
      setError(
        approvalError?.message ||
          "Approval failed. Refresh the list and check equipment availability.",
      );
      if (isSerialAvailabilityError(approvalError) && list.list_type !== "maintenance" && list.list_type !== "transfer_in") {
        try {
          const issues = await readDispatchUnitIssues(supabase, items, isOffline);
          if (!stillCurrent()) return;
          setDispatchIssues(issues);
          setError(issues.length
            ? "Dispatch was not completed. Review the highlighted units below (current status). No equipment was dispatched."
            : `${approvalError.message} Refresh the list to review the latest reservation and unit status.`);
        } catch {
          // Keep the original RPC error if diagnostics are offline or denied.
          if (stillCurrent()) setError(`${approvalError.message} Unit details could not be checked. Refresh and try again.`);
        }
      }
    } finally {
      if (stillCurrent()) setApproving(false);
    }
  }

  if (loading) {
    return (
      <div className="w-full rounded-2xl border border-gray-200 bg-white px-5 py-8 text-sm text-gray-500">
        <div className="flex items-center gap-2">
          <Loader2 size={16} className="animate-spin" />
          Loading equipment list...
        </div>
      </div>
    );
  }

  if (!list) {
    return (
      <div className="w-full rounded-2xl border border-gray-200 bg-white p-6">
        <div className="text-base font-bold text-gray-900">List not found</div>
        <div className="mt-1 text-sm text-red-600">
          {error || "This equipment list is unavailable."}
        </div>
        <Link
          href="/inventory"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-3 py-1.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft size={12} />
          Inventory
        </Link>
      </div>
    );
  }

  const dates = scheduleRows(list);
  const isLocalEventList = list.list_type === "local_event";
  const showReturnQuantities = showActiveReturnQuantities(list) || Boolean(list?.status==="closed"&&["local_event","dry_hire"].includes(list.list_type)&&items.some(item=>missingCount(item.missing_quantity)>0));
  const localEventTitle = list.event_name?.trim() || "Event";
  const localEventMeta = [list.reference, list.venue?.trim()]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="w-full space-y-3">
      {reviewPicker ? (
        <EquipmentListUnitPicker
          list={list}
          item={reviewPicker.item}
          category={reviewPicker.category}
          subcategory={reviewPicker.subcategory}
          allowPendingReview
          onClose={() => setReviewPicker(null)}
          onAdded={(count) => {
            setReviewPicker(null);
            setMessage(
              `${count} unit${count === 1 ? "" : "s"} added to the list.`,
            );
            void refreshItems();
          }}
        />
      ) : null}

      {returnDialog ? (
        <ReturnQuantityDialog
          item={returnDialog.item}
          remaining={returnDialog.remaining}
          okQuantity={returnOkQuantity}
          allowMaintenance={list.list_type === "transfer_in"}
          toMaintenance={returnToMaintenance}
          onMaintenanceChange={setReturnToMaintenance}
          saving={returningItemId === returnDialog.item.id}
          onOkQuantityChange={setReturnOkQuantity}
          onClose={() => {
            if (!returningItemId) setReturnDialog(null);
          }}
          onConfirm={() =>
            void receiveReturn(
              returnDialog.item,
              returnOkQuantity,
              returnToMaintenance,
            )
          }
        />
      ) : null}

      {maintenanceReceipt&&maintenanceReceipt.list_id===list.id?<MaintenanceReceiptDialog
        key={`${list.id}:${maintenanceReceipt.id}`} request={maintenanceReceipt} reference={list.reference} allowed={canReceiveMaintenance}
        onClose={()=>setMaintenanceReceipt(null)} onRefresh={refreshMaintenanceRequests}
        onSaved={async()=>{
          window.dispatchEvent(new CustomEvent("hems:maintenance-requests-change"));
          if(!await refreshMaintenanceRequests())return false;
          setMaintenanceReceipt(null);setMessage("Receipt saved. Received equipment is awaiting test; the remainder stays at the repair company.");return true;
        }}/>:null}

      {correctionItem && correctionItem.list_id === list.id ? (
        <ReceivedCorrectionDialog key={`${list.id}:${correctionItem.id}`} list={list} item={correctionItem}
          onClose={() => setCorrectionItem(null)}
          onSaved={() => void refreshAfterReceiptCorrection(true)}
          onRefresh={() => void refreshAfterReceiptCorrection(false)} />
      ) : null}

      {missingItems?.length && missingItems[0].list_id===list.id ? <MissingEquipmentDialog
        key={`${list.id}:${missingItems[0].id}`} mode="mark" list={list} items={missingItems}
        onClose={()=>setMissingItems(null)} onSaved={()=>void refreshAfterMissing(true)} onRefresh={()=>void refreshAfterMissing(false)}/> : null}

      {customItemOpen && !isMaintenanceList ? (
        <CustomItemDialog
          saving={addingCustomItem}
          onClose={() => {
            if (!addingCustomItem) setCustomItemOpen(false);
          }}
          onAdd={(input) => void addCustomItem(input)}
        />
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className={`p-4 sm:p-5 ${headerStyles.headerPadding}`}>
        <div className={`flex flex-wrap items-start justify-between gap-3 ${headerStyles.headingLayout}`}>
          <div className="min-w-0">
            <Link
              href="/inventory"
              className={`mb-3 inline-flex items-center gap-1 text-[10px] font-medium text-gray-500 hover:text-red-600 ${headerStyles.backLink}`}
            >
              <ArrowLeft size={11} />
              Inventory
            </Link>

            <CompactListHeading
              reference={list.reference}
              typeLabel={equipmentListTypeLabel(list.list_type)}
              title={isLocalEventList ? localEventTitle : equipmentListTypeLabel(list.list_type)}
              details={isLocalEventList ? list.venue?.trim() || "" : equipmentListSummary(list)}
              statusLabel={displayedStatusLabel(list)}
              statusClassName={statusClass(list.status)}
              dates={dates}
            />

            <div className={headerStyles.desktopHeading}>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">
                {isLocalEventList ? localEventTitle : list.reference}
              </h1>
              <span
                className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${statusClass(
                  list.status,
                )}`}
              >
                {displayedStatusLabel(list)}
              </span>
            </div>

            <div className="mt-1 text-xs font-medium text-gray-500">
              {isLocalEventList
                ? localEventMeta
                : `${equipmentListTypeLabel(list.list_type)} · ${equipmentListSummary(list)}`}
            </div>
            </div>
          </div>

          <div className={`flex max-w-full flex-wrap items-center justify-end gap-2 ${headerStyles.actions}`}>
            <LocalEventHeaderEdit key={`${list.id}:${currentUserId}`} list={list} owner={projectReadOnly?"":currentUserId} role={currentRole}
              onSaved={fields=>void refreshAfterEventHeader(true,fields)} onRefresh={()=>void refreshAfterEventHeader(false)}/>
            <DryHireHeaderEdit key={`dry-hire:${list.id}:${currentUserId}`} list={list} owner={projectReadOnly?"":currentUserId} role={currentRole}
              onSaved={fields=>void refreshAfterEventHeader(true,fields)} onRefresh={()=>void refreshAfterEventHeader(false)}/>
            {canShareDraft ? (
              <EquipmentDraftShareButton list={list} onSaved={(userIds) => {
                listReadVersion.current += 1;
                setList(current => current && current.id === list.id
                  ? { ...current, shared_with: userIds } : current);
                setMessage("Draft sharing updated.");
              }} />
            ) : null}
            <button
              type="button"
              onClick={() => void shareList()}
              aria-label="Share PDF"
              title="Share PDF"
              disabled={Boolean(pdfAction) || rackRowsLoading}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-[10px] font-semibold text-gray-700 transition hover:border-black hover:text-black disabled:opacity-40"
            >
              {pdfAction === "share" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Share2 size={12} />
              )}
              <span>Share PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void downloadPdf()}
              aria-label="Download PDF"
              title="Download PDF"
              disabled={Boolean(pdfAction) || rackRowsLoading}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-[10px] font-semibold text-gray-700 transition hover:border-black hover:text-black disabled:opacity-40"
            >
              {pdfAction === "download" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Download size={12} />
              )}
              <span>PDF</span>
            </button>

            {canDeleteDraft ? (
              <>
                <button
                  type="button"
                  onClick={() => void deleteDraftList()}
                  aria-label="Delete draft"
                  title="Delete draft"
                  disabled={deletingList}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-[10px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-40"
                >
                  {deletingList ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Trash2 size={12} />
                  )}
                  <span>Delete</span>
                </button>

                {canSubmitDraft ? (
                  <button
                    type="button"
                    onClick={() => void submitForApproval()}
                    aria-label={submitting ? "Submitting..." : "Submit for approval"}
                    title="Submit for approval"
                    disabled={submitting || savingDraftOrder || pendingCustomEdits > 0 || items.length === 0}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-[10px] font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {submitting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Send size={13} />
                    )}
                    <span>{submitting ? "Submitting..." : "Submit"}</span>
                  </button>
                ) : null}
              </>
            ) : null}

            {canReview ? <button type="button" onClick={() => void cancelPendingList()}
              aria-label={cancellingList ? "Cancelling…" : "Cancel List"} title="Cancel List"
              disabled={cancellingList || approving || savingDraftOrder || pendingCustomEdits>0}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700 disabled:opacity-40">
              {cancellingList ? <Loader2 size={13} className="animate-spin"/> : <X size={13}/>} <span>{cancellingList ? "Cancelling…" : "Cancel List"}</span>
            </button> : null}

            {canReview ? (
              <button
                type="button"
                onClick={() => void approveAndDispatch()}
                aria-label={approving ? "Approving..." : isMaintenanceList ? "Approve & Send" : list.list_type === "transfer_in" ? "Approve Transfer In" : "Approve & Dispatch"}
                title={isMaintenanceList ? "Approve & Send" : list.list_type === "transfer_in" ? "Approve Transfer In" : "Approve & Dispatch"}
                disabled={approving || cancellingList || items.length === 0}
                className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-[11px] font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {approving ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <ShieldCheck size={14} />
                )}
                <span>{approving
                  ? "Approving..."
                  : isMaintenanceList
                    ? "Approve & Send"
                    : list.list_type === "transfer_in" ? "Approve Transfer In" : "Approve & Dispatch"}</span>
              </button>
            ) : null}
          </div>
        </div>

        </div>

        <div className={`grid grid-cols-2 gap-px border-t border-gray-200 bg-gray-200 lg:grid-cols-4 ${headerStyles.desktopGrid}`}>
          <InfoCard label="Type" value={equipmentListTypeLabel(list.list_type)} />
          <InfoCard label="Details" value={equipmentListSummary(list)} />
          {dates.map((row) => (
            <InfoCard key={row.label} label={row.label} value={row.value} />
          ))}
        </div>

        {list.notes ? (
          <div className={`border-t border-gray-200 bg-gray-50 px-4 py-3 sm:px-5 ${headerStyles.notes}`}>
            <div className="text-[9px] font-bold uppercase tracking-wider text-gray-400">
              Notes
            </div>
            <div className="mt-1 whitespace-pre-wrap text-[11px] leading-5 text-gray-700">
              {list.notes}
            </div>
          </div>
        ) : null}

        <div className={`flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-200 px-4 py-2.5 text-[9px] text-gray-400 sm:px-5 ${headerStyles.audit}`}>
          <span>Created by {list.created_by_name || "Unknown"}</span>
          {sharedDraft ? <span className="font-semibold text-blue-700">Shared with you</span> : null}
          <span>{formatDateTime(list.created_at)}</span>
          {list.submitted_at ? (
            <span>Submitted {formatDateTime(list.submitted_at)}</span>
          ) : null}
        </div>
      </div>

      {list.branch_transfer_id ? <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-[11px] text-blue-900">
        <div className="font-bold">{list.list_type === "transfer_out" ? (list.status === "closed" ? "Received at destination" : "In Transit") : "Incoming branch transfer"}</div>
        <p className="mt-1">{list.from_location_name} → {list.destination_name}. The destination branch confirms Received when equipment arrives.</p>
      </div> : null}
      {!list.branch_transfer_id && list.list_type === "transfer_out" && (list.status === "closed" || ["active", "partially_returned"].includes(list.status)) ? (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-[11px] text-blue-900">
          <div className="font-bold">Delivery note</div>
          <p className="mt-1">Saved shipment history. Select equipment to return through Equipment in KSA and Transfer In.</p>
          {list.status !== "closed" && isManager ? <button type="button" disabled={syncingTransfer}
            onClick={() => void syncTransferOut()} className="mt-3 min-h-11 rounded-xl bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">
            {syncingTransfer ? "Syncing…" : "Sync dispatched stock & save note"}</button> : null}
        </div>
      ) : null}

      {list.status === "cancelled" ? <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">This list was cancelled before dispatch. Its equipment and notes remain saved for reference.</div> : null}

      {canAppendDispatchedList(list, isManager) ? (
        <div className="flex flex-wrap items-center gap-3"><button type="button" className="inline-flex items-center gap-2 self-start rounded-xl bg-black px-4 py-2 text-xs font-bold text-white"
          onClick={() => {
            localStorage.setItem(ACTIVE_EQUIPMENT_LIST_KEY, list.id);
            window.dispatchEvent(new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, { detail: { listId: list.id } }));
            router.push("/inventory");
          }}><Plus size={14} /> Add items</button><span className="text-[10px] text-gray-500">New additions are dispatched immediately.</span></div>
      ) : null}
      {list.status === "pending" ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          <Clock3 size={17} className="mt-0.5 shrink-0" />
          <div>
            <div className="text-[11px] font-bold">
              {canReview
                ? "Warehouse review"
                : "Waiting for warehouse approval"}
            </div>
            <div className="mt-0.5 text-[10px] leading-4 text-amber-700">
              {["local_event","dry_hire","transfer_out","internal_use"].includes(list.list_type)
                ? canReview
                  ? "Equipment is Reserved. Review quantities and serial numbers, then approve and dispatch."
                  : "Equipment is Reserved until warehouse dispatch or cancellation."
                : canReview
                  ? "Check the equipment quantities and serial numbers, make any needed changes, then approve and dispatch."
                  : "Waiting for warehouse approval. The existing repair/KSA workflow is unchanged."}
            </div>
          </div>
        </div>
      ) : null}

      {isInternalUse ? (
        <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-blue-900">
          <BriefcaseBusiness size={17} className="mt-0.5 shrink-0" />
          <div>
            <div className="text-[11px] font-bold">Internal Use</div>
            <div className="mt-0.5 text-[10px] leading-4 text-blue-700">
              Everyone can view this list. Only Warehouse and Admin users can
              edit its equipment.
            </div>
          </div>
        </div>
      ) : null}

      {list.list_type !== "transfer_out" && (list.status === "active" || list.status === "partially_returned") ? (
        <div
          className={`flex items-start gap-3 rounded-2xl border px-4 py-3 ${
            isMaintenanceList
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-blue-200 bg-blue-50 text-blue-900"
          }`}
        >
          {isMaintenanceList ? (
            <Wrench size={17} className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
          )}
          <div>
            <div className="text-[11px] font-bold">
              {isMaintenanceList
                ? "Maintenance Active"
                : list.list_type === "transfer_in" ? `Incoming from ${list.from_location_name || "another branch"}` : "Approved equipment list"}
            </div>
            <div
              className={`mt-0.5 text-[10px] leading-4 ${
                isMaintenanceList ? "text-amber-700" : "text-blue-700"
              }`}
            >
              {isMaintenanceList
                ? `Equipment is at ${list.repair_company || "the repair company"}. Warehouse marks it Received, then Admin or the department Head confirms Tested.`
                : list.list_type === "transfer_in" ? `Mark each item Received only when it arrives in ${list.branch_id === "ksa" ? "KSA" : "Dubai"}. Equipment stays In Transit until then.` : "This list is active and its equipment movement is being tracked."}
            </div>
          </div>
        </div>
      ) : null}

      {isMaintenanceList && maintenanceRequests.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white">
          <div className="flex items-start gap-3 border-b border-amber-100 bg-amber-50 px-4 py-3 sm:px-5">
            <Wrench size={16} className="mt-0.5 shrink-0 text-amber-700" />
            <div>
              <div className="text-[11px] font-bold text-amber-950">
                Repair Progress
              </div>
              <div className="mt-0.5 text-[9px] leading-4 text-amber-700">
                Received items stay unavailable until Admin or the relevant
                department Head confirms testing.
              </div>
            </div>
          </div>

          <div className="divide-y divide-gray-100">
            {maintenanceRequests.filter(request=>activeListFilter === "all" || visibleActiveLineIds.has(request.list_item_id)).map((request) => {
              const received = Number(request.received_quantity) || 0;
              const tested = Number(request.tested_quantity) || 0;
              const total = Number(request.quantity) || 0;
              const busy = maintenanceActionId === request.id;
              const awaitingTest = Math.max(0, received - tested);
              const atRepair = Math.max(0,total-received);

              return (
                <div
                  key={request.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-bold text-gray-900 sm:text-[11px]">
                      {request.display_name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[8px] font-medium text-gray-500 sm:text-[9px]">
                      {request.serial_number ? (
                        <span className="rounded-md bg-gray-100 px-1.5 py-0.5">
                          {request.serial_number}
                        </span>
                      ) : null}
                      <span>{total} unit{total === 1 ? "" : "s"}</span>
                      <span>·</span>
                      <span>{received}/{total} Received</span>
                      <span>·</span>
                      <span>{tested}/{total} Tested</span>
                      {atRepair>0?<><span>·</span><span>{atRepair} at repair company</span></>:null}
                      {awaitingTest>0?<><span>·</span><span>{awaitingTest} awaiting test</span></>:null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {request.report_href ? (
                      <Link
                        href={`${request.report_href}${
                          request.report_href.includes("?") ? "&" : "?"
                        }maintenanceRequest=${encodeURIComponent(request.id)}`}
                        className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-[9px] font-semibold text-gray-700 hover:border-black"
                      >
                        Open Report
                      </Link>
                    ) : null}

                    {atRepair>0 && ['sent','received'].includes(request.status) && canReceiveMaintenance ? (
                      <button
                        type="button"
                        onClick={() => void receiveMaintenanceItem(request)}
                        disabled={Boolean(maintenanceActionId||maintenanceReceipt)}
                        className="inline-flex items-center gap-1 rounded-lg bg-black px-2.5 py-1.5 text-[9px] font-bold text-white hover:bg-gray-800 disabled:opacity-50"
                      >
                        {busy ? <Loader2 size={10} className="animate-spin" /> : null}
                        Received
                      </button>
                    ) : null}

                    {awaitingTest > 0 && canTestMaintenance(request) ? (
                      <button
                        type="button"
                        onClick={() => void testMaintenanceItem(request)}
                        disabled={Boolean(maintenanceActionId||maintenanceReceipt)}
                        className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-2.5 py-1.5 text-[9px] font-bold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 size={10} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={10} />
                        )}
                        Tested
                      </button>
                    ) : null}

                    {request.status === "received" &&
                    !canTestMaintenance(request) ? (
                      <span className="rounded-lg bg-violet-100 px-2.5 py-1.5 text-[9px] font-semibold text-violet-800">
                        Received · Awaiting Test
                      </span>
                    ) : null}

                    {request.status === "resolved" ? (
                      <span className="rounded-lg bg-green-100 px-2.5 py-1.5 text-[9px] font-semibold text-green-800">
                        Tested · Available
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <ReservationReadStatus listId={listId} />
      {message ? (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-[11px] font-medium text-green-800">
          {message}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[11px] font-medium text-red-700">
          {error}
          {dispatchIssues.length > 0 ? <ul className="mt-2 space-y-2">
            {dispatchIssues.map((issue) => <li key={issue.itemId}>
              <button type="button" className="text-left underline underline-offset-2"
                onClick={() => { const row = document.getElementById(`dispatch-unit-${issue.itemId}`); row?.scrollIntoView({ behavior: "smooth", block: "center" }); row?.focus({ preventScroll: true }); }}>
                <strong>{issue.name}</strong> · {issue.label} — {issue.status}
              </button>
            </li>)}
          </ul> : null}
        </div>
      ) : null}

      {pdfPhotoWarnings.length > 0 ? (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] text-amber-900">
          <strong>{pdfPhotoWarnings.length} PDF photo{pdfPhotoWarnings.length === 1 ? " is" : "s are"} missing or could not be loaded.</strong>
          <details className="mt-1"><summary className="cursor-pointer font-semibold">Show equipment</summary><p className="mt-1 break-words">{pdfPhotoWarnings.join(" · ")}</p></details>
          <p className="mt-1 text-[10px]">These photos could not be downloaded or converted. Retry the export; the photo host may be unavailable. The PDF still includes the photos that could be loaded.</p>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
              <PackageCheck size={16} />
              Equipment
            </div>
            {savingDraftOrder ? (
              <div role="status" className="mt-1 text-[10px] text-red-600">
                Saving order…
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {canChangeItems ? (
              <button type="button" onClick={() => {
                localStorage.setItem(ACTIVE_EQUIPMENT_LIST_KEY, list.id);
                window.dispatchEvent(new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, {
                  detail: { listId: list.id },
                }));
                router.push("/inventory");
              }} className="inline-flex items-center gap-1.5 rounded-xl bg-black px-3 py-2 text-[10px] font-semibold text-white">
                <Plus size={12} /> Add equipment
              </button>
            ) : null}
            {canChangeItems && !isMaintenanceList ? (
              <button
                type="button"
                onClick={() => setCustomItemOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2 text-[10px] font-semibold text-gray-700 transition hover:border-black hover:text-black"
              >
                <FilePlus2 size={12} />
                Add Custom Item
              </button>
            ) : null}
          </div>
        </div>

        {isDraft && canReorderDraft && draggingCustomItem ? (
          <div className="hidden sm:block border-t border-red-100 bg-red-50/40 px-4 py-3 sm:px-5">
            <div className="mb-2 text-[10px] font-semibold text-gray-600">Drop custom item into a category</div>
            <div className="flex flex-wrap gap-2">
              {["Lighting", "Video", "Rigging", "Audio", "Power", "Other"].map((label) => {
                const category = label.toLowerCase();
                return <div key={category} data-draft-category-drop={category}
                  onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDraftCategoryDrop(category); }}
                  onDragLeave={() => setDraftCategoryDrop(null)}
                  onDrop={(event) => { event.preventDefault(); event.stopPropagation(); dropCustomCategory(category); }}
                  className={`rounded-xl border px-4 py-3 text-[11px] font-semibold ${draftCategoryDrop === category ? "border-red-500 bg-red-100 text-red-700" : "border-gray-200 bg-white text-gray-700"}`}>
                  {label}
                </div>;
              })}
            </div>
          </div>
        ) : null}

        {showActivePdfColumns(list) ? <div role="group" aria-label="Filter active equipment" className="flex flex-wrap gap-2 border-t border-gray-100 px-4 py-3 sm:px-5">
          {(["all","out","received","missing"] as const).map(filter=><button key={filter} type="button"
            aria-pressed={activeListFilter === filter} disabled={Boolean(pdfAction)}
            onClick={()=>{setActiveListFilter(filter);setError("");setPdfPhotoWarnings([]);}}
            className={`min-h-8 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${activeListFilter === filter
              ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"}`}>
            {ACTIVE_LIST_FILTER_LABELS[filter]}
          </button>)}
          <span className="self-center text-[10px] text-gray-500">PDF follows this filter</span>
        </div> : null}
        {visibleGroups.length>0&&!showReturnQuantities?<div className={listRowsStyles.header} data-list-column-head><span>Items</span><span>Qty</span></div>:null}
        {visibleGroups.length === 0 ? (
          <div className="m-4 rounded-xl border border-dashed border-gray-300 px-4 py-12 text-center">
            <div className="text-sm font-semibold text-gray-700">{activeListFilter === "all" ? "List is empty" : `No ${ACTIVE_LIST_FILTER_LABELS[activeListFilter]} items`}</div>
            <div className="mt-1 text-[11px] text-gray-500">
              {activeListFilter === "all" ? "Select this Draft in the left sidebar, then add equipment from inventory." : "Choose All to see the complete list."}
            </div>
          </div>
        ) : showReturnQuantities ? (
          <ActiveListEquipmentTable key={`${list.id}:${currentUserId}`} list={list} groups={visibleGroups} manager={isManager}
            canReceive={canReceiveReturns} busy={Boolean(returningItemId || correctionItem || returnDialog || missingItems || bulkReceiving)} receivingItemId={returningItemId}
            onReceiveSerials={receiveSerialBatch} onRefresh={()=>void refreshSerialReceiptSelection()}
            hiddenSerialPdfKeys={hiddenUnitGroupKeys} onToggleSerialPdf={toggleUnitGroupVisibility}
            onReceive={(item) => {
              if (isOffline()) { setError("The app is offline. Connect before receiving equipment."); return; }
              if (item.inventory_record_type === "unit") void receiveReturn(item, 1);
              else openQuantityReturn(item);
            }} onCorrect={setCorrectionItem} onMissing={(candidates)=>{
              if(isOffline()){setError("The app is offline. Connect before marking Missing.");return;}
              const eligible=candidates.filter(item=>canMarkMissing(list,item,isManager));if(eligible.length)setMissingItems(eligible);
            }}
            presentGroup={(group) => {
              const item = group.items[0];
              const generic = item.inventory_record_type === "matrix_model" || item.metadata?.matrix_source === "generic";
              const section=listSection(item,sectionCatalog);
              const contents = item.inventory_record_type === "matrix_model" && metadataText(item, "item_type") === "rack"
                ? rackRowsByModel[item.inventory_record_id] || [] : [];
              return {
                ...equipmentDisplayParts(item, group.displayName),
                category:section.label,sectionKey:section.key,
                photoUrl: metadataText(item, "photo_url"),
                description: draftDescriptions[draftDescriptionKey(item)] || "",
                secondary: [group.blockName && !generic ? `Block: ${group.blockName}` : "", metadataText(item, "notes")].filter(Boolean).join(" · "),
                rackContents: contents.map(row => `${Math.max(0, Number(row.total_qty) || 0)} × ${row.cable_length}`).join(" · "),
              };
            }} />
        ) : (
          <div className="divide-y divide-gray-100 border-t border-gray-100">
            {visibleGroups.map((group, groupIndex) => {
              const quantity = group.items.reduce(
                (total, item) => total + (item.requested_quantity || 0),
                0,
              );
              const firstItem = group.items[0];
              const isMatrixRow =
                firstItem.inventory_record_type === "matrix_row";
              const isGenericMatrixModel =
                firstItem.inventory_record_type === "matrix_model";
              const isGenericMatrixRow =
                isMatrixRow && firstItem.metadata?.matrix_source === "generic";
              const isGenericMatrix =
                isGenericMatrixModel || isGenericMatrixRow;
              const isMatrixChildCollection =
                !group.flatCable && isGenericMatrixRow && Boolean(firstItem.parent_record_id);
              const isCustomItem =
                firstItem.inventory_record_type === "item";
              const isSerializedGroup =
                firstItem.inventory_record_type === "unit";
              const canReceiveFixtureGroup = isSerializedGroup && isBranchSerialReceipt(list)
                && canBatchReceiveSerials(list,isManager&&canReceiveReturns)
                && group.items.some(item => isLightingFixtureSerial(item) && isOutstandingSerial(item));
              const showUnitDetails =
                !hiddenUnitGroupKeys.has(group.key);
              const isRackModel =
                isGenericMatrixModel &&
                metadataText(firstItem, "item_type") === "rack";
              const rackRows = isRackModel
                ? rackRowsByModel[firstItem.inventory_record_id] || []
                : [];
              const isQuantityRecord =
                isMatrixRow || isGenericMatrix || isCustomItem;
              const canEditQuantity = Boolean(
                canChangeItems &&
                  isQuantityRecord &&
                  !isMatrixChildCollection,
              );
              const groupSquareMetres = group.items.reduce((total, item) => {
                const value = Number(item.metadata?.actual_sqm);
                return total + (Number.isFinite(value) ? value : 0);
              }, 0);
              const hasSquareMetreQuantity =
                isMatrixRow && !isGenericMatrix && groupSquareMetres > 0;
              const displayParts = equipmentDisplayParts(
                firstItem,
                group.displayName,
              );
              const cabinetArea = Number(
                firstItem.metadata?.cabinet_area_sqm,
              );
              const hasCabinetArea =
                Number.isFinite(cabinetArea) && cabinetArea > 0;
              const quantityText = hasSquareMetreQuantity
                ? formatSquareMetres(groupSquareMetres)
                : formatUnitQuantity(quantity);
              const category = metadataText(firstItem, "category");
              const subcategory = metadataText(firstItem, "subcategory");
              const currentCategoryLabel = categoryLabel(category);
              const currentSection=listSection(firstItem,sectionCatalog);
              const previousSection=groupIndex>0?listSection(visibleGroups[groupIndex-1].items[0],sectionCatalog):null;
              const sourceItemId =
                metadataText(firstItem, "item_id") || firstItem.parent_record_id || "";
              const photoUrl = metadataText(firstItem, "photo_url");
              const canPickUnits = Boolean(
                list.list_type !== "transfer_in" &&
                canChangeItems &&
                  firstItem.inventory_record_type === "unit" &&
                  category &&
                  subcategory &&
                  sourceItemId,
              );

              return (
                <Fragment key={group.key}>
                {currentSection.key !== previousSection?.key ? (
                  <div data-list-section={currentSection.key} className="bg-gray-50 px-4 py-1 text-[9px] font-bold uppercase tracking-wide text-gray-600 sm:px-5">
                    {currentSection.label}
                  </div>
                ) : null}
                <div
                  data-draft-equipment-group={group.key}
                  onDragOver={(event) => {
                    if (!canReorderDraft || !dragGroupKey || dragGroupKey === group.key) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    const rect = event.currentTarget.getBoundingClientRect();
                    setDraftDrop({ key: group.key, position: event.clientY < rect.top + rect.height / 2 ? "before" : "after" });
                  }}
                  onDragLeave={(event) => {
                    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                    setDraftDrop((current) => current?.key === group.key ? null : current);
                  }}
                  onDrop={(event) => {
                    if (!canReorderDraft || !dragGroupKey) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    void saveDraftGroupOrder(group.key, event.clientY < rect.top + rect.height / 2 ? "before" : "after", currentCategoryLabel.toLowerCase());
                  }}
                  className={`relative px-3 py-1.5 transition hover:bg-gray-50 sm:px-5 ${dispatchIssues.some((issue) => group.items.some((item) => item.id === issue.itemId)) ? "bg-red-50 ring-1 ring-inset ring-red-300" : ""} ${dragGroupKey === group.key ? "opacity-50" : ""}`}
                >
                  {dispatchIssues.filter((issue) => group.items.some((item) => item.id === issue.itemId)).map((issue) => (
                    <p key={issue.itemId} id={`dispatch-unit-${issue.itemId}`} tabIndex={-1}
                      className="mb-2 break-words rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-semibold text-red-700 outline-none focus:ring-2 focus:ring-red-400">
                      {issue.name} · {issue.label} — {issue.status}
                    </p>
                  ))}
                  {draftDrop?.key === group.key ? <div aria-hidden="true" data-draft-drop-line={draftDrop.position}
                    className={`pointer-events-none absolute inset-x-3 z-40 h-0.5 rounded-full bg-red-500 ${draftDrop.position === "before" ? "top-0" : "bottom-0"}`} /> : null}
                  <div className="flex items-start gap-3">
                    {canReorderDraft ? <button type="button" draggable
                      aria-label={`Reorder ${group.displayName}`} title="Drag to reorder"
                      onDragStart={(event) => {
                        if (!window.matchMedia("(min-width: 640px)").matches || draftOrderBusy.current) { event.preventDefault(); return; }
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", group.key);
                        setDragGroupKey(group.key);
                      }}
                      onDragEnd={clearDraftDrag}
                      className="hidden sm:flex h-9 w-6 shrink-0 cursor-grab items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-red-500 active:cursor-grabbing">
                      <GripVertical size={16} aria-hidden="true" />
                    </button> : null}
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={group.displayName}
                        className="h-8 w-8 shrink-0 rounded-md border border-gray-100 bg-white object-cover"
                      />
                    ) : (
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-gray-100 text-gray-400">
                        <PackageCheck size={16} />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className={canReceiveFixtureGroup ? `${listRowsStyles.row} ${listRowsStyles.shipmentRow}` : listRowsStyles.row}>
                        <div className={listRowsStyles.details}>
                          {isDraft && canEditDraft && firstItem.metadata?.custom_item === true ? (
                            <CustomDraftItemInline key={firstItem.id} name={firstItem.display_name}
                              notes={metadataText(firstItem, "notes")} disabled={savingDraftOrder || submitting}
                              onSave={(input) => saveCustomItemInline(firstItem, input)} />
                          ) : (
                          <div
                            className="truncate text-[12px] text-gray-900 sm:text-[13px]"
                            title={displayParts.primaryName}
                          >
                            {displayParts.brand ? (
                              <>
                                <span className="font-bold">
                                  {displayParts.brand}
                                </span>
                                {displayParts.model ? (
                                  <span className="font-normal text-gray-800">
                                    {` ${displayParts.model}`}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span
                                className={
                                  isGenericMatrix || isCustomItem
                                    ? "font-semibold"
                                    : "font-normal"
                                }
                              >
                                {displayParts.primaryName}
                              </span>
                            )}
                          </div>
                          )}
                          {draftDescriptions[draftDescriptionKey(firstItem)] ? (
                            <div data-draft-description className="mt-1 whitespace-pre-wrap break-words text-[10px] font-normal leading-relaxed text-gray-500 sm:text-[11px]">
                              {draftDescriptions[draftDescriptionKey(firstItem)]}
                            </div>
                          ) : null}
                          {displayParts.cabinetDetail ? (
                            <div className="mt-0.5 truncate text-[8px] font-normal text-slate-600 sm:text-[9px]">
                              {displayParts.cabinetDetail}
                            </div>
                          ) : null}
                          {group.blockName && !isGenericMatrix ? (
                            <div className="mt-0.5 text-[9px] text-gray-500">
                              Block: {group.blockName}
                            </div>
                          ) : null}
                          {!(isDraft && canEditDraft && firstItem.metadata?.custom_item === true) && isCustomItem && metadataText(firstItem, "notes") ? (
                            <div className="mt-0.5 text-[9px] text-gray-500">{metadataText(firstItem, "notes")}</div>
                          ) : null}
                          {isRackModel && showUnitDetails && rackRows.length > 0 ? (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {rackRows.map((row) => {
                                const rowQuantity = Math.max(
                                  0,
                                  Number(row.total_qty) || 0,
                                );

                                return (
                                  <span
                                    key={row.id}
                                    className="max-w-full truncate rounded-md bg-gray-100 px-1.5 py-0.5 text-[7px] font-medium text-gray-600 sm:text-[8px]"
                                    title={`${rowQuantity} × ${row.cable_length}`}
                                  >
                                    {rowQuantity} × {row.cable_length}
                                  </span>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>

                          {!isMatrixChildCollection ? (
                          <div className={listRowsStyles.quantity}>
                            {canEditQuantity ? (
                              <div className="flex items-center justify-end gap-1">
                                <input
                                  key={`${firstItem.id}:${firstItem.requested_quantity}:${groupSquareMetres}:${quantityInputVersion}`}
                                  type="number"
                                  min={
                                    hasSquareMetreQuantity && hasCabinetArea
                                      ? cabinetArea
                                      : 1
                                  }
                                  step={
                                    hasSquareMetreQuantity && hasCabinetArea
                                      ? cabinetArea
                                      : 1
                                  }
                                  defaultValue={
                                    hasSquareMetreQuantity
                                      ? Number(groupSquareMetres.toFixed(3))
                                      : firstItem.requested_quantity
                                  }
                                  disabled={updatingItemId === firstItem.id}
                                  onFocus={() => {
                                    if (quantityError?.itemId === firstItem.id) {
                                      setQuantityError(null);
                                    }
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                      event.preventDefault();
                                      event.currentTarget.blur();
                                    }
                                  }}
                                  onBlur={(event) =>
                                    void updateItemQuantity(
                                      firstItem,
                                      Number(event.currentTarget.value),
                                      hasSquareMetreQuantity ? "sqm" : "units",
                                    )
                                  }
                                  aria-label={`Quantity for ${group.displayName}`}
                                  className="h-7 w-16 rounded-lg border border-gray-300 bg-white px-2 text-right text-[10px] font-bold text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
                                />
                                {hasSquareMetreQuantity?<span className="whitespace-nowrap text-[8px] font-semibold text-gray-600">SQM</span>:null}
                                {updatingItemId === firstItem.id ? (
                                  <Loader2
                                    size={11}
                                    className="animate-spin text-gray-400"
                                  />
                                ) : null}
                              </div>
                            ) : canPickUnits ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setReviewPicker({
                                    item: {
                                      id: sourceItemId,
                                      name: group.displayName,
                                      photo_url: photoUrl || null,
                                      fixture_type:
                                        metadataText(firstItem, "fixture_type") ||
                                        null,
                                    },
                                    category,
                                    subcategory,
                                  })
                                }
                                title="Choose units and serial numbers"
                                aria-label={`Choose units for ${group.displayName}`}
                                className="h-7 min-w-20 rounded-lg border border-gray-300 bg-white px-2 text-right text-[10px] font-bold tabular-nums text-gray-900 transition hover:border-black hover:bg-gray-50"
                              >
                                {formatUnitQuantity(quantity)}
                              </button>
                            ) : showReturnQuantities && !isCustomItem && firstItem.metadata?.custom_item !== true ? (
                              <ActiveListQuantity items={group.items} squareMetres={hasSquareMetreQuantity} />
                            ) : (
                              <span className="whitespace-nowrap text-[11px] font-bold tabular-nums text-gray-900 sm:text-[12px]">
                                {quantityText}
                              </span>
                            )}
                            {quantityError?.itemId === firstItem.id ? (
                              <div
                                role="alert"
                                className="max-w-[260px] rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-left text-[9px] font-semibold leading-4 text-red-700 shadow-sm"
                              >
                                {quantityError.message}
                              </div>
                            ) : null}
                          </div>
                          ) : null}

                        {canReceiveFixtureGroup ? <div className={listRowsStyles.shipmentReceipt}>
                          <ShipmentFixtureReceipt key={`shipment:${list.id}:${currentUserId}:${group.key}`}
                            list={list} items={group.items} title={group.displayName} canReceive={isManager&&canReceiveReturns}
                            busy={Boolean(returningItemId || correctionItem || returnDialog || missingItems || bulkReceiving)}
                            onConfirm={receiveSerialBatch} onRefresh={()=>void refreshSerialReceiptSelection()} />
                        </div> : null}
                        <div className={listRowsStyles.tools}>
                          {canChangeItems && !isMatrixChildCollection && (isMatrixRow || isGenericMatrixModel || isCustomItem) ? (
                            <button type="button" onClick={() => void removeItem(firstItem.id)}
                              disabled={Boolean(removingItemId)} aria-label={`Remove ${group.displayName} from list`}
                              title={`Remove ${group.displayName}`}
                              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                              {removingItemId === firstItem.id ? <Loader2 size={10} className="animate-spin" /> : <X size={10} />}
                            </button>
                          ) : null}
                          {isSerializedGroup && canChangeItems ? (
                            <button type="button" onClick={() => void removeSerializedGroup(group)}
                              disabled={Boolean(removingItemId) || submitting}
                              aria-label={`Remove all ${group.items.length} serial units of ${group.displayName} from list`}
                              title="Remove all serial units of this item"
                              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                              {removingItemId === firstItem.id ? <Loader2 size={10} className="animate-spin" /> : <X size={10} />}
                            </button>
                          ) : null}

                          {!isMatrixChildCollection && !isSerializedGroup && canReceiveReturns
                            && firstItem.inventory_record_type !== "item" && firstItem.metadata?.custom_item !== true
                            && firstItem.approved_quantity > firstItem.returned_ok_quantity + firstItem.returned_maintenance_quantity ? (
                            <button type="button" onClick={() => openQuantityReturn(firstItem)}
                              disabled={Boolean(returningItemId)} title="Received" aria-label={`Receive ${group.displayName}`}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center gap-1 rounded-lg bg-black text-white disabled:opacity-50 sm:w-auto sm:px-2 sm:text-[8px] sm:font-bold">
                              <RotateCcw size={12} /><span className="hidden sm:inline">Received</span>
                            </button>
                          ) : null}
                          <ReceivedCorrectionAction list={list} items={group.items} manager={isManager}
                            disabled={Boolean(returningItemId || correctionItem)} onOpen={setCorrectionItem} />
                          {isSerializedGroup ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={showUnitDetails}
                              onClick={() => toggleUnitGroupVisibility(group.key)}
                              title={
                                showUnitDetails
                                  ? "Hide this item's IDs and serial numbers from the list and PDF"
                                  : "Show this item's IDs and serial numbers in the list and PDF"
                              }
                              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 text-[8px] font-semibold text-gray-600 transition hover:border-black"
                            >
                              <span>ID / Serial</span>
                              <span
                                className={`relative h-3.5 w-6 rounded-full transition ${
                                  showUnitDetails ? "bg-black" : "bg-gray-300"
                                }`}
                              >
                                <span
                                  className={`absolute left-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-transform ${
                                    showUnitDetails
                                      ? "translate-x-2.5"
                                      : "translate-x-0"
                                  }`}
                                />
                              </span>
                            </button>
                          ) : null}

                          {isRackModel && rackRows.length > 0 ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={showUnitDetails}
                              onClick={() => toggleUnitGroupVisibility(group.key)}
                              title={
                                showUnitDetails
                                  ? "Hide rack items from the list and PDF"
                                  : "Show rack items in the list and PDF"
                              }
                              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 text-[8px] font-semibold text-gray-600 transition hover:border-black"
                            >
                              <span>Rack Items</span>
                              <span
                                className={`relative h-3.5 w-6 rounded-full transition ${
                                  showUnitDetails ? "bg-black" : "bg-gray-300"
                                }`}
                              >
                                <span
                                  className={`absolute left-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-transform ${
                                    showUnitDetails
                                      ? "translate-x-2.5"
                                      : "translate-x-0"
                                  }`}
                                />
                              </span>
                            </button>
                          ) : null}


                        </div>
                      </div>

                      {!isGenericMatrix &&
                      !isMatrixRow &&
                      (!isSerializedGroup || showUnitDetails) ? (
                      <div className="mt-1.5 flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider text-gray-400">
                        <CalendarDays size={9} />
                        {isCustomItem
                          ? "Custom / Non-inventory"
                          : "Serial / Unit ID"}
                      </div>
                      ) : null}

                      {isMatrixChildCollection ? (
                        <div className="mt-2 overflow-hidden rounded-lg border border-gray-200 bg-white">
                          {group.items.map((item) => {
                            const rowLabel =
                              metadataText(item, "row_label") || "Item";
                            const remaining = remainingQuantity(item);
                            const returnedOk =
                              Number(item.returned_ok_quantity) || 0;
                            const returnedMaintenance =
                              Number(item.returned_maintenance_quantity) || 0;
                            const childCanEdit = canChangeItems;

                            return (
                              <div
                                key={item.id}
                                className="flex min-h-9 items-start justify-between gap-3 border-t border-gray-100 px-2.5 py-1.5 first:border-t-0"
                              >
                                <span
                                  className="min-w-0 flex-1 truncate text-[9px] font-semibold text-gray-900 sm:text-[10px]"
                                  title={rowLabel}
                                >
                                  {rowLabel}
                                </span>

                                <div className="flex shrink-0 flex-col items-end gap-1">
                                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  {canChangeItems ? (
                                    <button
                                      type="button"
                                      onClick={() => void removeItem(item.id)}
                                      disabled={Boolean(removingItemId)}
                                      title={`Remove ${rowLabel}`}
                                      aria-label={`Remove ${rowLabel} from list`}
                                      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                    >
                                      {removingItemId === item.id ? (
                                        <Loader2 size={10} className="animate-spin" />
                                      ) : (
                                        <X size={10} />
                                      )}
                                    </button>
                                  ) : null}

                                  {childCanEdit ? (
                                    <div className="flex items-center gap-1">
                                      <input
                                        key={`${item.id}:${item.requested_quantity}:${quantityInputVersion}`}
                                        type="number"
                                        min={1}
                                        step={1}
                                        defaultValue={item.requested_quantity}
                                        disabled={updatingItemId === item.id}
                                        onFocus={() => {
                                          if (quantityError?.itemId === item.id) {
                                            setQuantityError(null);
                                          }
                                        }}
                                        onKeyDown={(event) => {
                                          if (event.key === "Enter") {
                                            event.preventDefault();
                                            event.currentTarget.blur();
                                          }
                                        }}
                                        onBlur={(event) =>
                                          void updateItemQuantity(
                                            item,
                                            Number(event.currentTarget.value),
                                          )
                                        }
                                        aria-label={`Quantity for ${rowLabel}`}
                                        className="h-7 w-14 rounded-lg border border-gray-300 bg-white px-2 text-right text-[10px] font-bold text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
                                      />

                                    </div>
                                  ) : showReturnQuantities && item.metadata?.custom_item !== true ? (
                                    <ActiveListQuantity items={[item]} compact />
                                  ) : (
                                    <span className="whitespace-nowrap text-[9px] font-bold text-gray-900">
                                      {formatUnitQuantity(
                                        item.requested_quantity,
                                      )}
                                    </span>
                                  )}

                                  {updatingItemId === item.id ? (
                                    <Loader2
                                      size={10}
                                      className="animate-spin text-gray-400"
                                    />
                                  ) : null}

                                  {!canChangeItems && canReceiveReturns && remaining > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => openQuantityReturn(item)}
                                      disabled={Boolean(returningItemId)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-black px-2 py-1.5 text-[8px] font-bold text-white hover:bg-gray-800 disabled:opacity-50"
                                    >
                                      <RotateCcw size={9} />
                                      <span className="sr-only sm:not-sr-only">Received</span>
                                    </button>
                                  ) : !canChangeItems && !showReturnQuantities && (returnedOk > 0 || returnedMaintenance > 0) ? (
                                    <span
                                      className={`rounded-md px-2 py-1 text-[8px] font-medium ${
                                        returnedMaintenance > 0
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-green-100 text-green-800"
                                      }`}
                                    >
                                      {returnedOk > 0 ? `${returnedOk} OK` : ""}
                                      {returnedOk > 0 && returnedMaintenance > 0
                                        ? " · "
                                        : ""}
                                      {returnedMaintenance > 0
                                        ? `${returnedMaintenance} Maintenance`
                                        : ""}
                                    </span>
                                  ) : null}
                                  </div>
                                  {quantityError?.itemId === item.id ? (
                                    <div
                                      role="alert"
                                      className="max-w-[240px] rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-left text-[9px] font-semibold leading-4 text-red-700 shadow-sm"
                                    >
                                      {quantityError.message}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (isGenericMatrix || ((isMatrixRow || isCustomItem) && canChangeItems)) && !canReceiveReturns ? null : isSerializedGroup && !showUnitDetails ? null : (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {group.items.map((item) => {
                          const remaining = remainingQuantity(item);
                          const returnedOk =
                            Number(item.returned_ok_quantity) || 0;
                          const returnedMaintenance =
                            Number(item.returned_maintenance_quantity) || 0;

                          if (canChangeItems) {
                            return (
                              <div
                                key={item.id}
                                className="flex max-w-full items-center overflow-hidden rounded-md bg-gray-100 text-[8px] font-medium text-gray-700"
                              >
                                <span className="truncate px-2 py-1">
                                  {unitLabel(item)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void removeItem(item.id)}
                                  disabled={Boolean(removingItemId)}
                                  title={`Remove ${unitLabel(item)}`}
                                  aria-label={`Remove ${unitLabel(item)} from list`}
                                  className="order-first grid h-6 w-6 shrink-0 place-items-center border-r border-gray-200 text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                >
                                  {removingItemId === item.id ? (
                                    <Loader2 size={10} className="animate-spin" />
                                  ) : (
                                    <X size={10} />
                                  )}
                                </button>
                              </div>
                            );
                          }

                          if (canReceiveReturns && item.inventory_record_type !== "item" && item.metadata?.custom_item !== true && remaining > 0) {
                            if (isQuantityRecord) return null;
                            return (
                              <div
                                key={item.id}
                                className="flex max-w-full flex-wrap items-center gap-1"
                              >
                                <span className="max-w-[180px] truncate px-1.5 text-[9px] font-semibold text-gray-700">
                                  {unitLabel(item)}
                                  {isQuantityRecord ? ` · ${remaining} outside` : ""}
                                  {returnedOk > 0 ? ` · ${returnedOk} OK` : ""}
                                  {returnedMaintenance > 0
                                    ? ` · ${returnedMaintenance} Maint.`
                                    : ""}
                                </span>

                                {isQuantityRecord ? (
                                  <button
                                    type="button"
                                    onClick={() => openQuantityReturn(item)}
                                    disabled={Boolean(returningItemId)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-black px-2 py-1.5 text-[8px] font-bold text-white hover:bg-gray-800 disabled:opacity-50"
                                  >
                                    <RotateCcw size={9} />
                                    <span className="sr-only sm:not-sr-only">Received</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => list.list_type === "transfer_in" ? openQuantityReturn(item) : void receiveReturn(item, 1)}
                                    disabled={Boolean(returningItemId)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-2 py-1.5 text-[8px] font-bold text-white hover:bg-green-700 disabled:opacity-50"
                                  >
                                    {returningItemId === item.id ? (
                                      <Loader2 size={9} className="animate-spin" />
                                    ) : (
                                      <RotateCcw size={9} />
                                    )}
                                    <span className="sr-only sm:not-sr-only">Received</span>
                                  </button>
                                )}
                              </div>
                            );
                          }

                          return (
                            <span
                              key={item.id}
                              className={`max-w-full truncate rounded-md px-2 py-1 text-[8px] font-medium ${
                                returnedMaintenance > 0
                                  ? "bg-amber-100 text-amber-800"
                                  : returnedOk > 0
                                    ? "bg-green-100 text-green-800"
                                    : "bg-gray-100 text-gray-700"
                              }`}
                            >
                              {unitLabel(item)}
                              {returnedOk > 0
                                ? ` · ${returnedOk} Returned OK`
                                : ""}
                              {returnedMaintenance > 0
                                ? ` · ${returnedMaintenance} Maintenance`
                                : ""}
                            </span>
                          );
                        })}
                      </div>
                      )}
                    </div>
                  </div>
                </div>
                </Fragment>
              );
            })}
          </div>
        )}

        {canSubmitDraft ? (
          <div className="border-t border-gray-200 px-4 py-4 sm:px-5">
            <button
              type="button"
              onClick={() => void submitForApproval()}
              disabled={submitting || savingDraftOrder || pendingCustomEdits > 0 || items.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-[11px] font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Send size={14} />
              )}
              {submitting ? "Submitting..." : "Submit for Approval"}
            </button>
            <div className="mt-2 text-center text-[9px] text-gray-400">
              Submitting locks equipment changes until warehouse review.
            </div>
          </div>
        ) : null}

        {canReview ? (
          <div className="border-t border-gray-200 px-4 py-4 sm:px-5">
            <button
              type="button"
              onClick={() => void approveAndDispatch()}
              disabled={approving || cancellingList || items.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 text-[11px] font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {approving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ShieldCheck size={15} />
              )}
              {approving
                ? "Approving..."
                : isMaintenanceList
                  ? "Approve & Send"
                  : "Approve & Dispatch"}
            </button>
            <div className="mt-2 text-center text-[9px] text-gray-400">
              {isMaintenanceList
                ? "Selected equipment must already be in Maintenance. Approval starts external repair tracking."
                : "Availability changes only after this approval succeeds."}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function CustomItemDialog({
  saving,
  onClose,
  onAdd,
}: {
  saving: boolean;
  onClose: () => void;
  onAdd: (input: {
    name: string;
    category: string;
    quantity: number;
    notes: string;
  }) => void;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("lighting");
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const valid = name.trim().length > 0 && quantity > 0;

  return (
    <div
      className="fixed inset-0 z-[10030] flex items-end justify-center sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Add an item not in inventory"
    >
      <button
        type="button"
        aria-label="Close custom item form"
        onClick={onClose}
        className="absolute inset-0 bg-black/50"
      />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid || saving) return;
          onAdd({ name, category, quantity, notes });
        }}
        className="relative w-full rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-gray-900">
              <FilePlus2 size={17} />
              Add Custom Item
            </div>
            <div className="mt-1 text-[11px] leading-4 text-gray-500">
              Add equipment that is not registered in Inventory.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600 disabled:opacity-50"
          >
            <X size={14} />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <label className="block">
            <span className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-gray-500">
              Item Name
            </span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Rental power cable"
              disabled={saving}
              className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-[12px] text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
            />
          </label>

          <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-3">
            <label className="block">
              <span className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-gray-500">
                Category
              </span>
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                disabled={saving}
                className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-[12px] text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
              >
                <option value="lighting">Lighting</option>
                <option value="video">Video</option>
                <option value="rigging">Truss &amp; Rigging</option>
                <option value="audio">Audio</option>
                <option value="power">Power</option>
                <option value="other">Other</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-gray-500">
                Qty
              </span>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(event) =>
                  setQuantity(
                    Math.max(1, Math.floor(Number(event.target.value) || 1)),
                  )
                }
                disabled={saving}
                className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-right text-[12px] font-bold text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-gray-500">
              Notes (optional)
            </span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Supplier, description or any details..."
              disabled={saving}
              rows={3}
              className="w-full resize-none rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-[12px] text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={!valid || saving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-[11px] font-bold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Plus size={14} />
          )}
          {saving ? "Adding..." : "Add to List"}
        </button>
      </form>
    </div>
  );
}

function ReturnQuantityDialog({
  item,
  remaining,
  okQuantity,
  saving,
  allowMaintenance = false,
  toMaintenance = false,
  onMaintenanceChange,
  onOkQuantityChange,
  onClose,
  onConfirm,
}: {
  item: EquipmentListItem;
  remaining: number;
  okQuantity: number;
  saving: boolean;
  allowMaintenance?: boolean;
  toMaintenance?: boolean;
  onMaintenanceChange?: (value: boolean) => void;
  onOkQuantityChange: (value: number) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const total = okQuantity;
  const valid = total > 0 && total <= remaining;
  const genericMatrix =
    item.inventory_record_type === "matrix_model" ||
    item.metadata?.matrix_source === "generic";
  const quantityName =
    item.inventory_record_type === "item"
      ? "item"
      : genericMatrix || item.inventory_record_type === "unit"
        ? "unit"
        : "cabinet";

  function clamp(value: string) {
    return Math.max(0, Math.min(remaining, Math.floor(Number(value) || 0)));
  }

  return (
    <div
      className="fixed inset-0 z-[10030] flex items-end justify-center sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Receive returned ${item.display_name}`}
    >
      <button
        type="button"
        aria-label="Close return form"
        onClick={onClose}
        className="absolute inset-0 bg-black/50"
      />

      <div className="relative w-full rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-base font-bold text-gray-900">
              Receive Returned {quantityName === "cabinet" ? "Cabinets" : "Items"}
            </div>
            <div className="mt-1 text-[11px] text-gray-500">
              {item.display_name} · {remaining} currently outside
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600 disabled:opacity-50"
          >
            <X size={14} />
          </button>
        </div>

        {allowMaintenance ? <label className="mt-4 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-[11px] text-amber-900">
          <input type="checkbox" checked={toMaintenance} disabled={saving} onChange={(event) => onMaintenanceChange?.(event.target.checked)} className="h-5 w-5" />
          Received damaged — move to Maintenance
        </label> : null}
        <div className="mt-5 grid grid-cols-1 gap-3">
          <label className="rounded-2xl border border-green-200 bg-green-50 p-3">
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-green-800">
              <RotateCcw size={12} /> Received
            </span>
            <input
              type="number"
              min={0}
              max={remaining}
              value={okQuantity}
              disabled={saving}
              onChange={(event) => onOkQuantityChange(clamp(event.target.value))}
              className="mt-2 w-full rounded-xl border border-green-200 bg-white px-3 py-2.5 text-sm font-bold text-gray-900 outline-none focus:border-green-500"
            />
          </label>
        </div>

        <div
          className={`mt-3 rounded-xl px-3 py-2 text-[10px] font-medium ${
            valid
              ? "bg-gray-50 text-gray-600"
              : "bg-red-50 text-red-700"
          }`}
        >
          {total > remaining
            ? `Total cannot exceed ${remaining}.`
            : total < 1
              ? `Enter at least one returned ${quantityName}.`
              : `${total} of ${remaining} ${quantityName}${remaining === 1 ? "" : "s"} will be received.`}
        </div>

        <button
          type="button"
          onClick={onConfirm}
          disabled={!valid || saving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-[11px] font-bold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <PackageCheck size={14} />
          )}
          {saving ? "Saving..." : "Confirm Received"}
        </button>
      </div>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white px-3 py-3 sm:px-4">
      <div className="text-[9px] font-bold uppercase tracking-wider text-gray-400">
        {label}
      </div>
      <div className="mt-1 truncate text-[11px] font-semibold text-gray-800">
        {value || "—"}
      </div>
    </div>
  );
}
