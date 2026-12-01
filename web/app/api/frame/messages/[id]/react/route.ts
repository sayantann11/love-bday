import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { notifyAdmin } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REACTIONS = ["❤️", "😘", "😂", "🥺", "🤗", "😍"];

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "bad id" }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as { emoji?: string };
  const emoji = body.emoji ?? "";
  if (!REACTIONS.includes(emoji)) return Response.json({ error: "bad emoji" }, { status: 400 });

  const { data, error } = await adminDb()
    .from("messages")
    .update({ reaction: emoji, reacted_at: new Date().toISOString() })
    .eq("id", id)
    .select("body")
    .maybeSingle();
  if (error) throw error;
  if (!data) return Response.json({ error: "not found" }, { status: 404 });

  const name = (await getSettings().catch(() => null))?.display_name ?? "She";
  const preview = data.body ? `“${data.body.length > 40 ? `${data.body.slice(0, 40)}…` : data.body}”` : "your voice note";
  await notifyAdmin(`${emoji} ${name} reacted to ${preview}`);
  return Response.json({ ok: true });
}
