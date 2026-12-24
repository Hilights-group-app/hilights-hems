"use client";
import { listCableDisplayName } from "@/lib/listCableDisplay";
import { workspaceBranch } from "@/lib/branchScope";
import { orderLightingGroups, sortByFixtureId } from "@/lib/equipmentListOrder";

import { createBrowserId } from "@/lib/browserId";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleUserRound,
  ClipboardList,
  Loader2,
  Plus,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAppLayout } from "@/lib/appLayout";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  canCreateEquipmentLists,
  canCreateMaintenanceLists,
  canManageEquipmentLists,
  getUserId,
  getUserName,
} from "@/lib/authStore";
import { createClient } from "@/lib/supabase/client";
import { createRefreshQueue } from "@/lib/workspaceRefresh";
import ClosedListFolders from "@/components/ClosedListFolders";
import WorkingListFolder from "@/components/WorkingListFolder";
import CalendarEventPicker from "@/components/CalendarEventPicker";
import { CALENDAR_BRANCH_EVENT_SELECT, calendarUpcomingListFields, calendarUpcomingEventEligible, type CalendarEvent } from "@/lib/calendarEvents";
import { scheduleDateLabel, scheduleToday } from "@/lib/eventSchedule";
import {
  ACTIVE_EQUIPMENT_LIST_EVENT,
  ACTIVE_EQUIPMENT_LIST_KEY,
  EQUIPMENT_LIST_ITEMS_EVENT,
  EQUIPMENT_LISTS_EVENT,
  EQUIPMENT_LIST_TYPE_OPTIONS,
  equipmentListStatusLabel,
  equipmentListSummary,
  equipmentListTypeLabel,
  canEditWorkingEquipmentList,
  isSharedEquipmentDraft,
  SHAREABLE_DRAFT_TYPES,
  type EquipmentList,
  type EquipmentListItem,
  type EquipmentListStatus,
  type EquipmentListType,
  type InventoryLocation,
} from "@/lib/equipmentLists";

type FormState = {
  clientCompany: string;
  eventName: string;
  venue: string;
  purpose: string;
  assignedTo: string;
  transferLocationCode: string;
  otherLocation: string;
  pickupDate: string;
  returnDate: string;
  setupDate: string;
  dismantlingDate: string;
  loadingDate: string;
  receivingDate: string;
  repairCompany: string;
  maintenanceSendDate: string;
  notes: string;
};

const EMPTY_FORM: FormState = {
  clientCompany: "",
  eventName: "",
  venue: "",
  purpose: "",
  assignedTo: "",
  transferLocationCode: "KSA",
  otherLocation: "",
  pickupDate: "",
  returnDate: "",
  setupDate: "",
  dismantlingDate: "",
  loadingDate: "",
  receivingDate: "",
  repairCompany: "",
  maintenanceSendDate: "",
  notes: "",
};

const LIST_SELECT = `
  branch_id,
  branch_transfer_id,
  peer_list_id,
  id,
  reference,
  list_type,
  status,
  client_company,
  event_name,
  venue,
  purpose,
  assigned_to,
  from_location_name,
  destination_name,
  pickup_date,
  return_date,
  setup_date,
  dismantling_date,
  loading_date,
  receiving_date,
  repair_company,
  maintenance_sent_date,
  notes,
  created_by,
  calendar_event_id,
  created_by_name,
  shared_with,
  created_at,
  updated_at
`;

const LIST_ITEM_SELECT = `
  id,
  list_id,
  inventory_record_type,
  inventory_record_id,
  parent_record_id,
  display_name,
  serial_number,
  block_name,
  requested_quantity,
  approved_quantity,
  returned_ok_quantity,
  returned_maintenance_quantity,
  metadata,
  draft_sort_order,
  draft_category,
  created_at
`;

function typeIcon(type: EquipmentListType, size = 14) {
  if (type === "dry_hire") return <Building2 size={size} />;
  if (type === "local_event") return <CalendarDays size={size} />;
  if (type === "transfer_out") return <ArrowUpFromLine size={size} />;
  if (type === "transfer_in") return <ArrowDownToLine size={size} />;
  if (type === "maintenance") return <Wrench size={size} />;
  return <BriefcaseBusiness size={size} />;
}

function emptyBranchForm(): FormState {
  return { ...EMPTY_FORM, transferLocationCode: workspaceBranch() === "ksa" ? "DUBAI" : "KSA" };
}

function formatShortDate(value: string | null) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

function listDates(list: EquipmentList) {
  if (list.list_type === "dry_hire") {
    return [formatShortDate(list.pickup_date), formatShortDate(list.return_date)]
      .filter(Boolean)
      .join(" → ");
  }

  if (list.list_type === "local_event") {
    return [formatShortDate(list.setup_date), formatShortDate(list.dismantling_date)]
      .filter(Boolean)
      .join(" → ");
  }

  if (list.list_type === "maintenance") {
    return formatShortDate(list.maintenance_sent_date);
  }

  return formatShortDate(
    list.list_type === "transfer_out"
      ? list.loading_date
      : list.receiving_date,
  );
}

function inputClass() {
  return "w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-[11px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-red-400 focus:ring-2 focus:ring-red-100";
}

function statusClass(status: EquipmentListStatus) {
  if (status === "draft") return "bg-gray-100 text-gray-600";
  if (status === "pending") return "bg-amber-100 text-amber-700";
  if (status === "partially_returned") return "bg-purple-100 text-purple-700";
  if (status === "active") return "bg-blue-100 text-blue-700";
  if (status === "closed") return "bg-green-100 text-green-700";
  return "bg-red-100 text-red-700";
}

function sidebarStatusLabel(list: EquipmentList) {
  if (list.branch_transfer_id && list.list_type === "transfer_out") return list.status === "closed" ? "Received" : "In Transit";
  if (list.list_type === "transfer_out") {
    if (["active", "partially_returned"].includes(list.status)) return "Awaiting sync";
    if (list.status === "closed") return "Delivery note";
  }
  if (list.list_type === "transfer_in" && ["active", "partially_returned"].includes(list.status)) return "Incoming";
  if (list.list_type === "internal_use") return "Internal";
  if (list.list_type === "maintenance" && list.status === "active") {
    return "Active Repair";
  }
  return equipmentListStatusLabel(list.status);
}

function SidebarListHeading({
  list,
  badgeClassName,
  badgeLabel,
}: {
  list: EquipmentList;
  badgeClassName?: string;
  badgeLabel?: string;
}) {
  const localEvent = list.list_type === "local_event";
  const title = localEvent
    ? list.event_name?.trim() || equipmentListTypeLabel(list.list_type)
    : equipmentListSummary(list).trim() || equipmentListTypeLabel(list.list_type);
  const location = localEvent ? list.venue?.trim() : "";

  return (
    <span className="block min-w-0" data-sidebar-list-heading>
      <span
        className="block break-words text-[12px] font-bold leading-4 text-gray-900"
        data-sidebar-list-title
      >
        {title}
      </span>
      {location ? (
        <span
          className="mt-0.5 block break-words text-[11px] font-medium leading-4 text-gray-700"
          data-sidebar-list-location
        >
          {location}
        </span>
      ) : null}
      {localEvent && list.notes?.trim() ? <span className="mt-0.5 line-clamp-2 block break-words text-[10px] leading-4 text-gray-600" data-sidebar-list-note>{list.notes.trim()}</span> : null}
      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <span
          className="break-all text-[9px] font-medium leading-3 text-gray-500"
          data-sidebar-list-reference
        >
          {list.reference}
        </span>
        <span
          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8px] font-bold ${
            badgeClassName || statusClass(list.status)
          }`}
        >
          {badgeLabel || sidebarStatusLabel(list)}
        </span>
      </span>
    </span>
  );
}

function isEquipmentListsSetupError(error: {
  code?: string;
  message?: string;
} | null) {
  if (!error) return false;

  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(error.code || "")) {
    return true;
  }

  const message = (error.message || "").toLowerCase();
  return (
    message.includes("equipment_lists") &&
    (message.includes("does not exist") ||
      message.includes("schema cache") ||
      message.includes("could not find"))
  );
}

export default function EquipmentListsSidebar() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [mounted, setMounted] = useState(false);
  const [canCreateLists, setCanCreateLists] = useState(false);
  const [canCreateMaintenance, setCanCreateMaintenance] = useState(false);
  const [canManageLists, setCanManageLists] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [lists, setLists] = useState<EquipmentList[]>([]);
  const [locations, setLocations] = useState<InventoryLocation[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [activeListItems, setActiveListItems] = useState<EquipmentListItem[]>(
    [],
  );
  const [loadingListItems, setLoadingListItems] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [internalUseOpen, setInternalUseOpen] = useState(false);
  const [maintenanceActiveOpen, setMaintenanceActiveOpen] = useState(false);
  const [transferOutOpen, setTransferOutOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<EquipmentListType | null>(
    null,
  );
  const [form, setForm] = useState<FormState>(emptyBranchForm);
  const [calendarSelection, setCalendarSelection] = useState<{ event: CalendarEvent; owner: string; branch: string } | null>(null);
  const createBusy = useRef(false);
  const branch=workspaceBranch();
  const calendarToday=()=>scheduleToday(new Date(),branch==="ksa"?"Asia/Riyadh":"Asia/Dubai");
  const calendarEvent=calendarSelection?.owner===currentUserId&&currentUserId===getUserId()&&calendarSelection.branch===branch?calendarSelection.event:null;

  useEffect(() => {
    let cancelled = false;
    let listLoadVersion = 0;
    let lastLoadedAt = 0;
    let locationsLoaded = false;
    const owner = getUserId();
    const isCurrent = () => !cancelled && owner === getUserId();

    setMounted(true);
    setCanCreateLists(canCreateEquipmentLists());
    setCanCreateMaintenance(canCreateMaintenanceLists());
    setCanManageLists(canManageEquipmentLists());
    setCurrentUserId(getUserId());

    try {
      setActiveListId(localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY));
    } catch {
      setActiveListId(null);
    }

    async function load(showLoading = true) {
      if (!isCurrent()) return;
      const version = ++listLoadVersion;
      if (showLoading) setLoading(true);
      setError("");

      const queryLists = async () => {
        const userId = getUserId();
        const recent = supabase.from("equipment_lists").select(LIST_SELECT)
          .order("created_at", { ascending: false }).limit(100);
        const shared = userId
          ? supabase.from("equipment_lists").select(LIST_SELECT)
              .eq("status", "draft").in("list_type", SHAREABLE_DRAFT_TYPES)
              .contains("shared_with", [userId]).order("created_at", { ascending: false })
          : Promise.resolve({ data: [], error: null });
        const [recentResult, sharedResult] = await Promise.all([recent, shared]);
        const error = recentResult.error || sharedResult.error;
        const combined = new Map<string, EquipmentList>();
        for (const row of [...(recentResult.data ?? []), ...(sharedResult.data ?? [])]) {
          combined.set(row.id, row as EquipmentList);
        }
        return { error, data: Array.from(combined.values()).sort((a, b) => b.created_at.localeCompare(a.created_at)) };
      };

      // Locations belong to the create form. A slow location read must not
      // hold the list sidebar open or cause another copy on each list event.
      let listResult = await queryLists();

      if (
        listResult.error &&
        !isEquipmentListsSetupError(listResult.error)
      ) {
        // A browser can briefly abort a Supabase request while another tab
        // refreshes the auth session. One quiet retry prevents a false SQL
        // setup warning and keeps the last good list visible.
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        listResult = await queryLists();
      }

      if (!isCurrent() || version !== listLoadVersion) return;

      if (listResult.error) {
        console.error("equipment lists load error", listResult.error);
        if (isEquipmentListsSetupError(listResult.error)) {
          setError("Run the Equipment Lists SQL setup first.");
          setLists([]);
        } else {
          setError("Equipment lists could not load. Please refresh and try again.");
        }
      } else {
        setLists((listResult.data ?? []) as EquipmentList[]);
        lastLoadedAt = Date.now();
      }

      setLoading(false);
    }

    const listQueue = createRefreshQueue(() => load(false), {
      onError: (loadError) => {
        if (!isCurrent()) return;
        console.error("equipment lists load error", loadError);
        setError("Equipment lists could not load. Please refresh and try again.");
        setLoading(false);
      },
    });
    const locationQueue = createRefreshQueue(async () => {
      if (!isCurrent() || locationsLoaded) return;
      const result = await supabase.from("inventory_locations")
        .select("id,code,name").eq("enabled", true).order("name", { ascending: true });
      if (!isCurrent() || result.error) return;
      setLocations((result.data ?? []) as InventoryLocation[]);
      locationsLoaded = true;
    });

    function handleListsChange() {
      listQueue.schedule();
    }

    function scheduleReload() {
      window.dispatchEvent(new Event("hems:pending-reservations-change"));
      listQueue.schedule();
    }
    function focus() {
      if (document.visibilityState !== "visible") return;
      listQueue.resume(); locationQueue.resume();
      if (!listQueue.isPending() && Date.now() - lastLoadedAt > 30000) listQueue.request();
      if (!locationsLoaded && !locationQueue.isPending()) locationQueue.request();
    }
    let subscribedBefore = false;
    const channel = supabase.channel(`draft-sidebar:${createBrowserId()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "equipment_lists" }, scheduleReload)
      .subscribe((status: string) => {
        if (status !== "SUBSCRIBED" || !isCurrent()) return;
        if (subscribedBefore) scheduleReload();
        subscribedBefore = true;
      });
    function handleActiveListChange(event: Event) {
      const detail = (event as CustomEvent<{listId?:string|null; list?:EquipmentList}>).detail;
      if (detail?.list && detail.list.created_by === getUserId()) {
        const incoming = detail.list;
        setLists((current) => [incoming, ...current.filter((list) => list.id !== incoming.id)]);
      }
      if (detail && "listId" in detail) setActiveListId(detail.listId || null);
      else {
        try {setActiveListId(localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY));} catch {setActiveListId(null);}
      }
    }
    function handleSelectionStorage(event: StorageEvent) {
      if (event.key === ACTIVE_EQUIPMENT_LIST_KEY) setActiveListId(event.newValue);
    }
    listQueue.request();
    locationQueue.request();
    window.addEventListener(ACTIVE_EQUIPMENT_LIST_EVENT, handleActiveListChange);
    window.addEventListener("storage", handleSelectionStorage);
    window.addEventListener(EQUIPMENT_LISTS_EVENT, handleListsChange);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);

    return () => {
      cancelled = true;
      listQueue.dispose(); locationQueue.dispose();
      window.removeEventListener(ACTIVE_EQUIPMENT_LIST_EVENT, handleActiveListChange);
      window.removeEventListener("storage", handleSelectionStorage);
      window.removeEventListener(EQUIPMENT_LISTS_EVENT, handleListsChange);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
      void supabase.removeChannel(channel);
    };
  }, [supabase]);

  const accessibleLists = useMemo(
    () =>
      lists.filter((list) => {
        const isOwner = Boolean(
          currentUserId && list.created_by === currentUserId,
        );

        if (list.list_type === "internal_use") return true;
        if (list.status === "draft") return isOwner || isSharedEquipmentDraft(list, currentUserId);
        if (list.status === "pending") return isOwner || canManageLists;
        if (list.status === "cancelled") return isOwner || canManageLists;
        return true;
      }),
    [canManageLists, currentUserId, lists],
  );

  const activeList = useMemo(
    () =>
      accessibleLists.find((list) => {
        if (list.id !== activeListId) return false;
        return canCreateLists && canEditWorkingEquipmentList(list, currentUserId, canManageLists);
      }) ?? null,
    [accessibleLists, activeListId, canManageLists, canCreateLists, currentUserId],
  );

  useEffect(() => {
    if (loading || !currentUserId || !activeListId || activeList) return;

    setActiveListId(null);
    setActiveListItems([]);

    try {
      localStorage.removeItem(ACTIVE_EQUIPMENT_LIST_KEY);
    } catch {
      // The stale selection is still cleared for the current page.
    }

    window.dispatchEvent(
      new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, {
        detail: { listId: null },
      }),
    );
  }, [activeList, activeListId, currentUserId, loading]);

  const activeListItemGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        displayName: string;
        items: EquipmentListItem[];
      }
    >();

    for (const item of activeListItems) {
      const key =
        item.inventory_record_type === "matrix_row"
          ? `matrix_row:${item.inventory_record_id}`
          : item.parent_record_id
            ? `${item.inventory_record_type}:${item.parent_record_id}`
            : `${item.inventory_record_type}:${item.display_name}`;
      const existing = groups.get(key);

      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, {
          key,
          displayName: listCableDisplayName(item),
          items: [item],
        });
      }
    }

    return orderLightingGroups(Array.from(groups.values()).map(group => group.items.every(item => item.inventory_record_type === "unit")
      ? { ...group, items: sortByFixtureId(group.items) } : group));
  }, [activeListItems]);

  useEffect(() => {
    let cancelled = false;
    const owner = getUserId();
    let lastItemsRead = 0;

    let readVersion = 0;
    async function loadListItems(showLoading = false) {
      if (cancelled || owner !== getUserId()) return;
      const version = ++readVersion;
      if (!activeListId) {
        setActiveListItems([]);
        setLoadingListItems(false);
        return;
      }
      if (showLoading) {
        setActiveListItems([]);
        setLoadingListItems(true);
      }
      try {
        const { data, error: itemsError } = await supabase
          .from("equipment_list_items")
          .select(LIST_ITEM_SELECT)
          .eq("list_id", activeListId)
          .order("created_at", { ascending: true });
        if (cancelled || owner !== getUserId() || version !== readVersion) return;
        if (itemsError) {
          console.error("equipment list items load error", itemsError);
        } else {
          setActiveListItems((data ?? []) as EquipmentListItem[]);
          lastItemsRead = Date.now();
        }
      } catch (itemsError) {
        if (!cancelled && owner === getUserId() && version === readVersion) console.error("equipment list items refresh error", itemsError);
      } finally {
        if (!cancelled && owner === getUserId() && version === readVersion) setLoadingListItems(false);
      }
    }

    function handleItemsChange(event: Event) {
      const changedListId = (event as CustomEvent<{ listId?: string }>).detail
        ?.listId;

      if (!changedListId || changedListId === activeListId) {
        scheduleItemsRefresh();
      }
    }

    const itemsQueue = createRefreshQueue(() => loadListItems());
    function scheduleItemsRefresh() {
      itemsQueue.schedule();
    }
    function wakeItems() {
      if (document.visibilityState !== "visible") return;
      itemsQueue.resume();
      if (!itemsQueue.isPending() && Date.now() - lastItemsRead >= 30000) itemsQueue.request();
    }
    let subscribedBefore = false;
    const channel = activeListId ? supabase.channel(`draft-sidebar-items:${activeListId}:${createBrowserId()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "equipment_list_items", filter: `list_id=eq.${activeListId}` }, scheduleItemsRefresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "equipment_list_items", filter: `list_id=eq.${activeListId}` }, scheduleItemsRefresh)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "equipment_list_items" }, scheduleItemsRefresh)
      .subscribe((status: string) => {
        if (status !== "SUBSCRIBED" || cancelled) return;
        if (subscribedBefore) scheduleItemsRefresh();
        subscribedBefore = true;
      }) : null;
    setActiveListItems([]);
    setLoadingListItems(Boolean(activeListId));
    if (activeListId) itemsQueue.request();
    window.addEventListener(EQUIPMENT_LIST_ITEMS_EVENT, handleItemsChange);
    window.addEventListener("focus", wakeItems);
    document.addEventListener("visibilitychange", wakeItems);

    return () => {
      cancelled = true;
      itemsQueue.dispose();
      window.removeEventListener(EQUIPMENT_LIST_ITEMS_EVENT, handleItemsChange);
      window.removeEventListener("focus", wakeItems);
      document.removeEventListener("visibilitychange", wakeItems);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [activeListId, supabase]);

  const visibleLists = useMemo(
    () =>
      accessibleLists.filter(
        (list) => list.status !== "closed" && list.status !== "cancelled",
      ),
    [accessibleLists],
  );

  const internalUseLists = useMemo(
    () =>
      visibleLists.filter(
        (list) =>
          list.list_type === "internal_use" && list.status !== "cancelled",
      ),
    [visibleLists],
  );

  const workflowLists = useMemo(
    () => visibleLists.filter((list) => list.list_type !== "internal_use" && list.list_type !== "transfer_out"),
    [visibleLists],
  );

  const transferOutLists = useMemo(
    () => visibleLists.filter((list) => list.list_type === "transfer_out"), [visibleLists],
  );

  const maintenanceActiveLists = useMemo(
    () =>
      accessibleLists.filter(
        (list) =>
          list.list_type === "maintenance" &&
          (list.status === "active" || list.status === "partially_returned"),
      ),
    [accessibleLists],
  );

  const sections = useMemo(
    () => [
      {
        key: "draft",
        title: "Drafts",
        rows: workflowLists.filter((list) => list.status === "draft"),
      },
      {
        key: "pending",
        title: "Pending Lists",
        rows: workflowLists.filter((list) => list.status === "pending"),
      },
      {
        key: "active",
        title: "Active Lists",
        rows: workflowLists.filter(
          (list) =>
            list.list_type !== "maintenance" &&
            (list.status === "active" || list.status === "partially_returned"),
        ),
      },
    ],
    [workflowLists],
  );

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    if(createBusy.current||saving)return;
    setForm((current) => ({ ...current, [key]: value }));
  }

  function closeCreate() {
    if (saving||createBusy.current) return;
    setCreateOpen(false);
    setSelectedType(null);
    setForm(emptyBranchForm());
    setCalendarSelection(null);
    setError("");
  }

  function selectType(type: EquipmentListType) {
    if(saving||createBusy.current)return;
    if (type === "internal_use" && !canManageLists) return;
    if (type === "maintenance" && !canCreateMaintenance) return;
    setSelectedType(type);
    setForm(emptyBranchForm());
    setCalendarSelection(null);
    setError("");
  }

  function chooseCalendarEvent(event: CalendarEvent | null) {
    if(createBusy.current||saving)return;
    if(!event){setCalendarSelection(null);setForm(previous=>({...previous,eventName:"",venue:"",setupDate:"",dismantlingDate:""}));return;}
    try{
      if(!currentUserId||currentUserId!==getUserId())throw new Error("Sign in again before choosing an event.");
      const fields=calendarUpcomingListFields(event,calendarToday(),branch);
      setCalendarSelection({event,owner:currentUserId,branch});setForm(previous=>({...previous,...fields}));setError("");
    }catch(failure){setError((failure as Error).message);}
  }

  function canEditWorkingList(list: EquipmentList | null) {
    return canCreateLists && canEditWorkingEquipmentList(list, currentUserId, canManageLists);
  }

  function clearActiveList() {
    setActiveListId(null);
    try { localStorage.removeItem(ACTIVE_EQUIPMENT_LIST_KEY); } catch {}
    // Selection context only: this never deletes a list or its equipment.
    // The existing listener also closes the compact drawer immediately.
    window.dispatchEvent(new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, {
      detail: { listId: null },
    }));
  }

  function handleListLinkClick() {
    if (getAppLayout() === "compact") clearActiveList();
  }

  function chooseActiveList(list: EquipmentList) {
    if (getAppLayout() === "compact") {
      // Opening a list is not a request to pick Inventory. Add equipment on
      // its full details page already activates the correct list for picking.
      clearActiveList();
      router.push(`/inventory/lists/${encodeURIComponent(list.id)}`);
      return;
    }

    if (!canEditWorkingList(list)) {
      window.location.href = `/inventory/lists/${encodeURIComponent(list.id)}`;
      return;
    }

    const nextId = activeListId === list.id ? null : list.id;
    setActiveListId(nextId);

    try {
      if (nextId) localStorage.setItem(ACTIVE_EQUIPMENT_LIST_KEY, nextId);
      else localStorage.removeItem(ACTIVE_EQUIPMENT_LIST_KEY);
    } catch {
      // Selection still works for the current page.
    }

    window.dispatchEvent(
      new CustomEvent(ACTIVE_EQUIPMENT_LIST_EVENT, {
        detail: { listId: nextId },
      }),
    );
  }

  function validateForm(type: EquipmentListType) {
    if (type === "dry_hire") {
      if (!form.clientCompany.trim()) return "Client Company is required.";
      if (!form.pickupDate) return "Pickup Date is required.";
      if (!form.returnDate) return "Return Date is required.";
      if (form.returnDate < form.pickupDate)
        return "Return Date cannot be before Pickup Date.";
    }

    if (type === "local_event") {
      if (!calendarEvent||!calendarUpcomingEventEligible(calendarEvent,calendarToday(),branch)) return "Choose an ongoing or upcoming event from Calendar.";
      if (!form.venue.trim()) return "Venue is required.";
      if (!form.setupDate) return "Setup Date is required.";
      if (!form.dismantlingDate) return "Dismantling Date is required.";
      if (form.dismantlingDate < form.setupDate)
        return "Dismantling Date cannot be before Setup Date.";
    }

    if (type === "transfer_out") {
      if (
        form.transferLocationCode === "OTHER" &&
        !form.otherLocation.trim()
      ) {
        return "Destination is required.";
      }
      if (!form.loadingDate) return "Loading Date is required.";
    }

    if (type === "transfer_in") {
      if (
        form.transferLocationCode === "OTHER" &&
        !form.otherLocation.trim()
      ) {
        return "From Location is required.";
      }
      if (!form.receivingDate) return "Receiving Date is required.";
    }

    if (type === "internal_use") {
      if (!form.purpose.trim()) return "Purpose is required.";
      if (!form.assignedTo.trim()) return "Assigned To is required.";
    }

    if (type === "maintenance") {
      if (!form.repairCompany.trim()) return "Repair Company is required.";
      if (!form.maintenanceSendDate) return "Send Date is required.";
    }

    return "";
  }

  async function createList() {
    if (
      !selectedType ||
      !canCreateLists ||
      (selectedType === "internal_use" && !canManageLists) ||
      (selectedType === "maintenance" && !canCreateMaintenance) ||
      saving || createBusy.current
    ) {
      return;
    }

    const validationError = validateForm(selectedType);
    if (validationError) {
      setError(validationError);
      return;
    }

    createBusy.current=true;setSaving(true);
    setError("");

    try {
      const userId = currentUserId || getUserId();
      if (!userId) throw new Error("Please sign in again before creating a list.");
      let localFields = {eventName:form.eventName,venue:form.venue,setupDate:form.setupDate,dismantlingDate:form.dismantlingDate};
      if(selectedType==="local_event"){
        if(!calendarEvent)throw new Error("Choose an ongoing or upcoming event from Calendar.");
        const {data:fresh,error:readError}=await supabase.from("hems_calendar_events").select(CALENDAR_BRANCH_EVENT_SELECT)
          .eq("id",calendarEvent.id).eq("branch_id",branch).gte("end_date",calendarToday()).maybeSingle();
        if(readError)throw new Error("Could not verify this Calendar event. Refresh events and try again.");
        if(userId!==getUserId()||branch!==workspaceBranch())throw new Error("The account or branch changed. Reopen Create List.");
        if(!fresh){setCalendarSelection(null);setForm(previous=>({...previous,eventName:"",venue:"",setupDate:"",dismantlingDate:""}));throw new Error("This event is no longer available. Choose another ongoing or upcoming event.");}
        const fields=calendarUpcomingListFields(fresh,calendarToday(),branch);
        const snapshot=(event:CalendarEvent)=>JSON.stringify([event.title,event.venue,event.start_date,event.end_date]);
        if(snapshot(fresh)!==snapshot(calendarEvent)){
          setCalendarSelection({event:fresh,owner:userId,branch});setForm(previous=>({...previous,...fields}));
          throw new Error("Calendar event details changed. Review the updated information, then create the draft.");
        }
        localFields={...fields,venue:fields.venue||form.venue.trim()};
      }

      const dubai = locations.find((location) => location.code === (workspaceBranch() === "ksa" ? "KSA" : "DUBAI"));
      const transferLocation = locations.find(
        (location) => location.code === form.transferLocationCode,
      );
      const transferLocationName =
        selectedType === "transfer_in" ? "KSA" : form.transferLocationCode === "OTHER"
          ? form.otherLocation.trim()
          : transferLocation?.name || form.transferLocationCode;

      if(userId!==getUserId()||branch!==workspaceBranch())throw new Error("The account or branch changed. Reopen Create List.");
      const payload = {
        list_type: selectedType,
        status: "draft" as const,
        client_company:
          selectedType === "dry_hire" ? form.clientCompany.trim() : null,
        event_name:
          selectedType === "local_event" ? localFields.eventName.trim() : null,
        venue: selectedType === "local_event" ? localFields.venue.trim() : null,
        ...(selectedType === "local_event" ? {calendar_event_id:calendarEvent!.id} : {}),
        purpose:
          selectedType === "internal_use" ? form.purpose.trim() : null,
        assigned_to:
          selectedType === "internal_use" ? form.assignedTo.trim() : null,
        from_location_id:
          selectedType === "transfer_out"
            ? dubai?.id || null
            : selectedType === "transfer_in"
              ? transferLocation?.id || null
              : null,
        destination_location_id:
          selectedType === "transfer_in"
            ? dubai?.id || null
            : selectedType === "transfer_out"
              ? transferLocation?.id || null
              : null,
        from_location_name:
          selectedType === "transfer_out"
            ? (workspaceBranch() === "ksa" ? "KSA" : "Dubai Warehouse")
            : selectedType === "transfer_in"
              ? transferLocationName
              : null,
        destination_name:
          selectedType === "transfer_in"
            ? (workspaceBranch() === "ksa" ? "KSA" : "Dubai Warehouse")
            : selectedType === "transfer_out"
              ? transferLocationName
              : null,
        pickup_date: selectedType === "dry_hire" ? form.pickupDate : null,
        return_date: selectedType === "dry_hire" ? form.returnDate : null,
        setup_date:
          selectedType === "local_event" ? localFields.setupDate : null,
        dismantling_date:
          selectedType === "local_event" ? localFields.dismantlingDate : null,
        loading_date:
          selectedType === "transfer_out" ? form.loadingDate : null,
        receiving_date:
          selectedType === "transfer_in" ? form.receivingDate : null,
        repair_company:
          selectedType === "maintenance" ? form.repairCompany.trim() : null,
        maintenance_sent_date:
          selectedType === "maintenance" ? form.maintenanceSendDate : null,
        notes: form.notes.trim() || null,
        created_by: userId,
        created_by_name: getUserName() || "A team member",
      };

      const { data, error: insertError } = await supabase
        .from("equipment_lists")
        .insert(payload)
        .select(LIST_SELECT)
        .single();

      if (insertError || !data) {
        throw insertError || new Error("List was not created.");
      }
      if(userId!==getUserId()||branch!==workspaceBranch())return;

      const created = data as EquipmentList;
      setLists((current) => [created, ...current]);
      chooseActiveList(created);
      window.dispatchEvent(new CustomEvent(EQUIPMENT_LISTS_EVENT, {detail:{listId:created.id,status:created.status}}));
      setCreateOpen(false);
      setSelectedType(null);
      setForm(emptyBranchForm());
      setCalendarSelection(null);
    } catch (createError: any) {
      console.error("create equipment list error", createError);
      setError(createError?.message || "Failed to create list.");
    } finally {
      createBusy.current=false;setSaving(false);
    }
  }

  if (!mounted) {
    return <div className="p-4" />;
  }

  return (
    <div className="flex min-h-full flex-col p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
            Equipment Lists
          </h2>
          <p className="mt-1 text-[10px] text-gray-400">
            Prepare and track equipment movements.
          </p>
        </div>

        {createOpen ? (
          <button
            type="button"
            onClick={closeCreate}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-gray-200 text-gray-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            title="Close"
          >
            <X size={13} />
          </button>
        ) : null}
      </div>

      {canCreateLists && !createOpen ? (
        <button
          type="button"
          onClick={() => {
            setCreateOpen(true);
            setSelectedType(null);
            setError("");
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-3 py-2.5 text-[11px] font-semibold text-white transition hover:bg-gray-800 active:scale-[0.99]"
        >
          <Plus size={14} />
          Create List
        </button>
      ) : null}

      {createOpen ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
          {!selectedType ? (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-gray-900">
                Choose list type
              </div>

              {EQUIPMENT_LIST_TYPE_OPTIONS.filter(
                (option) =>
                  option.value !== "transfer_in" &&
                  (option.value !== "internal_use" || canManageLists) &&
                  (option.value !== "maintenance" || canCreateMaintenance),
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => selectType(option.value)}
                  className="flex w-full items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-left text-[11px] font-medium text-gray-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-gray-100">
                    {typeIcon(option.value, 14)}
                  </span>
                  <span className="flex-1">{option.label}</span>
                  <span className="text-[9px] font-bold text-gray-400">
                    {option.shortLabel}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  if(createBusy.current||saving)return;
                  setSelectedType(null);
                  setError("");
                }}
                className="flex items-center gap-1 text-[10px] font-medium text-gray-500 hover:text-red-600"
              >
                <ChevronLeft size={12} />
                List types
              </button>

              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-black text-white">
                  {typeIcon(selectedType, 15)}
                </span>
                <div>
                  <div className="text-xs font-bold text-gray-900">
                    {equipmentListTypeLabel(selectedType)}
                  </div>
                  <div className="text-[9px] text-gray-400">
                    Reference is created automatically
                  </div>
                </div>
              </div>

              <ListFields
                type={selectedType}
                form={form}
                locations={locations}
                updateForm={updateForm}
                owner={currentUserId||""} calendarEvent={calendarEvent} chooseCalendarEvent={chooseCalendarEvent} saving={saving}
              />

              <label className="block">
                <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-gray-500">
                  {selectedType==="local_event"?"List note":"Notes"}
                </span>
                <textarea
                  rows={selectedType==="local_event"?2:3}
                  value={form.notes}
                  onChange={(event) => updateForm("notes", event.target.value)}
                  placeholder={selectedType==="local_event"?"e.g. Video list / Lighting list":"Optional notes"}
                  disabled={saving}
                  className={`${inputClass()} resize-none`}
                />
              </label>

              {error ? (
                <div className="rounded-lg bg-red-50 px-2.5 py-2 text-[10px] font-medium text-red-700">
                  {error}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void createList()}
                disabled={saving||(selectedType==="local_event"&&(!calendarEvent||!calendarUpcomingEventEligible(calendarEvent,calendarToday(),branch)))}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-black px-3 py-2.5 text-[11px] font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Check size={13} />
                )}
                {saving
                  ? "Creating..."
                  : selectedType === "internal_use"
                    ? "Create Internal Use"
                    : "Create Draft"}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {!createOpen ? (
        <div className="mt-4 min-h-0 flex-1 space-y-4">
          {activeList ? (
            <section className="overflow-hidden rounded-2xl border-2 border-black bg-white shadow-sm">
              <div className="border-b border-gray-200 bg-gray-50 px-3 py-3">
                <div className="flex items-start gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-black text-white">
                    {typeIcon(activeList.list_type, 13)}
                  </span>

                  <div className="min-w-0 flex-1">
                    <SidebarListHeading list={activeList} />
                  </div>

                  <button
                    type="button"
                    onClick={clearActiveList}
                    title="Collapse current list"
                    aria-label="Collapse current list"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-gray-200 bg-white text-gray-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <X size={12} />
                  </button>
                </div>

                <div className="mt-2 flex items-center justify-between border-t border-gray-200 pt-2">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
                    {activeList.list_type === "internal_use"
                      ? "Internal Use List"
                      : "Current List"}
                  </span>
                  <span className="rounded-full bg-black px-2 py-0.5 text-[8px] font-bold text-white">
                    {activeListItems.reduce(
                      (total, item) => total + (item.requested_quantity || 0),
                      0,
                    )}{" "}
                    pcs
                  </span>
                </div>
              </div>

              <div className="p-2">
                {loadingListItems ? (
                  <div className="flex items-center justify-center gap-2 px-2 py-5 text-[10px] text-gray-500">
                    <Loader2 size={12} className="animate-spin" />
                    Loading equipment...
                  </div>
                ) : activeListItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-gray-300 px-3 py-5 text-center text-[10px] leading-4 text-gray-500">
                    {activeList.list_type === "transfer_in" ? "Incoming equipment is linked to its dispatch from the other branch." : "Select equipment from the inventory and add its quantity or serial numbers here."}
                  </div>
                ) : (
                  <div className="max-h-[42vh] space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                    {activeListItemGroups.map((group) => {
                      const groupQuantity = group.items.reduce(
                        (total, item) =>
                          total + (item.requested_quantity || 0),
                        0,
                      );
                      const groupSquareMetres = group.items.reduce(
                        (total, item) => {
                          const value = Number(item.metadata?.actual_sqm);
                          return total + (Number.isFinite(value) ? value : 0);
                        },
                        0,
                      );
                      const isMatrixRow =
                        group.items[0]?.inventory_record_type === "matrix_row";

                      return (
                        <div
                          key={group.key}
                          className="rounded-xl border border-gray-200 bg-white px-2.5 py-2.5"
                        >
                          <div className="truncate text-[10px] font-bold text-gray-900">
                            {isMatrixRow && groupSquareMetres > 0
                              ? `${Number(groupSquareMetres.toFixed(3))} m² (${groupQuantity} cabinets) — ${group.displayName}`
                              : `${groupQuantity} × ${group.displayName}`}
                          </div>

                        </div>
                      );
                    })}
                  </div>
                )}

                <Link
                  href={`/inventory/lists/${activeList.id}`}
                  onClick={handleListLinkClick}
                  className="mt-2 flex w-full items-center justify-center rounded-xl bg-black px-3 py-2.5 text-[10px] font-semibold text-white transition hover:bg-gray-800"
                >
                  Open List
                </Link>
              </div>
            </section>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-3 text-[10px] text-gray-500">
              <Loader2 size={13} className="animate-spin" />
              Loading lists...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-[10px] leading-4 text-amber-800">
              {error}
            </div>
          ) : accessibleLists.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 px-3 py-5 text-center">
              <ClipboardList className="mx-auto text-gray-300" size={22} />
              <div className="mt-2 text-[10px] font-medium text-gray-500">
                No equipment lists yet.
              </div>
            </div>
          ) : (
            <>
              {sections.map((section) =>
                section.rows.length > 0 ? (
                <WorkingListFolder key={section.key} kind={section.key} title={section.title} count={section.rows.length}>
                  <div className="space-y-2">
                    {section.rows.map((list) => {
                      const selected = list.id === activeListId;
                      return (
                        <button
                          key={list.id}
                          type="button"
                          onClick={() => chooseActiveList(list)}
                          className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                            selected
                              ? "border-black bg-gray-50 shadow-sm"
                              : "border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm"
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                                selected
                                  ? "bg-black text-white"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {typeIcon(list.list_type, 13)}
                            </span>

                            <span className="min-w-0 flex-1">
                              <SidebarListHeading list={list} />

                              {isSharedEquipmentDraft(list, currentUserId) ? (
                                <span className="mt-1 block text-[9px] font-semibold text-blue-700">Shared with you · {list.created_by_name || "Team member"}</span>
                              ) : null}
                              {listDates(list) ? (
                                <span className="mt-1 flex items-center gap-1 text-[9px] text-gray-400">
                                  <CalendarDays size={9} />
                                  {listDates(list)}
                                </span>
                              ) : null}
                            </span>
                          </div>

                          {selected ? (
                            <span className="mt-2 flex items-center gap-1 border-t border-gray-200 pt-2 text-[9px] font-semibold text-gray-600">
                              <CircleUserRound size={10} />
                              {list.list_type === "internal_use"
                                ? "Selected internal list"
                                : "Selected list"}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </WorkingListFolder>
                ) : null,
              )}

              {transferOutLists.length > 0 ? (
                <section>
                  <button
                    type="button"
                    onClick={() =>
                      setTransferOutOpen((current) => !current)
                    }
                    aria-expanded={transferOutOpen}
                    className="flex w-full items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-left transition hover:border-blue-300 hover:bg-blue-100"
                  >
                    <span className="flex items-center gap-2">
                      <ArrowUpFromLine size={13} className="text-blue-700" />
                      <span className="text-[9px] font-bold uppercase tracking-wider text-blue-800">
                        Transfer Out
                      </span>
                    </span>

                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-blue-700">
                        {transferOutLists.length}
                      </span>
                      <ChevronDown
                        size={13}
                        className={`text-blue-700 transition-transform ${
                          transferOutOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>

                  {transferOutOpen ? (
                    <div className="mt-2 space-y-2">
                      {transferOutLists.map((list) => (
                        <Link
                          key={list.id}
                          href={`/inventory/lists/${list.id}`}
                          onClick={handleListLinkClick}
                          className="block w-full rounded-xl border border-blue-200 bg-white px-3 py-2.5 text-left transition hover:border-blue-300 hover:shadow-sm"
                        >
                          <span className="flex items-start gap-2">
                            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-700">
                              <ArrowUpFromLine size={13} />
                            </span>

                            <span className="min-w-0 flex-1">
                              <SidebarListHeading
                                list={list}
                                badgeClassName="bg-blue-100 text-blue-800"
                              />
                              {listDates(list) ? (
                                <span className="mt-1 flex items-center gap-1 text-[9px] text-gray-400">
                                  <CalendarDays size={9} />
                                  {listDates(list)}
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {maintenanceActiveLists.length > 0 ? (
                <section>
                  <button
                    type="button"
                    onClick={() =>
                      setMaintenanceActiveOpen((current) => !current)
                    }
                    aria-expanded={maintenanceActiveOpen}
                    className="flex w-full items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-left transition hover:border-amber-300 hover:bg-amber-100"
                  >
                    <span className="flex items-center gap-2">
                      <Wrench size={13} className="text-amber-700" />
                      <span className="text-[9px] font-bold uppercase tracking-wider text-amber-800">
                        Maintenance Active
                      </span>
                    </span>

                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-amber-700">
                        {maintenanceActiveLists.length}
                      </span>
                      <ChevronDown
                        size={13}
                        className={`text-amber-700 transition-transform ${
                          maintenanceActiveOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>

                  {maintenanceActiveOpen ? (
                    <div className="mt-2 space-y-2">
                      {maintenanceActiveLists.map((list) => (
                        <Link
                          key={list.id}
                          href={`/inventory/lists/${list.id}`}
                          onClick={handleListLinkClick}
                          className="block w-full rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-left transition hover:border-amber-300 hover:shadow-sm"
                        >
                          <span className="flex items-start gap-2">
                            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
                              <Wrench size={13} />
                            </span>

                            <span className="min-w-0 flex-1">
                              <SidebarListHeading
                                list={list}
                                badgeClassName="bg-amber-100 text-amber-800"
                                badgeLabel="Repair"
                              />
                              {listDates(list) ? (
                                <span className="mt-1 flex items-center gap-1 text-[9px] text-gray-400">
                                  <CalendarDays size={9} />
                                  Sent {listDates(list)}
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}


              {internalUseLists.length > 0 ? (
                <section>
                  <button
                    type="button"
                    onClick={() =>
                      setInternalUseOpen((current) => !current)
                    }
                    aria-expanded={internalUseOpen}
                    className="flex w-full items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-left transition hover:border-gray-300 hover:bg-gray-100"
                  >
                    <span className="flex items-center gap-2">
                      <BriefcaseBusiness size={13} className="text-gray-500" />
                      <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
                        Internal Use
                      </span>
                    </span>

                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-gray-500">
                        {internalUseLists.length}
                      </span>
                      <ChevronDown
                        size={13}
                        className={`text-gray-500 transition-transform ${
                          internalUseOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>

                  {internalUseOpen ? (
                    <div className="mt-2 space-y-2">
                      {internalUseLists.map((list) => {
                        const selected = list.id === activeListId;

                        return (
                          <button
                            key={list.id}
                            type="button"
                            onClick={() => chooseActiveList(list)}
                            className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                              selected
                                ? "border-black bg-gray-50 shadow-sm"
                                : "border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm"
                            }`}
                          >
                            <span className="flex items-start gap-2">
                              <span
                                className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                                  selected
                                    ? "bg-black text-white"
                                    : "bg-gray-100 text-gray-600"
                                }`}
                              >
                                {typeIcon(list.list_type, 13)}
                              </span>

                              <span className="min-w-0 flex-1">
                                <SidebarListHeading
                                  list={list}
                                  badgeClassName="bg-blue-100 text-blue-700"
                                  badgeLabel="Internal"
                                />

                                {selected ? (
                                  <span className="mt-2 flex items-center gap-1 border-t border-gray-200 pt-2 text-[9px] font-semibold text-gray-600">
                                    <CircleUserRound size={10} />
                                    Selected internal list
                                  </span>
                                ) : null}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
          {currentUserId ? <Link href="/inventory/missing" onClick={handleListLinkClick} className="flex w-full items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[10px] font-bold text-red-800 hover:bg-red-100">
            <ClipboardList size={15}/>Missing Equipment
          </Link> : null}
          {currentUserId ? <ClosedListFolders key={currentUserId} owner={currentUserId}
            select={LIST_SELECT} refreshToken={lists} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function ListFields({
  type,
  form,
  locations,
  updateForm,
  owner, calendarEvent, chooseCalendarEvent, saving,
}: {
  type: EquipmentListType;
  form: FormState;
  locations: InventoryLocation[];
  updateForm: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  owner: string; calendarEvent: CalendarEvent | null; chooseCalendarEvent: (event: CalendarEvent | null) => void; saving: boolean;
}) {
  const externalLocations = locations.filter(
    (location) => location.code !== (workspaceBranch() === "ksa" ? "KSA" : "DUBAI"),
  );

  if (type === "dry_hire") {
    return (
      <div className="space-y-2.5">
        <TextField
          label="Client Company"
          value={form.clientCompany}
          placeholder="Company name"
          onChange={(value) => updateForm("clientCompany", value)}
        />
        <DateField
          label="Pickup Date"
          value={form.pickupDate}
          onChange={(value) => updateForm("pickupDate", value)}
        />
        <DateField
          label="Return Date"
          value={form.returnDate}
          min={form.pickupDate}
          onChange={(value) => updateForm("returnDate", value)}
        />
      </div>
    );
  }

  if (type === "local_event") {
    return (
      <div className="space-y-2.5">
        <CalendarEventPicker owner={owner} value={calendarEvent} onChange={chooseCalendarEvent} listType="local_event" upcomingOnly required disabled={saving}/>
        {calendarEvent?<div className="space-y-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-gray-700" data-calendar-list-summary>
          <strong className="block break-words text-gray-900">{form.eventName}</strong>
          {calendarEvent.venue?.trim()?<p className="break-words">{form.venue}</p>:null}
          <p>Setup: {scheduleDateLabel(form.setupDate)}</p><p>Dismantling: {scheduleDateLabel(form.dismantlingDate)}</p>
        </div>:null}
        {calendarEvent&&!calendarEvent.venue?.trim()?<TextField
          label="Venue"
          value={form.venue}
          placeholder="Venue missing in Calendar"
          disabled={saving}
          onChange={(value) => updateForm("venue", value)}
        />:null}
      </div>
    );
  }

  if (type === "transfer_out" || type === "transfer_in") {
    const isOut = type === "transfer_out";
    return (
      <div className="space-y-2.5">
        <label className="block">
          <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-gray-500">
            {isOut ? "From" : "To"}
          </span>
          <div className="rounded-xl border border-gray-200 bg-gray-100 px-3 py-2 text-[11px] font-medium text-gray-600">
            Dubai Warehouse
          </div>
        </label>

        <label className="block">
          <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-gray-500">
            {isOut ? "Destination" : "From Location"}
          </span>
          <select
            value={isOut ? form.transferLocationCode : "KSA"}
            disabled={!isOut}
            onChange={(event) =>
              updateForm("transferLocationCode", event.target.value)
            }
            className={inputClass()}
          >
            {externalLocations.length > 0 ? (
              (isOut ? externalLocations : [{id:"ksa",code:"KSA",name:"KSA"}]).map((location) => (
                <option key={location.id} value={location.code}>
                  {location.name}
                </option>
              ))
            ) : (
              <>
                <option value="KSA">KSA</option>
                <option value="EGYPT">Egypt</option>
              </>
            )}
            <option value="OTHER">Other</option>
          </select>
        </label>

        {isOut && form.transferLocationCode === "OTHER" ? (
          <TextField
            label={isOut ? "Other Destination" : "Other From Location"}
            value={form.otherLocation}
            placeholder="Location name"
            onChange={(value) => updateForm("otherLocation", value)}
          />
        ) : null}

        <DateField
          label={isOut ? "Loading Date" : "Receiving Date"}
          value={isOut ? form.loadingDate : form.receivingDate}
          onChange={(value) =>
            updateForm(isOut ? "loadingDate" : "receivingDate", value)
          }
        />
      </div>
    );
  }

  if (type === "maintenance") {
    return (
      <div className="space-y-2.5">
        <TextField
          label="Repair Company"
          value={form.repairCompany}
          placeholder="e.g. Procom"
          onChange={(value) => updateForm("repairCompany", value)}
        />
        <DateField
          label="Send Date"
          value={form.maintenanceSendDate}
          onChange={(value) => updateForm("maintenanceSendDate", value)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <TextField
        label="Purpose"
        value={form.purpose}
        placeholder="Testing, demo, office use..."
        onChange={(value) => updateForm("purpose", value)}
      />
      <TextField
        label="Assigned To"
        value={form.assignedTo}
        placeholder="Person or department"
        onChange={(value) => updateForm("assignedTo", value)}
      />
    </div>
  );
}

function TextField({
  label,
  value,
  placeholder,
  onChange,
  disabled=false,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </span>
      <input
        type="text"
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass()}
      />
    </label>
  );
}

function DateField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </span>
      <input
        type="date"
        value={value}
        min={min || undefined}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass()}
      />
    </label>
  );
}
