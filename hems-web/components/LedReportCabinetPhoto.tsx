"use client";

import { useEffect, useMemo, useState } from "react";
import { ImageOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getUserId } from "@/lib/authStore";
import { isOffline, offlineStore } from "@/lib/offline";

/** Read the exact cabinet photo, without changing report or inventory records. */
export default function LedReportCabinetPhoto({ rowId, name }: { rowId: string; name: string }) {
  const supabase = useMemo(() => createClient(), []), owner = getUserId();
  const [image, setImage] = useState<{ owner: string | null; rowId: string; source: string }>({ owner, rowId, source: "" });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const controller = new AbortController(), key = `led-report-panel-photo:${rowId}`;
    const current = () => active && getUserId() === owner;
    setFailed(false);
    void (async () => {
      if (!owner) return;
      try {
        let source = "";
        if (isOffline()) {
          const store = await offlineStore();
          const cached = store.owner() === owner ? await store.get(owner, key) : null;
          if (store.owner() !== owner || cached?.row_id !== rowId) return;
          source = typeof cached.photo_data === "string" ? cached.photo_data : "";
        } else {
          const result = await supabase.from("matrix_rows").select("photo_data").eq("id", rowId).abortSignal(controller.signal).maybeSingle();
          if (result.error) throw result.error;
          source = typeof result.data?.photo_data === "string" ? result.data.photo_data : "";
          if (current()) void offlineStore().then(store => {
            if (current() && store.owner() === owner) return store.put(owner, key, { row_id: rowId, photo_data: source });
          }).catch(() => {});
        }
        if (current()) setImage({ owner, rowId, source });
      } catch {
        // A failed photo must never prevent opening/testing an event report.
        if (current()) setImage({ owner, rowId, source: "" });
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [supabase, rowId, owner]);
  const source = image.owner === owner && image.rowId === rowId && !failed ? image.source : "";
  return <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white p-1.5 sm:h-16 sm:w-16" data-led-report-panel-photo>
    {source ? <img src={source} alt={`Panel photo: ${name}`} onError={() => setFailed(true)} decoding="async" className="h-full w-full object-contain" />
      : <ImageOff size={21} className="text-gray-300" aria-label="Panel photo unavailable" />}
  </div>;
}
