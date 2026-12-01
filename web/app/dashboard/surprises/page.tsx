import { adminDb } from "@/lib/supabase/admin";
import { signPaths } from "@/lib/storage";
import { NOTE_COLUMNS, todayIst, type Note } from "@/lib/notes";
import { formatIst } from "@/lib/time";
import { deleteNote, resetNote } from "../surprise-actions";
import { NoteForm } from "../SurpriseForms";

type Section = {
  kind: "letter" | "morning" | "quiz" | "scratch" | "secret" | "question";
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
];

function noteStatus(n: Note, today: string): string {
  if (n.kind === "morning" || n.kind === "question")
    return n.shown_on ? (n.shown_on === today ? "Today" : `Shown ${n.shown_on}`) : "Waiting";
  if (n.kind === "quiz") return "";
  return n.opened_at ? `Opened ${formatIst(n.opened_at)}` : "Sealed";
}

export default async function SurprisesPage() {
  const db = adminDb();
  const [notesRes, answersRes] = await Promise.all([
    db.from("notes").select(NOTE_COLUMNS).not("kind", "in", "(reason,gift)").order("sort_order").order("created_at"),
    db.from("answers").select("id, note_id, answer, created_at").order("created_at", { ascending: false }).limit(30),
  ]);
  if (notesRes.error) throw new Error(notesRes.error.message);
  const notes = notesRes.data as Note[];
  const urls = await signPaths(notes.map((n) => n.image_path));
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
    </div>
  );
}
