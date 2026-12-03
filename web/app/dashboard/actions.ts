"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { bucket, createUploadTarget } from "@/lib/storage";
import { addPhoto } from "@/lib/photos";
import { notifyAdmin, telegramConfigured, tg, webhookSecret } from "@/lib/telegram";
import { istLocalToDate } from "@/lib/time";
import { geocodeCity } from "@/lib/weather";
import { getSettings, type Features } from "@/lib/settings";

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
const VIDEO_EXT: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };

export async function startUpload(kind: "photo" | "audio" | "video", contentType: string) {
  await requireAdmin();
  if (kind === "video") {
    const ext = VIDEO_EXT[contentType.split(";")[0]];
    if (!ext) throw new Error("Please choose an MP4 video.");
    return createUploadTarget(`videos/${randomUUID()}.${ext}`);
  }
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

/** Step 2 for videos: the browser uploaded the clip and a poster frame; turn the poster into the slide image. */
export async function finishVideoUpload(input: {
  videoPath: string;
  posterPath: string;
  duration: number;
  caption?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin();
  if (!/^videos\/[0-9a-f-]{36}\.(mp4|webm|mov)$/.test(input.videoPath)) return { ok: false, error: "Bad video path." };
  if (!/^incoming\/[0-9a-f-]{36}$/.test(input.posterPath)) return { ok: false, error: "Bad poster path." };
  const files = bucket();
  try {
    const { data: blob, error } = await files.download(input.posterPath);
    if (error || !blob) return { ok: false, error: `Upload not found: ${error?.message}` };
    const res = await addPhoto(Buffer.from(await blob.arrayBuffer()), input.caption ?? null, {
      videoPath: input.videoPath,
      duration: Math.max(0, Math.min(600, Number(input.duration) || 0)),
    });
    if (!res.ok) {
      await files.remove([input.videoPath]);
      return res;
    }
    revalidatePath("/dashboard/photos");
    return { ok: true };
  } finally {
    await files.remove([input.posterPath]);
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
  const { data: photo } = await db.from("photos").select("storage_path, thumb_path, video_path").eq("id", id).maybeSingle();
  if (!photo) return;
  const { error } = await db.from("photos").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await bucket().remove([photo.storage_path, photo.thumb_path, ...(photo.video_path ? [photo.video_path] : [])]);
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

const FEATURE_DEFAULTS: Record<keyof Features, true> = {
  birthday_mode: true, night_mode: true, thinking_of_you: true, countdown: true,
  surprise: true, gift: true, letters: true, morning_note: true, on_this_day: true,
  weather: true, song: true, hugs: true, reactions: true,
  quiz: true, game: true, scratch: true, timeline: true, question: true,
  wishes: true, advent: true, selfie: true, bedtime: true, videos: true, drone: true,
};

export async function saveSettings(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  await requireAdmin();
  const int = (k: string) => Number.parseInt(String(form.get(k) ?? ""), 10);
  const countdownLabel = text(form, "countdown_label");
  const countdownDate = text(form, "countdown_date");
  if (!!countdownLabel !== !!countdownDate) return { error: "Countdown needs both a label and a date (or neither)." };

  const current = await getSettings();
  const featureKeys = Object.keys(FEATURE_DEFAULTS) as (keyof Features)[];
  const features = Object.fromEntries(featureKeys.map((k) => [k, form.get(`f_${k}`) === "on"])) as Features;

  // Weather: look the city up once when it changes.
  const city = text(form, "weather_city");
  let weather = { weather_city: current.weather_city, weather_lat: current.weather_lat, weather_lon: current.weather_lon };
  if (!city) weather = { weather_city: null, weather_lat: null, weather_lon: null };
  else if (city !== current.weather_city || current.weather_lat == null) {
    const hit = await geocodeCity(city).catch(() => null);
    if (!hit) return { error: `Couldn't find “${city}” for the weather. Try a bigger nearby city.` };
    weather = { weather_city: city, weather_lat: hit.lat, weather_lon: hit.lon };
  }

  // Our song: a new upload replaces the old file; "remove" clears it.
  const songUpload = text(form, "song_path");
  if (songUpload && !/^audio\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/.test(songUpload)) return { error: "Bad song upload." };
  const removeSong = form.get("song_remove") === "1";
  const songPath = removeSong ? null : (songUpload ?? current.song_path);
  const songMode = String(form.get("song_mode"));

  const update = {
    display_name: text(form, "display_name") ?? "Ishu",
    sender_name: text(form, "sender_name") ?? "Sayantan",
    birthday_date: text(form, "birthday_date"),
    countdown_label: countdownLabel,
    countdown_date: countdownDate,
    slideshow_seconds: int("slideshow_seconds"),
    night_start: text(form, "night_start"),
    night_end: text(form, "night_end"),
    orientation: form.get("orientation") === "landscape" ? "landscape" : "portrait",
    image_max_width: int("image_max_width"),
    image_max_height: int("image_max_height"),
    features,
    ...weather,
    song_path: songPath,
    song_title: text(form, "song_title"),
    song_mode: songMode === "off" || songMode === "daily" ? songMode : "birthday",
    song_time: text(form, "song_time") ?? "20:00",
    quiz_reward: text(form, "quiz_reward"),
    updated_at: new Date().toISOString(),
  };
  if (!update.birthday_date) return { error: "Birthday date is required." };

  const { error } = await adminDb().from("settings").update(update).eq("id", 1);
  if (error) return { error: error.message };
  if (current.song_path && current.song_path !== songPath) await bucket().remove([current.song_path]);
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
        { command: "hug", description: "Hearts rain on her screen now" },
        { command: "kiss", description: "Send a kiss to the frame" },
        { command: "miss", description: "Tell her you miss her" },
        { command: "note", description: "Add a good-morning note" },
        { command: "reason", description: "Add a birthday reason" },
        { command: "letter", description: "Title | text: an Open-when letter" },
        { command: "quiz", description: "Question | right | wrong | wrong" },
        { command: "ask", description: "A daily question for her" },
        { command: "secret", description: "A note hidden in the hearts game" },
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
