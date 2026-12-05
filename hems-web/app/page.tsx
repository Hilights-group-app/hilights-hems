"use client";

import { useEffect, useState } from "react";
import { getUserName } from "@/lib/authStore";
import NavigationFeedbackLink from "@/components/NavigationFeedbackLink";
import { Boxes, CalendarDays } from "lucide-react";

const homeActionClass = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-gray-200 border-t-[3px] border-t-[#c51b27] bg-white px-4 py-3 text-center text-sm font-medium text-gray-900 shadow-[0_3px_10px_rgba(197,27,39,0.12)] transition-all hover:bg-red-50 hover:shadow-[0_4px_14px_rgba(197,27,39,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c51b27] active:scale-[0.98]";

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    setName(getUserName());
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 p-3">
      <div className="mx-auto w-full rounded-xl border border-gray-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5">
        {/* Header */}
        <div className="min-w-0">
          <h1 className="text-sm font-semibold tracking-tight text-gray-900 sm:text-xl">
            Equipment Management System
          </h1>

          <p className="mt-1 text-xs text-gray-600 sm:text-sm">
            {mounted && name
              ? `Welcome, ${name}.`
              : "Welcome to the system dashboard."}
          </p>
        </div>

        {/* Main card */}
        <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
            <NavigationFeedbackLink
              href="/inventory"
              loadingLabel="Opening Inventory..."
              className={homeActionClass}
            >
              <span className="inline-flex items-center gap-2"><Boxes size={17} aria-hidden="true" />Inventory</span>
            </NavigationFeedbackLink>
            <NavigationFeedbackLink
              href="/events"
              loadingLabel="Opening Event Schedule..."
              className={homeActionClass}
            >
              <span className="inline-flex items-center gap-2"><CalendarDays size={17} aria-hidden="true" />Event Schedule</span>
            </NavigationFeedbackLink>
          </div>
        </div>
      </div>
    </div>
  );
}
