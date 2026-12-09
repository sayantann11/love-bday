"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { bucket } from "@/lib/storage";
import { processImage } from "@/lib/media";
import { todayIst, type NoteKind } from "@/lib/notes";
import { getSettings } from "@/lib/settings";
import { nextBirthday } from "@/lib/time";

export type FormState = { ok?: string; error?: string };

const INCOMING = /^incoming\/[0-9a-f-]{36}$/;
const AUDIO = /^audio\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/;

function text(form: FormData, key: string): string | null {
  const v = String(form.get(key) ?? "").trim();
  return v === "" ? null : v;
}

function refresh() {
  revalidatePath("/dashboard/birthday");
  revalidatePath("/dashboard/surprises");
}

/** Turns an uploaded original into a resized, metadata-free JPEG under notes/. */
async function storeImage(incomingPath: string | null): Promise<string | null> {
  if (!incomingPath) return null;
  if (!INCOMING.test(incomingPath)) throw new Error("Bad upload path.");
  const files = bucket();
  try {
    const { data: blob, error } = await files.download(incomingPath);
    if (error || !blob) throw new Error(`Upload not found: ${error?.message}`);
    const img = await processImage(Buffer.from(await blob.arrayBuffer()), { maxWidth: 1080, maxHeight: 1920 });
    const path = `notes/${randomUUID()}.jpg`;
    const up = await files.upload(path, img.full, { contentType: "image/jpeg", upsert: false });
    if (up.error) throw new Error(up.error.message);
    return path;
  } finally {
    await files.remove([incomingPath]);
  }
}

async function nextOrder(kind: NoteKind): Promise<number> {
  const { data } = await adminDb()
    .from("notes")
    .select("sort_order")
    .eq("kind", kind)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.sort_order ?? 0) + 10;
}

async function removeFiles(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (list.length) await bucket().remove(list);
}

// ----------------------------------------------------------- birthday ---

/** Replaces all birthday reasons with one per line. */
export async function saveReasons(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const lines = String(form.get("reasons") ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 100);
  const db = adminDb();
  const del = await db.from("notes").delete().eq("kind", "reason");
  if (del.error) return { error: del.error.message };
  if (lines.length) {
    const { error } = await db
      .from("notes")
      .insert(lines.map((body, i) => ({ kind: "reason", body: body.slice(0, 1000), sort_order: (i + 1) * 10 })));
    if (error) return { error: error.message };
  }
  refresh();
  return { ok: `Saved ${lines.length} reason${lines.length === 1 ? "" : "s"}.` };
}

export async function saveSurpriseAudio(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const path = text(form, "audio_path");
  const clear = form.get("clear") === "1";
  if (!clear && (!path || !AUDIO.test(path))) return { error: "Choose a voice note first." };
  const db = adminDb();
  const { data: old } = await db.from("settings").select("surprise_audio_path").eq("id", 1).single();
  const { error } = await db
    .from("settings")
    .update({ surprise_audio_path: clear ? null : path, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { error: error.message };
  if (old?.surprise_audio_path && old.surprise_audio_path !== path) await removeFiles([old.surprise_audio_path]);
  refresh();
  return { ok: clear ? "Removed." : "Saved. It plays at 6 AM on her birthday." };
}

export async function saveGift(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const title = text(form, "title") ?? "A little something for you";
  const body = text(form, "body") ?? "";
  if (!body && !text(form, "image")) return { error: "Write the gift message or add a photo." };
  try {
    const image = await storeImage(text(form, "image"));
    const db = adminDb();
    const { data: old } = await db.from("notes").select("id, image_path").eq("kind", "gift");
    const keepImage = !image && form.get("keep_image") === "1" ? (old?.at(-1)?.image_path ?? null) : null;
    const { error } = await db
      .from("notes")
      .insert({ kind: "gift", title: title.slice(0, 120), body: body.slice(0, 4000), image_path: image ?? keepImage });
    if (error) return { error: error.message };
    if (old?.length) {
      await db.from("notes").delete().in("id", old.map((o) => o.id));
      await removeFiles(old.map((o) => o.image_path).filter((p) => p !== keepImage));
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  refresh();
  return { ok: "Gift wrapped 🎁 It appears on her birthday." };
}

// ----------------------------------------------------------- surprises ---

/** Adds a letter, morning note(s), quiz question, scratch card, secret or daily question(s). */
export async function addNote(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const kind = String(form.get("kind")) as NoteKind;
  const title = text(form, "title");
  const body = text(form, "body") ?? "";
  const audio = text(form, "audio_path");
  if (audio && !AUDIO.test(audio)) return { error: "Bad audio path." };
  const db = adminDb();

  try {
    if (kind === "morning" || kind === "secret" || kind === "question") {
      // One per line, so a whole list can be pasted at once.
      const lines = body.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 200);
      if (!lines.length) return { error: "Write at least one line." };
      let order = await nextOrder(kind);
      const rows = lines.map((l) => {
        order += 10;
        return kind === "question"
          ? { kind, title: l.slice(0, 200), body: "", sort_order: order }
          : { kind, body: l.slice(0, 1000), sort_order: order };
      });
      const { error } = await db.from("notes").insert(rows);
      if (error) return { error: error.message };
      refresh();
      return { ok: `Added ${rows.length}.` };
    }

    if (kind === "quiz") {
      const options = String(form.get("options") ?? "")
        .split("\n")
        .map((o) => o.trim())
        .filter(Boolean)
        .slice(0, 4);
      if (!title || options.length < 2) return { error: "Write the question and at least two answers (right one first)." };
      const { error } = await db.from("notes").insert({
        kind,
        title: title.slice(0, 200),
        body: options[0].slice(0, 100),
        options: options.map((o) => o.slice(0, 100)),
        sort_order: await nextOrder(kind),
      });
      if (error) return { error: error.message };
      refresh();
      return { ok: "Question added." };
    }

    if (kind === "advent") {
      // One door per day: saving a day replaces what was behind that door.
      const date = text(form, "date");
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Missing the door's date." };
      const image = await storeImage(text(form, "image"));
      if (!body && !image && !audio) return { error: "Add some words, a photo or a voice note." };
      const { data: old } = await db.from("notes").select("id, image_path, audio_path").eq("kind", "advent").eq("shown_on", date);
      const { error } = await db.from("notes").insert({
        kind,
        title: title?.slice(0, 120) ?? null,
        body: body.slice(0, 4000),
        image_path: image,
        audio_path: audio,
        shown_on: date,
        sort_order: Number(date.replace(/-/g, "")),
      });
      if (error) return { error: error.message };
      if (old?.length) {
        await db.from("notes").delete().in("id", old.map((o) => o.id));
        await removeFiles(old.flatMap((o) => [o.image_path, o.audio_path]));
      }
      refresh();
      return { ok: "Door ready 🚪" };
    }

    if (kind === "bedtime") {
      if (!audio) return { error: "Choose a voice note first." };
      const { error } = await db.from("notes").insert({
        kind,
        title: title?.slice(0, 120) ?? null,
        body: "",
        audio_path: audio,
        sort_order: await nextOrder(kind),
      });
      if (error) return { error: error.message };
      refresh();
      return { ok: "Bedtime voice note added 🌙" };
    }

    if (kind === "letter" || kind === "scratch") {
      if (kind === "letter" && !title) return { error: "Give the letter a title, like “Open when you miss me”." };
      const image = await storeImage(text(form, "image"));
      if (!body && !image) return { error: "Add some words or a photo." };
      const { error } = await db.from("notes").insert({
        kind,
        title: title?.slice(0, 120) ?? null,
        body: body.slice(0, 4000),
        image_path: image,
        audio_path: audio,
        sort_order: await nextOrder(kind),
      });
      if (error) return { error: error.message };
      refresh();
      return { ok: kind === "letter" ? "Letter sealed 💌" : "Scratch card ready 🪙" };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  return { error: "Unknown type." };
}

export async function deleteNote(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const db = adminDb();
  const { data } = await db.from("notes").select("image_path, audio_path").eq("id", id).maybeSingle();
  if (!data) return;
  const { error } = await db.from("notes").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await removeFiles([data.image_path, data.audio_path]);
  refresh();
}

/** Seals a letter/gift/card again (or makes a used morning note/question available again). */
export async function resetNote(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  const db = adminDb();
  const { data } = await db.from("notes").select("kind").eq("id", id).maybeSingle();
  // An advent door keeps its date; everything else also becomes available again.
  const patch = data?.kind === "advent" ? { opened_at: null } : { opened_at: null, shown_on: null };
  const { error } = await db.from("notes").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  refresh();
}

// -------------------------------------------------------------- wishes ---

export async function setWishHidden(form: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("wishes").update({ hidden: form.get("hidden") === "1" }).eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/wishes");
}

export async function deleteWish(form: FormData) {
  await requireAdmin();
  const db = adminDb();
  const id = String(form.get("id"));
  const { data } = await db.from("wishes").select("image_path, audio_path").eq("id", id).maybeSingle();
  if (!data) return;
  const { error } = await db.from("wishes").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await removeFiles([data.image_path, data.audio_path]);
  revalidatePath("/dashboard/wishes");
}

/** Opens or closes the share link. */
export async function setWishesOpen(form: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("settings").update({ wishes_open: form.get("open") === "1" }).eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/wishes");
}

/** Makes a new share link; the old one stops working. */
export async function rotateWishCode() {
  await requireAdmin();
  const code = randomUUID().replace(/-/g, "").slice(0, 20);
  const { error } = await adminDb().from("settings").update({ wish_code: code }).eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/wishes");
}

// ----------------------------------------------------------- drone show ---

const DRONE_PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** The drone-show portrait: a small photo (prepared in the browser) and the name written in drones. */
export async function saveDrone(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const photo = text(form, "photo");
  const name = (text(form, "name") ?? "").toUpperCase().slice(0, 24);
  if (photo && (!DRONE_PHOTO.test(photo) || photo.length > 800_000)) return { error: "That photo didn't work. Try a smaller one." };
  const update: Record<string, string> = { name, updated_at: new Date().toISOString() };
  if (photo) update.photo = photo;
  const { error } = await adminDb().from("drone_show").upsert({ id: 1, ...update });
  if (error) return { error: error.message };
  refresh();
  return { ok: photo ? "Saved. The drone show opens her birthday." : "Saved." };
}

// ------------------------------------------------------------ rehearsal ---

/** Plays the drone show or the whole midnight surprise on the frame now, without marking anything opened. */
export async function rehearse(form: FormData) {
  await requireAdmin();
  const kind = text(form, "kind") === "surprise" ? "rehearse_surprise" : "rehearse_drone";
  const { error } = await adminDb().from("live_events").insert({ kind, note: null });
  if (error) throw new Error(error.message);
}

/**
 * Starts the test clock: the frame behaves as if it were `moment` ("eve" = 05:58:30 on her birthday,
 * 90 s before the frame's day starts at 06:00, "day" = 09:00 on the day), running on for up to two hours.
 */
export async function startTestClock(form: FormData) {
  await requireAdmin();
  const settings = await getSettings();
  const b = nextBirthday(settings.birthday_date);
  const birthday = new Date(Date.parse(todayIst() + "T00:00:00Z") + b.days * 86_400_000).toISOString().slice(0, 10);
  const at =
    text(form, "moment") === "day"
      ? new Date(`${birthday}T09:00:00+05:30`)
      : new Date(Date.parse(`${birthday}T06:00:00+05:30`) - 90_000); // 05:58:30 on her birthday
  const { error } = await adminDb()
    .from("settings")
    .update({ test_clock_at: at.toISOString(), test_clock_set_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
}

/** Stops the test clock. The frame goes back to the real time and forgets everything from the test. */
export async function stopTestClock() {
  await requireAdmin();
  const { error } = await adminDb().from("settings").update({ test_clock_at: null, test_clock_set_at: null }).eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard", "layout");
}
