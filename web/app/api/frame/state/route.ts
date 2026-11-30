import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { signPaths } from "@/lib/storage";
import { nextBirthday } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGE_LIMIT = 20;

export async function GET(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();

  const db = adminDb();
  const now = new Date();

  const [settings, photosRes, messagesRes] = await Promise.all([
    getSettings(),
    db
      .from("photos")
      .select("id, storage_path, width, height, caption, memory_date, sha256")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    db
      .from("messages")
      .select("id, body, audio_path, image_path, send_at, opened_at")
      .lte("send_at", now.toISOString())
      .order("send_at", { ascending: false })
      .limit(MESSAGE_LIMIT),
  ]);
  if (photosRes.error) throw photosRes.error;
  if (messagesRes.error) throw messagesRes.error;

  const photos = photosRes.data;
  const messages = messagesRes.data;
  const urls = await signPaths([
    ...photos.map((p) => p.storage_path),
    ...messages.flatMap((m) => [m.audio_path, m.image_path]),
  ]);

  // Best-effort heartbeat; never fail the frame because of it.
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  await db
    .from("devices")
    .update({
      last_seen_at: now.toISOString(),
      app_version: request.headers.get("x-app-version"),
      ip: forwarded,
    })
    .eq("id", device.id)
    .then(({ error }) => error && console.error("heartbeat failed", error.message));

  return Response.json(
    {
      server_time: now.toISOString(),
      device: { id: device.id, name: device.name },
      settings,
      birthday: nextBirthday(settings.birthday_date, now),
      photos: photos.map((p) => ({
        id: p.id,
        url: urls.get(p.storage_path) ?? null,
        sha256: p.sha256,
        width: p.width,
        height: p.height,
        caption: p.caption,
        memory_date: p.memory_date,
      })),
      messages: messages.map((m) => ({
        id: m.id,
        body: m.body,
        send_at: m.send_at,
        opened_at: m.opened_at,
        audio_url: m.audio_path ? (urls.get(m.audio_path) ?? null) : null,
        image_url: m.image_path ? (urls.get(m.image_path) ?? null) : null,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
