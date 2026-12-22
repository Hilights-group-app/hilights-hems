
import { storeAvatarPhoto } from "@/lib/storeAvatarPhoto";
import { NextResponse } from "next/server";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

import { validateUserAssignment, type UserRole } from "@/lib/userRoles";
type Department = "" | "lighting" | "video" | "rigging";

async function requireAdmin() {
  const supabase = await createServerSupabase();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Unauthorized", status: 401 as const };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || profile.role !== "admin") {
    return { error: "Forbidden", status: 403 as const };
  }

  return { userId: user.id };
}

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, role, branch_id, department, avatar_url, created_at")
      .order("created_at", { ascending: false })
      .limit(100);

    if (profilesError) {
      return NextResponse.json(
        { error: profilesError.message || "Failed to load profiles." },
        { status: 500 }
      );
    }

    const users = (profiles ?? []).map((p: any) => ({
      id: p.id,
      email: "",
      created_at: p.created_at ?? "",
      full_name: p.full_name ?? "",
      role: (p.role ?? "viewer") as UserRole,
      branch_id: p.branch_id ?? null,
      department: (p.department ?? "") as Department | "",
      avatar_url: p.avatar_url ?? "",
    }));

    return NextResponse.json({ users });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load users." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  try {
    const body = await req.json();

    const id = String(body?.id ?? "");
    const full_name = String(body?.full_name ?? "").trim();
    const role = String(body?.role ?? "") as UserRole;
    const departmentRaw = String(body?.department ?? "") as Department;
    let avatar_url = String(body?.avatar_url ?? "").trim();

    if (!id) {
      return NextResponse.json({ error: "Missing user id." }, { status: 400 });
    }

    if (!full_name) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }

    let assignment;
    try { assignment = validateUserAssignment(role, body?.branch_id); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid role or branch." }, { status: 400 }); }

    avatar_url = await storeAvatarPhoto(avatar_url);

    const department =
      role === "head" && ["lighting", "video", "rigging"].includes(departmentRaw)
        ? departmentRaw
        : "";

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        full_name,
        role,
        branch_id: assignment.branch_id,
        department: department || null,
        avatar_url: avatar_url || null,
      })
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, avatar_url });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to update user." },
      { status: 500 }
    );
  }
}
