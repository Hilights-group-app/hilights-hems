"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { EQUIPMENT_LIST_ITEMS_EVENT, EQUIPMENT_LISTS_EVENT } from "@/lib/equipmentLists";
export type QuantityMovement = { id: string; label: string; quantity: number; reference: string };
export function useQuantityItemMovements(ids: string[]) {
  const key = [...ids].sort().join(","), client = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<Record<string, QuantityMovement[]>>({});
  useEffect(() => {
    let cancelled = false, timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      if (!key) { setRows({}); return; }
      const next: Record<string, QuantityMovement[]> = {};
      const targetIds = key.split(",");
      for (let chunk = 0; chunk < targetIds.length; chunk += 100) {
        for (let offset = 0; ; offset += 1000) {
          const result = await client.from("equipment_list_items")
            .select("id,inventory_record_id,approved_quantity,returned_ok_quantity,returned_maintenance_quantity,missing_quantity,equipment_lists!inner(id,reference,list_type,status,event_name,venue,client_company,destination_name)")
            .eq("inventory_record_type", "matrix_model").in("inventory_record_id", targetIds.slice(chunk, chunk + 100))
            .in("equipment_lists.status", ["active", "partially_returned"]).neq("equipment_lists.list_type", "maintenance")
            .order("id").range(offset, offset + 999);
          if (cancelled) return;
          if (result.error) return; // Stock remains authoritative; never invent a location.
          for (const row of result.data || []) {
            const list = (Array.isArray(row.equipment_lists) ? row.equipment_lists[0] : row.equipment_lists) as unknown as Record<string, string>;
            const quantity = Math.max(0, Number(row.approved_quantity) - Number(row.returned_ok_quantity) - Number(row.returned_maintenance_quantity) - Number(row.missing_quantity || 0));
            if (!list || !quantity) continue;
            const label = list.list_type === "local_event" ? [list.event_name, list.venue].filter(Boolean).join(" · ") : list.client_company || list.destination_name || list.reference;
            (next[row.inventory_record_id] ||= []).push({ id: list.id, reference: list.reference, quantity, label });
          }
          if ((result.data || []).length < 1000) break;
        }
      }
      if (!cancelled) setRows(next);
    }
    function refresh() { clearTimeout(timer); timer = setTimeout(() => void load(), 200); }
    void load(); window.addEventListener(EQUIPMENT_LIST_ITEMS_EVENT, refresh); window.addEventListener(EQUIPMENT_LISTS_EVENT, refresh);
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener(EQUIPMENT_LIST_ITEMS_EVENT, refresh); window.removeEventListener(EQUIPMENT_LISTS_EVENT, refresh); };
  }, [key, client]);
  return rows;
}
export default function QuantityItemMovements({ rows }: { rows: QuantityMovement[] }) {
  if (!rows.length) return null;
  return <div className="mt-1 flex flex-wrap gap-1">{rows.map((row, index) => <Link key={`${row.id}:${index}`} href={`/inventory/lists/${row.id}`}
    onClick={event => event.stopPropagation()} title={row.reference} className="rounded-lg bg-blue-100 px-2 py-1 text-[9px] font-semibold text-blue-800">{row.quantity} pcs · {row.label}</Link>)}</div>;
}
