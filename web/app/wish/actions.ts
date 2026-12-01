"use server";

import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";
import { bucket, createUploadTarget } from "@/lib/storage";
import { processImage } from "@/lib/media";
import { checkWishCode, WISH_AUDIO, WISH_LIMIT } from "@/lib/wishes";
import { notifyAdmin, notifyAdminPhoto } from "@/lib/telegram";

const AUDIO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};
const INCOMING = /^incoming\/[0-9a-f-]{36}$/;

export type WishResult = { ok: true } | { ok: false; error: string };

/** A one-time upload URL for a guest's photo or voice note (only with a valid share code). */
export async function startWishUpload(code: string, kind: "photo" | "audio", contentType: string) {
  const gate = await checkWishCode(code);
  if (!gate.ok) throw new Error("This link isn't open any more.");
  if (kind === "photo") {
    if (!contentType.startsWith("image/")) throw new Error("Please choose a photo.");
    return createUploadTarget(`incoming/${randomUUID()}`);
  }
  const ext = AUDIO_EXT[contentType.split(";")[0]];
  if (!ext) throw new Error("That audio format isn't supported.");
  return createUploadTarget(`wishes/audio/${randomUUID()}.${ext}`);
}

export async function submitWish(
  code: string,
  input: { name: string; body: string; photoPath?: string | null; audioPath?: string | null; website?: string },
): Promise<WishResult> {
  const gate = await checkWishCode(code);
  if (!gate.ok) return { ok: false, error: "This link isn't open any more." };
  if (input.website) return { ok: true }; // honeypot: bots fill every field

  const name = String(input.name ?? "").trim().slice(0, 60);
  const body = String(input.body ?? "").trim().slice(0, 1500);
  if (!name) return { ok: false, error: "Please add your name." };
  if (!body && !input.photoPath && !input.audioPath) return { ok: false, error: "Write a message, or add a photo or voice note." };

  const db = adminDb();
  const { count } = await db.from("wishes").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= WISH_LIMIT) return { ok: false, error: "The wishes wall is full. Thank you ❤" };

  const files = bucket();
  let imagePath: string | null = null;
  let photo: Buffer | null = null;
  if (input.photoPath) {
    if (!INCOMING.test(input.photoPath)) return { ok: false, error: "Upload failed, please try again." };
    try {
      const { data: blob, error } = await files.download(input.photoPath);
      if (error || !blob) return { ok: false, error: "Upload failed, please try again." };
      const img = await processImage(Buffer.from(await blob.arrayBuffer()), { maxWidth: 1080, maxHeight: 1920 });
      imagePath = `wishes/${randomUUID()}.jpg`;
      const up = await files.upload(imagePath, img.full, { contentType: "image/jpeg", upsert: false });
      if (up.error) return { ok: false, error: "Couldn't save the photo, please try again." };
      photo = img.full;
    } catch {
      return { ok: false, error: "Couldn't read that photo. Try a JPEG or PNG." };
    } finally {
      await files.remove([input.photoPath]);
    }
  }

  let audioPath: string | null = null;
  if (input.audioPath) {
    if (!WISH_AUDIO.test(input.audioPath)) return { ok: false, error: "Upload failed, please try again." };
    const { error } = await files.createSignedUrl(input.audioPath, 60);
    if (!error) audioPath = input.audioPath;
  }

  const { error } = await db.from("wishes").insert({ name, body, image_path: imagePath, audio_path: audioPath });
  if (error) return { ok: false, error: "Couldn't save your wish, please try again." };

  const text = `💌 New birthday wish from ${name}${audioPath ? " (with a voice note)" : ""}${body ? `\n\n${body}` : ""}`;
  if (photo) await notifyAdminPhoto(photo, text.slice(0, 1000));
  else await notifyAdmin(text);
  return { ok: true };
}
