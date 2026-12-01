"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Download, Pencil, Plus, RefreshCw, Save, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { canEditReportForRoute, getUserId } from "@/lib/authStore";
import { isOffline, offlineStore } from "@/lib/offline";
import { createBrowserId } from "@/lib/browserId";
import { uploadEquipmentPhoto } from "@/lib/imageUploads";
import { useAppLayout } from "@/lib/useAppLayout";
import { ledCabinetArea, ledEventDate, ledEventSquareMetres } from "@/lib/ledEventReports";
import { LED_FAULT_FIELDS, LED_REPORT_MAX_PHOTOS, faultCounts, faultyCabinetsFromInput, previousFaultCounts, summaryTotals, ledActionDate,
  type LedFaultCounts, type LedFaultKey, type LedSummaryWorkspace } from "@/lib/ledPanelSummary";
import LedScreenReportClient from "@/components/LedScreenReportClient";
import LedReportRepairAction from "@/components/LedReportRepairAction";

const errorMessage = (error: unknown) => {
  const value = error as { message?: string; code?: string };
  return value?.code === "PGRST202" || value?.code === "42703" ? "Run led-report-panel-summary.sql in Supabase first, then refresh." : value?.message || "The report could not be updated. Refresh and try again.";
};
// Desktop matches the compact inventory tools; phone inputs retain 16px to avoid Safari focus zoom.
const fieldClass = "mt-1 min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 outline-none focus:border-black focus:ring-1 focus:ring-black disabled:bg-gray-50 sm:text-[13px]";

export default function LedPanelSummaryReportClient({ category, subcategory, rowId, reportId, reportsHref }: {
  category: string; subcategory: string; rowId: string; reportId: string; reportsHref: string;
}) {
  const supabase = useMemo(() => createClient(), []), editable = canEditReportForRoute(category, subcategory);
  const layout = useAppLayout();
  const [workspace, setWorkspace] = useState<LedSummaryWorkspace | null>(null);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [revision, setRevision] = useState(0);
  const [faulty, setFaulty] = useState(""), [counts, setCounts] = useState<LedFaultCounts>(faultCounts);
  const [note, setNote] = useState(""), [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false), [uploading, setUploading] = useState(false), [pdfBusy, setPdfBusy] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [previousOpen, setPreviousOpen] = useState(false);
  const [sidebar, setSidebar] = useState<HTMLElement | null>(null), [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [issueType, setIssueType] = useState<LedFaultKey | "">(""), [issueQuantity, setIssueQuantity] = useState("");
  const [issueError, setIssueError] = useState("");
  const mounted = useRef(false), readVersion = useRef(0), mutationBusy = useRef(false), photoBusy = useRef(false), pdfLock = useRef(false);
  const repairLock = useRef(false);
  const request = useRef<{ payload: string; id: string } | null>(null), pdfController = useRef<AbortController | null>(null);
  const context = useRef({ reportId, rowId, owner: getUserId() });
  context.current = { reportId, rowId, owner: getUserId() };
  const cacheKey = `led-panel-summary-v1:${reportId}`;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; ++readVersion.current; pdfController.current?.abort(); }; }, []);
  useEffect(() => {
    setSidebar(layout === "desktop" ? document.getElementById("right-sidebar-actions") : null);
    if (layout === "desktop") setMobileToolsOpen(false);
  }, [layout]);
  useEffect(() => {
    if (!mobileToolsOpen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !mutationBusy.current && !photoBusy.current && !repairLock.current && !document.querySelector("[data-led-repair-dialog]")) setMobileToolsOpen(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [mobileToolsOpen]);
  const valid = (captured: typeof context.current) => mounted.current && captured.reportId === context.current.reportId && captured.rowId === context.current.rowId && captured.owner === getUserId();

  function applyWorkspace(data: LedSummaryWorkspace, resetForm = true) {
    setWorkspace(data);
    if (!resetForm) return;
    const area = ledCabinetArea(data.row.size), cabinets = data.report.faulty_cabinets || 0;
    setFaulty(data.report.stock_mode === "panel_summary" && Number(data.report.summary_revision) > 0 ? String(area ? Number((cabinets * area).toFixed(4)) : cabinets) : "");
    setCounts(data.report.stock_mode === "panel_summary" ? faultCounts(data.report.fault_counts) : previousFaultCounts(data.previous_issues));
    setNote(data.report.summary_note || ""); setPhotos(data.report.summary_photos || []);
    setIssueType(""); setIssueQuantity(""); setIssueError("");
  }
  function cacheWorkspace(data: LedSummaryWorkspace, owner: string | null) {
    if (!owner || isOffline()) return;
    void offlineStore().then(async store => {
      if (store.owner() !== owner || getUserId() !== owner) return;
      await store.put(owner, cacheKey, data);
      if (store.owner() !== owner || getUserId() !== owner) return;
      const key = `led-event-workspace:${rowId}`, hub = await store.get(owner, key);
      if (hub?.row?.id === rowId && Array.isArray(hub.reports) && store.owner() === owner && getUserId() === owner) {
        const totals = summaryTotals(data);
        await store.put(owner, key, { ...hub, reports: hub.reports.map((report: { id: string }) => report.id !== reportId ? report : {
          ...data.report, issue_count: LED_FAULT_FIELDS.filter(field => Number(data.report.fault_counts?.[field.key]) > 0).length,
          issue_quantity: totals.faulty || 0, remaining_quantity: totals.remaining,
        }) });
      }
    }).catch(() => {});
  }
  useEffect(() => {
    const controller = new AbortController(), version = ++readVersion.current, captured = { ...context.current };
    const current = () => valid(captured) && version === readVersion.current;
    setRefreshing(true); setError("");
    void (async () => {
      try {
        let data: LedSummaryWorkspace;
        if (isOffline()) {
          const store = await offlineStore();
          const cached = store.owner() === captured.owner ? await store.get(captured.owner, cacheKey) : null;
          if (!cached || store.owner() !== captured.owner || getUserId() !== captured.owner) throw new Error("This report is not saved on this device. Open it online first.");
          data = cached as LedSummaryWorkspace;
        } else {
          const result = await supabase.rpc("hems_led_panel_summary", { p_report_id: reportId }).abortSignal(controller.signal);
          if (result.error) throw result.error;
          data = result.data as LedSummaryWorkspace;
        }
        if (data?.report?.id !== reportId || data.row?.id !== rowId) throw new Error("This report does not belong to the selected cabinet.");
        if (!current()) return;
        applyWorkspace(data); cacheWorkspace(data, captured.owner);
      } catch (failure) { if (current()) setError(errorMessage(failure)); }
      finally { if (current()) { setLoading(false); setRefreshing(false); } }
    })();
    return () => controller.abort();
  }, [supabase, reportId, rowId, revision]); // No focus polling or per-issue requests.

  const area = workspace ? ledCabinetArea(workspace.row.size) : null;
  const display = (quantity: number) => ledEventSquareMetres(quantity, workspace?.row.size || "");
  const totals = workspace ? summaryTotals(workspace) : { faulty: null, repaired: 0, remaining: 0 };
  const disabled = saving || uploading || refreshing || repairBusy || isOffline();
  const canWrite = () => {
    if (repairLock.current) return false;
    if (!editable || !canEditReportForRoute(category, subcategory)) return false;
    if (isOffline()) { setError("App is offline. Connect before changing this report."); return false; }
    return true;
  };
  function repairActivity(busy: boolean) {
    repairLock.current = busy;
    if (mounted.current) setRepairBusy(busy);
  }
  function repairRecorded(completedReportId: string) {
    if (!mounted.current || completedReportId !== reportId || context.current.reportId !== reportId || context.current.rowId !== rowId || context.current.owner !== getUserId()) return;
    ++readVersion.current;
    setRevision(value => value + 1);
    setNotice("Repair recorded. Original report quantities and repair history are kept.");
  }
  function showIssueTools() {
    if (layout === "desktop") {
      document.getElementById(`led-issue-type-${reportId}-${sidebar ? "sidebar" : "inline"}`)?.focus();
      return;
    }
    setMobileToolsOpen(true);
  }
  function chooseIssue(value: string) {
    if (value && !LED_FAULT_FIELDS.some(field => field.key === value)) return;
    const key = value as LedFaultKey | "";
    setIssueType(key); setIssueQuantity(key && counts[key] > 0 ? String(counts[key]) : ""); setIssueError("");
  }
  function stageIssue() {
    if (disabled || mutationBusy.current || photoBusy.current || workspace?.conversion_blocked || !canWrite()) return;
    if (!issueType || !LED_FAULT_FIELDS.some(field => field.key === issueType)) { setIssueError("Choose an issue type."); return; }
    const quantity = Number(issueQuantity);
    if (!issueQuantity.trim() || !Number.isInteger(quantity) || quantity <= 0 || quantity > 1000000) { setIssueError("Issue count must be a whole number between 1 and 1000000."); return; }
    setCounts(saved => ({ ...saved, [issueType]: quantity }));
    setIssueType(""); setIssueQuantity(""); setIssueError(""); setNotice("");
  }
  function editIssue(key: LedFaultKey) {
    if (disabled || workspace?.conversion_blocked || !canWrite()) return;
    chooseIssue(key); showIssueTools();
  }
  function removeIssue(key: LedFaultKey) {
    if (disabled || workspace?.conversion_blocked || !canWrite()) return;
    setCounts(saved => ({ ...saved, [key]: 0 }));
    if (issueType === key) { setIssueType(""); setIssueQuantity(""); setIssueError(""); }
    setNotice("");
  }
  async function saveReport() {
    if (!workspace || workspace.conversion_blocked || mutationBusy.current || photoBusy.current || !canWrite()) return;
    const captured = { ...context.current };
    setError(""); setNotice("");
    try {
      if (issueType || issueQuantity.trim()) throw new Error("Click Add issue / Update issue first, or Clear the issue editor before saving the report.");
      const cabinets = faultyCabinetsFromInput(faulty, area, workspace.report.event_quantity);
      for (const field of LED_FAULT_FIELDS) if (!Number.isInteger(counts[field.key]) || counts[field.key] < 0 || counts[field.key] > 1000000) throw new Error("Issue counts must be whole numbers between 0 and 1000000.");
      if (workspace.report.stock_mode !== "panel_summary" && workspace.previous_issues.length && !window.confirm(`Use ${display(cabinets)} as the unique affected-panel total? Previous issues, photos and notes will be kept as read-only history. Their overlapping stock counts will be replaced by this one total.`)) return;
      const payload = { p_report_id: reportId, p_faulty_cabinets: cabinets, p_fault_counts: counts, p_note: note, p_photos: photos, p_expected_revision: workspace.report.summary_revision || 0 };
      const identity = JSON.stringify(payload);
      if (request.current?.payload !== identity) request.current = { payload: identity, id: createBrowserId() };
      mutationBusy.current = true; setSaving(true);
      ++readVersion.current;
      const result = await supabase.rpc("hems_save_led_panel_summary", { ...payload, p_request_id: request.current.id });
      if (result.error) throw result.error;
      const data = result.data as LedSummaryWorkspace;
      if (data?.report?.id !== reportId || data.row?.id !== rowId) throw new Error("Save could not be verified. Refresh before retrying.");
      request.current = null;
      if (!valid(captured)) return;
      applyWorkspace(data); cacheWorkspace(data, captured.owner);
      setNotice(`Report saved. Remaining Maintenance: ${ledEventSquareMetres(data.ledger?.stock_quantity || 0, data.row.size)}. Issue details are not added to stock.`);
    } catch (failure) { if (valid(captured)) setError(errorMessage(failure)); }
    finally { mutationBusy.current = false; if (valid(captured)) setSaving(false); }
  }
  async function addPhotos(files: FileList | null) {
    if (!files?.length || photoBusy.current || mutationBusy.current || !canWrite()) return;
    if (photos.length + files.length > LED_REPORT_MAX_PHOTOS) { setError(`Add at most ${LED_REPORT_MAX_PHOTOS} photos.`); return; }
    const captured = { ...context.current };
    photoBusy.current = true; setUploading(true); setError("");
    try { for (const file of Array.from(files)) { if (!valid(captured) || !canWrite()) return; const url = await uploadEquipmentPhoto(file, "led_report"); if (!valid(captured)) return; setPhotos(saved => [...saved, url]); } }
    catch (failure) { if (valid(captured)) setError(errorMessage(failure)); }
    finally { photoBusy.current = false; if (valid(captured)) setUploading(false); }
  }
  async function downloadPdf() {
    if (!workspace || pdfLock.current) return;
    pdfLock.current = true; setPdfBusy(true); setError("");
    const captured = { ...context.current }, controller = new AbortController(); pdfController.current = controller;
    try {
      const { makeLedPanelSummaryPdf } = await import("@/lib/ledPanelSummaryPdf");
      const result = await makeLedPanelSummaryPdf(workspace, controller.signal);
      if (!valid(captured) || controller.signal.aborted) return;
      result.pdf.save(result.fileName);
      if (result.missingPhotos) setError(`${result.missingPhotos} report photo(s) could not be loaded. The PDF contains the remaining photos.`);
    } catch (failure) { if (valid(captured)) setError(errorMessage(failure)); }
    finally { pdfLock.current = false; if (valid(captured)) setPdfBusy(false); }
  }

  if (previousOpen && workspace) return <div className="space-y-3"><button onClick={() => setPreviousOpen(false)} className="rounded-xl border bg-white px-4 py-2 text-sm">Back to panel summary</button>
    <LedScreenReportClient category={category} subcategory={subcategory} rowId={rowId} initialEventReport={workspace.report} reportsHref={reportsHref} allowNewIssues={false} /></div>;
  if (loading) return <p role="status" className="rounded-2xl border bg-white p-5 text-sm text-gray-500">Loading event report...</p>;
  if (!workspace) return <div className="rounded-2xl border bg-white p-5"><Link href={reportsHref} className="text-sm underline">All reports</Link><p role="alert" className="mt-3 text-sm text-red-700">{error}</p><button onClick={() => setRevision(value => value + 1)} className="mt-3 rounded-xl border px-3 py-2 text-sm">Retry</button></div>;
  const report = workspace.report, legacy = report.stock_mode !== "panel_summary";
  const issues = LED_FAULT_FIELDS.filter(field => counts[field.key] > 0);
  const savedCounts = legacy ? previousFaultCounts(workspace.previous_issues) : faultCounts(report.fault_counts);
  const savedFaulty = !legacy && Number(report.summary_revision) > 0 ? String(area ? Number(((report.faulty_cabinets || 0) * area).toFixed(4)) : report.faulty_cabinets || 0) : "";
  const unsaved = faulty !== savedFaulty || JSON.stringify(counts) !== JSON.stringify(savedCounts) || note !== (report.summary_note || "") || JSON.stringify(photos) !== JSON.stringify(report.summary_photos || []);
  const repairNeedsSave = unsaved || Boolean(issueType || issueQuantity.trim());
  const tools = (surface: string) => <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm" data-led-report-issue-tools={surface}>
    <form onSubmit={event => { event.preventDefault(); void saveReport(); }} className="space-y-4" data-led-report-editor>
      <div>
        <label htmlFor={"affected-" + reportId + "-" + surface} className="block text-xs font-medium text-gray-700">Affected Panels ({area ? "sqm" : "cabinets"})</label>
        <input id={"affected-" + reportId + "-" + surface} type="number" min="0" max={area ? Number((report.event_quantity * area).toFixed(4)) : report.event_quantity} step={area || 1} required value={faulty}
          onChange={event => { setFaulty(event.target.value); setNotice(""); }} disabled={disabled} className={fieldClass} placeholder={area ? "e.g. 2" : "e.g. 8"} />
      </div>
      <section className="space-y-3 border-t border-gray-200 pt-3">
        <h3 className="text-xs font-semibold text-gray-800">{issueType && counts[issueType] > 0 ? "Edit issue" : "Add issue"}</h3>
        <div>
          <label htmlFor={"led-issue-type-" + reportId + "-" + surface} className="block text-xs font-medium text-gray-600">Issue type</label>
          <div className="relative mt-1">
            <select id={"led-issue-type-" + reportId + "-" + surface} value={issueType} disabled={disabled} onChange={event => chooseIssue(event.target.value)}
              className="h-10 w-full appearance-none rounded-xl border border-gray-300 bg-white pl-3 pr-9 text-base text-gray-900 outline-none focus:border-black sm:text-[13px]">
              <option value="">Select issue</option>
              {LED_FAULT_FIELDS.map(field => <option key={field.key} value={field.key}>{field.label}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
          </div>
        </div>
        <label className="block text-xs font-medium text-gray-600">Issue count
          <input type="number" min="1" max="1000000" step="1" value={issueQuantity} disabled={disabled} onChange={event => { setIssueQuantity(event.target.value); setIssueError(""); }} className={fieldClass} placeholder="Enter count" />
        </label>
        {issueError ? <p role="alert" className="text-xs leading-5 text-red-600">{issueError}</p> : null}
        <div className="flex gap-2">
          <button type="button" disabled={disabled} onClick={stageIssue} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-gray-50 px-3 text-xs font-semibold text-gray-800 disabled:opacity-40"><Plus size={14} />{issueType && counts[issueType] > 0 ? "Update issue" : "Add issue"}</button>
          {issueType || issueQuantity ? <button type="button" disabled={disabled} onClick={() => { setIssueType(""); setIssueQuantity(""); setIssueError(""); }} className="rounded-xl border border-gray-200 px-3 text-xs text-gray-500">Clear</button> : null}
        </div>
      </section>
      <label className="block border-t border-gray-200 pt-3 text-xs font-medium text-gray-600">Notes
        <textarea value={note} onChange={event => { setNote(event.target.value); setNotice(""); }} maxLength={4000} rows={3} disabled={disabled} className={fieldClass} placeholder="Describe the issues and work required..." />
      </label>
      <div className="border-t border-gray-200 pt-3">
        <h3 className="text-xs font-medium text-gray-600">Photos</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className={"cursor-pointer rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 " + (disabled || photos.length >= LED_REPORT_MAX_PHOTOS ? "opacity-40" : "")}>
            {uploading ? "Uploading..." : "Add photos"}
            <input type="file" accept="image/*" multiple disabled={disabled || photos.length >= LED_REPORT_MAX_PHOTOS} className="sr-only" onChange={event => { void addPhotos(event.target.files); event.target.value = ""; }} />
          </label>
          <span className="text-[11px] text-gray-400">{photos.length}/{LED_REPORT_MAX_PHOTOS}</span>
          {photos.map((url, index) => <div key={url + ":" + index} className="relative">
            <img src={url} alt={"Report photo " + (index + 1)} loading="lazy" decoding="async" className="h-12 w-14 rounded-lg border border-gray-200 object-cover" />
            <button type="button" aria-label={"Remove photo " + (index + 1)} disabled={disabled} onClick={() => { setPhotos(saved => saved.filter((_, at) => at !== index)); setNotice(""); }} className="absolute -right-1 -top-1 rounded-full border bg-white p-1 text-gray-600"><X size={11} /></button>
          </div>)}
        </div>
      </div>
      {unsaved ? <p role="status" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Unsaved changes. Save Report to keep them.</p> : null}
      {error ? <p role="alert" className="text-xs leading-5 text-red-600">{error}</p> : null}
      <button type="submit" disabled={disabled} className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-black px-4 text-xs font-semibold text-white disabled:opacity-40"><Save size={14} />{saving ? "Saving..." : "Save Report"}</button>
      <p className="text-[11px] leading-5 text-gray-500">Save before downloading PDF. Only flight cases damaged? Enter 0 affected panels.</p>
    </form>
    {report.stock_mode === "panel_summary" ? <div className="mt-4 border-t border-gray-200 pt-3" data-led-report-repair-tools>
      <LedReportRepairAction category={category} subcategory={subcategory} rowId={rowId} reportId={reportId} remaining={totals.remaining}
        disabled={saving || uploading || refreshing || isOffline() || repairNeedsSave} fullWidth refreshHistory={false} onBusyChange={repairActivity} onRepaired={repairRecorded} />
      {repairNeedsSave ? <p className="mt-2 text-[11px] leading-5 text-amber-700">Save Report or clear unsaved edits before recording a repair.</p> : null}
    </div> : null}
  </div>;

  return <div className="min-w-0" data-led-panel-summary>
    <div className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white pb-2" data-led-report-sheet>
    <header className="border-b border-gray-300 px-4 pb-4 pt-3" data-led-compact-report-header>
      <div className="flex items-center justify-between gap-3">
        <Link href={reportsHref} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-900"><ArrowLeft size={15} aria-hidden="true" />All reports</Link>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" aria-label="Refresh report" disabled={disabled} onClick={() => { if (!window.confirm("Refresh the report? Unsaved changes will be discarded.")) return; setRevision(value => value + 1); }}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:border-gray-400 disabled:opacity-40">
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
          </button>
          <button type="button" onClick={() => void downloadPdf()} disabled={pdfBusy || saving || uploading || refreshing || repairBusy || unsaved || Boolean(issueType || issueQuantity.trim())} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 hover:border-gray-400 disabled:opacity-40">
            <Download size={14} />{pdfBusy ? "Preparing..." : "PDF"}
          </button>
        </div>
      </div>
      <h1 className="mt-1 text-xl font-semibold leading-7 text-gray-900">Report</h1>
      <p className="mt-0.5 break-words text-[13px] font-bold text-gray-800" data-led-report-reference>{report.list_type === "dry_hire" ? "Dry Hire" : "Local Event"} · {report.list_reference}</p>
      <div className="mt-3 text-xs leading-5" data-led-report-header-details>
        <dl className="space-y-1">
          {[{ label: report.list_type === "dry_hire" ? "Company name:" : "Event name:", value: report.event_name },
            ...(report.list_type !== "dry_hire" && report.location ? [{ label: "Location:", value: report.location }] : [])].map((field, index) =>
            <div key={field.label} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2">
              <dt className="text-gray-500">{field.label}</dt><dd className={"break-words text-gray-800 " + (index === 0 ? "font-semibold" : "font-normal")}>{field.value}</dd>
            </div>)}
        </dl>
        <dl className="mt-3 grid grid-cols-3 divide-x divide-gray-200 rounded-xl bg-gray-50 py-2.5" data-led-report-dates>
          {[{ label: report.list_type === "dry_hire" ? "Pickup Date:" : "Setup Date:", value: ledEventDate(report.event_start_date) },
            { label: report.list_type === "dry_hire" ? "Return Date:" : "Dismantling Date:", value: ledEventDate(report.event_end_date) },
            { label: "Testing date:", value: ledEventDate(report.testing_date) }].map(field =>
            <div key={field.label} className="flex min-w-0 flex-col justify-between gap-1 px-2 sm:px-3">
              <dt className="break-words text-[10px] leading-4 text-gray-500 sm:text-[11px]">{field.label}</dt>
              <dd className="break-words text-xs font-semibold leading-5 text-gray-900">{field.value}</dd>
            </div>)}
        </dl>
      </div>
    </header>
    <section className="border-b border-gray-200 bg-gray-50 px-4 py-3" aria-label="Cabinet model" data-led-report-model-bar>
      <p className="break-words text-[13px] font-semibold text-gray-900">{workspace.row.model_name}</p>
      <p className="mt-0.5 break-words text-xs text-gray-500">{[workspace.row.cabinet_model, workspace.row.size].filter(Boolean).join(" · ")}</p>
    </section>
    <section className="border-b border-gray-200 bg-white px-4 py-3" aria-label="Report quantities" data-led-report-quantity-bar>
      <table className="w-full table-fixed bg-white text-left text-xs" data-led-report-stock-summary>
        <thead><tr className="text-gray-500"><th scope="col" className="py-1.5 font-medium">Total Qty</th><th scope="col" className="border-l border-gray-200 px-2 py-1.5 font-medium sm:px-3">Affected Panels</th>{totals.repaired > 0 ? <th scope="col" className="border-l border-gray-200 px-2 py-1.5 font-medium sm:px-3">Repaired</th> : null}</tr></thead>
        <tbody><tr><td className="pb-0.5 text-[13px] font-semibold text-gray-900">{display(report.event_quantity)}</td><td className="border-l border-gray-200 px-2 pb-0.5 text-[13px] font-semibold text-amber-700 sm:px-3">{totals.faulty === null ? "Not confirmed" : display(totals.faulty)}</td>{totals.repaired > 0 ? <td className="border-l border-gray-200 px-2 pb-0.5 text-[13px] font-semibold text-green-700 sm:px-3" data-led-repaired-quantity>{display(totals.repaired)}</td> : null}</tr></tbody>
      </table>
    </section>
    {notice ? <p role="status" className="mx-4 mt-3 rounded-lg bg-green-50 p-2.5 text-xs text-green-800">{notice}</p> : null}
    {error ? <p role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{error}</p> : null}
    {workspace.external_repair_quantity > 0 && workspace.external_repair_isolated !== true ? <p className="mx-4 mt-3 rounded-lg bg-amber-50 p-2.5 text-xs leading-5 text-amber-800">This report may include panels assigned to external repair. Complete Received / Tested before changing its affected total. Issue details can still be edited with the same affected total.</p> : null}
    {workspace.conversion_blocked ? <section className="border-b border-gray-100 p-4 text-xs text-amber-900">
      <h2 className="font-semibold">Previous report with repair history</h2>
      <p className="mt-2 leading-5">Its unique panels cannot be inferred from overlapping issues. This report and all stock/history have been kept unchanged.</p>
      <button type="button" onClick={() => setPreviousOpen(true)} className="mt-3 rounded-lg border border-amber-200 px-3 py-2 font-medium">View previous report / repairs</button>
    </section> : <section className="px-4 py-3" data-led-report-issues>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-gray-900">Issues <span className="ml-1 text-xs font-normal text-gray-400">({issues.length})</span></h2>
        {editable ? <button type="button" disabled={disabled} onClick={showIssueTools} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 disabled:opacity-40 hems-wide:hidden"><Plus size={13} />Add issue</button> : null}
      </div>
      {legacy ? <p className="mb-3 rounded-lg bg-amber-50 p-2.5 text-xs leading-5 text-amber-800">Previous issue details are kept below. Enter the correct unique affected total; overlapping old quantities will not be guessed or summed.</p> : null}
      <table className="w-full table-fixed text-left text-xs" data-led-issue-details-table>
        <thead><tr className="border-y border-gray-200 bg-gray-50 text-gray-700"><th scope="col" className="px-2 py-2 font-semibold">Issue type</th><th scope="col" className="w-16 px-2 py-2 text-right font-semibold">Count</th>{editable ? <th scope="col" className="w-20 px-2 py-2 text-right font-medium"><span className="sr-only">Actions</span></th> : null}</tr></thead>
        <tbody>{issues.length ? issues.map(field => <tr key={field.key} className="border-b border-gray-100" data-led-report-issue-row={field.key}>
          <th scope="row" className="break-words px-2 py-3 font-medium text-gray-700">{field.label}</th>
          <td className="px-2 py-3 text-right font-semibold tabular-nums text-gray-900">{counts[field.key]}</td>
          {editable ? <td className="px-1 py-2"><div className="flex justify-end gap-1">
            <button type="button" aria-label={"Edit " + field.label} disabled={disabled} onClick={() => editIssue(field.key)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:text-gray-900 disabled:opacity-40"><Pencil size={13} /></button>
            <button type="button" aria-label={"Remove " + field.label} disabled={disabled} onClick={() => removeIssue(field.key)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:text-red-600 disabled:opacity-40"><Trash2 size={13} /></button>
          </div></td> : null}
        </tr>) : <tr><td colSpan={editable ? 3 : 2} className="px-3 py-8 text-center text-xs text-gray-400">No issues added yet.</td></tr>}</tbody>
      </table>
      {unsaved ? <p role="status" className="mt-3 text-xs text-amber-700">Unsaved changes. Save Report to keep them.</p> : null}
      {note ? <div className="mt-4 border-t border-gray-100 pt-3"><h3 className="text-xs font-medium text-gray-600">Notes</h3><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-gray-700">{note}</p></div> : null}
      {photos.length ? <div className="mt-4 flex flex-wrap gap-2">{photos.map((url, index) => <a key={url + ":" + index} href={url} target="_blank" rel="noreferrer"><img src={url} alt={"Report photo " + (index + 1)} loading="lazy" decoding="async" className="h-20 w-24 rounded-lg border border-gray-200 object-cover" /></a>)}</div> : null}
      {!editable ? <p className="mt-3 text-xs text-gray-500">View only. Admin or Head of Video can update this report.</p> : null}
    </section>}
    {workspace.repairs.length ? <section className="border-t border-gray-100 px-4 py-3" data-led-repair-history>
      <h2 className="text-xs font-semibold text-gray-800">Repair history</h2>
      <div className="mt-2 divide-y divide-gray-100">{workspace.repairs.map(item => <div key={item.id} className="py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium text-green-700">{display(item.quantity)} {item.action === "tested" ? "tested" : "repaired"}</p>
          <p className="text-[11px] text-gray-500">{item.actor_name} · {ledActionDate(item.created_at)}</p></div>
        {item.note ? <p className="mt-1 whitespace-pre-wrap break-words leading-5 text-gray-700">{item.note}</p> : null}
      </div>)}</div>
    </section> : null}
    {workspace.previous_issues.length ? <details className="border-t border-gray-100 px-4 py-3">
      <summary className="cursor-pointer text-xs font-medium text-gray-700">Previous issue details ({workspace.previous_issues.length}) · preserved</summary>
      <p className="mt-2 text-xs leading-5 text-gray-500">Original quantities, notes and photos stay in history. After conversion they do not add to Maintenance.</p>
      <div className="mt-2 divide-y divide-gray-100">{workspace.previous_issues.map(issue => <div key={issue.id} className="py-2 text-xs">
        <p className="font-medium text-gray-700">{issue.problem_type.replace(/_/g, " ")} · {issue.qty} (original quantity)</p>
        <p className="mt-1 text-[11px] text-gray-500">{issue.created_by} · {ledActionDate(issue.created_at)}</p>
        {issue.note ? <p className="mt-1 whitespace-pre-wrap break-words leading-5 text-gray-700">{issue.note}</p> : null}
        <div className="mt-2 flex flex-wrap gap-2">{(issue.photo_data_list?.length ? issue.photo_data_list : issue.photo_data ? [issue.photo_data] : []).map((url, at) =>
          <a key={at} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Previous issue photo" className="h-16 w-20 rounded-lg border object-cover" /></a>)}</div>
      </div>)}</div>
    </details> : null}
    {workspace.changes.length ? <details className="border-t border-gray-100 px-4 py-3">
      <summary className="cursor-pointer text-xs font-medium text-gray-700">Report changes ({workspace.changes.length})</summary>
      {workspace.changes.map(change => <p key={change.id} className="mt-2 text-[11px] leading-5 text-gray-500">{change.actor_name} · {ledActionDate(change.created_at)} · Affected Panels {display(change.after_state.faulty_cabinets)}</p>)}
    </details> : null}
    </div>
    {editable && !workspace.conversion_blocked && sidebar ? createPortal(tools("sidebar"), sidebar) : null}
    {editable && !workspace.conversion_blocked && !sidebar ? <div className="mt-3 hidden hems-wide:block">{tools("inline")}</div> : null}
    {editable && !workspace.conversion_blocked && mobileToolsOpen ? createPortal(<div role="dialog" aria-modal="true" aria-label="LED report tools" className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-3 hems-wide:hidden" data-led-report-mobile-tools>
      <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-3 pb-[calc(env(safe-area-inset-bottom)+12px)]">
        <div className="mb-2 flex justify-end"><button type="button" aria-label="Close report tools" disabled={saving || uploading} onClick={() => setMobileToolsOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-500"><X size={17} /></button></div>
        {tools("mobile")}
      </div>
    </div>, document.body) : null}
  </div>;
}
