"use client";

import { usePathname } from "next/navigation";
import { switchWorkspaceBranch, useInventoryBranch } from "@/lib/inventoryBranch";
import { branchHome } from "@/lib/branchScope";

export default function InventoryBranchSwitcher() {
  const saved = useInventoryBranch();
  const pathname = usePathname();
  const branch = pathname === "/inventory/ksa" ? "ksa" : saved || "dubai";

  const options = [
    { id: "dubai", name: "UAE (Dubai)", flag: "🇦🇪" },
    { id: "ksa", name: "KSA", flag: "🇸🇦" },
  ] as const;
  const selected = options.find(option => option.id === branch)!;

  return <label data-hems-inventory-branch
    className={`relative flex h-8 w-11 shrink-0 items-center justify-center gap-0.5 rounded-lg transition hover:bg-gray-100 focus-within:ring-2 focus-within:ring-blue-500 ${saved === null ? "opacity-50" : ""}`}>
    <span aria-hidden="true" className="text-[21px] leading-none">{selected.flag}</span>
    <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3 text-gray-500" fill="none">
      <path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <select aria-label="Branch" title={`Branch: ${selected.name}`} value={branch} disabled={saved === null}
      onChange={event => {
        const next = event.target.value;
        if ((next === "dubai" || next === "ksa") && next !== branch) switchWorkspaceBranch(next, branchHome(pathname));
      }}
      className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default">
      {options.map(option => <option key={option.id} value={option.id}>{option.flag} {option.name}</option>)}
    </select>
  </label>;
}
