"use client";

import { useSyncExternalStore } from "react";

export type InventoryBranch = "dubai" | "ksa";
export const INVENTORY_BRANCH_KEY = "hems:inventory-branch:v1";
export const INVENTORY_BRANCH_EVENT = "hems:inventory-branch-change";
let fallback: InventoryBranch = "dubai";

export function readInventoryBranch(): InventoryBranch {
  if (typeof window === "undefined") return "dubai";
  try {
    const value = window.localStorage.getItem(INVENTORY_BRANCH_KEY);
    if (value === "ksa" || value === "dubai") return value;
    return typeof document !== "undefined" && /(?:^|;\s*)hems_branch=ksa(?:;|$)/.test(document.cookie) ? "ksa" : fallback;
  } catch {
    return typeof document !== "undefined" && /(?:^|;\s*)hems_branch=ksa(?:;|$)/.test(document.cookie) ? "ksa" : fallback;
  }
}

export function setInventoryBranch(branch: InventoryBranch) {
  fallback = branch;
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(INVENTORY_BRANCH_KEY, branch); } catch {}
  document.cookie = `hems_branch=${branch}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
  window.dispatchEvent(new Event(INVENTORY_BRANCH_EVENT));
}

/** Reload atomically: component caches, auth client headers and offline DB change together. */
export function switchWorkspaceBranch(branch: InventoryBranch, href: string) {
  setInventoryBranch(branch);
  try { window.sessionStorage.clear(); } catch {}
  window.location.assign(href);
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === INVENTORY_BRANCH_KEY || event.key === null) {
      fallback = "dubai";
      listener();
    }
  };
  window.addEventListener(INVENTORY_BRANCH_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(INVENTORY_BRANCH_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

// A null server snapshot keeps persisted KSA selection from briefly mounting
// Dubai editors before hydration. This is a view preference, not an auth role.
const serverSnapshot = () => null;
export function useInventoryBranch(): InventoryBranch | null {
  return useSyncExternalStore(subscribe, readInventoryBranch, serverSnapshot);
}

export function isInventoryCatalogPath(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  return parts[0] === "inventory" &&
    (parts.length === 1 || !["lists", "missing", "ksa"].includes(parts[1]));
}
