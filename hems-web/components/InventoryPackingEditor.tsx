"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { canEditInventory, getUserId } from "@/lib/authStore";
import { isOffline } from "@/lib/offline";
import { MAX_PCS_PER_BOX, parsePcsPerBox, patchPackingCaches, type PackingRecordType } from "@/lib/inventoryPacking";

export function InventoryPackingField({ value, onChange, disabled = false }: {
  value: string; onChange: (value: string) => void; disabled?: boolean;
}) {
  return (
    <label className="block text-[10px] font-semibold text-gray-600 md:col-span-full">
      Pcs per box <span className="font-normal text-gray-400">(optional)</span>
      <input type="number" min={1} max={MAX_PCS_PER_BOX} step={1} inputMode="numeric"
        value={value} onChange={event => onChange(event.target.value)} disabled={disabled}
        placeholder="e.g. 12"
        className="mt-1 h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-[12px] font-normal text-gray-900 outline-none focus:border-black disabled:bg-gray-100" />
    </label>
  );
}

export default function InventoryPackingEditor({ recordType, recordId, value, disabled = false, onSaved }: {
  recordType: PackingRecordType; recordId: string; value?: number | null;
  disabled?: boolean; onSaved: (value: number | null) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [draft, setDraft] = useState(String(value ?? ""));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const busy = useRef(false), mounted = useRef(false);
  const scope = `${recordType}:${recordId}`;
  const context = useRef({ scope, value, owner: getUserId() });
  context.current = { scope, value, owner: getUserId() };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setDraft(String(value ?? "")); setMessage(""); }, [recordId, recordType, value]);
  let clean: number | null = null, valid = true;
  try { clean = parsePcsPerBox(draft); } catch { valid = false; }
  const changed = valid && clean !== (value ?? null);

  async function save() {
    if (disabled || busy.current || !changed || !canEditInventory()) return;
    if (isOffline()) { setMessage("App is offline. Connect to save packing details."); return; }
    const captured = context.current;
    busy.current = true; setSaving(true); setMessage("");
    const current = () => mounted.current && context.current.scope === captured.scope &&
      context.current.owner === captured.owner && getUserId() === captured.owner;
    try {
      const result = await supabase.rpc("hems_set_inventory_packing", {
        p_record_type: recordType, p_record_id: recordId, p_pcs_per_box: clean,
      });
      if (result.error) throw result.error;
      if (result.data?.id !== recordId || result.data?.pcs_per_box !== clean) {
        throw new Error("Packing save could not be verified. Reopen the item to check it.");
      }
      if (!current()) return;
      patchPackingCaches(recordId, clean);
      onSaved(clean);
      setMessage("Saved");
    } catch (error: unknown) {
      if (current()) {
        const failure = error as { code?: string; message?: string };
        setMessage(failure.code === "PGRST202" ? "Run inventory-packing.sql in Supabase first, then retry." :
          failure.message || "Packing details could not be saved.");
      }
    } finally {
      busy.current = false;
      if (current()) setSaving(false);
    }
  }

  return (
    <div className="mt-2 rounded-xl border border-gray-200 bg-gray-50 p-2.5">
      <InventoryPackingField value={draft} onChange={setDraft} disabled={disabled || saving} />
      {!valid ? <p role="alert" className="mt-1 text-[10px] text-red-600">Enter a positive whole number, or leave it blank.</p> : null}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span role="status" className={`text-[10px] ${message === "Saved" ? "text-green-700" : "text-red-600"}`}>{message}</span>
        <button type="button" onClick={() => void save()} disabled={disabled || saving || !changed}
          className="min-h-8 rounded-lg bg-gray-900 px-3 text-[10px] font-semibold text-white disabled:opacity-35">
          {saving ? "Saving..." : "Save Packing"}
        </button>
      </div>
    </div>
  );
}
