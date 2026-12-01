import { adminDb } from "@/lib/supabase/admin";
import { signPaths } from "@/lib/storage";
import { NOTE_COLUMNS, todayIst, type Note } from "@/lib/notes";
import { formatIst } from "@/lib/time";
import { deleteNote, resetNote } from "../surprise-actions";
import { NoteForm } from "../SurpriseForms";

type Section = {
  kind: "letter" | "morning" | "quiz" | "scratch" | "secret" | "question" | "bedtime";
  title: string;
  help: string;
};

const SECTIONS: Section[] = [
  { kind: "letter", title: "💌 “Open when…” letters", help: "Sealed envelopes she can open any time, once. You get a Telegram ping when she does." },
  { kind: "morning", title: "☀ Good-morning notes", help: "One new note each morning after 7 am, in order. When they run out, they repeat." },
  { kind: "question", title: "💬 Daily question", help: "One question a day. Her answer is sent to your Telegram." },
  { kind: "quiz", title: "🧠 Love quiz", help: "She plays it from the ? button. Set the reward in Settings." },
  { kind: "scratch", title: "🪙 Scratch cards", help: "She scratches with her finger to reveal a photo or a promise." },
  { kind: "secret", title: "🔓 Hearts-game secrets", help: "Every 10 hearts she catches in the game unlocks the next one." },
  { kind: "bedtime", title: "🌙 Bedtime voice notes", help: "At night a “Goodnight” button appears on the dark screen. Each tap plays the next one. You can also send a Telegram voice note with the caption /bedtime." },
];

function noteStatus(n: Note, today: string): string {
  if (n.kind === "morning" || n.kind === "question")
    return n.shown_on ? (n.shown_on === today ? "Today" : `Shown ${n.shown_on}`) : "Waiting";
  if (n.kind === "quiz" || n.kind === "bedtime") return "";
  return n.opened_at ? `Opened ${formatIst(n.opened_at)}` : "Sealed";
}

export default async function SurprisesPage() {
  const db = adminDb();
  const [notesRes, answersRes, selfiesRes] = await Promise.all([
    db.from("notes").select(NOTE_COLUMNS).not("kind", "in", "(reason,gift,advent)").order("sort_order").order("created_at"),
    db.from("answers").select("id, note_id, answer, created_at").order("created_at", { ascending: false }).limit(30),
    db.from("selfies").select("id, image_path, created_at").order("created_at", { ascending: false }).limit(24),
  ]);
  const selfies = selfiesRes.data ?? [];
  if (notesRes.error) throw new Error(notesRes.error.message);
  const notes = notesRes.data as Note[];
  const urls = await signPaths([...notes.flatMap((n) => [n.image_path, n.audio_path]), ...selfies.map((x) => x.image_path)]);
  const today = todayIst();
  const qTitle = new Map(notes.filter((n) => n.kind === "question").map((n) => [n.id, n.title]));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-2xl">Surprises</h1>
        <p className="mt-1 text-sm text-stone-600">
          Everything here can also be added from Telegram: /letter, /note, /ask, /quiz, /secret. Send /help to the bot.
        </p>
      </div>

      {SECTIONS.map((sec) => {
        const list = notes.filter((n) => n.kind === sec.kind);
        return (
          <section key={sec.kind} className="space-y-3">
            <h2 className="font-serif text-xl">{sec.title}</h2>
            <p className="text-sm text-stone-600">{sec.help}</p>
            <div className="card">
              <NoteForm kind={sec.kind} />
            </div>
            {list.length > 0 && (
              <ul className="space-y-2">
                {list.map((n) => {
                  const st = noteStatus(n, today);
                  return (
                    <li key={n.id} className="card flex flex-wrap items-start justify-between gap-3 text-sm">
                      <div className="min-w-0 flex-1 space-y-1">
                        {n.title && <p className="font-medium">{n.title}</p>}
                        {n.kind === "quiz" ? (
                          <p className="text-stone-600">
                            {(n.options ?? []).map((o, i) => (
                              <span key={i} className={i === 0 ? "font-medium text-green-700" : ""}>
                                {i > 0 && " · "}
                                {o}
                              </span>
                            ))}
                          </p>
                        ) : (
                          n.body && <p className="whitespace-pre-wrap font-serif text-stone-700">{n.body}</p>
                        )}
                        {n.image_path && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={urls.get(n.image_path)} alt="" className="h-20 rounded object-cover" />
                        )}
                        {n.kind === "bedtime" && n.audio_path && urls.get(n.audio_path) && (
                          <audio src={urls.get(n.audio_path)} controls className="h-10" />
                        )}
                        {st && <p className="text-xs text-stone-400">{st}</p>}
                      </div>
                      <div className="flex gap-2">
                        {(n.opened_at || n.shown_on) && (
                          <form action={resetNote}>
                            <input type="hidden" name="id" value={n.id} />
                            <button className="btn">{n.opened_at ? "Seal again" : "Reuse"}</button>
                          </form>
                        )}
                        <form action={deleteNote}>
                          <input type="hidden" name="id" value={n.id} />
                          <button className="btn-danger">Delete</button>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {sec.kind === "question" && (answersRes.data?.length ?? 0) > 0 && (
              <div className="card space-y-2 text-sm">
                <span className="label">Her answers</span>
                {answersRes.data!.map((a) => (
                  <p key={a.id}>
                    <span className="text-stone-500">{a.note_id ? qTitle.get(a.note_id) ?? "Question" : "Love quiz"}:</span>{" "}
                    <span className="font-serif">{a.answer}</span>{" "}
                    <span className="text-xs text-stone-400">{formatIst(a.created_at)}</span>
                  </p>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <section className="space-y-3">
        <h2 className="font-serif text-xl">📸 Her selfies</h2>
        <p className="text-sm text-stone-600">Selfies she sends from the frame. Each one also arrives in your Telegram.</p>
        {selfies.length === 0 ? (
          <p className="text-sm text-stone-400">None yet.</p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {selfies.map((x) => (
              <a key={x.id} href={urls.get(x.image_path)} target="_blank" rel="noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urls.get(x.image_path)} alt="" className="aspect-square w-full rounded-lg object-cover" />
                <span className="text-xs text-stone-400">{formatIst(x.created_at)}</span>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
