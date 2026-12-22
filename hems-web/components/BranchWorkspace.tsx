"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BRANCH_STORAGE_KEY, branchHome, workspaceBranch } from "@/lib/branchScope";
import InventoryRouteLoading from "@/components/InventoryRouteLoading";
import { setUserBranch, setUserDepartment, setUserRole } from "@/lib/authStore";
import { setInventoryBranch } from "@/lib/inventoryBranch";

export default function BranchWorkspace({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const login = pathname === "/login";
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (login) return;
    let alive = true;
    const branch = workspaceBranch();
    setInventoryBranch(branch);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    void (async () => {
      try {
        const result = await createClient().rpc("hems_branch_workspace").abortSignal(controller.signal);
        if (result.error || result.data?.version !== 1 || result.data?.permissions_version !== 1 || result.data?.branch !== branch) throw result.error || new Error("Branch workspace unavailable.");
        if (!alive) return;
        setUserRole(result.data.assigned_role);
        setUserBranch(result.data.user_branch);
        setUserDepartment(result.data.department || "");
        // Retire caches from the old company-wide inventory once, after migration.
        try {
          if (!localStorage.getItem("hems:full-branches:v1")) {
            sessionStorage.clear();
            const oldDraft = localStorage.getItem("hems:active-equipment-list-id");
            if (oldDraft && !localStorage.getItem("hems:active-equipment-list-id:dubai")) localStorage.setItem("hems:active-equipment-list-id:dubai", oldDraft);
            localStorage.setItem("hems:full-branches:v1", "1");
          }
        } catch {}
        setError(""); setReady(true);
      } catch {
        if (alive) { setReady(false); setError("The branch workspace could not be opened. Reload or contact Admin."); }
      } finally { window.clearTimeout(timer); }
    })();
    return () => { alive = false; window.clearTimeout(timer); controller.abort(); };
  }, [login, attempt]);
  useEffect(() => {
    const branch = workspaceBranch();
    const changed = (event: StorageEvent) => {
      if ((event.key === BRANCH_STORAGE_KEY || event.key === null) && workspaceBranch() !== branch) {
        try { sessionStorage.clear(); } catch {}
        window.location.assign(branchHome(window.location.pathname));
      }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  useEffect(() => {
    if (!ready || login || workspaceBranch() !== "ksa") return;
    // Realtime authorization has no per-request branch header. Refresh KSA
    // through scoped REST reads rather than relying on a Dubai-only socket.
    const tick = () => {
      if (document.visibilityState === "hidden" || navigator.onLine === false) return;
      for (const name of ["hems:equipment-lists-change", "hems:equipment-list-feed-change", "hems:maintenance-requests-change", "hems:notification-feed-change", "hems:branch-refresh"]) window.dispatchEvent(new Event(name));
    };
    const timer = window.setInterval(tick, 20000);
    return () => window.clearInterval(timer);
  }, [ready, login]);
  if (login) return children;
  if (error) return <div role="alert" className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}<button type="button" onClick={() => setAttempt(value => value + 1)} className="ml-3 min-h-10 rounded-lg border border-red-200 px-3 font-semibold">Retry</button></div>;
  return ready ? children : <InventoryRouteLoading />;
}
