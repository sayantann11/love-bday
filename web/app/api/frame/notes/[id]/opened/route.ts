import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { todayIst } from "@/lib/notes";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { notifyAdmin } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** She opened a letter, unwrapped the gift, scratched a card or unlocked a secret. First time only. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "bad id" }, { status: 400 });

  const { data, error } = await adminDb()
    .from("notes")
    .update({ opened_at: new Date().toISOString() })
    .eq("id", id)
    .in("kind", ["letter", "gift", "scratch", "secret", "advent"])
    .is("opened_at", null)
    // Birthday-week doors only open on (or after) their day.
    .or(`shown_on.is.null,shown_on.lte.${todayIst()}`)
    .select("kind, title, body")
    .maybeSingle();
  if (error) throw error;
  if (!data) return Response.json({ ok: true, already: true });

  const name = (await getSettings().catch(() => null))?.display_name ?? "She";
  const what =
    data.kind === "gift"
      ? `🎁 ${name} just unwrapped your gift!`
      : data.kind === "letter"
        ? `💌 ${name} opened your letter “${data.title ?? "Open when…"}”`
        : data.kind === "advent"
          ? `🚪 ${name} opened today's birthday-week door${data.title ? ` “${data.title}”` : ""}`
          : data.kind === "scratch"
          ? `🪙 ${name} scratched a card${data.title ? ` “${data.title}”` : ""}`
            : `🔓 ${name} unlocked a secret note in the hearts game`;
  await notifyAdmin(what);
  return Response.json({ ok: true });
}
