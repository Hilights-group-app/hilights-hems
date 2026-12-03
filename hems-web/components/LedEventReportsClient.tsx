"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, FileText, Plus, RefreshCw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { canEditReportForRoute, getUserId } from "@/lib/authStore";
import { isOffline, offlineStore } from "@/lib/offline";
import { createBrowserId } from "@/lib/browserId";
import { dubaiTestingDate, groupLedEventReports, ledEventDate, ledEventSquareMetres, ledReportHref,
  LED_REPORT_TYPES, isStandaloneLedReportType, ledCabinetArea, ledReportTypeLabel, ledTestedCabinetsFromInput,
  type LedEventReport, type LedReportType, type LedReportEventOption, type LedReportWorkspace } from "@/lib/ledEventReports";
import LedScreenReportClient from "@/components/LedScreenReportClient";
import LedPanelSummaryReportClient from "@/components/LedPanelSummaryReportClient";
import LedReportCabinetPhoto from "@/components/LedReportCabinetPhoto";
import LedReportRepairAction from "@/components/LedReportRepairAction";

const failureMessage = (error: unknown, standalone = false) => {
  const failure = error as { code?: string; message?: string };
  return failure?.code === "PGRST202" ? `Run ${standalone ? "led-report-standalone-types.sql" : "led-event-reports.sql"} in Supabase first, then refresh this page.` : failure?.message || "LED reports could not be loaded.";
};
const reportQuantityLabel = (type: LedReportType) => type === "local_event" ? "Total Qty Sent to Event" : type === "dry_hire" ? "Total Qty Sent" : "Total Qty Tested";

export default function LedEventReportsClient({ category, subcategory, rowId, initialReportId = null }: {
  category: string; subcategory: string; rowId: string; initialReportId?: string | null;
}) {
  const supabase = useMemo(() => createClient(), []), router = useRouter();
  const editable = canEditReportForRoute(category, subcategory);
  const inventoryHref = `/inventory/${encodeURIComponent(category)}/${encodeURIComponent(subcategory)}`;
  const base = `${inventoryHref}/led-report/${encodeURIComponent(rowId)}`;
  const [selectedId, setSelectedId] = useState(initialReportId);
  const [workspace, setWorkspace] = useState<LedReportWorkspace | null>(null);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [options, setOptions] = useState<LedReportEventOption[]>([]), [optionsError, setOptionsError] = useState("");
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [listType, setListType] = useState<LedReportType>("local_event"), [chosenListId, setChosenListId] = useState("");
  const [reportTitle, setReportTitle] = useState(""), [testedQuantity, setTestedQuantity] = useState("");
  const [testingDate, setTestingDate] = useState(dubaiTestingDate);
  const [creating, setCreating] = useState(false), [createError, setCreateError] = useState("");
  const [mobileCreateOpen, setMobileCreateOpen] = useState(false);
  const [sidebar, setSidebar] = useState<HTMLElement | null>(null);
  const createBusy = useRef(false), mounted = useRef(false);
  const createRequest = useRef<{ payload: string; id: string } | null>(null);
  const readVersion = useRef(0), context = useRef({ rowId, owner: getUserId() });
  context.current = { rowId, owner: getUserId() };
  useEffect(() => { mounted.current = true; setSidebar(document.getElementById("right-sidebar-actions")); return () => { mounted.current = false; ++readVersion.current; }; }, []);
  useEffect(() => { setSelectedId(initialReportId); setMobileCreateOpen(false); }, [initialReportId]);
  useEffect(() => {
    const controller = new AbortController(), version = ++readVersion.current, owner = getUserId();
    const current = () => mounted.current && version === readVersion.current && context.current.rowId === rowId && owner === getUserId();
    setRefreshing(true); setError("");
    const needsOptions = !selectedId && editable && !isOffline();
    if (needsOptions) { setOptionsLoading(true); setOptionsError(""); }
    void (async () => {
      try {
        const readWorkspace = async () => {
          if (!isOffline()) return supabase.rpc("hems_led_event_workspace", { p_row_id: rowId }).abortSignal(controller.signal);
          const store = await offlineStore();
          const saved = store.owner() === owner ? await store.get(owner, `led-event-workspace:${rowId}`) : null;
          if (!saved || store.owner() !== owner || getUserId() !== owner) throw new Error("This report page is not saved on this device. Open it online first.");
          return { data: saved, error: null };
        };
        const [result, choices] = await Promise.all([
          readWorkspace(),
          needsOptions ? supabase.rpc("hems_led_event_options", { p_row_id: rowId }).abortSignal(controller.signal) : Promise.resolve(null),
        ]);
        if (!current()) return;
        if (result.error) throw result.error;
        if (result.data?.row?.id !== rowId || !Array.isArray(result.data?.reports)) throw new Error("Unexpected LED report response. Refresh this page.");
        setWorkspace(result.data as LedReportWorkspace);
        if (!isOffline() && owner) void offlineStore().then(store => {
          if (store.owner() === owner && getUserId() === owner) return store.put(owner, `led-event-workspace:${rowId}`, result.data);
        }).catch(() => {});
        if (choices) {
          if (choices.error) { setOptions([]); setOptionsError(failureMessage(choices.error)); }
          else setOptions((choices.data || []) as LedReportEventOption[]);
        }
      } catch (failure) { if (current()) setError(failureMessage(failure)); }
      finally { if (current()) { setLoading(false); setRefreshing(false); setOptionsLoading(false); } }
    })();
    return () => { controller.abort(); };
  }, [supabase, rowId, selectedId, editable, refreshRevision]);
  useEffect(() => {
    if (!mobileCreateOpen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !createBusy.current) setMobileCreateOpen(false); };
    document.addEventListener("keydown", escape); return () => document.removeEventListener("keydown", escape);
  }, [mobileCreateOpen]);

  const standalone = isStandaloneLedReportType(listType);
  const choices = options.filter(option => option.list_type === listType);
  const chosen = choices.find(option => option.id === chosenListId);
  const selectedReport = workspace?.reports.find(report => report.id === selectedId);
  let manualFieldsValid = false;
  if (standalone && workspace && reportTitle.trim() && reportTitle.trim().length <= 160) {
    try { ledTestedCabinetsFromInput(testedQuantity, workspace.row.size); manualFieldsValid = true; } catch {}
  }

  function repairRecorded(reportId: string, remaining: number) {
    ++readVersion.current; // A pre-repair read cannot replace the confirmed quantity.
    setWorkspace(saved => saved ? { ...saved, reports: saved.reports.map(report => report.id === reportId ? { ...report, remaining_quantity: remaining } : report) } : saved);
    setRefreshRevision(value => value + 1);
  }

  async function createReport() {
    if (!editable || !canEditReportForRoute(category, subcategory) || createBusy.current) return;
    if (isOffline()) { setCreateError("App is offline. Connect to create a report."); return; }
    if (!testingDate || !workspace || workspace.row.id !== rowId) { setCreateError("Choose a testing date and refresh the cabinet if needed."); return; }
    let testedCabinets = 0;
    if (standalone) {
      if (!reportTitle.trim() || reportTitle.trim().length > 160) { setCreateError("Enter a report title up to 160 characters."); return; }
      try { testedCabinets = ledTestedCabinetsFromInput(testedQuantity, workspace.row.size); }
      catch (failure) { setCreateError(failureMessage(failure)); return; }
    } else if (!chosen) { setCreateError("Choose an event and testing date."); return; }
    const captured = context.current;
    createBusy.current = true; setCreating(true); setCreateError("");
    const current = () => mounted.current && captured.rowId === context.current.rowId && captured.owner === getUserId();
    try {
      const manualPayload = { p_row_id: rowId, p_report_type: listType, p_title: reportTitle.trim(), p_total_cabinets: testedCabinets, p_testing_date: testingDate };
      const payload = JSON.stringify({ ...manualPayload, owner: captured.owner });
      if (standalone && createRequest.current?.payload !== payload) createRequest.current = { payload, id: createBrowserId() };
      const result = standalone
        ? await supabase.rpc("hems_create_led_standalone_report", { ...manualPayload, p_request_id: createRequest.current!.id })
        : await supabase.rpc("hems_create_led_event_report", { p_row_id: rowId, p_list_id: chosen!.id, p_testing_date: testingDate });
      if (result.error) throw result.error;
      const report = result.data as LedEventReport;
      if (!report?.id || report.matrix_row_id !== rowId || (standalone
        ? report.id !== createRequest.current?.id || report.equipment_list_id !== null || report.stock_mode !== "panel_summary" || report.list_type !== listType || report.event_name !== reportTitle.trim() || report.event_quantity !== testedCabinets || report.testing_date !== testingDate
        : report.equipment_list_id !== chosen!.id)) throw new Error("Report creation could not be verified. Refresh before trying again.");
      if (!current()) return;
      ++readVersion.current; // A pre-create read must not replace this confirmed report.
      if (standalone) createRequest.current = null; // A later, intentional Create starts a new report.
      setWorkspace(saved => saved ? { ...saved, reports: [...saved.reports.filter(item => item.id !== report.id), report] } : saved);
      setMobileCreateOpen(false); setSelectedId(report.id);
      router.push(ledReportHref(base, report.id), { scroll: false });
    } catch (failure) { if (current()) setCreateError(failureMessage(failure, standalone)); }
    finally { createBusy.current = false; if (current()) { setCreating(false); setRefreshing(false); } }
  }

  const tools = (
    <div className="overflow-hidden rounded-2xl border border-gray-300 bg-white shadow-sm" data-led-event-create-tools>
      <h2 className="border-b border-gray-300 bg-gray-200 px-4 py-3 text-sm font-semibold text-gray-900">Create Report</h2>
      <div className="space-y-3 p-4">
        <label className="block text-xs font-medium text-gray-600">List type
          <div className="relative mt-1">
          <select value={listType} onChange={event => { const next = LED_REPORT_TYPES.find(item => item.value === event.target.value)?.value; if (next) { setListType(next); setChosenListId(""); setCreateError(""); } }} disabled={creating}
            className="h-10 w-full min-w-0 appearance-none rounded-xl border border-gray-300 bg-white pl-3 pr-9 text-base text-gray-900 outline-none focus:border-[#c51b27] focus:ring-1 focus:ring-[#c51b27] sm:text-[13px]">
            {LED_REPORT_TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
          </div>
        </label>
        {standalone ? <>
          <label className="block text-xs font-medium text-gray-600">Report title
            <input type="text" value={reportTitle} onChange={event => setReportTitle(event.target.value)} maxLength={160} disabled={creating} data-led-standalone-title
              className="mt-1 h-10 w-full min-w-0 rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-[#c51b27] focus:ring-1 focus:ring-[#c51b27] sm:text-[13px]" />
          </label>
          <label className="block text-xs font-medium text-gray-600">Total Qty tested ({workspace && ledCabinetArea(workspace.row.size) ? "sqm" : "cabinets"})
            <input type="number" min={workspace ? ledCabinetArea(workspace.row.size) || 1 : 1} step={workspace ? ledCabinetArea(workspace.row.size) || 1 : 1} value={testedQuantity} onChange={event => setTestedQuantity(event.target.value)} disabled={creating} data-led-standalone-total
              className="mt-1 h-10 w-full min-w-0 rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-[#c51b27] focus:ring-1 focus:ring-[#c51b27] sm:text-[13px]" />
          </label>
        </> : <><label className="block text-xs font-medium text-gray-600">Select event
          <div className="relative mt-1">
          <select value={chosenListId} onChange={event => setChosenListId(event.target.value)} disabled={creating || optionsLoading}
            className="h-10 w-full min-w-0 appearance-none rounded-xl border border-gray-300 bg-white pl-3 pr-9 text-base text-gray-900 outline-none focus:border-[#c51b27] focus:ring-1 focus:ring-[#c51b27] sm:text-[13px]">
            <option value="">{optionsLoading ? "Loading events..." : "Select event"}</option>
            {choices.map(option => <option key={option.id} value={option.id}>{option.list_type === "dry_hire" ? `Company name: ${option.event_name}` : option.event_name} · {option.list_type !== "dry_hire" && option.location ? `${option.location} · ` : ""}{option.reference} · {ledEventDate(option.start_date)}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
          </div>
        </label>
        {!optionsLoading && !optionsError && !choices.length ? <p className="text-xs text-gray-500">No eligible lists containing this cabinet.</p> : null}
        {optionsError ? <p role="alert" className="text-xs text-red-600">{optionsError}</p> : null}
        {chosen && workspace ? <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs leading-5 text-gray-500">
          {chosen.reference} · {chosen.list_status.replace(/_/g, " ")}<br />{`${reportQuantityLabel(chosen.list_type)}: `}{ledEventSquareMetres(chosen.event_quantity, workspace.row.size)} ({chosen.event_quantity} cabinets)
        </p> : null}</>}
        <label className="block text-xs font-medium text-gray-600">Testing date
          <input type="date" value={testingDate} onChange={event => setTestingDate(event.target.value)} disabled={creating}
            className="mt-1 h-10 w-full min-w-0 rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-[#c51b27] focus:ring-1 focus:ring-[#c51b27] sm:text-[13px]" />
        </label>
        {createError ? <p role="alert" className="text-xs text-red-600">{createError}</p> : null}
        <button type="button" onClick={() => void createReport()} disabled={creating || !testingDate || (standalone ? !manualFieldsValid : optionsLoading || !chosen)}
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#c51b27] px-3 text-xs font-semibold text-white outline-none hover:bg-[#ad1621] focus-visible:ring-2 focus-visible:ring-red-200 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-400">
          <Plus size={14} />{creating ? "Creating..." : "Create Report"}
        </button>
      </div>
    </div>
  );

  if (selectedId && workspace && !error) {
    if (selectedReport) return <LedPanelSummaryReportClient key={`${rowId}:${selectedId}`} category={category} subcategory={subcategory} rowId={rowId} reportId={selectedReport.id} reportsHref={base} />;
    if (selectedId === "legacy") return <LedScreenReportClient
      key={`${rowId}:${selectedId}`} category={category} subcategory={subcategory} rowId={rowId}
      initialEventReport={selectedReport || null} reportsHref={base} allowNewIssues={Boolean(selectedReport)} />;
    return <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-700">This report is no longer available. <Link href={base} onClick={() => setSelectedId(null)} className="font-semibold underline">All reports</Link></div>;
  }
  if (loading) return <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-500" role="status">Loading LED reports...</div>;

  return (
    <div className="min-w-0 space-y-4 pb-5" data-led-event-reports data-led-report-list-style="option-1">
      <header className="rounded-2xl border border-gray-300 border-t-2 border-t-[#c51b27] bg-white px-4 py-3" data-led-event-list-header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <LedReportCabinetPhoto rowId={rowId} name={workspace?.row.model_name || "LED Screen"} />
            <div className="min-w-0"><p className="text-xs font-medium uppercase tracking-wide text-gray-500">LED screen reports</p>
            <h1 className="mt-0.5 break-words text-base font-semibold text-gray-900">{workspace?.row.model_name || "LED Screen"}</h1>
            <p className="mt-0.5 text-xs text-gray-500">{[workspace?.row.cabinet_model, workspace?.row.size].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={refreshing} onClick={() => setRefreshRevision(value => value + 1)} aria-label="Refresh reports"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 disabled:opacity-40"><RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /></button>
            <Link href={inventoryHref} className="inline-flex min-h-9 items-center rounded-xl border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700">Inventory</Link>
            {editable ? <button type="button" onClick={() => setMobileCreateOpen(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#c51b27] px-3 text-xs font-semibold text-white outline-none hover:bg-[#ad1621] focus-visible:ring-2 focus-visible:ring-red-200 focus-visible:ring-offset-2"><Plus size={14} />Create Report</button> : null}
          </div>
        </div>
      </header>
      {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      {workspace ? groupLedEventReports(workspace.reports).map(group => (
        <section key={group.key} className="overflow-hidden rounded-2xl border border-gray-300 border-l-[3px] border-l-[#c51b27] bg-white" data-led-event-group>
          <div className="border-b border-gray-300 bg-gray-200 px-4 py-3" data-led-event-group-heading>
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="break-words text-sm font-semibold text-gray-900">{group.report.list_type === "dry_hire" ? `Company name: ${group.report.event_name}` : group.report.event_name}</h2>
              <span className="rounded-md bg-white px-2 py-1 text-[11px] font-medium text-gray-500">{ledReportTypeLabel(group.report.list_type)} · {group.report.list_reference}</span></div>
            {group.report.list_type === "dry_hire" ? <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600"><p><span className="text-gray-500">Pickup Date:</span> {ledEventDate(group.report.event_start_date)}</p><p><span className="text-gray-500">Return Date:</span> {ledEventDate(group.report.event_end_date)}</p></div>
              : group.report.list_type === "local_event" ? <p className="mt-1 text-xs leading-5 text-gray-500">{group.report.location ? `${group.report.location} · ` : ""}{ledEventDate(group.report.event_start_date)}{group.report.event_end_date ? ` – ${ledEventDate(group.report.event_end_date)}` : ""}</p> : null}
          </div>
          <div className="divide-y divide-gray-200">{group.reports.map(report => <div key={report.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center" data-led-event-report-row>
            <Link href={ledReportHref(base, report.id)} onClick={() => setSelectedId(report.id)} className="min-w-0 flex-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-red-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-gray-800"><CalendarDays size={14} />Testing: {ledEventDate(report.testing_date)}</div>
              <div className="mt-1.5 flex flex-col gap-y-1 text-[11px] leading-5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-x-8" data-led-event-report-meta>
                <p className="min-w-0 break-words text-gray-500 sm:flex-1" data-led-report-created-by>Created by {report.created_by_name}</p>
                <p className="text-gray-600 sm:ml-auto" data-led-report-total-qty>{`${reportQuantityLabel(report.list_type)}: `}<span className="font-semibold text-gray-800">{ledEventSquareMetres(report.event_quantity, workspace.row.size)}</span></p>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]"><span className="rounded-md bg-gray-100 px-2 py-1 text-gray-600">{report.issue_count || 0} issue types</span>
                {!report.summary_revision && !report.issue_count ? <span className="rounded-md bg-gray-100 px-2 py-1 text-gray-500">Not tested yet</span>
                  : report.stock_mode === "panel_summary" ? <><span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">Affected Panels: {ledEventSquareMetres(Number(report.faulty_cabinets || 0), workspace.row.size)}</span>
                    <span className="rounded-md bg-green-50 px-2 py-1 text-green-700">Repaired: {ledEventSquareMetres(Math.max(0, Number(report.faulty_cabinets || 0) - Number(report.remaining_quantity || 0)), workspace.row.size)}</span></>
                    : <span className="rounded-md bg-gray-100 px-2 py-1 text-gray-500">Previous report</span>}
              </div>
            </Link>
            <div className="flex flex-wrap items-start gap-2" data-led-event-report-actions>
              <Link href={ledReportHref(base, report.id)} onClick={() => setSelectedId(report.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#c51b27] bg-[#c51b27] px-3 text-xs font-medium text-white outline-none hover:border-[#ad1621] hover:bg-[#ad1621] focus-visible:ring-2 focus-visible:ring-red-200 focus-visible:ring-offset-2" data-led-open-report><FileText size={13} />Open report</Link>
              {report.stock_mode === "panel_summary" ? <LedReportRepairAction category={category} subcategory={subcategory} rowId={rowId} reportId={report.id} remaining={Number(report.remaining_quantity || 0)} disabled={refreshing} onRepaired={repairRecorded} /> : null}
            </div>
          </div>)}</div>
        </section>
      )) : null}
      {workspace && !workspace.reports.length && !error ? <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-4 py-8 text-center text-sm text-gray-500">No reports yet.{editable ? " Choose Create Report to start." : ""}</div> : null}
      {workspace && workspace.legacy_issue_count > 0 ? <Link href={ledReportHref(base, "legacy")} onClick={() => setSelectedId("legacy")}
        className="block overflow-hidden rounded-2xl border border-gray-300 bg-white outline-none focus-visible:ring-2 focus-visible:ring-red-200" data-led-previous-reports><h2 className="border-b border-gray-300 bg-gray-200 px-4 py-2 text-sm font-semibold text-gray-800">Previous Reports</h2>
        <p className="px-4 py-2 text-xs leading-5 text-gray-600">{workspace.legacy_issue_count} existing issues and their repair history. No event was guessed or reassigned.</p></Link> : null}
      {editable && sidebar ? createPortal(tools, sidebar) : null}
      {editable && mobileCreateOpen ? createPortal(<div role="dialog" aria-modal="true" aria-label="Create LED event report" className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-3">
        <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-3"><div className="mb-2 flex justify-end">
          <button type="button" aria-label="Close create report" disabled={creating} onClick={() => setMobileCreateOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-600"><X size={18} /></button>
        </div>{tools}</div></div>, document.body) : null}
    </div>
  );
}
