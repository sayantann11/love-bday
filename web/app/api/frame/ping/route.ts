import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { notifyAdmin } from "@/lib/telegram";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = ["thinking_of_you", "reaction"] as const;
type Kind = (typeof KINDS)[number];

export async function POST(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as { kind?: string; payload?: unknown };
  const kind = (body.kind ?? "thinking_of_you") as Kind;
  if (!KINDS.includes(kind)) return Response.json({ error: "bad kind" }, { status: 400 });

  const payload =
    body.payload && typeof body.payload === "object" && JSON.stringify(body.payload).length <= 2000
      ? body.payload
      : {};

  const { data, error } = await adminDb()
    .from("pings")
    .insert({ kind, payload: { ...payload, device_id: device.id } })
    .select("id, created_at")
    .single();
  if (error) throw error;

  const name = (await getSettings().catch(() => null))?.display_name ?? "She";
  const text = kind === "thinking_of_you" ? `💗 ${name} is thinking of you` : `💗 ${name} reacted to your message`;
  const { sent } = await notifyAdmin(text);

  return Response.json({ ok: true, id: data.id, created_at: data.created_at, telegram_sent: sent });
}
