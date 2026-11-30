import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { notifyAdmin } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();

  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "bad id" }, { status: 400 });

  const db = adminDb();
  const now = new Date().toISOString();

  // Only the first open counts; scheduled messages can't be opened early.
  const { data, error } = await db
    .from("messages")
    .update({ opened_at: now })
    .eq("id", id)
    .is("opened_at", null)
    .lte("send_at", now)
    .select("id, opened_at, body")
    .maybeSingle();
  if (error) throw error;
  if (data) {
    const name = (await getSettings().catch(() => null))?.display_name ?? "She";
    const preview = data.body ? `“${data.body.length > 50 ? `${data.body.slice(0, 50)}…` : data.body}”` : "your voice note";
    await notifyAdmin(`💌 ${name} just opened ${preview}`);
    return Response.json({ ok: true, opened_at: data.opened_at });
  }

  const { data: existing } = await db.from("messages").select("opened_at, send_at").eq("id", id).maybeSingle();
  if (!existing || existing.send_at > now) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ ok: true, opened_at: existing.opened_at, already: true });
}
