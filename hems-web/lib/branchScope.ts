export type WorkspaceBranch = "dubai" | "ksa";
export const BRANCH_STORAGE_KEY = "hems:inventory-branch:v1";

export function workspaceBranch(): WorkspaceBranch {
  if (typeof window === "undefined") return "dubai";
  try {
    const saved = window.localStorage.getItem(BRANCH_STORAGE_KEY);
    if (saved === "ksa" || saved === "dubai") return saved;
  } catch {}
  return typeof document !== "undefined" && /(?:^|;\s*)hems_branch=ksa(?:;|$)/.test(document.cookie) ? "ksa" : "dubai";
}

/** Capture the branch when the client is created, including in-flight writes. */
export function branchFetch(branch: WorkspaceBranch, delegate: typeof fetch): typeof fetch {
  return (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (!url.pathname.startsWith("/rest/v1/")) return delegate(input, init);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
    headers.set("x-hems-branch", branch);
    return delegate(input, { ...init, headers });
  };
}

export function branchHome(pathname: string) {
  if (pathname === "/events") return "/events";
  if (pathname === "/inventory" || pathname === "/" || pathname.startsWith("/settings")) return pathname;
  // A detail UUID belongs to one branch; do not reopen it in the other branch.
  if (pathname.startsWith("/inventory/") && !pathname.startsWith("/inventory/lists/") && pathname.split("/").filter(Boolean).length === 3) return pathname;
  return "/inventory";
}
