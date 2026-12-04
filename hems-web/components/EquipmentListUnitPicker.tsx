"use client";
import EquipmentListPickerOverlay from "@/components/EquipmentListPickerOverlay";
import { canAppendDispatchedList } from "@/lib/equipmentLists";
import { refreshPendingReservations, usePendingReservations } from "@/lib/usePendingReservations";
import { ReservationReadStatus } from "@/components/ReservedStockBadge";
import { canManageEquipmentLists } from "@/lib/authStore";
import { sortByFixtureId } from "@/lib/equipmentListOrder";
import { useMaintenanceStock } from "@/lib/useMaintenanceStock";

import { Check, Loader2, PackagePlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  EQUIPMENT_LIST_ITEMS_EVENT,
  equipmentListSummary,
  type EquipmentList,
} from "@/lib/equipmentLists";

type UnitRow = {
  id: string;
  unit_no: number | null;
  serial: string | null;
  status: string | null;
};

type PickerItem = {
  id: string;
  name: string;
  photo_url?: string | null;
  fixture_type?: string | null;
  description?: string | null;
};

function unitLabel(unit: UnitRow) {
  if (unit.serial?.trim()) return unit.serial.trim();
  if (unit.unit_no !== null) return `Unit ${unit.unit_no}`;
  return "No serial number";
}

export default function EquipmentListUnitPicker({
  list,
  item,
  category,
  subcategory,
  allowPendingReview = false,
  onClose,
  onAdded,
}: {
  list: EquipmentList;
  item: PickerItem;
  category: string;
  subcategory: string;
  allowPendingReview?: boolean;
  onClose: () => void;
  onAdded: (count: number) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const reservations = usePendingReservations(list.id);
  const maintenanceList = list.list_type === "maintenance";
  const maintenanceStock = useMaintenanceStock({listId: list.id, recordType: "unit", parentId: item.id}, maintenanceList);
  const stockReady = maintenanceList ? maintenanceStock.ready : reservations.ready;
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [existingIds, setExistingIds] = useState<Set<string>>(new Set());
  const [activeRepairIds, setActiveRepairIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [autoQuantity, setAutoQuantity] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  useEffect(() => {
    let cancelled = false;

    async function loadUnits() {
      setLoading(true);
      setError("");
      // Share one live reservation refresh for the opened picker, not per unit.
      void refreshPendingReservations(list.id);

      let unitsQuery = supabase
        .from("units")
        .select("id,unit_no,serial,status")
        .eq("item_id", item.id);

      unitsQuery =
        list.list_type === "maintenance"
          ? unitsQuery.or("status.eq.available,status.is.null,status.eq.maintenance")
          : unitsQuery.or(
              ["draft","pending"].includes(list.status) && ["local_event","dry_hire"].includes(list.list_type)
                ? "status.eq.available,status.is.null,status.eq.in_use"
                : "status.eq.available,status.is.null");

      const [unitsResult, existingResult, activeRepairResult] = await Promise.all([
        unitsQuery.order("unit_no", { ascending: true }),
        supabase
          .from("equipment_list_items")
          .select("inventory_record_id")
          .eq("list_id", list.id)
          .eq("inventory_record_type", "unit")
          .eq("parent_record_id", item.id),
        list.list_type === "maintenance"
          ? supabase
              .from("maintenance_requests")
              .select("inventory_record_id")
              .eq("source_type", "maintenance")
              .eq("inventory_record_type", "unit")
              .eq("parent_record_id", item.id)
              .in("status", ["sent", "received"])
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (cancelled) return;

      if (unitsResult.error) {
        console.error("load available units error", unitsResult.error);
        setError("Could not load the available units.");
        setUnits([]);
      } else {
        setUnits(sortByFixtureId((unitsResult.data ?? []) as UnitRow[]));
      }

      if (existingResult.error) {
        console.error("load existing list units error", existingResult.error);
        setError("Could not check the units already in this list.");
        setExistingIds(new Set());
      } else {
        setExistingIds(
          new Set(
            (existingResult.data ?? []).map((row: { inventory_record_id: string | null }) =>
              String(row.inventory_record_id),
            ),
          ),
        );
      }

      if (activeRepairResult.error) {
        console.error(
          "load active maintenance assignments error",
          activeRepairResult.error,
        );
        setActiveRepairIds(new Set());
      } else {
        setActiveRepairIds(
          new Set(
            (activeRepairResult.data ?? []).map((row: { inventory_record_id: string | null }) =>
              String(row.inventory_record_id),
            ),
          ),
        );
      }

      setLoading(false);
    }

    void loadUnits();

    return () => {
      cancelled = true;
    };
  }, [item.id, list.id, list.list_type, list.status, supabase]);

  const selectableIds = useMemo(
    () =>
      units
        .filter(
          (unit) =>
            !existingIds.has(unit.id) && !activeRepairIds.has(unit.id)
              && (maintenanceList ? maintenanceStock.ready && (maintenanceStock.rows.get(unit.id)?.selectable_quantity || 0)>0 : reservations.index.available("unit",unit.id,
                (unit.status === "available" || unit.status == null) && reservations.index.quantity("unit",unit.id) === 0 ? 1 : 0)>0),
        )
        .map((unit) => unit.id),
    [activeRepairIds, existingIds, units, reservations.index, maintenanceList, maintenanceStock.ready, maintenanceStock.rows],
  );

  const allSelected =
    selectableIds.length > 0 &&
    selectableIds.every((unitId) => selectedIds.has(unitId));
  const canAddToList =
    canAppendDispatchedList(list, canManageEquipmentLists()) ||
    list.status === "draft" ||
    (allowPendingReview && list.status === "pending");

  function toggleUnit(unitId: string) {
    if (!selectableIds.includes(unitId) || saving || !stockReady) return;

    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      setAutoQuantity(next.size);
      return next;
    });
  }

  function toggleAll() {
    if (saving || !stockReady) return;
    const next = allSelected ? new Set<string>() : new Set(selectableIds);
    setSelectedIds(next);
    setAutoQuantity(next.size);
  }

  function autoSelectQuantity(value: unknown) {
    if (saving || !stockReady) return;

    const parsed = Math.floor(Number(value) || 0);
    const nextQuantity = Math.max(0, Math.min(selectableIds.length, parsed));
    setAutoQuantity(nextQuantity);
    setSelectedIds(new Set(selectableIds.slice(0, nextQuantity)));
  }

  async function addSelectedUnits() {
    if (saving || loading || !canAddToList || !stockReady) return;

    const selectedUnits = units.filter(
      (unit) => selectedIds.has(unit.id) && selectableIds.includes(unit.id),
    );

    if (selectedUnits.length === 0) return;

    setSaving(true);
    setError("");

    const payload = selectedUnits.map((unit) => ({
      list_id: list.id,
      inventory_record_type: "unit" as const,
      inventory_record_id: unit.id,
      parent_record_id: item.id,
      display_name: item.name,
      serial_number: unit.serial?.trim() || null,
      requested_quantity: 1,
      approved_quantity: 0,
      metadata: {
        category,
        subcategory,
        item_id: item.id,
        unit_no: unit.unit_no,
        fixture_type: item.fixture_type || null,
        photo_url: item.photo_url || null,
        description: item.description || null,
      },
    }));

    const { error: insertError } = await supabase
      .from("equipment_list_items")
      .insert(payload);

    if (insertError) {
      console.error("add units to equipment list error", insertError);
      setError(insertError.message || "Failed to add the selected units.");
      setSaving(false);
      return;
    }

    const insertedIds = new Set(selectedUnits.map((unit) => unit.id));
    setExistingIds((current) => new Set([...current, ...insertedIds]));
    setSelectedIds(new Set());
    setAutoQuantity(0);

    window.dispatchEvent(
      new CustomEvent(EQUIPMENT_LIST_ITEMS_EVENT, {
        detail: { listId: list.id, status: list.status },
      }),
    );

    onAdded(selectedUnits.length);
    setSaving(false);
    onClose();
  }

  return (
    <EquipmentListPickerOverlay label={`Add ${item.name} to ${list.reference}`}>
      <button
        type="button"
        aria-label="Close unit picker"
        onClick={() => {
          if (!saving) onClose();
        }}
        className="absolute inset-0 bg-black/50"
      />

      <div className="relative flex w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-xl sm:rounded-3xl" style={{maxHeight:"min(90dvh, calc(100% - 12px))"}}>
        <div className="flex shrink-0 items-start gap-3 border-b border-gray-200 px-4 py-4 sm:px-5">
          {item.photo_url ? (
            <img
              src={item.photo_url}
              alt={item.name}
              className="h-12 w-12 shrink-0 rounded-xl border border-gray-100 bg-white object-cover"
            />
          ) : (
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-400">
              <PackagePlus size={20} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-gray-900">
              {item.name}
            </div>
            <div className="mt-0.5 text-[10px] text-gray-500">
              Add to <span className="font-bold text-gray-800">{list.reference}</span>
              {equipmentListSummary(list)
                ? ` · ${equipmentListSummary(list)}`
                : ""}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close"
            disabled={saving}
            onClick={onClose}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600 transition hover:bg-gray-200 disabled:opacity-50"
          >
            <X size={15} />
          </button>
        </div>

        <div data-hems-picker-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {list.list_type !== "maintenance" ? <div className="px-4 py-2"><ReservationReadStatus listId={list.id} /></div> : null}
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 sm:px-5">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
              {list.list_type === "maintenance"
                ? "Available & Maintenance Units"
                : "Available Units"}
            </div>
            <div className="mt-0.5 text-[9px] text-gray-400">
              {list.list_type === "maintenance"
                ? "Available units move to Maintenance when this list is approved."
                : "Choose the exact serial numbers for this list."}
            </div>
          </div>

          {selectableIds.length > 0 ? (
            <button
              type="button"
              onClick={toggleAll}
              disabled={saving || !stockReady}
              className="shrink-0 rounded-full border border-gray-300 px-2.5 py-1 text-[9px] font-semibold text-gray-600 transition hover:border-black hover:text-black disabled:opacity-50"
            >
              {allSelected ? "Clear all" : "Select all"}
            </button>
          ) : null}
        </div>

        {selectableIds.length > 0 ? (
          <div className="border-b border-gray-100 bg-gray-50 px-4 py-3 sm:px-5">
            <label className="block">
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
                Quantity — Auto Select Fixture IDs
              </span>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={selectableIds.length}
                  value={autoQuantity}
                  disabled={saving}
                  onChange={(event) => autoSelectQuantity(event.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-black disabled:opacity-50"
                />
                <div className="shrink-0 rounded-xl border border-gray-200 bg-white px-3 py-2 text-[9px] text-gray-500">
                  Max {selectableIds.length}
                </div>
              </div>
              <span className="mt-1.5 block text-[9px] leading-4 text-gray-400">
                Enter a quantity and the first available fixture IDs will be
                selected automatically. You can still change them manually.
              </span>
            </label>
          </div>
        ) : null}

        <div className="px-3 py-3 sm:px-5">
          {loading || (maintenanceList && maintenanceStock.loading) ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-gray-500">
              <Loader2 size={15} className="animate-spin" />
              Loading units...
            </div>
          ) : units.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-300 px-4 py-10 text-center text-[11px] text-gray-500">
              {list.list_type === "maintenance"
                ? "No Available or Maintenance units for this item."
                : "No available units for this fixture."}
            </div>
          ) : (
            <div className="space-y-2">
              {units.map((unit) => {
                const alreadyAdded = existingIds.has(unit.id);
                const alreadyAtRepair = activeRepairIds.has(unit.id);
                const reserved = maintenanceList
                  ? unit.status !== "maintenance" && maintenanceStock.ready && (maintenanceStock.rows.get(unit.id)?.selectable_quantity || 0)<1
                  : reservations.index.quantity("unit",unit.id) > 0;
                const unavailable = maintenanceList
                  ? (maintenanceStock.rows.get(unit.id)?.selectable_quantity || 0)<1
                  : reservations.index.available("unit",unit.id,
                    (unit.status === "available" || unit.status == null) && !reserved ? 1 : 0) < 1;
                const selected = selectedIds.has(unit.id);

                return (
                  <button
                    key={unit.id}
                    type="button"
                    onClick={() => toggleUnit(unit.id)}
                    disabled={loading || alreadyAdded || alreadyAtRepair || unavailable || saving || !stockReady}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition ${
                      alreadyAdded || alreadyAtRepair
                        ? "cursor-default border-gray-100 bg-gray-50 opacity-60"
                        : selected
                          ? "border-black bg-gray-50"
                          : "border-gray-200 bg-white hover:border-gray-400"
                    }`}
                  >
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${
                        selected || alreadyAdded || alreadyAtRepair
                          ? "border-black bg-black text-white"
                          : "border-gray-300 bg-white"
                      }`}
                    >
                      {selected || alreadyAdded || alreadyAtRepair ? (
                        <Check size={12} />
                      ) : null}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-semibold text-gray-900">
                        {unitLabel(unit)}
                        {unavailable && !alreadyAtRepair && !alreadyAdded ? <span className="ml-2 text-orange-700">{maintenanceList ? "Unavailable for repair" : reserved ? "Reserved" : "Unavailable for these dates"}</span> : null}
                      </span>
                      <span className="mt-0.5 block text-[9px] text-gray-400">
                        Unit {unit.unit_no ?? "—"}
                        {unit.serial?.trim() ? ` · Serial ${unit.serial.trim()}` : " · Serial not entered"}
                      </span>
                    </span>

                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[8px] font-bold ${
                        alreadyAdded || alreadyAtRepair
                          ? "bg-gray-200 text-gray-500"
                          : maintenanceList && unit.status === "maintenance"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-green-100 text-green-700"
                      }`}
                    >
                      {alreadyAdded
                        ? "Added"
                        : alreadyAtRepair
                          ? "At Repair"
                        : maintenanceList && unit.status === "maintenance"
                          ? "Maintenance"
                          : "Available"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {error ? (
            <div className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-[10px] font-medium text-red-700">
              {error}
            </div>
          ) : null}
          {maintenanceList && maintenanceStock.error ? <div role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-[10px] text-red-700">
            {maintenanceStock.error}
            <button type="button" disabled={saving} onClick={maintenanceStock.refresh} className="ml-2 font-semibold underline">Retry</button>
          </div> : null}
        </div>

        </div>
        <div data-hems-picker-footer className="shrink-0 border-t border-gray-200 bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3 sm:px-5 sm:pb-4">
          <button
            type="button"
            onClick={() => void addSelectedUnits()}
            disabled={loading || saving || selectedIds.size === 0 || !canAddToList || !stockReady}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-black px-4 text-[11px] font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <PackagePlus size={14} />}
            {saving ? "Adding..." : selectedIds.size===0 ? "Select serials to add" : `Add ${selectedIds.size} unit${selectedIds.size===1?"":"s"} to list`}
          </button>
        </div>
      </div>
    </EquipmentListPickerOverlay>
  );
}
