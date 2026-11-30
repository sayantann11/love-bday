"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { bucket, createUploadTarget } from "@/lib/storage";
import { addPhoto } from "@/lib/photos";
import { notifyAdmin, telegramConfigured, tg, webhookSecret } from "@/lib/telegram";
import { istLocalToDate } from "@/lib/time";

const AUDIO_EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

function text(form: FormData, key: string): string | null {
  const v = String(form.get(key) ?? "").trim();
  return v === "" ? null : v;
}

// ---------------------------------------------------------------- uploads ---

/** Step 1 of an upload: the browser gets a one-time URL and PUTs the file straight to storage. */
export async function startUpload(kind: "photo" | "audio", contentType: string) {
  await requireAdmin();
  if (kind === "photo") {
    if (!contentType.startsWith("image/")) throw new Error("Please choose an image file.");
    return createUploadTarget(`incoming/${randomUUID()}`);
  }
  const ext = AUDIO_EXT[contentType.split(";")[0]];
  if (!ext) throw new Error(`Unsupported audio type: ${contentType || "unknown"}`);
  return createUploadTarget(`audio/${randomUUID()}.${ext}`);
}

// ----------------------------------------------------------------- photos ---

/** Step 2 for photos: run the sharp pipeline on the uploaded original, then delete it. */
export async function finishPhotoUpload(incomingPath: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin();
  if (!/^incoming\/[0-9a-f-]{36}$/.test(incomingPath)) return { ok: false, error: "Bad upload path." };

  const files = bucket();
  try {
    const { data: blob, error } = await files.download(incomingPath);
    if (error || !blob) return { ok: false, error: `Upload not found: ${error?.message}` };
    const res = await addPhoto(Buffer.from(await blob.arrayBuffer()));
    if (!res.ok) return res;
    revalidatePath("/dashboard/photos");
    return { ok: true };
  } finally {
    await files.remove([incomingPath]);
  }
}

export async function updatePhoto(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const { error } = await adminDb()
    .from("photos")
    .update({ caption: text(form, "caption"), memory_date: text(form, "memory_date") })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/photos");
}

export async function togglePhoto(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const active = form.get("active") === "true";
  const { error } = await adminDb().from("photos").update({ active: !active }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/photos");
}

/** Swap sort_order with the neighbour above/below. */
export async function movePhoto(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const dir = form.get("dir") === "up" ? "up" : "down";
  const db = adminDb();
  const { data: photos, error } = await db
    .from("photos")
    .select("id, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const i = photos.findIndex((p) => p.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= photos.length) return;

  // Renumber everything so ties from older rows can't make swaps no-ops.
  const order = photos.map((p) => p.id);
  [order[i], order[j]] = [order[j], order[i]];
  await Promise.all(order.map((pid, idx) => db.from("photos").update({ sort_order: (idx + 1) * 10 }).eq("id", pid)));
  revalidatePath("/dashboard/photos");
}

export async function deletePhoto(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const db = adminDb();
  const { data: photo } = await db.from("photos").select("storage_path, thumb_path").eq("id", id).maybeSingle();
  if (!photo) return;
  const { error } = await db.from("photos").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await bucket().remove([photo.storage_path, photo.thumb_path]);
  revalidatePath("/dashboard/photos");
}

// --------------------------------------------------------------- messages ---

export type MessageState = { ok?: boolean; error?: string };

export async function createMessage(_prev: MessageState, form: FormData): Promise<MessageState> {
  await requireAdmin();
  const body = text(form, "body") ?? "";
  const audioPath = text(form, "audio_path");
  if (!body && !audioPath) return { error: "Write something or attach a voice note." };
  if (body.length > 4000) return { error: "That's a bit long for the frame (max 4000 characters)." };
  if (audioPath && !/^audio\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/.test(audioPath)) return { error: "Bad audio path." };

  let sendAt = new Date();
  if (form.get("when") === "schedule") {
    const local = text(form, "send_at");
    if (!local) return { error: "Pick a date and time (IST)." };
    try {
      sendAt = istLocalToDate(local);
    } catch {
      return { error: "That date/time doesn't look right." };
    }
  }

  const { error } = await adminDb()
    .from("messages")
    .insert({ body, audio_path: audioPath, send_at: sendAt.toISOString(), source: "dashboard" });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/messages");
  return { ok: true };
}

export async function deleteMessage(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const db = adminDb();
  const { data: msg } = await db.from("messages").select("audio_path, image_path").eq("id", id).maybeSingle();
  if (!msg) return;
  const { error } = await db.from("messages").delete().eq("id", id);
  if (error) throw new Error(error.message);
  const paths = [msg.audio_path, msg.image_path].filter((p): p is string => !!p);
  if (paths.length) await bucket().remove(paths);
  revalidatePath("/dashboard/messages");
}

// --------------------------------------------------------------- settings ---

export type SettingsState = { ok?: boolean; error?: string };

export async function saveSettings(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  await requireAdmin();
  const int = (k: string) => Number.parseInt(String(form.get(k) ?? ""), 10);
  const countdownLabel = text(form, "countdown_label");
  const countdownDate = text(form, "countdown_date");
  if (!!countdownLabel !== !!countdownDate) return { error: "Countdown needs both a label and a date (or neither)." };

  const update = {
    display_name: text(form, "display_name") ?? "Ishu",
    birthday_date: text(form, "birthday_date"),
    countdown_label: countdownLabel,
    countdown_date: countdownDate,
    slideshow_seconds: int("slideshow_seconds"),
    night_start: text(form, "night_start"),
    night_end: text(form, "night_end"),
    orientation: form.get("orientation") === "landscape" ? "landscape" : "portrait",
    image_max_width: int("image_max_width"),
    image_max_height: int("image_max_height"),
    features: {
      birthday_mode: form.get("f_birthday_mode") === "on",
      night_mode: form.get("f_night_mode") === "on",
      thinking_of_you: form.get("f_thinking_of_you") === "on",
      countdown: form.get("f_countdown") === "on",
    },
    updated_at: new Date().toISOString(),
  };
  if (!update.birthday_date) return { error: "Birthday date is required." };

  const { error } = await adminDb().from("settings").update(update).eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/settings");
  return { ok: true };
}

// --------------------------------------------------------------- telegram ---

export type TelegramState = { ok?: string; error?: string };

/** Points the bot's webhook at this site (re-run after changing domain or secret). */
export async function connectTelegram(_prev: TelegramState): Promise<TelegramState> {
  await requireAdmin();
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  const secret = webhookSecret();
  if (!telegramConfigured()) return { error: "TELEGRAM_BOT_TOKEN isn't set in Vercel yet." };
  if (!secret) return { error: "TELEGRAM_WEBHOOK_SECRET isn't set in Vercel yet." };
  if (!site?.startsWith("https://")) return { error: "NEXT_PUBLIC_SITE_URL must be the https:// site address." };
  try {
    await tg("setWebhook", {
      url: `${site}/api/telegram/webhook`,
      secret_token: secret,
      allowed_updates: ["message"],
      drop_pending_updates: true,
    });
    await tg("setMyCommands", {
      commands: [
        { command: "status", description: "Is the frame online? Was my message opened?" },
        { command: "schedule", description: "2026-12-16 00:00 text: send later (IST)" },
        { command: "countdown", description: "2026-12-24 label, or off" },
        { command: "help", description: "What I can do" },
      ],
    });
    const sent = (await notifyAdmin("❤ Connected! Send me a photo, text or voice note.")).sent;
    return {
      ok: sent
        ? "Connected. Check Telegram for a hello."
        : "Webhook set. Now message the bot: it will reply with your chat ID for TELEGRAM_ADMIN_CHAT_ID.",
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
