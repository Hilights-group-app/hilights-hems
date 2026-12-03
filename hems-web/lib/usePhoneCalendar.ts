"use client";

import { useSyncExternalStore } from "react";

// Keep the dense timeline phone-only, including a phone rotated to landscape.
const PHONE_QUERY = "(max-width: 767px), (max-height: 767px) and (pointer: coarse)";
function subscribe(callback:()=>void) {
  const query=window.matchMedia(PHONE_QUERY);
  query.addEventListener("change",callback);
  return ()=>query.removeEventListener("change",callback);
}
function snapshot(){return typeof window!=="undefined"&&window.matchMedia(PHONE_QUERY).matches;}
export function usePhoneCalendar(){return useSyncExternalStore(subscribe,snapshot,()=>false);}
