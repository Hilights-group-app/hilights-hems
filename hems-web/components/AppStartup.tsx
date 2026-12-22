"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { AuthChangeEvent } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { createClient, readBrowserSession } from "@/lib/supabase/client";
import { clearAuthStore, setUserId, setUserRole, setUserName, setUserDepartment, setUserBranch } from "@/lib/authStore";
import { isOffline } from "@/lib/offline";
import { CATALOG_CHANGED_EVENT, readCatalog } from "@/lib/catalogStore";
import { ACTIVE_EQUIPMENT_LIST_KEY } from "@/lib/equipmentLists";
import { readWorkingDraft, readWorkspaceProfile, seedCatalogRoutes } from "@/lib/workspaceStartup";

export default function AppStartup({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/login";
  const client = useMemo(() => createClient(), []);
  const [readyScope, setReadyScope] = useState<boolean | null>(null);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let warmTimer: ReturnType<typeof setTimeout> | undefined;
    setReadyScope(null); setSlow(false);
    const timer = setTimeout(() => { if (!cancelled) setSlow(true); }, 8000);
    async function warmWorkspace(userId: string) {
      // Optional preparation must never hold the opening screen open.
      await Promise.all([
        (async () => {
          try {
            const catalog = await readCatalog();
            if (!cancelled) seedCatalogRoutes(catalog);
          } catch { /* The inventory page can load its own catalog. */ }
        })(),
        (async () => {
          try {
            const draftId = localStorage.getItem(ACTIVE_EQUIPMENT_LIST_KEY);
            if (draftId && !cancelled) {
              await readWorkingDraft(client, draftId, false, userId);
            }
          } catch { /* Draft controls can retry when their page is opened. */ }
        })(),
      ]);
    }
    async function prepare() {
      try {
        // Login has its own auth flow and must not wait for a session refresh.
        if (isLogin) { if (!cancelled) setReadyScope(true); return; }
        const { data: { session } } = await readBrowserSession();
        if (cancelled) return;
        if (!session) {
          // A cached app route can bypass middleware. Never expose that cached
          // inventory shell after an online sign-out. Offline users keep the
          // dedicated saved-workspace viewer instead.
          if (isOffline()) window.location.replace("/offline.html");
          else {
            clearAuthStore();
            window.location.replace("/login");
          }
          return;
        }
        setUserId(session.user.id);

        // A slow profile query must not hold the whole application behind the
        // startup screen. The cached profile already gives the shell enough
        // information to open; refresh it quietly once the app is visible.
        setReadyScope(false);
        clearTimeout(timer);
        // Give the visible page first access to Supabase. Optional catalog,
        // draft warming and route prefetching start once it settles.
        warmTimer = setTimeout(() => {
          if (cancelled) return;
          void warmWorkspace(session.user.id);
          router.prefetch("/inventory");
        }, 1400);

        void readWorkspaceProfile(client, session.user.id).then((profileResult) => {
          if (cancelled) return;
          const profile = profileResult.data;
          if (!profileResult.error && profile) {
            setUserRole(profile.role || "viewer");
            setUserBranch(profile.branch_id);
            setUserDepartment(profile.department || "");
            setUserName(profile.full_name || "");
          }
        }).catch(() => {
          // Keep the cached profile and let the normal app requests retry.
        });
      } catch {
        // Show the real page/auth state if preparation fails; don't trap users.
        if (!cancelled) setReadyScope(isLogin);
      } finally { clearTimeout(timer); }
    }
    async function updateRoutes() {
      const catalog = await readCatalog();
      if (!cancelled) seedCatalogRoutes(catalog);
    }
    window.addEventListener(CATALOG_CHANGED_EVENT, updateRoutes);
    void prepare();
    return () => {
      cancelled = true; clearTimeout(timer); clearTimeout(warmTimer);
      window.removeEventListener(CATALOG_CHANGED_EVENT, updateRoutes);
    };
  }, [isLogin, attempt, client, router]);

  useEffect(() => {
    if (isLogin) return;
    let alive = true;
    let lastVerifiedAt = Date.now();

    function goToLogin() {
      if (!alive || isOffline()) return;
      clearAuthStore();
      window.location.replace("/login");
    }

    const { data: { subscription } } = client.auth.onAuthStateChange((event: AuthChangeEvent) => {
      if (event === "SIGNED_OUT") queueMicrotask(goToLogin);
    });

    const verifyVisibleSession = () => {
      const now = Date.now();
      if (document.visibilityState !== "visible" || isOffline() || now - lastVerifiedAt < 15000) return;
      lastVerifiedAt = now;
      void readBrowserSession().then(({ data, error }) => {
        if (!error && !data.session) goToLogin();
      }).catch(() => {
        // A temporary connection failure is handled by offline mode, not logout.
      });
    };

    window.addEventListener("focus", verifyVisibleSession);
    document.addEventListener("visibilitychange", verifyVisibleSession);
    return () => {
      alive = false;
      subscription.unsubscribe();
      window.removeEventListener("focus", verifyVisibleSession);
      document.removeEventListener("visibilitychange", verifyVisibleSession);
    };
  }, [client, isLogin]);

  if (readyScope === isLogin) return <>{children}</>;
  return <div role="status" aria-live="polite" aria-label="Preparing your workspace" className="fixed inset-0 z-[20000] flex min-h-dvh flex-col items-center justify-center bg-white px-8 text-center">
    <img src="/logo-icon.png" alt="Hilights" width={64} height={64} fetchPriority="high" className="h-14 w-14 object-contain sm:h-16 sm:w-16" />
    <div className="mt-6 h-4 w-4 animate-spin rounded-full border-2 border-gray-200 border-t-red-600 motion-reduce:animate-none" />
    {slow ? <div className="mt-6 max-w-xs text-xs text-gray-500">
      <div className="mt-3 flex justify-center gap-3">
        <button type="button" onClick={() => setReadyScope(isLogin)} className="min-h-11 rounded-xl bg-gray-900 px-5 font-semibold text-white">Continue</button>
        <button type="button" onClick={() => setAttempt(value => value + 1)} className="min-h-11 rounded-xl border border-gray-200 px-5 font-semibold text-gray-700">Retry</button>
      </div>
    </div> : null}
  </div>;
}
