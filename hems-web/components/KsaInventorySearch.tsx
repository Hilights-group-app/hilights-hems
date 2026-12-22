"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";

export default function KsaInventorySearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  return <form data-hems-search role="search" aria-label="Search KSA inventory" className="relative min-w-0 flex-1 hems-wide:mx-2 hems-wide:max-w-md lg:max-w-xl"
    onSubmit={event => {
      event.preventDefault();
      router.push(`/inventory/ksa${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ""}`);
    }}>
    <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
    <input type="search" value={query} onChange={event => setQuery(event.target.value)}
      placeholder="Search KSA..." aria-label="Search KSA equipment" enterKeyHint="search"
      className="h-8 w-full rounded-full border border-gray-200 bg-gray-50 pl-8 pr-8 text-[11px] text-gray-900 outline-none focus:border-gray-400 hems-wide:text-xs" />
    <button type="submit" aria-label="Search KSA" className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-gray-600 hover:bg-gray-100"><Search size={13} /></button>
  </form>;
}
