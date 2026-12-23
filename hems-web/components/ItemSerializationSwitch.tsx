"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isAdmin } from "@/lib/authStore";
import { isOffline } from "@/lib/offline";
import { serializationChanged, type SwitchableItem } from "@/lib/itemSerialization";

export function SerializedSwitch({ checked, disabled, onChange, compact = false }: {
  checked: boolean; disabled?: boolean; compact?: boolean; onChange: (checked: boolean) => void;
}) {
  return <div className={compact ? "mb-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5" : "my-2 rounded-xl border border-gray-200 bg-gray-50 p-3"}>
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] font-semibold text-gray-900">Serialized</span>
      <button type="button" role="switch" aria-label="Serialized" aria-checked={checked} disabled={disabled}
        onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${checked ? "bg-black" : "bg-gray-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
    {!compact && <p className="mt-1 text-[10px] leading-4 text-gray-500">{checked ? "Individual serials and a report page." : "Quantity only. No serials or report page."}</p>}
  </div>;
}

export default function ItemSerializationSwitch({ item, disabled, onChanged }: {
  item: SwitchableItem; disabled?: boolean; onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  async function change(serialized: boolean) {
    if (lock.current || disabled || !isAdmin()) return;
    if (isOffline()) { setError("The app is offline. Reconnect before changing serialization."); return; }
    const question = serialized
      ? `Enable Serialized for ${item.name}? New unit IDs will be created with empty serials and reports. Previously deleted report data cannot be restored.`
      : `Make ${item.name} non-serialized? ALL its serial numbers and report data (notes, testing dates and damage-photo links) will be permanently deleted. Quantities, stock statuses and saved event history are kept. This cannot be undone. Continue?`;
    if (!window.confirm(question)) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const result = await createClient().rpc("hems_set_item_serialized", { p_record_id: item.id, p_serialized: serialized, p_confirm_delete: !serialized });
      if (result.error) throw result.error;
      serializationChanged();
      await onChanged();
    } catch (failure) {
      setError((failure as {message?: string})?.message || "The change could not be confirmed. Reload inventory before retrying.");
    } finally { lock.current = false; setBusy(false); }
  }
  if (!isAdmin()) return null;
  return <div>
    <SerializedSwitch checked={item.serialized !== false} disabled={disabled || busy} onChange={value => void change(value)} />
    {busy ? <p role="status" className="text-[10px] text-gray-600">Changing item type…</p> : null}
    {error ? <p role="alert" className="my-2 text-[11px] text-red-700">{error}</p> : null}
  </div>;
}
