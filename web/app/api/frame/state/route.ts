import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { signPaths } from "@/lib/storage";
import { frameDay, nextBirthday } from "@/lib/time";
import { dailyNote, frameDayIst, NOTE_COLUMNS, type Note } from "@/lib/notes";
import { currentWeather } from "@/lib/weather";
import { parseHealth } from "@/lib/devices";
import { frameClock } from "@/lib/test-clock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGE_LIMIT = 20;
const EVENT_WINDOW_MS = 15 * 60_000;
const WISH_LIMIT = 150;

export async function GET(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();

  const db = adminDb();
  const real = new Date();
  const settings = await getSettings();
  // Normally the real time. While a test is running (dashboard → Birthday), the moment being rehearsed.
  const clock = frameClock(settings, real);
  const now = clock.now;

  const [photosRes, messagesRes, notesRes, eventsRes, wishesRes, droneRes] = await Promise.all([
    db
      .from("photos")
      .select("id, storage_path, width, height, caption, memory_date, sha256, media_type, video_path, duration_s")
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
      .gte("created_at", new Date(real.getTime() - EVENT_WINDOW_MS).toISOString())
      .order("created_at", { ascending: true }),
    db
      .from("wishes")
      .select("id, name, body, image_path, audio_path, created_at")
      .eq("hidden", false)
      .order("created_at", { ascending: true })
      .limit(WISH_LIMIT),
    // Only whether a drone photo exists and its version; the frame fetches the photo itself once.
    db.from("drone_show").select("name, updated_at, has_photo").eq("id", 1).maybeSingle(),
  ]);
  if (photosRes.error) throw photosRes.error;
  if (messagesRes.error) throw messagesRes.error;
  if (notesRes.error) throw notesRes.error;
  if (eventsRes.error) throw eventsRes.error;
  // Tolerate a missing wishes table during a deploy that runs ahead of the migration.
  const wishes = wishesRes.error ? [] : wishesRes.data;
  const droneRow = droneRes.error ? null : droneRes.data;
  const drone = droneRow?.has_photo ? { name: droneRow.name, v: droneRow.updated_at } : null;

  const photos = photosRes.data;
  const messages = messagesRes.data;
  const notes = notesRes.data as Note[];
  const of = (kind: Note["kind"]) => notes.filter((n) => n.kind === kind);
  const gift = of("gift").at(-1) ?? null;
  const today = frameDayIst(now); // doors open when the frame's day starts, at 06:00 IST
  // Birthday-week doors: locked ones carry only their date, so nothing is spoiled early.
  const advent = of("advent")
    .filter((n) => !!n.shown_on)
    .sort((a, b) => (a.shown_on! < b.shown_on! ? -1 : a.shown_on! > b.shown_on! ? 1 : 0));
  const unlocked = (n: Note) => n.shown_on! <= today;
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
    ...photos.flatMap((p) => [p.storage_path, p.media_type === "video" ? p.video_path : null]),
    ...messages.flatMap((m) => [m.audio_path, m.image_path]),
    ...notes.filter((n) => n.kind !== "advent" || unlocked(n)).flatMap((n) => [n.image_path, n.audio_path]),
    ...wishes.flatMap((w) => [w.image_path, w.audio_path]),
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
  const beat = {
    last_seen_at: real.toISOString(),
    app_version: request.headers.get("x-app-version"),
    ip: forwarded,
  };
  const health = parseHealth(request.headers.get("x-frame-health"));
  const { error: beatError } = await db.from("devices").update(health ? { ...beat, health } : beat).eq("id", device.id);
  if (beatError && health) {
    // The health column may not exist yet (deploy ahead of migration 0005): keep the heartbeat.
    await db.from("devices").update(beat).eq("id", device.id);
  } else if (beatError) console.error("heartbeat failed", beatError.message);

  return Response.json(
    {
      server_time: now.toISOString(),
      test_clock: clock.test,
      device: { id: device.id, name: device.name },
      settings,
      birthday: nextBirthday(settings.birthday_date, frameDay(now)),
      photos: photos.map((p) => ({
        id: p.id,
        url: urls.get(p.storage_path) ?? null,
        sha256: p.sha256,
        width: p.width,
        height: p.height,
        caption: p.caption,
        memory_date: p.memory_date,
        video_url: p.media_type === "video" && p.video_path ? (urls.get(p.video_path) ?? null) : null,
        duration: p.duration_s,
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
        advent: advent.map((n) =>
          unlocked(n) ? { ...card(n), date: n.shown_on, unlocked: true } : { id: n.id, date: n.shown_on, unlocked: false, opened_at: null },
        ),
        bedtime: of("bedtime")
          .filter((n) => !!n.audio_path)
          .map((n) => ({ id: n.id, title: n.title, audio_url: url(n.audio_path) })),
        wishes: wishes.map((w) => ({
          id: w.id,
          name: w.name,
          body: w.body,
          image_url: url(w.image_path),
          audio_url: url(w.audio_path),
        })),
        drone,
      },
      events: eventsRes.data,
      weather,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
