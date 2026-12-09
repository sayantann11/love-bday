// A tiny stand-in for Supabase (PostgREST + Storage) with sample data, for testing the frame
// end to end without touching the real project: Playwright locally, the Android emulator in CI.
//
//   node e2e/mock-supabase.mjs            (listens on :54321)
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=anon SUPABASE_SERVICE_ROLE_KEY=svc \
//   ADMIN_EMAIL=admin@example.com npx next start -p 3055
//   then open http://localhost:3055/frame#token=test-token-abcdefghijklmnopqrstuvwxyz
//
// Extra endpoints: GET /mock/hug?kind=hug|kiss|miss, GET /mock/stats (everything the frame wrote),
// GET /mock/testclock?at=ISO (start the dashboard's test clock at that moment; no `at` stops it).
// Env: BDAY=YYYY-MM-DD, NIGHT_START/NIGHT_END=HH:MM:SS, BIRTHDAY_TODAY=1 (sets BDAY to today),
// DRONE_PHOTO=/path/to/photo (enables the drone show; no photo is kept in the repo).
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import sharp from "sharp";

const TOKEN = "test-token-abcdefghijklmnopqrstuvwxyz";
const HASH = createHash("sha256").update(TOKEN).digest("hex");
const PORT = Number(process.env.MOCK_PORT || 54321);
const MEDIA = process.env.MOCK_MEDIA_DIR || path.join(os.tmpdir(), "olw-mock-media");

const ist = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const today = ist(new Date());
const [ty, tm, td] = today.split("-");
const dayOffset = (n) => ist(new Date(Date.now() + n * 86400e3));
const bday = process.env.BIRTHDAY_TODAY ? `2000-${tm}-${td}` : process.env.BDAY || "2000-12-16";

// ---------------------------------------------------------------- media ---
async function makeMedia() {
  fs.mkdirSync(MEDIA, { recursive: true });
  const pics = [
    ["a.jpg", "#e98a8a", "A", 1080, 1920],
    ["b.jpg", "#8aa8e9", "B", 1600, 1200],
    ["c.jpg", "#e9c38a", "C", 1080, 1440],
  ];
  for (const [name, color, letter, w, h] of pics) {
    const f = path.join(MEDIA, name);
    if (fs.existsSync(f)) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${color}"/>
      <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 4}" fill="#fff" opacity="0.5"/>
      <text x="50%" y="20%" font-size="${Math.min(w, h) / 8}" text-anchor="middle" font-family="serif" fill="#333">${letter}</text></svg>`;
    await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toFile(f);
  }
  const wav = path.join(MEDIA, "v.wav");
  if (!fs.existsSync(wav)) {
    const rate = 8000, secs = 2, n = rate * secs, buf = Buffer.alloc(44 + n * 2);
    buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
    buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 3000), 44 + i * 2);
    fs.writeFileSync(wav, buf);
  }
  const clip = path.join(MEDIA, "clip.webm");
  if (!fs.existsSync(clip)) {
    try {
      execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=4:size=480x854:rate=24",
        "-c:v", "libvpx", "-b:v", "400k", "-y", clip]);
    } catch {
      console.warn("ffmpeg not available: the sample video slide is skipped");
    }
  }
}
await makeMedia();
const hasClip = fs.existsSync(path.join(MEDIA, "clip.webm"));

// ----------------------------------------------------------------- data ---
const S = {
  settings: {
    display_name: "Ishu", birthday_date: bday, countdown_label: "Goa trip", countdown_date: "2026-12-24", slideshow_seconds: 4,
    night_start: process.env.NIGHT_START || "23:00:00", night_end: process.env.NIGHT_END || "07:00:00", orientation: "portrait",
    image_max_width: 1080, image_max_height: 1920,
    features: { birthday_mode: true, night_mode: true, thinking_of_you: true, countdown: true, drone: true },
    sender_name: "Sayantan", surprise_audio_path: "audio/v.wav", song_path: "audio/v.wav", song_title: "Tum Hi Ho",
    song_mode: "birthday", song_time: "20:00:00", weather_city: "Bengaluru", weather_lat: null, weather_lon: null,
    quiz_reward: "One forehead kiss, redeemable anytime 💋", wishes_open: true, app_only: !!process.env.APP_ONLY, wish_code: "0123456789abcdef0123", test_clock_at: null, test_clock_set_at: null, updated_at: "x",
  },
  photos: [
    { id: "p1", storage_path: "photos/a.jpg", width: 1080, height: 1920, caption: "Marine Drive", memory_date: "2023-03-12", sha256: "a", media_type: "image", video_path: null, duration_s: null },
    { id: "p2", storage_path: "photos/b.jpg", width: 1600, height: 1200, caption: "Our first trip", memory_date: `2024-${tm}-${td}`, sha256: "b", media_type: "image", video_path: null, duration_s: null },
    { id: "p3", storage_path: "photos/c.jpg", width: 1080, height: 1440, caption: "Goa sunset", memory_date: "2025-06-01", sha256: "c", media_type: "image", video_path: null, duration_s: null },
    ...(hasClip ? [{ id: "p4", storage_path: "photos/a.jpg", width: 480, height: 854, caption: "A little video", memory_date: null, sha256: "d", media_type: "video", video_path: "videos/clip.webm", duration_s: 4 }] : []),
  ],
  messages: [{ id: "11111111-1111-1111-1111-111111111111", body: "I love you more than chai ☕", audio_path: null, image_path: null, send_at: new Date(Date.now() - 3600e3).toISOString(), opened_at: new Date().toISOString(), reaction: null }],
  notes: [], events: [], answers: [], patches: [], posts: [], selfies: [], uploads: [],
  drone: process.env.DRONE_PHOTO
    ? { photo: `data:image/${path.extname(process.env.DRONE_PHOTO).slice(1).replace("jpg", "jpeg")};base64,${fs.readFileSync(process.env.DRONE_PHOTO).toString("base64")}`, name: "ISHU", updated_at: "2026-12-03T00:00:00Z" }
    : { photo: null, name: "ISHU", updated_at: "2026-12-03T00:00:00Z" },
  wishes: [
    { id: "w1", name: "Priya (college)", body: "Happy birthday, Ishu! 🎉 Wishing you a year as bright as your smile.", image_path: "wishes/b.jpg", audio_path: null, hidden: false, created_at: "2026-12-01T10:00:00Z" },
    { id: "w2", name: "Mum", body: "Happy birthday beta ❤ We love you so much.", image_path: null, audio_path: "wishes/audio/v.wav", hidden: false, created_at: "2026-12-02T10:00:00Z" },
    { id: "w3", name: "Rohan", body: "Have the best day! Party soon?", image_path: null, audio_path: null, hidden: false, created_at: "2026-12-03T10:00:00Z" },
    { id: "w4", name: "Hidden", body: "should not show", image_path: null, audio_path: null, hidden: true, created_at: "2026-12-03T11:00:00Z" },
  ],
};
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const note = (kind, o) => S.notes.push({ id: id(), kind, title: null, body: "", options: null, image_path: null, audio_path: null, sort_order: n * 10, opened_at: null, shown_on: null, created_at: "2026-11-30", ...o });
["Your laugh that fills the room", "How you steal my hoodies", "The way you say my name", "You make chai better than anyone", "Your kindness to strangers"].forEach((b) => note("reason", { body: b }));
note("gift", { title: "A little something for you", body: "This voucher is good for one dinner date, anywhere you want ❤", image_path: "photos/c.jpg" });
note("letter", { title: "Open when you miss me", body: "My love,\n\nClose your eyes. I'm right there, holding your hand.\n\nI miss you too ❤", audio_path: "audio/v.wav" });
note("letter", { title: "Open when you can't sleep", body: "Count my kisses instead of sheep." });
note("letter", { title: "Open when you're sad", body: "You are the strongest person I know.", opened_at: "2026-11-29T10:00:00Z" });
note("morning", { body: "Good morning, sunshine ☀ Today is yours." });
note("question", { title: "What made you smile today?" });
note("quiz", { title: "Where did we first meet?", body: "College library", options: ["College library", "Cafe Coffee Day", "The metro"] });
note("quiz", { title: "What's my favourite food?", body: "Biryani", options: ["Biryani", "Pizza", "Momos", "Dosa"] });
note("scratch", { title: "Scratch me 💋", body: "Coupon: one free hug, no expiry", image_path: "photos/a.jpg" });
note("secret", { body: "You're my favourite notification" });
note("secret", { body: "I still get butterflies" });
// Birthday week: two past doors (one opened), today's door, and four locked ones.
[-2, -1, 0, 1, 2, 3, 4].forEach((d, i) =>
  note("advent", { shown_on: dayOffset(d), title: i === 2 ? "Our first photo" : null, body: `Door ${i + 1}: I love you ❤`, image_path: i === 2 ? "photos/c.jpg" : null, opened_at: d === -2 ? "2026-12-01T08:00:00Z" : null }));
note("bedtime", { title: "Goodnight story", audio_path: "audio/v.wav" });

// --------------------------------------------------------------- server ---
const json = (res, d, s = 200, h = {}) => { res.writeHead(s, { "content-type": "application/json", "access-control-allow-origin": "*", ...h }); res.end(JSON.stringify(d)); };
const eqv = (u, k) => (u.searchParams.get(k) || "").replace(/^eq\./, "");
const STORE = new Map(); // uploads made during this run
const TYPES = { ".wav": "audio/wav", ".webm": "video/webm", ".jpg": "image/jpeg" };

http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks); const body = raw.toString();
  const u = new URL(req.url, "http://x");
  const p = u.pathname;
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE", "access-control-allow-headers": "*" });
    return res.end();
  }
  if (p === "/mock/hug") { S.events.push({ id: id(), kind: u.searchParams.get("kind") || "hug", note: "from the test", created_at: new Date().toISOString() }); return json(res, { ok: true }); }
  if (p === "/mock/testclock") {
    const at = u.searchParams.get("at");
    S.settings.test_clock_at = at ? new Date(at).toISOString() : null;
    S.settings.test_clock_set_at = at ? new Date().toISOString() : null;
    return json(res, { ok: true });
  }
  if (p === "/mock/stats") return json(res, { patches: S.patches, posts: S.posts, answers: S.answers, messages: S.messages, selfies: S.selfies, uploads: S.uploads, wishes: S.wishes.length });
  if (p === "/rest/v1/devices" && req.method === "GET") return eqv(u, "token_hash") === HASH ? json(res, { id: "dev-1", name: "frame" }) : json(res, { code: "PGRST116" }, 406);
  if (p === "/rest/v1/devices") return json(res, []);
  if (p === "/rest/v1/settings" && req.method === "GET") return json(res, S.settings);
  if (p === "/rest/v1/photos") return json(res, S.photos);
  if (p === "/rest/v1/drone_show" && req.method === "GET") return json(res, { ...S.drone, has_photo: !!S.drone.photo });
  if (p === "/rest/v1/drone_show") { S.drone = { ...S.drone, ...JSON.parse(body) }; return json(res, null, 201); }
  if (p === "/rest/v1/live_events") return json(res, S.events);
  if (p === "/rest/v1/wishes" && req.method === "HEAD") { res.writeHead(200, { "content-range": `*/${S.wishes.length}` }); return res.end(); }
  if (p === "/rest/v1/wishes" && req.method === "GET") return json(res, u.searchParams.get("hidden") === "eq.false" ? S.wishes.filter((w) => !w.hidden) : S.wishes);
  if (p === "/rest/v1/wishes" && req.method === "POST") { const w = JSON.parse(body); S.wishes.push({ id: id(), hidden: false, created_at: new Date().toISOString(), ...w }); return json(res, null, 201); }
  if (p === "/rest/v1/selfies") { S.selfies.push(JSON.parse(body)); return json(res, null, 201); }
  if (p === "/rest/v1/notes" && req.method === "GET") return json(res, S.notes);
  if (p === "/rest/v1/notes" && req.method === "PATCH") {
    const nid = eqv(u, "id"); const x = S.notes.find((q) => q.id === nid); const patch = JSON.parse(body);
    S.patches.push({ table: "notes", id: nid, kind: x && x.kind, patch });
    if (!x) return json(res, null);
    if (patch.opened_at && x.opened_at) return json(res, null);
    if (patch.opened_at && x.shown_on && x.kind === "advent" && x.shown_on > today) return json(res, null);
    Object.assign(x, patch);
    return json(res, { kind: x.kind, title: x.title, body: x.body });
  }
  if (p === "/rest/v1/answers" && req.method === "HEAD") { res.writeHead(200, { "content-range": `*/${S.answers.length}` }); return res.end(); }
  if (p === "/rest/v1/answers") { S.answers.push(JSON.parse(body)); return json(res, null, 201); }
  if (p === "/rest/v1/messages" && req.method === "GET") return json(res, S.messages);
  if (p === "/rest/v1/messages" && req.method === "PATCH") {
    const mid = eqv(u, "id"); const m = S.messages.find((x) => x.id === mid); const patch = JSON.parse(body);
    S.patches.push({ table: "messages", id: mid, patch });
    if (!m) return json(res, null);
    Object.assign(m, patch); return json(res, { id: mid, body: m.body, opened_at: m.opened_at });
  }
  if (p === "/rest/v1/pings") { S.posts.push(JSON.parse(body)); return json(res, { id: "ping", created_at: new Date().toISOString() }, 201); }
  if (p.startsWith("/storage/v1/object/sign/frame-media") && req.method === "POST") {
    const { paths, expiresIn } = JSON.parse(body);
    if (paths) return json(res, paths.map((x) => ({ path: x, signedURL: `/object/sign/frame-media/${x}?token=t`, error: null })));
    return json(res, { signedURL: `/object/sign/frame-media/${p.split("/frame-media/")[1]}?token=t`, expiresIn });
  }
  if (p.startsWith("/storage/v1/object/sign/frame-media/")) {
    const file = p.split("/").pop(); const f = path.join(MEDIA, file);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "access-control-allow-origin": "*" });
    return res.end(fs.readFileSync(f));
  }
  // Direct browser uploads: sign → PUT the bytes → the server downloads and processes them.
  if (p.startsWith("/storage/v1/object/upload/sign/frame-media/") && req.method === "POST") {
    const key = p.split("/frame-media/")[1];
    return json(res, { url: `/object/upload/sign/frame-media/${key}?token=t` });
  }
  if (p.startsWith("/storage/v1/object/upload/sign/frame-media/") && req.method === "PUT") {
    const key = p.split("/frame-media/")[1];
    STORE.set(key, raw);
    S.uploads.push({ key, bytes: raw.length });
    return json(res, { Key: `frame-media/${key}` }, 200);
  }
  if (p.startsWith("/storage/v1/object/frame-media/") && req.method === "GET") {
    const key = p.split("/frame-media/")[1];
    const f = STORE.get(key) ?? (fs.existsSync(path.join(MEDIA, path.basename(key))) ? fs.readFileSync(path.join(MEDIA, path.basename(key))) : null);
    if (!f) return json(res, { message: "not found" }, 400);
    res.writeHead(200, { "content-type": "application/octet-stream" });
    return res.end(f);
  }
  if (p === "/storage/v1/object/frame-media" && req.method === "DELETE") {
    for (const k of JSON.parse(body).prefixes || []) STORE.delete(k);
    return json(res, []);
  }
  if (p.startsWith("/storage/v1/object/frame-media/") && req.method === "POST") {
    const key = p.split("/frame-media/")[1];
    S.uploads.push({ key, bytes: raw.length });
    return json(res, { Key: `frame-media/${key}`, Id: id() });
  }
  json(res, { message: "not mocked " + p }, 404);
}).listen(PORT, () => console.log(`mock supabase on :${PORT} (media in ${MEDIA})`));
