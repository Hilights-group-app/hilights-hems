import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { effectiveUserRole } from "@/lib/userRoles";

/** Check the fresh account assignment before any paid search or privileged upload. */
export async function requireInventoryPhotoEditor(): Promise<{ error: string; status: number } | { userId: string; branch: "dubai" | "ksa" }> {
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return { error: "Sign in to use inventory photos.", status: 401 };
  const { data: profile, error: profileError } = await client.from("profiles")
    .select("role,branch_id").eq("id", user.id).maybeSingle();
  if (profileError) return { error: "Photo permissions could not be checked. Retry later.", status: 503 };
  const branch = (await cookies()).get("hems_branch")?.value === "ksa" ? "ksa" : "dubai";
  const role = effectiveUserRole(profile?.role, profile?.branch_id, branch);
  if (role !== "admin" && role !== "technical_director")
    return { error: "Your role cannot manage inventory photos in this branch.", status: 403 };
  return { userId: user.id, branch };
}
