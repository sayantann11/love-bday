import { randomUUID, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/supabase/admin";
import { bucket } from "@/lib/storage";
import { addPhoto } from "@/lib/photos";
import { insertMessage } from "@/lib/messages";
import { adminChatId, downloadFile, sendMessage, webhookSecret } from "@/lib/telegram";
import { daysUntil, formatIst, istLocalToDate } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type TgFile = { file_id: string; file_size?: number; mime_type?: string; file_name?: string };
type TgMessage = {
  chat: { id: number };
  text?: string;
  caption?: string;
  photo?: (TgFile & { width: number; height: number })[];
  document?: TgFile;
  voice?: TgFile;
  audio?: TgFile;
};

const MAX_BYTES = 20 * 1024 * 1024; // Bot API download limit

const HELP = [
  "❤ Our Little Window bot",
  "",
  "• Send a photo → it joins the frame",
  "• Send text → a heart message, right now",
  "• Send a voice note → a heart message with your voice",
  "• Voice note with the caption /bedtime → a goodnight note for the night screen",
  "",
  "/status: is the frame online, was your last message opened",
  "/schedule 2026-12-16 00:00 Your text: send later (IST)",
  "/countdown 2026-12-24 Goa trip: set the countdown line",
  "/countdown off: hide it",
  "",
  "Live on the frame:",
  "/hug, /kiss, /miss (optional words after): hearts rain on her screen",
  "",
  "Add to her surprises:",
  "/note Good morning sunshine: a good-morning note (one per day, 7 am)",
  "/reason Your laugh: one of the birthday reasons",
  "/letter Open when you miss me | the letter text",
  "/quiz Where was our first date? | Cafe X | Mall | Beach  (first answer is right)",
  "/ask What made you smile today?: a daily question; her answer comes here",
  "/secret text: a note she unlocks in the hearts game",
].join("\n");

function secretOk(request: Request): boolean {
  const expected = webhookSecret();
  const got = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!secretOk(request)) return new Response("forbidden", { status: 403 });

  const update = (await request.json().catch(() => null)) as { message?: TgMessage } | null;
  const msg = update?.message;
  if (!msg?.chat) return Response.json({ ok: true });
  const chatId = String(msg.chat.id);

  // Setup mode: until TELEGRAM_ADMIN_CHAT_ID is set, tell whoever writes their chat id. Nothing else works.
  const admin = adminChatId();
  if (!admin) {
    await sendMessage(chatId, `Setup mode. Your chat ID is ${chatId}. Put it in TELEGRAM_ADMIN_CHAT_ID.`).catch(() => {});
    return Response.json({ ok: true });
  }
  if (chatId !== admin) return Response.json({ ok: true }); // ignore everyone else, silently

  try {
    const reply = await handle(msg);
    if (reply) await sendMessage(chatId, reply);
  } catch (e) {
    console.error("telegram webhook", e);
    await sendMessage(chatId, `⚠️ ${e instanceof Error ? e.message : "Something went wrong"}`).catch(() => {});
  }
  // Always 200 so Telegram doesn't retry (and duplicate) the update.
  return Response.json({ ok: true });
}

async function handle(msg: TgMessage): Promise<string | null> {
  if (msg.photo?.length) {
    const best = msg.photo[msg.photo.length - 1];
    return savePhoto(best, msg.caption);
  }
  if (msg.document?.mime_type?.startsWith("image/")) return savePhoto(msg.document, msg.caption);
  if (msg.voice) return saveAudio(msg.voice, "ogg", msg.caption);
  if (msg.audio) return saveAudio(msg.audio, null, msg.caption);

  const text = msg.text?.trim();
  if (!text) return "I can take photos, text and voice notes ❤";
  if (text.startsWith("/")) return command(text);

  await insertMessage({ body: text.slice(0, 4000), source: "telegram" });
  return "💌 Sent. The heart will be beating on the frame within ~10 seconds.";
}

async function savePhoto(file: TgFile, caption?: string): Promise<string> {
  if ((file.file_size ?? 0) > MAX_BYTES) return "That photo is over 20 MB. Send it as a normal photo, not a file.";
  const { data } = await downloadFile(file.file_id);
  const res = await addPhoto(data, caption?.trim() || null);
  if (!res.ok) return res.error;
  const { count } = await adminDb().from("photos").select("id", { count: "exact", head: true }).eq("active", true);
  return `📸 Added to the frame (${count ?? "?"} photo${count === 1 ? "" : "s"} now).`;
}

const AUDIO_EXT: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

async function saveAudio(file: TgFile, forcedExt: string | null, caption?: string): Promise<string> {
  if ((file.file_size ?? 0) > MAX_BYTES) return "That audio is over 20 MB.";
  const mime = file.mime_type ?? "audio/ogg";
  const ext = forcedExt ?? AUDIO_EXT[mime];
  if (!ext) return `I can't play ${mime} on the frame. Send a voice note or an mp3/m4a.`;
  const { data } = await downloadFile(file.file_id);
  const path = `audio/${randomUUID()}.${ext}`;
  const { error } = await bucket().upload(path, data, { contentType: forcedExt === "ogg" ? "audio/ogg" : mime });
  if (error) throw new Error(`Storage error: ${error.message}`);
  const bedtime = /^\/bedtime\b/i.exec(caption?.trim() ?? "");
  if (bedtime) {
    const title = caption!.trim().slice(bedtime[0].length).trim().slice(0, 120) || null;
    const { error: e2 } = await adminDb().from("notes").insert({ kind: "bedtime", title, body: "", audio_path: path, sort_order: await nextOrder("bedtime") });
    if (e2) throw new Error(e2.message);
    return "🌙 Saved as a bedtime voice note. She can play it from the night screen.";
  }
  await insertMessage({ body: caption?.trim().slice(0, 4000) ?? "", audioPath: path, source: "telegram" });
  return "🎙️ Voice note sent. The heart will be beating on the frame within ~10 seconds.";
}

async function command(text: string): Promise<string> {
  const [rawCmd, ...rest] = text.split(/\s+/);
  const cmd = rawCmd.split("@")[0].toLowerCase();
  const args = rest.join(" ").trim();

  switch (cmd) {
    case "/start":
    case "/help":
      return HELP;
    case "/status":
      return status();
    case "/countdown":
      return countdown(args);
    case "/schedule":
      return schedule(args);
    case "/hug":
    case "/kiss":
    case "/miss":
      return live(cmd.slice(1) as "hug" | "kiss" | "miss", args);
    case "/note":
      return addNote("morning", args, "/note Good morning, sunshine ☀");
    case "/reason":
      return addNote("reason", args, "/reason The way you laugh at your own jokes");
    case "/secret":
      return addNote("secret", args, "/secret You're my favourite notification");
    case "/ask":
      return addNote("question", args, "/ask What made you smile today?");
    case "/letter":
      return letter(args);
    case "/quiz":
      return quiz(args);
    default:
      return `Unknown command ${cmd}.\n\n${HELP}`;
  }
}

async function status(): Promise<string> {
  const db = adminDb();
  const nowIso = new Date().toISOString();
  const [devices, photos, lastMsg, nextMsg, lastPing] = await Promise.all([
    db.from("devices").select("name, last_seen_at, app_version").order("last_seen_at", { ascending: false, nullsFirst: false }),
    db.from("photos").select("id", { count: "exact", head: true }).eq("active", true),
    db.from("messages").select("body, send_at, opened_at").lte("send_at", nowIso).order("send_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("messages").select("body, send_at").gt("send_at", nowIso).order("send_at", { ascending: true }).limit(1).maybeSingle(),
    db.from("pings").select("created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const lines: string[] = [];
  for (const d of devices.data ?? []) {
    const ago = d.last_seen_at ? Math.round((Date.now() - new Date(d.last_seen_at).getTime()) / 1000) : null;
    const online = ago !== null && ago < 60;
    lines.push(
      `${online ? "🟢" : "🔴"} ${d.name}: ${ago === null ? "never seen" : online ? "online" : `last seen ${formatIst(d.last_seen_at)}`}` +
        (d.app_version ? ` · ${d.app_version}` : ""),
    );
  }
  if (!lines.length) lines.push("No frame registered yet.");
  lines.push(`📸 ${photos.count ?? 0} photo${photos.count === 1 ? "" : "s"} on the frame`);
  if (lastMsg.data) {
    const preview = short(lastMsg.data.body);
    lines.push(
      lastMsg.data.opened_at
        ? `💌 Last message ${preview} opened ${formatIst(lastMsg.data.opened_at)}`
        : `💌 Last message ${preview} not opened yet`,
    );
  }
  if (nextMsg.data) lines.push(`⏰ Next scheduled: ${formatIst(nextMsg.data.send_at)} ${short(nextMsg.data.body)}`);
  if (lastPing.data) lines.push(`💗 Her last ping: ${formatIst(lastPing.data.created_at)}`);
  return lines.join("\n");
}

async function countdown(args: string): Promise<string> {
  const db = adminDb();
  if (args.toLowerCase() === "off") {
    await db.from("settings").update({ countdown_label: null, countdown_date: null, updated_at: new Date().toISOString() }).eq("id", 1);
    return "Countdown hidden.";
  }
  const m = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(args);
  if (!m || Number.isNaN(Date.parse(m[1]))) return "Usage: /countdown 2026-12-24 Goa trip  (or /countdown off)";
  const { error } = await db
    .from("settings")
    .update({ countdown_date: m[1], countdown_label: m[2].slice(0, 60), updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  const n = daysUntil(m[1]);
  return `⏳ Countdown set: "${m[2]}" in ${n} day${n === 1 ? "" : "s"}.`;
}

async function schedule(args: string): Promise<string> {
  const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s+([\s\S]+)$/.exec(args);
  if (!m) return "Usage: /schedule 2026-12-16 00:00 Happy birthday ❤  (time in IST)";
  const [h, min] = m[2].split(":");
  let when: Date;
  try {
    when = istLocalToDate(`${m[1]}T${h.padStart(2, "0")}:${min}`);
  } catch {
    return "That date/time doesn't look right.";
  }
  if (when.getTime() < Date.now()) return "That time is in the past. Just send the text to deliver it now.";
  await insertMessage({ body: m[3].trim().slice(0, 4000), sendAt: when, source: "telegram" });
  return `⏰ Scheduled for ${formatIst(when.toISOString())}.`;
}

async function live(kind: "hug" | "kiss" | "miss", note: string): Promise<string> {
  const { error } = await adminDb().from("live_events").insert({ kind, note: note.slice(0, 120) || null });
  if (error) throw new Error(error.message);
  const icon = kind === "hug" ? "🤗" : kind === "kiss" ? "😘" : "🥺";
  return `${icon} Sent! It lands on her screen within ~10 seconds.`;
}

async function nextOrder(kind: string): Promise<number> {
  const { data } = await adminDb()
    .from("notes")
    .select("sort_order")
    .eq("kind", kind)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.sort_order ?? 0) + 10;
}

async function addNote(kind: "morning" | "reason" | "secret" | "question", text: string, example: string): Promise<string> {
  if (!text) return `Usage: ${example}`;
  const db = adminDb();
  const row = kind === "question" ? { kind, title: text.slice(0, 200), body: "" } : { kind, body: text.slice(0, 1000) };
  const { error } = await db.from("notes").insert({ ...row, sort_order: await nextOrder(kind) });
  if (error) throw new Error(error.message);
  const { count } = await db.from("notes").select("id", { count: "exact", head: true }).eq("kind", kind);
  const label = { morning: "good-morning note", reason: "birthday reason", secret: "secret note", question: "daily question" }[kind];
  return `✅ Added ${label} #${count ?? "?"}.`;
}

async function letter(args: string): Promise<string> {
  const [title, ...rest] = args.split("|");
  const body = rest.join("|").trim();
  if (!title?.trim() || !body) return "Usage: /letter Open when you miss me | the letter text";
  const { error } = await adminDb()
    .from("notes")
    .insert({ kind: "letter", title: title.trim().slice(0, 80), body: body.slice(0, 4000), sort_order: await nextOrder("letter") });
  if (error) throw new Error(error.message);
  return `💌 Letter “${title.trim()}” sealed and waiting on the frame.`;
}

async function quiz(args: string): Promise<string> {
  const parts = args.split("|").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return "Usage: /quiz Where was our first date? | Cafe X | Mall | Beach  (first answer is the right one)";
  const [question, right, ...wrong] = parts;
  const { error } = await adminDb().from("notes").insert({
    kind: "quiz",
    title: question.slice(0, 200),
    body: right.slice(0, 100),
    options: [right, ...wrong].slice(0, 4).map((o) => o.slice(0, 100)),
    sort_order: await nextOrder("quiz"),
  });
  if (error) throw new Error(error.message);
  return `🧠 Quiz question added: “${question}”`;
}

function short(body: string): string {
  if (!body) return "(voice note)";
  return `“${body.length > 40 ? `${body.slice(0, 40)}…` : body}”`;
}
