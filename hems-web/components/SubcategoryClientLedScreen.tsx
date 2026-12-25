"use client";
import { ledInventoryView, ledCabinetEnvironment, type LedGrouping,type LedEnvironment } from "@/lib/ledInventoryView";
import { useCompanyInventoryTotals, refreshCompanyInventoryTotals } from "@/lib/useCompanyInventoryTotals";
import InventoryStockCard from "@/components/InventoryStockCard";
import ReservedStockBadge, { ReservationReadStatus, ReservedForStock } from "@/components/ReservedStockBadge";

import { uploadEquipmentPhoto as uploadPhoto } from "@/lib/imageUploads";
import LedCabinetEditor from "@/components/LedCabinetEditor";
import { emptyLedCabinetDraft, ledModelFields, ledModelNameForSave, ledWholeQuantity, ledCabinetPatch, cleanLedText, type LedCabinetDraft } from "@/lib/ledCabinetTools";
import { parsePcsPerBox } from "@/lib/inventoryPacking";

import { usePendingReservations } from "@/lib/usePendingReservations";
import InventoryRouteLoading from "@/components/InventoryRouteLoading";

import InventoryQuantitySummary from "@/components/InventoryQuantitySummary";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  canEditInventory,
  canEditReportForRoute,
  canManageEquipmentLists,
  canReorderInventory,
  getUserId,
} from "@/lib/authStore";
import { logActivity } from "@/lib/activityStore";
import { Trash2 } from "lucide-react";
import EquipmentListQuantityPicker from "@/components/EquipmentListQuantityPicker";
import {
  ACTIVE_EQUIPMENT_LIST_EVENT,
  ACTIVE_EQUIPMENT_LIST_KEY,
  EQUIPMENT_LIST_ITEMS_EVENT,
  EQUIPMENT_LISTS_EVENT,
  equipmentListSummary,
  equipmentListTypeLabel,
  canAddToEquipmentList,
  type EquipmentList,
} from "@/lib/equipmentLists";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

type MatrixRow = {
  id: string;
  model_id: string;
  size: string;
  cabinet_model?: string | null;
  pcs_per_box?: number | null;
  qty: number;
  available_qty: number;
  in_use_qty: number;
  maintenance_qty: number;
  in_ksa_qty: number;
  photo_data?: string | null;
  sort_order?: number | null;
};

type MatrixModel = {
  id: string;
  category_id: string;
  subcategory_id: string;
  name: string;
  description?: string | null;
  matrix_rows?: MatrixRow[];
  created_at?: string;
  sort_order?: number | null;
};

type ParsedLedName = {
  brand: string;
  model: string;
};

type OnlineImage = {
  title?: string;
  image?: string;
  original?: string;
  thumbnail?: string;
};

type PhotoTarget =
  | { type: "new" }
  | { type: "row"; rowId: string };

type ActiveAllocation = {
  listId: string;
  reference: string;
  label: string;
  quantity: number;
  status: "active" | "partially_returned";
  listType: EquipmentList["list_type"];
};

type ListPickerTarget = {
  model: MatrixModel;
  row: MatrixRow;
};

const ACTIVE_LIST_SELECT = `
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
  created_by_name, shared_with,
  created_at,
  updated_at
`;

function clampQty(v: any) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function normalizeText(v: string) {
  return v.trim().replace(/\s+/g, " ");
}




function parseLedName(name: string): ParsedLedName {
  const clean = normalizeText(name);
  const parts = clean.split(" - ");

  if (parts.length >= 2) {
    return {
      brand: normalizeText(parts[0]),
      model: normalizeText(parts.slice(1).join(" - ")),
    };
  }

  const firstSpace = clean.indexOf(" ");
  if (firstSpace === -1) return { brand: clean, model: "" };

  return {
    brand: normalizeText(clean.slice(0, firstSpace)),
    model: normalizeText(clean.slice(firstSpace + 1)),
  };
}

function rowAvailableFromTotal(
  total: number,
  allocated: number,
  maintenance: number,
  reserved = 0,
) {
  return Math.max(0, total - allocated - maintenance - reserved);
}

function existingMovementQuantity(row: MatrixRow, activeAllocated: number) {
  return Math.max(
    0,
    clampQty(row.in_use_qty) + clampQty(row.in_ksa_qty) - activeAllocated,
  );
}

function allocationLabel(list: EquipmentList) {
  const type = equipmentListTypeLabel(list.list_type);
  const summary = equipmentListSummary(list);
  return summary ? `${type} · ${summary}` : type;
}

function movementAllocationQuantity(allocations: ActiveAllocation[]) {
  return allocations.reduce(
    (total, allocation) =>
      allocation.listType === "maintenance"
        ? total
        : total + clampQty(allocation.quantity),
    0,
  );
}

function maintenanceAllocationQuantity(allocations: ActiveAllocation[]) {
  return allocations.reduce(
    (total, allocation) =>
      allocation.listType === "maintenance"
        ? total + clampQty(allocation.quantity)
        : total,
    0,
  );
}

function parseCabinetArea(size: string): number {
  const clean = size.toLowerCase().replace(/,/g, ".");
  const nums = clean.match(/(\d+(\.\d+)?)/g);

  if (!nums || nums.length < 2) return 1;

  const a = Number(nums[0]);
  const b = Number(nums[1]);

  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return 1;

  const sideA = a > 20 ? a / 1000 : a;
  const sideB = b > 20 ? b / 1000 : b;

  const sqm = sideA * sideB;
  if (!Number.isFinite(sqm) || sqm <= 0) return 1;

  return sqm;
}

function toSqm(cabinets: number, size: string) {
  return cabinets * parseCabinetArea(size);
}

function formatSqm(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}
function sortRows(rows?: MatrixRow[]) {
  return [...(rows ?? [])].sort((a, b) => {
    const ao = typeof a.sort_order === "number" ? a.sort_order : 999999;
    const bo = typeof b.sort_order === "number" ? b.sort_order : 999999;
    return ao - bo;
  });
}

function sortModels(models?: MatrixModel[]) {
  return [...(models ?? [])].sort((a, b) => {
    const ao = typeof a.sort_order === "number" ? a.sort_order : 999999;
    const bo = typeof b.sort_order === "number" ? b.sort_order : 999999;
    if (ao !== bo) return ao - bo;
    return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
  });
}


function SmallStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "gray" | "green" | "blue" | "yellow" | "purple";
}) {
  const cls =
    tone === "gray"
      ? "bg-gray-100"
      : tone === "green"
      ? "bg-green-100"
      : tone === "blue"
      ? "bg-blue-100"
      : tone === "yellow"
      ? "bg-yellow-100"
      : "bg-purple-100";

  return (
    <span
      className={`rounded-lg px-2 py-1 text-[8px] font-semibold text-black whitespace-nowrap ${cls}`}
    >
      {label}: {formatSqm(value)} SQM
    </span>
  );
}

function MobileStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "gray" | "green" | "blue" | "yellow" | "purple";
}) {
  const cls =
    tone === "gray"
      ? "bg-gray-100"
      : tone === "green"
      ? "bg-green-100"
      : tone === "blue"
      ? "bg-blue-100"
      : tone === "yellow"
      ? "bg-yellow-100"
      : "bg-purple-100";

  return (
    <div className="text-center">
      <div className="mb-1 truncate text-[8px] font-semibold text-gray-500">
        {label}
      </div>
      <div className={`rounded-md px-[1px] py-0.5 text-[6px] font-semibold text-black whitespace-nowrap ${cls}`}>
        {formatSqm(value)} SQM
      </div>
    </div>
  );
}

function ModelMobileStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "gray" | "green" | "blue" | "yellow" | "purple";
}) {
  const cls =
    tone === "gray"
      ? "border-gray-200 bg-gray-50 text-gray-900"
      : tone === "green"
      ? "border-green-200 bg-green-50 text-green-950"
      : tone === "blue"
      ? "border-blue-200 bg-blue-50 text-blue-950"
      : tone === "yellow"
      ? "border-yellow-200 bg-yellow-50 text-yellow-950"
      : "border-purple-200 bg-purple-50 text-purple-950";

  return (
    <div className={`rounded-xl border px-2 py-1.5 text-center ${cls}`}>
      <div className="truncate text-[8px] font-bold uppercase tracking-wide opacity-70">
        {label}
      </div>
      <div className="mt-0.5 whitespace-nowrap text-[9px] font-black leading-none">
        {formatSqm(value)} SQM
      </div>
    </div>
  );
}

function PhotoBox({
  photo,
  name,
  editable,
  menuOpen,
  onToggleMenu,
  onUploadPhoto,
  onSearchPhoto,
}: {
  photo?: string | null;
  name: string;
  editable?: boolean;
  menuOpen?: boolean;
  onToggleMenu?: () => void;
  onUploadPhoto?: () => void;
  onSearchPhoto?: () => void;
}) {
  return (
    <div className="relative flex h-11 w-11 min-w-[44px] items-center justify-center rounded-xl bg-white">
      {photo ? (
        <img
          src={photo}
          alt={name}
          loading="lazy"
          decoding="async"
          className="h-full w-full rounded-xl object-cover bg-white"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded-xl bg-white text-[10px] text-gray-400">
          No photo
        </div>
      )}

      {editable ? (
        <div className="absolute right-0 top-0 z-[9999]" data-led-photo-menu="true">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleMenu?.();
            }}
            className="flex h-4 w-4 items-center justify-center rounded-full bg-white/90 text-[10px] text-red-500 shadow hover:text-black"
            title="Photo options"
          >
            ✎
          </button>

          {menuOpen ? (
            <div className="absolute right-0 top-full z-[99999] mt-1 ... w-36 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onUploadPhoto?.();
                }}
                className="block w-full px-3 py-2 text-left text-[11px] text-gray-700 hover:bg-gray-50"
              >
                Upload photo
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSearchPhoto?.();
                }}
                className="block w-full px-3 py-2 text-left text-[11px] text-gray-700 hover:bg-gray-50"
              >
                Search photo
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function SubcategoryClientLedScreen({
  categoryId,
  subcategoryId,
}: {
  categoryId: string | null;
  subcategoryId: string | null;
}) {
  const supabase = createClient();
  const reservations = usePendingReservations();
  const editable = canEditInventory();
  const reorderable = canReorderInventory();
  const pathname = usePathname();

  const getReportHref = (rowId: string) => {
    const basePath = pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
    return `${basePath}/led-report/${encodeURIComponent(rowId)}`;
  };

  const routeSlugs = useMemo(() => {
    const parts = pathname.split("/").filter(Boolean);
    return {
      category: decodeURIComponent(parts[1] || ""),
      subcategory: decodeURIComponent(parts[2] || ""),
    };
  }, [pathname]);

  const newPhotoFileRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoFileRef = useRef<HTMLInputElement | null>(null);

  const [models, setModels] = useState<MatrixModel[]>([]);
  const [ledGrouping,setLedGrouping]=useState<LedGrouping>("pitch");
  const [ledEnvironment,setLedEnvironment]=useState<LedEnvironment>("all");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState("");

  const [resolvedCategoryId, setResolvedCategoryId] = useState<string | null>(
    categoryId ?? null
  );

  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [addingModelId, setAddingModelId] = useState<string | null>(null);
  const [newFormVersion, setNewFormVersion] = useState(0);
  const [editPhotos, setEditPhotos] = useState<Record<string, string | null>>({});
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [desktopTools, setDesktopTools] = useState(false);
  const editorBusy = useRef(false);
  const [photoTarget, setPhotoTarget] = useState<PhotoTarget | null>(null);

  const [searchPanelOpen, setSearchPanelOpen] = useState(false);
  const [imageSearch, setImageSearch] = useState("");
  const [imageResults, setImageResults] = useState<OnlineImage[]>([]);
  const [searchingImages, setSearchingImages] = useState(false);
  const [sidebarTarget, setSidebarTarget] = useState<HTMLElement | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [mobileAddOpen, setMobileAddOpen] = useState(false);
  const [activeEquipmentList, setActiveEquipmentList] =
    useState<EquipmentList | null>(null);
  const [listPickerTarget, setListPickerTarget] =
    useState<ListPickerTarget | null>(null);
  const [allocationsByRow, setAllocationsByRow] = useState<
    Record<string, ActiveAllocation[]>
  >({});
  const modelSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const selectedCabinetInfo = useMemo(() => {
    for (const currentModel of models) {
      const row = (currentModel.matrix_rows ?? []).find(
        (currentRow) => currentRow.id === selectedRowId
      );
      if (row) return { model: currentModel, row };
    }
    return null;
  }, [models, selectedRowId]);

  const activeDraftList = activeEquipmentList;

  function rowAllocatedQuantity(rowId: string) {
    return movementAllocationQuantity(allocationsByRow[rowId] ?? []);
  }

  function rowMaintenanceRepairQuantity(rowId: string) {
    return maintenanceAllocationQuantity(allocationsByRow[rowId] ?? []);
  }

  useEffect(() => {
    if (selectedRowId || photoTarget?.type !== "row") return;
    setSearchPanelOpen(false); setImageResults([]); setImageSearch("");
    setSearchingImages(false); setPhotoTarget(null);
  }, [selectedRowId, photoTarget?.type]);

  async function resolveCategoryId(subId: string) {
    if (categoryId) {
      setResolvedCategoryId(categoryId);
      return categoryId;
    }

    const { data, error } = await supabase
      .from("subcategories")
      .select("category_id")
      .eq("id", subId)
      .single();

    if (error || !data?.category_id) {
      throw new Error("Failed to resolve category for this LED screen subcategory.");
    }

    setResolvedCategoryId(data.category_id as string);
    return data.category_id as string;
  }

  async function loadActiveAllocations(nextModels: MatrixModel[]) {
    const rowIds = nextModels.flatMap((currentModel) =>
      (currentModel.matrix_rows ?? []).map((row) => row.id),
    );
    const emptyAllocations: Record<string, ActiveAllocation[]> = {};
    for (const rowId of rowIds) emptyAllocations[rowId] = [];

    if (rowIds.length === 0) {
      setAllocationsByRow(emptyAllocations);
      return;
    }

    const activeListsResult = await supabase
      .from("equipment_lists")
      .select(ACTIVE_LIST_SELECT)
      .in("status", ["active", "partially_returned"])
        .neq("list_type", "transfer_in")
      .order("created_at", { ascending: false })
      .limit(200);

    if (activeListsResult.error) {
      console.error(
        "load LED active equipment lists error",
        activeListsResult.error,
      );
      setAllocationsByRow(emptyAllocations);
      return;
    }

    const activeLists = (activeListsResult.data ?? []) as EquipmentList[];
    const activeListIds = activeLists.map((activeList) => activeList.id);
    if (activeListIds.length === 0) {
      setAllocationsByRow(emptyAllocations);
      return;
    }

    const activeListsById = new Map(
      activeLists.map((activeList) => [activeList.id, activeList]),
    );
    let allocationRows: Array<{
      list_id: string;
      inventory_record_id: string;
      requested_quantity: number;
      approved_quantity: number;
      returned_ok_quantity: number;
      returned_maintenance_quantity: number;
    }> = [];
    let from = 0;
    const pageSize = 1000;

    while (true) {
      const allocationResult = await supabase
        .from("equipment_list_items")
        .select(
          "list_id,inventory_record_id,requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity",
        )
        .eq("inventory_record_type", "matrix_row")
        .in("list_id", activeListIds)
        .in("inventory_record_id", rowIds)
        .range(from, from + pageSize - 1);

      if (allocationResult.error) {
        console.error(
          "load LED active allocations error",
          allocationResult.error,
        );
        setAllocationsByRow(emptyAllocations);
        return;
      }

      const page = (allocationResult.data ?? []) as typeof allocationRows;
      allocationRows = [...allocationRows, ...page];
      if (page.length < pageSize) break;
      from += pageSize;
    }

    const allocationMap = new Map<string, ActiveAllocation>();

    for (const allocationRow of allocationRows) {
      const activeList = activeListsById.get(allocationRow.list_id);
      const rowId = allocationRow.inventory_record_id;
      if (!activeList || !emptyAllocations[rowId]) continue;

      const approved = clampQty(allocationRow.approved_quantity);
      const requested = clampQty(allocationRow.requested_quantity);
      const returned =
        clampQty(allocationRow.returned_ok_quantity) +
        clampQty(allocationRow.returned_maintenance_quantity);
      const quantity = Math.max(
        0,
        (approved > 0 ? approved : requested) - returned,
      );
      if (quantity === 0) continue;

      const key = `${rowId}:${activeList.id}`;
      const current = allocationMap.get(key);
      if (current) {
        current.quantity += quantity;
      } else {
        allocationMap.set(key, {
          listId: activeList.id,
          reference: activeList.reference,
          label: allocationLabel(activeList),
          quantity,
          status:
            activeList.status === "partially_returned"
              ? "partially_returned"
              : "active",
          listType: activeList.list_type,
        });
      }
    }

    for (const [key, allocation] of allocationMap) {
      const rowId = key.slice(0, key.lastIndexOf(":"));
      emptyAllocations[rowId]?.push(allocation);
    }

    setAllocationsByRow(emptyAllocations);
  }

  async function loadModels(subId: string, quiet = false) {
    if (!quiet) setLoading(models.length === 0);
    setErrorMsg(null);

    try {
      const { data, error } = await supabase
        .from("matrix_models")
        .select(
          "id, category_id, subcategory_id, name, description, created_at, sort_order, matrix_rows(id, model_id, size, cabinet_model, pcs_per_box, qty, available_qty, in_use_qty, maintenance_qty, in_ksa_qty, photo_data, sort_order)"
        )
        .eq("subcategory_id", subId)
        .order("sort_order", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false });

      if (error) {
        const fallback = await supabase
          .from("matrix_models")
          .select("id, category_id, subcategory_id, name, description, created_at")
          .eq("subcategory_id", subId)
          .order("created_at", { ascending: false });

        if (fallback.error) {
          setModels([]);
          setErrorMsg(fallback.error.message || "Failed to load LED screen models.");
          setLoading(false);
          return;
        }

        const base = (fallback.data ?? []) as MatrixModel[];

        const withRows = await Promise.all(
          base.map(async (m) => {
            const rres = await supabase
              .from("matrix_rows")
              .select(
                "id, model_id, size, cabinet_model, pcs_per_box, qty, available_qty, in_use_qty, maintenance_qty, in_ksa_qty, photo_data, sort_order"
              )
              .eq("model_id", m.id);

            return { ...m, matrix_rows: sortRows((rres.data ?? []) as MatrixRow[]) };
          })
        );

        const nextModels = sortModels(withRows);
        setModels(nextModels);
        await loadActiveAllocations(nextModels);
        setLoading(false);
        return;
      }

      const nextModels = sortModels(((data ?? []) as MatrixModel[]).map((m) => ({
          ...m,
          matrix_rows: sortRows(m.matrix_rows),
        })));
      setModels(nextModels);
      await loadActiveAllocations(nextModels);
    } catch (e: any) {
      setErrorMsg(e?.message || "Failed to load LED screen models.");
      setModels([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;

    async function boot() {
      if (!subcategoryId) {
        setModels([]);
        setLoading(false);
        setResolvedCategoryId(categoryId ?? null);
        return;
      }

      try {
        const catId = await resolveCategoryId(subcategoryId);
        if (!mounted) return;
        setResolvedCategoryId(catId);
        await loadModels(subcategoryId);
      } catch (e: any) {
        if (!mounted) return;
        setErrorMsg(e?.message || "Failed to prepare LED screen page.");
        setLoading(false);
      }
    }

    void boot();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subcategoryId, categoryId]);

  useEffect(() => {
    function refreshEquipmentMovements(event: Event) {
      if (["draft", "pending"].includes((event as CustomEvent<{ status?: string }>).detail?.status || "")) return;
      if (subcategoryId) void loadModels(subcategoryId, true);
    }

    window.addEventListener(EQUIPMENT_LISTS_EVENT, refreshEquipmentMovements);
    window.addEventListener(
      EQUIPMENT_LIST_ITEMS_EVENT,
      refreshEquipmentMovements,
    );

    return () => {
      window.removeEventListener(
        EQUIPMENT_LISTS_EVENT,
        refreshEquipmentMovements,
      );
      window.removeEventListener(
        EQUIPMENT_LIST_ITEMS_EVENT,
        refreshEquipmentMovements,
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subcategoryId]);

  useEffect(() => {
    let cancelled = false;
    let loadVersion = 0;

    async function syncActiveList(listId?: string | null) {
      const version = ++loadVersion;
      let nextListId = listId;

      if (nextListId === undefined) {
        try {
          nextListId = localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY);
        } catch {
          nextListId = null;
        }
      }

      setListPickerTarget(null);

      if (!nextListId) {
        setActiveEquipmentList(null);
        return;
      }

      const listResult = await supabase
        .from("equipment_lists")
        .select(ACTIVE_LIST_SELECT)
        .eq("id", nextListId)
        .maybeSingle();

      const { data, error } = listResult;
      const userId = getUserId();

      if (cancelled || version !== loadVersion) return;

      const manager = canManageEquipmentLists();
      const canUseList = canAddToEquipmentList(data as EquipmentList | null, userId, manager);

      const canUseDepartment = Boolean(
        !data ||
          data.list_type !== "maintenance" ||
          manager ||
          canEditReportForRoute(routeSlugs.category, routeSlugs.subcategory),
      );

      if (error || !data || !canUseList || !canUseDepartment) {
        if (error) console.error("load active equipment list error", error);
        setActiveEquipmentList(null);
        return;
      }

      setActiveEquipmentList(data as EquipmentList);
    }

    function handleActiveListChange(event: Event) {
      const listId = (event as CustomEvent<{ listId?: string | null }>).detail
        ?.listId;
      void syncActiveList(listId ?? null);
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === ACTIVE_EQUIPMENT_LIST_KEY) {
        void syncActiveList(event.newValue);
      }
    }

    void syncActiveList();
    window.addEventListener(
      ACTIVE_EQUIPMENT_LIST_EVENT,
      handleActiveListChange,
    );
    window.addEventListener("storage", handleStorage);

    return () => {
      cancelled = true;
      window.removeEventListener(
        ACTIVE_EQUIPMENT_LIST_EVENT,
        handleActiveListChange,
      );
      window.removeEventListener("storage", handleStorage);
    };
  }, [supabase]);

  useEffect(() => {
    function syncSidebarTarget() {
      const nextTarget = document.getElementById("right-sidebar-actions");
      setDesktopTools(document.documentElement.dataset.hemsLayout === "desktop");
      setSidebarTarget((current) =>
        current === nextTarget ? current : nextTarget
      );
    }

    syncSidebarTarget();
    const observer = new MutationObserver(syncSidebarTarget);
    observer.observe(document.body, { childList: true, subtree: true });
    const layoutObserver = new MutationObserver(syncSidebarTarget);
    layoutObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-hems-layout"] });
    return () => { observer.disconnect(); layoutObserver.disconnect(); };
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      const keepsSelection = target.closest(
        "[data-led-cabinet-row='true'], [data-led-sidebar-tools='true'], [data-mobile-led-tools='true']"
      );
      if (!keepsSelection) {
        window.setTimeout(() => {
          if (!editorBusy.current) { setSelectedRowId(null); setEditPhotos({}); }
        }, 0);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const parsedModels = useMemo(() => {
    return models.map((m) => ({ ...m, parsed: parseLedName(m.name) }));
  }, [models]);

  const ledView=useMemo(()=>ledInventoryView(parsedModels,ledGrouping,ledEnvironment),[parsedModels,ledGrouping,ledEnvironment]);

  const brandSuggestions = [...new Set(models.map(m => ledModelFields(m.name).brand))].sort();
  const modelSuggestions = [...new Set(models.map(m => ledModelFields(m.name).model))].sort();
  const cabinetSuggestions = [...new Set(models.flatMap(m => (m.matrix_rows ?? []).map(row => row.size)))].sort();

  async function applyPhotoToTarget(target: PhotoTarget, imageUrl: string) {
    if (target.type === "new") {
      setNewPhoto(imageUrl);
      setSaveMsg("Photo selected");
      setTimeout(() => setSaveMsg(""), 1500);
      return;
    }

    setEditPhotos(current => ({ ...current, [target.rowId]: imageUrl }));
    setSaveMsg("Photo selected — save changes to apply");
  }

  async function onPickPhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    const target = photoTarget;
    e.target.value = "";

    if (!f || !target) return;

    try {
      setUploadingPhoto(true);
      setSaveMsg("Uploading photo...");
      const imageUrl = await uploadPhoto(f);
      await applyPhotoToTarget(target, imageUrl);
    } catch (e: any) {
      alert(e?.message || "Photo upload failed");
      setSaveMsg("");
    } finally {
      setPhotoTarget(null);
      setUploadingPhoto(false);
    }
  }

  async function searchOnlineImages(customQuery?: string) {
    const q = (customQuery || imageSearch).trim();

    if (!q) {
      alert("Write item name first");
      return;
    }

    setSearchPanelOpen(true);
    setSearchingImages(true);
    setImageResults([]);

    try {
      const res = await fetch(`/api/google-image?q=${encodeURIComponent(q)}`);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        alert(data?.error || "Image search failed. Please try again.");
        return;
      }
      const data = await res.json();

      const results = Array.isArray(data)
        ? data
        : Array.isArray(data?.images_results)
        ? data.images_results
        : Array.isArray(data?.items)
        ? data.items
        : [];

      setImageResults(results);
      if (results.length === 0) {
        alert("No images found. Try the brand and model only, or upload a photo.");
      }
    } catch (e) {
      console.error(e);
      alert("Failed to search images");
    } finally {
      setSearchingImages(false);
    }
  }

  async function selectOnlinePhoto(img: OnlineImage) {
    const fallbackUrl = img.thumbnail || img.image || img.original;
    const sourceUrl = img.image || img.original || img.thumbnail;

    if (!fallbackUrl || !sourceUrl || !photoTarget) return;

    const target = photoTarget;
    setUploadingPhoto(true);
    setSaveMsg("Preparing photo...");

    let finalImageUrl = fallbackUrl;

    try {
      const res = await fetch("/api/optimize-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          imageUrl: sourceUrl,
        }),
      });

      if (!res.ok) {
        throw new Error("Optimization failed");
      }

      const data = await res.json();

      if (data?.url) {
        finalImageUrl = data.url;
      }
    } catch (error) {
      console.warn("Could not optimize online image, using thumbnail URL:", error);
      finalImageUrl = fallbackUrl;
    }

    await applyPhotoToTarget(target, finalImageUrl);
    setUploadingPhoto(false);

    setPhotoTarget(null);
    setSearchPanelOpen(false);
    setImageResults([]);
    setSaveMsg("Online photo selected");
    setTimeout(() => setSaveMsg(""), 1500);
  }

  function startPhotoSearch(target: PhotoTarget, query: string) {
    setPhotoTarget(target); setImageSearch(query); setSearchPanelOpen(true);
    void searchOnlineImages(query);
  }

  function startAddCabinet(modelId: string) {
    if (editorBusy.current) return;
    setSelectedRowId(null); setAddingModelId(modelId); setNewPhoto(null);
    setSearchPanelOpen(false); setPhotoTarget(null); setMobileAddOpen(true);
    setNewFormVersion(v => v + 1);
  }

  function draftForCabinet(parent?: MatrixModel, row?: MatrixRow): LedCabinetDraft {
    const identity = ledModelFields(parent?.name || "");
    return {
      ...emptyLedCabinetDraft, ...identity,
      environment: parent ? ledCabinetEnvironment(parent, row || { id: "new" }) : "unknown",
      size: row?.size || "", cabinetType: row?.cabinet_model || "",
      quantity: row ? String(row.qty) : "", packing: String(row?.pcs_per_box ?? ""),
      description: parent?.description || "",
    };
  }

  const CABINET_SELECT = "id, model_id, size, cabinet_model, pcs_per_box, qty, available_qty, in_use_qty, maintenance_qty, in_ksa_qty, photo_data, sort_order";

  async function saveCabinet(draft: LedCabinetDraft, photo: string | null) {
    if (!editable || !canEditInventory()) throw new Error("You do not have permission to edit inventory.");
    if (editorBusy.current) throw new Error("Wait for the current save to finish.");
    const selected = selectedCabinetInfo;
    if (!selected) throw new Error("Select a cabinet first.");
    const { model: parent, row } = selected;
    const name = ledModelNameForSave(draft, { name: parent.name, environment: ledCabinetEnvironment(parent, row) });
    const packing = parsePcsPerBox(draft.packing);
    const active = rowAllocatedQuantity(row.id);
    const patch = ledCabinetPatch(row, draft, packing, photo, active + existingMovementQuantity(row, active));
    const { pcs_per_box: packingChange, ...rowPatch } = patch;
    const description = draft.description.trim() || null;
    const modelPatch: { name?: string; description?: string | null } = {};
    if (name !== parent.name) modelPatch.name = name;
    if (description !== (parent.description || null)) modelPatch.description = description;
    if (modelPatch.name && models.some(m => m.id !== parent.id && cleanLedText(m.name).toLowerCase() === cleanLedText(name).toLowerCase())) {
      throw new Error("This LED model already exists. Select its cabinet instead.");
    }
    editorBusy.current = true; setSubmitting(true);
    let savedRow: MatrixRow = row;
    let modelSaved = false;
    try {
      // A stock edit must match the stock last shown; never clear movement counters.
      if (Object.keys(rowPatch).length) {
        const result = await supabase.from("matrix_rows").update(rowPatch).eq("id", row.id)
          .eq("qty", row.qty).eq("in_use_qty", row.in_use_qty).eq("in_ksa_qty", row.in_ksa_qty)
          .eq("maintenance_qty", row.maintenance_qty).select(CABINET_SELECT).maybeSingle();
        if (result.error) throw new Error(result.error.message);
        if (!result.data) throw new Error("Stock changed. Reopen this cabinet before saving.");
        savedRow = result.data as MatrixRow;
        setModels(current => current.map(m => m.id === parent.id ? { ...m, matrix_rows: (m.matrix_rows || []).map(r => r.id === row.id ? savedRow : r) } : m));
      }
      if (packingChange !== undefined) {
        const result = await supabase.rpc("hems_set_inventory_packing", {
          p_record_type: "matrix_row", p_record_id: row.id, p_pcs_per_box: packing,
        });
        if (result.error) throw new Error(result.error.message);
        if (result.data?.id !== row.id || result.data?.pcs_per_box !== packing) throw new Error("Packing save could not be verified. Reopen the cabinet.");
        savedRow = { ...savedRow, pcs_per_box: packing };
        setModels(current => current.map(m => m.id === parent.id ? { ...m, matrix_rows: (m.matrix_rows || []).map(r => r.id === row.id ? savedRow : r) } : m));
      }
      if (Object.keys(modelPatch).length) {
        const result = await supabase.from("matrix_models").update(modelPatch).eq("id", parent.id).eq("name", parent.name).select("id").maybeSingle();
        if (result.error) throw new Error(result.error.message);
        if (!result.data) throw new Error("Model changed. Reopen this cabinet before saving.");
        modelSaved = true;
        setModels(current => current.map(m => m.id === parent.id ? { ...m, ...modelPatch } : m));
      }
      setEditPhotos(current => { const next = { ...current }; delete next[row.id]; return next; });
      if (patch.qty !== undefined) void refreshCompanyInventoryTotals();
      if (Object.keys(patch).length || modelSaved) {
        await logActivity({ title: `edited ${name}`, message: `${draft.cabinetType || "Cabinet"} · ${draft.size}`, link: getReportHref(row.id) });
      }
    } catch (error) {
      if (subcategoryId) await loadModels(subcategoryId, true);
      const partial = savedRow !== row && Object.keys(modelPatch).length && !modelSaved;
      throw new Error(`${partial ? "Cabinet saved; model details were not saved. " : ""}${(error as Error).message}`);
    } finally { editorBusy.current = false; setSubmitting(false); }
  }

  async function addCabinet(draft: LedCabinetDraft, photo: string | null) {
    if (!editable || !canEditInventory()) throw new Error("You do not have permission to edit inventory.");
    if (editorBusy.current) throw new Error("Wait for the current save to finish.");
    if (!subcategoryId) throw new Error("Subcategory is not ready yet.");
    const name = ledModelNameForSave(draft);
    const quantity = ledWholeQuantity(draft.quantity, 1), packing = parsePcsPerBox(draft.packing);
    const size = cleanLedText(draft.size), cabinetType = cleanLedText(draft.cabinetType);
    if (!size) throw new Error("Enter cabinet size.");
    const sameText = (a: string, b: string) => cleanLedText(a).toLowerCase() === cleanLedText(b).toLowerCase();
    let parent = addingModelId ? models.find(m => m.id === addingModelId) : models.find(m => {
      const identity = ledModelFields(m.name);
      return sameText(identity.brand, draft.brand) && sameText(identity.model, draft.model) &&
        ledCabinetEnvironment(m, { id: "new" }) === draft.environment;
    });
    if (addingModelId && !parent) throw new Error("This model no longer exists. Reopen Add new.");
    if (parent?.matrix_rows?.some(r => sameText(r.size, size) && sameText(r.cabinet_model || "", cabinetType))) {
      throw new Error("This cabinet already exists. Select it to edit its quantity.");
    }
    editorBusy.current = true; setSubmitting(true);
    let createdParent = false;
    try {
      if (!parent) {
        const catId = resolvedCategoryId ?? (await resolveCategoryId(subcategoryId));
        const result = await supabase.from("matrix_models").insert({ category_id: catId, subcategory_id: subcategoryId,
          name, description: draft.description.trim() || null }).select("id, category_id, subcategory_id, name, description, created_at").single();
        if (result.error || !result.data) throw new Error(result.error?.message || "Could not add LED model.");
        parent = { ...(result.data as MatrixModel), matrix_rows: [] }; createdParent = true;
        const created = parent;
        setModels(current => [created, ...current]);
      }
      const result = await supabase.from("matrix_rows").insert({ model_id: parent.id, size, cabinet_model: cabinetType || null,
        pcs_per_box: packing, qty: quantity, available_qty: quantity, in_use_qty: 0, maintenance_qty: 0, in_ksa_qty: 0,
        photo_data: photo, sort_order: parent.matrix_rows?.length ?? 0 }).select(CABINET_SELECT).single();
      if (result.error || !result.data) throw new Error(result.error?.message || "Could not add cabinet.");
      const row = result.data as MatrixRow, parentId = parent.id;
      setModels(current => current.map(m => m.id === parentId ? { ...m, matrix_rows: [...(m.matrix_rows || []), row] } : m));
      void refreshCompanyInventoryTotals();
      setNewPhoto(null); setAddingModelId(null); setNewFormVersion(v => v + 1);
      setMobileAddOpen(false); setSelectedRowId(row.id);
      setSearchPanelOpen(false); setPhotoTarget(null);
      await logActivity({ title: `added a cabinet to ${parent.name}`, message: `${cabinetType || "Cabinet"} · ${size} · ${quantity} pcs`, link: getReportHref(row.id) });
    } catch (error) {
      // Retain a created model if its first cabinet fails. A retry reuses it rather than duplicating it.
      if (subcategoryId) await loadModels(subcategoryId, true);
      throw new Error(`${createdParent ? "Model created; cabinet was not added. Retry to complete it. " : ""}${(error as Error).message}`);
    } finally { editorBusy.current = false; setSubmitting(false); }
  }

  async function reorderRows(modelId: string, activeId: string, overId: string) {
    if (!reorderable) return;
    if (!editable || activeId === overId) return;

    let nextRows: MatrixRow[] = [];

    setModels((prev) =>
      prev.map((m) => {
        if (m.id !== modelId) return m;

        const rows = m.matrix_rows ?? [];
        const oldIndex = rows.findIndex((r) => r.id === activeId);
        const newIndex = rows.findIndex((r) => r.id === overId);

        if (oldIndex < 0 || newIndex < 0) return m;

        nextRows = arrayMove(rows, oldIndex, newIndex).map((r, index) => ({
          ...r,
          sort_order: index,
        }));

        return { ...m, matrix_rows: nextRows };
      })
    );

    if (nextRows.length === 0) return;

    const results = await Promise.all(
      nextRows.map((row, index) =>
        supabase.from("matrix_rows").update({ sort_order: index }).eq("id", row.id)
      )
    );

    const failed = results.find((res) => res.error);
    if (failed?.error) {
      alert("Failed to save row order");
      if (subcategoryId) void loadModels(subcategoryId);
      return;
    }

    const reorderedModel = models.find((model) => model.id === modelId);
    await logActivity({
      title: `reordered cabinets for ${reorderedModel?.name || "LED Screen"}`,
      message: "Cabinet order was updated",
      link: pathname,
    });
  }

  async function reorderModels(activeId: string, overId: string) {
    if (!reorderable) return;
    if (!editable || activeId === overId) return;

    const oldIndex = models.findIndex((model) => model.id === activeId);
    const newIndex = models.findIndex((model) => model.id === overId);
    if (oldIndex < 0 || newIndex < 0) return;

    const previousModels = models;
    const nextModels = arrayMove(models, oldIndex, newIndex).map(
      (currentModel, index) => ({
        ...currentModel,
        sort_order: index,
      })
    );

    setModels(nextModels);

    const results = await Promise.all(
      nextModels.map((currentModel, index) =>
        supabase
          .from("matrix_models")
          .update({ sort_order: index })
          .eq("id", currentModel.id)
      )
    );

    const failed = results.find((result) => result.error);
    if (failed?.error) {
      console.error("Failed to save LED model order", failed.error);
      setModels(previousModels);
      alert(
        "Failed to save model order. Add the sort_order column to matrix_models first."
      );
      return;
    }

    await logActivity({
      title: "reordered LED screen models",
      message: "LED screen model order was updated",
      link: pathname,
    });
  }

  async function deleteModel(modelId: string) {
    if (!editable) return;
    const modelHasActiveMovement = models
      .find((model) => model.id === modelId)
      ?.matrix_rows?.some(
        (row) =>
          (allocationsByRow[row.id] ?? []).length > 0 ||
          clampQty(row.in_use_qty) + clampQty(row.in_ksa_qty) > 0,
      );
    if (modelHasActiveMovement) {
      alert("This LED model has cabinets in an active list and cannot be deleted.");
      return;
    }
    if (!confirm("Delete this LED model?")) return;

    const deletedModel = models.find((model) => model.id === modelId);

    await supabase.from("matrix_rows").delete().eq("model_id", modelId);

    const { error } = await supabase.from("matrix_models").delete().eq("id", modelId);

    if (error) {
      alert("Delete failed");
      return;
    }

    setSelectedRowId(null);

    if (subcategoryId) {
      setSaveMsg("Model deleted");
      setTimeout(
        () => setSaveMsg((prev) => (prev === "Model deleted" ? "" : prev)),
        1500
      );
      await loadModels(subcategoryId);
    }

    await logActivity({
      title: `deleted LED model ${deletedModel?.name || "LED Screen"}`,
      message: "The model and all its cabinets were deleted",
      link: pathname,
    });
  }

  async function deleteRow(rowId: string) {
    if (!editable) return;
    const rowToDelete = models
      .flatMap((model) => model.matrix_rows ?? [])
      .find((row) => row.id === rowId);
    if (
      (allocationsByRow[rowId] ?? []).length > 0 ||
      (rowToDelete
        ? clampQty(rowToDelete.in_use_qty) + clampQty(rowToDelete.in_ksa_qty) >
          0
        : false)
    ) {
      alert("This cabinet is in an active list and cannot be deleted.");
      return;
    }
    if (!confirm("Delete this cabinet row?")) return;

    const parentModel = models.find((model) =>
      (model.matrix_rows ?? []).some((row) => row.id === rowId)
    );
    const deletedRow = parentModel?.matrix_rows?.find((row) => row.id === rowId);

    const { error } = await supabase.from("matrix_rows").delete().eq("id", rowId);

    if (error) {
      alert("Delete row failed");
      return;
    }

    setModels((prev) =>
      prev.map((m) => ({
        ...m,
        matrix_rows: (m.matrix_rows ?? []).filter((r) => r.id !== rowId),
      }))
    );
    setSelectedRowId((current) => (current === rowId ? null : current));

    await logActivity({
      title: `deleted a cabinet from ${parentModel?.name || "LED Screen"}`,
      message: `${deletedRow?.cabinet_model || "Cabinet"} — ${deletedRow?.size || ""}`,
      link: pathname,
    });
  }

  const selectedCabinetAllocations = selectedCabinetInfo
    ? allocationsByRow[selectedCabinetInfo.row.id] ?? []
    : [];
  const selectedCabinetAllocatedQty = movementAllocationQuantity(
    selectedCabinetAllocations,
  );
  const selectedCabinetExistingMovementQty = selectedCabinetInfo
    ? existingMovementQuantity(
        selectedCabinetInfo.row,
        selectedCabinetAllocatedQty,
      )
    : 0;
  const selectedCabinetTrackedQty =
    selectedCabinetAllocatedQty + selectedCabinetExistingMovementQty;
  const selectedCabinetAvailableQty = selectedCabinetInfo
    ? reservations.index.available("matrix_row",selectedCabinetInfo.row.id,rowAvailableFromTotal(
        clampQty(selectedCabinetInfo.row.qty),
        selectedCabinetTrackedQty,
        clampQty(selectedCabinetInfo.row.maintenance_qty),
        reservations.index.quantity("matrix_row",selectedCabinetInfo.row.id),
      ))
    : 0;

  function closeMobileLedTools() {
    if (editorBusy.current || uploadingPhoto) return;
    setSelectedRowId(null); setEditPhotos({}); setSearchPanelOpen(false); setPhotoTarget(null); setImageResults([]);
  }

  const selectedCabinetPanel = selectedCabinetInfo ? <LedCabinetEditor
    key={selectedCabinetInfo.row.id}
    initial={draftForCabinet(selectedCabinetInfo.model, selectedCabinetInfo.row)} mode="edit"
    disabled={!editable || submitting || uploadingPhoto} onClose={closeMobileLedTools}
    photo={editPhotos[selectedCabinetInfo.row.id] !== undefined ? editPhotos[selectedCabinetInfo.row.id] : selectedCabinetInfo.row.photo_data || null}
    brands={brandSuggestions} modelNames={modelSuggestions} sizes={cabinetSuggestions}
    available={selectedCabinetAvailableQty} maintenance={selectedCabinetInfo.row.maintenance_qty}
    sharedCabinets={selectedCabinetInfo.model.matrix_rows?.length || 1}
    onSave={saveCabinet}
    onUploadPhoto={() => { setPhotoTarget({ type: "row", rowId: selectedCabinetInfo.row.id }); rowPhotoFileRef.current?.click(); }}
    onSearchPhoto={query => startPhotoSearch({ type: "row", rowId: selectedCabinetInfo.row.id }, query)}
    onRemovePhoto={() => setEditPhotos(current => ({ ...current, [selectedCabinetInfo.row.id]: null }))}
    actions={<>
      {selectedCabinetAllocations.map(allocation => <Link key={allocation.listId} href={`/inventory/lists/${allocation.listId}`}
        className="rounded-md bg-gray-50 px-2 py-1.5 text-[9px] text-gray-600">{allocation.quantity} pcs · {allocation.label}</Link>)}
      {selectedCabinetExistingMovementQty > 0 ? <p className="text-[9px] text-gray-500">{selectedCabinetExistingMovementQty} pcs · Existing movement</p> : null}
      <Link href={getReportHref(selectedCabinetInfo.row.id)} className="rounded-lg border border-gray-200 px-2 py-2 text-center text-[10px] text-gray-700">Open report</Link>
      {activeDraftList ? <button type="button" onClick={() => setListPickerTarget(selectedCabinetInfo)} className="rounded-lg bg-black px-2 py-2 text-[10px] text-white">Add to {activeDraftList.reference}</button> : null}
      {editable ? <>
        <button type="button" disabled={submitting || uploadingPhoto} onClick={() => startAddCabinet(selectedCabinetInfo.model.id)} className="rounded-lg border border-gray-200 px-2 py-2 text-[10px] text-gray-700">＋ Add another cabinet size</button>
        <details className="text-[10px] text-gray-400"><summary className="cursor-pointer">Delete options</summary>
          <div className="mt-2 grid gap-2">
            <button type="button" disabled={submitting} onClick={() => void deleteRow(selectedCabinetInfo.row.id)} className="flex items-center justify-center gap-1 rounded-lg border border-red-100 px-2 py-2 text-red-600"><Trash2 size={12}/>Delete cabinet</button>
            <button type="button" disabled={submitting} onClick={() => void deleteModel(selectedCabinetInfo.model.id)} className="rounded-lg border border-red-100 px-2 py-2 text-red-600">Delete entire model</button>
          </div>
        </details>
      </> : null}
    </>}
  /> : null;

  function closeAddLedTools() {
    if (editorBusy.current || uploadingPhoto) return;
    setMobileAddOpen(false); setAddingModelId(null); setNewPhoto(null); setNewFormVersion(v => v + 1);
    setSearchPanelOpen(false); setPhotoTarget(null); setImageResults([]);
  }

  const creatingModel = models.find(m => m.id === addingModelId);
  const addLedScreenPanel = editable ? <LedCabinetEditor
    key={`new-${addingModelId || "model"}-${newFormVersion}`} initial={draftForCabinet(creatingModel)}
    mode={creatingModel ? "add-cabinet" : "create"} identityLocked={Boolean(creatingModel)}
    disabled={submitting || uploadingPhoto} photo={newPhoto}
    brands={brandSuggestions} modelNames={modelSuggestions} sizes={cabinetSuggestions}
    onSave={addCabinet} onClose={creatingModel ? closeAddLedTools : undefined}
    onUploadPhoto={() => { setPhotoTarget({ type: "new" }); newPhotoFileRef.current?.click(); }}
    onSearchPhoto={query => startPhotoSearch({ type: "new" }, query)} onRemovePhoto={() => setNewPhoto(null)}
  /> : null;

  const sidebarPhotoSearchPanel =
    searchPanelOpen ? (
      <div
        data-led-sidebar-tools="true"
        className="mt-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="text-[12px] font-semibold text-gray-900">
            Search Photo Online
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchPanelOpen(false);
              setImageResults([]);
              setPhotoTarget(null);
            }}
            className="text-[10px] text-red-500 hover:text-black"
          >
            Close
          </button>
        </div>

        <div className="flex gap-2">
          <input
            value={imageSearch}
            onChange={(event) => setImageSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void searchOnlineImages();
              }
            }}
            placeholder="Search image..."
            className="h-10 min-w-0 flex-1 rounded-xl border border-gray-300 px-3 text-[11px] text-gray-900 outline-none focus:ring-1 focus:ring-black"
          />
          <button
            type="button"
            onClick={() => void searchOnlineImages()}
            disabled={searchingImages}
            className="h-10 rounded-xl bg-black px-3 text-[10px] font-medium text-white disabled:opacity-40"
          >
            {searchingImages ? "..." : "Search"}
          </button>
        </div>

        {searchingImages ? (
          <div className="mt-3 text-[10px] text-gray-500">
            Searching images...
          </div>
        ) : null}

        {imageResults.length > 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {imageResults.map((image, index) => {
              const imageUrl =
                image.original || image.image || image.thumbnail;
              const thumb = image.thumbnail || imageUrl;
              if (!imageUrl || !thumb) return null;

              return (
                <button
                  key={`${imageUrl}-${index}`}
                  type="button"
                  onClick={() => void selectOnlinePhoto(image)}
                  className="overflow-hidden rounded-xl border border-gray-200 hover:border-red-300"
                  title={image.title || "Select photo"}
                >
                  <img
                    src={thumb}
                    alt={image.title || "Online image"}
                    loading="lazy"
                    decoding="async"
                    className="aspect-square w-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    ) : null;

  if (loading) {
    return <InventoryRouteLoading />;
  }

  return (
    <div className="mx-auto w-full space-y-3 text-black">
      <ReservationReadStatus />
      {errorMsg ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{errorMsg}</p> : null}
      <input
        ref={newPhotoFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onPickPhotoFile}
      />

      <input
        ref={rowPhotoFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onPickPhotoFile}
      />

      {activeDraftList && listPickerTarget ? (
        <EquipmentListQuantityPicker
          list={activeDraftList}
          row={listPickerTarget.row}
          modelName={listPickerTarget.model.name}
          category={routeSlugs.category}
          subcategory={routeSlugs.subcategory}
          activeAllocatedQuantity={rowAllocatedQuantity(
            listPickerTarget.row.id,
          ) + existingMovementQuantity(
            listPickerTarget.row,
            rowAllocatedQuantity(listPickerTarget.row.id),
          )}
          activeMaintenanceQuantity={rowMaintenanceRepairQuantity(
            listPickerTarget.row.id,
          )}
          allowPendingReview={
            activeDraftList.status === "pending" &&
            canManageEquipmentLists()
          }
          onClose={() => setListPickerTarget(null)}
          onAdded={(quantity) => {
            const message = `${quantity} cabinet${quantity === 1 ? "" : "s"} added to ${activeDraftList.reference}`;
            setSaveMsg(message);
            setTimeout(() => {
              setSaveMsg((current) => (current === message ? "" : current));
            }, 1800);
            // The draft does not allocate stock; its item event updates list UI.
          }}
        />
      ) : null}

      {!desktopTools && selectedCabinetInfo ? (
        <div
          data-mobile-led-tools="true"
          className="fixed inset-0 z-[9998] hems-wide:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="LED screen tools"
        >
          <button
            type="button"
            aria-label="Close LED screen tools"
            onClick={() => void closeMobileLedTools()}
            className="absolute inset-0 bg-black/45"
          />

          <div className="absolute inset-x-0 bottom-0 flex h-[75dvh] flex-col rounded-t-3xl bg-gray-50 shadow-2xl">
            <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
              <div className="h-1 w-10 rounded-full bg-gray-300" />
              <div className="text-[11px] font-semibold text-gray-700">
                LED Screen Tools
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => void closeMobileLedTools()}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-lg leading-none text-gray-700"
              >
                ×
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
              {selectedCabinetPanel}
              {sidebarPhotoSearchPanel}
            </div>
          </div>
        </div>
      ) : null}

      {editable && !desktopTools && !selectedRowId ? (
        <>
          <button
            type="button"
            aria-label="Add LED screen"
            onClick={() => setMobileAddOpen(true)}
            data-hems-inventory-create
            className="fixed bottom-5 right-4 z-[90] flex h-14 w-14 items-center justify-center rounded-full bg-black text-[30px] font-light leading-none text-white shadow-xl active:scale-95 hems-wide:hidden"
          >
            +
          </button>

          {mobileAddOpen ? (
            <div className="fixed inset-0 z-[9998] hems-wide:hidden">
              <button
                type="button"
                aria-label="Close add LED screen form"
                onClick={closeAddLedTools}
                className="absolute inset-0 bg-black/45"
              />
              <div className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-3xl bg-gray-50 p-3 pb-[calc(env(safe-area-inset-bottom)+16px)] shadow-2xl">
                <div className="mb-2 flex items-center justify-between px-1">
                  <div className="h-1 w-10 rounded-full bg-gray-300" />
                  <button
                    type="button"
                    onClick={closeAddLedTools}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-lg text-gray-700"
                    aria-label="Close"
                  >
                    ×
                  </button>
                </div>
                {addLedScreenPanel}
                {sidebarPhotoSearchPanel}
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {desktopTools && sidebarTarget ? createPortal(
        <div>{selectedCabinetPanel || addLedScreenPanel}{sidebarPhotoSearchPanel}</div>, sidebarTarget
      ) : null}

      <div data-led-view-controls className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <label className="flex items-center gap-1.5 text-[10px] font-medium text-gray-500">Group by
          <select aria-label="Group LED screens by" value={ledGrouping} onChange={event=>setLedGrouping(event.target.value as LedGrouping)} className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-[11px] text-gray-800 max-[600px]:text-base">
            <option value="pitch">PH</option><option value="brand">Brand</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-[10px] font-medium text-gray-500">Filter
          <select aria-label="Filter LED environment" value={ledEnvironment} onChange={event=>setLedEnvironment(event.target.value as LedEnvironment)} className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-[11px] text-gray-800 max-[600px]:text-base">
            <option value="all">All</option><option value="outdoor">Outdoor</option><option value="indoor">Indoor</option><option value="unknown">Not specified</option>
          </select>
        </label>
      </div>
      {models.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white px-5 py-6 text-gray-900">
          No LED screen models yet.
        </div>
      ) : ledView.models.length===0 ? <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-xs text-gray-500">No LED cabinets match this filter.</p> : (
        <DndContext
          sensors={modelSensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => {
            if (!reorderable) return;
            const { active, over } = event;
            if (!over || active.id === over.id) return;
            const sourceGroup=ledView.groups.find(group=>group.models.some(model=>model.id===String(active.id)));
            if(!sourceGroup?.models.some(model=>model.id===String(over.id)))return;
            void reorderModels(String(active.id), String(over.id));
          }}
        >
          <SortableContext
            items={ledView.models.map((currentModel) => currentModel.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-6" data-led-groups>
              {ledView.groups.map(group=><section key={group.key} data-led-group={group.key}>
                <h2 className="mb-3 flex min-h-7 items-center rounded-lg bg-gray-100 px-3 py-1 text-[11px] font-semibold text-gray-700 hems-wide:text-xs">{group.label}</h2>
                <div className="space-y-4">
              {group.models.map((currentModel) => (
                <SortableLedModel
                  key={currentModel.id}
                  id={currentModel.id}
                  disabled={!reorderable}
                >
                  <LedModelCard
                    model={currentModel}
                    brand={currentModel.parsed.brand}
                    modelName={currentModel.parsed.model}
                    editable={editable}
                    reorderable={reorderable}
                    selectedRowId={selectedRowId}
                    onSelectRow={(rowId) => {
                      if (editorBusy.current || uploadingPhoto) return;
                      setSelectedRowId(rowId); setEditPhotos({}); setAddingModelId(null); setMobileAddOpen(false);
                      setSearchPanelOpen(false); setPhotoTarget(null);
                    }}
                    onRowsReorder={reorderRows}
                    getReportHref={getReportHref}
                    allocationsByRow={allocationsByRow}
                    activeDraftList={activeDraftList}
                    onAddToList={(row) =>
                      setListPickerTarget({ model: currentModel, row })
                    }
                  />
                </SortableLedModel>
              ))}
                </div>
              </section>)}
            </div>
          </SortableContext>
        </DndContext>
      )}


    </div>
  );
}

function SortableLedModel({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const companyStock=useCompanyInventoryTotals("matrix_model",id);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
    zIndex: isDragging ? 9999 : "auto",
    position: "relative",
  };

  if(companyStock?.local_total===0)return null;
  return (
    <div ref={setNodeRef} style={style} className="relative pl-5 hems-wide:pl-6">
      {!disabled ? (
        <button
          type="button"
          data-led-model-drag="true"
          {...attributes}
          {...listeners}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          className="absolute left-0 top-2 z-30 flex h-8 w-4 cursor-grab touch-none items-center justify-center rounded-r-md bg-white/95 text-gray-400 shadow-sm ring-1 ring-gray-200 hover:bg-gray-50 hover:text-red-500 active:cursor-grabbing"
          aria-label="Drag to reorder LED model"
          title="Drag to reorder model"
        >
          <span className="h-5 w-1 rounded-full bg-current" />
        </button>
      ) : null}
      {children}
    </div>
  );
}

function LedModelCard({
  model, brand, modelName, editable, reorderable,
  selectedRowId, onSelectRow, onRowsReorder, getReportHref, allocationsByRow,
  activeDraftList, onAddToList,
}: {
  model: MatrixModel; brand: string; modelName: string; editable: boolean;
  reorderable: boolean;
  selectedRowId: string | null; onSelectRow: (rowId: string) => void;
  onRowsReorder: (modelId: string, activeId: string, overId: string) => Promise<void>;
  getReportHref: (rowId: string) => string;
  allocationsByRow: Record<string, ActiveAllocation[]>;
  activeDraftList: EquipmentList | null; onAddToList: (row: MatrixRow) => void;
}) {
  const rows = sortRows(model.matrix_rows);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  function handleDragEnd(event: any) {
    if (!reorderable || !event.over || event.active.id === event.over.id) return;
    void onRowsReorder(model.id, String(event.active.id), String(event.over.id));
  }
  return (
    <InventoryStockCard recordType={"matrix_model"} recordId={model.id} data-led-model-card="true"
      className="relative min-w-0">
      {rows.length === 0 ? <p className="py-3 text-[10px] text-gray-400">{model.name} · No cabinet sizes yet.</p> :
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={rows.map(row=>row.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {rows.map(row=><SortableCabinetRow key={row.id} id={row.id} disabled={!reorderable}>
                <LedCabinetInventoryItem row={row} brand={brand} modelName={modelName}
                  searchName={model.name} description={model.description} editable={editable} selected={selectedRowId===row.id}
                  onSelect={()=>onSelectRow(row.id)} reportHref={getReportHref(row.id)}
                  allocations={allocationsByRow[row.id]??[]} activeDraftList={activeDraftList}
                  onAddToList={()=>onAddToList(row)}/>
              </SortableCabinetRow>)}
            </div>
          </SortableContext>
        </DndContext>}
    </InventoryStockCard>
  );
}

function SortableCabinetRow({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const companyStock=useCompanyInventoryTotals("matrix_row",id);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
    zIndex: isDragging ? 9999 : "auto",
    position: "relative",
  };

  if(companyStock?.local_total===0)return null;
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="relative"
    >
      {!disabled ? (
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          className="absolute -left-1 top-1/2 z-20 flex h-9 w-4 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-r-md bg-white/90 text-gray-400 shadow-sm ring-1 ring-gray-200 hover:bg-gray-50 hover:text-red-500 active:cursor-grabbing"
          aria-label="Drag to reorder cabinet"
          title="Drag to reorder"
        >
          <span className="h-5 w-1 rounded-full bg-current" />
        </button>
      ) : null}

      {children}
    </div>
  );
}

function LedCabinetInventoryItem({
  row, brand, modelName, searchName, description, editable, selected, onSelect, reportHref,
  allocations, activeDraftList, onAddToList,
}: {
  row: MatrixRow; brand: string; modelName: string; searchName: string; description?: string | null;
  editable: boolean; selected: boolean; onSelect: () => void; reportHref: string;
  allocations: ActiveAllocation[]; activeDraftList: EquipmentList | null; onAddToList: () => void;
}) {
  const reservations=usePendingReservations();
  const activeAllocated=movementAllocationQuantity(allocations);
  const legacyMovement=existingMovementQuantity(row,activeAllocated);
  const available=reservations.index.available("matrix_row",row.id,
    rowAvailableFromTotal(clampQty(row.qty),activeAllocated+legacyMovement,
      clampQty(row.maintenance_qty),reservations.index.quantity("matrix_row",row.id)));
  const untracked=Math.max(0,legacyMovement-clampQty(row.in_ksa_qty));
  return (
    <InventoryStockCard recordType={"matrix_row"} recordId={row.id} data-led-cabinet-row="true" data-led-inventory-item="true"
      tabIndex={editable && !activeDraftList ? 0 : undefined}
      onClick={(event)=>{
        if (!editable || activeDraftList || document.documentElement.dataset.hemsLayout!=="desktop") return;
        if ((event.target as Element).closest("a,button,input,select,textarea,label")) return;
        event.stopPropagation();onSelect();
      }}
      onKeyDown={(event)=>{
        if (event.target!==event.currentTarget || !editable || activeDraftList || document.documentElement.dataset.hemsLayout!=="desktop") return;
        if (event.key==="Enter" || event.key===" ") {event.preventDefault();event.stopPropagation();onSelect();}
      }}
      className={`rounded-2xl border bg-white px-3 py-3 transition ${selected ? "border-black ring-1 ring-black" : "border-gray-200"}`}>
      <div className="flex items-start gap-3 hems-wide:items-center">
        <PhotoBox photo={row.photo_data} name={`${searchName} ${row.cabinet_model||""} ${row.size}`}/>
        <div className="min-w-0 flex-1">
          <div className="min-w-0">
              <div className="block break-words text-[10px] text-gray-900 hems-wide:text-[11px]">
                <span className="font-bold">{brand}</span>{modelName ? <span>{` ${modelName}`}</span> : null}
              </div>
              {description ? <p className="mt-1 whitespace-pre-line break-words text-[8px] leading-3 text-gray-500 hems-wide:text-[9px]">{description}</p> : null}
              <p className="mt-1 break-words text-[8px] leading-4 text-gray-500 hems-wide:text-[9px]">
                {[row.cabinet_model,row.size].filter(Boolean).join(" · ")}
              </p>
              {row.pcs_per_box ? <p className="mt-1 text-[9px] font-medium text-gray-500">{row.pcs_per_box} pcs / box</p> : null}
            <InventoryQuantitySummary recordType="matrix_row" recordId={row.id} area={toSqm(1,row.size)} total={toSqm(row.qty,row.size)} available={toSqm(available,row.size)}
              maintenance={toSqm(clampQty(row.maintenance_qty),row.size)} inKsa={toSqm(row.in_ksa_qty,row.size)}
              search={searchName} unit="sqm"/>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
            <ReservedForStock type="matrix_row" id={row.id} area={toSqm(1,row.size)} unit="SQM"/>
            {allocations.map(allocation=><Link key={allocation.listId} href={`/inventory/lists/${allocation.listId}`}
              title={`${allocation.reference} · ${allocation.label}`}
              className={`max-w-full break-words rounded-lg px-2 py-1 text-[8px] font-semibold transition hover:opacity-80 hems-wide:text-[9px] ${allocation.listType==="maintenance" ? "bg-amber-100 text-amber-800" : allocation.status==="partially_returned" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"}`}>
              {formatSqm(toSqm(allocation.quantity,row.size))} sqm · {allocation.label}
            </Link>)}
            {untracked>0 ? <span className="rounded-lg bg-gray-100 px-2 py-1 text-[8px] font-semibold text-gray-600 hems-wide:text-[9px]">
              {formatSqm(toSqm(untracked,row.size))} sqm · Existing movement</span> : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-2 hems-wide:flex-row">
          <Link href={reportHref} aria-label={`Report for ${searchName} ${row.cabinet_model||""} ${row.size}`}
            className="inline-flex min-h-7 items-center rounded-lg border border-gray-300 bg-white px-2 text-[8px] font-medium text-gray-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700 hems-wide:text-[9px]">Report</Link>
          {activeDraftList ? <button type="button" onClick={onAddToList} data-hems-mobile-add="cabinets"
            aria-label={`Add ${searchName} ${row.size} to ${activeDraftList.reference}`}
            title={`Add cabinets to ${activeDraftList.reference}`}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-base font-bold text-white hover:bg-gray-800">+</button> : null}
          {editable && !activeDraftList ? <button type="button" onClick={onSelect}
            aria-label={`Open ${searchName} ${row.cabinet_model||row.size} tools`}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-base text-gray-700 hover:bg-gray-50">⋮</button> : null}
        </div>
      </div>
    </InventoryStockCard>
  );
}
