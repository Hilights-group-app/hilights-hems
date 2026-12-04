"use client";

import {useEffect, useMemo, useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {getUserId} from "@/lib/authStore";
import {EQUIPMENT_LIST_ITEMS_EVENT, EQUIPMENT_LISTS_EVENT} from "@/lib/equipmentLists";
import {maintenanceScopeKey, readMaintenanceChoices, type MaintenanceChoice, type MaintenanceScope} from "@/lib/maintenanceStock";

export function useMaintenanceStock(scope: MaintenanceScope, enabled: boolean) {
  const client = useMemo(() => createClient(), []);
  const owner = getUserId() || "";
  const {listId, recordType, recordId = null, parentId = null} = scope;
  const key = maintenanceScopeKey(scope, owner);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState({key: "", ready: false, loading: false, error: "", rows: new Map<string, MaintenanceChoice>()});

  useEffect(() => {
    if (!enabled || !owner || !listId) {
      setState({key: "", ready: false, loading: false, error: "", rows: new Map()});
      return;
    }
    let active = true, version = 0;
    let controller: AbortController | undefined;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      controller?.abort();
      const abort = new AbortController(); controller = abort;
      const request = ++version;
      setState(previous => ({key, ready: false, loading: true, error: "", rows: previous.key === key ? previous.rows : new Map()}));
      const timer = setTimeout(() => abort.abort(), 15000);
      try {
        const {data, error} = await client.rpc("hems_maintenance_available", {
          p_list_id: listId, p_record_type: recordType, p_record_id: recordId, p_parent_record_id: parentId,
        }).abortSignal(abort.signal);
        if (error) throw error;
        const rows = readMaintenanceChoices(data, {listId, recordType, recordId, parentId});
        if (active && request === version && getUserId() === owner) setState({key, ready: true, loading: false, error: "", rows});
      } catch {
        if (active && request === version && getUserId() === owner) setState({key, ready: false, loading: false, rows: new Map(),
          error: "Could not check repair stock. Retry or refresh. If this update is new, install maintenance-available-stock.sql first."});
      } finally { clearTimeout(timer); }
    }
    function wake() {
      // A burst of save/feed events causes one read, with no background polling.
      ++version; controller?.abort();
      setState(previous => ({...previous, ready: false}));
      clearTimeout(scheduled); scheduled = setTimeout(() => void load(), 120);
    }
    void load();
    window.addEventListener("focus", wake);
    window.addEventListener(EQUIPMENT_LIST_ITEMS_EVENT, wake);
    window.addEventListener(EQUIPMENT_LISTS_EVENT, wake);
    window.addEventListener("hems:maintenance-requests-change", wake);
    return () => {
      active = false; ++version; controller?.abort(); clearTimeout(scheduled);
      window.removeEventListener("focus", wake);
      window.removeEventListener(EQUIPMENT_LIST_ITEMS_EVENT, wake);
      window.removeEventListener(EQUIPMENT_LISTS_EVENT, wake);
      window.removeEventListener("hems:maintenance-requests-change", wake);
    };
  }, [client, key, owner, listId, recordType, recordId, parentId, enabled, retry]);

  const current = enabled && state.key === key ? state : {
    key, ready: false, loading: enabled, error: "", rows: new Map<string, MaintenanceChoice>(),
  };
  return {...current, refresh: () => setRetry(value => value + 1)};
}
