import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { effectiveUserRole } from "@/lib/userRoles";
import { AssistantError } from "@/lib/server/assistantInventory";
import { canAssistantCalendar, canAssistantDraft, executeAssistantIntent, readAssistantIntent, type AssistantContext } from "@/lib/server/assistantActions";
import { runAssistant, validateAssistantMessages } from "@/lib/server/assistantOpenAI";

export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "no-store, private", Vary: "Cookie" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
async function context(signal: AbortSignal): Promise<AssistantContext> {
  const client = await createClient(), jar = await cookies();
  const branch = jar.get("hems_branch")?.value === "ksa" ? "ksa" : "dubai";
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) throw new AssistantError("Sign in to use the assistant.", 401);
  const profile = await client.from("profiles").select("role,branch_id,department").eq("id", user.id).abortSignal(signal).maybeSingle();
  const role = !profile.error && profile.data && effectiveUserRole(profile.data.role, profile.data.branch_id, branch);
  if (!role) throw new AssistantError("Your HEMS profile is unavailable.", 403);
  const department = String(profile.data?.department || "").trim().toLowerCase();
  return { client, userId: user.id, branch, role, department: ["video", "lighting", "rigging"].includes(department) ? department : null, signal };
}
function failure(error: unknown) {
  return error instanceof AssistantError ? reply({ error: error.message }, error.status)
    : reply({ error: "The assistant could not complete this request. Retry; for a pending preview use the same Create button." }, 503);
}
export async function GET(req: Request) {
  try {
    const ctx = await context(AbortSignal.any([req.signal, AbortSignal.timeout(15000)]));
    return reply({ enabled: Boolean(process.env.OPENAI_API_KEY?.trim()), branch: ctx.branch, canCalendar: canAssistantCalendar(ctx.role), canDraft: canAssistantDraft(ctx.role) });
  } catch (error) { return failure(error); }
}
export async function POST(req: Request) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin) throw new AssistantError("Open the assistant from HEMS.", 403);
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new AssistantError("Send a JSON request.", 415);
    if (Number(req.headers.get("content-length")) > 256000) throw new AssistantError("The request is too large.", 413);
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > 256000) throw new AssistantError("The request is too large.", 413);
    let body;
    try { body = JSON.parse(raw); } catch { throw new AssistantError("Invalid request."); }
    const ctx = await context(AbortSignal.any([req.signal, AbortSignal.timeout(55000)]));
    if (!body || body.branch !== ctx.branch) throw new AssistantError("The branch changed. Reopen the assistant.", 409);
    const secret = process.env.OPENAI_API_KEY?.trim();
    if (!secret) throw new AssistantError("The assistant is not enabled yet. Ask your Admin to complete its setup.", 503);
    if (body.action === "confirm") {
      const intent = readAssistantIntent(body.token, ctx, secret);
      return reply({ saved: await executeAssistantIntent(ctx, intent) });
    }
    if (body.action !== "chat") throw new AssistantError("Unknown assistant request.");
    const messages = validateAssistantMessages(body.messages);
    const quota = await ctx.client.rpc("hems_assistant_take_quota").abortSignal(ctx.signal);
    if (quota.error) throw new AssistantError(quota.error.code === "54000" ? "Assistant limit reached: up to 10 questions per day, shared across UAE and KSA. Your daily allowance resets at 00:00 UTC."
      : "Assistant setup is incomplete. Ask your Admin to finish the database setup.", quota.error.code === "54000" ? 429 : 503);
    // A separate read client preserves RLS and never changes the write workspace.
    const peerClient = await createClient(ctx.branch === "ksa" ? "dubai" : "ksa");
    return reply(await runAssistant(ctx, messages, secret, peerClient));
  } catch (error) { return failure(error); }
}
