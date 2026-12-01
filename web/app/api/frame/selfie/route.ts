import { randomUUID } from "node:crypto";
import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { bucket } from "@/lib/storage";
import { processImage } from "@/lib/media";
import { getSettings } from "@/lib/settings";
import { notifyAdminPhoto } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 3_000_000;

/** A selfie she took on the frame: stored privately and forwarded to your Telegram. */
export async function POST(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();
  const body = (await request.json().catch(() => ({}))) as { image?: string };
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.image ?? "");
  if (!match) return Response.json({ error: "bad image" }, { status: 400 });
  const raw = Buffer.from(match[2], "base64");
  if (raw.length > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413 });

  let img;
  try {
    img = await processImage(raw, { maxWidth: 1080, maxHeight: 1440 });
  } catch {
    return Response.json({ error: "bad image" }, { status: 400 });
  }
  const path = `selfies/${randomUUID()}.jpg`;
  const up = await bucket().upload(path, img.full, { contentType: "image/jpeg", upsert: false });
  if (up.error) throw new Error(up.error.message);
  const { error } = await adminDb().from("selfies").insert({ image_path: path });
  if (error) throw error;

  const name = (await getSettings().catch(() => null))?.display_name ?? "She";
  const { sent } = await notifyAdminPhoto(img.full, `📸 ${name} sent you a selfie from the frame ❤`);
  return Response.json({ ok: true, sent });
}
