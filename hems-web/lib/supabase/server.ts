import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient(branchOverride?: "dubai" | "ksa") {
  const cookieStore = await cookies();
  const branch = branchOverride ?? (cookieStore.get("hems_branch")?.value === "ksa" ? "ksa" : "dubai");

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { "x-hems-branch": branch } },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // ignore in server components if set is not allowed
          }
        },
      },
    }
  );
}
