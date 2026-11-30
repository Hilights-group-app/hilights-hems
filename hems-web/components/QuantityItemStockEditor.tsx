"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isOffline } from "@/lib/offline";
import { serializationChanged, type SwitchableItem } from "@/lib/itemSerialization";

export default function QuantityItemStockEditor({ item, onSaved }: { item: SwitchableItem; onSaved: () => Promise<void> }) {
  const [total, setTotal] = useState(item.stock?.total || 0), [maintenance, setMaintenance] = useState(item.stock?.maintenance || 0);
  const [ksa, setKsa] = useState(item.stock?.inKsa || 0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save() {
    if (busy) return;
    if (isOffline()) { setError("The app is offline."); return; }
    setBusy(true); setError("");
    try {
      const result = await createClient().rpc("hems_edit_quantity_only_stock", { p_record_id: item.id, p_total: total, p_maintenance: maintenance, p_ksa: ksa });
      if (result.error) throw result.error;
      serializationChanged(); await onSaved();
    } catch (failure) { setError((failure as {message?: string})?.message || "Stock change could not be confirmed. Reload before retrying."); }
    finally { setBusy(false); }
  }
  return <div className="my-3 rounded-xl border border-gray-200 p-3">
    <div className="grid grid-cols-3 gap-2">{[["Total Qty", total, setTotal], ["Maintenance", maintenance, setMaintenance], ["In KSA", ksa, setKsa]].map(([label, value, setter]) =>
      <label key={String(label)} className="text-[9px] font-semibold text-gray-600">{String(label)}<input type="number" min={0} step={1} disabled={busy}
        value={value as number} onChange={event => (setter as (n: number) => void)(Number(event.target.value))}
        className="mt-1 h-9 w-full rounded-lg border border-gray-300 px-2 text-[11px] text-gray-900" /></label>)}</div>
    <p className="my-2 text-[9px] text-gray-500">Use Lists for dispatch and receipt. Stock edits are blocked while a list is open.</p>
    {error ? <p role="alert" className="mb-2 text-[10px] text-red-700">{error}</p> : null}
    <button type="button" disabled={busy} onClick={() => void save()} className="w-full rounded-lg bg-black py-2 text-[10px] font-semibold text-white disabled:opacity-40">{busy ? "Saving…" : "Save Quantities"}</button>
  </div>;
}
