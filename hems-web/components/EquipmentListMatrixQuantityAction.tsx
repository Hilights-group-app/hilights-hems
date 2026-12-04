"use client";
import { canAppendDispatchedList } from "@/lib/equipmentLists";
import { createListSelectionCache } from "@/lib/listSelectionCache";
import { refreshPendingReservations, usePendingReservations } from "@/lib/usePendingReservations";
import { availableAfterReservations } from "@/lib/pendingReservations";
import { ReservationReadStatus } from "@/components/ReservedStockBadge";
import { useMaintenanceStock } from "@/lib/useMaintenanceStock";
import { receiptProgress } from "@/lib/receivedCorrection";
import { isOffline } from "@/lib/offline";
import Link from "next/link";

import { Loader2, PackagePlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  canCreateEquipmentLists,
  canEditReportForRoute,
  canManageEquipmentLists,
  getUserId,
} from "@/lib/authStore";
import { createClient } from "@/lib/supabase/client";
import {
  ACTIVE_EQUIPMENT_LIST_EVENT,
  ACTIVE_EQUIPMENT_LIST_KEY,
  EQUIPMENT_LIST_ITEMS_EVENT,
  equipmentListSummary,
  canAddToEquipmentList,
  type EquipmentList,
} from "@/lib/equipmentLists";

export type MatrixListTarget = {
  id: string;
  parentId: string | null;
  recordType: "matrix_model" | "matrix_row";
  displayName: string;
  blockName?: string | null;
  photoUrl?: string | null;
  description?: string | null;
  itemType?: "unit" | "cable" | "rack" | null;
  rowLabel?: string | null;
  total: number;
  inUse: number;
  maintenance: number;
  activeMaintenance?: number;
  inKsa: number;
};

type ExistingLine = {
  id: string;
  requested_quantity: number;
  approved_quantity: number;
  returned_ok_quantity: number;
  returned_maintenance_quantity: number;
};

type MatrixLineRow = ExistingLine & {
  inventory_record_type: "matrix_model" | "matrix_row";
  inventory_record_id: string;
};

type SupabaseBrowserClient = ReturnType<typeof createClient>;

const activeListCache = new Map<string, EquipmentList | null>();
const activeListRequests = new Map<
  string,
  Promise<EquipmentList | null>
>();
const matrixLinesCache = createListSelectionCache<Map<string, ExistingLine>>();

const ACTIVE_LIST_SELECT = `
  id, reference, list_type, status, client_company, event_name, venue,
  purpose, assigned_to, from_location_name, destination_name, pickup_date,
  return_date, setup_date, dismantling_date, loading_date, receiving_date,
  repair_company, maintenance_sent_date,
  notes, created_by, created_by_name, shared_with, created_at, updated_at
`;

function qty(value: unknown) {
  const parsed = Math.floor(Number(value) || 0);
  return Math.max(0, parsed);
}

function matrixLineKey(
  recordType: "matrix_model" | "matrix_row",
  recordId: string,
) {
  return `${recordType}:${recordId}`;
}

async function loadActiveListShared(
  supabase: SupabaseBrowserClient,
  listId: string,
  force = false,
) {
  if (!force && activeListCache.has(listId)) {
    return activeListCache.get(listId) ?? null;
  }

  const pending = activeListRequests.get(listId);
  if (pending) return pending;

  const request = (async () => {
    const { data, error } = await supabase
      .from("equipment_lists")
      .select(ACTIVE_LIST_SELECT)
      .eq("id", listId)
      .maybeSingle();

    if (error) throw error;

    const userId = getUserId();
    const manager = canManageEquipmentLists();
    const nextList =
      canAddToEquipmentList(data as EquipmentList | null, userId, manager)
        ? (data as EquipmentList)
        : null;
    activeListCache.set(listId, nextList);
    return nextList;
  })().finally(() => {
    activeListRequests.delete(listId);
  });

  activeListRequests.set(listId, request);
  return request;
}

async function loadMatrixLinesShared(
  supabase: SupabaseBrowserClient,
  listId: string,
) {
  const owner = getUserId();
  if (!owner) throw new Error("Sign in to check the selected list quantity.");
  if (typeof window !== "undefined") matrixLinesCache.watch(window, EQUIPMENT_LIST_ITEMS_EVENT);
  return matrixLinesCache.read(owner, listId, async () => {
    const lines = new Map<string, ExistingLine>();
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from("equipment_list_items")
        .select(
          "id,inventory_record_type,inventory_record_id,requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity",
        )
        .eq("list_id", listId)
        .in("inventory_record_type", ["matrix_model", "matrix_row"])
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + 999);

      if (error) throw error;
      if (getUserId() !== owner) throw new Error("The signed-in user changed.");
      for (const row of (data ?? []) as MatrixLineRow[]) {
        const key = matrixLineKey(
          row.inventory_record_type,
          row.inventory_record_id,
        );
        // Older active lists may contain several deliveries of the same record.
        const previous = lines.get(key);
        lines.set(key, {
          id: previous?.id || row.id,
          requested_quantity: (previous?.requested_quantity || 0) + (Number(row.requested_quantity) || 0),
          approved_quantity: (previous?.approved_quantity || 0) + (Number(row.approved_quantity) || 0),
          returned_ok_quantity: (previous?.returned_ok_quantity || 0) + (Number(row.returned_ok_quantity) || 0),
          returned_maintenance_quantity: (previous?.returned_maintenance_quantity || 0) + (Number(row.returned_maintenance_quantity) || 0),
        });
      }
      if ((data ?? []).length < 1000) break;
    }
    return lines;
  });
}

function writeMatrixLineCache(
  listId: string,
  recordType: "matrix_model" | "matrix_row",
  recordId: string,
  line: ExistingLine | null,
) {
  const owner = getUserId();
  if (!owner) return;
  matrixLinesCache.update(owner, listId, (previous) => {
    // A single saved row is not a complete list snapshot. Re-read when dirty.
    if (!previous) return undefined;
    const lines = new Map(previous);
    const key = matrixLineKey(recordType, recordId);
    if (line) lines.set(key, line);
    else lines.delete(key);
    return lines;
  });
}

export default function EquipmentListMatrixQuantityAction({
  target,
  category,
  subcategory,
  compact = false,
  variant = "default",
  onOpen,
}: {
  target: MatrixListTarget;
  category: string;
  subcategory: string;
  compact?: boolean;
  variant?: "default" | "topbar";
  onOpen?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const canBuildLists = canCreateEquipmentLists();
  const [activeList, setActiveList] = useState<EquipmentList | null>(null);
  const reservations = usePendingReservations(activeList?.id);
  const [open, setOpen] = useState(false);
  const [existingLine, setExistingLine] = useState<ExistingLine | null>(null);
  const [requested, setRequested] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [lineReady, setLineReady] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const saveBusy = useRef(false);
  const mounted = useRef(true);
  const selectionScope = useRef({ listId: activeList?.id, owner: getUserId() });
  selectionScope.current = { listId: activeList?.id, owner: getUserId() };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(()=>{if(open)void refreshPendingReservations(activeList?.id);},[open,activeList?.id]);

  const maintenanceList = activeList?.list_type === "maintenance";
  const maintenanceStock = useMaintenanceStock({listId: activeList?.id || "", recordType: target.recordType, recordId: target.id}, maintenanceList && open);
  const stockReady = maintenanceList ? maintenanceStock.ready : reservations.ready;
  const additionalMode = canAppendDispatchedList(activeList, canManageEquipmentLists());
  const progress = receiptProgress(existingLine);
  // Active additions use ONLY free extra stock, never the historical Sent total.
  const physicalAvailable = (maintenanceList
    ? Math.max(0, qty(target.maintenance) - qty(target.activeMaintenance))
    : availableAfterReservations(Math.max(
        0,
        qty(target.total) -
          qty(target.inUse) -
          qty(target.maintenance) -
          qty(target.inKsa),
      ), reservations.index.quantity(target.recordType,target.id),
        activeList?.status === "pending" ? qty(existingLine?.requested_quantity) : 0));
  const available = maintenanceList ? maintenanceStock.rows.get(target.id)?.selectable_quantity || 0 : reservations.index.available(
    target.recordType,target.id,physicalAvailable,activeList?.status === "pending");
  const canUseMaintenanceList =
    !maintenanceList ||
    canManageEquipmentLists() ||
    canEditReportForRoute(category, subcategory);

  useEffect(() => {
    let cancelled = false;
    let loadVersion = 0;

    async function syncActiveList(
      listId?: string | null,
      force = false,
    ) {
      const version = ++loadVersion;
      let nextListId = listId;

      if (nextListId === undefined) {
        try {
          nextListId = localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY);
        } catch {
          nextListId = null;
        }
      }

      setOpen(false);
      setMessage("");

      if (!nextListId) {
        setActiveList(null);
        return;
      }

      try {
        const data = await loadActiveListShared(supabase, nextListId, force);
        if (cancelled || version !== loadVersion) return;
        setActiveList(data);
      } catch (loadError) {
        if (cancelled || version !== loadVersion) return;
        console.error("load active equipment list error", loadError);
        setActiveList(null);
      }
    }

    function handleActiveListChange(event: Event) {
      const listId = (event as CustomEvent<{ listId?: string | null }>).detail
        ?.listId;
      void syncActiveList(listId ?? null, true);
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === ACTIVE_EQUIPMENT_LIST_KEY) {
        void syncActiveList(event.newValue, true);
      }
    }

    void syncActiveList();
    window.addEventListener(ACTIVE_EQUIPMENT_LIST_EVENT, handleActiveListChange);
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
    if ((!open && !compact) || !activeList) return;
    let cancelled = false;
    let loadVersion = 0;

    async function loadExistingLine() {
      const version = ++loadVersion;
      setLineReady(false);
      if (!matrixLinesCache.has(getUserId() || "", activeList!.id)) setLoading(true);
      setError("");

      try {
        const lines = await loadMatrixLinesShared(
          supabase,
          activeList!.id,
        );
        if (cancelled || version !== loadVersion) return;

        const first =
          lines.get(matrixLineKey(target.recordType, target.id)) ?? null;
        setExistingLine(first);
        setLineReady(true);
        setRequested(
          additionalMode ? (available > 0 ? 1 : 0) : first
            ? Math.min(qty(first.requested_quantity), available)
            : available > 0
              ? 1
              : 0,
        );
      } catch (loadError) {
        if (cancelled || version !== loadVersion) return;
        console.error("load matrix list quantity error", loadError);
        setExistingLine(null);
        setRequested(available > 0 ? 1 : 0);
        setError("Could not check this item in the list.");
      }

      setLoading(false);
    }

    function handleItemsChange(event: Event) {
      const detail = (
        event as CustomEvent<{
          listId?: string;
          matrixLinesCached?: boolean;
        }>
      ).detail;
      if (!detail?.listId || detail.listId === activeList!.id) {
        // The module-lifetime listener already invalidated this list once.
        void loadExistingLine();
      }
    }

    void loadExistingLine();
    window.addEventListener(EQUIPMENT_LIST_ITEMS_EVENT, handleItemsChange);
    return () => {
      cancelled = true;
      window.removeEventListener(EQUIPMENT_LIST_ITEMS_EVENT, handleItemsChange);
    };
  }, [activeList, additionalMode, available, compact, open, reloadTick, supabase, target.id, target.recordType]);

  async function saveQuantity(requestedOverride?: number) {
    const list = activeList;

    if (
      !list ||
      saveBusy.current || !lineReady || loading ||
      !stockReady ||
      !(
        canAppendDispatchedList(list, canManageEquipmentLists()) || list.status === "draft" ||
        (list.status === "pending" && canManageEquipmentLists())
      )
    ) {
      return;
    }
    if (isOffline()) { setError("The app is offline. Connect before adding equipment."); return; }

    const nextQuantity = qty(requestedOverride ?? requested);
    if (nextQuantity < 1) {
      setError("Enter a quantity of at least 1.");
      return;
    }
    if (nextQuantity > available) {
      setError(
        maintenanceList
          ? `Only ${available} Available or Maintenance unit${available === 1 ? " can" : "s can"} be sent for repair.`
          : `Only ${available} unit${available === 1 ? " is" : "s are"} available.`,
      );
      return;
    }

    saveBusy.current = true;
    setSaving(true);
    setError("");
    const owner = getUserId();
    const append = canAppendDispatchedList(list, canManageEquipmentLists());
    const sameSelection = () => mounted.current && getUserId() === owner && selectionScope.current.listId === list.id;

    const metadata = {
      category,
      subcategory,
      matrix_source: "generic",
      item_type: target.itemType || null,
      item_id: target.parentId || target.id,
      row_id: target.recordType === "matrix_row" ? target.id : null,
      row_label: target.rowLabel || null,
      photo_url: target.photoUrl || null,
      description: target.description || null,
    };

    try {
    const result = append
      ? await supabase.rpc("hems_add_active_matrix_quantity", {
          p_list_id: list.id, p_record_type: target.recordType, p_record_id: target.id,
          p_quantity: nextQuantity, p_parent_id: target.parentId,
          p_display_name: target.displayName, p_block_name: target.blockName || null,
          p_metadata: metadata, p_expected_requested: qty(existingLine?.requested_quantity),
        })
      : existingLine
      ? await supabase
          .from("equipment_list_items")
          .update({
            requested_quantity: nextQuantity,
            display_name: target.displayName,
            block_name: target.blockName || null,
            metadata,
          })
          .eq("id", existingLine.id)
          .eq("list_id", list.id)
          .select("id,requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity")
          .single()
      : await supabase.from("equipment_list_items").insert({
          list_id: list.id,
          inventory_record_type: target.recordType,
          inventory_record_id: target.id,
          parent_record_id: target.parentId,
          display_name: target.displayName,
          serial_number: null,
          block_name: target.blockName || null,
          requested_quantity: nextQuantity,
          approved_quantity: 0,
          metadata,
        }).select("id,requested_quantity,approved_quantity,returned_ok_quantity,returned_maintenance_quantity").single();

    if (result.error) throw result.error;
    if (!sameSelection()) {
      matrixLinesCache.invalidate(list.id);
      if (getUserId() === owner) window.dispatchEvent(new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, { detail: { listId: list.id, status: list.status } }));
      return;
    }

    const savedLine = result.data as ExistingLine;
    setExistingLine(savedLine);
    setRequested(append ? 1 : nextQuantity);
    writeMatrixLineCache(
      list.id,
      target.recordType,
      target.id,
      savedLine,
    );
    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status, matrixLinesCached: true },
      }),
    );

    const nextMessage = `${nextQuantity}${append ? " additional" : ""} unit${nextQuantity === 1 ? "" : "s"} ${append ? "dispatched" : "added"} to ${list.reference}`;
    setMessage(nextMessage);
    setTimeout(() => {
      setMessage((current) => (current === nextMessage ? "" : current));
    }, 1800);
    setOpen(false);
    } catch (failure: unknown) {
      if (!sameSelection()) return;
      const problem = failure as { message?: string };
      setError(problem?.message || "Could not confirm the change. Refresh quantities before trying again.");
      // In particular, never blindly repeat a delta after a lost response.
      matrixLinesCache.invalidate(list.id);
      setLineReady(false);
    } finally {
      saveBusy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  async function decreaseQuantity() {
    const list = activeList;
    if (!list || !existingLine || saving || saveBusy.current || !lineReady || additionalMode) return;
    const currentQuantity = qty(existingLine.requested_quantity);
    if (currentQuantity > 1) {
      await saveQuantity(currentQuantity - 1);
      return;
    }

    setSaving(true);
    setError("");

    const { error: deleteError } = await supabase
      .from("equipment_list_items")
      .delete()
      .eq("id", existingLine.id)
      .eq("list_id", list.id);

    if (deleteError) {
      console.error("remove matrix list quantity error", deleteError);
      alert(deleteError.message || "Failed to remove this item.");
      setSaving(false);
      return;
    }

    setExistingLine(null);
    setRequested(0);
    writeMatrixLineCache(
      list.id,
      target.recordType,
      target.id,
      null,
    );
    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status, matrixLinesCached: true },
      }),
    );
    setSaving(false);
  }

  if (!canBuildLists) return null;

  if (!activeList || !canUseMaintenanceList) {
    if (compact) return null;

    return (
      <button
        type="button"
        disabled
        title="Choose a Draft list from the left sidebar first"
        className="w-full cursor-not-allowed rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-2.5 text-center text-[10px] font-semibold text-gray-500"
      >
        + Add Units — Select a Draft List First
      </button>
    );
  }

  const quantityDialog = open ? (
    <div
      className="fixed inset-0 z-[10020] flex items-end justify-center sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Add ${target.displayName} to ${activeList.reference}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label="Close quantity picker"
        onClick={() => {
          if (!saving) setOpen(false);
        }}
        className="absolute inset-0 bg-black/50"
      />

      <div className="relative w-full rounded-t-3xl bg-white shadow-2xl sm:max-w-md sm:rounded-3xl">
        <div className="flex items-start gap-3 border-b border-gray-200 px-4 py-4 sm:px-5">
          {target.photoUrl ? (
            <img
              src={target.photoUrl}
              alt={target.displayName}
              className="h-12 w-12 shrink-0 rounded-xl border border-gray-100 bg-white object-cover"
            />
          ) : (
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-400">
              <PackagePlus size={20} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-gray-900">
              {target.displayName}
            </div>
            {target.rowLabel ? (
              <div className="mt-0.5 text-[10px] font-semibold text-gray-600">
                {target.rowLabel}
              </div>
            ) : null}
            <div className="mt-0.5 text-[10px] text-gray-500">
              Add to{" "}
              <span className="font-bold text-gray-800">
                {activeList.reference}
              </span>
              {equipmentListSummary(activeList)
                ? ` · ${equipmentListSummary(activeList)}`
                : ""}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close"
            disabled={saving}
            onClick={() => setOpen(false)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-50"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-4 px-4 py-5 sm:px-5">
          {!maintenanceList ? <ReservationReadStatus listId={activeList?.id} /> : null}
          {maintenanceList ? <p className="text-[10px] text-gray-500">Choose Available or Maintenance equipment. Available stock moves to Maintenance on approval.</p> : null}
          {additionalMode ? <div className="space-y-2 rounded-xl bg-blue-50 p-3 text-xs text-blue-900">
            {existingLine ? <p className="font-semibold">Sent {progress.sent} · Received {progress.received} · {progress.outside} Out</p> : null}
            <p>Add only NEW equipment being dispatched. This does not correct a previous receipt.</p>
            {["local_event", "dry_hire"].includes(activeList.list_type) ? <Link href={`/inventory/lists/${activeList.id}`} className="inline-block font-semibold underline">Wrong Received? Open list → Correct Received</Link> : null}
          </div> : null}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-gray-100 px-2 py-2.5">
              <div className="text-[8px] font-bold uppercase text-gray-400">
                Total
              </div>
              <div className="mt-1 text-sm font-bold text-gray-900">
                {qty(target.total)}
              </div>
            </div>
            <div className="rounded-xl bg-yellow-100 px-2 py-2.5">
              <div className="text-[8px] font-bold uppercase text-yellow-700">
                Maintenance
              </div>
              <div className="mt-1 text-sm font-bold text-yellow-800">
                {qty(target.maintenance)}
              </div>
            </div>
            <div className="rounded-xl bg-green-100 px-2 py-2.5">
              <div className="text-[8px] font-bold uppercase text-green-700">
                {maintenanceList ? "Can Send" : "Available"}
              </div>
              <div className="mt-1 text-sm font-bold text-green-800">
                {available}
              </div>
            </div>
          </div>

          {loading || (maintenanceList && maintenanceStock.loading) ? (
            <div className="flex items-center justify-center gap-2 py-5 text-xs text-gray-500">
              <Loader2 size={15} className="animate-spin" /> Loading quantity...
            </div>
          ) : (
            <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
              {additionalMode ? "Additional quantity" : "Quantity"}
              <input
                type="number"
                min={1}
                max={available || undefined}
                value={requested}
                autoFocus
                disabled={saving || available === 0}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setRequested(qty(event.target.value))}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void saveQuantity();
                }}
                className="mt-2 h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-black disabled:bg-gray-100"
              />
            </label>
          )}

          {error ? (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-[10px] font-medium text-red-700">
              {error}
            </div>
          ) : null}
          {maintenanceList && maintenanceStock.error ? <div role="alert" className="rounded-xl bg-red-50 p-3 text-[10px] text-red-700">
            {maintenanceStock.error}
            <button type="button" disabled={saving} onClick={maintenanceStock.refresh} className="ml-2 font-semibold underline">Retry</button>
          </div> : null}
          {!lineReady && !loading ? <button type="button" disabled={saving} onClick={() => {
            matrixLinesCache.invalidate(activeList.id);
            setReloadTick(value => value + 1);
          }} className="w-full rounded-xl border border-gray-300 p-2 text-xs font-semibold disabled:opacity-40">Refresh quantities</button> : null}

          <button
            type="button"
            onClick={() => void saveQuantity()}
            disabled={loading || saving || !lineReady || !stockReady || requested < 1 || requested > available}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-black px-4 text-[11px] font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <PackagePlus size={14} />
            )}
            {saving
              ? "Saving..."
              : additionalMode ? "Add & Dispatch" : existingLine
                ? "Update List Quantity"
                : "Add to List"}
          </button>
        </div>
      </div>
    </div>
  ) : null;
  const quantityDialogPortal =
    quantityDialog && typeof document !== "undefined"
      ? createPortal(quantityDialog, document.body)
      : null;

  if (compact && additionalMode) {
    return <>
      <div data-hems-mobile-add="quantity" className="inline-flex items-center gap-1.5" onClick={event => event.stopPropagation()}>
        <button type="button" disabled={saving || loading || (!maintenanceList && !reservations.ready)}
          onClick={event => {
            event.preventDefault(); event.stopPropagation();
            setRequested(available > 0 ? 1 : 0); setError(""); onOpen?.(); setOpen(true);
          }} aria-label={`Add additional equipment to ${activeList.reference}`} title="Add NEW equipment, not correct Received"
          className={variant === "topbar"
            ? "inline-flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 text-lg font-bold text-white disabled:opacity-40"
            : "inline-flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 bg-white text-[14px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"}>
          {saving || loading ? <Loader2 size={12} className="animate-spin" /> : "+"}
        </button>
      </div>
      {quantityDialogPortal}
    </>;
  }

  if (compact) {
    const currentQuantity = existingLine ? qty(existingLine.requested_quantity) : 0;

    if (currentQuantity > 0) {
      return (
        <>
          <div
            onClick={(event) => event.stopPropagation()}
            className="inline-flex h-6 items-center overflow-hidden rounded-full border border-gray-200 bg-gray-50 text-gray-800"
            data-hems-mobile-add="quantity"
            title={`Quantity in ${activeList.reference}`}
          >
            <button
              type="button"
              disabled={saving || !lineReady || canAppendDispatchedList(activeList, canManageEquipmentLists())}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void decreaseQuantity();
              }}
              aria-label={currentQuantity === 1 ? "Remove item from list" : "Decrease quantity"}
              className="grid h-full w-6 place-items-center text-[14px] font-medium hover:bg-gray-100 disabled:opacity-50"
            >
              −
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setError("");
                onOpen?.();
                setOpen(true);
              }}
              aria-label="Enter quantity"
              className="min-w-7 border-x border-gray-200 px-1 text-center text-[9px] font-semibold hover:bg-white disabled:opacity-50"
              title="Click to enter a quantity"
            >
              {saving ? (
                <Loader2 size={12} className="mx-auto animate-spin" />
              ) : (
                currentQuantity
              )}
            </button>
            <button
              type="button"
              disabled={saving || !lineReady || (!maintenanceList && (!reservations.ready || currentQuantity >= available))}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (maintenanceList) {setError(""); onOpen?.(); setOpen(true);}
                else void saveQuantity(currentQuantity + 1);
              }}
              aria-label="Increase quantity"
              className="grid h-full w-6 place-items-center text-[14px] font-medium leading-none hover:bg-gray-100 disabled:opacity-30"
            >
              +
            </button>
          </div>
          {quantityDialogPortal}
        </>
      );
    }

    return (
      <>
        <button
          type="button"
          disabled={saving || loading || (!maintenanceList && (!reservations.ready || available < 1))}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setRequested(available > 0 ? 1 : 0);
            setError("");
            onOpen?.();
            setOpen(true);
          }}
          data-hems-mobile-add="quantity"
          title={`Enter quantity for ${activeList.reference}`}
          className={variant === "topbar"
            ? "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-600 bg-red-600 text-lg font-bold leading-none text-white shadow-sm transition hover:bg-red-700 disabled:opacity-40"
            : "inline-flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 bg-white text-[14px] font-medium leading-none text-gray-700 transition hover:border-gray-400 hover:bg-gray-50 disabled:opacity-40"}
          aria-label="Enter quantity"
        >
          {saving || loading ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            "+"
          )}
        </button>
        {quantityDialogPortal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen?.();
          setOpen(true);
        }}
        className="w-full rounded-xl bg-red-600 px-3 py-2.5 text-center text-[11px] font-semibold text-white transition hover:bg-red-700"
      >
        + Add {additionalMode ? "More Equipment" : "Units"} to {activeList.reference}
      </button>

      {message ? (
        <div className="rounded-lg bg-green-50 px-2.5 py-2 text-[9px] font-medium text-green-700">
          {message}
        </div>
      ) : null}

      {quantityDialogPortal}
    </>
  );
}
