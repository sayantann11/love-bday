import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { signPaths } from "@/lib/storage";
import { nextBirthday } from "@/lib/time";
import { dailyNote, NOTE_COLUMNS, type Note } from "@/lib/notes";
import { currentWeather } from "@/lib/weather";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGE_LIMIT = 20;
const EVENT_WINDOW_MS = 15 * 60_000;

export async function GET(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();

  const db = adminDb();
  const now = new Date();

  const [settings, photosRes, messagesRes, notesRes, eventsRes] = await Promise.all([
    getSettings(),
    db
      .from("photos")
      .select("id, storage_path, width, height, caption, memory_date, sha256")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    db
      .from("messages")
      .select("id, body, audio_path, image_path, send_at, opened_at, reaction")
      .lte("send_at", now.toISOString())
      .order("send_at", { ascending: false })
      .limit(MESSAGE_LIMIT),
    db
      .from("notes")
      .select(NOTE_COLUMNS)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    db
      .from("live_events")
      .select("id, kind, note, created_at")
      .gte("created_at", new Date(now.getTime() - EVENT_WINDOW_MS).toISOString())
      .order("created_at", { ascending: true }),
  ]);
  if (photosRes.error) throw photosRes.error;
  if (messagesRes.error) throw messagesRes.error;
  if (notesRes.error) throw notesRes.error;
  if (eventsRes.error) throw eventsRes.error;

  const photos = photosRes.data;
  const messages = messagesRes.data;
  const notes = notesRes.data as Note[];
  const of = (kind: Note["kind"]) => notes.filter((n) => n.kind === kind);
  const gift = of("gift").at(-1) ?? null;
  const [morning, question, weather] = await Promise.all([
    dailyNote(notes, "morning", now),
    dailyNote(notes, "question", now),
    settings.features?.weather === false
      ? null
      : currentWeather(settings.weather_lat, settings.weather_lon, settings.weather_city),
  ]);
  let questionAnswered = false;
  if (question) {
    const { count } = await db.from("answers").select("id", { count: "exact", head: true }).eq("note_id", question.id);
    questionAnswered = (count ?? 0) > 0;
  }

  const urls = await signPaths([
    ...photos.map((p) => p.storage_path),
    ...messages.flatMap((m) => [m.audio_path, m.image_path]),
    ...notes.flatMap((n) => [n.image_path, n.audio_path]),
    settings.surprise_audio_path,
    settings.song_path,
  ]);
  const url = (p: string | null) => (p ? (urls.get(p) ?? null) : null);
  const card = (n: Note) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    image_url: url(n.image_path),
    audio_url: url(n.audio_path),
    opened_at: n.opened_at,
  });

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
        reaction: m.reaction,
      })),
      extras: {
        reasons: of("reason").map((n) => n.body).filter(Boolean),
        gift: gift ? card(gift) : null,
        letters: of("letter").map(card),
        morning: morning ? { id: morning.id, body: morning.body, date: morning.shown_on } : null,
        question: question ? { id: question.id, text: question.title || question.body, answered: questionAnswered } : null,
        quiz: of("quiz").map((n) => ({ id: n.id, question: n.title ?? "", options: n.options ?? [], answer: n.body })),
        quiz_reward: settings.quiz_reward,
        scratch: of("scratch").map(card),
        secrets: of("secret").map((n) => ({ id: n.id, body: n.body, opened_at: n.opened_at })),
        surprise_audio_url: url(settings.surprise_audio_path),
        song_url: url(settings.song_path),
      },
      events: eventsRes.data,
      weather,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
