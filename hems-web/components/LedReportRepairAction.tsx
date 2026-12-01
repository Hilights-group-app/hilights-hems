"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, RefreshCw, Wrench, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { canEditReportForRoute, getUserId } from "@/lib/authStore";
import { isOffline, offlineStore } from "@/lib/offline";
import { ledCabinetArea, ledEventSquareMetres } from "@/lib/ledEventReports";
import { faultyCabinetsFromInput, localLedRepairCapacity, type LedSummaryWorkspace } from "@/lib/ledPanelSummary";

type Props = {
  category: string; subcategory: string; rowId: string; reportId: string;
  remaining: number; disabled?: boolean;
  onRepaired: (reportId: string, remaining: number) => void;
  onBusyChange?: (busy: boolean) => void;
  refreshHistory?: boolean;
  fullWidth?: boolean;
};
const message = (failure: unknown) => (failure as { message?: string })?.message || "The repair could not be confirmed. Refresh this report before trying again.";

export default function LedReportRepairAction({ category, subcategory, rowId, reportId, remaining, disabled = false, onRepaired, onBusyChange, refreshHistory = true, fullWidth = false }: Props) {
  const supabase = useMemo(() => createClient(), []), editable = canEditReportForRoute(category, subcategory);
  const [open, setOpen] = useState(false), [workspace, setWorkspace] = useState<LedSummaryWorkspace | null>(null);
  const [quantity, setQuantity] = useState(""), [note, setNote] = useState("");
  const [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [revision, setRevision] = useState(0);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const busy = useRef(false), mounted = useRef(false), readVersion = useRef(0), button = useRef<HTMLButtonElement | null>(null);
  const cacheRead = useRef<AbortController | null>(null);
  const activity = useRef(onBusyChange); activity.current = onBusyChange;
  const context = useRef({ rowId, reportId, owner: getUserId() });
  context.current = { rowId, reportId, owner: getUserId() };
  const current = (captured: typeof context.current) => mounted.current && captured.rowId === context.current.rowId && captured.reportId === context.current.reportId && captured.owner === getUserId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; ++readVersion.current; cacheRead.current?.abort(); if (busy.current) activity.current?.(false); }; }, []);
  useEffect(() => {
    if (!open) return;
    const captured = { ...context.current }, version = ++readVersion.current, controller = new AbortController();
    const valid = () => current(captured) && version === readVersion.current;
    setLoading(true); setError(""); setWorkspace(null);
    void (async () => {
      try {
        if (isOffline()) throw new Error("App is offline. Connect to record repaired panels.");
        const result = await supabase.rpc("hems_led_panel_summary", { p_report_id: reportId }).abortSignal(controller.signal);
        if (result.error) throw result.error;
        const data = result.data as LedSummaryWorkspace;
        if (data?.report?.id !== reportId || data.row?.id !== rowId) throw new Error("This report does not belong to the selected cabinet.");
        if (data.report.stock_mode !== "panel_summary") throw new Error("Open this previous report to review its issue-based repair history first.");
        if (valid()) setWorkspace(data);
      } catch (failure) { if (valid()) setError(message(failure)); }
      finally { if (valid()) setLoading(false); }
    })();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy.current) { setOpen(false); button.current?.focus(); } };
    document.addEventListener("keydown", escape);
    return () => { controller.abort(); document.removeEventListener("keydown", escape); };
  }, [supabase, open, reportId, rowId, revision]);

  function openDialog() {
    if (busy.current || disabled || !editable || !canEditReportForRoute(category, subcategory)) return;
    if (isOffline()) { setError("App is offline. Connect to record repaired panels."); return; }
    setQuantity(""); setNote(""); setError(""); setNotice(""); setOpen(true);
  }
  function closeDialog() { if (!busy.current) { setOpen(false); button.current?.focus(); } }

  // A completed repair invalidates only this report's saved detail snapshot.
  // Update cached hub quantities immediately; the next online detail read reloads its history.
  async function updateSavedQuantities(owner: string | null, confirmedRemaining: number) {
    if (!owner || getUserId() !== owner) return;
    try {
      const store = await offlineStore();
      if (store.owner() !== owner || getUserId() !== owner) return;
      await store.remove(owner, `led-panel-summary-v1:${reportId}`);
      if (store.owner() !== owner || getUserId() !== owner) return;
      const key = `led-event-workspace:${rowId}`, hub = await store.get(owner, key);
      if (hub?.row?.id === rowId && Array.isArray(hub.reports) && store.owner() === owner && getUserId() === owner) {
        await store.put(owner, key, { ...hub, reports: hub.reports.map((report: { id: string }) => report.id === reportId ? { ...report, remaining_quantity: confirmedRemaining } : report) });
      }
    } catch { /* Online repair may succeed even when browser storage is unavailable. */ }
  }

  async function refreshSavedHistory(captured: typeof context.current) {
    if (!captured.owner || !current(captured) || isOffline()) return;
    const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(), 10000);
    cacheRead.current?.abort(); cacheRead.current = controller;
    try {
      const result = await supabase.rpc("hems_led_panel_summary", { p_report_id: reportId }).abortSignal(controller.signal);
      if (result.error || !current(captured) || result.data?.report?.id !== reportId || result.data?.row?.id !== rowId) return;
      const store = await offlineStore();
      if (current(captured) && store.owner() === captured.owner) await store.put(captured.owner, `led-panel-summary-v1:${reportId}`, result.data);
    } catch { /* The next online report open can refresh history if this background read failed. */ }
    finally { window.clearTimeout(timer); if (cacheRead.current === controller) cacheRead.current = null; }
  }

  async function confirmRepair() {
    if (busy.current || disabled || !workspace?.ledger || !editable || !canEditReportForRoute(category, subcategory)) return;
    const captured = { ...context.current };
    setError("");
    try {
      if (isOffline()) throw new Error("App is offline. Connect to record repaired panels.");
      const localCapacity = localLedRepairCapacity(workspace);
      if (workspace.external_repair_quantity > 0 && localCapacity <= 0) throw new Error("Complete Received / Tested for panels assigned to external repair. This report has no confirmed local repair quantity.");
      if (!quantity.trim()) throw new Error("Enter the repaired quantity.");
      const cabinets = faultyCabinetsFromInput(quantity, ledCabinetArea(workspace.row.size), Number.MAX_SAFE_INTEGER);
      const expected = Math.max(0, workspace.ledger.stock_quantity || 0);
      if (cabinets <= 0 || cabinets > expected) throw new Error("Repaired quantity must be positive and cannot exceed the remaining affected panels.");
      if (cabinets > localCapacity) throw new Error("Repaired quantity exceeds this report's local repair capacity. External repair stock must stay in Maintenance.");
      busy.current = true; setSaving(true); activity.current?.(true);
      const result = await supabase.rpc("hems_repair_led_issue", { p_issue_id: workspace.ledger.id, p_quantity: cabinets, p_expected_remaining: expected, p_note: note });
      if (result.error) throw result.error;
      const confirmed = result.data?.issue;
      if (confirmed?.id !== workspace.ledger.id || confirmed.matrix_row_id !== rowId || !Number.isInteger(confirmed.stock_quantity) || confirmed.stock_quantity < 0) {
        throw new Error("Repair result could not be verified. Refresh the report before trying again.");
      }
      await updateSavedQuantities(captured.owner, confirmed.stock_quantity);
      if (!current(captured)) return;
      setOpen(false); setQuantity(""); setNote("");
      setNotice(result.data.already_repaired ? "Already recorded. Stock was not released again." : "Repair recorded.");
      onRepaired(reportId, confirmed.stock_quantity);
      if (refreshHistory) void refreshSavedHistory(captured);
      button.current?.focus();
    } catch (failure) { if (current(captured)) setError(message(failure)); }
    finally { busy.current = false; activity.current?.(false); if (current(captured)) setSaving(false); }
  }

  if (!editable) return null;
  const area = workspace ? ledCabinetArea(workspace.row.size) : null;
  const available = Math.max(0, workspace?.ledger?.stock_quantity || 0);
  const localCapacity = workspace ? localLedRepairCapacity(workspace) : 0;
  const display = (value: number) => ledEventSquareMetres(value, workspace?.row.size || "");
  const blocked = disabled || !workspace || loading || saving || localCapacity <= 0;
  return <div className="relative min-w-0" data-led-report-repair-action>
    <button ref={button} type="button" onClick={openDialog} disabled={disabled || saving || remaining <= 0}
      className={"inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-3 text-xs font-medium text-green-700 hover:bg-green-100 disabled:cursor-default disabled:opacity-50 " + (fullWidth ? "w-full" : "")}>
      {remaining > 0 ? <Wrench size={13} /> : <Check size={13} />}Repaired
    </button>
    {!open && error ? <p role="alert" className="mt-1 max-w-xs text-[11px] leading-4 text-red-600">{error}</p> : null}
    {!open && notice ? <p role="status" className="mt-1 text-[11px] text-green-700">{notice}</p> : null}
    {open ? createPortal(<div role="dialog" aria-modal="true" aria-label="Record repaired panels" className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/40 p-3" data-led-repair-dialog>
      <form onSubmit={event => { event.preventDefault(); void confirmRepair(); }} className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-gray-900">Repaired panels</h2><div className="flex gap-1">
          <button type="button" aria-label="Refresh repair quantities" disabled={saving || loading} onClick={() => { setQuantity(""); setRevision(value => value + 1); }} className="rounded-lg p-2 text-gray-500"><RefreshCw size={15} className={loading ? "animate-spin" : ""} /></button>
          <button type="button" aria-label="Close repair" disabled={saving} onClick={closeDialog} className="rounded-lg p-2 text-gray-500"><X size={17} /></button></div></div>
        {loading ? <p role="status" className="py-5 text-xs text-gray-500">Loading current quantities...</p> : null}
        {workspace ? <><p className="mt-1 break-words text-xs text-gray-500">{workspace.report.event_name} · {workspace.report.list_reference}</p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-gray-50 p-2.5 text-xs text-gray-600"><p>Remaining: <strong>{display(available)}</strong></p><p>Already repaired: <strong className="text-green-700">{display(workspace.ledger?.repaired_quantity || 0)}</strong></p></div>
          {workspace.external_repair_quantity > 0 ? <p className="mt-3 text-xs leading-5 text-amber-700">{localCapacity > 0 ? "Older external repairs stay separate. Only this report's repaired panels return to Available." : "Complete Received / Tested for panels assigned to external repair before recording a local repair."}</p> : null}
          {available <= 0 ? <p className="mt-3 text-xs text-green-700">No affected panels remain to repair.</p> : null}
          <label className="mt-4 block text-xs font-medium text-gray-600">Repaired quantity ({area ? "sqm" : "cabinets"})
            <input type="number" autoFocus required min={area || 1} max={area ? Number((localCapacity * area).toFixed(4)) : localCapacity} step={area || 1} value={quantity} disabled={blocked} onChange={event => setQuantity(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-gray-300 px-3 text-base text-gray-900 outline-none focus:border-black sm:text-[13px]" />
          </label><p className="mt-1 text-[11px] text-gray-500">{area ? `1 cabinet = ${Number(area.toFixed(4))} sqm` : "Use whole cabinets."}</p>
          <label className="mt-3 block text-xs font-medium text-gray-600">Repair note
            <textarea value={note} disabled={blocked} maxLength={2000} rows={3} onChange={event => setNote(event.target.value)} placeholder="How were the panels repaired?"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-base text-gray-900 outline-none focus:border-black sm:text-[13px]" />
          </label></> : null}
        {error ? <p role="alert" className="mt-3 text-xs leading-5 text-red-600">{error}</p> : null}
        <button type="submit" disabled={blocked} className="mt-4 min-h-10 w-full rounded-lg bg-black px-4 text-xs font-semibold text-white disabled:opacity-40">{saving ? "Saving..." : "Confirm Repaired"}</button>
      </form>
    </div>, document.body) : null}
  </div>;
}
