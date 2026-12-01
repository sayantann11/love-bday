import { authenticateDevice, unauthorized } from "@/lib/device-auth";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { notifyAdmin } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Her answer to the daily question, or her love-quiz score. */
export async function POST(request: Request) {
  const device = await authenticateDevice(request);
  if (!device) return unauthorized();
  const body = (await request.json().catch(() => ({}))) as {
    kind?: string;
    note_id?: string;
    answer?: string;
    score?: number;
    total?: number;
  };
  const name = (await getSettings().catch(() => null))?.display_name ?? "She";
  const db = adminDb();

  if (body.kind === "quiz") {
    const score = Math.max(0, Math.floor(Number(body.score) || 0));
    const total = Math.max(score, Math.floor(Number(body.total) || 0));
    const { error } = await db.from("answers").insert({ note_id: null, answer: `quiz ${score}/${total}` });
    if (error) throw error;
    await notifyAdmin(`🧠 ${name} finished the love quiz: ${score}/${total}${score === total ? " 💯" : ""}`);
    return Response.json({ ok: true });
  }

  const answer = String(body.answer ?? "").trim().slice(0, 1000);
  if (!body.note_id || !UUID.test(body.note_id) || !answer) return Response.json({ error: "bad request" }, { status: 400 });
  const { data: note } = await db.from("notes").select("title, body").eq("id", body.note_id).eq("kind", "question").maybeSingle();
  if (!note) return Response.json({ error: "not found" }, { status: 404 });
  const { error } = await db.from("answers").insert({ note_id: body.note_id, answer });
  if (error) throw error;
  await notifyAdmin(`💬 ${name} answered “${note.title || note.body}”\n\n${answer}`);
  return Response.json({ ok: true });
}
