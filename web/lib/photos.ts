import "server-only";
import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";
import { bucket } from "@/lib/storage";
import { processImage } from "@/lib/media";
import { getSettings } from "@/lib/settings";

export type AddPhotoResult = { ok: true; id: string } | { ok: false; error: string };

/** Shared by the dashboard and Telegram: sharp pipeline → storage → photos row. */
export async function addPhoto(
  original: Buffer,
  caption: string | null = null,
  video?: { videoPath: string; duration: number },
): Promise<AddPhotoResult> {
  const settings = await getSettings();
  let img;
  try {
    img = await processImage(original, { maxWidth: settings.image_max_width, maxHeight: settings.image_max_height });
  } catch {
    return { ok: false, error: "Couldn't read that image (HEIC isn't supported, export it as JPEG)." };
  }

  const db = adminDb();
  const { data: dup } = await db.from("photos").select("id").eq("sha256", img.sha256).maybeSingle();
  if (dup && !video) return { ok: false, error: "That photo is already on the frame." };

  const id = randomUUID();
  const storagePath = `photos/${id}.jpg`;
  const thumbPath = `thumbs/${id}.jpg`;
  const files = bucket();
  const opts = { contentType: "image/jpeg", upsert: false };
  const [a, b] = await Promise.all([files.upload(storagePath, img.full, opts), files.upload(thumbPath, img.thumb, opts)]);
  if (a.error || b.error) return { ok: false, error: `Storage error: ${(a.error ?? b.error)!.message}` };

  const { data: last } = await db
    .from("photos")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await db.from("photos").insert({
    id,
    storage_path: storagePath,
    thumb_path: thumbPath,
    width: img.width,
    height: img.height,
    // A video's poster can match another frame of the same clip; keep the hash unique per row.
    sha256: video ? `${img.sha256}:${id}` : img.sha256,
    ...(video ? { media_type: "video", video_path: video.videoPath, duration_s: video.duration } : {}),
    caption: caption?.slice(0, 300) || null,
    sort_order: (last?.sort_order ?? 0) + 10,
  });
  if (error) {
    await files.remove([storagePath, thumbPath]);
    return { ok: false, error: error.message };
  }
  return { ok: true, id };
}
